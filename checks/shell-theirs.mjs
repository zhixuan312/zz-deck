// shell-theirs: every company's opening page, document page, phone column and slides wear their colours,
// with no blue of our look drawn, every word at its contrast, and the opening logo at its cover height and plate.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as pw from '@playwright/test';
import { applyAgentPass } from './agent-pass.mjs';
import { logoMinContrast } from '../packages/deck/dist/template/media.js';

const ROOT = process.cwd();
const CLI = path.join(ROOT, 'packages/deck/dist/cli.js');
const SAMPLES = process.env.ZZ_SAMPLES_DIR ? path.resolve(process.env.ZZ_SAMPLES_DIR) : path.join(ROOT, 'checks/samples/companies');
const OUT = path.join(ROOT, 'out/shell-theirs');
const COMPANIES = ['brimmel', 'eskerlune', 'hadrevin', 'lumaquill', 'tarvenby', 'wrenholt'];
const LANGS = ['en-US', 'zh-CN'];
const GENERAL = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/deck/assets/templates/general/look.json'), 'utf8'));
// Our blue family, from the general look's shell and palette; shared neutrals such as white and the bar's grey stay ours.
const FORBIDDEN = ['deep', 'accent', 'focus', 'mid', 'pale', 'mist', 'whisper']
  .map((name) => String(GENERAL.material.colors[name]?.value ?? '').toLowerCase())
  .filter((v) => /^#[0-9a-f]{6}/.test(v));

const PAIRS = [
  ['bar', 'ink', 'ground'], ['bar', 'quiet', 'ground'], ['bar', 'activeInk', 'activeGround'], ['bar', 'primaryInk', 'primaryGround'],
  ['door', 'ink', 'ground'], ['door', 'lede', 'ground'], ['door', 'muted', 'ground'], ['door', 'wayInk', 'wayGround'], ['door', 'plateInk', 'plateGround'],
  ['doc', 'ink', 'ground'], ['doc', 'quiet', 'ground'], ['doc', 'deep', 'ground'],
  ['doc', 'tileInk', 'tileGround'], ['doc', 'tileMuted', 'tileGround'], ['doc', 'tileLede', 'tileGround'], ['doc', 'deep', 'figureGround'],
];
const BAR_NEUTRAL = new Set(['ground', 'ink', 'quiet', 'disabled', 'line', 'press', 'activeGround', 'activeShadow', 'activeShadow2',
  'primaryInk', 'primaryBorder', 'fieldLine', 'presenting', 'backdrop', 'frameGround', 'frameShadow1', 'frameShadow2']);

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
const hex6 = (v) => {
  const m = /^#([0-9a-f]{6})/i.exec(String(v || '').trim());
  if (m) return '#' + m[1].toLowerCase();
  const r = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(String(v || ''));
  return r ? '#' + [r[1], r[2], r[3]].map((n) => (+n).toString(16).padStart(2, '0')).join('') : null;
};
function lum(hex) {
  const m = /^#([0-9a-f]{6})/i.exec(hex || '');
  if (!m) return 0;
  const c = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function shellChecks(id, look, templateDir) {
  const sh = look.material.shell;
  const forbidden = [];
  for (const part of ['bar', 'door', 'doc']) for (const [k, v] of Object.entries(sh[part] || {})) {
    const h = hex6(v?.value);
    if (h && FORBIDDEN.includes(h)) forbidden.push(`${part}.${k}=${v.value}`);
  }
  ok(!forbidden.length, `${id}: no shell value is our blue`, forbidden.join(', '));
  const low = [];
  for (const [part, fg, bg] of PAIRS) {
    const a = hex6(sh[part]?.[fg]?.value), b = hex6(sh[part]?.[bg]?.value);
    if (a && b && contrast(a, b) + 1e-9 < 4.5) low.push(`${part}.${fg} ${contrast(a, b).toFixed(2)}:1 on ${part}.${bg}`);
  }
  ok(!low.length, `${id}: every shell pair holds 4.5:1`, low.join(', '));
  const prov = [];
  for (const part of ['bar', 'door', 'doc']) for (const [k, v] of Object.entries(sh[part] || {})) {
    if (!v || !v.value) continue;
    if (v.from === 'read' || v.from === 'measured') continue;
    if (v.from === 'ours' && v.measure && typeof v.measure.rule === 'string' && v.measure.rule) continue;
    if (part === 'bar' && BAR_NEUTRAL.has(k)) continue;
    prov.push(`${part}.${k} has no rule in measure`);
  }
  ok(!prov.length, `${id}: every derived shell value says its rule`, prov.join(', '));
  // Bar blue comes from their emphasis when it holds on yellow-white/white, otherwise their ink.
  const em = ['emphasis', 'accent'].map((k) => look.material.colors[k]).find((v) => v && (v.from === 'read' || v.from === 'measured'));
  const ink = look.material.colors.ink;
  const emHex = em ? hex6(em.value) : null;
  const inkHex = ink ? hex6(ink.value) : null;
  const activeGround = hex6(sh.bar.activeGround.value), primaryInk = hex6(sh.bar.primaryInk.value);
  const holds = emHex && activeGround && primaryInk && contrast(emHex, activeGround) + 1e-9 >= 4.5 && contrast(emHex, primaryInk) + 1e-9 >= 4.5;
  const wanted = holds ? emHex : inkHex;
  ok(wanted && hex6(sh.bar.activeInk.value) === wanted && hex6(sh.bar.primaryGround.value) === wanted,
    `${id}: bar blue takes their ${holds ? 'emphasis' : 'ink'}`, `${sh.bar.activeInk.value}/${sh.bar.primaryGround.value} want ${wanted}`);
  const same = (a, b) => hex6(sh[a.part][a.key].value) === hex6(sh[b.part][b.key].value);
  ok(['ground', 'ink', 'lede', 'muted'].every((k) => same({ part: 'doc', key: 'tile' + k[0].toUpperCase() + k.slice(1) }, { part: 'door', key: k })),
    `${id}: document head takes the opening ground and words`);
  // Expected opening logo variant and plate from their actual logo files against the derived opening ground.
  const ground = hex6(sh.door.ground.value), plateGround = hex6(sh.door.plateGround.value);
  const score = (entry, on) => {
    if (!entry || !entry.value || entry.value.kind === 'none') return null;
    if (entry.value.kind === 'text') return 21;
    const file = path.join(templateDir, entry.value.file);
    const ext = path.extname(file).toLowerCase();
    return fs.existsSync(file) ? logoMinContrast(fs.readFileSync(file), ext, on) : null;
  };
  const logos = look.material.logos;
  const ls = score(logos.light, ground), ds = score(logos.dark, ground);
  const onDark = lum(ground) < 0.3;
  let expectedVariant = onDark ? 'dark' : 'light';
  if (onDark) { if (!(ds !== null && ds >= 1.25) && ls !== null && ls >= 1.25) expectedVariant = 'light'; }
  else { if (!(ls !== null && ls >= 1.25) && ds !== null && ds >= 1.25) expectedVariant = 'dark'; }
  const expectedScore = expectedVariant === 'dark' ? ds : ls;
  const expectedPlate = !(expectedScore !== null && expectedScore >= 1.25);
  const coverH = Number(look.frame.kinds.cover.logos?.[0]?.box?.[3] ?? 32);
  const expectedHeight = Math.min(coverH, 72);
  return { ground, plateGround, onDark, expectedVariant, expectedPlate, expectedHeight, sameLogos: JSON.stringify(logos.light.value) === JSON.stringify(logos.dark.value) };
}

async function audit(page, selectors, opts) {
  return page.evaluate(({ selectors, forbidden, skipTheirs }) => {
    const parse = (s) => {
      if (!s) return null;
      const t = String(s).trim();
      let m = /^#([0-9a-f]{6})/i.exec(t);
      if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16), 1];
      m = /rgba?\(\s*([0-9.]+)[,\s]+([0-9.]+)[,\s]+([0-9.]+)(?:[,\s/]+([0-9.]+)(%?))?\s*\)/i.exec(t);
      if (!m) return null;
      let a = m[4] === undefined ? 1 : Number(m[4]) / (m[5] === '%' ? 100 : 1);
      return [+m[1], +m[2], +m[3], a];
    };
    const toHex = (c) => c ? '#' + c.slice(0, 3).map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('') : null;
    const lum = (hex) => {
      const m = /^#([0-9a-f]{6})/i.exec(hex || '');
      if (!m) return 0;
      const c = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const colourTokens = (s) => {
      const out = [];
      for (const m of String(s || '').matchAll(/#[0-9a-f]{6}\b|rgba?\([^)]*\)/gi)) {
        const c = parse(m[0]);
        if (c && c[3] > 0) out.push(toHex(c));
      }
      return out;
    };
    const composite = (fg, bg) => {
      const a = fg[3] ?? 1;
      return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1];
    };
    const effectiveBg = (el) => {
      const layers = [];
      for (let p = el; p; p = p.parentElement) {
        const cs = getComputedStyle(p);
        const c = parse(cs.backgroundColor);
        if (c && c[3] > 0) layers.push(c);
        if (c && c[3] >= 0.999) break;
      }
      let bg = [255, 255, 255, 1];
      for (let i = layers.length - 1; i >= 0; i--) bg = composite(layers[i], bg);
      return bg;
    };
    const shown = (el) => {
      if (!(el instanceof Element)) return false;
      for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
        const r = p.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return false;
        if (p.hasAttribute('hidden')) return false;
      }
      return true;
    };
    const theirPairs = new Set();
    if (skipTheirs) {
      const collect = (x) => {
        if (!x || typeof x !== 'object') return;
        if (x.t === true && x.c && x.g) {
          const c = parse(x.c), g = parse(x.g);
          if (c && g) theirPairs.add(toHex(c) + '|' + toHex(g));
        }
        for (const v of Object.values(x)) {
          if (Array.isArray(v)) v.forEach(collect); else if (v && typeof v === 'object') collect(v);
        }
      };
      for (const id of ['zz-template-pairs', 'zz-template-theirs']) {
        const n = document.getElementById(id);
        if (n) { try { collect(JSON.parse(n.textContent || '{}')); } catch { /* ignore */ } }
      }
    }
    const roots = [];
    for (const sel of selectors) for (const el of document.querySelectorAll(sel)) if (!roots.includes(el)) roots.push(el);
    if (document.body) roots.push(document.body);
    const badColors = [];
    const seenBad = new Set();
    const noteBad = (el, where, hex) => {
      if (!hex || !forbidden.includes(hex)) return;
      const key = where + '|' + hex;
      if (seenBad.has(key)) return;
      seenBad.add(key);
      badColors.push(`${where} ${(el.id || el.className || el.tagName).toString().slice(0, 50)} uses ${hex}`);
    };
    for (const root of roots) {
      const els = [root, ...root.querySelectorAll('*')];
      for (const el of els) {
        const cs = getComputedStyle(el);
        const props = ['color', 'backgroundColor', 'textDecorationColor', 'columnRuleColor', 'caretColor', 'fill', 'stroke', 'backgroundImage', 'boxShadow'];
        const sides = ['Top', 'Right', 'Bottom', 'Left'];
        for (const side of sides) {
          if (parseFloat(cs['border' + side + 'Width']) > 0 && cs['border' + side + 'Style'] !== 'none') props.push('border' + side + 'Color');
        }
        if (cs.outlineStyle && cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) props.push('outlineColor');
        for (const prop of props) {
          if (prop === 'fill' || prop === 'stroke') {
            if (!(el instanceof SVGElement)) continue;
            if (cs[prop] === 'none') continue;
          }
          for (const h of colourTokens(cs[prop])) noteBad(el, prop, h);
        }
        for (const pseudo of ['::before', '::after']) {
          const ps = getComputedStyle(el, pseudo);
          if (ps.content === 'none' || ps.content === 'normal') continue;
          for (const prop of ['color', 'backgroundColor', 'backgroundImage', 'boxShadow']) for (const h of colourTokens(ps[prop])) noteBad(el, pseudo + prop, h);
        }
      }
    }
    for (const h of [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.documentElement).backgroundColor]) {
      for (const x of colourTokens(h)) if (forbidden.includes(x) && !seenBad.has('body|' + x)) { seenBad.add('body|' + x); badColors.push(`body uses ${x}`); }
    }
    // Contrast of visible direct text, skipping their own read pairs on slides and in the phone column.
    const low = [];
    const seenLow = new Set();
    let words = 0;
    for (const root of roots) {
      for (const el of [root, ...root.querySelectorAll('*')]) {
        if (!(el instanceof HTMLElement || el instanceof SVGElement)) continue;
        let txt = '';
        for (const n of el.childNodes) if (n.nodeType === 3) txt += n.textContent || '';
        if (!txt.trim()) continue;
        if (el.closest('script,style,head,.notes,datalist')) continue;
        if (el.matches('.tpl-fixed,.tpl-label')) continue;
        if (!shown(el)) continue;
        const cs = getComputedStyle(el);
        const isSvg = el instanceof SVGElement;
        if (isSvg) continue;
        let fg = parse(isSvg ? cs.fill : cs.color);
        if (!fg || (isSvg && cs.fill === 'none')) continue;
        const bg = effectiveBg(el);
        fg = composite(fg, bg);
        const fh = toHex(fg), bh = toHex(bg);
        if (skipTheirs && theirPairs.has(fh + '|' + bh)) continue;
        words++;
        const ratio = (Math.max(lum(fh), lum(bh)) + 0.05) / (Math.min(lum(fh), lum(bh)) + 0.05);
        const size = parseFloat(cs.fontSize) || 16;
        const weight = parseInt(cs.fontWeight, 10) || 400;
        const large = size >= 24 || (size >= 18.666 && weight >= 700);
        const need = large ? 3 : 4.5;
        if (ratio + 1e-9 < need) {
          const key = `${txt.trim().slice(0, 32)}|${fh}|${bh}|${need}`;
          if (!seenLow.has(key)) {
            seenLow.add(key);
            low.push(`"${txt.trim().replace(/\s+/g, ' ').slice(0, 32)}" ${fh} on ${bh} ${ratio.toFixed(2)}:1 under ${need}:1`);
          }
        }
      }
    }
    return { badColors, low, words };
  }, { selectors, forbidden: FORBIDDEN, skipTheirs: Boolean(opts?.skipTheirs) });
}

async function prepareDecks() {
  const looks = {};
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const id of COMPANIES) {
    const dir = path.join(SAMPLES, id);
    const sample = sampleOf(dir, id);
    if (!sample) throw new Error(`${id}: no sample file`);
    const template = path.join(OUT, id, 'template');
    const args = ['template', 'read', path.join(dir, sample.file), '--out', template];
    const pages = path.join(dir, 'pages.pdf');
    if (sample.kind !== 'pdf' && fs.existsSync(pages)) args.push('--pages', pages);
    if (sample.kind === 'pdf') for (const logo of ['logo.svg', 'logo-light.svg']) {
      const f = path.join(dir, logo);
      if (fs.existsSync(f)) args.push('--logo', f);
    }
    must(args);
    applyAgentPass(template, { companyDir: dir, actualFonts: true });
    must(['template', 'seal', template, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
    const checked = must(['template', 'check', template]);
    if (!/passes check/.test(checked)) throw new Error(`${id}: template check did not pass\n${checked}`);
    const look = JSON.parse(fs.readFileSync(path.join(template, 'look.json'), 'utf8'));
    looks[id] = { dir, template, look, shell: shellChecks(id, look, template) };
    for (const lang of LANGS) {
      const deck = path.join(OUT, id, 'decks', `${lang}.html`);
      must(['deck', 'build', path.join(ROOT, 'checks/samples/sample-set', lang, 'slides.html'),
        '--doc', path.join(ROOT, 'checks/samples/sample-set', lang, 'article.md'),
        '--lang', lang, '--template', template, '--out', deck]);
    }
  }
  return looks;
}

async function auditDeck(browser, id, lang, deck, info, shots) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('file://' + path.resolve(deck));
  await page.evaluate(() => window.deck && window.deck.ready);
  await page.waitForTimeout(150);
  await page.evaluate(() => Promise.all([...document.querySelectorAll('#door .product-sign img')].map((im) => im.decode ? im.decode().catch(() => {}) : Promise.resolve())));
  await page.waitForTimeout(450);
  const tag = `${id} ${lang}`;
  // Opening page: colours, contrast, logo variant, plate and height.
  const openAudit = await audit(page, ['#door'], { skipTheirs: false });
  ok(!openAudit.badColors.length, `${tag}: opening page draws no blue of our look`, openAudit.badColors.join('; '));
  ok(!openAudit.low.length, `${tag}: opening page words hold contrast`, openAudit.low.join('; '));
  ok(openAudit.words > 0, `${tag}: opening page words were measured`, `0`);
  const logo = await page.evaluate(() => {
    const sign = document.querySelector('#door .product-sign');
    if (!sign) return null;
    const imgs = [...sign.querySelectorAll('img')].map((im) => {
      const r = im.getBoundingClientRect();
      const wrap = im.closest('.tpl-sign-light,.tpl-sign-dark');
      return { w: r.width, h: r.height, variant: wrap ? (wrap.classList.contains('tpl-sign-dark') ? 'dark' : 'light') : 'single' };
    }).filter((x) => x.w > 0 && x.h > 0);
    const bg = getComputedStyle(sign).backgroundColor;
    const a = /rgba?\([^)]*?([0-9.]+)\)/.exec(bg) ? Number(/rgba?\([^)]*?,\s*([0-9.]+)\)/.exec(bg)?.[1] ?? 1) : 1;
    const sr = sign.getBoundingClientRect();
    return { plate: sign.classList.contains('plate'), bg, bgAlpha: bg.startsWith('rgba') ? Number(bg.split(',').pop().replace(')', '').trim()) : 1, signW: sr.width, imgs };
  });
  ok(logo && logo.imgs.length === 1, `${tag}: opening page draws one visible logo`, JSON.stringify(logo));
  if (logo && logo.imgs.length === 1) {
    const img = logo.imgs[0];
    ok(Math.abs(img.h - info.expectedHeight) <= 1.5, `${tag}: opening logo height ${info.expectedHeight}px (not above 72)`, `got ${img.h.toFixed(1)}`);
    if (!info.sameLogos) ok(img.variant === info.expectedVariant, `${tag}: opening logo uses the ${info.expectedVariant} variant for the ground`, `got ${img.variant}`);
    ok(logo.plate === info.expectedPlate, `${tag}: opening logo plate is ${info.expectedPlate ? 'shown when neither variant holds' : 'absent when a variant holds'}`, `got plate=${logo.plate}`);
    if (logo.plate) {
      ok(logo.bgAlpha > 0.9, `${tag}: logo plate has its ground`, logo.bg);
      ok(Math.abs(logo.signW - img.w) <= 1.5, `${tag}: logo plate is as wide as the logo`, `${logo.signW.toFixed(1)} vs ${img.w.toFixed(1)}`);
    } else {
      ok(logo.bgAlpha === 0, `${tag}: logo plate is transparent when not needed`, logo.bg);
    }
  }
  if (shots && lang === 'en-US' && logo) {
    // opening desktop screenshot taken later after we set view; take now.
    await page.screenshot({ path: shots.desktopOpen });
  }
  // Document view.
  await page.evaluate(() => window.deck.open('#/doc'));
  await page.waitForTimeout(350);
  const docAudit = await audit(page, ['#doc', '#side', '#bar'], { skipTheirs: false });
  ok(!docAudit.badColors.length, `${tag}: document page draws no blue of our look`, docAudit.badColors.join('; '));
  ok(!docAudit.low.length, `${tag}: document page words hold contrast`, docAudit.low.join('; '));
  ok(docAudit.words > 0, `${tag}: document page words were measured`, '0');
  const head = await page.evaluate(() => {
    const door = getComputedStyle(document.getElementById('door'));
    const tile = getComputedStyle(document.querySelector('#doc .doc-tile'));
    const norm = (s) => {
      const m = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(s);
      return m ? '#' + [m[1], m[2], m[3]].map((n) => (+n).toString(16).padStart(2, '0')).join('').toLowerCase() : null;
    };
    return { doorBg: norm(door.backgroundColor), tileBg: norm(tile.backgroundColor), doorInk: norm(door.color), tileInk: norm(tile.color) };
  });
  ok(head.doorBg && head.doorBg === head.tileBg && head.doorInk === head.tileInk, `${tag}: document head wears the opening ground and words`, JSON.stringify(head));
  if (shots && lang === 'en-US') {
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(100);
    await page.screenshot({ path: shots.desktopDoc });
  }
  // Slides on a computer: every slide, its words and its source-link underline.
  const slideList = await page.evaluate(() => window.deck.slides.map((s, i) => ({ i, id: s.dataset.slideId })));
  const first = slideList[0];
  if (first) await page.evaluate((hash) => window.deck.open(hash), '#' + encodeURIComponent(first.id));
  await page.waitForTimeout(250);
  for (const s of slideList) {
    await page.evaluate((i) => window.deck.show(i, false), s.i);
    await page.waitForTimeout(80);
    const slideAudit = await audit(page, ['#stage', '#bar'], { skipTheirs: true });
    if (slideAudit.badColors.length) { ok(false, `${tag}: slide ${s.i + 1} draws no blue of our look`, slideAudit.badColors.join('; ')); break; }
    if (slideAudit.low.length) { ok(false, `${tag}: slide ${s.i + 1} words hold contrast`, slideAudit.low.join('; ')); break; }
    if (s.i === slideList.length - 1) ok(true, `${tag}: slides draw no blue of our look and their words hold contrast`);
  }
  const sourceCheck = await page.evaluate(() => {
    const bad = [];
    let n = 0;
    for (const s of window.deck.slides) {
      for (const a of s.querySelectorAll('a[href^="#/doc"]')) {
        const cs = getComputedStyle(a);
        const norm = (v) => {
          const m = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(v);
          return m ? '#' + [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('').toLowerCase() : v;
        };
        n++;
        if (norm(cs.textDecorationColor) !== norm(cs.color)) bad.push(`${a.textContent.trim().slice(0, 24)} line ${cs.textDecorationColor} words ${cs.color}`);
      }
    }
    return { n, bad };
  });
  ok(sourceCheck.bad.length === 0, `${tag}: source link underline takes the colour of its words`, sourceCheck.bad.join('; '));
  ok(sourceCheck.n > 0, `${tag}: source links were found on slides`, '0');
  ok(!errors.length, `${tag}: no script error`, errors.join('; '));
  await page.close();

  // Phone: opening page, the column of slides, and the document.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const phone = await context.newPage();
  const perrors = [];
  phone.on('pageerror', (e) => perrors.push(e.message));
  await phone.goto('file://' + path.resolve(deck));
  await phone.evaluate(() => window.deck && window.deck.ready);
  await phone.waitForTimeout(200);
  await phone.evaluate(() => Promise.all([...document.querySelectorAll('#door .product-sign img')].map((im) => im.decode ? im.decode().catch(() => {}) : Promise.resolve())));
  await phone.waitForTimeout(450);
  const pOpen = await audit(phone, ['#door'], { skipTheirs: false });
  ok(!pOpen.badColors.length, `${tag}: phone opening page draws no blue of our look`, pOpen.badColors.join('; '));
  ok(!pOpen.low.length, `${tag}: phone opening page words hold contrast`, pOpen.low.join('; '));
  const pLogo = await phone.evaluate(() => {
    const sign = document.querySelector('#door .product-sign'); if (!sign) return null;
    const im = [...sign.querySelectorAll('img')].map((x) => x.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)[0];
    return { h: im ? im.height : 0, wide: document.documentElement.scrollWidth <= innerWidth + 1 };
  });
  ok(pLogo && Math.abs(pLogo.h - info.expectedHeight) <= 1.5, `${tag}: phone opening logo keeps its height`, JSON.stringify(pLogo));
  ok(pLogo && pLogo.wide, `${tag}: phone opening page fits the screen`, JSON.stringify(pLogo));
  if (shots && lang === 'en-US') await phone.screenshot({ path: shots.phoneOpen });
  await phone.locator('#door .way--deck').tap();
  await phone.waitForTimeout(500);
  const reading = await phone.evaluate(() => document.documentElement.classList.contains('reading'));
  ok(reading, `${tag}: phone opens the column of slides`);
  const colAudit = await audit(phone, ['#stage', '#bar'], { skipTheirs: true });
  ok(!colAudit.badColors.length, `${tag}: phone column draws no blue of our look`, colAudit.badColors.join('; '));
  ok(!colAudit.low.length, `${tag}: phone column words hold contrast`, colAudit.low.join('; '));
  ok(colAudit.words > 0, `${tag}: phone column words were measured`, '0');
  await phone.evaluate(() => window.deck.open('#/doc'));
  await phone.waitForTimeout(350);
  const pDoc = await audit(phone, ['#doc', '#bar'], { skipTheirs: false });
  ok(!pDoc.badColors.length, `${tag}: phone document page draws no blue of our look`, pDoc.badColors.join('; '));
  ok(!pDoc.low.length, `${tag}: phone document page words hold contrast`, pDoc.low.join('; '));
  ok(!perrors.length, `${tag}: no phone script error`, perrors.join('; '));
  await context.close();
}

async function makeSheet(shots) {
  const sheetPage = await pw.chromium.launch().then((b) => b.newPage({ viewport: { width: 1900, height: 1000 } }).then(async (p) => ({ b, p })));
  try {
    const rows = COMPANIES.map((id) => {
      const open = path.join(shots.dir, `${id}-opening.png`);
      const doc = path.join(shots.dir, `${id}-document.png`);
      const phone = path.join(shots.dir, `${id}-phone.png`);
      const img = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
      return `<section class="row"><figure><img src="${img(open)}"><figcaption>${id} · opening page · computer</figcaption></figure><figure><img src="${img(doc)}"><figcaption>${id} · document page · computer</figcaption></figure><figure class="phone"><img src="${img(phone)}"><figcaption>${id} · opening page · phone</figcaption></figure></section>`;
    }).join('');
    await sheetPage.p.setContent(`<style>body{margin:0;background:#6f7177;color:#fff;font:500 20px/1.3 system-ui,sans-serif;padding:16px}.row{display:grid;grid-template-columns:1.55fr 1.55fr .7fr;gap:14px;margin:0 0 18px}figure{margin:0}img{width:100%;display:block;border-radius:12px}figcaption{padding:7px 2px 0}</style>${rows}`, { waitUntil: 'load' });
    await sheetPage.p.screenshot({ path: path.join(shots.dir, 'sheet.png'), fullPage: true });
  } finally { await sheetPage.b.close(); }
}

const looks = await prepareDecks();
const shotsDir = path.join(OUT, 'shots');
fs.mkdirSync(shotsDir, { recursive: true });
const browser = await pw.chromium.launch();
try {
  for (const id of COMPANIES) {
    const info = looks[id].shell;
    for (const lang of LANGS) {
      const deck = path.join(OUT, id, 'decks', `${lang}.html`);
      const shots = lang === 'en-US' ? {
        dir: shotsDir,
        desktopOpen: path.join(shotsDir, `${id}-opening.png`),
        desktopDoc: path.join(shotsDir, `${id}-document.png`),
        phoneOpen: path.join(shotsDir, `${id}-phone.png`),
      } : null;
      await auditDeck(browser, id, lang, deck, info, shots);
    }
  }
} finally {
  await browser.close();
}
await makeSheet({ dir: shotsDir });
console.log(`shell-theirs: ${bad ? `${bad} FAIL` : 'all pass'} · sheet ${path.join(shotsDir, 'sheet.png')}`);
process.exit(bad ? 1 : 0);
