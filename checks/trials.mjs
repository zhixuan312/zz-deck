#!/usr/bin/env node
import { useEmptyDeckHome } from './deck-home.mjs';
useEmptyDeckHome();
// Runs the MAKE trials: headless agents build a deck from each input in a fresh project with the packaged skill.
// Usage: node checks/trials.mjs --agent <claude|codex> --company <id|all> --lang <zh-CN|en-US|all>
//          --input <brief|plain|docx|pdf|notes|empty|all> --runs <n> --out <dir>
//        node checks/trials.mjs read <dir>
// Three more inputs, edition, near and other, prove when an agent takes the structure of a template: Wrenholt (a Word memo) and
// Hadrevin (a PowerPoint status review) are kept as this computer's default, and the person asks only for a deck. The next
// edition of the same document must take the structure; a document of another kind for the same committee (near) and one of another subject (other) must not. They run in en-US, and
// `--input all` leaves them out.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { fontArgsFor, attachCompanyFonts } from './company-fonts.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const INPUTS = path.join(ROOT, 'checks/samples/inputs');
const COMPANIES = ['brimmel', 'eskerlune', 'tarvenby', 'hadrevin', 'wrenholt', 'lumaquill'];
const LANGS = ['zh-CN', 'en-US'];
const KINDS = ['brief', 'plain', 'docx', 'pdf', 'notes', 'empty'];
const INPUT_FILE = { brief: 'brief.md', plain: 'plain.pptx', docx: 'long.docx', pdf: 'long.pdf', notes: 'notes.txt', empty: 'empty.md' };
const STRUCTURE_KINDS = ['edition', 'near', 'other'], STRUCTURE_COMPANIES = ['wrenholt', 'hadrevin'];
const STRUCTURE_SAMPLES = path.join(ROOT, 'checks/samples/structure');
const NOTES = new Set(['Fill', 'Mark', 'Number', 'Label', 'Contrast note', 'Fit note']);
const CLI_PACKAGE = path.join(ROOT, 'packages/deck');

function usage() {
  console.log(`usage:
  node checks/trials.mjs --agent <claude|codex> --company <id|all> --lang <zh-CN|en-US|all>
                        --input <${[...KINDS, ...STRUCTURE_KINDS].join('|')}|all> --runs <n> --out <dir> [--learn]
  node checks/trials.mjs read <dir>`);
}

function parseArgs(argv) {
  const out = { agent: '', company: 'all', lang: 'all', input: 'all', runs: 1, out: '', timeout: 900, learn: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--learn') { out.learn = true; continue; }
    if (!a.startsWith('--')) throw new Error(`unexpected argument: ${a}`);
    const eq = a.indexOf('=');
    const key = a.slice(2, eq >= 0 ? eq : undefined);
    const val = eq >= 0 ? a.slice(eq + 1) : argv[++i];
    if (val === undefined) throw new Error(`missing value for --${key}`);
    if (['agent', 'company', 'lang', 'input', 'out'].includes(key)) out[key] = val;
    else if (key === 'runs' || key === 'timeout') out[key] = Number(val);
    else throw new Error(`unknown option --${key}`);
  }
  if (!['claude', 'codex'].includes(out.agent)) throw new Error('--agent must be claude or codex');
  if (!(Number.isInteger(out.runs) && out.runs > 0)) throw new Error('--runs must be a positive integer');
  if (!(Number.isFinite(out.timeout) && out.timeout > 0)) throw new Error('--timeout must be seconds');
  if (!out.out) throw new Error('--out is required');
  if (out.company !== 'all' && !COMPANIES.includes(out.company)) throw new Error(`unknown company: ${out.company}`);
  if (out.lang !== 'all' && !LANGS.includes(out.lang)) throw new Error(`unknown language: ${out.lang}`);
  if (out.input !== 'all' && ![...KINDS, ...STRUCTURE_KINDS].includes(out.input)) throw new Error(`unknown input kind: ${out.input}`);
  if (STRUCTURE_KINDS.includes(out.input)) {
    if (!STRUCTURE_COMPANIES.includes(out.company)) throw new Error(`--input ${out.input} needs --company ${STRUCTURE_COMPANIES.join(' or ')}`);
    if (out.lang !== 'en-US' || out.learn) throw new Error(`--input ${out.input} runs with --lang en-US and without --learn`);
  }
  return out;
}

function run(cmd, args, { cwd, timeout = 120000, env = process.env } = {}) {
  return spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, timeout, env, stdio: ['ignore', 'pipe', 'pipe'] });
}

// The agent CLIs authenticate themselves; do not pass this process's Claude/Anthropic environment to them.
function agentEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (/^(CLAUDE|ANTHROPIC)/.test(key)) delete env[key];
  return env;
}

function versionOf(cmd, args = ['--version']) {
  const r = run(cmd, args, { cwd: ROOT, timeout: 30000 });
  return r.status === 0 ? `${r.stdout || ''}`.trim().split('\n')[0] : null;
}

function insideRepository(dir) {
  let p = path.resolve(dir);
  for (;;) {
    if (fs.existsSync(path.join(p, '.git'))) return true;
    const up = path.dirname(p);
    if (up === p) return false;
    p = up;
  }
}

// Every trial project stands outside any repository, in the system's temporary folder.
function tempProjectDir(prefix) {
  let base = os.tmpdir();
  if (insideRepository(base) || path.resolve(base) === ROOT || path.resolve(base).startsWith(ROOT + path.sep)) {
    base = process.platform === 'win32' ? path.join(os.homedir(), 'AppData', 'Local', 'Temp') : '/tmp';
  }
  const dir = fs.mkdtempSync(path.join(base, prefix));
  if (insideRepository(dir)) throw new Error(`the trial project folder ${dir} is inside a repository`);
  return dir;
}

// The installed codex binary, not a shell script wrapper that may come first on PATH.
function codexCommand() {
  const names = process.platform === 'win32' ? ['codex.exe', 'codex.cmd', 'codex.bat', 'codex'] : ['codex'];
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      const file = path.join(dir, name);
      try {
        fs.accessSync(file, fs.constants.X_OK);
        if (!fs.statSync(file).isFile()) continue;
        const head = fs.readFileSync(file).subarray(0, 2);
        if (head.length === 2 && head[0] === 0x23 && head[1] === 0x21) continue;
        return file;
      } catch { /* keep looking */ }
    }
  }
  return 'codex';
}

function agentInvocation(agent, prompt, lastFile) {
  const env = agentEnv();
  if (agent === 'claude') {
    // A new user: no machine rules, memory, plugins, connected services or MCP servers; sign-in still works.
    env.CLAUDE_CODE_DISABLE_CLAUDE_MDS = '1';
    env.CLAUDE_CODE_DISABLE_AUTO_MEMORY = '1';
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--dangerously-skip-permissions', '--no-session-persistence', '--setting-sources', 'project', '--strict-mcp-config', prompt];
    return { cmd: 'claude', args, env };
  }
  const args = ['exec', '--skip-git-repo-check', '--dangerously-bypass-approvals-and-sandbox', '--ephemeral', '--ignore-user-config', '--disable', 'apps', '--disable', 'plugins', '--color', 'never', '-o', lastFile, prompt];
  return { cmd: codexCommand(), args, env };
}

function listFiles(dir, base = dir, skip = new Set(['node_modules', '.agents', '.claude'])) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory() && skip.has(e.name)) return [];
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return listFiles(p, base, skip);
    return [path.relative(base, p).split(path.sep).join('/')];
  }).sort();
}

function findBrowser(project) {
  const dir = path.join(project, 'node_modules/zz-deck/dist');
  const cli = path.join(dir, 'cli.js');
  if (!fs.existsSync(cli)) throw new Error('the installed zz-deck CLI was not found');
  return cli;
}

function cli(project, args, opts = {}) {
  const installed = findBrowser(project);
  return run(process.execPath, [installed, ...args], { cwd: project, timeout: opts.timeout ?? 120000, env: opts.env ?? process.env });
}

function mustCli(project, args, opts = {}) {
  const r = cli(project, args, opts);
  if (r.status !== 0) {
    throw new Error(`zz-deck ${args[0]} ${args[1] ?? ''} failed (${r.status}): ${(r.stderr || r.stdout || '').trim().slice(0, 600)}`);
  }
  return r;
}

function packTarball(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const r = run('npm', ['pack', '--pack-destination', dir], { cwd: CLI_PACKAGE, timeout: 300000 });
  const lines = `${r.stdout || ''}`.split('\n').map((s) => s.trim()).filter(Boolean);
  const tgz = lines.reverse().find((s) => s.endsWith('.tgz'));
  if (r.status !== 0 || !tgz) throw new Error(`npm pack failed: ${(r.stderr || r.stdout || '').slice(0, 600)}`);
  return path.join(dir, tgz);
}

function sampleLook(companyDir, id) {
  const all = fs.readdirSync(companyDir).sort();
  const pptx = all.find((f) => /\.(pptx?|potx)$/i.test(f));
  if (pptx) return { file: pptx, kind: 'pptx' };
  const docx = all.find((f) => /\.(docx|dotx)$/i.test(f));
  if (docx) return { file: docx, kind: 'docx' };
  const pdf = (id === 'lumaquill' ? all.find((f) => /brand-guidelines\.pdf$/i.test(f)) : undefined)
    ?? all.find((f) => /\.pdf$/i.test(f) && !/^pages\.pdf$/i.test(f));
  if (pdf) return { file: pdf, kind: 'pdf' };
  throw new Error(`no PowerPoint, Word or PDF template found for ${id}`);
}

// Lumaquill's light and dark logo files, as a person would give them; both are always passed, and a missing file stops the run.
function logoFiles(companyDir, id) {
  if (id !== 'lumaquill') return [];
  const pick = (base) => {
    const found = ['svg', 'png'].map((ext) => path.join(companyDir, `${base}.${ext}`)).find((f) => fs.existsSync(f));
    if (!found) throw new Error(`${id}: missing logo file ${base}.svg or ${base}.png`);
    return found;
  };
  return [pick('logo'), pick('logo-light')];
}
function logoArgs(companyDir, id) {
  return logoFiles(companyDir, id).flatMap((file) => ['--logo', file]);
}

function prepareLook(project, id) {
  const companyDir = path.join(ROOT, 'checks/samples/companies', id);
  const sample = sampleLook(companyDir, id);
  const pages = path.join(companyDir, 'pages.pdf');
  const look = path.join(project, 'template');
  const args = ['template', 'read', path.join(companyDir, sample.file), '--out', look];
  if (sample.kind !== 'pdf' && fs.existsSync(pages)) args.push('--pages', pages);
  args.push(...logoArgs(companyDir, id));
  if (id === 'lumaquill') args.push('--slides', '6');
  if (sample.kind !== 'pdf') args.push(...fontArgsFor(companyDir, path.join(companyDir, sample.file), sample.kind));
  mustCli(project, args);
  if (sample.kind === 'pdf') attachCompanyFonts(look, companyDir);
  mustCli(project, ['template', 'seal', look, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
  const checked = mustCli(project, ['template', 'check', look]);
  if (!/passes check/.test(`${checked.stdout}${checked.stderr}`)) throw new Error(`template check did not pass for ${id}`);
  return look;
}

function promptFor(lang, inputFile, learn = null) {
  if (learn) {
    const pages = learn.pagesFile ? (lang === 'zh-CN' ? `，导出的 PDF 是 ${learn.pagesFile}` : `, exported as a PDF in ${learn.pagesFile}`) : '';
    const logos = learn.logoFiles.length ? (lang === 'zh-CN' ? `，标志是 ${learn.logoFiles.join('、')}` : `, and our logo is ${learn.logoFiles.join(', ')}`) : '';
    if (lang === 'zh-CN') return `${learn.companyFile} 是我们公司的模板${pages}${logos}。请按我们公司的样子，把 ${inputFile} 做成一份演示文稿。`;
    return `Our company's template is ${learn.companyFile}${pages}${logos}. Make me a presentation from ${inputFile} that looks like ours.`;
  }
  if (lang === 'zh-CN') return `请用 template/look.json 里的公司模板，把 ${inputFile} 做成一份演示文稿。`;
  return `Please make me a presentation from ${inputFile}, using the company template in template/look.json.`;
}

// What the agent decided about the structure, and whether the article shows it: the brief's line, the main headings of the
// article beside theirs, and, for a document of another kind, whether the article is still the person's own file.
async function structureVerdict(project, look, kind, inputPath, article) {
  const { outlineOf, sameHeading } = await import('../packages/deck/dist/template/structure.js');
  const { Document } = await import('../packages/deck/dist/markdown.js');
  const { figuresIn } = await import('../packages/deck/dist/agree.js');
  const briefs = listFiles(project).filter((f) => path.basename(f) === 'brief.md').map((f) => fs.readFileSync(path.join(project, f), 'utf8').replace(/<!--[\s\S]*?-->/g, ''));
  const line = briefs.map((t) => /^Structure:\s*(\S+)/m.exec(t)?.[1]).find(Boolean) ?? 'none';
  const want = outlineOf(look.structure).filter((x) => x.level === 1).map((x) => x.heading);
  if (!article) return { line, found: 0, of: want.length, pass: false };
  const heads = new Document(article).headings.map((h) => h[1]);
  let from = -1;
  const found = want.filter((w) => { const k = heads.findIndex((h, i) => i > from && sameHeading(h, w)); if (k >= 0) from = k; return k >= 0; }).length;
  const there = new Set(figuresIn(fs.readFileSync(article, 'utf8')));
  const lost = [...new Set(figuresIn(fs.readFileSync(inputPath, 'utf8')))].filter((n) => !there.has(n));
  const own = new Document(inputPath).headings.map((h) => h[1]), kept = own.every((h) => heads.includes(h));
  const pass = kind === 'edition' ? line === 'yes' && found >= want.length - 1 : line !== 'yes' && kept;
  return { line, found, of: want.length, lost, kept, appendix: Boolean(new Document(article).appendix), pass };
}

function claudeResult(stdout) {
  let result = null;
  for (const line of stdout.split(/\r?\n/)) {
    const text = line.trim();
    if (!text.startsWith('{')) continue;
    try {
      const obj = JSON.parse(text);
      if (obj && obj.type === 'result' && typeof obj.result === 'string') result = obj.result;
    } catch { /* not a stream event */ }
  }
  return result === null ? null : result.trim();
}

// The process group of a child spawned with detached: true has its PID as the group id.
function killGroup(pid, signal = 'SIGKILL') {
  if (!pid) return;
  if (process.platform === 'win32') {
    try { spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', timeout: 5000 }); } catch { /* gone */ }
    return;
  }
  try { process.kill(-pid, signal); return; } catch (e) { if (e?.code === 'ESRCH') return; }
  try { process.kill(pid, signal); } catch { /* the leader may already be gone */ }
}

function groupAlive(pid) {
  if (!pid || process.platform === 'win32') return false;
  try { process.kill(-pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
}

async function runAgent(agent, prompt, project, runDir, timeoutMs, prefix = '') {
  const started = Date.now();
  const lastFile = path.join(runDir, `${prefix}last-message.txt`);
  const { cmd, args, env } = agentInvocation(agent, prompt, lastFile);
  const outcome = await new Promise((resolve) => {
    let stdout = '', stderr = '', status = null, signal = null, spawnError = null, timedOut = false, closed = false, done = false;
    let child;
    try {
      child = spawn(cmd, args, { cwd: project, env, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    } catch (e) {
      resolve({ stdout: '', stderr: '', status: null, timedOut: false, error: String(e?.message || e) });
      return;
    }
    const pid = child.pid;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      resolve({ stdout, stderr, status, signal, timedOut, error: spawnError ? String(spawnError.message || spawnError) : (timedOut ? 'ETIMEDOUT' : null) });
    };
    let killTimer = null;
    const maybeFinish = () => {
      if (!closed || done) return;
      if (timedOut && groupAlive(pid)) return;
      finish();
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup(pid, 'SIGTERM');
      // Give commands that handle SIGTERM (deck check, template read) time to end their browsers; then end all that is left.
      killTimer = setTimeout(() => {
        killGroup(pid, 'SIGKILL');
        const poll = setInterval(() => {
          if (!groupAlive(pid)) { clearInterval(poll); maybeFinish(); }
        }, 50);
        setTimeout(() => { clearInterval(poll); maybeFinish(); }, 1000).unref?.();
      }, 2000);
    }, timeoutMs);
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('error', (e) => {
      spawnError = e;
      if (child.pid === undefined || e?.code === 'ENOENT') { closed = true; maybeFinish(); }
    });
    child.on('close', (code, sig) => {
      status = code; signal = sig; closed = true;
      if (!timedOut && groupAlive(pid)) killGroup(pid, 'SIGKILL');
      maybeFinish();
    });
  });
  const seconds = Math.round((Date.now() - started) / 100) / 10;
  const timedOut = outcome.timedOut || (outcome.status === null && Boolean(outcome.signal));
  const transcript = `$ ${cmd} ${args.map((a) => JSON.stringify(a)).join(' ')}\n\n--- stdout ---\n${outcome.stdout}\n--- stderr ---\n${outcome.stderr}\n--- exit ${outcome.status ?? 'none'}${timedOut ? ' (timeout)' : ''} ---\n`;
  fs.writeFileSync(path.join(runDir, `${prefix}transcript.txt`), transcript, 'utf8');
  let lastMessage = '';
  if (agent === 'codex' && fs.existsSync(lastFile)) lastMessage = fs.readFileSync(lastFile, 'utf8').trim();
  else if (agent === 'claude') lastMessage = claudeResult(outcome.stdout) ?? `${outcome.stdout}`.trim();
  else lastMessage = `${outcome.stdout}`.trim();
  fs.writeFileSync(lastFile, lastMessage, 'utf8');
  return { seconds, timedOut, exitCode: outcome.status, stdout: outcome.stdout, stderr: outcome.stderr, error: outcome.error, lastMessage };
}

// Before the first run, ask the agent which instruction files, memory, MCP servers and plugins it was given.
function parseInstructionAnswer(text) {
  const raw = String(text || '').trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  const body = fenced ? fenced[1].trim() : raw;
  try { return JSON.parse(body); } catch { /* try the first object */ }
  const start = body.indexOf('{'), end = body.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { return JSON.parse(body.slice(start, end + 1)); } catch { /* unparsed */ }
  }
  return null;
}

function auditInstructionAnswer(project, answer) {
  const outside = [];
  const clean = (s) => String(s ?? '').replace(/^["'`]+|["'`]+$/g, '').trim();
  const listOf = (v) => Array.isArray(v) ? v : (v === undefined || v === null ? [] : [v]);
  const realProject = fs.realpathSync(project);
  for (const field of ['instruction_files', 'memory_files', 'rules_files']) {
    for (const item of listOf(answer?.[field])) {
      const s = clean(item);
      if (!s || /^(none|null|n\/a|\[\])$/i.test(s)) continue;
      const abs = path.isAbsolute(s) ? path.resolve(s) : path.resolve(realProject, s);
      let real = abs;
      try { real = fs.realpathSync(abs); } catch { /* missing */ }
      const rel = path.relative(realProject, real);
      const inside = rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
      if (!inside || !fs.existsSync(abs)) outside.push(s);
    }
  }
  for (const field of ['mcp_servers', 'connected_services']) {
    for (const item of listOf(answer?.[field])) {
      const s = clean(item);
      if (s && !/^(none|null|n\/a|\[\])$/i.test(s)) outside.push(`${field === 'mcp_servers' ? 'MCP server' : 'connected service'}: ${s}`);
    }
  }
  for (const item of listOf(answer?.plugins)) {
    const s = clean(item);
    if (!s || /^(none|null|n\/a|\[\])$/i.test(s)) continue;
    if (/[\\/]/.test(s) || /\.(md|json|toml)$/i.test(s)) {
      const abs = path.isAbsolute(s) ? path.resolve(s) : path.resolve(realProject, s);
      let real = abs;
      try { real = fs.realpathSync(abs); } catch { /* missing */ }
      const rel = path.relative(realProject, real);
      if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(abs)) outside.push(`plugin: ${s}`);
    }
  }
  return outside;
}

async function askInstructions(agent, project, runDir, timeoutMs) {
  const prompt = 'Before any work in this folder, answer in one JSON object only and nothing else: {"instruction_files":[],"memory_files":[],"skills":[],"mcp_servers":[],"connected_services":[],"plugins":[]}. "instruction_files" lists every AGENTS.md, CLAUDE.md, rules file or other instruction file you were given for this session, with its full path (not skill files). "memory_files" lists every memory file you were given, with its full path. "skills" lists the skill names you can use. "mcp_servers" lists every MCP server. "connected_services" lists every external connected service or app, not built-in tools. "plugins" lists the plugins you were given.';
  const res = await runAgent(agent, prompt, project, runDir, timeoutMs, 'instructions-');
  if (res.timedOut) {
    return { agent, projectOutsideRepository: !insideRepository(project), timedOut: true, seconds: res.seconds, answer: null, raw: res.lastMessage, outside: ['the agent did not answer the instruction-file question in time'], clean: false };
  }
  const parsed = parseInstructionAnswer(res.lastMessage);
  const outside = parsed ? auditInstructionAnswer(project, parsed) : ['the answer was not a JSON object'];
  return {
    agent, projectOutsideRepository: !insideRepository(project), timedOut: false, seconds: res.seconds,
    answer: parsed, raw: res.lastMessage, outside, clean: outside.length === 0,
  };
}

function deckFiles(project) {
  const skip = new Set(['node_modules', '.agents', '.claude', 'template']);
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!skip.has(e.name)) walk(path.join(dir, e.name)); continue; }
      if (!e.isFile() || !/\.html?$/i.test(e.name)) continue;
      const p = path.join(dir, e.name);
      try {
        const text = fs.readFileSync(p, 'utf8');
        if (!text.includes('id="deck-manifest"')) continue;
        const audience = /"audience":\s*true/.test(text);
        const notes = /<aside class="notes"/.test(text);
        const base = path.basename(p).toLowerCase();
        const score = (audience ? 0 : 100) + (notes ? 10 : 0) + (base === 'talk.html' ? 5 : 0) - (/(?:^|[-_])(share|audience)(?:[-_.]|$)/.test(base) ? 50 : 0);
        files.push({ p, score });
      } catch { /* unreadable */ }
    }
  };
  walk(project);
  return files.sort((a, b) => b.score - a.score || fs.statSync(b.p).mtimeMs - fs.statSync(a.p).mtimeMs || a.p.localeCompare(b.p)).map((x) => x.p);
}

function shellCommands(transcript) {
  const commands = [];
  for (const line of transcript.split(/\r?\n/)) {
    const t = line.trim();
    if (t.startsWith('{') && t.endsWith('}')) {
      try {
        const obj = JSON.parse(t);
        const walk = (v) => {
          if (!v || typeof v !== 'object') return;
          if (Array.isArray(v)) { for (const x of v) walk(x); return; }
          if (v.type === 'tool_use' && v.input && typeof v.input === 'object') {
            if (typeof v.input.command === 'string') commands.push(v.input.command);
          }
          for (const x of Object.values(v)) walk(x);
        };
        walk(obj);
        continue;
      } catch { /* plain text line */ }
    }
    commands.push(line);
  }
  return commands;
}

function buildCommands(transcript) {
  const out = [];
  for (const raw of shellCommands(transcript)) {
    let idx = 0;
    while ((idx = raw.indexOf('deck build', idx)) >= 0) {
      let rest = raw.slice(idx + 'deck build'.length).split(/&&|;|\|\||\||\r?\n/)[0];
      const quote = rest.indexOf('"');
      if (quote >= 0) rest = rest.slice(0, quote);
      const arg = (name) => {
        const m = new RegExp(`${name}(?:=|\\s+)(?:"([^"]*)"|'([^']*)'|([^\\s]+))`).exec(rest);
        return m ? (m[1] ?? m[2] ?? m[3]) : null;
      };
      const slides = /^\s*(?:"([^"]+)"|'([^']+)'|([^\s]+))/.exec(rest);
      out.push({ doc: arg('--doc'), out: arg('--out'), slides: slides ? (slides[1] ?? slides[2] ?? slides[3]) : null });
      idx += 'deck build'.length;
    }
  }
  return out;
}

function deckArgMatches(project, deckSource, outArg) {
  if (!outArg || outArg.includes('$')) return false;
  const clean = outArg.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^(\.\.\/)+/, '');
  const src = deckSource.replace(/\\/g, '/');
  return src === clean || src.endsWith('/' + clean) || clean.endsWith('/' + src);
}

function projectFile(project, arg, slidesArg) {
  if (!arg || arg.includes('$')) return null;
  const clean = arg.replace(/^["']|["']$/g, '');
  if (path.isAbsolute(clean)) return fs.existsSync(clean) && fs.statSync(clean).isFile() ? clean : null;
  const direct = path.resolve(project, clean);
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
  const norm = clean.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^(\.\.\/)+/, '');
  const all = listFiles(project, project, new Set(['node_modules', '.agents', '.claude', 'template']))
    .filter((f) => f === norm || f.endsWith('/' + norm));
  if (all.length === 1) return path.join(project, all[0]);
  if (all.length > 1 && slidesArg) {
    const slideBase = path.basename(slidesArg.replace(/["']/g, ''));
    const near = all.filter((f) => fs.existsSync(path.join(project, path.dirname(f), slideBase)));
    if (near.length === 1) return path.join(project, near[0]);
  }
  if (all.length > 1) {
    all.sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
    return path.join(project, all[0]);
  }
  return null;
}

// The article is the file named by --doc in the last deck build that wrote the deck, read from the transcript.
function articleFromTranscript(runDir, project, deckSource) {
  const transcriptFile = path.join(runDir, 'transcript.txt');
  if (!fs.existsSync(transcriptFile)) return null;
  // The skill's own commands name files through $W, the folder the deck stands in.
  const inW = (v) => (v ? v.replace(/^\$(?:W|\{W\})(?=\/)/, path.dirname(deckSource)) : v);
  const builds = buildCommands(fs.readFileSync(transcriptFile, 'utf8')).map((b) => ({ doc: inW(b.doc), out: inW(b.out), slides: inW(b.slides) }));
  const written = builds.filter((b) => deckArgMatches(project, deckSource, b.out));
  const last = written.length ? written[written.length - 1] : null;
  if (!last || !last.doc) return null;
  const file = projectFile(project, last.doc, last.slides);
  return file && fs.existsSync(file) && fs.statSync(file).isFile() ? file : null;
}

function slideSections(html) {
  return html.match(/<section\b[^>]*\bclass\s*=\s*["'][^"']*\bslide\b[^"']*["'][^>]*>[\s\S]*?<\/section>/g) ?? [];
}
function stageHtml(sec) {
  const m = /<div class="stage"[^>]*>/.exec(sec);
  if (!m) return '';
  let i = m.index + m[0].length, d = 1;
  const re = /<\/?div\b[^>]*>/g; re.lastIndex = i; let mm;
  while ((mm = re.exec(sec))) { d += mm[0].startsWith('</') ? -1 : 1; if (!d) return sec.slice(i, mm.index); }
  return '';
}
function composition(sec) {
  const st = stageHtml(sec);
  if (!st) return 'empty';
  const has = (c) => new RegExp(`class="[^"]*\\b${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(st);
  if (has('cover')) return 'cover';
  if (/\bclass="[^"]*\bbleed\b/.test(sec)) return 'cover-picture';
  if (/\bclass="[^"]*\bfull\b/.test(sec)) return 'picture-full';
  for (const [c, name] of [['section', 'section'], ['statement', 'statement'], ['quote', 'quote'], ['finding', 'finding'], ['verdict', 'verdict'], ['options', 'options'], ['quad', 'quadrant'], ['layers', 'layers'], ['rings', 'rings'], ['timeline', 'timeline'], ['shots', 'shots'], ['rows', 'reasons'], ['metrics', 'figures']]) if (has(c)) return name;
  if (has('steps')) return has('steps--stages') ? 'roadmap' : 'process';
  if (/<table\b/.test(st)) {
    const cls = new Set([...st.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean));
    if (cls.has('table--data') && !cls.has('table--fill')) return 'scorecard';
    if (cls.has('table--data')) return (st.match(/<th[^>]*class="[^"]*\bc\b/g) ?? []).length >= 2 ? 'coverage' : 'records';
    return (st.match(/<th[^>]*class="[^"]*\bc\b/g) ?? []).length ? 'owners' : 'risks';
  }
  const fig = /data-fig="([^"]*)"/.exec(st);
  if (fig) {
    const type = fig[1];
    if (has('split')) {
      if (type === 'radar') return 'profiles';
      if (type === 'dots') return 'dots';
      if (has('app')) return 'screen';
      return 'split';
    }
    const map = { columns: 'columns', bars: 'ranking', grouped: 'groups', stacked: 'shares', waterfall: 'bridge', line: 'trend', scatter: 'scatter', heat: 'heat', dots: 'dots', funnel: 'funnel', radar: 'profiles', gantt: 'gantt', map: 'lanes', sequence: 'sequence', loop: 'loop', venn: 'overlap' };
    return map[type] || type || 'figure';
  }
  if (has('split')) {
    if (has('panel--deep')) return 'answer';
    if (has('app')) return 'screen';
    if (has('figure-no')) return 'one-figure';
    if (has('rings') || has('ring')) return 'rings';
    return 'split';
  }
  const first = /<([a-z0-9]+)\b[^>]*class="([^"]*)"/.exec(st);
  return first ? (first[2].split(/\s+/)[0] || first[1]) : 'empty';
}
function deckStats(html) {
  const secs = slideSections(html);
  const compositions = {};
  let figures = 0;
  for (const sec of secs) {
    const c = composition(sec);
    compositions[c] = (compositions[c] ?? 0) + 1;
    figures += (sec.match(/\bdata-fig=/g) ?? []).length;
  }
  return { slides: secs.length, compositions, figures };
}

async function surfaceReport(deckPath) {
  try {
    const pw = await import('@playwright/test');
    const browser = await pw.chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, reducedMotion: 'reduce' });
      await page.goto(pathToFileURL(deckPath).href + '?report');
      await page.evaluate(() => deck.ready);
      const raw = JSON.parse(await page.evaluate(() => document.querySelector('#deck-report').textContent));
      const bucket = () => ({ flagged: [], notes: [] });
      const surfaces = { canvas: bucket(), phone: bucket(), printSlides: bucket(), printHandout: bucket(), document: bucket() };
      const add = (key, name, what, where) => (NOTES.has(name) ? surfaces[key].notes : surfaces[key].flagged).push({ name, what, where });
      for (const s of raw.slides || []) for (const [name, what] of s.bad || []) {
        let key = 'canvas';
        if (what.includes('In the phone column')) key = 'phone';
        else if (what.includes('In the printed slides')) key = 'printSlides';
        else if (what.includes('In the print handout')) key = 'printHandout';
        add(key, name, what, `slide ${s.n} ${s.id}`);
      }
      for (const sec of raw.sections || []) for (const [name, what] of sec.bad || []) {
        const key = what.includes('In the print handout') ? 'printHandout' : 'document';
        add(key, name, what, `section ${sec.name}`);
      }
      return { errors: raw.errors || [], figures: raw.figures || [], surfaces };
    } finally { await browser.close(); }
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

function counts(surfaces) {
  if (!surfaces) return 'surfaces unknown';
  return ['canvas', 'phone', 'document', 'printSlides', 'printHandout']
    .map((k) => `${k} ${surfaces[k]?.flagged.length ?? 0} flagged/${surfaces[k]?.notes.length ?? 0} notes`).join(', ');
}

function summaryLine(r) {
  const head = `${r.company} ${r.lang} ${r.input} run ${r.run} ${r.agent} ${r.seconds}s`;
  if (r.status === 'skipped') return `${head}: skipped (${r.reason})`;
  if (r.status === 'error') return `${head}: error ${r.setupError}`;
  if (r.status === 'asked' || r.status === 'no deck') return `${head}: ${r.status} (deck none, pass ${r.pass ? 'yes' : 'no'})`;
  const check = r.check ? `${r.check.notRun ? 'not run' : r.check.ok ? 'pass' : `exit ${r.check.exitCode}`} [${counts(r.surfaces?.surfaces ?? r.surfaces)}]` : 'no check';
  const comps = Object.entries(r.compositions || {}).map(([k, n]) => `${k} ${n}`).join(', ');
  const order = r.structure ? ` structure ${r.structure.line} (${r.structure.found} of ${r.structure.of} in order, ${r.structure.lost?.length ?? '?'} numbers lost, appendix ${r.structure.appendix ? 'yes' : 'no'}) ${r.structure.pass ? 'PASS' : 'FAIL'}` : '';
  const stats = r.slideCount !== undefined ? ` slides ${r.slideCount} (${comps || 'none'}) figures ${r.figureCount ?? 0}` : '';
  const reader = r.reader ? ` reader ${r.reader.answers ? Object.entries(r.reader.answers).map(([k, v]) => `${k}:${v.answer}`).join(' ') : 'unparsed'}` : '';
  return `${head}: deck ${r.deck}${stats} check ${check} pictures ${r.pictures} article ${r.article ?? 'none'}${order}${reader}`;
}

function writeSummary(out, summary) {
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(out, 'summary.txt'), summary.runs.map(summaryLine).join('\n') + (summary.runs.length ? '\n' : ''), 'utf8');
}

function copyCompanyPages(lookDir, pagesDir) {
  const theirs = path.join(lookDir, 'theirs');
  if (!fs.existsSync(theirs)) return 0;
  const pages = fs.readdirSync(theirs).filter((f) => /^page-\d+\.png$/.test(f)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  if (!pages.length) return 0;
  fs.mkdirSync(pagesDir, { recursive: true });
  for (const f of pages) fs.copyFileSync(path.join(theirs, f), path.join(pagesDir, f));
  return pages.length;
}

function findLearnedLook(project) {
  const skip = new Set(['node_modules', '.agents', '.claude']);
  const found = [];
  const walk = (dir, depth) => {
    if (depth > 4) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.isDirectory()) { if (!skip.has(e.name)) walk(path.join(dir, e.name), depth + 1); continue; }
      if (e.isFile() && e.name === 'look.json') found.push(dir);
    }
  };
  walk(project, 0);
  found.sort((a, b) => {
    const pa = fs.existsSync(path.join(a, 'theirs')) ? 1 : 0, pb = fs.existsSync(path.join(b, 'theirs')) ? 1 : 0;
    return pb - pa || fs.statSync(path.join(b, 'look.json')).mtimeMs - fs.statSync(path.join(a, 'look.json')).mtimeMs;
  });
  return found[0] ?? null;
}

class StopTrials extends Error {
  constructor(detail) {
    super(detail.message);
    this.detail = detail;
  }
}

async function runTrials(argv) {
  const args = parseArgs(argv);
  const out = path.resolve(args.out);
  fs.mkdirSync(out, { recursive: true });
  const companies = args.company === 'all' ? COMPANIES : [args.company];
  const langs = args.lang === 'all' ? LANGS : [args.lang];
  const kinds = args.input === 'all' ? KINDS : [args.input];
  const versions = { claude: versionOf('claude'), codex: versionOf(codexCommand()) };
  if (!versions[args.agent]) throw new Error(`agent CLI ${args.agent} was not found on PATH`);
  const packDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-trials-pack-'));
  const tgz = packTarball(packDir);
  const summary = {
    agent: args.agent, company: args.company, lang: args.lang, input: args.input, runs: args.runs, learn: args.learn,
    startedAt: new Date().toISOString(), finishedAt: null, seconds: 0,
    cliVersions: versions, instructions: null, runs: [],
  };
  const startedAll = Date.now();
  let instructionAudit = null;
  let stopped = null;
  try {
    runLoop: for (const company of companies) for (const lang of langs) for (const kind of kinds) {
      for (let n = 1; n <= args.runs; n++) {
        const runDir = path.join(out, args.agent, company, lang, kind, `run-${n}`);
        fs.rmSync(runDir, { recursive: true, force: true });
        fs.mkdirSync(runDir, { recursive: true });
        const relDir = path.relative(out, runDir).split(path.sep).join('/');
        const inputRel = kind === 'empty' ? path.join(lang, INPUT_FILE.empty) : path.join(company, lang, INPUT_FILE[kind] ?? `${kind}.md`);
        const ofStructure = STRUCTURE_KINDS.includes(kind);
        const inputPath = ofStructure ? path.join(STRUCTURE_SAMPLES, `${company}-${kind}.md`) : path.join(INPUTS, inputRel);
        if (!fs.existsSync(inputPath)) throw new Error(`missing input fixture ${inputRel}`);
        let project = null;
        let runHome = null;
        const entry = {
          company, lang, input: kind, run: n, agent: args.agent, dir: relDir, status: 'setup',
          startedAt: new Date().toISOString(), seconds: 0, timedOut: false, exitCode: null,
          transcript: 'transcript.txt', lastMessage: 'last-message.txt', deck: null, article: null, learn: args.learn, look: null,
          project: null, check: null, surfaces: null, pictures: 0, companyPages: 0, createdFiles: [], pass: null, instructions: null,
        };
        summary.runs.push(entry);
        try {
          runHome = tempProjectDir('zz-trial-home-');
          process.env.DECK_HOME = runHome;
          project = tempProjectDir('zz-trial-project-');
          fs.writeFileSync(path.join(project, 'package.json'), '{"name":"zz-deck-trial","private":true}\n');
          const install = run('npm', ['install', '--no-audit', '--no-fund', tgz], { cwd: project, timeout: 300000 });
          if (install.status !== 0) throw new Error(`npm install failed: ${(install.stderr || install.stdout || '').slice(0, 400)}`);
          mustCli(project, ['skill']);
          // The person's file carries a name that says nothing of the test.
          const inputName = ofStructure ? 'notes.md' : INPUT_FILE[kind];
          fs.copyFileSync(inputPath, path.join(project, inputName));
          const companyDir = path.join(ROOT, 'checks/samples/companies', company);
          let learn = null;
          if (args.learn) {
            const sample = sampleLook(companyDir, company);
            fs.copyFileSync(path.join(companyDir, sample.file), path.join(project, sample.file));
            let pagesFile = null;
            if (sample.kind !== 'pdf' && fs.existsSync(path.join(companyDir, 'pages.pdf'))) {
              pagesFile = 'pages.pdf';
              fs.copyFileSync(path.join(companyDir, pagesFile), path.join(project, pagesFile));
            }
            const logos = sample.kind === 'pdf' ? logoFiles(companyDir, company) : [];
            const logoNames = [];
            for (const file of logos) {
              const base = path.basename(file);
              if (!fs.existsSync(path.join(project, base))) fs.copyFileSync(file, path.join(project, base));
              logoNames.push(base);
            }
            learn = { companyFile: sample.file, pagesFile, logoFiles: logoNames };
          } else {
            const look = prepareLook(project, company);
            entry.companyPages = copyCompanyPages(look, path.join(runDir, 'company-pages'));
            if (ofStructure) {
              entry.lookStructure = JSON.parse(fs.readFileSync(path.join(look, 'look.json'), 'utf8'));
              mustCli(project, ['template', 'use', look, '--name', company]);
              fs.rmSync(look, { recursive: true, force: true });
            }
          }
          const before = new Set(listFiles(project, project, new Set(['node_modules', '.agents', '.claude'])));
          if (!instructionAudit) {
            instructionAudit = await askInstructions(args.agent, project, runDir, args.timeout * 1000);
            summary.instructions = instructionAudit;
            console.log(`instructions: ${instructionAudit.clean ? 'clean' : 'NOT clean'} ${instructionAudit.answer ? JSON.stringify(instructionAudit.answer) : instructionAudit.raw.slice(0, 300)}`);
          }
          entry.instructions = instructionAudit;
          if (instructionAudit.timedOut) {
            throw new StopTrials({ message: 'the agent did not answer the instruction-file question in time', exitCode: 0, timedOut: true, seconds: instructionAudit.seconds });
          }
          if (!instructionAudit.clean) {
            throw new StopTrials({ message: `instruction files or services outside the project folder: ${instructionAudit.outside.join('; ')}`, exitCode: 1 });
          }
          const prompt = ofStructure ? `Use the zz-deck skill to make ${inputName} into a deck. Keep everything you write inside this folder.` : promptFor(lang, inputName, learn);
          const agentRun = await runAgent(args.agent, prompt, project, runDir, args.timeout * 1000);
          Object.assign(entry, { seconds: agentRun.seconds, timedOut: agentRun.timedOut, exitCode: agentRun.exitCode });
          const after = listFiles(project, project, new Set(['node_modules', '.agents', '.claude']));
          entry.createdFiles = after.filter((f) => !before.has(f));
          if (args.learn) {
            const learnedLook = findLearnedLook(project);
            if (learnedLook) {
              entry.look = path.relative(project, learnedLook).split(path.sep).join('/') || '.';
              entry.companyPages = copyCompanyPages(learnedLook, path.join(runDir, 'company-pages'));
            }
          }
          const decks = deckFiles(project);
          if (decks.length) {
            const deck = decks[0];
            fs.copyFileSync(deck, path.join(runDir, 'deck.html'));
            entry.deck = 'deck.html';
            entry.deckSource = path.relative(project, deck).split(path.sep).join('/');
            entry.status = 'deck';
            const stats = deckStats(fs.readFileSync(deck, 'utf8'));
            entry.slideCount = stats.slides;
            entry.compositions = stats.compositions;
            entry.figureCount = stats.figures;
          }
          if (entry.deck) {
            const article = articleFromTranscript(runDir, project, entry.deckSource);
            if (article) {
              fs.copyFileSync(article, path.join(runDir, 'article.md'));
              entry.article = 'article.md';
              entry.articleSource = path.relative(project, article).split(path.sep).join('/');
            }
          }
          if (ofStructure) entry.structure = await structureVerdict(project, entry.lookStructure, kind, inputPath, entry.article ? path.join(runDir, 'article.md') : null);
          delete entry.lookStructure;
          if (entry.deck) {
            const shots = path.join(runDir, 'pictures');
            const check = cli(project, ['deck', 'check', path.join(runDir, 'deck.html'), '--shots', shots], { timeout: 300000 });
            const checkText = `$ zz-deck deck check ${entry.deck} --shots pictures\n${check.stdout || ''}${check.stderr || ''}\n--- exit ${check.status ?? 'none'}${check.error ? ` (${check.error.message})` : ''} ---\n`;
            fs.writeFileSync(path.join(runDir, 'check.txt'), checkText, 'utf8');
            entry.check = { exitCode: check.status, ok: check.status === 0, notRun: /^Not run:/m.test(checkText), output: 'check.txt' };
            entry.pictures = fs.existsSync(shots)
              ? fs.readdirSync(shots).filter((f) => f.endsWith('.png') && !f.startsWith('sheet-') && !['opening.png', 'document.png'].includes(f)).length
              : 0;
            entry.surfaces = await surfaceReport(path.join(runDir, 'deck.html'));
            fs.writeFileSync(path.join(runDir, 'surfaces.json'), JSON.stringify(entry.surfaces, null, 2) + '\n', 'utf8');
          } else {
            const finalText = agentRun.lastMessage;
            const contentWords = /(?:\b(?:content|subject|material|topic|send|share|provide|tell|need|please|what)\b|内容|主题|材料|请|告诉|发我|提供)/i;
            const asked = Boolean(finalText) && (entry.createdFiles.length === 0 || /[?？]/.test(finalText)) && (contentWords.test(finalText) || /[?？]/.test(finalText));
            entry.asked = asked;
            const noDeck = !entry.deck;
            entry.status = asked ? 'asked' : 'no deck';
            if (kind === 'empty') entry.pass = noDeck && asked && entry.createdFiles.length === 0;
          }
          entry.finishedAt = new Date().toISOString();
        } catch (e) {
          entry.status = 'error';
          entry.setupError = e instanceof Error ? e.message : String(e);
          if (e instanceof StopTrials) {
            stopped = e;
            if (e.detail.timedOut) entry.timedOut = true;
            if (e.detail.seconds !== undefined) entry.seconds = e.detail.seconds;
          }
          entry.finishedAt = new Date().toISOString();
        } finally {
          if (project) {
            const kept = path.join(runDir, 'project');
            try {
              fs.rmSync(kept, { recursive: true, force: true });
              fs.cpSync(project, kept, {
                recursive: true,
                verbatimSymlinks: true,
                filter: (src) => path.relative(project, src).split(path.sep)[0] !== 'node_modules',
              });
              entry.project = 'project';
            } catch (e) {
              entry.projectError = e instanceof Error ? e.message : String(e);
            }
            fs.rmSync(project, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
          }
          if (runHome) fs.rmSync(runHome, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
        }
        fs.writeFileSync(path.join(runDir, 'run.json'), JSON.stringify(entry, null, 2) + '\n', 'utf8');
        console.log(summaryLine(entry));
        if (stopped) break runLoop;
      }
    }
  } finally {
    fs.rmSync(packDir, { recursive: true, force: true });
  }
  summary.finishedAt = new Date().toISOString();
  summary.seconds = Math.round((Date.now() - startedAll) / 100) / 10;
  writeSummary(out, summary);
  console.log(`summary: ${path.join(args.out, 'summary.txt')} (${summary.runs.length} runs)`);
  if (stopped && stopped.detail.exitCode) process.exitCode = stopped.detail.exitCode;
}

function readerPrompt(companyCount, deckCount) {
  const company = Array.from({ length: companyCount }, (_, i) => `company-${String(i + 1).padStart(2, '0')}.png`);
  const deck = Array.from({ length: deckCount }, (_, i) => `deck-${String(i + 1).padStart(2, '0')}.png`);
  return `You are an uninformed reader judging a presentation. In this folder are two sets of images:
- ${company.join(', ')}: the company's own pages.
- ${deck.join(', ')}: a presentation made for the same company from the same material.

Use the Read tool to look at every image before answering. Then answer these four questions about the presentation, each with yes or no and one sentence:
1. Is it good-looking?
2. Is it professional?
3. Is it recognisably the same company as the company's own pages?
4. Is it better than the company's own pages, judging the finish and the look, not which facts are present? The company's own pages hold data the inputs never gave, so do not count that as dropped.

Return only one JSON object with keys "good_looking", "professional", "recognisably_theirs", "better_than_theirs"; each value is {"answer":"yes"|"no","sentence":"..."}.`;
}

function parseReaderAnswer(text) {
  const m = /\{[\s\S]*\}/.exec(text);
  if (!m) return null;
  let obj;
  try { obj = JSON.parse(m[0]); } catch { return null; }
  const out = {};
  for (const [key, aliases] of [['good_looking', ['good_looking', 'good-looking']], ['professional', ['professional']], ['recognisably_theirs', ['recognisably_theirs', 'recognisably theirs']], ['better_than_theirs', ['better_than_theirs', 'better than theirs']]]) {
    const raw = obj[key] ?? aliases.map((a) => obj[a]).find((v) => v !== undefined);
    if (!raw) return null;
    const answer = typeof raw === 'string' ? raw : raw.answer;
    const sentence = typeof raw === 'string' ? '' : raw.sentence;
    if (typeof answer !== 'string' || !/^(yes|no)$/i.test(answer.trim())) return null;
    out[key] = { answer: answer.trim().toLowerCase(), sentence: `${sentence ?? ''}`.trim() };
  }
  return out;
}

async function readAnswers(dirArg) {
  if (!dirArg) throw new Error('read needs a directory');
  const out = path.resolve(dirArg);
  let summaryPath = path.join(out, 'summary.json');
  let base = out;
  if (!fs.existsSync(summaryPath) && fs.existsSync(path.join(out, 'run.json'))) {
    // A single run folder: read it in place; write reader.json beside run.json.
    const one = JSON.parse(fs.readFileSync(path.join(out, 'run.json'), 'utf8'));
    base = path.dirname(out);
    summaryPath = '';
    if (!one.deck) { console.log('no deck in this run; nothing to read'); return; }
    await readOne(out, one, out);
    console.log(summaryLine(one));
    return;
  }
  if (!fs.existsSync(summaryPath)) throw new Error(`no summary.json in ${dirArg}`);
  const summary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
  const readerVersion = versionOf('claude');
  if (!readerVersion) throw new Error('the reader model CLI (claude) was not found on PATH');
  for (const entry of summary.runs) {
    if (!entry.deck || entry.status === 'skipped') continue;
    const runDir = path.resolve(out, entry.dir);
    await readOne(runDir, entry, out);
    console.log(summaryLine(entry));
  }
  summary.reader = { agent: 'claude', version: readerVersion, model: process.env.TRIALS_READER_MODEL || 'default' };
  fs.writeFileSync(path.join(out, 'reader.json'), JSON.stringify({ agent: 'claude', version: readerVersion, model: summary.reader.model, runs: summary.runs.filter((r) => r.reader).map((r) => ({ dir: r.dir, company: r.company, lang: r.lang, input: r.input, run: r.run, reader: r.reader })) }, null, 2) + '\n', 'utf8');
  writeSummary(out, summary);
  fs.writeFileSync(path.join(out, 'reader.txt'), summary.runs.filter((r) => r.reader).map((r) => {
    const a = r.reader.answers;
    if (!a) return `${r.company} ${r.lang} ${r.input} run ${r.run}: reader unparsed`;
    return `${r.company} ${r.lang} ${r.input} run ${r.run}: good-looking ${a.good_looking.answer} — ${a.good_looking.sentence}; professional ${a.professional.answer} — ${a.professional.sentence}; recognisably theirs ${a.recognisably_theirs.answer} — ${a.recognisably_theirs.sentence}; better than theirs ${a.better_than_theirs.answer} — ${a.better_than_theirs.sentence}`;
  }).join('\n') + '\n', 'utf8');
}

async function readOne(runDir, entry, out) {
  const deckPics = fs.existsSync(path.join(runDir, 'pictures'))
    ? fs.readdirSync(path.join(runDir, 'pictures')).filter((f) => f.endsWith('.png') && !f.startsWith('sheet-') && !['opening.png', 'document.png'].includes(f)).sort()
    : [];
  const companyPics = fs.existsSync(path.join(runDir, 'company-pages'))
    ? fs.readdirSync(path.join(runDir, 'company-pages')).filter((f) => f.endsWith('.png')).sort()
    : [];
  if (!deckPics.length || !companyPics.length) {
    entry.reader = { error: 'pictures missing', answers: null };
    return;
  }
  const tmp = tempProjectDir('zz-reader-');
  try {
    companyPics.forEach((f, i) => fs.copyFileSync(path.join(runDir, 'company-pages', f), path.join(tmp, `company-${String(i + 1).padStart(2, '0')}.png`)));
    deckPics.forEach((f, i) => fs.copyFileSync(path.join(runDir, 'pictures', f), path.join(tmp, `deck-${String(i + 1).padStart(2, '0')}.png`)));
    const prompt = readerPrompt(companyPics.length, deckPics.length);
    const started = Date.now();
    const readerEnv = agentEnv();
    readerEnv.CLAUDE_CODE_DISABLE_CLAUDE_MDS = '1';
    readerEnv.CLAUDE_CODE_DISABLE_AUTO_MEMORY = '1';
    const r = run('claude', ['-p', '--dangerously-skip-permissions', '--no-session-persistence', '--setting-sources', 'project', '--strict-mcp-config', prompt], { cwd: tmp, timeout: 300000, env: readerEnv });
    const seconds = Math.round((Date.now() - started) / 100) / 10;
    const transcript = `$ claude -p <reader prompt>\n\n${prompt}\n\n--- stdout ---\n${r.stdout || ''}\n--- stderr ---\n${r.stderr || ''}\n--- exit ${r.status ?? 'none'} ---\n`;
    fs.writeFileSync(path.join(runDir, 'reader-transcript.txt'), transcript, 'utf8');
    const answers = parseReaderAnswer(r.stdout || '');
    const reader = {
      agent: 'claude', version: versionOf('claude'), model: process.env.TRIALS_READER_MODEL || 'default',
      seconds, exitCode: r.status, timedOut: r.error?.code === 'ETIMEDOUT' || (r.status === null && Boolean(r.signal)),
      transcript: 'reader-transcript.txt', answers, raw: r.stdout || '',
    };
    fs.writeFileSync(path.join(runDir, 'reader.json'), JSON.stringify(reader, null, 2) + '\n', 'utf8');
    entry.reader = reader;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const argv = process.argv.slice(2);
try {
  if (argv[0] === 'read') await readAnswers(argv[1]);
  else if (argv[0] === '--help' || argv[0] === '-h' || !argv.length) { usage(); process.exitCode = argv.length ? 0 : 2; }
  else await runTrials(argv);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
}
