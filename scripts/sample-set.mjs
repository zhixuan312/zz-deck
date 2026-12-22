// sample-set: one command makes the demo's samples from the agreed sample article: our look and the six company
// looks, in zh-CN and en-US (14 decks), each built, checked with shots, and for a company look proved; writes
// manifest.json with relative paths, origins and check results. Two runs from one tree give the same bytes except
// pictures.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
process.chdir(ROOT);
const { applyAgentPass } = await import(pathToFileURL(path.join(ROOT, 'checks/agent-pass.mjs')).href);

const SAMPLE = path.join(ROOT, 'checks/samples/sample-set');
const COMPANIES = path.join(ROOT, 'checks/samples/companies');
const LANGS = ['en-US', 'zh-CN'];
const ORIGINS = ['read', 'measured', 'chosen', 'ours', 'given'];

function usage(message) {
  if (message) console.error(`sample-set: ${message}`);
  console.error('usage: node scripts/sample-set.mjs --out <dir> [--pack <zz-deck tarball>]');
  process.exit(2);
}
function parseArgs(argv) {
  const args = { out: null, pack: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') usage();
    if (a === '--out') { if (i + 1 >= argv.length) usage('--out needs a folder'); args.out = argv[++i]; continue; }
    if (a === '--pack') { if (i + 1 >= argv.length) usage('--pack needs a tarball'); args.pack = argv[++i]; continue; }
    if (a.startsWith('--out=')) { args.out = a.slice(6); continue; }
    if (a.startsWith('--pack=')) { args.pack = a.slice(7); continue; }
    usage(`unknown argument: ${a}`);
  }
  if (!args.out) usage('--out is required');
  return args;
}
const args = parseArgs(process.argv.slice(2));
const OUT = path.resolve(args.out);
const rel = (file) => path.relative(OUT, file).split(path.sep).join('/');

function run(cmd, cmdArgs, cwd = ROOT, opts = {}) {
  const r = spawnSync(cmd, cmdArgs, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
  return { status: r.status ?? -1, out: (r.stdout || '') + (r.stderr || ''), error: r.error };
}
function must(cmd, cmdArgs, cwd = ROOT, opts = {}) {
  const r = run(cmd, cmdArgs, cwd, opts);
  if (r.status !== 0) throw new Error(`${cmd} ${cmdArgs.join(' ')} failed (${r.status}):\n${r.out.trim().slice(-2000)}`);
  return r;
}
function clean(text) {
  let s = String(text);
  for (const p of [OUT, ROOT, os.tmpdir(), os.homedir()]) if (p) s = s.split(p).join('<path>');
  try { const u = os.userInfo().username; if (u) s = s.split(u).join('<user>'); } catch {}
  try { const h = os.hostname(); if (h) s = s.split(h).join('<host>'); } catch {}
  return s;
}

// A fresh temporary project with zz-deck installed from the tarball (or built and packed from this tree).
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-sample-set-')));
let PROJECT;
try {
  let tarball;
  if (args.pack) {
    tarball = path.resolve(args.pack);
    if (!fs.existsSync(tarball) || !fs.statSync(tarball).isFile()) throw new Error(`--pack file not found: ${args.pack}`);
  } else {
    must('npm', ['run', 'build'], ROOT);
    must('npm', ['pack', '--ignore-scripts', '--pack-destination', TMP], path.join(ROOT, 'packages/deck'));
    const name = fs.readdirSync(TMP).find((f) => /\.tgz$/.test(f));
    if (!name) throw new Error('npm pack did not write a tarball');
    tarball = path.join(TMP, name);
  }
  PROJECT = path.join(TMP, 'project');
  fs.mkdirSync(PROJECT, { recursive: true });
  fs.writeFileSync(path.join(PROJECT, 'package.json'), '{"name":"zz-deck-sample-set","private":true}\n');
  must('npm', ['install', '--no-audit', '--no-fund', tarball], PROJECT);
  const zz = (cliArgs, opts = {}) => run('npx', ['--no-install', 'zz-deck', ...cliArgs], PROJECT, opts);
  const zzMust = (cliArgs, opts = {}) => {
    const r = zz(cliArgs, opts);
    if (r.status !== 0) throw new Error(`zz-deck ${cliArgs.join(' ')} failed (${r.status}):\n${r.out.trim().slice(-2000)}`);
    return r;
  };

  const versionOut = zzMust(['--version']).out.trim();
  const version = versionOut.split(/\s+/).pop();
  const readHelp = zz(['template', 'read', '--help']).out;
  const logoSupported = /--logo\b/.test(readHelp);

  fs.mkdirSync(OUT, { recursive: true });
  for (const dir of ['ours', ...fs.readdirSync(COMPANIES, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(COMPANIES, e.name, 'facts.md')))
    .map((e) => e.name).sort()]) {
    fs.rmSync(path.join(OUT, dir), { recursive: true, force: true });
  }

  function sampleOf(dir, id) {
    const all = fs.readdirSync(dir).sort();
    const pptx = all.find((f) => /\.pptx?$/i.test(f) || /\.potx$/i.test(f));
    const docx = all.find((f) => /\.docx$/i.test(f) || /\.dotx$/i.test(f));
    const pdf = (id === 'lumaquill' ? all.find((f) => /brand-guidelines\.pdf$/i.test(f)) : undefined)
      ?? all.find((f) => /\.pdf$/i.test(f) && f !== 'pages.pdf');
    if (pptx) return { file: pptx, kind: 'pptx' };
    if (docx) return { file: docx, kind: 'docx' };
    if (pdf) return { file: pdf, kind: 'pdf' };
    return null;
  }
  function countOrigins(look) {
    const counts = Object.fromEntries(ORIGINS.map((k) => [k, 0]));
    (function walk(v) {
      if (Array.isArray(v)) { for (const x of v) walk(x); return; }
      if (!v || typeof v !== 'object') return;
      if (typeof v.from === 'string') {
        if (v.from in counts) counts[v.from]++;
        return;
      }
      for (const x of Object.values(v)) walk(x);
    })(look);
    return counts;
  }
  const sumOrigins = (list) => {
    const out = Object.fromEntries(ORIGINS.map((k) => [k, 0]));
    for (const c of list) for (const k of ORIGINS) out[k] += c[k];
    return out;
  };

  function checkResult(out, status) {
    const lines = out.split(/\r?\n/);
    const flags = [];
    const notRunLine = lines.find((l) => /^Not run:/.test(l.trim()));
    if (notRunLine) flags.push(clean(notRunLine.trim()));
    const noteKinds = new Set(['Fill', 'Mark', 'Number', 'Label', 'Contrast note']);
    let inNotes = false;
    for (const raw of lines) {
      const line = raw.trimEnd();
      if (/^Notes\. /.test(line)) { inNotes = true; continue; }
      if (!inNotes) {
        let m = /^\s+\d{2}\s+\S+\s+([A-Za-z][A-Za-z ]*):\s+(.*)$/.exec(line);
        if (m) {
          if (!noteKinds.has(m[1]) && !/^Their pair/.test(m[1])) flags.push(clean(`${m[1]}: ${m[2]}`));
          continue;
        }
        m = /^\s+\u00a7\s+.*?\s{2}([A-Za-z][A-Za-z ]*):\s+(.*)$/.exec(line);
        if (m) { flags.push(clean(`${m[1]}: ${m[2]}`)); continue; }
      }
      if (/^\s+The file raised a script error:/.test(line) || /^\s+A figure in the document could not be drawn:/.test(line)) {
        flags.push(clean(line.trim()));
      }
    }
    const ran = !notRunLine && /^\d+ slides measured at /m.test(out);
    const pass = status === 0 && ran && flags.length === 0;
    return { result: pass ? 'pass' : (ran ? 'flagged' : 'not run'), flags: [...new Set(flags)] };
  }

  const looks = [];
  const lookById = new Map();

  // Our look: no template folder. Its origins are counted from the installed package's general look.
  const generalLook = path.join(PROJECT, 'node_modules/zz-deck/payload/templates/general/look.json');
  let oursOrigins = Object.fromEntries(ORIGINS.map((k) => [k, 0]));
  if (fs.existsSync(generalLook)) {
    try { oursOrigins = countOrigins(JSON.parse(fs.readFileSync(generalLook, 'utf8'))); } catch {}
  }
  const ours = { id: 'ours', name: 'Ours', kind: 'ours', folder: null, origins: oursOrigins, languages: {} };
  looks.push(ours); lookById.set('ours', ours);

  // The six company looks: read their own file, stand-in agent pass, sealed.
  const companyDirs = fs.readdirSync(COMPANIES, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(COMPANIES, e.name, 'facts.md')))
    .map((e) => path.join(COMPANIES, e.name)).sort();
  for (const dir of companyDirs) {
    const id = path.basename(dir);
    const sample = sampleOf(dir, id);
    if (!sample) continue;
    const lookDir = path.join(OUT, id);
    const template = path.join(lookDir, 'template');
    fs.mkdirSync(lookDir, { recursive: true });
    const readArgs = ['template', 'read', path.join(dir, sample.file), '--out', template];
    const pages = path.join(dir, 'pages.pdf');
    if (sample.kind !== 'pdf' && fs.existsSync(pages)) readArgs.push('--pages', pages);
    if (id === 'lumaquill' && logoSupported) {
      const logo = ['logo.svg', 'logo.png'].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
      if (logo) readArgs.push('--logo', logo);
    }
    zzMust(readArgs);
    applyAgentPass(template, { companyDir: dir, actualFonts: true });
    zzMust(['template', 'seal', template, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
    const checked = zzMust(['template', 'check', template]);
    if (!/passes check/.test(checked.out)) throw new Error(`${id}: template check did not pass`);
    const lookJson = JSON.parse(fs.readFileSync(path.join(template, 'look.json'), 'utf8'));
    const learned = lookJson.source?.learnedFrom?.name || '';
    const kind = /\.pptx?$|\.potx$/i.test(learned) ? 'pptx'
      : /\.docx?$|\.dotx$/i.test(learned) ? 'docx'
        : /\.pdf$/i.test(learned) ? 'pdf' : sample.kind;
    const look = {
      id,
      name: lookJson.source?.name || id,
      kind,
      folder: rel(template),
      origins: countOrigins(lookJson),
      languages: {},
    };
    looks.push(look); lookById.set(id, look);
  }

  // Build, check with shots and (for a company look) prove both languages of every look.
  let pass = 0, flagged = 0, notRun = 0, decks = 0;
  for (const look of looks) {
    for (const lang of LANGS) {
      const deckDir = path.join(OUT, look.id, lang);
      fs.mkdirSync(deckDir, { recursive: true });
      const talk = path.join(deckDir, 'talk.html');
      const shotsDir = path.join(deckDir, 'shots');
      const slides = path.join(SAMPLE, lang, 'slides.html');
      const article = path.join(SAMPLE, lang, 'article.md');
      const buildArgs = ['deck', 'build', slides, '--doc', article, '--lang', lang, '--out', talk];
      if (look.id !== 'ours') buildArgs.push('--template', path.join(OUT, look.folder));
      const built = zz(buildArgs);
      let result;
      if (built.status !== 0) {
        const lines = built.out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(-3).map(clean);
        result = { result: 'not run', flags: lines.length ? lines : ['the deck did not build'] };
      } else {
        const checked = zz(['deck', 'check', talk, '--shots', shotsDir], { timeout: 600000 });
        result = checkResult(checked.out, checked.status);
      }
      decks++;
      if (result.result === 'pass') pass++;
      else if (result.result === 'not run') notRun++;
      else flagged++;
      const entry = {};
      entry.talk = rel(talk);
      if (look.id !== 'ours') {
        const proof = path.join(deckDir, 'proof.html');
        const proved = zz(['template', 'proof', path.join(OUT, look.folder), '--lang', lang, '--out', proof], { timeout: 600000 });
        if (proved.status !== 0) throw new Error(`${look.id} ${lang}: template proof failed: ${clean(proved.out.trim().slice(-500))}`);
        entry.proof = rel(proof);
      }
      const handout = path.join(shotsDir, 'handout.pdf');
      if (fs.existsSync(handout)) {
        // Chrome stamps the PDF with the second it made it; a fixed stamp keeps every file except pictures byte-identical.
        const pdf = fs.readFileSync(handout).toString('latin1');
        const fixed = pdf.replace(/D:\d{14}[+-]\d{2}'\d{2}'/g, "D:20261222000000+00'00'");
        if (fixed !== pdf) fs.writeFileSync(handout, Buffer.from(fixed, 'latin1'));
      }
      const shots = fs.existsSync(shotsDir)
        ? fs.readdirSync(shotsDir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => rel(path.join(shotsDir, e.name))).sort()
        : [];
      entry.shots = rel(shotsDir);
      entry.shotFiles = shots;
      entry.check = result;
      look.languages[lang] = entry;
      console.log(`${look.id} ${lang}: ${result.result}${result.flags.length ? ' — ' + result.flags.join(' | ') : ''}`);
    }
  }

  const manifest = {
    version,
    looks,
    origins: sumOrigins(looks.map((l) => l.origins)),
  };
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`total: ${looks.length} looks, ${decks} decks, ${pass} pass, ${flagged} flagged, ${notRun} not run`);
  process.exitCode = decks === looks.length * LANGS.length && pass === decks && flagged === 0 && notRun === 0 ? 0 : 1;
} catch (e) {
  console.error(`sample-set: ${clean(e instanceof Error ? e.message : String(e))}`);
  process.exitCode = 1;
} finally {
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
