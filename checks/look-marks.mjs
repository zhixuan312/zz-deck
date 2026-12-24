import { useEmptyDeckHome } from './deck-home.mjs';
useEmptyDeckHome();
// look-marks: every company's chosen mark stands out in every figure, in the company's own colours, and the
// layouts, figures and kit pages keep their own rules in a learned look.
// Measures the LOOK-MARKS and LOOK-PAGES points on the sealed every-layout sample of the six companies in Chromium,
// fails for a missing chosen mark, and writes chart, marked-layout and page sheets and the phone pictures.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as pw from '@playwright/test';
import { fontArgsFor, attachCompanyFonts } from './company-fonts.mjs';

const ROOT = process.cwd();
const CLI = path.join(ROOT, 'packages/deck/dist/cli.js');
const SAMPLES = process.env.ZZ_SAMPLES_DIR ? path.resolve(process.env.ZZ_SAMPLES_DIR) : path.join(ROOT, 'checks/samples/companies');
const OUT = path.join(ROOT, 'out/look-marks');
const COMPANIES = ['brimmel', 'eskerlune', 'hadrevin', 'lumaquill', 'tarvenby', 'wrenholt'];
const CHART_SLIDES = ['columns', 'ranking', 'groups', 'shares', 'bridge', 'trend', 'scatter', 'heat', 'dots'];
const MARK_SLIDES = ['timeline', 'process', 'gantt', 'coverage', 'layers', 'quadrant', 'rings'];
const PAGE_SLIDES = ['picture-full', 'profiles', 'groups', 'trend', 'columns', 'timeline', 'rings', 'quadrant', 'before-after', 'colour', 'grounds'];
const PHONE_SHOTS = ['brimmel', 'hadrevin'];
const GENERAL = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/deck/assets/templates/general/look.json'), 'utf8'));
// Our pale blues are the general look's chart slots; a share piece carrying one of them is a colour of ours.
const OUR_PIECES = new Set(['part-1', 'part-2', 'part-3', 'part-4'].map((k) => String(GENERAL.material.colors[k]?.value ?? '').toLowerCase()));

let bad = 0;
function ok(cond, name, detail = '') {
  if (cond) console.log(`ok    ${name}`);
  else { console.log(`FAIL  ${name}${detail ? `: ${detail}` : ''}`); bad += 1; }
}
function cli(args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, out: (r.stdout || '') + (r.stderr || '') };
}
function must(args) {
  const r = cli(args);
  if (r.status !== 0) throw new Error(`zz-deck ${args.join(' ')} failed (${r.status}):\n${r.out.trim()}`);
  return r.out;
}
function sampleOf(dir, id) {
  const all = fs.readdirSync(dir).sort();
  const pptx = all.find((f) => /\.pptx?$/i.test(f) || /\.potx$/i.test(f));
  const docx = all.find((f) => /\.docx$/i.test(f) || /\.dotx$/i.test(f));
  const pdf = (id === 'lumaquill' ? all.find((f) => /brand-guidelines\.pdf$/i.test(f)) : undefined) ?? all.find((f) => /\.pdf$/i.test(f) && f !== 'pages.pdf');
  if (pptx) return { file: pptx, kind: 'pptx' };
  if (docx) return { file: docx, kind: 'docx' };
  if (pdf) return { file: pdf, kind: 'pdf' };
  return null;
}
const parse = (s) => {
  if (!s) return null;
  const t = String(s).trim();
  if (t === 'none' || t === 'transparent') return null;
  let m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(t);
  if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16), m[2] ? parseInt(m[2], 16) / 255 : 1];
  m = /^rgba?\(\s*([0-9.]+)[,\s]+([0-9.]+)[,\s]+([0-9.]+)(?:[,\s/]+([0-9.]+)(%?))?\s*\)$/i.exec(t);
  if (!m) return null;
  const a = m[4] === undefined ? 1 : Number(m[4]) / (m[5] === '%' ? 100 : 1);
  return [Number(m[1]), Number(m[2]), Number(m[3]), a];
};
const toHex = (c) => c ? '#' + c.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('') : null;
const hexOf = (s) => { const c = parse(s); return c && c[3] > 0 ? toHex(c) : null; };
const lum = (hex) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return 0;
  const c = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const blend = (fg, bg) => {
  const f = parse(fg), b = parse(bg);
  if (!f) return null;
  if (!b) return toHex(f);
  const a = f[3] ?? 1;
  return toHex([f[0] * a + b[0] * (1 - a), f[1] * a + b[1] * (1 - a), f[2] * a + b[2] * (1 - a)]);
};
// The largest channel error when `other` is read as `chosen` mixed with `ground`, and the share of chosen it needs.
function mixFit(chosen, ground, other) {
  const a = parse(chosen), b = parse(ground), c = parse(other);
  if (!a || !b || !c) return null;
  let bestI = 0, bestD = -1;
  for (let i = 0; i < 3; i++) { const d = Math.abs(a[i] - b[i]); if (d > bestD) { bestD = d; bestI = i; } }
  if (bestD < 4) return { t: 1, residual: 0 };
  const t = (c[bestI] - b[bestI]) / (a[bestI] - b[bestI]);
  let residual = 0;
  for (let i = 0; i < 3; i++) residual = Math.max(residual, Math.abs(c[i] - (t * a[i] + (1 - t) * b[i])));
  return { t, residual };
}
const cssHex = (look, v) => {
  if (!v) return null;
  const s = String(v);
  if (/^#[0-9a-f]{6}/i.test(s)) return s.slice(0, 7).toLowerCase();
  const c = look.material.colors?.[s];
  return c && /^#[0-9a-f]{6}/i.test(String(c.value)) ? String(c.value).slice(0, 7).toLowerCase() : null;
};
function lookFacts(look) {
  const m = look.material;
  const ground = cssHex(look, look.frame.kinds.content?.ground?.value) ?? '#ffffff';
  const ink = cssHex(look, 'ink') ?? '#000000';
  const light = cssHex(look, 'on-deep') ?? '#ffffff';
  const partNames = ['part-1', 'part-2', 'part-3', 'part-4'];
  const readParts = partNames.some((k) => m.colors[k]?.from === 'read');
  const paletteNames = m.theme ? (readParts ? partNames : ['accent', 'deep', 'mid', 'pale']) : partNames;
  const palette = paletteNames.map((n) => cssHex(look, n)).filter(Boolean);
  const figMain = cssHex(look, m.parts.figureMain.color.value);
  const mainFromFile = m.parts.figureMain.color.from === 'read' || m.parts.figureMain.color.from === 'measured';
  const keepFromFile = !m.theme && mainFromFile && Boolean(figMain);
  const partOurs = partNames.some((k) => m.colors[k]?.from === 'ours') || palette.some((h) => OUR_PIECES.has(h));
  const theirFour = paletteNames.length === 4 && paletteNames.every((name) => {
    const c = m.colors[name];
    const h = cssHex(look, name);
    return Boolean(c && (c.from === 'read' || c.from === 'measured') && h && contrast(h, ground) + 1e-9 >= 1.25);
  });
  const groundDark = lum(ground) < 0.3 || Boolean(look.frame.kinds.content?.dark?.value);
  const body = cssHex(look, look.material.textPairs?.content?.body?.color?.value) ?? ink;
  const darkGround = cssHex(look, look.frame.kinds.dark?.ground?.value) ?? ground;
  // The ground a figure in the stage stands on: the content ground, or the card shape of theirs behind the stage.
  let stageGround = ground;
  const contentKind = look.frame.kinds.content;
  const bodyBox = contentKind?.body?.box;
  let stageAvailableBottom = null;
  if (bodyBox && bodyBox.length === 4) {
    let best = null, area = Infinity;
    for (const sh of contentKind.shapes ?? []) {
      if (sh.arc || sh.ellipse?.value) continue;
      const b = sh.rect?.box;
      if (!b || b.length !== 4) continue;
      if (b[0] <= bodyBox[0] && b[1] <= bodyBox[1] && b[0] + b[2] >= bodyBox[0] + bodyBox[2] && b[1] + b[3] >= bodyBox[1] + bodyBox[3]) {
        const h = cssHex(look, sh.fill.value);
        if (!h) continue;
        const a = b[2] * b[3];
        if (a < area) { area = a; best = h; }
      }
    }
    if (best) stageGround = best;
    // The stage's available bottom, as geometry.ts gives it: their card's interior where a card covers the body box.
    const card = (() => {
      const cx = bodyBox[0] + bodyBox[2] / 2, cy = bodyBox[1] + bodyBox[3] / 2;
      let found = null;
      for (const sh of contentKind.shapes ?? []) {
        if (sh.arc || sh.ellipse?.value) continue;
        const b = sh.rect?.box;
        if (!b || b.length !== 4) continue;
        const h = cssHex(look, sh.fill.value);
        if (!h || h === ground) continue;
        if (cx >= b[0] && cx <= b[0] + b[2] && cy >= b[1] && cy <= b[1] + b[3]) found = b;
      }
      return found;
    })();
    let left = bodyBox[0], top = bodyBox[1], right = bodyBox[0] + bodyBox[2], bottom = bodyBox[1] + bodyBox[3];
    if (card) {
      const ownLeft = bodyBox[0] - card[0], ownRight = (card[0] + card[2]) - (bodyBox[0] + bodyBox[2]);
      const l = Math.max(0, card[0] + Math.max(40, ownLeft > 0 ? ownLeft : 0));
      const t = Math.max(0, card[1] + 24);
      const r = Math.min(1440, card[0] + card[2] - Math.max(40, ownRight > 0 ? ownRight : 0));
      const btm = Math.min(810, card[1] + card[3] - 24);
      if (r - l >= 240 && btm - t >= 160) { left = l; top = t; right = r; bottom = btm; }
    }
    let limit = bottom;
    const page = contentKind.page?.box, sourceBox = contentKind.source?.box, labelBox = contentKind.label?.box;
    if (page && page[1] > top) limit = Math.min(limit, page[1] - 8);
    if (sourceBox && sourceBox[1] > top) limit = Math.min(limit, sourceBox[1] - 8);
    if (contentKind.label?.text?.value?.trim() && labelBox && labelBox[1] > top) limit = Math.min(limit, labelBox[1] - 12);
    stageAvailableBottom = Math.max(top + 80 + 24 + 25, limit);
    void left; void right;
  }
  // The chosen mark of figures: their chart mark when the file shows one, else their emphasis colour when it holds 3:1
  // from the content ground (accent, emphasis, then their other colours), with the ground's ink when none does.
  let figureMark = figMain;
  if (!mainFromFile) {
    const roles = {};
    for (const [name, v] of Object.entries(m.colors ?? {})) if (v && (v.from === 'read' || v.from === 'measured') && /^#[0-9a-f]{6}$/i.test(String(v.value))) roles[name] = String(v.value).toLowerCase();
    const order = ['accent', 'emphasis', 'deep', 'ink', 'quiet', 'mid', 'pale', 'mist', 'white', 'on-deep', 'focus', 'press', 'whisper'];
    const held = order.find((k) => roles[k] && contrast(roles[k], ground) + 1e-9 >= 3);
    figureMark = held ? roles[held] : figMain;
  }
  return { ground, ink, light, body, darkGround, stageGround, stageAvailableBottom, readParts, paletteNames, palette, figMain, figureMark, mainFromFile, keepFromFile, partOurs, theirFour, groundDark, firstSeries: palette[0] ?? figMain }
}

function unmarkedSlidesHtml() {
  const head = (title) => `<header class="head"><h2>${title}</h2></header>`;
  const source = '<p class="source">Source: fictional test.</p>';
  const grouped = (focus) => `${head(focus === 'none' ? 'Grouped with focus left out' : 'Grouped with focus minus one')}<div class="stage"><figure class="fig" data-fig="grouped" aria-label="Two series: A 4 and 7, B 5 and 3."><script type="application/json">${JSON.stringify({ series: ['One', 'Two'], ...(focus === 'none' ? {} : { focus: -1 }), items: [['A', [4, 7]], ['B', [5, 3]]] })}</script></figure></div>${source}`;
  const radar = (focus) => `${head('Radar with no marked series')}<div class="stage"><div class="split"><div class="copy"><h3>Two profiles</h3><p>Two profiles.</p><p class="key"><i></i>First</p><p class="key key--dash"><i></i>Second</p></div><figure class="fig" data-fig="radar" aria-label="Scores from 1 to 5, first then second: A 5 and 2, B 4 and 4, C 5 and 1, D 2 and 5, E 2 and 4."><script type="application/json">${JSON.stringify({ max: 5, axes: ['A', 'B', 'C', 'D', 'E'], ...(focus === 'none' ? {} : { focus: -1 }), series: [{ values: [5, 4, 5, 2, 2] }, { values: [2, 4, 1, 5, 4] }] })}</script></figure></div></div>${source}`;
  return [[
    'nomark-grouped-none', grouped('none'),
  ], [
    'nomark-grouped-neg', grouped('-1'),
  ], [
    'nomark-radar-none', radar('none'),
  ], [
    'nomark-radar-neg', radar('-1'),
  ]].map(([id, inner]) => `<section class="slide" data-slide-id="${id}" data-chapter="Test" aria-label="${id}">${inner}</section>`).join('\n') + '\n';
}

function findingSlidesHtml() {
  return `<section class="slide" data-slide-id="finding" data-chapter="Test" aria-label="A finding">
<header class="head"><h2>A finding</h2></header>
<div class="stage"><div class="finding"><div class="copy"><p class="label">A label</p><p class="figure-no">+12</p><h3>A heading</h3><p>A sentence under the figure.</p></div><figure class="fig" data-fig="columns" aria-label="Four values: A 1, B 2, C 3 and D 4."><script type="application/json">{"items":[["A",1],["B",2],["C",3],["D",4]]}</script></figure></div></div>
<p class="source">Source: fictional test.</p></section>
`;
}

function tablesSlidesHtml() {
  return `<section class="slide" data-slide-id="tables" data-chapter="Test" aria-label="Marked cells on a striped row and a plain row"><header class="head"><h2>Marked cells on a striped row and a plain row</h2></header><div class="stage"><table class="table"><thead><tr><th>Stage</th><th class="n">Count</th><th class="n">Status</th></tr></thead><tbody><tr><th>Row one</th><td class="n">12</td><td class="n on">Marked one</td></tr><tr><th>Row two</th><td class="n">18</td><td class="n on">Marked two</td></tr><tr><th>Row three</th><td class="n">24</td><td class="n">Plain</td></tr><tr><th>Row four</th><td class="n">30</td><td class="n">Plain</td></tr></tbody></table></div><p class="source">Source: fictional test.</p></section>
`;
}

async function prepare() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const looks = {};
  for (const id of COMPANIES) {
    const dir = path.join(SAMPLES, id);
    const sample = sampleOf(dir, id);
    if (!sample) throw new Error(`${id}: no sample file`);
    const template = path.join(OUT, id, 'template');
    const args = ['template', 'read', path.join(dir, sample.file), '--out', template];
    const pages = path.join(dir, 'pages.pdf');
    if (sample.kind !== 'pdf' && fs.existsSync(pages)) args.push('--pages', pages);
    if (id === 'lumaquill' && sample.kind === 'pdf') args.push('--slides', '6');
    if (sample.kind === 'pdf') for (const logo of ['logo.svg', 'logo-light.svg']) {
      const f = path.join(dir, logo);
      if (fs.existsSync(f)) args.push('--logo', f);
    }
    if (sample.kind !== 'pdf') args.push(...fontArgsFor(dir, path.join(dir, sample.file), sample.kind));
    must(args);
    if (sample.kind === 'pdf') attachCompanyFonts(template, dir);
    must(['template', 'seal', template, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
    const checked = must(['template', 'check', template]);
    if (!/passes check/.test(checked)) throw new Error(`${id}: template check did not pass\n${checked}`);
    const look = JSON.parse(fs.readFileSync(path.join(template, 'look.json'), 'utf8'));
    // A column figure with no chosen mark must keep the full colour.
    const nomarkSlides = path.join(OUT, id, 'nomark.slides.html');
    fs.writeFileSync(nomarkSlides, `<section class="slide" data-slide-id="nomark-columns" data-chapter="Test" aria-label="Four values with no mark"><header class="head"><h2>Four values with no mark</h2></header><div class="stage"><figure class="fig" data-fig="columns" aria-label="Four values: A 4, B 7, C 5 and D 3."><script type="application/json">{"items":[["A",4],["B",7],["C",5],["D",3]]}</script></figure></div><p class="source">Source: fictional test.</p></section>
<section class="slide" data-slide-id="nomark-bars" data-chapter="Test" aria-label="Four bars with no mark"><header class="head"><h2>Four bars with no mark</h2></header><div class="stage"><figure class="fig" data-fig="bars" aria-label="Four bars: A 4, B 7, C 5 and D 3."><script type="application/json">{"items":[["A",4],["B",7],["C",5],["D",3]]}</script></figure></div><p class="source">Source: fictional test.</p></section>
`);
    const nomarkDeck = path.join(OUT, id, 'nomark.html');
    must(['deck', 'build', nomarkSlides, '--lang', 'en-US', '--template', template, '--out', nomarkDeck]);
    // The radar with the other series marked and the key lines written in the other order.
    const altSlides = path.join(OUT, id, 'radar-alt.slides.html');
    fs.writeFileSync(altSlides, `<section class="slide" data-slide-id="profiles-alt" data-chapter="Test" aria-label="Two profiles in the other order"><header class="head"><h2>Two profiles in the other order</h2></header><div class="stage"><div class="split"><div class="copy"><h3>Another order</h3><p>Two profiles.</p><p class="key key--dash"><i></i>First</p><p class="key"><i></i>Second</p></div><figure class="fig" data-fig="radar" aria-label="Scores from 1 to 5, first then second: A 5 and 2, B 4 and 4, C 5 and 1, D 2 and 5, E 2 and 4."><script type="application/json">${JSON.stringify({ max: 5, axes: ['A', 'B', 'C', 'D', 'E'], series: [{ values: [5, 4, 5, 2, 2] }, { values: [2, 4, 1, 5, 4], focus: 1 }] })}</script></figure></div></div><p class="source">Source: fictional test.</p></section>
<section class="slide" data-slide-id="profiles-keyfirst" data-chapter="Test" aria-label="Two profiles with the marked key written first"><header class="head"><h2>Two profiles with the marked key written first</h2></header><div class="stage"><div class="split"><div class="copy"><h3>Marked key first</h3><p>Two profiles.</p><p class="key"><i></i>Second</p><p class="key key--dash"><i></i>First</p></div><figure class="fig" data-fig="radar" aria-label="Scores from 1 to 5, first then second: A 5 and 2, B 4 and 4, C 5 and 1, D 2 and 5, E 2 and 4."><script type="application/json">${JSON.stringify({ max: 5, axes: ['A', 'B', 'C', 'D', 'E'], series: [{ values: [5, 4, 5, 2, 2] }, { values: [2, 4, 1, 5, 4], focus: 1 }] })}</script></figure></div></div><p class="source">Source: fictional test.</p></section>
`);
    const radarAlt = path.join(OUT, id, 'radar-alt.html');
    must(['deck', 'build', altSlides, '--lang', 'en-US', '--template', template, '--out', radarAlt]);
    // Unmarked series: a radar and a grouped with no marked series (focus left out and focus -1).
    const unmarkedSlides = path.join(OUT, id, 'unmarked.slides.html');
    fs.writeFileSync(unmarkedSlides, unmarkedSlidesHtml());
    const unmarkedDeck = path.join(OUT, id, 'unmarked.html');
    must(['deck', 'build', unmarkedSlides, '--lang', 'en-US', '--template', template, '--out', unmarkedDeck]);
    // Marked table cells on a striped (odd) row and on a plain (even) row, for the slide and the phone column.
    const tablesSlides = path.join(OUT, id, 'tables.slides.html');
    fs.writeFileSync(tablesSlides, tablesSlidesHtml());
    const tablesDeck = path.join(OUT, id, 'tables.html');
    must(['deck', 'build', tablesSlides, '--lang', 'en-US', '--template', template, '--out', tablesDeck]);
    const entry = { dir, template, sample: path.join(template, 'sample.html'), look, nomarkDeck, radarAlt, unmarkedDeck, tablesDeck };
    if (id === 'wrenholt') {
      // The agreed sample's measures slide: its marked target cell on a striped row.
      const measuresDeck = path.join(OUT, id, 'measures.html');
      must(['deck', 'build', path.join(ROOT, 'checks/samples/sample-set/en-US/slides.html'),
        '--doc', path.join(ROOT, 'checks/samples/sample-set/en-US/article.md'),
        '--lang', 'en-US', '--template', template, '--out', measuresDeck]);
      entry.measuresDeck = measuresDeck;
    }
    looks[id] = entry;
  }
  const oursDir = path.join(OUT, 'ours');
  fs.mkdirSync(oursDir, { recursive: true });
  const oursSlides = path.join(oursDir, 'unmarked.slides.html');
  fs.writeFileSync(oursSlides, unmarkedSlidesHtml());
  const oursDeck = path.join(oursDir, 'unmarked.html');
  must(['deck', 'build', oursSlides, '--lang', 'en-US', '--out', oursDeck]);
  const oursFindingSlides = path.join(oursDir, 'finding.slides.html');
  fs.writeFileSync(oursFindingSlides, findingSlidesHtml());
  const oursFindingDeck = path.join(oursDir, 'finding.html');
  must(['deck', 'build', oursFindingSlides, '--lang', 'en-US', '--out', oursFindingDeck]);
  looks.ours = { dir: oursDir, look: GENERAL, unmarkedDeck: oursDeck, findingDeck: oursFindingDeck, ours: true };
  return looks;
}

async function measure(page, file) {
  const errors = [];
  page.removeAllListeners('pageerror');
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('file://' + path.resolve(file) + '?shot=1');
  await page.evaluate(() => window.deck?.ready);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(80);
  const data = await page.evaluate(() => {
    const slides = [...document.querySelectorAll('.slide')];
    const find = (id) => slides.find((s) => s.dataset.slideId === id);
    const parse = (s) => {
      const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/i.exec(String(s || '').trim());
      return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null;
    };
    const parseHex = (s) => {
      const m = /^#([0-9a-f]{6})/i.exec(String(s || '').trim());
      return m ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16), 1] : parse(s);
    };
    const rgbStr = (c) => c ? `rgb(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])})` : null;
    const effBg = (el) => {
      const layers = [];
      for (let p = el; p; p = p.parentElement) {
        const c = parse(getComputedStyle(p).backgroundColor);
        if (c && c[3] > 0) layers.push(c);
        if (c && c[3] >= 0.999) break;
      }
      let bg = [255, 255, 255, 1];
      for (let i = layers.length - 1; i >= 0; i--) {
        const l = layers[i];
        bg = [l[0] * l[3] + bg[0] * (1 - l[3]), l[1] * l[3] + bg[1] * (1 - l[3]), l[2] * l[3] + bg[2] * (1 - l[3]), 1];
      }
      return rgbStr(bg);
    };
    const root = document.documentElement;
    const cssVar = (name) => getComputedStyle(root).getPropertyValue(name).trim();
    const figs = [];
    for (const s of slides) {
      const f = s.querySelector('.fig');
      if (!f || !s.dataset.slideId) continue;
      const type = f.dataset.fig;
      const script = f.querySelector('script[type="application/json"]');
      const json = script ? JSON.parse(script.textContent) : null;
      const svg = f.querySelector('svg');
      const info = { slide: s.dataset.slideId, type, json, hasSvg: Boolean(svg) };
      if (svg && (type === 'columns' || type === 'bars')) {
        info.chosen = [...svg.querySelectorAll('.deep.s1')].map((e) => getComputedStyle(e).fill);
        info.others = [...svg.querySelectorAll('.mid.s1')].map((e) => getComputedStyle(e).fill);
      }
      if (svg && type === 'grouped') {
        info.s1 = [...svg.querySelectorAll('path.s1,circle.s1')].map((e) => getComputedStyle(e).fill);
        info.s2 = [...svg.querySelectorAll('path.s2,circle.s2')].map((e) => getComputedStyle(e).fill);
        info.focus = json?.focus;
      }
      if (svg && type === 'stacked') {
        info.pieces = {};
        info.dots = {};
        for (let n = 1; n <= 4; n++) {
          const rect = svg.querySelector(`rect.part-${n}`);
          if (rect) { const cs = getComputedStyle(rect); info.pieces[n] = { fill: cs.fill, stroke: cs.stroke, strokeWidth: cs.strokeWidth, fillOpacity: cs.fillOpacity }; }
          const dot = svg.querySelector(`circle.part-${n}`);
          if (dot) { const cs = getComputedStyle(dot); info.dots[n] = { fill: cs.fill, stroke: cs.stroke, strokeWidth: cs.strokeWidth }; }
        }
        info.texts = [...svg.querySelectorAll('text')].filter((t) => /\bp[1-4]\b/.test(t.getAttribute('class') || '')).map((t) => {
          const cls = t.getAttribute('class') || '';
          const n = Number((/\bp([1-4])\b/.exec(cls) || [])[1]);
          return { n, text: t.textContent, cls, fill: getComputedStyle(t).fill };
        });
      }
      if (svg) {
        info.svgTexts = [...svg.querySelectorAll('text')].map((t) => ({ text: t.textContent, cls: t.getAttribute('class') || '', fill: getComputedStyle(t).fill }));
        if (type === 'waterfall') info.deep = [...svg.querySelectorAll('rect.deep')].map((e) => getComputedStyle(e).fill);
        if (type === 'scatter' || type === 'dots') info.deepCircles = [...svg.querySelectorAll('circle.deep')].map((e) => getComputedStyle(e).fill);
        if (type === 'gantt') info.deepRects = [...svg.querySelectorAll('rect.deep')].map((e) => getComputedStyle(e).fill);
        if (type === 'funnel') info.deepPaths = [...svg.querySelectorAll('path.deep')].map((e) => getComputedStyle(e).fill);
      }
      if (svg && type === 'heat') {
        const cells = [...svg.querySelectorAll('rect')].filter((r) => !r.classList.contains('plate')).map((r) => {
          const cs = getComputedStyle(r);
          return { x: +r.getAttribute('x'), y: +r.getAttribute('y'), w: +r.getAttribute('width'), h: +r.getAttribute('height'), fill: cs.fill, fillOpacity: cs.fillOpacity };
        });
        const plates = [...svg.querySelectorAll('rect.plate')].map((r) => {
          const cs = getComputedStyle(r);
          return { x: +r.getAttribute('x'), y: +r.getAttribute('y'), w: +r.getAttribute('width'), h: +r.getAttribute('height'), fill: cs.fill };
        });
        const texts = [...svg.querySelectorAll('text')].map((t) => ({ x: +t.getAttribute('x'), y: +t.getAttribute('y'), text: t.textContent, cls: t.getAttribute('class') || '', fill: getComputedStyle(t).fill }));
        info.cells = cells;
        info.plates = plates;
        info.texts = texts;
      }
      figs.push(info);
    }
    const timeline = (() => {
      const s = find('timeline');
      if (!s) return null;
      const on = s.querySelector('.timeline>.on');
      const others = [...s.querySelectorAll('.timeline>div:not(.on)')];
      return {
        hasOn: Boolean(on),
        onBg: on ? getComputedStyle(on, '::after').backgroundColor : null,
        otherBgs: others.map((e) => getComputedStyle(e, '::after').backgroundColor),
        ground: getComputedStyle(s).backgroundColor,
      };
    })();
    const tags = [];
    for (const s of slides) {
      for (const t of s.querySelectorAll('.tag--on,.table .on .tag')) {
        const r = t.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const cs = getComputedStyle(t);
        const lineColors = [cs.boxShadow, cs.borderTopColor, cs.outlineColor].join(' ');
        tags.push({
          slide: s.dataset.slideId || '', cls: t.getAttribute('class') || '', text: t.textContent.trim(),
          fill: cs.backgroundColor, color: cs.color, line: lineColors,
          ground: effBg(t.parentElement), inMarked: Boolean(t.closest('.on')),
        });
      }
    }
    const slideGround = (() => { const s = find('columns') || slides.find((x) => x.dataset.zzKind === 'content'); return s ? getComputedStyle(s).backgroundColor : null; })();
    const tableHead = (() => {
      for (const s of slides) {
        const th = s.querySelector('.table thead th'); if (!th) continue;
        const cs = getComputedStyle(th);
        return { slide: s.dataset.slideId || '', borderColor: cs.borderBottomColor, borderWidth: parseFloat(cs.borderBottomWidth) || 0, ink: getComputedStyle(s).color, ground: effBg(th) };
      }
      return null;
    })();
    const layers = (() => {
      const s = find('layers'); if (!s) return null;
      const on = s.querySelector('.layer.on');
      const others = [...s.querySelectorAll('.layer:not(.on)')];
      return {
        hasOn: Boolean(on),
        onBg: on ? getComputedStyle(on).backgroundColor : null,
        onTexts: on ? [...on.querySelectorAll('h3,p,.label')].map((e) => getComputedStyle(e).color) : [],
        otherBgs: others.map((e) => getComputedStyle(e).backgroundColor),
        ground: getComputedStyle(s).backgroundColor,
      };
    })();
    const stepLine = (() => {
      const one = (sid, sel) => { const s = find(sid); const e = s?.querySelector(sel); return s && e ? { border: getComputedStyle(e).borderTopColor, ground: getComputedStyle(s).backgroundColor } : null; };
      return { process: one('process', '.step.on'), roadmap: one('roadmap', '.steps--stages .step.on') };
    })();
    const dotsNo = (() => { const s = find('dots'); if (!s) return null; const e = s.querySelector('.figure-no'); return e ? { color: getComputedStyle(e).color, ground: getComputedStyle(s).backgroundColor } : null; })();
    const rectOf = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
    const quad = (() => {
      const s = find('quadrant'); if (!s) return null;
      const on = s.querySelector('.quad>.cell.on');
      const others = [...s.querySelectorAll('.quad>.cell:not(.on)')];
      const q = s.querySelector('.quad'), stage = s.querySelector('.stage');
      return {
        hasOn: Boolean(on),
        onBg: on ? getComputedStyle(on).backgroundColor : null,
        onTexts: on ? [...on.querySelectorAll('h3,p,.label')].map((e) => getComputedStyle(e).color) : [],
        otherBgs: others.map((e) => effBg(e)),
        ground: getComputedStyle(s).backgroundColor,
        chips: on ? [...on.querySelectorAll('.chips span')].map((e) => ({ bg: getComputedStyle(e).backgroundColor, color: getComputedStyle(e).color, box: rectOf(e) })) : [],
        cellBox: rectOf(on), quadBox: rectOf(q), stageBox: rectOf(stage),
        cross: getComputedStyle(q, '::before').backgroundImage, ink: getComputedStyle(q).color, crossGround: effBg(q),
      };
    })();
    const rings = (() => {
      const s = find('rings'); if (!s) return null;
      const on = s.querySelector('.ring.on');
      if (!on) return { hasOn: false };
      const outer = on.parentElement;
      const core = on.querySelector('.core');
      return {
        hasOn: true,
        onBg: getComputedStyle(on).backgroundColor,
        onTexts: [...on.querySelectorAll('p,.label,.label.em')].map((e) => getComputedStyle(e).color),
        outerBg: effBg(outer),
        coreBg: core ? getComputedStyle(core).backgroundColor : null,
        coreColor: core ? getComputedStyle(core).color : null,
        ringShadow: getComputedStyle(on).boxShadow,
        ground: getComputedStyle(s).backgroundColor,
      };
    })();
    const beforeAfter = (() => {
      const s = find('before-after'); if (!s) return null;
      return { panels: [...s.querySelectorAll('.shot .panel')].map((p) => ({ panel: rectOf(p), app: rectOf(p.querySelector('.app')) })) };
    })();
    const picFull = (() => {
      const s = find('picture-full'); if (!s) return null;
      const visual = s.querySelector(':scope>.visual'), panel = s.querySelector('.panel');
      const foot = s.querySelector(':scope>.foot');
      const frame = [...s.querySelectorAll(':scope>.tpl-label,:scope>.tpl-logo,:scope>.tpl-shape,:scope>.tpl-picture,:scope>.tpl-fixed,:scope>.tpl-title-mark,:scope>.tpl-label-above')].map((e) => ({ cls: e.className, shown: (() => { const cs = getComputedStyle(e), b = e.getBoundingClientRect(); return cs.display !== 'none' && b.width > 0 && b.height > 0; })() }));
      const wordEl = panel ? panel.querySelector('.tpl-full-foot') : null, src = panel ? panel.querySelector('.source') : null;
      const info = (e) => { if (!e) return null; const cs = getComputedStyle(e), b = e.getBoundingClientRect(); return { ...rectOf(e), color: cs.color, fontSize: cs.fontSize, visible: cs.display !== 'none' && b.width > 0 && b.height > 0 }; };
      return { slide: rectOf(s), visual: rectOf(visual), panel: rectOf(panel), panelColor: panel ? getComputedStyle(panel).color : null, panelBg: panel ? getComputedStyle(panel).backgroundColor : null, word: info(wordEl), source: info(src), frame, footShown: foot ? getComputedStyle(foot).visibility !== 'hidden' && foot.getBoundingClientRect().width > 0 : false, panelText: panel ? panel.textContent : '', wordText: wordEl ? wordEl.textContent : '' };
    })();
    const profiles = (() => {
      const s = find('profiles'); if (!s) return null;
      const f = s.querySelector('.fig[data-fig="radar"]'), svg = f?.querySelector('svg');
      if (!svg) return { hasSvg: false };
      const lines = [...svg.querySelectorAll('polygon.area,polygon.ln')].map((p) => { const cs = getComputedStyle(p); return { cls: p.getAttribute('class') || '', fill: cs.fill, stroke: cs.stroke, fillOpacity: cs.fillOpacity, dash: cs.strokeDasharray }; });
      const dots = [...svg.querySelectorAll('circle.deep')].map((c) => ({ cls: c.getAttribute('class') || '', fill: getComputedStyle(c).fill }));
      const keys = [...s.querySelectorAll('.key')].map((k) => { const i = k.querySelector('i'), cs = getComputedStyle(i); return { cls: k.getAttribute('class') || '', text: k.textContent.trim(), color: cs.borderTopColor, style: cs.borderTopStyle }; });
      return { hasSvg: true, lines, dots, keys, ground: getComputedStyle(s).backgroundColor, figGround: getComputedStyle(f).backgroundColor };
    })();
    const kit = (() => {
      const read = (s) => {
        if (!s) return null;
        const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
        const words = (els) => els.map((e) => ({ text: e.textContent.trim(), color: getComputedStyle(e).color, box: box(e) }));
        const sw = s.querySelectorAll('.swatches>div');
        const swatches = sw.length ? [...sw].map((d) => {
          const chip = d.querySelector('.swatch-chip');
          const bgEl = chip || d;
          const cs = getComputedStyle(bgEl);
          return { kind: 'colour', role: d.dataset.swatch || '', under: d.classList.contains('swatch--under'), bg: cs.backgroundColor, shadow: cs.boxShadow, box: box(bgEl), words: words([...d.querySelectorAll('h3,p')]), slide: box(s) };
        }) : [];
        const gs = [...s.querySelectorAll('.panel[data-ground-swatch]')].map((d) => {
          const chip = d.querySelector('.swatch-chip');
          const bgEl = chip || d;
          const cs = getComputedStyle(bgEl);
          return { kind: 'ground', role: d.dataset.groundSwatch || '', under: d.classList.contains('panel--swatch'), bg: cs.backgroundColor, shadow: cs.boxShadow, box: box(bgEl), words: words([...d.querySelectorAll('h2')]), slide: box(s) };
        });
        return { slide: box(s), swatches, grounds: gs, stage: box(s.querySelector('.stage')) };
      };
      return { colour: read(find('colour')), grounds: read(find('grounds')) };
    })();
    const titleMarks = ['cover-picture', 'quote', 'answer'].map((sid) => {
      const s = find(sid);
      if (!s) return { sid, missing: true };
      const shown = (e) => getComputedStyle(e).display !== 'none';
      const shapes = [...s.querySelectorAll(':scope>.tpl-shape,:scope>.tpl-title-mark')].map((e) => ({
        cls: e.className, arc: e.classList.contains('tpl-arc'), mark: e.classList.contains('tpl-title-mark'), shown: shown(e),
      }));
      return { sid, hasTitle: Boolean(s.querySelector('.head h2,.cover>h1,.section h1,.statement h1')), shapes };
    });
    return {
      figs, timeline, tags, slideGround, tableHead, layers, stepLine, dotsNo, quad, rings, beforeAfter, picFull, profiles, kit, titleMarks,
      css: { mark: cssVar('--fig-mark'), other: cssVar('--fig-other'), ground: cssVar('--fig-ground'), series: [1, 2, 3, 4].map((i) => cssVar('--fig-series-' + i)), heat: [0, 1, 2, 3, 4, 5].map((i) => cssVar('--fig-heat-' + i)), share: [1, 2, 3, 4].map((i) => cssVar('--fig-share-' + i)) },
    };
  });
  return { ...data, errors };
}

async function measureNomark(page, file) {
  await page.goto('file://' + path.resolve(file) + '?shot=1');
  await page.evaluate(() => window.deck?.ready);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(80);
  return page.evaluate(() => {
    const out = {};
    for (const s of document.querySelectorAll('.slide')) {
      const f = s.querySelector('.fig');
      const svg = f?.querySelector('svg');
      if (!svg) continue;
      out[s.dataset.slideId] = {
        chosen: [...svg.querySelectorAll('.deep.s1')].length,
        fills: [...svg.querySelectorAll('.mid.s1')].map((e) => getComputedStyle(e).fill),
      };
    }
    return out;
  });
}

async function measureAlt(page, file) {
  await page.goto('file://' + path.resolve(file) + '?shot=1');
  await page.evaluate(() => window.deck?.ready);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(80);
  return page.evaluate(() => {
    const read = (sid) => {
      const s = [...document.querySelectorAll('.slide')].find((x) => x.dataset.slideId === sid);
      const svg = s?.querySelector('.fig[data-fig="radar"] svg');
      if (!svg) return { hasSvg: false };
      const lines = [...svg.querySelectorAll('polygon.area,polygon.ln')].map((p) => { const cs = getComputedStyle(p); return { cls: p.getAttribute('class') || '', fill: cs.fill, stroke: cs.stroke, dash: cs.strokeDasharray }; });
      const keys = [...s.querySelectorAll('.key')].map((k) => { const i = k.querySelector('i'), cs = getComputedStyle(i); return { cls: k.getAttribute('class') || '', text: k.textContent.trim(), color: cs.borderTopColor, style: cs.borderTopStyle }; });
      return { hasSvg: true, lines, keys, ground: getComputedStyle(s).backgroundColor };
    };
    return { ...read('profiles-alt'), keyfirst: read('profiles-keyfirst') };
  });
}

function evaluateLook(id, info, m, facts) {
  const ground = hexOf(m.slideGround) ?? facts.ground;
  const markSource = facts.figureMark;
  const markCss = markSource;
  ok(hexOf(m.css.mark) === markSource, `${id}: the emitted chosen mark is the look's emphasis colour in every figure`, `${hexOf(m.css.mark)} vs ${markSource}`);
  const otherCss = hexOf(m.css.other);
  const errors = m.errors;
  ok(errors.length === 0, `${id}: the sample opens with no script error`, errors.slice(0, 2).join(' | '));

  // 11c. A title mark or smile arc belongs to a title: no title on the slide, no mark; bars their page places by itself stay.
  {
    const tm = Object.fromEntries((m.titleMarks || []).map((x) => [x.sid, x]));
    const titleless = ['cover-picture', 'quote'].map((sid) => tm[sid]).filter((x) => x && !x.missing);
    if (titleless.length === 2) {
      const marks = titleless.flatMap((x) => x.shapes.filter((sh) => (sh.arc || sh.mark) && sh.shown).map((sh) => `${x.sid}:${sh.cls.trim()}`));
      ok(marks.length === 0, `${id}: pages without a title draw no title mark or smile arc`, marks.join(' | '));
      const contentKind = info.look.frame.kinds.content;
      const wantBars = (contentKind?.shapes || []).filter((sh) => !sh.arc).length;
      const barBad = titleless.flatMap((x) => {
        const visible = x.shapes.filter((sh) => !sh.arc && !sh.mark && sh.shown).length;
        return visible === wantBars ? [] : [`${x.sid}: ${visible}/${wantBars}`];
      });
      ok(barBad.length === 0, `${id}: bars and shapes their page places by itself stay on pages without a title`, barBad.join(' | '));
      if ((contentKind?.shapes || []).some((sh) => sh.arc) || contentKind?.titleMark) {
        ok(Boolean(tm.answer?.shapes?.some((sh) => (sh.arc || sh.mark) && sh.shown)), `${id}: a slide with a title keeps its title mark`);
      }
    }
  }

  // 1. Columns and bars with one chosen mark.
  const cb = m.figs.filter((f) => f.type === 'columns' || f.type === 'bars');
  ok(cb.length >= 3, `${id}: the sample has columns and bars figures`, String(cb.length));
  let missingMark = [];
  for (const f of cb) {
    const expectedMarked = (f.json?.items || []).some((it) => it[2]);
    if (expectedMarked && (!f.chosen || f.chosen.length === 0)) missingMark.push(`${f.slide} (${f.type})`);
    if (!expectedMarked) continue;
    const chosen = (f.chosen || []).map((s) => blend(s, ground)).filter(Boolean);
    const others = (f.others || []).map((s) => blend(s, ground)).filter(Boolean);
    if (!chosen.length || !others.length) { ok(false, `${id} ${f.slide}: ${f.type} has a chosen mark and other bars`, `chosen=${chosen.length} others=${others.length}`); continue; }
    const chosenSet = [...new Set(chosen)];
    const otherSet = [...new Set(others)];
    ok(chosenSet.length === 1 && otherSet.length === 1, `${id} ${f.slide}: ${f.type} draws one chosen colour and one other colour`, `chosen ${chosenSet.join(',')} others ${otherSet.join(',')}`);
    const chosenHex = chosenSet[0], otherHex = otherSet[0];
    const canFirst = !facts.keepFromFile && facts.firstSeries
      && contrast(facts.firstSeries, facts.figureMark) + 1e-9 >= 1.6 && contrast(facts.firstSeries, ground) + 1e-9 >= 1.5;
    const expectedChosen = facts.figureMark;
    const expectedOther = facts.keepFromFile ? (cssHex(info.look, 'mid') ?? otherHex) : canFirst ? facts.firstSeries : otherCss;
    ok(chosenHex === expectedChosen, `${id} ${f.slide}: chosen ${f.type} takes the look's emphasis colour`, `${chosenHex} vs ${expectedChosen}`);
    if (facts.keepFromFile) {
      ok(otherHex === expectedOther, `${id} ${f.slide}: their chart keeps its other colour`, `${otherHex} vs ${expectedOther}`);
    } else if (canFirst) {
      ok(otherHex === expectedOther, `${id} ${f.slide}: other ${f.type} bars take their first chart series`, `${otherHex} vs ${expectedOther}`);
    } else {
      const fit = mixFit(chosenHex, ground, otherHex);
      ok(Boolean(expectedOther && otherHex === expectedOther) && fit && fit.t > 0 && fit.t < 0.999 && fit.residual <= 2.5,
        `${id} ${f.slide}: other ${f.type} bars are their chosen colour mixed only with the ground`,
        `other ${otherHex} vs expected ${expectedOther}; chosen ${chosenHex}, ground ${ground}, fit ${fit ? fit.t.toFixed(3) + '/' + fit.residual.toFixed(1) : 'none'}`);
    }
    const conChosenGround = contrast(chosenHex, ground);
    const conOtherGround = contrast(otherHex, ground);
    const conChosenOther = contrast(chosenHex, otherHex);
    ok(conChosenGround + 1e-9 >= 3, `${id} ${f.slide}: chosen ${f.type} bar stands at least 3:1 from the ground`, `${conChosenGround.toFixed(2)}:1`);
    ok(conChosenOther + 1e-9 >= 1.6, `${id} ${f.slide}: chosen ${f.type} bar stands at least 1.6:1 from the others`, `${conChosenOther.toFixed(2)}:1`);
    ok(conOtherGround + 1e-9 >= 1.5, `${id} ${f.slide}: other ${f.type} bars stand at least 1.5:1 from the ground`, `${conOtherGround.toFixed(2)}:1`);
  }
  ok(missingMark.length === 0, `${id}: every marked columns or bars figure has a chosen mark`, missingMark.join(', '));

  // Two or more series keep their series colours, and the unmarked figure keeps its full colour.
  const grouped = m.figs.find((f) => f.type === 'grouped');
  if (grouped) {
    const s1 = [...new Set((grouped.s1 || []).map((s) => blend(s, ground)).filter(Boolean))];
    const s2 = [...new Set((grouped.s2 || []).map((s) => blend(s, ground)).filter(Boolean))];
    const exp1 = info.look.material.theme ? facts.palette[0] : cssHex(info.look, 'mid');
    const exp2 = info.look.material.theme ? facts.palette[1] : facts.figMain;
    ok(s1.length === 1 && s2.length === 1 && s1[0] === exp1 && s2[0] === exp2,
      `${id}: two series keep their series colours (${grouped.slide})`, `s1 ${s1.join(',')} want ${exp1}; s2 ${s2.join(',')} want ${exp2}`);
  }
  const nomark = m.nomark;
  const fullExpected = facts.keepFromFile ? (otherCss ?? cssHex(info.look, 'mid')) : facts.firstSeries;
  for (const sid of ['nomark-columns', 'nomark-bars']) {
    const nm = nomark?.[sid];
    const fills = [...new Set((nm?.fills || []).map((s) => blend(s, ground)).filter(Boolean))];
    ok(Boolean(nm) && nm.chosen === 0 && new Set(nm.fills).size === 1 && fills.length === 1 && fills[0] === fullExpected,
      `${id}: ${sid} with no mark keeps the full colour of every bar`,
      nm ? `chosen ${nm.chosen}, fills ${fills.join(',')} want ${fullExpected}` : 'no figure');
  }

  // 2. The chosen point of a timeline.
  if (m.timeline) {
    const on = blend(m.timeline.onBg, ground);
    const others = [...new Set(m.timeline.otherBgs.map((s) => blend(s, ground)).filter(Boolean))];
    ok(m.timeline.hasOn, `${id}: the timeline has a chosen point`);
    if (on) {
      ok(on === markCss, `${id}: the chosen timeline point takes the chosen mark colour`, `${on} vs ${markCss}`);
      ok(contrast(on, ground) + 1e-9 >= 3, `${id}: the chosen timeline point stands at least 3:1 from the ground`, `${contrast(on, ground).toFixed(2)}:1`);
      ok(others.length === 1 && contrast(on, others[0]) + 1e-9 >= 1.6, `${id}: the chosen timeline point stands at least 1.6:1 from the other points`, `${others.join(',')} ${others[0] ? contrast(on, others[0]).toFixed(2) : '?'}:1`);
      ok(others.length === 1 && contrast(others[0], ground) + 1e-9 >= 1.5, `${id}: the other timeline points stand at least 1.5:1 from the ground`, others[0] ? `${contrast(others[0], ground).toFixed(2)}:1` : 'none');
    } else ok(false, `${id}: the chosen timeline point draws a colour`);
  } else ok(false, `${id}: the sample has a timeline slide`);

  // 3. Share pieces, their gaps and key dots.
  const stacked = m.figs.find((f) => f.type === 'stacked');
  ok(Boolean(stacked), `${id}: the sample has a share bar`);
  if (stacked) {
    const pieces = stacked.pieces || {};
    const dots = stacked.dots || {};
    const pieceHex = {};
    const gapsOk = [], dotsOk = [], strokesNone = [];
    for (let n = 1; n <= 4; n++) {
      if (pieces[n]) {
        pieceHex[n] = blend(pieces[n].fill, ground);
        strokesNone.push(pieces[n].stroke === 'none' || parseFloat(pieces[n].strokeWidth) === 0);
      }
      if (dots[n]) {
        strokesNone.push(dots[n].stroke === 'none' || parseFloat(dots[n].strokeWidth) === 0);
        dotsOk.push(blend(dots[n].fill, ground) === pieceHex[n]);
      }
    }
    ok(Object.keys(pieceHex).length === 4, `${id}: the share bar has four pieces`, Object.keys(pieceHex).join(','));
    ok(strokesNone.length > 0 && strokesNone.every(Boolean), `${id}: share pieces and key dots have no outline in a learned look`, `strokes ${strokesNone.join(',')}`);
    // Key dots are drawn when a piece cannot carry its words; when the piece carries them there is no key to measure.
    ok(dotsOk.every(Boolean), `${id}: each key dot has exactly the colour of its piece`, Object.keys(dots).length ? `${Object.entries(dots).map(([n, d]) => `${n}:${blend(d.fill, ground)}/${pieceHex[n]}`).join(' ')}` : '');

    // 4. Share pieces on a dark ground, and Wrenholt where a piece is a colour of ours.
    const needsSteps = facts.groundDark || facts.partOurs || !facts.theirFour;
    if (needsSteps) {
      const arr = [1, 2, 3, 4].map((n) => pieceHex[n]);
      const main = markCss;
      const fits = arr.map((h) => mixFit(main, ground, h));
      ok(arr.every(Boolean) && fits.every((f) => f && f.t > 0 && f.t <= 1.001 && f.residual <= 3),
        `${id}: share pieces are steps of their main figure colour mixed with the ground`, `${arr.join(',')} via ${main} on ${ground}: ${fits.map((f) => f ? `${f.t.toFixed(2)}/${f.residual.toFixed(0)}` : 'none').join(' ')}`);
      ok(new Set(arr).size === 4, `${id}: the four share pieces are distinct colours`, arr.join(','));
      ok(fits[0] && fits[0].t >= 0.999 && fits[1] && fits[1].t < fits[0].t && fits[2] && fits[2].t < fits[1].t && fits[3] && fits[3].t < fits[2].t,
        `${id}: the first share piece is the strongest step and each next piece a weaker one`,
        `${arr.join(',')} shares ${fits.map((f) => f ? f.t.toFixed(3) : 'none').join(' ')}`);
      const neighbours = [contrast(arr[0], arr[1]), contrast(arr[1], arr[2]), contrast(arr[2], arr[3])];
      ok(neighbours.every((r) => r + 1e-9 >= 1.3), `${id}: neighbouring share pieces stand at least 1.3:1 apart`, neighbours.map((r) => r.toFixed(2)).join(' '));
      ok(arr.every((h) => contrast(h, ground) + 1e-9 >= 1.2), `${id}: every share piece can be seen on the ground`, arr.map((h) => contrast(h, ground).toFixed(2)).join(' '));
      const badText = [];
      for (let n = 1; n <= 4; n++) {
        const texts = (stacked.texts || []).filter((t) => t.n === n);
        if (!texts.length) { badText.push(`${n}: no words on the piece`); continue; }
        for (const t of texts) {
          const fg = blend(t.fill, pieceHex[n]);
          const r = contrast(fg, pieceHex[n]);
          if (r + 1e-9 < 4.5) badText.push(`${n} "${t.text}" ${fg} on ${pieceHex[n]} ${r.toFixed(2)}:1`);
        }
      }
      ok(badText.length === 0, `${id}: every share piece carries its words at 4.5:1`, badText.slice(0, 3).join(' | '));
    } else {
      ok(Object.values(pieces).every((p) => p.fill && p.fill !== 'none'), `${id}: the share bar keeps their four chart colours`, Object.values(pieceHex).join(','));
    }
  }

  // 5. Heat grid: every step measured, evenly spread, strongest on the chosen mark.
  const heat = m.figs.find((f) => f.type === 'heat');
  ok(Boolean(heat), `${id}: the sample has a heat grid`);
  if (heat) {
    const rows = heat.json?.rows || [];
    const values = rows.flatMap((r) => r[1]);
    const max = values.length ? Math.max(...values.filter((v) => typeof v === 'number')) : 0;
    const cells = heat.cells || [];
    const byLevel = new Map();
    let idx = 0;
    for (const row of rows) {
      for (const v of row[1]) {
        const cell = cells[idx++];
        if (!cell) continue;
        const level = typeof v === 'number' ? Math.max(0, Math.min(5, Math.round(5 * v / (max || 1)))) : -1;
        if (!byLevel.has(level)) byLevel.set(level, []);
        byLevel.get(level).push({ ...cell, v, fill: blend(cell.fill, ground), opacity: parseFloat(cell.fillOpacity) });
      }
    }
    const levels = [...byLevel.keys()].filter((k) => k >= 0).sort((a, b) => a - b);
    ok([0, 1, 2, 3, 4, 5].every((k) => byLevel.has(k)), `${id}: the heat grid shows all six steps`, `levels ${levels.join(',')}`);
    const stepHex = [];
    for (let k = 0; k <= 5; k++) {
      const list = byLevel.get(k) || [];
      const cols = [...new Set(list.map((c) => c.fill))];
      ok(cols.length === 1, `${id}: heat step ${k} is one colour`, cols.join(',') || 'missing');
      stepHex.push(cols[0]);
    }
    if (stepHex.every(Boolean)) {
      ok(contrast(stepHex[0], ground) + 1e-9 >= 1.25, `${id}: the lightest heat step can be seen on the ground`, `${contrast(stepHex[0], ground).toFixed(2)}:1`);
      ok(stepHex[5] === markCss, `${id}: the strongest heat cell is the chosen mark colour`, `${stepHex[5]} vs ${markCss}`);
      ok(contrast(stepHex[0], stepHex[5]) + 1e-9 >= 2, `${id}: the lightest and strongest heat steps stand at least 2:1 apart`, `${contrast(stepHex[0], stepHex[5]).toFixed(2)}:1`);
      const ratios = [];
      for (let k = 1; k <= 5; k++) ratios.push(contrast(stepHex[k], stepHex[k - 1]));
      ok(ratios.every((r) => r + 1e-9 >= 1.15), `${id}: each heat step is told from the next without its number`, ratios.map((r) => r.toFixed(2)).join(' ') + ` (want >=1.15)`);
      const spread = Math.max(...ratios) / Math.min(...ratios);
      ok(spread <= 1.2, `${id}: the heat steps are spread evenly`, `spread ${spread.toFixed(3)} (${ratios.map((r) => r.toFixed(3)).join(' ')})`);
      // No white plate stands in any heat cell: each number holds 4.5:1 on its own cell's fill.
      ok((heat.plates || []).length === 0, `${id}: no white plate stands in any heat cell`, `${(heat.plates || []).length} plates`);
      const badWords = [];
      for (const [level, list] of byLevel) {
        if (level < 0) continue;
        for (const cell of list) {
          const txt = (heat.texts || []).find((t) => t.x >= cell.x - 1 && t.x <= cell.x + cell.w + 1 && t.y >= cell.y - 1 && t.y <= cell.y + cell.h + 12);
          if (!txt) continue;
          const fg = blend(txt.fill, cell.fill);
          if (contrast(fg, cell.fill) + 1e-9 < 4.5) badWords.push(`L${level} "${txt.text}" ${fg} on ${cell.fill} ${contrast(fg, cell.fill).toFixed(2)}:1`);
        }
      }
      ok(badWords.length === 0, `${id}: every number on the heat grid holds 4.5:1 on its cell`, badWords.slice(0, 3).join(' | '));
      // The chosen mark must be present at the peak cell even if the grid's numbers are hidden.
      const peak = (byLevel.get(5) || [])[0];
      ok(Boolean(peak && peak.fill === markCss), `${id}: the peak cell is drawn in the chosen mark colour`, peak ? `${peak.fill} vs ${markCss}` : 'no peak cell');
    }
  }

  // 6. A tag on a marked column stands at least 1.5:1 from its ground or has a line that does.
  const markedTag = m.tags.find((t) => t.slide === 'coverage' && t.inMarked && /tag--on/.test(t.cls));
  ok(Boolean(markedTag), `${id}: the marked column draws its tag`, m.tags.filter((t) => t.slide === 'coverage').map((t) => `${t.text}:${t.cls}:${t.inMarked}`).join(', '));
  const tagFail = [], tagChecked = [];
  for (const t of m.tags) {
    const groundT = hexOf(t.ground);
    const fill = blend(t.fill, t.ground);
    const lineColors = [];
    const sm = /rgba?\([^)]*\)/g;
    for (const mm of String(t.line || '').matchAll(sm)) { const c = blend(mm[0], t.ground); if (c) lineColors.push(c); }
    const fillR = fill && groundT ? contrast(fill, groundT) : 0;
    const bestLine = lineColors.reduce((best, c) => groundT ? Math.max(best, contrast(c, groundT)) : best, 0);
    const textFg = blend(t.color, fill);
    const textR = textFg && fill ? contrast(textFg, fill) : 0;
    tagChecked.push(`${t.slide}:${t.text} fill ${fillR.toFixed(2)} line ${bestLine.toFixed(2)}`);
    if (!(fillR + 1e-9 >= 1.5 || bestLine + 1e-9 >= 1.5)) tagFail.push(`${t.slide} "${t.text}" ${fill} on ${groundT} ${fillR.toFixed(2)}:1, line ${bestLine.toFixed(2)}:1`);
    if (textR + 1e-9 < 4.5) tagFail.push(`${t.slide} "${t.text}" words ${textFg} on ${fill} ${textR.toFixed(2)}:1`);
  }
  ok(tagFail.length === 0, `${id}: every marked tag stands 1.5:1 from the ground or has a line that does`, tagFail.slice(0, 3).join(' | '));
  if (markedTag) {
    const groundT = hexOf(markedTag.ground);
    const fill = blend(markedTag.fill, markedTag.ground);
    const r = fill && groundT ? contrast(fill, groundT) : 0;
    const lines = [...String(markedTag.line || '').matchAll(/rgba?\([^)]*\)/g)].map((mm) => blend(mm[0], markedTag.ground)).filter(Boolean);
    const lr = lines.reduce((best, c) => Math.max(best, contrast(c, groundT)), 0);
    ok(r + 1e-9 >= 1.5 || lr + 1e-9 >= 1.5, `${id}: the marked column's tag stands out (fill or line)`, `fill ${fill} on ${groundT} ${r.toFixed(2)}:1, line ${lr.toFixed(2)}:1`);
  }

  // The marked layer takes the chosen mark's colour, stands 1.6:1 from the other layers and its words hold 4.5:1.
  const layers = m.layers;
  ok(Boolean(layers && layers.hasOn), `${id}: the layers slide has a marked layer`);
  if (layers && layers.hasOn) {
    const onBg = hexOf(layers.onBg);
    const others = [...new Set(layers.otherBgs.map((s) => blend(s, layers.ground)).filter(Boolean))];
    ok(onBg === facts.figureMark, `${id}: the marked layer takes the chosen mark's colour`, `${onBg} vs ${facts.figureMark}`);
    ok(others.length > 0 && others.every((h) => contrast(onBg, h) + 1e-9 >= 1.6),
      `${id}: the marked layer stands at least 1.6:1 from the other layers`,
      `${others.map((h) => `${h} ${onBg && h ? contrast(onBg, h).toFixed(2) : '?'}:1`).join(', ')}`);
    const texts = layers.onTexts.map((s) => blend(s, layers.onBg)).filter(Boolean);
    ok(texts.length > 0 && texts.every((h) => contrast(h, onBg) + 1e-9 >= 4.5),
      `${id}: the marked layer's words hold 4.5:1 on it`, texts.map((h) => `${h} ${onBg ? contrast(h, onBg).toFixed(2) : '?'}:1`).join(', '));
  }

  // The marked quadrant and the marked ring take the chosen mark's colour, stand 1.6:1 from what lies beside them
  // and their words hold 4.5:1; the small tags inside the marked quadrant stand 1.5:1 from it and are readable.
  const quad = m.quad;
  ok(Boolean(quad && quad.hasOn), `${id}: the quadrant slide has a marked cell`);
  if (quad && quad.hasOn) {
    const onBg = hexOf(quad.onBg);
    const others = [...new Set(quad.otherBgs.map((b) => hexOf(b)).filter(Boolean))];
    ok(onBg === facts.figureMark, `${id}: the marked quadrant takes the chosen mark's colour`, `${onBg} vs ${facts.figureMark}`);
    ok(others.length > 0 && others.every((h) => contrast(onBg, h) + 1e-9 >= 1.6),
      `${id}: the marked quadrant stands at least 1.6:1 from the cells beside it`,
      others.map((h) => `${h} ${onBg && h ? contrast(onBg, h).toFixed(2) : '?'}:1`).join(', '));
    const texts = quad.onTexts.map((s) => blend(s, quad.onBg)).filter(Boolean);
    ok(texts.length > 0 && texts.every((h) => contrast(h, onBg) + 1e-9 >= 4.5),
      `${id}: the marked quadrant's words hold 4.5:1 on it`, texts.map((h) => `${h} ${onBg ? contrast(h, onBg).toFixed(2) : '?'}:1`).join(', '));
    const paperHex = cssHex(info.look, 'paper') ?? '#FFFFFF';
    const wantQuadWord = [facts.ink, paperHex, '#000000', '#FFFFFF'].map((h) => h && h.toLowerCase()).find((h) => h && contrast(h, onBg) + 1e-9 >= 4.5);
    ok(wantQuadWord && texts.length > 0 && texts.every((h) => h === wantQuadWord),
      `${id}: the marked quadrant's words take their ink when it holds 4.5:1, otherwise the first neutral that does`,
      `${texts.join(',')} vs ${wantQuadWord}`);
    const chipBad = [];
    for (const c of quad.chips) {
      const bg = blend(c.bg, quad.onBg), fg = blend(c.color, bg);
      if (onBg && bg && contrast(bg, onBg) + 1e-9 < 1.5) chipBad.push(`tag fill ${bg} on ${onBg} ${contrast(bg, onBg).toFixed(2)}:1`);
      if (bg && fg && contrast(fg, bg) + 1e-9 < 4.5) chipBad.push(`tag words ${fg} on ${bg} ${contrast(fg, bg).toFixed(2)}:1`);
    }
    ok(chipBad.length === 0, `${id}: the small tags inside the marked quadrant stand 1.5:1 from it and their words hold 4.5:1`, chipBad.slice(0, 3).join(' | '));
  }
  if (quad) {
    const ink = hexOf(quad.ink);
    const crossCols = [...String(quad.cross || '').matchAll(/rgba?\([^)]*\)/g)].map((m) => hexOf(m[0])).filter(Boolean);
    const uniq = [...new Set(crossCols)];
    ok(uniq.length > 0 && uniq.length === 1 && uniq[0] === ink, `${id}: the quadrant's cross takes the ink of the ground it stands on`, `${uniq.join(',') || 'none'} want ${ink}`);
    const cg = hexOf(quad.crossGround) ?? ground;
    ok(uniq.length > 0 && contrast(uniq[0], cg) + 1e-9 >= 3, `${id}: the quadrant's cross stands out from its ground`, uniq[0] ? `${uniq[0]} on ${cg} ${contrast(uniq[0], cg).toFixed(2)}:1` : 'none');
  }
  if (m.tableHead) {
    const th = m.tableHead, ink = hexOf(th.ink), bc = hexOf(th.borderColor);
    if (th.borderWidth >= 2) ok(bc === ink, `${id}: the rule under a table-like head takes the body ink of its ground`, `${th.slide}: ${th.borderColor} ${th.borderWidth}px want ${ink}`);
  }
  const rings = m.rings;
  ok(Boolean(rings && rings.hasOn), `${id}: the rings slide has a marked ring`);
  if (rings && rings.hasOn) {
    const onBg = hexOf(rings.onBg);
    const outside = [rings.outerBg, rings.coreBg].map((b) => hexOf(b)).filter(Boolean);
    ok(onBg === facts.figureMark, `${id}: the marked ring takes the chosen mark's colour`, `${onBg} vs ${facts.figureMark}`);
    ok(outside.length > 0 && outside.every((h) => contrast(onBg, h) + 1e-9 >= 1.6),
      `${id}: the marked ring stands at least 1.6:1 from what lies beside it`,
      outside.map((h) => `${h} ${onBg && h ? contrast(onBg, h).toFixed(2) : '?'}:1`).join(', '));
    const texts = rings.onTexts.map((s) => blend(s, rings.onBg)).filter(Boolean);
    ok(texts.length > 0 && texts.every((h) => contrast(h, onBg) + 1e-9 >= 4.5),
      `${id}: the marked ring's words hold 4.5:1 on it`, texts.map((h) => `${h} ${onBg ? contrast(h, onBg).toFixed(2) : '?'}:1`).join(', '));
    const coreBg = hexOf(rings.coreBg), coreColor = hexOf(rings.coreColor);
    if (coreBg && coreColor) ok(contrast(coreColor, coreBg) + 1e-9 >= 4.5, `${id}: the marked ring's core words hold 4.5:1`, `${coreColor} on ${coreBg} ${contrast(coreColor, coreBg).toFixed(2)}:1`);
  }

  // One colour for the chosen mark inside a look: the bridge focus, scatter point, filled dots, gantt bar, funnel bar
  // and the marked step's line take the figure mark, not the colour of words.
  const markSlides = [
    ['bridge', 'waterfall', (f) => f.deep],
    ['scatter', 'scatter', (f) => f.deepCircles],
    ['dots', 'dots', (f) => f.deepCircles],
    ['gantt', 'gantt', (f) => f.deepRects],
    ['funnel', 'funnel', (f) => f.deepPaths],
  ];
  const markBad = [];
  for (const [sid, type, get] of markSlides) {
    const f = m.figs.find((x) => x.slide === sid && x.type === type);
    if (!f) { markBad.push(`${sid}: no ${type} figure`); continue; }
    const cols = [...new Set((get(f) || []).map((s) => blend(s, ground)).filter(Boolean))];
    if (cols.length !== 1 || cols[0] !== facts.figureMark) markBad.push(`${sid}: ${cols.join(',') || 'missing'} want ${facts.figureMark}`);
  }
  // The chosen column or bar, and the chosen timeline point, take that same figure mark too.
  const barCols = new Set();
  for (const f of cb) for (const s of (f.chosen || [])) { const h = blend(s, ground); if (h) barCols.add(h); }
  if (barCols.size !== 1 || !barCols.has(facts.figureMark)) markBad.push(`columns and bars: ${[...barCols].join(',') || 'missing'} want ${facts.figureMark}`);
  ok(markBad.length === 0, `${id}: the chosen mark of every figure is one colour`, markBad.join(' | '));
  const stepBad = [];
  for (const key of ['process', 'roadmap']) {
    const st = m.stepLine?.[key];
    if (!st) { stepBad.push(`${key}: no marked step`); continue; }
    const col = hexOf(st.border);
    if (col !== facts.figureMark) stepBad.push(`${key} line ${col} want ${facts.figureMark}`);
    else if (contrast(col, hexOf(st.ground)) + 1e-9 < 3) stepBad.push(`${key} line ${col} on ${hexOf(st.ground)} under 3:1`);
  }
  ok(stepBad.length === 0, `${id}: the marked step's line takes the chosen mark and stands 3:1 from the ground`, stepBad.join(' | '));
  const dotsNo = m.dotsNo;
  if (dotsNo) {
    const fg = blend(dotsNo.color, dotsNo.ground);
    const gr = hexOf(dotsNo.ground);
    ok(fg && gr && contrast(fg, gr) + 1e-9 >= 4.5, `${id}: the big number beside the filled dots stays a word at 4.5:1`, `${fg} on ${gr} ${fg && gr ? contrast(fg, gr).toFixed(2) : '?'}:1`);
  }

  // 7. A picture that fills the page: the picture is the slide, no frame is drawn, and their footer words stand in the note's panel.
  const pf = m.picFull;
  ok(Boolean(pf), `${id}: the sample has a picture-full slide`);
  if (pf) {
    const same = (a, b) => a && b && Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1 && Math.abs(a.w - b.w) <= 1 && Math.abs(a.h - b.h) <= 1;
    const inside = (a, b) => a && b && a.x >= b.x - 1 && a.y >= b.y - 1 && a.r <= b.r + 1 && a.b <= b.b + 1;
    ok(same(pf.visual, pf.slide), `${id}: on picture-full the picture takes the slide's own box`, JSON.stringify({ visual: pf.visual, slide: pf.slide }));
    const shown = pf.frame.filter((x) => x.shown).map((x) => x.cls);
    ok(shown.length === 0, `${id}: on picture-full nothing of the frame is drawn`, shown.join(', '));
    const wantWords = String(info.look.frame.kinds.content.label.text.value ?? '').trim();
    ok(pf.word && pf.word.visible && pf.wordText.trim() === wantWords, `${id}: their footer words stand in the note's panel on picture-full`, JSON.stringify({ word: pf.wordText, wantWords }));
    ok(pf.word && pf.panel && inside(pf.word, pf.panel), `${id}: the footer words stand inside the note's panel`, JSON.stringify({ word: pf.word, panel: pf.panel }));
    if (pf.source) ok(pf.word && pf.word.y >= pf.source.b - 1, `${id}: the footer words stand under the source line`, JSON.stringify({ wordTop: pf.word?.y, sourceBottom: pf.source.b }));
    ok(pf.word && hexOf(pf.word.color) === hexOf(pf.panelColor), `${id}: the footer words wear the panel's ink`, `${hexOf(pf.word?.color)} vs ${hexOf(pf.panelColor)}`);
    ok(!pf.footShown, `${id}: picture-full hides the foot and page number`);
  }

  // 8. The radar's lines and key: each key line takes the colour and stroke of the line it names, and the lines stand out.
  const radarCheck = (pr, order, label, isAlt = false) => {
    ok(Boolean(pr && pr.hasSvg), `${id}: ${label} draws its radar`);
    if (!pr || !pr.hasSvg) return;
    const g = hexOf(pr.ground) ?? ground;
    const series = facts.palette;
    const wantFor = (idx, marked) => info.look.material.theme ? series[idx - 1] : (marked ? facts.figureMark : (cssHex(info.look, 'mid') ?? facts.figureMark));
    // order: [key position, series number (1-based), marked?]
    const badKey = [];
    for (const [pos, idx, marked] of order) {
      const line = pr.lines.find((l) => l.cls.split(/\s+/).includes('s' + idx) && (marked ? /\barea\b/.test(l.cls) : /\bln\b/.test(l.cls)));
      const key = pr.keys[pos];
      const want = wantFor(idx, marked);
      if (!line || !key) { badKey.push(`key ${pos + 1}: line ${idx} ${marked ? 'marked' : 'other'} missing`); continue; }
      const lc = hexOf(marked ? line.stroke : line.stroke), kc = hexOf(key.color);
      if (!want || lc !== want || kc !== want) badKey.push(`key ${pos + 1} (${key.text}): ${kc} line ${lc} want ${want}`);
      if (marked ? key.style !== 'solid' : !/dot/.test(key.style)) badKey.push(`key ${pos + 1} (${key.text}): stroke ${key.style} for ${marked ? 'marked' : 'other'} line`);
      if (marked) {
        if (hexOf(line.fill) !== lc) badKey.push(`marked line fill ${hexOf(line.fill)} vs ${lc}`);
        const dot = (pr.dots || []).find((d) => d.cls.split(/\s+/).includes('s' + idx));
        if (dot && hexOf(dot.fill) !== lc) badKey.push(`marked point ${hexOf(dot.fill)} vs ${lc}`);
      }
    }
    ok(badKey.length === 0, `${id}: ${label} key lines keep the colour and stroke of the lines they name`, badKey.slice(0, 4).join(' | '));
    for (const [pos, idx, marked] of order) {
      const want = wantFor(idx, marked);
      if (!want) continue;
      const line = pr.lines.find((l) => l.cls.split(/\s+/).includes('s' + idx) && (marked ? /\barea\b/.test(l.cls) : /\bln\b/.test(l.cls)));
      if (!line) continue;
      const lc = hexOf(line.stroke);
      const raw = contrast(want, g);
      const need = marked ? (!isAlt || raw + 1e-9 >= 3) : raw + 1e-9 >= 3;
      if (need) {
        ok(lc && contrast(lc, g) + 1e-9 >= 3, `${id}: ${label} ${marked ? 'marked' : 'other'} radar line stands at least 3:1 from the ground`, `${lc} on ${g} ${lc ? contrast(lc, g).toFixed(2) : '?'}:1`);
      }
      if (marked && hexOf(line.fill) && need) {
        ok(contrast(hexOf(line.fill), g) + 1e-9 >= 3, `${id}: ${label} marked radar line's colour stands at least 3:1 from the ground`, `${hexOf(line.fill)} on ${g} ${contrast(hexOf(line.fill), g).toFixed(2)}:1`);
      }
    }
    void isAlt;
  };
  radarCheck(m.profiles, [[0, 1, true], [1, 2, false]], 'the radar');
  radarCheck(m.alt, [[0, 1, false], [1, 2, true]], 'the radar with the other series marked', true);
  radarCheck(m.alt?.keyfirst, [[0, 2, true], [1, 1, false]], 'the radar with its marked key written first', true);

  // 9. A number beside a mark takes that mark's colour when it holds 4.5:1 on its ground, otherwise the ink.
  {
    const midCss = cssHex(info.look, 'mid'), paleCss = cssHex(info.look, 'pale');
    const otherMarkCss = !facts.keepFromFile && facts.firstSeries && contrast(facts.firstSeries, facts.figureMark) + 1e-9 >= 1.6 && contrast(facts.firstSeries, ground) + 1e-9 >= 1.5 ? facts.firstSeries : otherCss;
    const themed = Boolean(info.look.material.theme);
    const figureGround = hexOf(m.css.ground) ?? facts.stageGround ?? ground;
    const inkText = facts.body;
    const fmtVal = (v, u = '') => v == null ? '—' : (u === '%' ? `${v}%` : String(v));
    const fillExpected = (mark) => mark && contrast(mark, figureGround) + 1e-9 >= 4.5 ? mark : inkText;
    const textFill = (f, str) => {
      const hits = (f.svgTexts || []).filter((t) => t.text === str);
      if (!hits.length) return null;
      return hits.find((t) => /\b(v|vv|e)\b/.test(t.cls)) ?? hits[hits.length - 1];
    };
    const valueBad = [];
    const addVal = (f, str, mark, label) => {
      const t = textFill(f, str), got = hexOf(t?.fill), want = fillExpected(mark);
      if (!t || got !== want) valueBad.push(`${f.slide} ${str}${label ? ` (${label})` : ''}: ${got ?? 'missing'} want ${want} (mark ${mark ?? '?'})`);
    };
    for (const f of m.figs) {
      const type = f.type, d = f.json;
      if (type === 'columns' || type === 'bars') {
        const items = d?.items || []; if (!items.length) continue;
        const anyOn = items.some((it) => it[2]);
        items.forEach(([name, v, on]) => {
          if (v == null) return;
          const mark = on ? facts.figureMark : anyOn ? otherMarkCss : themed ? facts.palette[0] : midCss;
          addVal(f, fmtVal(v, d.unit), mark, name);
        });
      } else if (type === 'grouped') {
        const items = d?.items || [], foc = d?.focus;
        const fillName = (j) => j === foc ? 'deep' : ['mid', 'pale'][(j - (j > foc ? 1 : 0)) % 2];
        const mvar = (j) => themed ? facts.palette[j] : fillName(j) === 'deep' ? facts.figureMark : fillName(j) === 'mid' ? midCss : paleCss;
        items.forEach((it) => it[1].forEach((v, j) => { if (v == null) return; addVal(f, fmtVal(v, d.unit), mvar(j), `${it[0]} series ${j + 1}`); }));
      } else if (type === 'waterfall') {
        const items = d?.items || [], foc = d?.focus;
        items.forEach((it, k) => {
          const total = it[2] === 'total', v = it[1];
          const mark = k === foc ? facts.figureMark : total ? midCss : paleCss;
          const str = total ? fmtVal(Math.abs(v), d.unit) : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}`;
          addVal(f, str, mark, it[0]);
        });
      } else if (type === 'line') {
        (d?.series || []).forEach((q, k) => {
          const end = q.values.at(-1); if (end == null) return;
          const mark = themed ? facts.palette[k] : (q.focus ? facts.figureMark : midCss);
          addVal(f, fmtVal(end, d.unit), mark, q.name || `series ${k + 1}`);
        });
      } else if (type === 'scatter') {
        for (const p of d?.points || []) if (p[3]) addVal(f, String(p[2]), facts.figureMark, 'marked point');
      } else if (type === 'funnel') {
        const items = d?.items || [], foc = d?.focus;
        items.forEach((it, k) => addVal(f, fmtVal(it[1], d.unit), k === foc ? facts.figureMark : midCss, it[0]));
      }
    }
    ok(valueBad.length === 0, `${id}: every number beside a mark takes its mark's colour when it holds 4.5:1 on its ground, otherwise the ink`, valueBad.slice(0, 4).join(' | '));
  }

  // 10. Rings: the inner box takes the ground the figure stands on, its words the mark or the ink, with no line round the marked ring.
  if (rings && rings.hasOn) {
    const coreBg = hexOf(rings.coreBg), coreColor = hexOf(rings.coreColor);
    const groundHex = facts.stageGround;
    const wantCore = contrast(facts.figureMark, groundHex) + 1e-9 >= 4.5 ? facts.figureMark : facts.ink;
    ok(coreBg === groundHex, `${id}: the marked ring's inner box takes the ground the figure stands on`, `${coreBg} vs ${groundHex}`);
    ok(coreColor === wantCore, `${id}: the marked ring's inner box words take the mark when it holds 4.5:1, otherwise the ink`, `${coreColor} vs ${wantCore}`);
    const shadow = String(rings.ringShadow || '').trim();
    ok(!shadow || shadow === 'none', `${id}: no line stands round the marked ring`, shadow);
  }
  // 11. The marked quadrant: its tags stay 12 px inside every edge and the quadrant uses the height its box still has.
  if (quad && quad.hasOn) {
    const inBad = [];
    for (const c of quad.chips || []) {
      const b = c.box, cell = quad.cellBox;
      if (!b || !cell) continue;
      if (b.x < cell.x + 12 - 1 || b.y < cell.y + 12 - 1 || b.r > cell.r - 12 + 1 || b.b > cell.b - 12 + 1) inBad.push(`${c.text || 'tag'} at ${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.r)},${Math.round(b.b)} in ${Math.round(cell.x)},${Math.round(cell.y)},${Math.round(cell.r)},${Math.round(cell.b)}`);
    }
    ok(quad.chips.length > 0 && inBad.length === 0, `${id}: the small tags stay at least 12 px inside every edge of their panel`, inBad.slice(0, 3).join(' | '));
    const wantBottom = facts.stageAvailableBottom;
    ok(quad.quadBox && quad.stageBox && Math.abs(quad.quadBox.h - quad.stageBox.h) <= 1.5 && (!wantBottom || Math.abs(quad.quadBox.b - wantBottom) <= 1.5),
      `${id}: the quadrant uses the height its body box still has`, JSON.stringify({ quad: quad.quadBox, stage: quad.stageBox, wantBottom }));
  }

  // 11b. The white card inside before-after keeps 12 px or more from its frame.
  if (m.beforeAfter) {
    const bad = [];
    for (const p of m.beforeAfter.panels) {
      const c = p.panel, a = p.app;
      if (!c || !a) continue;
      if (a.x < c.x + 12 - 1 || a.y < c.y + 12 - 1 || a.r > c.r - 12 + 1 || a.b > c.b - 12 + 1) bad.push(`app ${Math.round(a.x)},${Math.round(a.y)},${Math.round(a.r)},${Math.round(a.b)} in frame ${JSON.stringify([Math.round(c.x), Math.round(c.y), Math.round(c.r), Math.round(c.b)])}`);
    }
    ok(m.beforeAfter.panels.length > 0 && bad.length === 0, `${id}: the white card inside before-after keeps 12 px from its frame`, bad.slice(0, 3).join(' | '));
  }

  // 12. The two colour pages of the kit draw the look's own grounds, in their own ink, with words under when no ink holds.
  const look = info.look;
  const roleHex = (name) => name ? cssHex(look, name) : null;
  const firstInk = (bg, pref = []) => {
    const seen = new Set();
    for (const name of [...pref, 'ink', 'paper', 'white', 'on-deep']) {
      const h = roleHex(name);
      if (!h || seen.has(h)) continue;
      seen.add(h);
      if (contrast(h, bg) + 1e-9 >= 4.5) return h;
    }
    return null;
  };
  const contentPair = look.material.textPairs?.content ?? look.material.textPairs?.cover;
  const darkPair = look.material.textPairs?.dark ?? contentPair;
  const colourDefs = { ink: facts.ink, deep: facts.figureMark, mid: roleHex('mid'), pale: roleHex('pale'), mist: roleHex('mist') };
  const groundDefs = { white: roleHex('white') ?? '#ffffff', paper: roleHex('paper'), mist: roleHex('mist'), night: facts.darkGround };
  const kitBad = [], kitWordsBad = [], kitLineBad = [];
  const checkKitPage = (page, defs, kind) => {
    if (!page) return;
    const slideGround = facts.ground;
    const list = kind === 'colour' ? page.swatches : page.grounds;
    for (const sw of list) {
      const wantBg = defs[sw.role];
      const gotBg = hexOf(sw.bg);
      if (!wantBg || gotBg !== wantBg) kitBad.push(`${sw.role}: ${gotBg} vs ${wantBg}`);
      const pref = kind === 'colour' ? [] : sw.role === 'night'
        ? [darkPair?.title?.color?.value, darkPair?.body?.color?.value]
        : [contentPair?.body?.color?.value, contentPair?.title?.color?.value];
      const wantInk = firstInk(wantBg, pref);
      if (Boolean(wantInk) === sw.under) kitWordsBad.push(`${sw.role}: under=${sw.under} but ink=${wantInk ?? 'none'}`);
      if (sw.under) {
        for (const w of sw.words) {
          if (w.box.y < sw.box.b - 1) kitWordsBad.push(`${sw.role} word "${w.text}" not under its swatch`);
          if (contrast(hexOf(w.color), slideGround) + 1e-9 < 4.5) kitWordsBad.push(`${sw.role} under word contrast ${contrast(hexOf(w.color), slideGround).toFixed(2)}`);
        }
      } else {
        for (const w of sw.words) {
          const inside = w.box.x >= sw.box.x - 1 && w.box.y >= sw.box.y - 1 && w.box.r <= sw.box.r + 1 && w.box.b <= sw.box.b + 1;
          if (!inside) kitWordsBad.push(`${sw.role} word "${w.text}" leaves its swatch`);
          const wc = hexOf(w.color);
          if (wantInk && wc !== wantInk) kitWordsBad.push(`${sw.role} word colour ${wc} vs ${wantInk}`);
          if (wc && contrast(wc, gotBg) + 1e-9 < 4.5) kitWordsBad.push(`${sw.role} word contrast ${contrast(wc, gotBg).toFixed(2)}`);
        }
      }
      if (!sw.box || sw.box.w <= 0 || sw.box.h <= 0) kitBad.push(`${sw.role}: empty swatch`);
      const stage = page.stage;
      for (const w of sw.words) {
        if (stage && (w.box.x < stage.x - 1 || w.box.y < stage.y - 1 || w.box.r > stage.r + 1 || w.box.b > stage.b + 1)) kitBad.push(`${sw.role}: word "${w.text}" leaves the page`);
      }
      if (wantBg && contrast(wantBg, slideGround) < 1.2 && !/inset/.test(String(sw.shadow || ''))) kitLineBad.push(`${sw.role}: no thin line`);
    }
  };
  checkKitPage(m.kit?.colour, colourDefs, 'colour');
  checkKitPage(m.kit?.grounds, groundDefs, 'grounds');
  ok(kitBad.length === 0, `${id}: the colour pages draw the look's own grounds`, kitBad.slice(0, 4).join(' | '));
  ok(kitWordsBad.length === 0, `${id}: swatch words stand inside in the ground's own ink, or under when no ink holds`, kitWordsBad.slice(0, 4).join(' | '));
  ok(kitLineBad.length === 0, `${id}: a swatch that cannot be seen against the slide gets the look's thin line`, kitLineBad.slice(0, 4).join(' | '));
}

async function measurePhoneRadar(page, sid) {
  return page.evaluate((sid) => {
    const s = [...document.querySelectorAll('.slide')].find((x) => x.dataset.slideId === sid);
    if (!s) return null;
    const f = s.querySelector('.fig[data-fig="radar"]'), svg = f?.querySelector('svg');
    const bars = svg ? [...svg.querySelectorAll('path')].map((p) => ({ cls: p.getAttribute('class') || '', fill: getComputedStyle(p).fill })) : [];
    const keys = [...s.querySelectorAll('.key')].map((k) => { const i = k.querySelector('i'), cs = getComputedStyle(i); return { cls: k.getAttribute('class') || '', text: k.textContent.trim(), color: cs.borderTopColor, style: cs.borderTopStyle }; });
    return { hasSvg: Boolean(svg), bars, keys, ground: getComputedStyle(s).backgroundColor };
  }, sid);
}

function evaluatePhoneAlt(id, info, facts, pr) {
  ok(Boolean(pr && pr.hasSvg), `${id}: the phone column draws the radar with its marked key written first as grouped bars`);
  if (!pr || !pr.hasSvg) return;
  const series = facts.palette, bad = [];
  const wantFor = (idx, marked) => info.look.material.theme ? series[idx - 1] : (marked ? facts.figureMark : (cssHex(info.look, 'mid') ?? facts.figureMark));
  for (const [pos, idx, marked] of [[0, 2, true], [1, 1, false]]) {
    const bar = pr.bars.find((b) => b.cls.split(/\s+/).includes('s' + idx));
    const key = pr.keys[pos], want = wantFor(idx, marked);
    if (!bar || !key) { bad.push(`series ${idx}: bar or key missing`); continue; }
    if (hexOf(bar.fill) !== want || hexOf(key.color) !== want) bad.push(`series ${idx}: bar ${hexOf(bar.fill)} key ${hexOf(key.color)} want ${want}`);
    if (key.style !== 'solid') bad.push(`series ${idx}: key stroke ${key.style}`);
    if (marked) {
      const g = hexOf(pr.ground) ?? facts.ground, raw = want ? contrast(want, g) : 0;
      if (raw + 1e-9 >= 3 && contrast(hexOf(bar.fill), g) + 1e-9 < 3) bad.push(`marked bar contrast ${contrast(hexOf(bar.fill), g).toFixed(2)}`);
    }
  }
  ok(bad.length === 0, `${id}: in the phone column each radar key line with the marked key written first matches the grouped bar it names`, bad.slice(0, 4).join(' | '));
}

async function measurePhone(page) {
  return page.evaluate(() => {
    const slides = [...document.querySelectorAll('.slide')];
    const find = (sid) => slides.find((s) => s.dataset.slideId === sid);
    const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
    const fp = find('picture-full');
    let picFull = null;
    if (fp) {
      const panel = fp.querySelector('.panel'), word = panel?.querySelector('.tpl-full-foot'), source = panel?.querySelector('.source'), visual = fp.querySelector(':scope>.visual');
      const frame = [...fp.querySelectorAll(':scope>.tpl-label,:scope>.tpl-logo,:scope>.tpl-shape,:scope>.tpl-picture,:scope>.tpl-fixed,:scope>.tpl-title-mark,:scope>.tpl-label-above')].map((e) => ({ cls: e.className, shown: (() => { const cs = getComputedStyle(e), b = e.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 && b.height > 0; })() }));
      const info = (e) => { if (!e) return null; const cs = getComputedStyle(e), b = e.getBoundingClientRect(); return { ...box(e), color: cs.color, visible: cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 && b.height > 0 }; };
      const foot = fp.querySelector(':scope>.foot');
      picFull = { slide: box(fp), visual: box(visual), panel: box(panel), panelColor: panel ? getComputedStyle(panel).color : null, word: info(word), source: info(source), frame, footShown: foot ? getComputedStyle(foot).visibility !== 'hidden' && foot.getBoundingClientRect().width > 0 : false, reading: document.documentElement.classList.contains('reading'), wordText: word ? word.textContent : '', slideBox: box(fp) };
    }
    const pr = find('profiles');
    let profiles = null;
    if (pr) {
      const f = pr.querySelector('.fig[data-fig="radar"]'), svg = f?.querySelector('svg');
      const bars = svg ? [...svg.querySelectorAll('path')].map((p) => ({ cls: p.getAttribute('class') || '', fill: getComputedStyle(p).fill })) : [];
      const keys = [...pr.querySelectorAll('.key')].map((k) => { const i = k.querySelector('i'), cs = getComputedStyle(i); return { cls: k.getAttribute('class') || '', text: k.textContent.trim(), color: cs.borderTopColor, style: cs.borderTopStyle }; });
      profiles = { hasSvg: Boolean(svg), bars, keys, ground: getComputedStyle(pr).backgroundColor };
    }
    const secSlide = slides.find((s) => (s.getAttribute('data-zz-kind') || '') === 'section' && s.querySelector('.section .no'));
    let sectionNo = null;
    if (secSlide) {
      const no = secSlide.querySelector('.section .no'), cs = getComputedStyle(no), b = no.getBoundingClientRect();
      sectionNo = { sid: secSlide.dataset.slideId || '', text: no.textContent.trim(), shown: cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 && b.height > 0 };
    }
    const titlelessMarks = ['cover-picture', 'quote'].map((sid) => {
      const s = find(sid);
      if (!s) return null;
      const shown = [...s.querySelectorAll('.tpl-title-mark,.tpl-arc')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.className.trim());
      return { sid, shown };
    }).filter(Boolean);
    return { picFull, profiles, sectionNo, titlelessMarks };
  });
}

function evaluatePhone(id, info, facts, m) {
  // 11b. The phone section card follows the slide: no number where the slide draws none.
  if (m.sectionNo) {
    const f = info.look.frame;
    const sectionPageTheirs = f?.kinds?.section?.title?.from === 'read' || (f?.slides?.panels ?? []).some((p) => p.kind === 'section');
    const want = Boolean(f?.kinds?.section?.number) || !sectionPageTheirs;
    ok(m.sectionNo.shown === want, `${id}: the phone section card ${want ? 'draws' : 'does not draw'} the section number as the slide does`, `shown=${m.sectionNo.shown} want=${want}`);
  }
  // 11c on the phone: no title mark or smile arc stands on a phone card without a title.
  if (m.titlelessMarks?.length) {
    const shown = m.titlelessMarks.flatMap((x) => x.shown.map((c) => `${x.sid}:${c}`));
    ok(shown.length === 0, `${id}: pages without a title draw no title mark or smile arc in the phone column`, shown.join(' | '));
  }
  if (m.picFull) {
    const pf = m.picFull;
    ok(pf.reading, `${id}: the phone column is the view for picture-full`);
    ok(pf.visual && pf.visual.w > 100 && pf.visual.visible !== false, `${id}: picture-full's picture stands in the phone column`, JSON.stringify(pf.visual));
    const shown = pf.frame.filter((x) => x.shown).map((x) => x.cls);
    ok(shown.length === 0, `${id}: on picture-full in the phone column nothing of the frame is drawn`, shown.join(', '));
    const inside = (a, b) => a && b && a.x >= b.x - 1 && a.y >= b.y - 1 && a.r <= b.r + 1 && a.b <= b.b + 1;
    ok(pf.word && pf.word.visible && pf.panel && inside(pf.word, pf.panel), `${id}: the footer words stand inside the note's panel in the phone column`, JSON.stringify({ word: pf.word, panel: pf.panel }));
    ok(pf.word && hexOf(pf.word.color) === hexOf(pf.panelColor), `${id}: the footer words wear the panel's ink in the phone column`, `${hexOf(pf.word?.color)} vs ${hexOf(pf.panelColor)}`);
    ok(!pf.footShown, `${id}: picture-full hides the foot in the phone column`);
  }
  if (m.profiles) {
    const pr = m.profiles;
    ok(pr.hasSvg, `${id}: the phone column draws the radar as grouped bars`);
    if (pr.hasSvg) {
      const series = facts.palette;
      const bad = [];
      const wantFor = (idx, marked) => info.look.material.theme ? series[idx - 1] : (marked ? facts.figureMark : (cssHex(info.look, 'mid') ?? facts.figureMark));
      for (const [pos, idx, marked] of [[0, 1, true], [1, 2, false]]) {
        const bar = pr.bars.find((b) => b.cls.split(/\s+/).includes('s' + idx));
        const key = pr.keys[pos];
        const want = wantFor(idx, marked);
        if (!bar || !key) { bad.push(`series ${idx}: bar or key missing`); continue; }
        if (hexOf(bar.fill) !== want || hexOf(key.color) !== want) bad.push(`series ${idx}: bar ${hexOf(bar.fill)} key ${hexOf(key.color)} want ${want}`);
        if (key.style !== 'solid') bad.push(`series ${idx}: key stroke ${key.style}`);
        if (marked) {
          const g = hexOf(pr.ground) ?? facts.ground;
          if (contrast(hexOf(bar.fill), g) + 1e-9 < 3) bad.push(`marked bar contrast ${contrast(hexOf(bar.fill), g).toFixed(2)}`);
        }
      }
      ok(bad.length === 0, `${id}: in the phone column each radar key line matches the grouped bar it names`, bad.slice(0, 4).join(' | '));
    }
  }
}

async function measureUnmarked(page, file) {
  await page.goto('file://' + path.resolve(file) + '?shot=1');
  await page.evaluate(() => window.deck?.ready);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(100);
  return page.evaluate(() => {
    const ids = ['nomark-grouped-none', 'nomark-grouped-neg', 'nomark-radar-none', 'nomark-radar-neg'];
    const slides = [...document.querySelectorAll('.slide')];
    const out = {};
    for (const sid of ids) {
      const s = slides.find((x) => x.dataset.slideId === sid);
      if (!s) { out[sid] = null; continue; }
      const svg = s.querySelector('.fig svg');
      const badClass = [...s.querySelectorAll('.fig svg *')].filter((e) => /\bundefined\b/.test(e.getAttribute('class') || '')).map((e) => e.getAttribute('class'));
      if (!svg) { out[sid] = { missing: true, badClass }; continue; }
      if (sid.includes('grouped')) {
        const bars = [...svg.querySelectorAll('path')].filter((p) => /\bs[12]\b/.test(p.getAttribute('class') || '')).map((p) => ({ cls: p.getAttribute('class') || '', fill: getComputedStyle(p).fill }));
        out[sid] = { badClass, bars, ground: getComputedStyle(s).backgroundColor };
      } else {
        const lines = [...svg.querySelectorAll('polygon.ln')].map((p) => { const cs = getComputedStyle(p); return { cls: p.getAttribute('class') || '', stroke: cs.stroke, dash: cs.strokeDasharray }; });
        const keys = [...s.querySelectorAll('.key')].map((k) => { const i = k.querySelector('i'), cs = getComputedStyle(i); return { cls: k.getAttribute('class') || '', color: cs.borderTopColor, style: cs.borderTopStyle }; });
        out[sid] = { badClass, lines, keys, ground: getComputedStyle(s).backgroundColor };
      }
    }
    return out;
  });
}

async function measureUnmarkedPhone(page, file) {
  await page.goto('file://' + path.resolve(file) + '?shot=1');
  await page.evaluate(() => window.deck?.ready);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => window.deck?.setMode('reading'));
  await page.waitForFunction(() => document.documentElement.classList.contains('reading')).catch(() => {});
  await page.waitForTimeout(500);
  return page.evaluate(() => {
    const ids = ['nomark-grouped-none', 'nomark-grouped-neg', 'nomark-radar-none', 'nomark-radar-neg'];
    const slides = [...document.querySelectorAll('.slide')];
    const out = {};
    for (const sid of ids) {
      const s = slides.find((x) => x.dataset.slideId === sid);
      if (!s) { out[sid] = null; continue; }
      const svg = s.querySelector('.fig svg');
      const badClass = [...s.querySelectorAll('.fig svg *')].filter((e) => /\bundefined\b/.test(e.getAttribute('class') || '')).map((e) => e.getAttribute('class'));
      if (!svg) { out[sid] = { missing: true, badClass }; continue; }
      const bars = [...svg.querySelectorAll('path')].filter((p) => /\bs[12]\b/.test(p.getAttribute('class') || '')).map((p) => ({ cls: p.getAttribute('class') || '', fill: getComputedStyle(p).fill }));
      const keys = [...s.querySelectorAll('.key')].map((k) => { const i = k.querySelector('i'), cs = getComputedStyle(i); return { cls: k.getAttribute('class') || '', color: cs.borderTopColor, style: cs.borderTopStyle }; });
      out[sid] = { badClass, bars, keys, ground: getComputedStyle(s).backgroundColor };
    }
    return out;
  });
}

function evaluateUnmarked(id, info, facts, desktop, phone) {
  const learned = Boolean(info.look?.source?.learnedFrom), theme = Boolean(info.look?.material?.theme);
  const mid = cssHex(info.look, 'mid'), pale = cssHex(info.look, 'pale');
  const pal = facts?.palette || [];
  const seriesFor = (radar) => !learned ? [mid, pale] : (radar || theme ? [pal[0] ?? mid, pal[1] ?? pale] : [mid, pale]);
  const lineSeries = learned ? [pal[0] ?? mid, pal[1] ?? pale] : [mid, mid];
  const classBad = [], fillBad = [], solidBad = [], keyBad = [], phoneKeyBad = [];
  const ids = ['nomark-grouped-none', 'nomark-grouped-neg', 'nomark-radar-none', 'nomark-radar-neg'];
  for (const [where, data] of [['slide', desktop], ['phone', phone]]) {
    for (const sid of ids) {
      const d = data?.[sid];
      if (!d) { classBad.push(`${where} ${sid}: missing`); continue; }
      for (const c of d.badClass || []) classBad.push(`${where} ${sid}: ${c}`);
      if (d.missing) continue;
      if (sid.includes('grouped') || where === 'phone') {
        const exp = seriesFor(sid.includes('radar'));
        for (const n of [1, 2]) {
          const bars = (d.bars || []).filter((b) => new RegExp(`\\bs${n}\\b`).test(b.cls));
          const fills = [...new Set(bars.map((b) => hexOf(b.fill)).filter(Boolean))];
          if (!bars.length || fills.length !== 1 || fills[0] !== exp[n - 1]) {
            fillBad.push(`${where} ${sid} series ${n}: ${fills.join(',') || 'none'} vs ${exp[n - 1]}`);
          }
          if (where === 'phone' && fills[0] && exp[n - 1]) {
            const g = hexOf(d.ground);
            if (g) {
              const ca = contrast(fills[0], g), ce = contrast(exp[n - 1], g);
              if (Math.abs(ca - ce) > 1e-6) fillBad.push(`${where} ${sid} series ${n} contrast ${ca.toFixed(2)} vs ${ce.toFixed(2)}`);
            }
          }
          // In the phone's column a radar's key line takes the colour and solid stroke of the bar it names.
          if (where === 'phone' && sid.includes('radar')) {
            const key = (d.keys || [])[n - 1];
            if (!key) phoneKeyBad.push(`${where} ${sid} series ${n}: key missing`);
            else {
              if (!fills[0] || hexOf(key.color) !== fills[0]) phoneKeyBad.push(`${where} ${sid} key ${n}: ${hexOf(key.color)} vs bar ${fills[0] || 'none'}`);
              if (key.style !== 'solid') phoneKeyBad.push(`${where} ${sid} key ${n} stroke ${key.style} vs bar solid`);
            }
          }
        }
        if (sid.includes('radar') || where === 'phone') continue;
      }
      if (!sid.includes('radar')) continue;
      const lines = d.lines || [], keys = d.keys || [];
      const solid = (l) => !/\bdash\b/.test(l.cls) && (String(l.dash || 'none').trim() === 'none' || String(l.dash || '').trim() === '');
      const solidCount = lines.filter(solid).length;
      if (lines.length !== 2 || solidCount !== 1 || !solid(lines[0] || {})) solidBad.push(`${sid}: ${lines.length} lines, ${solidCount} solid`);
      lines.forEach((l, i) => { const want = lineSeries[i]; if (hexOf(l.stroke) !== want) fillBad.push(`${sid} line ${i + 1}: ${hexOf(l.stroke)} vs ${want}`); });
      if (keys.length < lines.length) keyBad.push(`${sid}: ${keys.length} keys for ${lines.length} lines`);
      for (let i = 0; i < lines.length; i++) {
        const k = keys[i]; if (!k) continue;
        const wantStyle = solid(lines[i]) ? 'solid' : 'dotted';
        if (hexOf(k.color) !== hexOf(lines[i].stroke) || k.style !== wantStyle) {
          keyBad.push(`${sid} key ${i + 1}: ${hexOf(k.color)} ${k.style} vs ${hexOf(lines[i].stroke)} ${wantStyle}`);
        }
      }
    }
  }
  ok(classBad.length === 0, `${id}: no drawn shape with no marked series has an undefined class`, classBad.slice(0, 4).join(' | '));
  ok(fillBad.length === 0, `${id}: every unmarked series bar and radar line draws its own series colour on the slide and phone`, fillBad.slice(0, 4).join(' | '));
  ok(solidBad.length === 0, `${id}: an unmarked radar draws exactly one solid line`, solidBad.slice(0, 4).join(' | '));
  ok(keyBad.length === 0, `${id}: every unmarked radar key line matches the line it names`, keyBad.slice(0, 4).join(' | '));
  ok(phoneKeyBad.length === 0, `${id}: in the phone column each unmarked radar key line matches the bar it names`, phoneKeyBad.slice(0, 4).join(' | '));
}

async function measureTables(page, file, reading = false) {
  await page.goto('file://' + path.resolve(file) + '?shot=1');
  await page.evaluate(() => window.deck?.ready);
  await page.evaluate(() => document.fonts.ready);
  if (reading) {
    await page.evaluate(() => window.deck?.setMode('reading'));
    await page.waitForFunction(() => document.documentElement.classList.contains('reading')).catch(() => {});
    await page.waitForTimeout(400);
  } else {
    await page.waitForTimeout(80);
  }
  return page.evaluate(() => {
    const s = document.querySelector('.slide[data-slide-id="tables"]');
    if (!s) return null;
    const sheet = getComputedStyle(s).backgroundColor;
    const rows = [...s.querySelectorAll('.table tbody tr')];
    const cells = [];
    rows.forEach((tr, idx) => {
      const rowCells = [...tr.children];
      for (const c of rowCells) {
        if (!c.classList.contains('on')) continue;
        const cs = getComputedStyle(c);
        const sib = rowCells.find((x) => x !== c && !x.classList.contains('on')) || rowCells.find((x) => x !== c);
        cells.push({ row: idx + 1, odd: idx % 2 === 0, background: cs.backgroundColor, color: cs.color,
          weight: cs.fontWeight, rowBackground: sib ? getComputedStyle(sib).backgroundColor : null, text: c.textContent.trim() });
      }
    });
    const head = rows[0]?.querySelector('th:not(.on)');
    return { sheet, cells, headWeight: head ? getComputedStyle(head).fontWeight : null };
  });
}

const mixHexIn = (a, b, t) => {
  const A = parse(a), B = parse(b);
  return toHex(A.map((v, i) => v * t + B[i] * (1 - t)));
};
// A look whose mist does not hold takes their main figure colour stepped into the sheet in 5 % steps:
// the weakest mix that stands 1.35:1 from the sheet and the stripe with their ink on it at 4.5:1.
function tableMarkExpected(look, facts) {
  const sheet = cssHex(look, look.frame.kinds.content?.ground?.value) ?? '#ffffff';
  const zebra = look.material.forms?.table?.value === 'zebra';
  const stripe = zebra ? cssHex(look, 'mist') : null;
  if (!facts.figMain || !facts.ink) return null;
  for (let step = 5; step <= 100; step += 5) {
    const c = mixHexIn(facts.figMain, sheet, step / 100);
    if (contrast(c, sheet) + 1e-9 < 1.35) continue;
    if (stripe && contrast(c, stripe) + 1e-9 < 1.35) continue;
    if (contrast(facts.ink, c) + 1e-9 < 4.5) continue;
    return { hex: c, step };
  }
  return null;
}

function evaluateTables(id, info, facts, desktop, phone) {
  const look = info.look;
  const zebra = look.material.forms?.table?.value === 'zebra';
  const stripeHex = zebra ? cssHex(look, 'mist') : null;
  const expectedMix = id === 'wrenholt' ? tableMarkExpected(look, facts) : null;
  const bad = [];
  for (const [where, data] of [['slide', desktop], ['phone', phone]]) {
    if (!data) { bad.push(`${where}: table slide missing`); continue; }
    if (!data.cells?.length) { bad.push(`${where}: no marked cells`); continue; }
    if (!data.cells.some((c) => c.odd) || !data.cells.some((c) => !c.odd)) bad.push(`${where}: marked cells need a striped and a plain row`);
    const sheet = hexOf(data.sheet);
    for (const c of data.cells) {
      const bg = blend(c.background, data.sheet) ?? hexOf(c.background);
      const words = hexOf(c.color);
      if (!bg) { bad.push(`${where} row ${c.row}: marked cell has no ground (${c.background})`); continue; }
      if (sheet && contrast(bg, sheet) + 1e-9 < 1.2) bad.push(`${where} row ${c.row} marked ${bg} vs sheet ${sheet} ${contrast(bg, sheet).toFixed(2)}:1`);
      const rowGround = c.rowBackground ? (blend(c.rowBackground, data.sheet) ?? hexOf(c.rowBackground)) : sheet;
      const vsStripe = stripeHex ? (where === 'slide' && c.odd ? (rowGround ?? stripeHex) : stripeHex) : null;
      if (vsStripe && contrast(bg, vsStripe) + 1e-9 < 1.2) bad.push(`${where} row ${c.row} marked ${bg} vs stripe ${vsStripe} ${contrast(bg, vsStripe).toFixed(2)}:1`);
      if (!words) bad.push(`${where} row ${c.row}: no words colour`);
      else if (contrast(words, bg) + 1e-9 < 4.5) bad.push(`${where} row ${c.row} words ${words} on ${bg} ${contrast(words, bg).toFixed(2)}:1`);
      if (expectedMix) {
        if (!bg || bg.toLowerCase() !== expectedMix.hex.toLowerCase()) bad.push(`${where} row ${c.row} marked ${bg} is not the ${expectedMix.step}% mix ${expectedMix.hex}`);
        if (String(c.weight) !== '600' || (data.headWeight != null && String(data.headWeight) !== '600')) bad.push(`${where} row ${c.row} words weight ${c.weight} (row head ${data.headWeight}) is not 600`);
      }
    }
  }
  ok(bad.length === 0, `${id}: a marked table cell stands 1.2:1 off the sheet and stripe with its words at 4.5:1 on the slide and in the phone column`, bad.slice(0, 6).join(' | '));
  if (id === 'wrenholt') {
    ok(expectedMix !== null && expectedMix.hex === '#aeb9b6',
      'wrenholt: the marked table cell takes the weakest 5 % step of its main figure colour in the sheet (35 %, #aeb9b6)',
      expectedMix ? `${expectedMix.step}% ${expectedMix.hex}` : 'no mix holds');
  }
}

function readFindingDom() {
  const slides = [...document.querySelectorAll('.slide')];
  const s = slides.find((x) => x.querySelector('.finding .copy'));
  if (!s) return null;
  const copy = s.querySelector('.finding .copy');
  const stage = s.querySelector('.stage');
  if (!copy || !stage) return null;
  const cs = getComputedStyle(copy);
  const first = copy.firstElementChild;
  const cr = copy.getBoundingClientRect();
  const sr = stage.getBoundingClientRect();
  const fr = first ? first.getBoundingClientRect() : cr;
  return {
    slideId: s.dataset.slideId || null,
    borderTop: parseFloat(cs.borderTopWidth) || 0,
    paddingTop: parseFloat(cs.paddingTop) || 0,
    firstTop: fr.top,
    stageTop: sr.top,
    firstText: first ? first.textContent.trim().slice(0, 40) : '',
  };
}

async function measureFinding(page, file) {
  await page.goto('file://' + path.resolve(file) + '?shot=1');
  await page.evaluate(() => window.deck?.ready);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    const list = window.deck?.slides || [];
    const s = list.find((x) => x.querySelector('.finding .copy'));
    if (s) window.deck.show(list.indexOf(s), false);
  });
  await page.waitForTimeout(120);
  return page.evaluate(readFindingDom);
}

function evaluateFinding(id, data, ours = false) {
  if (!data) {
    ok(false, `${id}: the finding slide draws its copy`, 'slide or copy missing');
    return;
  }
  if (ours) {
    ok(data.borderTop === 5, 'ours: the finding copy keeps its 5 px top rule', `top border ${data.borderTop}px`);
    return;
  }
  const offset = data.firstTop - data.stageTop;
  const noRule = data.borderTop === 0 && data.paddingTop === 0;
  const atTop = offset >= -1 && offset <= 2;
  ok(noRule && atTop,
    `${id}: in a learned look the finding copy draws no top rule and its first line starts at the top of the body box`,
    JSON.stringify({ borderTop: data.borderTop, paddingTop: data.paddingTop, offset: Math.round(offset * 100) / 100 }));
}

async function captureSlides(page, sample, shotsDir, id, slides, tag) {
  await page.goto('file://' + path.resolve(sample) + '?shot=1');
  await page.evaluate(() => window.deck?.ready);
  await page.evaluate(() => document.fonts.ready);
  const images = [];
  for (const sid of slides) {
    const found = await page.evaluate((slideId) => {
      const list = window.deck?.slides || [];
      const i = list.findIndex((s) => s.dataset.slideId === slideId);
      if (i < 0) return false;
      window.deck.show(i, false);
      return true;
    }, sid);
    if (!found) continue;
    await page.waitForTimeout(120);
    const png = path.join(shotsDir, `${id}-${tag}-${sid}.png`);
    await page.screenshot({ path: png });
    images.push({ sid, file: png });
  }
  return images;
}

async function makeSheet(sheetPage, images, outFile, title) {
  const rows = images.map(({ sid, file }) => `<figure><img src="data:image/png;base64,${fs.readFileSync(file).toString('base64')}"><figcaption>${title} · ${sid}</figcaption></figure>`).join('');
  const cols = images.length > 5 ? 3 : 3;
  await sheetPage.setContent(`<style>body{margin:0;background:#6f7177;color:#fff;font:500 18px/1.25 system-ui,sans-serif;padding:14px}.grid{display:grid;grid-template-columns:repeat(${cols},1fr);gap:12px}figure{margin:0}img{width:100%;display:block;border-radius:8px}figcaption{padding:5px 2px 0}</style><div class="grid">${rows}</div>`, { waitUntil: 'load' });
  await sheetPage.screenshot({ path: outFile, fullPage: true });
}

function checkThreeDigit(looks) {
  const dir = path.join(OUT, 'three-digit');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const template = path.join(dir, 'template');
  fs.cpSync(looks.hadrevin.template, template, { recursive: true });
  const lookFile = path.join(template, 'look.json');
  const look = JSON.parse(fs.readFileSync(lookFile, 'utf8'));
  look.material.colors.white.value = '#fff';
  look.material.colors.ink.value = '#000';
  look.source.fingerprint = {};
  look.source.sealed = { by: '', at: '' };
  fs.writeFileSync(lookFile, JSON.stringify(look, null, 2) + '\n');
  must(['template', 'seal', template, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
  const deck = path.join(dir, 'three-digit.html');
  must(['deck', 'build', path.join(OUT, 'hadrevin', 'nomark.slides.html'), '--lang', 'en-US', '--template', template, '--out', deck]);
  const html = fs.readFileSync(deck, 'utf8');
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
  const vars = {};
  for (const mm of css.matchAll(/--(fig-(?:mark|other|heat-\d|share-\d|main)):\s*([^;}]+)/g)) vars[mm[1]] = mm[2].trim();
  const badVars = Object.entries(vars).filter(([, v]) => !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) && !/^var\(--[\w-]+\)$/.test(v));
  ok(!/NaN/.test(css) && Object.keys(vars).length > 0 && badVars.length === 0,
    'a learned look with three-digit colours (#fff, #000) builds and writes valid derived figure colours',
    /NaN/.test(css) ? 'NaN in CSS' : JSON.stringify(badVars.slice(0, 3)));
}

function nightSlidesHtml() {
  return `<section class="slide" data-slide-id="night-columns" data-ground="night" aria-label="columns on night"><header class="head"><h2>columns on night</h2></header><div class="stage"><figure class="fig" data-fig="columns" aria-label="Values: A 4, B 7, C 5 and D 3."><script type="application/json">{"items":[["A",4],["B",7,1],["C",5],["D",3]]}</script></figure></div><p class="source">Source: fictional test.</p></section>
<section class="slide" data-slide-id="night-bars" data-ground="night" aria-label="bars on night"><header class="head"><h2>bars on night</h2></header><div class="stage"><figure class="fig" data-fig="bars" aria-label="Values: A 4, B 7, C 5 and D 3."><script type="application/json">{"items":[["A",4],["B",7,1],["C",5],["D",3]]}</script></figure></div><p class="source">Source: fictional test.</p></section>
<section class="slide" data-slide-id="night-heat" data-ground="night" aria-label="heat on night"><header class="head"><h2>heat on night</h2></header><div class="stage"><figure class="fig" data-fig="heat" aria-label="Readers at the door: Monday 2, 4, 6, 8 and 10."><script type="application/json">{"cols":["A","B","C","D","E"],"rows":[["Monday",[2,4,6,8,10]]]}</script></figure></div><p class="source">Source: fictional test.</p></section>
<section class="slide" data-slide-id="night-shares" data-ground="night" aria-label="stacked on night"><header class="head"><h2>stacked on night</h2></header><div class="stage"><figure class="fig" data-fig="stacked" aria-label="Reasons in percent: 40, 30, 20 and 10."><script type="application/json">{"series":["One","Two","Three","Four"],"unit":"%","items":[["A",[40,30,20,10]]]}</script></figure></div><p class="source">Source: fictional test.</p></section>
<section class="slide" data-slide-id="night-timeline" data-ground="night" aria-label="timeline on night"><header class="head"><h2>timeline on night</h2></header><div class="stage"><div class="timeline"><div><p class="when num">May</p><h3>First</h3><p>One.</p></div><div><p class="when num">June</p><h3>Second</h3><p>Two.</p></div><div class="on"><p class="when num">July</p><h3>Third</h3><p>Three.</p></div></div></div><p class="source">Source: fictional test.</p></section>
<section class="slide" data-slide-id="night-steps" data-ground="night" aria-label="steps on night"><header class="head"><h2>steps on night</h2></header><div class="stage"><div class="steps"><div class="step"><span class="no">1</span><div><h3>One</h3><p>First.</p></div></div><div class="step on"><span class="no">2</span><div><h3>Two</h3><p>Second.</p></div></div></div></div><p class="source">Source: fictional test.</p></section>
<section class="slide" data-slide-id="night-stages" data-ground="night" aria-label="stages on night"><header class="head"><h2>stages on night</h2></header><div class="stage"><div class="steps steps--stages"><div class="step"><span class="no">1</span><div><h3>Now</h3><p>First.</p></div></div><div class="step on"><span class="no">2</span><div><h3>Next</h3><p>Second.</p></div></div></div></div><p class="source">Source: fictional test.</p></section>
<section class="slide" data-slide-id="night-layers" data-ground="night" aria-label="layers on night"><header class="head"><h2>layers on night</h2></header><div class="stage"><div class="layers"><div class="layer on"><h3>Top</h3><p>Marked.</p><p class="label">New</p></div><div class="layer"><h3>Base</h3><p>Beside.</p><p class="label">In use</p></div></div></div><p class="source">Source: fictional test.</p></section>
<section class="slide" data-slide-id="night-rings" data-ground="night" aria-label="rings on night"><header class="head"><h2>rings on night</h2></header><div class="stage"><div class="split"><div class="copy"><h3>One door</h3><p>Beside.</p></div><div class="ring"><p class="label">Outer</p><div class="ring on"><p class="label em">Inner</p><div class="core">Core</div></div></div></div></div><p class="source">Source: fictional test.</p></section>
<section class="slide" data-slide-id="night-quadrant" data-ground="night" aria-label="quadrant on night"><header class="head"><h2>quadrant on night</h2></header><div class="stage"><div class="quad"><p class="axis axis--y"><span>Few</span><span>Many</span></p><div class="cell"><div><h3>Plan</h3><p>One.</p></div></div><div class="cell on"><div><h3>Do now</h3><p>Two.</p></div><div class="chips"><span>Now</span></div></div><div class="cell"><div><h3>Leave</h3><p>Three.</p></div></div><div class="cell"><div><h3>Fold in</h3><p>Four.</p></div></div><p class="axis axis--x"><span>Hard</span><span>Easy</span></p></div></div><p class="source">Source: fictional test.</p></section>
<section class="slide" data-slide-id="night-tags" data-ground="night" aria-label="tags on night"><header class="head"><h2>tags on night</h2></header><div class="stage"><table class="table table--fill"><thead><tr><th>Who</th><th class="c">Day</th><th class="c on">Night</th></tr></thead><tbody><tr><th>Desk</th><td class="c">Staffed</td><td class="c on"><span class="tag tag--on">Nobody</span></td></tr></tbody></table></div><p class="source">Source: fictional test.</p></section>`;
}

function checkNightFinding(looks) {
  const dir = path.join(OUT, 'night');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const slides = path.join(dir, 'night.slides.html');
  fs.writeFileSync(slides, nightSlidesHtml());
  const ids = ['night-columns', 'night-bars', 'night-heat', 'night-shares', 'night-timeline', 'night-steps', 'night-stages', 'night-layers', 'night-rings', 'night-quadrant', 'night-tags'];
  const learnedDeck = path.join(dir, 'night-learned.html');
  must(['deck', 'build', slides, '--lang', 'en-US', '--template', looks.hadrevin.template, '--out', learnedDeck]);
  const lr = cli(['deck', 'check', learnedDeck]);
  const flagged = new Set();
  for (const line of lr.out.split('\n')) if (/put it on a content slide/i.test(line)) {
    const m = /^\s+\d+\s+(\S+)\s/.exec(line);
    if (m) flagged.add(m[1]);
  }
  const missing = ids.filter((id) => !flagged.has(id));
  ok(lr.status !== 0 && missing.length === 0 && !/Not run:/i.test(lr.out),
    'a figure or marked layout on a learned look\'s night slide is flagged: put it on a content slide',
    missing.length ? `missing ${missing.join(', ')}` : lr.out.split('\n').slice(0, 4).join(' | '));
  // Our own look keeps passing a figure on a night slide: no such finding there.
  const ownDeck = path.join(dir, 'night-own.html');
  must(['deck', 'build', slides, '--lang', 'en-US', '--out', ownDeck]);
  const or = cli(['deck', 'check', ownDeck]);
  ok(!/put it on a content slide/i.test(or.out), 'our own look gains no night-slide finding');
}

const looks = await prepare();
checkThreeDigit(looks);
checkNightFinding(looks);
const shotsDir = path.join(OUT, 'shots');
fs.mkdirSync(shotsDir, { recursive: true });
const browser = await pw.chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  const sheetPage = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const findingImages = [];
  for (const id of COMPANIES) {
    const info = looks[id];
    const facts = lookFacts(info.look);
    const measured = await measure(page, info.sample);
    const nomark = await measureNomark(page, info.nomarkDeck);
    const alt = await measureAlt(page, info.radarAlt);
    evaluateLook(id, info, { ...measured, nomark, alt }, facts);
    const finding = await measureFinding(page, info.sample);
    evaluateFinding(id, finding);
    const findingShots = await captureSlides(page, info.sample, shotsDir, id, ['finding'], 'finding');
    if (findingShots[0]) findingImages.push({ sid: id, file: findingShots[0].file });
    const chartShots = await captureSlides(page, info.sample, shotsDir, id, CHART_SLIDES, 'charts');
    await makeSheet(sheetPage, chartShots, path.join(shotsDir, `${id}-charts.png`), `${id} charts`);
    const markShots = await captureSlides(page, info.sample, shotsDir, id, MARK_SLIDES, 'marks');
    await makeSheet(sheetPage, markShots, path.join(shotsDir, `${id}-marks.png`), `${id} marked layouts`);
    const pageShots = await captureSlides(page, info.sample, shotsDir, id, PAGE_SLIDES, 'pages');
    await makeSheet(sheetPage, pageShots, path.join(shotsDir, `${id}-pages.png`), `${id} pages`);
    if (id === 'brimmel') {
      const titleShots = await captureSlides(page, info.sample, shotsDir, id, ['cover-picture', 'quote'], 'title');
      await makeSheet(sheetPage, titleShots, path.join(shotsDir, `${id}-titlemarks.png`), `${id} pages without a title`);
    }
    // The phone's column: picture-full and the radar, with their checks.
    const phone = await phoneCtx.newPage();
    await phone.goto('file://' + path.resolve(info.sample) + '?shot=1');
    await phone.evaluate(() => window.deck?.ready);
    await phone.evaluate(() => document.fonts.ready);
    await phone.evaluate(() => window.deck?.setMode('reading'));
    await phone.waitForFunction(() => document.documentElement.classList.contains('reading')).catch(() => {});
    await phone.waitForTimeout(500);
    const pm = await measurePhone(phone);
    evaluatePhone(id, info, facts, pm);
    if (PHONE_SHOTS.includes(id)) {
      await phone.locator('.slide[data-slide-id="picture-full"]').screenshot({ path: path.join(shotsDir, `${id}-phone-picture-full.png`) }).catch(() => {});
      await phone.locator('.slide[data-slide-id="profiles"]').screenshot({ path: path.join(shotsDir, `${id}-phone-profiles.png`) }).catch(() => {});
    }
    await phone.close();
    const phoneAlt = await phoneCtx.newPage();
    await phoneAlt.goto('file://' + path.resolve(info.radarAlt) + '?shot=1');
    await phoneAlt.evaluate(() => window.deck?.ready);
    await phoneAlt.evaluate(() => document.fonts.ready);
    await phoneAlt.evaluate(() => window.deck?.setMode('reading'));
    await phoneAlt.waitForFunction(() => document.documentElement.classList.contains('reading')).catch(() => {});
    await phoneAlt.waitForTimeout(500);
    const pma = await measurePhoneRadar(phoneAlt, 'profiles-keyfirst');
    evaluatePhoneAlt(id, info, facts, pma);
    await phoneAlt.close();
    // Unmarked series: radar and grouped with no marked series (focus left out and focus -1), slide and phone.
    // Marked table cells: striped and plain row, slide and phone column.
    const tablesDesktop = await measureTables(page, info.tablesDeck, false);
    const tablePhone = await phoneCtx.newPage();
    const tablesPhone = await measureTables(tablePhone, info.tablesDeck, true);
    evaluateTables(id, info, facts, tablesDesktop, tablesPhone);
    await tablePhone.close();
    if (id === 'wrenholt' && info.measuresDeck) {
      await page.goto('file://' + path.resolve(info.measuresDeck) + '?shot=1');
      await page.evaluate(() => window.deck?.ready);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(100);
      const shown = await page.evaluate(() => {
        const list = window.deck?.slides || [];
        const i = list.findIndex((s) => s.dataset.slideId === 'measures');
        if (i >= 0) window.deck.show(i, false);
        return i >= 0;
      });
      if (shown) {
        await page.waitForTimeout(150);
        await page.screenshot({ path: path.join(shotsDir, 'wrenholt-measures.png') });
      }
    }
    const unmarkedDesktop = await measureUnmarked(page, info.unmarkedDeck);
    const phoneUn = await phoneCtx.newPage();
    const unmarkedPhone = await measureUnmarkedPhone(phoneUn, info.unmarkedDeck);
    evaluateUnmarked(id, info, facts, unmarkedDesktop, unmarkedPhone);
    if (id === 'lumaquill') {
      await page.evaluate(() => { const list = window.deck?.slides || []; const i = list.findIndex((s) => s.dataset.slideId === 'nomark-radar-none'); if (i >= 0) window.deck.show(i, false); });
      await page.waitForTimeout(120);
      await page.screenshot({ path: path.join(shotsDir, `${id}-unmarked-radar.png`) });
      await phoneUn.locator('.slide[data-slide-id="nomark-radar-none"]').screenshot({ path: path.join(shotsDir, `${id}-unmarked-radar-phone.png`) }).catch(() => {});
    }
    await phoneUn.close();
  }
  if (findingImages.length) {
    await makeSheet(sheetPage, findingImages, path.join(shotsDir, 'finding.png'), 'finding');
  }
  {
    // Our own look: the same unmarked radar and grouped, on the slide and on the phone.
    const info = looks.ours;
    const facts = lookFacts(info.look);
    const oursFinding = await measureFinding(page, info.findingDeck);
    evaluateFinding('ours', oursFinding, true);
    const desktop = await measureUnmarked(page, info.unmarkedDeck);
    const phoneUn = await phoneCtx.newPage();
    const phone = await measureUnmarkedPhone(phoneUn, info.unmarkedDeck);
    evaluateUnmarked('ours', info, facts, desktop, phone);
    await page.evaluate(() => { const list = window.deck?.slides || []; const i = list.findIndex((s) => s.dataset.slideId === 'nomark-radar-none'); if (i >= 0) window.deck.show(i, false); });
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(shotsDir, 'ours-unmarked-radar.png') });
    await phoneUn.locator('.slide[data-slide-id="nomark-radar-none"]').screenshot({ path: path.join(shotsDir, 'ours-unmarked-radar-phone.png') }).catch(() => {});
    await phoneUn.close();
    await makeSheet(sheetPage, [
      { sid: 'Lumaquill · slide', file: path.join(shotsDir, 'lumaquill-unmarked-radar.png') },
      { sid: 'Lumaquill · phone', file: path.join(shotsDir, 'lumaquill-unmarked-radar-phone.png') },
      { sid: 'ours · slide', file: path.join(shotsDir, 'ours-unmarked-radar.png') },
      { sid: 'ours · phone', file: path.join(shotsDir, 'ours-unmarked-radar-phone.png') },
    ], path.join(shotsDir, 'unmarked-radar.png'), 'unmarked radar');
  }
  await phoneCtx.close();
} finally {
  await browser.close();
}
console.log(`look-marks: ${bad ? `${bad} FAIL` : 'all pass'} · sheets ${shotsDir}`);
process.exit(bad ? 1 : 0);
