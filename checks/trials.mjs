#!/usr/bin/env node
// Runs the MAKE trials: headless agents build a deck from each input in a fresh project with the packaged skill.
// Usage: node checks/trials.mjs --agent <claude|codex> --company <id|all> --lang <zh-CN|en-US|all>
//          --input <brief|plain|docx|pdf|notes|empty|all> --runs <n> --out <dir>
//        node checks/trials.mjs read <dir>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const INPUTS = path.join(ROOT, 'checks/samples/inputs');
const COMPANIES = ['brimmel', 'eskerlune', 'tarvenby', 'hadrevin', 'wrenholt', 'lumaquill'];
const LANGS = ['zh-CN', 'en-US'];
const KINDS = ['brief', 'plain', 'docx', 'pdf', 'notes', 'empty'];
const INPUT_FILE = { brief: 'brief.md', plain: 'plain.pptx', docx: 'long.docx', pdf: 'long.pdf', notes: 'notes.txt', empty: 'empty.md' };
const POWERPOINT_LOOKS = new Set(['brimmel', 'eskerlune', 'tarvenby', 'hadrevin']);
const SKIP_FOR_TEMPLATE_3 = new Set(['wrenholt', 'lumaquill']);
const NOTES = new Set(['Fill', 'Mark', 'Number', 'Label', 'Contrast note']);
const CLI_PACKAGE = path.join(ROOT, 'packages/deck');
const GENERAL_FONT = path.join(ROOT, 'packages/deck/assets/templates/general/fonts/sora-variable.woff2');
const GENERAL_OFL = path.join(ROOT, 'packages/deck/assets/templates/general/fonts/OFL.txt');

function usage() {
  console.log(`usage:
  node checks/trials.mjs --agent <claude|codex> --company <id|all> --lang <zh-CN|en-US|all>
                        --input <${KINDS.join('|')}|all> --runs <n> --out <dir>
  node checks/trials.mjs read <dir>`);
}

function parseArgs(argv) {
  const out = { agent: '', company: 'all', lang: 'all', input: 'all', runs: 1, out: '', timeout: 900 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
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
  if (out.input !== 'all' && !KINDS.includes(out.input)) throw new Error(`unknown input kind: ${out.input}`);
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

function normName(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, ''); }

// The same stand-in agent pass that checks/template-proof.mjs uses: chosen items to named defaults and
// stand-in font files, then a house line; called after `template read` so the look can be sealed and checked.
function standIn(dir, companyDir) {
  const lookFile = path.join(dir, 'look.json');
  const look = JSON.parse(fs.readFileSync(lookFile, 'utf8'));
  const pages = fs.existsSync(path.join(dir, 'theirs'))
    ? fs.readdirSync(path.join(dir, 'theirs')).filter((f) => /^page-\d+\.png$/.test(f)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))
    : [];
  const page = pages[0] ?? 'page-1.png';
  const chosen = (value) => ({ value, from: 'chosen', page });
  const m = look.material;
  m.parts.keyCard = { ground: chosen('ink'), ink: chosen('white'), rule: chosen('hair'), em: chosen('accent') };
  m.parts.tableHead = { color: chosen('ink'), ground: chosen('white'), rule: chosen('ink') };
  m.parts.figureMain = { color: chosen('accent') };
  m.parts.cornerFactor = chosen(1);
  m.parts.figureFace = chosen('figure');
  m.parts.emphasis = { color: chosen('accent') };
  m.parts.mark = { color: chosen('accent') };
  m.forms.numbers = chosen('rules');
  m.forms.sectionMark = chosen('rule');
  const fontsDir = path.join(dir, 'fonts');
  fs.mkdirSync(fontsDir, { recursive: true });
  const pools = [path.join(companyDir, 'fonts'), path.join(companyDir, '..', 'fonts-han')].filter((d) => fs.existsSync(d));
  const all = pools.flatMap((pool) => fs.readdirSync(pool).map((f) => ({ file: path.join(pool, f), name: f })));
  const fonts = all.filter((f) => /\.(ttf|otf|woff2?)$/i.test(f.name));
  const licences = all.filter((f) => /^(ofl|license|licence)/i.test(f.name));
  for (const face of m.faces ?? []) {
    const fn = normName(face.family.value);
    const matches = fonts.filter((f) => {
      const base = normName(f.name.replace(/\.[^.]+$/, ''));
      return base.startsWith(fn) || fn.startsWith(base.replace(/[-_](regular|bold|semibold|italic|medium|light)$/i, ''));
    }).sort((a, b) => a.name.localeCompare(b.name));
    if (matches.length) {
      const pick = (weight) => {
        const w = String(weight);
        const tag = w === '700' ? /bold|black|heavy|semibold|600/i : /regular|normal|400|500|book/i;
        return matches.find((f) => tag.test(f.name)) ?? matches.find((f) => f.name === matches[0].name);
      };
      const lic = licences.find((l) => normName(l.name).includes(fn) || fn.includes(normName(l.name).replace(/^(ofl|license|licence)/, '').replace(/\.[^.]+$/, '')));
      const licTarget = lic ? `fonts/${lic.name}` : '';
      if (lic && !fs.existsSync(path.join(fontsDir, lic.name))) fs.copyFileSync(lic.file, path.join(fontsDir, lic.name));
      face.standIn = { value: false, from: 'read' };
      delete face.standsFor;
      for (const w of face.weights) {
        const f = pick(w.weight.value) ?? matches[0];
        if (f && !fs.existsSync(path.join(fontsDir, f.name))) fs.copyFileSync(f.file, path.join(fontsDir, f.name));
        if (f) w.file = chosen(`fonts/${f.name}`);
        if (licTarget) w.licence = chosen(licTarget);
      }
    } else {
      const name = face.family.value;
      face.standIn = chosen(true);
      face.standsFor = chosen(name);
      fs.copyFileSync(GENERAL_FONT, path.join(fontsDir, 'sora-variable.woff2'));
      fs.copyFileSync(GENERAL_OFL, path.join(fontsDir, 'OFL.txt'));
      for (const w of face.weights) {
        w.file = chosen('fonts/sora-variable.woff2');
        w.licence = chosen('fonts/OFL.txt');
      }
    }
  }
  look.house = [`${page} | * | Keep the look at its own size and keep its required label readable.`];
  look.source.fingerprint = {};
  look.source.sealed = { by: '', at: '' };
  fs.writeFileSync(lookFile, JSON.stringify(look, null, 2) + '\n');
}

function prepareLook(project, id) {
  const companyDir = path.join(ROOT, 'checks/samples/companies', id);
  const pptx = fs.readdirSync(companyDir).filter((f) => /\.pptx?$/i.test(f)).sort()[0];
  if (!pptx) throw new Error(`no PowerPoint template found for ${id}`);
  const pages = path.join(companyDir, 'pages.pdf');
  const look = path.join(project, 'template');
  const args = ['template', 'read', path.join(companyDir, pptx), '--out', look];
  if (fs.existsSync(pages)) args.push('--pages', pages);
  mustCli(project, args);
  standIn(look, companyDir);
  mustCli(project, ['template', 'seal', look, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
  const checked = mustCli(project, ['template', 'check', look]);
  if (!/passes check/.test(`${checked.stdout}${checked.stderr}`)) throw new Error(`template check did not pass for ${id}`);
  return look;
}

function promptFor(lang, inputFile) {
  if (lang === 'zh-CN') return `请用 template/look.json 里的公司模板，把 ${inputFile} 做成一份演示文稿。`;
  return `Please make me a presentation from ${inputFile}, using the company template in template/look.json.`;
}

function runAgent(agent, prompt, project, runDir, timeoutMs) {
  const started = Date.now();
  const lastFile = path.join(runDir, 'last-message.txt');
  let cmd, args;
  if (agent === 'claude') {
    cmd = 'claude';
    args = ['-p', '--dangerously-skip-permissions', '--no-session-persistence', '--setting-sources', 'project', prompt];
  } else {
    cmd = 'codex';
    args = ['exec', '--skip-git-repo-check', '--dangerously-bypass-approvals-and-sandbox', '--ephemeral', '--ignore-user-config', '--color', 'never', '-o', lastFile, prompt];
  }
  const r = run(cmd, args, { cwd: project, timeout: timeoutMs, env: agentEnv() });
  const seconds = Math.round((Date.now() - started) / 100) / 10;
  const timedOut = r.error?.code === 'ETIMEDOUT' || (r.status === null && Boolean(r.signal));
  const transcript = `$ ${cmd} ${args.map((a) => JSON.stringify(a)).join(' ')}\n\n--- stdout ---\n${r.stdout || ''}\n--- stderr ---\n${r.stderr || ''}\n--- exit ${r.status ?? 'none'}${timedOut ? ' (timeout)' : ''} ---\n`;
  fs.writeFileSync(path.join(runDir, 'transcript.txt'), transcript, 'utf8');
  let lastMessage = '';
  if (agent === 'codex' && fs.existsSync(lastFile)) lastMessage = fs.readFileSync(lastFile, 'utf8').trim();
  else lastMessage = `${r.stdout || ''}`.trim();
  if (agent === 'claude') fs.writeFileSync(lastFile, lastMessage, 'utf8');
  return { seconds, timedOut, exitCode: r.status, stdout: r.stdout || '', stderr: r.stderr || '', error: r.error ? String(r.error.message || r.error) : null, lastMessage };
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

function findArticle(project, inputFile) {
  const skip = new Set(['node_modules', '.agents', '.claude', 'template']);
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!skip.has(e.name)) walk(path.join(dir, e.name)); continue; }
      if (!e.isFile() || !/\.md$/i.test(e.name)) continue;
      const p = path.join(dir, e.name);
      if (path.relative(project, p).split(path.sep).join('/') === inputFile) continue;
      files.push(p);
    }
  };
  walk(project);
  files.sort((a, b) => {
    const aName = path.basename(a).toLowerCase().includes('article') ? 0 : 1;
    const bName = path.basename(b).toLowerCase().includes('article') ? 0 : 1;
    return aName - bName || fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs || a.localeCompare(b);
  });
  return files[0] ?? null;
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
  const check = r.check ? `${r.check.ok ? 'pass' : `exit ${r.check.exitCode}`} [${counts(r.surfaces?.surfaces ?? r.surfaces)}]` : 'no check';
  const reader = r.reader ? ` reader ${r.reader.answers ? Object.entries(r.reader.answers).map(([k, v]) => `${k}:${v.answer}`).join(' ') : 'unparsed'}` : '';
  return `${head}: deck ${r.deck} check ${check} pictures ${r.pictures} article ${r.article ?? 'none'}${reader}`;
}

function writeSummary(out, summary) {
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(out, 'summary.txt'), summary.runs.map(summaryLine).join('\n') + (summary.runs.length ? '\n' : ''), 'utf8');
}

async function runTrials(argv) {
  const args = parseArgs(argv);
  const out = path.resolve(args.out);
  fs.mkdirSync(out, { recursive: true });
  const companies = args.company === 'all' ? COMPANIES : [args.company];
  const langs = args.lang === 'all' ? LANGS : [args.lang];
  const kinds = args.input === 'all' ? KINDS : [args.input];
  const versions = { claude: versionOf('claude'), codex: versionOf('codex') };
  if (!versions[args.agent]) throw new Error(`agent CLI ${args.agent} was not found on PATH`);
  const packDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-trials-pack-'));
  const tgz = packTarball(packDir);
  const summary = {
    agent: args.agent, company: args.company, lang: args.lang, input: args.input, runs: args.runs,
    startedAt: new Date().toISOString(), finishedAt: null, seconds: 0,
    cliVersions: versions, runs: [],
  };
  const startedAll = Date.now();
  try {
    for (const company of companies) for (const lang of langs) for (const kind of kinds) {
      for (let n = 1; n <= args.runs; n++) {
        const runDir = path.join(out, args.agent, company, lang, kind, `run-${n}`);
        fs.rmSync(runDir, { recursive: true, force: true });
        fs.mkdirSync(runDir, { recursive: true });
        const relDir = path.relative(out, runDir).split(path.sep).join('/');
        if (SKIP_FOR_TEMPLATE_3.has(company)) {
          const reason = `${company} uses a Word/PDF template; TEMPLATE-3 has not landed`;
          const entry = { company, lang, input: kind, run: n, agent: args.agent, dir: relDir, status: 'skipped', reason, seconds: 0, deck: null };
          summary.runs.push(entry);
          console.log(`skipped ${company} ${lang} ${kind} run ${n}: ${reason}`);
          continue;
        }
        const inputRel = kind === 'empty' ? path.join(lang, INPUT_FILE.empty) : path.join(company, lang, INPUT_FILE[kind]);
        const inputPath = path.join(INPUTS, inputRel);
        if (!fs.existsSync(inputPath)) throw new Error(`missing input fixture ${inputRel}`);
        const project = path.join(runDir, 'project');
        fs.mkdirSync(project, { recursive: true });
        const entry = {
          company, lang, input: kind, run: n, agent: args.agent, dir: relDir, status: 'setup',
          startedAt: new Date().toISOString(), seconds: 0, timedOut: false, exitCode: null,
          transcript: 'transcript.txt', lastMessage: 'last-message.txt', deck: null, article: null,
          check: null, surfaces: null, pictures: 0, companyPages: 0, createdFiles: [], pass: null,
        };
        summary.runs.push(entry);
        try {
          fs.writeFileSync(path.join(project, 'package.json'), '{"name":"zz-deck-trial","private":true}\n');
          const install = run('npm', ['install', '--no-audit', '--no-fund', tgz], { cwd: project, timeout: 300000 });
          if (install.status !== 0) throw new Error(`npm install failed: ${(install.stderr || install.stdout || '').slice(0, 400)}`);
          mustCli(project, ['skill']);
          const inputName = INPUT_FILE[kind];
          fs.copyFileSync(inputPath, path.join(project, inputName));
          if (!POWERPOINT_LOOKS.has(company)) throw new Error(`${company} has no PowerPoint look for TEMPLATE-2`);
          const look = prepareLook(project, company);
          const pagesDir = path.join(runDir, 'company-pages');
          const theirs = path.join(look, 'theirs');
          if (fs.existsSync(theirs)) {
            const pages = fs.readdirSync(theirs).filter((f) => /^page-\d+\.png$/.test(f)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
            fs.mkdirSync(pagesDir, { recursive: true });
            for (const f of pages) fs.copyFileSync(path.join(theirs, f), path.join(pagesDir, f));
            entry.companyPages = pages.length;
          }
          const before = new Set(listFiles(project, project, new Set(['node_modules', '.agents', '.claude'])));
          const prompt = promptFor(lang, inputName);
          const agentRun = runAgent(args.agent, prompt, project, runDir, args.timeout * 1000);
          Object.assign(entry, { seconds: agentRun.seconds, timedOut: agentRun.timedOut, exitCode: agentRun.exitCode });
          const after = listFiles(project, project, new Set(['node_modules', '.agents', '.claude']));
          entry.createdFiles = after.filter((f) => !before.has(f));
          const decks = deckFiles(project);
          if (decks.length) {
            const deck = decks[0];
            fs.copyFileSync(deck, path.join(runDir, 'deck.html'));
            entry.deck = 'deck.html';
            entry.deckSource = path.relative(project, deck).split(path.sep).join('/');
            entry.status = 'deck';
          }
          const article = findArticle(project, inputName);
          if (article) {
            fs.copyFileSync(article, path.join(runDir, 'article.md'));
            entry.article = 'article.md';
            entry.articleSource = path.relative(project, article).split(path.sep).join('/');
          }
          if (entry.deck) {
            const shots = path.join(runDir, 'pictures');
            const check = cli(project, ['deck', 'check', path.join(runDir, 'deck.html'), '--shots', shots], { timeout: 300000 });
            const checkText = `$ zz-deck deck check ${entry.deck} --shots pictures\n${check.stdout || ''}${check.stderr || ''}\n--- exit ${check.status ?? 'none'}${check.error ? ` (${check.error.message})` : ''} ---\n`;
            fs.writeFileSync(path.join(runDir, 'check.txt'), checkText, 'utf8');
            entry.check = { exitCode: check.status, ok: check.status === 0, output: 'check.txt' };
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
          entry.finishedAt = new Date().toISOString();
        }
        fs.writeFileSync(path.join(runDir, 'run.json'), JSON.stringify(entry, null, 2) + '\n', 'utf8');
        console.log(summaryLine(entry));
      }
    }
  } finally {
    fs.rmSync(packDir, { recursive: true, force: true });
  }
  summary.finishedAt = new Date().toISOString();
  summary.seconds = Math.round((Date.now() - startedAll) / 100) / 10;
  writeSummary(out, summary);
  console.log(`summary: ${path.join(args.out, 'summary.txt')} (${summary.runs.length} runs)`);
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
4. Is it better than the company's own pages?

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
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-reader-'));
  try {
    companyPics.forEach((f, i) => fs.copyFileSync(path.join(runDir, 'company-pages', f), path.join(tmp, `company-${String(i + 1).padStart(2, '0')}.png`)));
    deckPics.forEach((f, i) => fs.copyFileSync(path.join(runDir, 'pictures', f), path.join(tmp, `deck-${String(i + 1).padStart(2, '0')}.png`)));
    const prompt = readerPrompt(companyPics.length, deckPics.length);
    const started = Date.now();
    const r = run('claude', ['-p', '--dangerously-skip-permissions', '--no-session-persistence', '--setting-sources', 'project', prompt], { cwd: tmp, timeout: 300000, env: agentEnv() });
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
