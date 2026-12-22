// template proof: for each company sample, read its PPTX, make the stand-in agent pass (chosen items to
// named defaults, stand-in font files, house line), seal and check it, then write a proof in both languages.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const CLI = path.join(ROOT, 'packages/deck/dist/cli.js');
const SAMPLES = process.env.ZZ_SAMPLES_DIR ? path.resolve(process.env.ZZ_SAMPLES_DIR) : path.join(ROOT, 'checks/samples/companies');
const OUT = path.join(ROOT, 'out/proofs');
const GENERAL_FONT = path.join(ROOT, 'packages/deck/assets/templates/general/fonts/sora-variable.woff2');
const GENERAL_OFL = path.join(ROOT, 'packages/deck/assets/templates/general/fonts/OFL.txt');

function cli(args, opts = {}) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.status !== 0) throw new Error(`zz-deck ${args.join(' ')} failed (${r.status}):\n${(r.stderr || r.stdout || '').trim()}`);
  return r.stdout ?? '';
}

function normName(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, ''); }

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

const dirs = fs.existsSync(SAMPLES)
  ? fs.readdirSync(SAMPLES, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(SAMPLES, e.name)).sort()
  : [];
fs.mkdirSync(OUT, { recursive: true });
let n = 0;
for (const dir of dirs) {
  const id = path.basename(dir);
  const pptx = fs.readdirSync(dir).filter((f) => /\.pptx?$/i.test(f) || /\.potx$/i.test(f)).sort()[0];
  if (!pptx) continue;
  const pages = fs.existsSync(path.join(dir, 'pages.pdf')) ? path.join(dir, 'pages.pdf') : undefined;
  const dest = path.join(OUT, id), template = path.join(dest, 'template');
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  const args = ['template', 'read', path.join(dir, pptx), '--out', template];
  if (pages) args.push('--pages', pages);
  cli(args);
  standIn(template, dir);
  cli(['template', 'seal', template, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
  const checked = cli(['template', 'check', template]);
  if (!/passes check/.test(checked)) throw new Error(`${id}: template check did not pass`);
  for (const lang of ['en-US', 'zh-CN']) {
    const out = path.join(dest, `proof-${lang}.html`);
    cli(['template', 'proof', template, '--lang', lang, '--out', out]);
  }
  console.log(`${id}: proof-en-US.html proof-zh-CN.html in ${path.relative(ROOT, dest)}`);
  n++;
}
console.log(`total: ${n} proofs made`);
process.exitCode = n ? 0 : 1;
