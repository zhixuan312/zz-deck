import { useEmptyDeckHome } from './deck-home.mjs';
useEmptyDeckHome();
// Company font files for the sample checks. `template read` itself supplies package stand-ins and every chosen value;
// here the check scripts supply the company's own font files the way a person does with --font (PowerPoint, Word)
// or attach them to a PDF look whose faces are already stand-ins in known classes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const CLI = path.join(ROOT, 'packages/deck/dist/cli.js');

export function normName(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, ''); }
const isItalicFile = (name) => /italic|oblique|(?:^|[-_ ])it(?:[-_ .]|$)/i.test(name.replace(/\.[^.]+$/, ''));
function weightOfFile(name) {
  const base = name.replace(/\.[^.]+$/, '');
  if (isItalicFile(name)) return null;
  if (/thin|hairline|extralight|ultralight/i.test(base)) return '200';
  if (/(?:^|[-_ ])light/i.test(base)) return '300';
  if (/semibold|demibold/i.test(base)) return '600';
  if (/extrabold|ultrabold|black|heavy/i.test(base)) return '800';
  if (/bold/i.test(base)) return '700';
  if (/medium/i.test(base)) return '500';
  return '400';
}
function fontPool(companyDir) {
  const pools = [path.join(companyDir, 'fonts'), path.join(companyDir, '..', 'fonts-han')].filter((d) => fs.existsSync(d));
  const all = pools.flatMap((pool) => fs.readdirSync(pool).map((f) => ({ file: path.join(pool, f), name: f })));
  return {
    fonts: all.filter((f) => /\.(ttf|otf|woff2?)$/i.test(f.name)),
    licences: all.filter((f) => /^(ofl|license|licence)/i.test(f.name)),
  };
}
function matchingFonts(fonts, family) {
  const fn = normName(family);
  if (!fn) return [];
  return fonts.filter((f) => {
    const base = normName(f.name.replace(/\.[^.]+$/, ''));
    return base.startsWith(fn) || fn.startsWith(base.replace(/[-_](regular|bold|semibold|italic|medium|light)$/i, ''));
  }).sort((a, b) => a.name.localeCompare(b.name));
}
function pickFile(matches, weight, style) {
  const w = String(weight);
  const same = matches.filter((f) => (style === 'italic') === isItalicFile(f.name));
  return same.find((f) => weightOfFile(f.name) === w)
    ?? (w === '700' ? same.find((f) => /bold|black|heavy/i.test(f.name)) : undefined)
    ?? same.find((f) => /regular|normal|400|500|book/i.test(f.name))
    ?? same[0]
    ?? matches.find((f) => !isItalicFile(f.name))
    ?? matches[0];
}
function licenceFor(licences, family) {
  const fn = normName(family);
  return licences.find((l) => normName(l.name).includes(fn) || fn.includes(normName(l.name).replace(/^(ofl|license|licence)/, '').replace(/\.[^.]+$/, '')));
}

// --font arguments for a PowerPoint or Word sample: a quick read without pages names the stand-ins, then each face
// takes its company file and every weight found in the company's fonts folder (as the old stand-in pass did).
export function fontSpecsFor(companyDir, sampleFile) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-company-fonts-'));
  const out = path.join(tmp, 'look');
  try {
    const r = spawnSync(process.execPath, [CLI, 'template', 'read', sampleFile, '--out', out], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) throw new Error(`company-fonts dry read failed: ${(r.stderr || r.stdout || '').trim().split('\n')[0]}`);
    const text = `${r.stdout || ''}${r.stderr || ''}`;
    const { fonts, licences } = fontPool(companyDir);
    const specs = [];
    const weightsByFamily = new Map();
    for (const m of text.matchAll(/^Stand-in: (.+?) -> .+?;.*\(weights (.*)\)$/gm)) {
      const family = m[1].trim();
      const weights = m[2].split(',').map((x) => x.trim()).filter(Boolean);
      weightsByFamily.set(family, weights);
    }
    for (const family of new Set([...weightsByFamily.keys(), ...[...text.matchAll(/^note Chinese face (.+?): no font file;/gm)].map((m) => m[1].trim())])) {
      const matches = matchingFonts(fonts, family);
      if (!matches.length) continue;
      const seen = new Set();
      const add = (weight, style = 'normal') => {
        const key = `${weight}|${style}`;
        if (seen.has(key)) return;
        const f = pickFile(matches, weight, style);
        if (!f) return;
        seen.add(key);
        specs.push(`${family}=${f.file}@${weight}`);
      };
      const weights = weightsByFamily.get(family) ?? ['400'];
      for (const w of weights) add(w, 'normal');
      for (const f of matches) {
        const w = weightOfFile(f.name);
        if (w && !seen.has(`${w}|normal`)) add(w, 'normal');
      }
    }
    void licences;
    return specs;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

export function fontArgsFor(companyDir, sampleFile, kind) {
  if (kind === 'pdf') return [];
  return fontSpecsFor(companyDir, sampleFile).flatMap((s) => ['--font', s]);
}

// Attach the company's font files to a PDF look read with package stand-ins (classes are distinct, and each stack
// records the measured face it was built for). Writes look.json and copies the files into the look's fonts folder.
export function attachCompanyFonts(dir, companyDir) {
  const lookFile = path.join(dir, 'look.json');
  const look = JSON.parse(fs.readFileSync(lookFile, 'utf8'));
  const m = look.material;
  const fontsDir = path.join(dir, 'fonts');
  fs.mkdirSync(fontsDir, { recursive: true });
  const { fonts, licences } = fontPool(companyDir);
  const pages = fs.existsSync(path.join(dir, 'theirs'))
    ? fs.readdirSync(path.join(dir, 'theirs')).filter((f) => /^page-\d+\.png$/.test(f)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))
    : [];
  const page = pages[0] ?? 'page-1.png';
  const chosen = (value) => ({ value, from: 'chosen', page });
  const plain = (x) => String(x).trim().replace(/^["']|["']$/g, '').toLowerCase();
  const replaceToken = (stack, from, to) => {
    const f = plain(from), t = plain(to);
    if (!f || f === t) return stack;
    return String(stack).split(',').map((part) => plain(part) === f ? (/^[A-Za-z][\w-]*$/.test(to) ? to : `"${to.replace(/"/g, '')}"`) : part.trim()).join(',');
  };
  const edits = [];
  const changedFamilies = new Set();
  for (const face of m.faces ?? []) {
    if (face.standIn?.value !== true || !face.standsFor?.value) continue;
    const original = face.standsFor.value;
    const drawn = face.family.value;
    const matches = matchingFonts(fonts, original);
    if (!matches.length) continue;
    const lic = licenceFor(licences, original);
    const licTarget = lic ? `fonts/${lic.name}` : '';
    if (lic && !fs.existsSync(path.join(fontsDir, lic.name))) fs.copyFileSync(lic.file, path.join(fontsDir, lic.name));
    face.family = { value: original, from: 'measured' };
    face.standIn = { value: false, from: 'read' };
    delete face.standsFor;
    for (const w of face.weights ?? []) {
      const f = pickFile(matches, w.weight.value, w.style?.value);
      if (f && !fs.existsSync(path.join(fontsDir, f.name))) fs.copyFileSync(f.file, path.join(fontsDir, f.name));
      if (f) w.file = chosen(`fonts/${f.name}`);
      if (licTarget) w.licence = chosen(licTarget);
    }
    const found = new Map();
    for (const f of matches) { const w = weightOfFile(f.name); if (w && !found.has(w)) found.set(w, f); }
    const have = new Set((face.weights ?? []).map((w) => `${w.weight.value}|${w.style.value}`));
    for (const [w, f] of [...found.entries()].sort((a, b) => Number(a[0]) - Number(b[0]))) {
      if (have.has(`${w}|normal`)) continue;
      if (!fs.existsSync(path.join(fontsDir, f.name))) fs.copyFileSync(f.file, path.join(fontsDir, f.name));
      face.weights.push({
        weight: { value: w, from: 'read' }, style: { value: 'normal', from: 'read' },
        file: chosen(`fonts/${f.name}`), ...(licTarget ? { licence: chosen(licTarget) } : {}),
      });
    }
    face.weights.sort((a, b) => Number(a.weight.value) - Number(b.weight.value) || a.style.value.localeCompare(b.style.value));
    edits.push({ from: [drawn, original], to: original, face: original });
    changedFamilies.add(drawn);
  }
  for (const edit of edits) for (const st of Object.values(m.stacks ?? {})) {
    if (!st || typeof st.value !== 'string') continue;
    if (st.measure?.face === edit.face) {
      st.value = replaceToken(st.value, edit.from[0], edit.to);
    } else if (!st.measure && changedFamilies.has(edit.from[0])) {
      st.value = replaceToken(st.value, edit.from[0], edit.to);
    }
  }
  // A Chinese face named in a stack is supplied from the shared fonts when the look's faces do not hold it yet.
  const stackNames = new Set();
  for (const st of Object.values(m.stacks ?? {})) for (const raw of String(st?.value ?? '').split(',')) {
    const name = raw.trim().replace(/^["']|["']$/g, '');
    if (!name || /^(system-ui|sans-serif|serif|ui-monospace|monospace)$/i.test(name)) continue;
    stackNames.add(name);
  }
  const haveFam = new Set((m.faces ?? []).map((f) => normName(f.family.value)));
  for (const name of [...stackNames].sort()) {
    const fn = normName(name);
    if (haveFam.has(fn)) continue;
    const matches = matchingFonts(fonts, name);
    if (!matches.length) continue;
    const lic = licenceFor(licences, name);
    const licTarget = lic ? `fonts/${lic.name}` : '';
    if (lic && !fs.existsSync(path.join(fontsDir, lic.name))) fs.copyFileSync(lic.file, path.join(fontsDir, lic.name));
    const f = matches[0];
    if (f && !fs.existsSync(path.join(fontsDir, f.name))) fs.copyFileSync(f.file, path.join(fontsDir, f.name));
    m.faces.push({
      family: { value: name, from: 'measured' }, standIn: { value: false, from: 'read' },
      weights: [{ weight: { value: '400', from: 'read' }, style: { value: 'normal', from: 'read' }, file: chosen(`fonts/${f.name}`), ...(licTarget ? { licence: chosen(licTarget) } : {}) }],
    });
    haveFam.add(fn);
  }
  // A look receives only the files its faces use.
  {
    const referenced = new Set();
    for (const face of m.faces ?? []) for (const w of face.weights ?? []) {
      if (w.file?.value) referenced.add(w.file.value);
      if (w.licence?.value) referenced.add(w.licence.value);
    }
    if (fs.existsSync(fontsDir)) for (const f of fs.readdirSync(fontsDir)) {
      if (/\.(woff2?|ttf|otf)$/i.test(f) && !referenced.has(`fonts/${f}`)) fs.rmSync(path.join(fontsDir, f), { force: true });
    }
  }
  look.source.fingerprint = {};
  look.source.sealed = { by: '', at: '' };
  fs.writeFileSync(lookFile, JSON.stringify(look, null, 2) + '\n');
  return look;
}
