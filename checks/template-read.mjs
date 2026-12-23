// template read: each company's PowerPoint, Word or PDF is read twice; every file except theirs/*.png is byte-identical,
// and the read or measured values match facts.md: theme colours and slots, faces and sizes, margins, title rule and the PDF palette.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { applyAgentPass } from './agent-pass.mjs';

const ROOT = process.cwd();
const CLI = path.join(ROOT, 'packages/deck/dist/cli.js');
const SAMPLES = process.env.ZZ_SAMPLES_DIR ? path.resolve(process.env.ZZ_SAMPLES_DIR) : path.join(ROOT, 'checks/samples/companies');
const SLOTS = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
const KINDS = ['content', 'cover', 'section', 'dark'];

function filesUnder(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? filesUnder(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  }).sort();
}

function cleanCell(s) {
  return s.replace(/`/g, '').replace(/\*\*/g, '').replace(/[_*]/g, '').trim();
}

function factsOf(text) {
  const slots = {};
  const boxes = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.includes('|')) continue;
    const cells = line.split('|').slice(1, -1).map(cleanCell);
    for (const c of cells) {
      const slot = SLOTS.find((s) => c.toLowerCase() === s.toLowerCase());
      if (slot) {
        const hex = cells.map((x) => /\b#?([0-9A-Fa-f]{6})\b/.exec(x)?.[1]).find(Boolean);
        if (hex) slots[slot] = '#' + hex.toUpperCase();
      }
    }
    const nums = [];
    for (let i = 0; i < cells.length; i++) {
      if (/^-?\d*\.\d+$/.test(cells[i]) || /^-?\d+$/.test(cells[i])) {
        const v = Number(cells[i]);
        if (Number.isFinite(v)) nums.push(v);
      }
    }
    for (let i = 0; i + 3 < nums.length; i++) {
      const q = nums.slice(i, i + 4);
      if (q.every((v) => v >= -0.5 && v <= 1.5) && q.some((v) => Math.abs(v) > 0 && Math.abs(v) < 1.5)) {
        boxes.push([Math.round(q[0] * 1440), Math.round(q[1] * 810), Math.round(q[2] * 1440), Math.round(q[3] * 810)]);
      }
    }
  }
  // Fallback for palettes written as prose: dk1 3A2618
  for (const slot of SLOTS) {
    if (slots[slot]) continue;
    const m = new RegExp(`\\b${slot}\\b[^\\n]{0,40}?\\b#?([0-9A-Fa-f]{6})\\b`).exec(text);
    if (m) slots[slot] = '#' + m[1].toUpperCase();
  }
  return { slots, boxes };
}

function paletteOf(text) {
  const start = text.search(/^## Palette/m);
  if (start < 0) return [];
  const rest = text.slice(start + 10);
  const end = rest.search(/^## /m);
  const section = end < 0 ? rest : rest.slice(0, end);
  const out = [];
  for (const m of section.matchAll(/#([0-9A-Fa-f]{6})\b/g)) {
    const hex = '#' + m[1].toUpperCase();
    if (!out.includes(hex)) out.push(hex);
  }
  return out;
}

function hexLum(hex) {
  const h = String(hex).replace('#', '').slice(0, 6);
  const a = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
}
function contrastRatio(a, b) {
  if (!/^#[0-9a-fA-F]{6}/.test(String(a)) || !/^#[0-9a-fA-F]{6}/.test(String(b))) return null;
  const x = hexLum(a), y = hexLum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function boxMatches(box, boxes) {
  for (const b of boxes) if (box.every((v, i) => Math.abs(v - b[i]) <= 1.0001)) return true;
  return false;
}

// The stand-in agent pass: copy our Sora font and licence into the look, name Sora as the stand-in face,
// and give the chosen items our own choices, so the look passes template check.
function agentPass(dir) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-read-pass-'));
  const out = path.join(tmp, 'look');
  fs.cpSync(dir, out, { recursive: true });
  applyAgentPass(out, { actualFonts: false });
  const r = spawnSync(process.execPath, [CLI, 'template', 'check', out], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  fs.rmSync(tmp, { recursive: true, force: true });
  return { ok: r.status === 0 && /passes check/.test(r.stdout || ''), out: (r.stdout || '') + (r.stderr || '') };
}

const dirs = fs.existsSync(SAMPLES)
  ? fs.readdirSync(SAMPLES, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(SAMPLES, e.name)).sort()
  : [];
let totalSame = 0, totalDiff = 0, totalMatch = 0, totalMismatch = 0, samples = 0;
for (const dir of dirs) {
  const id = path.basename(dir);
  const all = fs.readdirSync(dir).sort();
  const pptx = all.filter((f) => /\.pptx?$/i.test(f) || /\.potx$/i.test(f))[0];
  const docx = all.filter((f) => /\.docx$/i.test(f) || /\.dotx$/i.test(f))[0];
  const pdf = (id === 'lumaquill' ? all.find((f) => /brand-guidelines\.pdf$/i.test(f)) : undefined) ?? all.filter((f) => /\.pdf$/i.test(f))[0];
  if (!pptx && !docx && !pdf) continue;
  samples++;
  const sampleFile = pptx ?? docx ?? pdf;
  const kind = pptx ? 'pptx' : docx ? 'docx' : 'pdf';
  const pages = kind === 'pdf' ? undefined : (fs.existsSync(path.join(dir, 'pages.pdf')) ? path.join(dir, 'pages.pdf') : undefined);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-read-check-'));
  const a = path.join(tmp, 'a'), b = path.join(tmp, 'b');
  try {
    const run = (out) => {
      const args = [CLI, 'template', 'read', path.join(dir, sampleFile), '--out', out];
      if (pages) args.push('--pages', pages);
      return spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    };
    const ra = run(a), rb = run(b);
    console.log(`${id}: ${sampleFile}${pages ? ' + pages.pdf' : ''} [${kind}]`);
    if (ra.status !== 0 || rb.status !== 0) {
      console.log('  DIFF read failed');
      if (ra.stderr) console.log(ra.stderr.trim().split('\n').slice(0, 2).join('\n'));
      totalDiff++;
      continue;
    }
    const fa = filesUnder(a), fb = filesUnder(b);
    const diffs = [];
    for (const f of new Set([...fa, ...fb])) {
      if (!fa.includes(f) || !fb.includes(f)) { diffs.push(f); continue; }
      if (/^theirs\/.*\.png$/.test(f)) continue;
      if (!fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f)))) diffs.push(f);
    }
    if (diffs.length) {
      for (const f of diffs) console.log(`  DIFF ${f}`);
      totalDiff++;
    } else {
      console.log('  same');
      totalSame++;
    }
    const look = JSON.parse(fs.readFileSync(path.join(a, 'look.json'), 'utf8'));
    const factsPath = path.join(dir, 'facts.md');
    const factsText = fs.existsSync(factsPath) ? fs.readFileSync(factsPath, 'utf8') : '';
    const facts = factsOf(factsText);
    const out = `${ra.stdout || ''}${ra.stderr || ''}`;
    const check = (ok, item, detail = '') => {
      if (ok) { console.log(`  match ${item}`); totalMatch++; }
      else { console.log(`  MISMATCH ${item}${detail ? ` (${detail})` : ''}`); totalMismatch++; }
    };
    for (const slot of SLOTS) {
      const expected = facts.slots[slot];
      const got = look.material?.theme?.slots?.[slot]?.value?.toUpperCase();
      if (expected) check(got === expected, `colour ${slot}`, `got ${got ?? 'none'}, facts ${expected}`);
    }
    // The soft palette names are 2:1 or less against the content ground in every company look.
    const groundName = look.frame?.kinds?.content?.ground?.value;
    const groundHex = typeof groundName === 'string' && groundName.startsWith('#') ? groundName : look.material?.colors?.[groundName]?.value;
    for (const name of ['pale', 'mist', 'whisper']) {
      const v = look.material?.colors?.[name]?.value;
      const c = typeof v === 'string' && typeof groundHex === 'string' ? contrastRatio(v, groundHex) : null;
      check(c !== null && c <= 2 + 1e-9, `soft ${name} is 2:1 or less against the content ground`, `${c === null ? 'missing' : c.toFixed(2) + ':1'} (${v} on ${groundHex})`);
    }
    for (const k of KINDS) {
      const a = look.frame?.kinds?.[k]?.title?.align;
      check(a && (a.value === 'left' || a.value === 'center') && ['read', 'measured'].includes(a.from), `${k} title alignment read for its own kind`, JSON.stringify(a));
    }
    if (id === 'brimmel') {
      check(look.frame.kinds.content.title.align?.value === 'center' && look.frame.kinds.section.title.align?.value === 'left' && look.frame.kinds.cover.title.align?.value === 'left', 'Brimmel reads title alignment per page kind (content centre, section and cover left)', JSON.stringify(KINDS.map((k) => [k, look.frame.kinds[k].title.align?.value])));
    }
    const chapterNo = look.frame?.kinds?.section?.number;
    if (id === 'brimmel') check(Boolean(chapterNo) && chapterNo.box.box.join(',') === '54,238,389,248' && chapterNo.align.value === 'center' && chapterNo.anchor.value === 'middle' && (chapterNo.color.value === 'accent' || chapterNo.color.value.toUpperCase() === '#E95F1C'), 'Brimmel chapter number read: box, centre, middle, Marmalade', JSON.stringify(chapterNo));
    if (id === 'tarvenby') check(Boolean(chapterNo) && chapterNo.box.box.join(',') === '65,108,432,259' && chapterNo.align.value === 'left' && chapterNo.anchor.value === 'bottom' && chapterNo.color.value.toUpperCase() === '#FFFFFF66', 'Tarvenby chapter number read: box, left, bottom, #FFFFFF66', JSON.stringify(chapterNo));
    if (id === 'eskerlune' || id === 'hadrevin') check(!chapterNo, `${id} section layout has no chapter number box`, JSON.stringify(chapterNo));
    if (kind === 'pptx') {
      if (id === 'brimmel') {
        check(/note textPairs\.cover\.body:/.test(out) && /note textPairs\.cover\.footer:/.test(out) && /note textPairs\.dark\.body:/.test(out) && /note textPairs\.dark\.footer:/.test(out) && !/note textPairs\.(cover|dark)\.title:/.test(out), 'read notes: a 60 px title at 3.43:1 is not noted, its body and footer are');
      }
      for (const face of look.material?.faces ?? []) {
        const name = face.family.value;
        check(factsText.toLowerCase().includes(name.toLowerCase()), `face ${name}`, 'name not in facts.md');
      }
      for (const kindName of KINDS) {
        const k = look.frame?.kinds?.[kindName];
        if (!k) continue;
        if (facts.boxes.length) {
          check(boxMatches(k.title.box, facts.boxes), `${kindName} title box`, `got [${k.title.box.join(', ')}]`);
          check(boxMatches(k.body.box, facts.boxes), `${kindName} body box`, `got [${k.body.box.join(', ')}]`);
        }
      }
    } else if (kind === 'docx') {
      // Word: style faces and sizes, page margins, title rule, logo.
      for (const face of look.material?.faces ?? []) {
        const name = face.family.value;
        check(factsText.toLowerCase().includes(name.toLowerCase()), `face ${name}`, 'name not in facts.md');
      }
      if (id === 'wrenholt') {
        const lines = [
          'Title: face Tiempos Headline, size 38 pt, colour #17382F (accent), weight 400, caps no, tracking -0.5 pt',
          'heading 1: face Tiempos Headline, size 22 pt, colour #17382F (accent), weight 400, caps no, tracking 0 pt',
          'heading 2: face Tiempos Headline, size 15 pt, colour #2E5E4E (mid), weight 400, caps no, tracking 0 pt',
          'heading 3: face Söhne, size 9.5 pt, colour #A67C3D (deep), weight 700, caps yes, tracking 1 pt',
          'Normal: face Söhne, size 10 pt, colour #1D2421 (ink), weight 400, caps no, tracking 0 pt',
          'Body Text: face Söhne, size 10 pt, colour #1D2421 (ink), weight 400, caps no, tracking 0 pt',
          'caption: face Söhne, size 8.5 pt, colour #5F6B66 (quiet), weight 700, caps no, tracking 0 pt',
          'Table Text: face Söhne, size 9 pt, colour #1D2421 (ink), weight 400, caps no, tracking 0 pt',
          'Table Number: face Söhne Mono, size 8.5 pt, colour #1D2421 (ink), weight 400, caps no, tracking 0 pt',
          'Cover Label: face Söhne, size 7.5 pt, colour #D9C7A0 (whisper), weight 400, caps yes, tracking 1.5 pt',
          'Cover Value: face Tiempos Headline, size 11 pt, colour #F5F0E6 (paper), weight 400, caps no, tracking 0 pt',
          'Subtitle: face Söhne, size 14 pt, colour #5F6B66 (quiet), weight 400, caps no, tracking 0 pt',
          'Eyebrow: face Söhne, size 9.5 pt, colour #A67C3D (deep), weight 700, caps no, tracking 3 pt',
        ];
        for (const line of lines) check(out.includes(line), `style line: ${line.split(':')[0]}`, 'line missing from read output');
        const body = look.frame.kinds.content.body;
        const m = body.measure ?? {};
        const near = (x, y) => typeof x === 'number' && Math.abs(x - y) < 1e-4;
        check(body.from === 'measured' && near(m.margin_left, 1417 / 11906) && near(m.margin_right, 1417 / 11906) && near(m.margin_top, 1701 / 11906) && near(m.margin_bottom, 1587 / 11906), 'margins divided by the page width', JSON.stringify(m));
        check(m.inset_left_px === 144 && m.inset_right_px === 144 && body.box[0] === 144 && body.box[2] === 1152, 'body box inset from the margins', `box [${body.box.join(', ')}]`);
        for (const kindName of KINDS) {
          const k = look.frame.kinds[kindName];
          check(k.body.from === 'measured' && k.body.measure && typeof k.body.measure.margin_left === 'number', `${kindName} body names its margin measurement`);
          check(k.page.from === 'measured' && k.page.measure && k.page.measure.side === 'right', `${kindName} page number side is measured`);
        }
        const shape = look.frame.kinds.content.shapes?.[0];
        check(Boolean(shape) && shape.rect.from === 'measured' && shape.rect.measure?.border_pt === 0.75 && shape.rect.box[3] === 1, 'title rule names its border measurement', JSON.stringify(shape));
        check(shape && (shape.fill.value === 'deep' || shape.fill.value === '#A67C3D'), 'title rule is Moor Bronze', shape?.fill?.value);
        check(Boolean(shape) && shape.rect.box[0] === body.box[0] && shape.rect.box[0] + shape.rect.box[2] === body.box[0] + body.box[2], 'title rule starts at the frame left edge and runs to the content right edge', JSON.stringify(shape?.rect?.box));
        const logo = look.material.logos.light.value;
        check(logo.kind === 'img' && fs.existsSync(path.join(a, logo.file)), 'logo picture written into the look');
        check(look.frame.kinds.content.logos?.[0]?.measure?.corner === 'left top', 'logo corner names its measurement', JSON.stringify(look.frame.kinds.content.logos));
        check(look.frame.kinds.content.logos?.[0]?.measure?.place === 'right end of the title line', 'content logo records the fixed rule place', JSON.stringify(look.frame.kinds.content.logos));
        for (const kindName of KINDS) {
          const k = look.frame.kinds[kindName];
          check(k.title.box[0] === body.box[0] && k.title.box[0] + k.title.box[2] === body.box[0] + body.box[2], `Word ${kindName} title box shares the body's edges`);
          const logo = k.logos?.[0]?.box;
          if (kindName === 'content') check(Boolean(logo) && logo[0] + logo[2] === body.box[0] + body.box[2] && logo[1] === k.title.box[1], 'Word content logo sits at the right end of the title line, title at the frame left edge', JSON.stringify(logo));
          else check(logo?.[0] === body.box[0], `Word ${kindName} logo starts at the body's left edge`, JSON.stringify(logo));
          check(k.label.box[0] === body.box[0] && k.source.box[0] === body.box[0], `Word ${kindName} footer and source start at the body's left edge`);
          check(k.page.box[0] + k.page.box[2] === body.box[0] + body.box[2], `Word ${kindName} page number ends at the body's right edge`);
        }
      }
    } else if (kind === 'pdf') {
      // PDF: the measured fills, the nine palette colours, the margins, the title, the faces.
      const palette = paletteOf(factsText);
      const measured = Object.entries(look.material.colors).filter(([, v]) => v.from === 'measured');
      const values = new Set(measured.map(([, v]) => v.value.toUpperCase()));
      const fillLines = out.split('\n').filter((l) => /^ {2}#[0-9A-F]{6}: area/.test(l));
      if (id === 'lumaquill') {
        check(palette.length === 9, 'facts list nine palette colours', `got ${palette.length}`);
        for (const hex of palette) {
          check(values.has(hex), `palette colour ${hex} found among the measured fills`);
          check(fillLines.some((l) => l.startsWith(`  ${hex}: area`)), `fill line for ${hex}`);
        }
        check(!values.has('#7B5CD6'), 'a colour seen once in a small area (#7B5CD6) is not among the named colours');
        check(/note fill #7B5CD6: seen once, on page 7, [\d.]+% of the coloured area/.test(out), 'the note says where #7B5CD6 was seen and its share of the coloured area');
      }
      for (const [role, v] of measured) {
        check(v.measure && typeof v.measure.area_pt2 === 'number' && v.measure.area_pt2 > 0 && typeof v.measure.transform === 'string' && v.measure.transform.startsWith('['), `measured colour ${role} records area and transform`);
        const pageCount = v.measure && typeof v.measure.page_count === 'number' ? String(v.measure.pages).split(',').length : -1;
        check(v.measure && v.measure.page_count === pageCount && v.measure.page_count > 0, `measured colour ${role} records the number of pages it appears on`);
      }
      const body = look.frame.kinds.content.body;
      const bm = body.measure ?? {};
      check(body.from === 'measured' && typeof bm.margin_left === 'number' && typeof bm.margin_right === 'number' && typeof bm.inset_px === 'number' && bm.inset_px % 8 === 0 && bm.inset_px >= 56 && bm.inset_px <= 144, 'PDF margins measured and rounded', JSON.stringify(bm));
      check(body.box[0] === bm.inset_px && body.box[2] === 1440 - 2 * bm.inset_px, 'PDF body box inset on both sides');
      for (const kindName of KINDS) {
        const k = look.frame.kinds[kindName];
        check(k.title.box[0] === body.box[0] && k.title.box[0] + k.title.box[2] === body.box[0] + body.box[2], `PDF ${kindName} title box shares the body's edges`);
        check(k.label.box[0] === body.box[0] && k.source.box[0] === body.box[0], `PDF ${kindName} footer and source start at the body's left edge`);
        check(k.page.box[0] + k.page.box[2] === body.box[0] + body.box[2], `PDF ${kindName} page number ends at the body's right edge`);
      }
      const title = look.material.parts.title;
      for (const field of ['color', 'face', 'weight', 'align', 'caps']) {
        check(title[field]?.from === 'measured' && title[field]?.measure && Object.keys(title[field].measure).length > 0, `PDF title ${field} names its measurement`);
      }
      check(title.tracking?.from === 'ours' && title.tracking?.value === '0', 'PDF title tracking is ours');
      check(look.frame.kinds.cover.ground.from === 'measured' && look.frame.kinds.cover.ground.measure?.share >= 0.6, 'cover ground measured from page 1', JSON.stringify(look.frame.kinds.cover.ground));
      if (out.includes('Garbled:')) check(/Garbled: pages [\d, ]+ in font/.test(out), 'garbled runs name their pages and font');
      const post = ['SpaceGrotesk-Regular', 'SpaceGrotesk-Medium', 'SourceSerif4-Regular', 'SourceSerif4-Bold', 'SourceSerif4-It', 'JetBrainsMono-Regular', 'JetBrainsMono-Bold'];
      if (id === 'lumaquill') {
        for (const p of post) check(out.includes(p), `embedded face ${p}`);
        for (const face of look.material.faces) {
          check(face.standIn.value === true && Boolean(face.standsFor?.value), `stand-in face for ${face.standsFor?.value}`);
          for (const w of face.weights) check(w.file.value && fs.existsSync(path.join(a, w.file.value)) && fs.existsSync(path.join(a, w.licence.value)), `stand-in font and licence for ${face.standsFor?.value}`);
        }
        const pics = filesUnder(path.join(a, 'theirs')).filter((f) => f.endsWith('.png'));
        check(pics.length === 7 && pics.includes('page-1.png') && pics.includes('page-7.png'), 'PDF pages written to theirs/', `got ${pics.length}`);
      }
    }
    if (kind !== 'pptx') {
      const pass = agentPass(a);
      check(pass.ok, 'passes template check after the stand-in agent pass', pass.out.trim().split('\n').slice(0, 2).join(' | '));
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
// Lumaquill's logo files given with --logo: any input takes a given SVG or PNG; every file is byte-identical between runs.
const logoDir = path.join(SAMPLES, 'lumaquill');
const logoPdf = path.join(logoDir, 'lumaquill-brand-guidelines.pdf');
if (fs.existsSync(logoPdf) && fs.existsSync(path.join(logoDir, 'facts.md'))) {
  for (const logoName of ['logo.svg', 'logo-light.png']) {
    const logoFile = path.join(logoDir, logoName);
    if (!fs.existsSync(logoFile)) continue;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-read-logo-'));
    const a = path.join(tmp, 'a'), b = path.join(tmp, 'b');
    try {
      const run = (out) => spawnSync(process.execPath, [CLI, 'template', 'read', logoPdf, '--logo', logoFile, '--out', out], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      const ra = run(a), rb = run(b);
      console.log(`lumaquill --logo ${logoName}: [pdf]`);
      if (ra.status !== 0 || rb.status !== 0) {
        console.log('  DIFF read failed');
        if (ra.stderr) console.log(ra.stderr.trim().split('\n').slice(0, 2).join('\n'));
        totalDiff++;
        continue;
      }
      const fa = filesUnder(a), fb = filesUnder(b);
      const diffs = [];
      for (const f of new Set([...fa, ...fb])) {
        if (!fa.includes(f) || !fb.includes(f)) { diffs.push(f); continue; }
        if (/^theirs\/.*\.png$/.test(f)) continue;
        if (!fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f)))) diffs.push(f);
      }
      if (diffs.length) { for (const f of diffs) console.log(`  DIFF ${f}`); totalDiff++; }
      else { console.log('  same'); totalSame++; }
      const look = JSON.parse(fs.readFileSync(path.join(a, 'look.json'), 'utf8'));
      const out = `${ra.stdout || ''}${ra.stderr || ''}`;
      const check = (ok, item, detail = '') => {
        if (ok) { console.log(`  match ${item}`); totalMatch++; }
        else { console.log(`  MISMATCH ${item}${detail ? ` (${detail})` : ''}`); totalMismatch++; }
      };
      const light = look.material?.logos?.light, dark = look.material?.logos?.dark;
      check(light?.from === 'given' && dark?.from === 'given', 'given logo files are recorded with from: given');
      check(light?.value?.kind === 'img' && dark?.value?.kind === 'img' && fs.existsSync(path.join(a, light.value.file)), 'given logo is copied into the look folder');
      check(Boolean(light?.value?.file) && fs.readFileSync(path.join(a, light.value.file)).equals(fs.readFileSync(logoFile)), 'given logo bytes are copied unchanged');
      for (const kindName of KINDS) {
        const k = look.frame.kinds[kindName];
        if (kindName === 'content') check(k.logos?.length === 1 && k.logos[0].box?.[0] + k.logos[0].box[2] === k.body.box[0] + k.body.box[2] && k.logos[0].box?.[1] === k.title.box[1], 'given logo sits at the right end of the title line on content');
        else check(k.logos?.length === 1 && k.logos[0].box?.[0] === k.body.box[0], `given logo has a slot at the frame left edge on ${kindName}`);
      }
      check(/Logo: given \(pictures\//.test(out), 'read says the logo is given');
      const pass = agentPass(a);
      check(pass.ok, 'given logo look passes template check after the stand-in agent pass', pass.out.trim().split('\n').slice(0, 2).join(' | '));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
}
console.log(`total: ${samples} samples, ${totalSame} same, ${totalDiff} DIFF, ${totalMatch} match, ${totalMismatch} MISMATCH`);
process.exitCode = totalDiff || totalMismatch || !samples ? 1 : 0;
