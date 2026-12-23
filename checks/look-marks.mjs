// look-marks: every company's chosen mark stands out in every figure, in the company's own colours.
// Measures points 1 to 6 on the sealed every-layout sample of the six companies in Chromium, fails for a
// missing chosen mark, and writes two sheets per company: the chart slides and the marked layouts.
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
  return { ground, ink, light, readParts, paletteNames, palette, figMain, figureMark, mainFromFile, keepFromFile, partOurs, theirFour, groundDark, firstSeries: palette[0] ?? figMain }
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
    looks[id] = { dir, template, sample: path.join(template, 'sample.html'), look, nomarkDeck };
  }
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
    const quad = (() => {
      const s = find('quadrant'); if (!s) return null;
      const on = s.querySelector('.quad>.cell.on');
      const others = [...s.querySelectorAll('.quad>.cell:not(.on)')];
      return {
        hasOn: Boolean(on),
        onBg: on ? getComputedStyle(on).backgroundColor : null,
        onTexts: on ? [...on.querySelectorAll('h3,p,.label')].map((e) => getComputedStyle(e).color) : [],
        otherBgs: others.map((e) => effBg(e)),
        ground: getComputedStyle(s).backgroundColor,
        chips: on ? [...on.querySelectorAll('.chips span')].map((e) => ({ bg: getComputedStyle(e).backgroundColor, color: getComputedStyle(e).color })) : [],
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
        ground: getComputedStyle(s).backgroundColor,
      };
    })();
    return {
      figs, timeline, tags, slideGround, layers, stepLine, dotsNo, quad, rings,
      css: { mark: cssVar('--fig-mark'), other: cssVar('--fig-other'), heat: [0, 1, 2, 3, 4, 5].map((i) => cssVar('--fig-heat-' + i)), share: [1, 2, 3, 4].map((i) => cssVar('--fig-share-' + i)) },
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

function evaluateLook(id, info, m, facts) {
  const ground = hexOf(m.slideGround) ?? facts.ground;
  const markSource = facts.keepFromFile ? facts.figMain : facts.firstSeries;
  const markCss = markSource;
  ok(hexOf(m.css.mark) === markSource, `${id}: the emitted chosen mark matches the sample's own chart mark or first series`, `${hexOf(m.css.mark)} vs ${markSource}`);
  const otherCss = hexOf(m.css.other);
  const errors = m.errors;
  ok(errors.length === 0, `${id}: the sample opens with no script error`, errors.slice(0, 2).join(' | '));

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
    let expectedChosen, expectedOther;
    if (facts.keepFromFile) {
      expectedChosen = facts.figMain;
      expectedOther = cssHex(info.look, 'mid') ?? otherHex;
    } else {
      expectedChosen = markCss;
      expectedOther = otherCss;
    }
    ok(chosenHex === expectedChosen, `${id} ${f.slide}: chosen ${f.type} keeps ${facts.keepFromFile ? 'the chart mark their file draws' : 'their first chart series'}`, `${chosenHex} vs ${expectedChosen}`);
    if (facts.keepFromFile) {
      ok(otherHex === expectedOther, `${id} ${f.slide}: their chart keeps its other colour`, `${otherHex} vs ${expectedOther}`);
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
  const fullExpected = facts.keepFromFile ? (otherCss ?? cssHex(info.look, 'mid')) : markCss;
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
    const chipBad = [];
    for (const c of quad.chips) {
      const bg = blend(c.bg, quad.onBg), fg = blend(c.color, bg);
      if (onBg && bg && contrast(bg, onBg) + 1e-9 < 1.5) chipBad.push(`tag fill ${bg} on ${onBg} ${contrast(bg, onBg).toFixed(2)}:1`);
      if (bg && fg && contrast(fg, bg) + 1e-9 < 4.5) chipBad.push(`tag words ${fg} on ${bg} ${contrast(fg, bg).toFixed(2)}:1`);
    }
    ok(chipBad.length === 0, `${id}: the small tags inside the marked quadrant stand 1.5:1 from it and their words hold 4.5:1`, chipBad.slice(0, 3).join(' | '));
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
  for (const id of COMPANIES) {
    const info = looks[id];
    const facts = lookFacts(info.look);
    const measured = await measure(page, info.sample);
    const nomark = await measureNomark(page, info.nomarkDeck);
    evaluateLook(id, info, { ...measured, nomark }, facts);
    const chartShots = await captureSlides(page, info.sample, shotsDir, id, CHART_SLIDES, 'charts');
    await makeSheet(sheetPage, chartShots, path.join(shotsDir, `${id}-charts.png`), `${id} charts`);
    const markShots = await captureSlides(page, info.sample, shotsDir, id, MARK_SLIDES, 'marks');
    await makeSheet(sheetPage, markShots, path.join(shotsDir, `${id}-marks.png`), `${id} marked layouts`);
  }
} finally {
  await browser.close();
}
console.log(`look-marks: ${bad ? `${bad} FAIL` : 'all pass'} · sheets ${shotsDir}`);
process.exit(bad ? 1 : 0);
