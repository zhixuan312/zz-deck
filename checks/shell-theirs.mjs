import { useEmptyDeckHome } from './deck-home.mjs';
useEmptyDeckHome();
// shell-theirs: every company's opening page, document page, phone column and slides wear their colours,
// with no blue of our look drawn, every word at its contrast, and the opening logo at its cover height and plate.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as pw from '@playwright/test';
import { fontArgsFor, attachCompanyFonts } from './company-fonts.mjs';
import { logoMinContrast } from '../packages/deck/dist/template/media.js';
import { readZip } from '../packages/deck/dist/template/zip.js';
import { deriveShell } from '../packages/deck/dist/template/shell.js';
import { frameHash } from '../packages/deck/dist/template/load.js';
import { zip } from './samples/companies/lib/ooxml.mjs';

const ROOT = process.cwd();
const CLI = path.join(ROOT, 'packages/deck/dist/cli.js');
const SAMPLES = process.env.ZZ_SAMPLES_DIR ? path.resolve(process.env.ZZ_SAMPLES_DIR) : path.join(ROOT, 'checks/samples/companies');
const OUT = path.join(ROOT, 'out/shell-theirs');
const COMPANIES = ['brimmel', 'eskerlune', 'hadrevin', 'lumaquill', 'tarvenby', 'wrenholt'];
const LANGS = ['en-US', 'zh-CN'];
const GENERAL = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/deck/assets/templates/general/look.json'), 'utf8'));
const OUR_LIGHT = ((JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/deck/assets/family.json'), 'utf8')).light.match(/stop-color="(#[0-9a-f]{6})"/i) || [])[1] || '#e3b56d').toLowerCase();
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
  // The opening path light holds 3:1 on the opening ground, and document panels stand apart from the sheet.
  {
    const lit = hex6(sh.door?.lit?.value), dg = hex6(sh.door?.ground?.value);
    ok(lit && dg && contrast(lit, dg) + 1e-9 >= 3, `${id}: opening path light holds 3:1 on the opening ground`,
      `${sh.door?.lit?.value} on ${sh.door?.ground?.value} ${lit && dg ? contrast(lit, dg).toFixed(2) : ''}`);
  }
  {
    const d = sh.doc || {};
    const G = hex6(d.ground?.value), ink = hex6(d.ink?.value), deep = hex6(d.deep?.value), quiet = hex6(d.quiet?.value);
    const mist = hex6(d.mist?.value), whisper = hex6(d.whisper?.value);
    const panelBad = [];
    const near = (name, h, checks) => {
      if (!h || !G) { panelBad.push(`${name} missing`); return; }
      if (contrast(h, G) + 1e-9 < 1.1) panelBad.push(`${name} ${h} only ${contrast(h, G).toFixed(2)}:1 from sheet ${G}`);
      for (const [word, w] of checks) if (w && contrast(w, h) + 1e-9 < 4.5) panelBad.push(`${name} ${word} ${w} on ${h} is ${contrast(w, h).toFixed(2)}:1`);
    };
    near('note panel and slide chips', mist, [['ink', ink], ['link', deep]]);
    near('inline code', whisper, [['ink', ink], ['link', deep], ['quiet', quiet]]);
    ok(!panelBad.length, `${id}: document note panel, slide chips and inline code stand 1.1:1 from the sheet and carry their words at 4.5:1`, panelBad.join('; '));
  }
  const prov = [];
  for (const part of ['bar', 'door', 'doc']) for (const [k, v] of Object.entries(sh[part] || {})) {
    if (!v || !v.value) continue;
    if (v.from === 'read' || v.from === 'measured') continue;
    if (v.from === 'ours' && v.measure && typeof v.measure.rule === 'string' && v.measure.rule) continue;
    if (part === 'bar' && BAR_NEUTRAL.has(k)) continue;
    prov.push(`${part}.${k} has no rule in measure`);
  }
  ok(!prov.length, `${id}: every derived shell value says its rule`, prov.join(', '));
  // Bar blue: their emphasis, their ink, then their other colours from strongest contrast down (a hue before a grey); else our ink.
  const alphaOf = (v) => {
    const m = /^#[0-9a-f]{6}([0-9a-f]{2})$/i.exec(String(v || '').trim());
    return m ? parseInt(m[1], 16) / 255 : 1;
  };
  const swatches = [];
  const seenSw = new Set();
  const addSw = (name, v) => {
    if (!v || !(v.from === 'read' || v.from === 'measured') || typeof v.value !== 'string') return;
    const h = hex6(v.value);
    if (!h || alphaOf(v.value) < 0.5) return;
    const key = `${name}|${h}`;
    if (seenSw.has(key)) return;
    seenSw.add(key);
    swatches.push({ key: name, hex: h });
  };
  const m = look.material, f = look.frame || { kinds: {} };
  for (const [name, v] of Object.entries(m.colors || {})) addSw(name, v);
  for (const [kind, k] of Object.entries(f.kinds || {})) {
    if (!k) continue;
    addSw(`frame.${kind}.ground`, k.ground);
    if (k.labelAbove) addSw(`frame.${kind}.labelAbove`, k.labelAbove.color);
    if (k.number) addSw(`frame.${kind}.number`, k.number.color);
    if (k.panel) { addSw(`frame.${kind}.panel.fill`, k.panel.fill); addSw(`frame.${kind}.panel.label`, k.panel.label); addSw(`frame.${kind}.panel.value`, k.panel.value); }
    for (const shape of k.shapes || []) addSw(`frame.${kind}.shape`, shape.fill);
    for (const fixed of k.fixed || []) if (fixed.color) addSw(`frame.${kind}.fixed`, fixed.color);
    const pairs = m.textPairs?.[kind];
    if (pairs) for (const role of ['title', 'body', 'footer']) {
      addSw(`textPairs.${kind}.${role}.color`, pairs[role]?.color);
      addSw(`textPairs.${kind}.${role}.ground`, pairs[role]?.ground);
    }
  }
  const theirNamed = (names) => {
    for (const name of names) {
      const v = m.colors?.[name];
      if (!v || !(v.from === 'read' || v.from === 'measured')) continue;
      const h = hex6(v.value);
      if (h) return { key: name, hex: h };
    }
    return null;
  };
  const activeGround = hex6(sh.bar.activeGround.value), primaryInk = hex6(sh.bar.primaryInk.value);
  const holdsOnBar = (h) => activeGround && primaryInk && contrast(h, activeGround) + 1e-9 >= 4.5 && contrast(h, primaryInk) + 1e-9 >= 4.5;
  const barHolds = (h) => Math.min(contrast(h, activeGround), contrast(h, primaryInk));
  const isGrey = (h) => {
    const mm = /^#([0-9a-f]{6})$/i.exec(h || '');
    if (!mm) return true;
    const c = [0, 2, 4].map((i) => parseInt(mm[1].slice(i, i + 2), 16));
    return Math.max(...c) - Math.min(...c) <= 4;
  };
  let wanted = '#22242a';
  const tried = new Set();
  const consider = (h) => { if (!h || tried.has(h)) return false; tried.add(h); if (!holdsOnBar(h)) return false; wanted = h; return true; };
  const em = theirNamed(['emphasis', 'accent']);
  const ink = theirNamed(['ink']);
  let pickedBar = Boolean(em && consider(em.hex));
  if (!pickedBar && ink) pickedBar = consider(ink.hex);
  if (!pickedBar) {
    const others = [...swatches].filter((x) => !tried.has(x.hex))
      .sort((a, b) => (Number(isGrey(a.hex)) - Number(isGrey(b.hex))) || barHolds(b.hex) - barHolds(a.hex));
    for (const x of others) if (consider(x.hex)) { pickedBar = true; break; }
  }
  ok(holdsOnBar(wanted) && hex6(sh.bar.activeInk.value) === wanted && hex6(sh.bar.primaryGround.value) === wanted,
    `${id}: bar blue takes their ${pickedBar ? 'first colour holding 4.5:1 on the chosen and primary buttons' : 'palette falls back to our ink'}`,
    `${sh.bar.activeInk.value}/${sh.bar.primaryGround.value} want ${wanted}`);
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
  // A variant their own file places straight on a ground holds on that ground whatever a measured ratio says.
  const colourOf = (m, v) => {
    if (!v) return null;
    if (String(v).startsWith('#')) return hex6(v);
    const c = m.colors?.[v];
    return c ? hex6(c.value) : null;
  };
  const kindDirectGround = (m, k) => {
    const base = colourOf(m, k.ground?.value);
    if (!base) return null;
    const slot = k.logos?.[0]?.box;
    if (!slot || !Array.isArray(slot)) return base;
    const cx = slot[0] + slot[2] / 2, cy = slot[1] + slot[3] / 2;
    const covers = (b) => Array.isArray(b) && b.length >= 4 && cx >= b[0] && cx <= b[0] + b[2] && cy >= b[1] && cy <= b[1] + b[3];
    let picture = false;
    for (const p of k.pictures || []) if (covers(p.box?.box)) { picture = true; break; }
    let g = base, panel = false;
    for (const sh of k.shapes || []) {
      if (!covers(sh.rect?.box)) continue;
      if (sh.arc) return null;
      const f = colourOf(m, sh.fill?.value);
      if (!f) return null;
      g = f;
      panel = true;
    }
    if (picture && !panel) return null;
    return g;
  };
  const directOnGround = (key, on) => {
    const entry = logos[key];
    if (!entry || entry.from !== 'read') return false;
    for (const k of Object.values(look.frame?.kinds || {})) {
      if (!k?.logos?.length) continue;
      const kg = colourOf(look.material, k.ground?.value);
      if (!kg || kg !== on) continue;
      const lg = kindDirectGround(look.material, k);
      if (!lg || lg !== on) continue;
      if ((lum(lg) < 0.3 ? 'dark' : 'light') === key) return true;
    }
    return false;
  };
  const onDark = lum(ground) < 0.3;
  const lightHolds = directOnGround('light', ground) || (ls !== null && ls >= 1.25);
  const darkHolds = directOnGround('dark', ground) || (ds !== null && ds >= 1.25);
  let expectedVariant = onDark ? 'dark' : 'light';
  if (lightHolds || darkHolds) {
    if (onDark) { if (!darkHolds && lightHolds) expectedVariant = 'light'; }
    else { if (!lightHolds && darkHolds) expectedVariant = 'dark'; }
  } else {
    // With a plate, the variant is the one that holds on the plate's ground.
    const lps = score(logos.light, plateGround), dps = score(logos.dark, plateGround);
    const lPlateHolds = directOnGround('light', plateGround) || (lps !== null && lps >= 1.25);
    const dPlateHolds = directOnGround('dark', plateGround) || (dps !== null && dps >= 1.25);
    if (lPlateHolds && !dPlateHolds) expectedVariant = 'light';
    else if (dPlateHolds && !lPlateHolds) expectedVariant = 'dark';
    else if (lPlateHolds && dPlateHolds) expectedVariant = (dps ?? 0) > (lps ?? 0) ? 'dark' : 'light';
    else expectedVariant = (dps ?? -1) > (lps ?? -1) ? 'dark' : 'light';
  }
  const expectedPlate = !(lightHolds || darkHolds);
  const coverH = Number(look.frame.kinds.cover.logos?.[0]?.box?.[3] ?? 32);
  const expectedHeight = Math.min(coverH, 72);
  const sameLogos = JSON.stringify(logos.light.value) === JSON.stringify(logos.dark.value);
  // Expected phone reading-card logo per kind: the card's ground is the kind's ground, and the opening page's rule chooses
  // the variant that holds there, or a plate on the opening page's plate ground when neither holds.
  const doorPlateGround = colourOf(look.material, look.material.shell?.door?.plateGround?.value) ?? plateGround;
  const readingLogos = {};
  for (const [kind, k] of Object.entries(look.frame?.kinds || {})) {
    if (!k?.logos?.length) continue;
    const groundK = colourOf(look.material, k.ground?.value);
    if (!groundK) continue;
    const ls = score(logos.light, groundK), ds = score(logos.dark, groundK);
    if (sameLogos) {
      const holds = directOnGround('light', groundK) || directOnGround('dark', groundK) || (ls !== null && ls >= 1.25);
      readingLogos[kind] = { ground: groundK, variant: 'single', plate: !holds, plateGround: doorPlateGround };
      continue;
    }
    const lHolds = directOnGround('light', groundK) || (ls !== null && ls >= 1.25);
    const dHolds = directOnGround('dark', groundK) || (ds !== null && ds >= 1.25);
    if (lHolds || dHolds) {
      const onDarkK = lum(groundK) < 0.3;
      let variant = onDarkK ? 'dark' : 'light';
      if (onDarkK) { if (!dHolds && lHolds) variant = 'light'; }
      else if (!lHolds && dHolds) variant = 'dark';
      readingLogos[kind] = { ground: groundK, variant, plate: false, plateGround: doorPlateGround };
    } else {
      const lps = score(logos.light, doorPlateGround), dps = score(logos.dark, doorPlateGround);
      const lPH = directOnGround('light', doorPlateGround) || (lps !== null && lps >= 1.25);
      const dPH = directOnGround('dark', doorPlateGround) || (dps !== null && dps >= 1.25);
      let variant;
      if (lPH && !dPH) variant = 'light';
      else if (dPH && !lPH) variant = 'dark';
      else if (lPH && dPH) variant = (dps ?? 0) > (lps ?? 0) ? 'dark' : 'light';
      else variant = (dps ?? -1) > (lps ?? -1) ? 'dark' : 'light';
      readingLogos[kind] = { ground: groundK, variant, plate: true, plateGround: doorPlateGround };
    }
  }
  // Whether the logo variant drawn on a phone card actually holds on the ground measured under it (or its plate ground).
  const holdsDrawn = (variant, on) => {
    if (!on) return false;
    if (sameLogos) return directOnGround('light', on) || directOnGround('dark', on) || ((score(logos.light, on) ?? -1) >= 1.25);
    if (variant === 'light' || variant === 'dark') return directOnGround(variant, on) || ((score(logos[variant], on) ?? -1) >= 1.25);
    return false;
  };
  // Fixed words on a phone card: a pair that already stands on their page on the card's own ground keeps its read colour;
  // words standing on another ground on the slide take exactly the card's lede colour.
  const slotGround = (k, box) => {
    const base = colourOf(look.material, k.ground?.value) ?? '#FFFFFF';
    let groundHex = base;
    if (!Array.isArray(box) || box.length < 4) return groundHex;
    const cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2;
    for (const sh of k.shapes || []) {
      if (sh.arc) continue;
      const b = sh.rect?.box;
      if (!Array.isArray(b) || b.length < 4) continue;
      if (cx >= b[0] && cx <= b[0] + b[2] && cy >= b[1] && cy <= b[1] + b[3] && sh.fill?.value !== 'transparent') {
        const f = colourOf(look.material, sh.fill?.value);
        if (f) groundHex = f;
      }
    }
    return groundHex;
  };
  const pairColourHex = (kind, groundHex) => {
    const pair = look.material.textPairs?.[kind] ?? look.material.textPairs?.cover;
    const rows = ['footer', 'body', 'title'].map((role) => {
      const p = pair?.[role];
      return p ? { c: colourOf(look.material, p.color?.value), g: colourOf(look.material, p.ground?.value) } : null;
    }).filter(Boolean);
    const exact = rows.filter((x) => x.g && x.g.toUpperCase() === groundHex.toUpperCase());
    const pool = exact.length ? exact : rows;
    let best = pool[0], bestC = -1;
    for (const x of pool) {
      const c = x.c ? contrast(x.c, groundHex) : 0;
      if (c > bestC) { bestC = c; best = x; }
    }
    return best?.c ?? null;
  };
  const fixedExpected = (cls, above) => {
    if (above) {
      const c = look.frame?.kinds?.cover?.labelAbove?.color?.value;
      return c ? colourOf(look.material, c) : null;
    }
    const cm = /(?:^|\s)tpl-fixed-([a-z]+)-(\d+)(?:\s|$)/.exec(cls || '');
    if (!cm) return null;
    const fkName = cm[1], idx = Number(cm[2]);
    const k = look.frame?.kinds?.[fkName], item = k?.fixed?.[idx];
    if (!item || !item.color) return null;
    const g = colourOf(look.material, k.ground?.value);
    if (!g) return null;
    const slideG = slotGround(k, item.box?.box);
    if (slideG.toUpperCase() === g.toUpperCase()) return colourOf(look.material, item.color.value);
    return pairColourHex(fkName, g);
  };
  // Footer words the look read for a page: like the fixed words they keep the colour they have on the slide where they
  // already stand on the card's own ground, and otherwise take the card's lede colour.
  const labelExpected = (kind) => {
    const k = look.frame?.kinds?.[kind];
    if (!k || !k.label?.text?.value?.trim()) return null;
    const pair = look.material.textPairs?.[kind] ?? look.material.textPairs?.cover;
    const g = colourOf(look.material, k.ground?.value);
    if (!g || !pair) return null;
    const readHex = colourOf(look.material, kind === 'cover' && pair.footer?.color?.from === 'ours' ? pair.title?.color?.value : pair.footer?.color?.value);
    if (!readHex) return null;
    const slideG = slotGround(k, k.label?.box);
    return slideG.toUpperCase() === g.toUpperCase() ? readHex : pairColourHex(kind, g);
  };
  const sectionPageTheirs = look.frame?.kinds?.section?.title?.from === 'read' || (look.frame?.slides?.panels ?? []).some((p) => p.kind === 'section');
  const sectionNumberExpected = Boolean(look.frame?.kinds?.section?.number) || !sectionPageTheirs;
  return { ground, plateGround, onDark, expectedVariant, expectedPlate, expectedHeight, sameLogos, readingLogos, holdsDrawn, fixedExpected, labelExpected, sectionNumberExpected,
    lit: hex6(sh.door?.lit?.value), cornerFactor: Number(look.material.parts?.cornerFactor?.value ?? 1),
    titleWeight: Number(look.material.parts?.title?.weight?.value ?? 400) };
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
    looks[id] = { dir, template, sampleHtml: path.join(template, 'sample.html'), look, shell: shellChecks(id, look, template) };
    for (const lang of LANGS) {
      const deck = path.join(OUT, id, 'decks', `${lang}.html`);
      must(['deck', 'build', path.join(ROOT, 'checks/samples/sample-set', lang, 'slides.html'),
        '--doc', path.join(ROOT, 'checks/samples/sample-set', lang, 'article.md'),
        '--lang', lang, '--template', template, '--out', deck]);
    }
    if (id === 'brimmel') {
      // Brimmel's four part-* chapter slides put the logo straight on Butter; without them the look still does.
      const full = fs.readFileSync(path.join(ROOT, 'checks/samples/sample-set', 'en-US', 'slides.html'), 'utf8');
      const without = full.replace(/<section\b[^>]*\bdata-slide-id="part-[^"]*"[^>]*>[\s\S]*?<\/section>\s*/g, '');
      const before = (full.match(/data-slide-id="part-/g) || []).length;
      const after = (without.match(/data-slide-id="part-/g) || []).length;
      if (before !== 4 || after !== 0) throw new Error(`brimmel without part slides: expected to remove 4, removed ${before - after}`);
      const slidesFile = path.join(OUT, id, 'decks', 'en-US-no-parts.slides.html');
      fs.writeFileSync(slidesFile, without);
      const deck = path.join(OUT, id, 'decks', 'en-US-no-parts.html');
      must(['deck', 'build', slidesFile,
        '--doc', path.join(ROOT, 'checks/samples/sample-set', 'en-US', 'article.md'),
        '--lang', 'en-US', '--template', template, '--out', deck]);
      looks[id].noPartsDeck = deck;
    }
  }
  return looks;
}

// Fictional cases for faults the six samples do not reach: a dark theme whose bar blue must hold, a plate
// whose logo variant must hold on the plate ground, a logo over a picture or under a gradient shape getting a
// plate, a cover ground carrying two colours both over 4.5:1, and a one-colour cover ground that must fall
// through to the next ground where two distinct colours hold.
async function prepareProbes(looks) {
  const root = path.join(OUT, 'probes');
  fs.mkdirSync(root, { recursive: true });
  // 1. Dark theme: dk1=FFFFFF, lt1=10141C, accent1=FFB020 on the Hadrevin file.
  {
    const dir = path.join(root, 'dark-theme');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const src = path.join(SAMPLES, 'hadrevin', 'hadrevin-template.pptx');
    const { entries, names } = readZip(fs.readFileSync(src));
    let theme = entries.get('ppt/theme/theme1.xml').toString('utf8');
    theme = theme.replace(/(<a:dk1><a:srgbClr val=")[0-9A-Fa-f]{6}(")/, '$1FFFFFF$2')
      .replace(/(<a:lt1><a:srgbClr val=")[0-9A-Fa-f]{6}(")/, '$110141C$2')
      .replace(/(<a:accent1><a:srgbClr val=")[0-9A-Fa-f]{6}(")/, '$1FFB020$2');
    entries.set('ppt/theme/theme1.xml', Buffer.from(theme, 'utf8'));
    const parts = {};
    for (const n of names) parts[n] = entries.get(n);
    const pptx = path.join(dir, 'dark-theme.pptx');
    fs.writeFileSync(pptx, zip(parts));
    const template = path.join(dir, 'template');
    must(['template', 'read', pptx, '--out', template]);
    const look = JSON.parse(fs.readFileSync(path.join(template, 'look.json'), 'utf8'));
    const info = shellChecks('probe dark theme', look, template);
    const checked = cli(['template', 'check', template]);
    ok(!/material\.contrast bar active on ground|bar primary on ground/.test(checked.out),
      'probe dark theme: template check does not refuse the bar blue on a dark theme', checked.out.slice(0, 300));
    const bar = look.material.shell.bar;
    ok(contrast(hex6(bar.activeInk.value), hex6(bar.activeGround.value)) + 1e-9 >= 4.5
      && contrast(hex6(bar.primaryGround.value), hex6(bar.primaryInk.value)) + 1e-9 >= 4.5,
      'probe dark theme: bar blue holds 4.5:1 on both the chosen and primary button grounds', JSON.stringify(bar.activeInk));
  }
  const logoProbes = [];
  // 2. Plate: the Tarvenby look with two SVG logos whose wordmarks differ on the white plate ground.
  {
    const dir = path.join(root, 'plate-logo');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const template = path.join(dir, 'template');
    fs.cpSync(looks.tarvenby.template, template, { recursive: true });
    const lookFile = path.join(template, 'look.json');
    const look = JSON.parse(fs.readFileSync(lookFile, 'utf8'));
    const svg = (word) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 80"><rect width="80" height="80" fill="#1A2B40"/><path d="M104 24h112v32H104z" fill="${word}"/></svg>\n`;
    const picDir = path.join(template, 'pictures');
    fs.mkdirSync(picDir, { recursive: true });
    const old = new Set([look.material.logos.light?.value?.file, look.material.logos.dark?.value?.file].filter(Boolean));
    const lightFile = 'pictures/logo-light.svg', darkFile = 'pictures/logo-dark.svg';
    fs.writeFileSync(path.join(template, lightFile), svg('#0E1F33'));
    fs.writeFileSync(path.join(template, darkFile), svg('#FFFFFF'));
    look.material.logos.light = { value: { kind: 'img', file: lightFile }, from: 'given' };
    look.material.logos.dark = { value: { kind: 'img', file: darkFile }, from: 'given' };
    look.source.fingerprint = {};
    look.source.sealed = { by: '', at: '' };
    for (const f of old) if (f !== lightFile && f !== darkFile) {
      if (!Object.values(look.frame?.kinds || {}).some((k) => (k.pictures || []).some((p) => p.file?.value === f))) fs.rmSync(path.join(template, f), { force: true });
    }
    fs.writeFileSync(lookFile, JSON.stringify(look, null, 2) + '\n');
    must(['template', 'seal', template, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
    const checked = must(['template', 'check', template]);
    if (!/passes check/.test(checked)) throw new Error(`probe plate: template check did not pass\n${checked}`);
    const info = shellChecks('probe plate', look, template);
    ok(info.expectedPlate && info.expectedVariant === 'light',
      'probe plate: dark opening ground needs a plate and its white ground shows the light variant', JSON.stringify(info));
    const deck = path.join(dir, 'en-US.html');
    must(['deck', 'build', path.join(ROOT, 'checks/samples/sample-set', 'en-US', 'slides.html'),
      '--doc', path.join(ROOT, 'checks/samples/sample-set', 'en-US', 'article.md'),
      '--lang', 'en-US', '--template', template, '--out', deck]);
    logoProbes.push({ id: 'probe plate', deck, info });
  }
  // 3. Picture over the cover logo: a full-bleed light picture sits over the slot with no shape over it; the ink logo
  //    must not be counted as direct on the ink ground, so it gets a plate and stays visible.
  {
    const dir = path.join(root, 'picture-logo');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const template = path.join(dir, 'template');
    fs.cpSync(looks.tarvenby.template, template, { recursive: true });
    const lookFile = path.join(template, 'look.json');
    const look = JSON.parse(fs.readFileSync(lookFile, 'utf8'));
    const ink = String(look.material.colors.ink?.value || '#0E1F33');
    const picDir = path.join(template, 'pictures');
    fs.mkdirSync(picDir, { recursive: true });
    const logoFile = 'pictures/logo-ink.svg';
    const picFile = 'pictures/light-picture.svg';
    fs.writeFileSync(path.join(template, logoFile), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 80"><rect width="240" height="80" fill="${ink}"/></svg>\n`);
    fs.writeFileSync(path.join(template, picFile), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 810"><rect width="1440" height="810" fill="#FFFFFF"/></svg>\n');
    look.material.logos.light = { value: { kind: 'img', file: logoFile }, from: 'read' };
    look.material.logos.dark = { value: { kind: 'img', file: logoFile }, from: 'read' };
    const cover = look.frame.kinds.cover;
    cover.pictures = [{ file: { value: picFile, from: 'read' }, box: { box: [0, 0, 1440, 810], from: 'read' } }];
    cover.shapes = [];
    for (const kind of ['closing', 'dark', 'section']) look.frame.kinds[kind].logos = [];
    look.frame.kinds.section.ground = { value: 'ink', from: 'read' };
    look.frame.kinds.content.ground = { value: 'white', from: 'read' };
    look.source.frameHash = frameHash(look.frame);
    look.source.fingerprint = {};
    look.source.sealed = { by: '', at: '' };
    fs.writeFileSync(lookFile, JSON.stringify(look, null, 2) + '\n');
    must(['template', 'seal', template, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
    const checked = must(['template', 'check', template]);
    if (!/passes check/.test(checked)) throw new Error(`probe picture logo: template check did not pass\n${checked}`);
    const info = shellChecks('probe picture logo', look, template);
    ok(hex6(info.ground) === '#0e1f33', 'probe picture logo: opening ground is ink', info.ground);
    ok(info.expectedPlate, 'probe picture logo: a logo over a picture is not counted as direct and gets a plate', JSON.stringify(info));
    const deck = path.join(dir, 'en-US.html');
    must(['deck', 'build', path.join(ROOT, 'checks/samples/sample-set', 'en-US', 'slides.html'),
      '--doc', path.join(ROOT, 'checks/samples/sample-set', 'en-US', 'article.md'),
      '--lang', 'en-US', '--template', template, '--out', deck]);
    logoProbes.push({ id: 'probe picture logo', deck, info });
  }
  // 4. Gradient shape over the cover logo: an arc shape (drawn as a conic gradient) covers the slot; no direct placement.
  {
    const dir = path.join(root, 'gradient-logo');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const template = path.join(dir, 'template');
    fs.cpSync(looks.tarvenby.template, template, { recursive: true });
    const lookFile = path.join(template, 'look.json');
    const look = JSON.parse(fs.readFileSync(lookFile, 'utf8'));
    const ink = String(look.material.colors.ink?.value || '#0E1F33');
    const picDir = path.join(template, 'pictures');
    fs.mkdirSync(picDir, { recursive: true });
    const logoFile = 'pictures/logo-ink.svg';
    fs.writeFileSync(path.join(template, logoFile), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 80"><rect width="240" height="80" fill="${ink}"/></svg>\n`);
    look.material.logos.light = { value: { kind: 'img', file: logoFile }, from: 'read' };
    look.material.logos.dark = { value: { kind: 'img', file: logoFile }, from: 'read' };
    const cover = look.frame.kinds.cover;
    cover.pictures = [];
    cover.shapes = [{
      rect: { box: [0, 0, 300, 200], from: 'read' },
      fill: { value: 'accent', from: 'read' },
      arc: { from: { value: 0, from: 'read' }, to: { value: 180, from: 'read' }, weight: { value: 8, from: 'read' } },
    }];
    for (const kind of ['closing', 'dark', 'section']) look.frame.kinds[kind].logos = [];
    look.frame.kinds.section.ground = { value: 'ink', from: 'read' };
    look.frame.kinds.content.ground = { value: 'white', from: 'read' };
    look.source.frameHash = frameHash(look.frame);
    look.source.fingerprint = {};
    look.source.sealed = { by: '', at: '' };
    fs.writeFileSync(lookFile, JSON.stringify(look, null, 2) + '\n');
    must(['template', 'seal', template, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
    const checked = must(['template', 'check', template]);
    if (!/passes check/.test(checked)) throw new Error(`probe gradient logo: template check did not pass\n${checked}`);
    const info = shellChecks('probe gradient logo', look, template);
    ok(hex6(info.ground) === '#0e1f33', 'probe gradient logo: opening ground is ink', info.ground);
    ok(info.expectedPlate, 'probe gradient logo: a logo under a gradient shape is not counted as direct and gets a plate', JSON.stringify(info));
    const deck = path.join(dir, 'en-US.html');
    must(['deck', 'build', path.join(ROOT, 'checks/samples/sample-set', 'en-US', 'slides.html'),
      '--doc', path.join(ROOT, 'checks/samples/sample-set', 'en-US', 'article.md'),
      '--lang', 'en-US', '--template', template, '--out', deck]);
    logoProbes.push({ id: 'probe gradient logo', deck, info });
  }
  // 5. Opening ground: cover ground #FFFFFF carries ink #111111 and deep #0A2A66, both over 4.5:1; section is #3A6AD0.
  {
    const mat = JSON.parse(JSON.stringify(GENERAL.material));
    const frame = JSON.parse(JSON.stringify(GENERAL.frame));
    mat.colors.ink = { value: '#111111', from: 'read' };
    mat.colors.deep = { value: '#0A2A66', from: 'read' };
    mat.colors.accent = { value: '#3A6AD0', from: 'read' };
    mat.colors.white = { value: '#FFFFFF', from: 'read' };
    frame.kinds.cover.ground = { value: 'white', from: 'read' };
    frame.kinds.section.ground = { value: 'accent', from: 'read' };
    const sh = deriveShell(mat, frame);
    ok(hex6(sh.door.ground.value) === '#ffffff',
      'probe opening ground: the cover ground is chosen when two colours both hold 4.5:1 and 3:1', `${sh.door.ground.value}`);
  }
  // 6. One-colour cover: cover ground #B4B4B4 has only ink #111111 holding 4.5:1 (deep #646464 holds 2.85:1);
  //    the next ground, section #B9B9B9, has ink #111111 at 9.62:1 and deep #646464 at 3.02:1.
  {
    const mat = JSON.parse(JSON.stringify(GENERAL.material));
    const frame = JSON.parse(JSON.stringify(GENERAL.frame));
    mat.colors.ink = { value: '#111111', from: 'read' };
    mat.colors.deep = { value: '#646464', from: 'read' };
    frame.kinds.cover.ground = { value: '#B4B4B4', from: 'read' };
    frame.kinds.section.ground = { value: '#B9B9B9', from: 'read' };
    const sh = deriveShell(mat, frame);
    ok(hex6(sh.door.ground.value) === '#b9b9b9',
      'probe opening ground: one colour holding on the cover falls through to the section ground where two hold', `${sh.door.ground.value}`);
  }
  return logoProbes;
}

async function auditOpeningLogo(browser, probe) {
  if (!probe) return;
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('file://' + path.resolve(probe.deck));
  await page.evaluate(() => window.deck && window.deck.ready);
  await page.waitForTimeout(200);
  await page.evaluate(() => Promise.all([...document.querySelectorAll('#door .product-sign img')].map((im) => im.decode ? im.decode().catch(() => {}) : Promise.resolve())));
  await page.waitForTimeout(450);
  const logo = await page.evaluate(() => {
    const sign = document.querySelector('#door .product-sign');
    if (!sign) return null;
    const sr = sign.getBoundingClientRect();
    const imgs = [...sign.querySelectorAll('img')].map((im) => {
      const r = im.getBoundingClientRect();
      const wrap = im.closest('.tpl-sign-light,.tpl-sign-dark');
      return { w: r.width, h: r.height, variant: wrap ? (wrap.classList.contains('tpl-sign-dark') ? 'dark' : 'light') : 'single',
        gaps: { left: r.left - sr.left, top: r.top - sr.top, right: sr.right - r.right, bottom: sr.bottom - r.bottom } };
    }).filter((x) => x.w > 0 && x.h > 0);
    const bg = getComputedStyle(sign).backgroundColor;
    return { plate: sign.classList.contains('plate'), bg, bgAlpha: bg.startsWith('rgba') ? Number(bg.split(',').pop().replace(')', '').trim()) : 1, imgs,
      ground: getComputedStyle(document.querySelector('#door')).backgroundColor };
  });
  ok(logo && logo.imgs.length === 1, `${probe.id}: opening page draws one visible logo`, JSON.stringify(logo));
  if (logo) ok(hex6(logo.ground) === probe.info.ground, `${probe.id}: opening page ground is the look's opening ground`, `${logo.ground} want ${probe.info.ground}`);
  if (logo && logo.imgs.length === 1) {
    const img = logo.imgs[0];
    ok(logo.plate === probe.info.expectedPlate, `${probe.id}: plate is ${probe.info.expectedPlate ? 'shown when neither variant holds' : 'absent when a variant holds'}`, `got ${logo.plate}`);
    if (!probe.info.sameLogos) ok(img.variant === probe.info.expectedVariant, `${probe.id}: opening logo shows the ${probe.info.expectedVariant} variant for its ground`, `got ${img.variant} want ${probe.info.expectedVariant}`);
    if (logo.plate) {
      ok(logo.bgAlpha > 0.9, `${probe.id}: plate has its ground`, logo.bg);
      const pad = img.h / 4;
      ok(Object.values(img.gaps).every((g) => g + 0.75 >= pad), `${probe.id}: plate keeps a quarter of the logo height free on every side`,
        `need ${pad.toFixed(1)}: ${JSON.stringify(img.gaps)}`);
    } else {
      ok(logo.bgAlpha === 0, `${probe.id}: logo plate is transparent when not needed`, logo.bg);
    }
  }
  ok(errors.length === 0, `${probe.id}: no script error`, errors.join('; '));
  await page.close();
}

async function lightColours(page, sel) {
  return page.evaluate((sel) => {
    const svg = document.querySelector(sel);
    if (!svg) return null;
    const stops = [...svg.querySelectorAll('stop')].map((s) => getComputedStyle(s).stopColor);
    const direct = [];
    for (const el of svg.querySelectorAll('circle,ellipse,path,rect,line,polygon,use')) {
      const cs = getComputedStyle(el);
      for (const v of [cs.fill, cs.stroke]) if (v && v !== 'none' && v !== '' && !/^url\(/i.test(v)) direct.push(v);
    }
    return { stops: [...new Set(stops)], direct: [...new Set(direct)] };
  }, sel);
}

async function titleState(page) {
  return page.evaluate(() => {
    const h1 = document.querySelector('#door h1');
    if (!h1) return null;
    const cover = document.querySelector('#stage .slide .cover>h1, #stage .slide .cover h1');
    const split = (el) => {
      const parts = [], buf = [];
      for (const n of el.childNodes) {
        if (n.nodeType === 1 && n.tagName === 'BR') { parts.push(buf.join('')); buf.length = 0; }
        else buf.push(n.textContent || '');
      }
      parts.push(buf.join(''));
      return parts.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    };
    const rangeRects = (el, node) => {
      const r = document.createRange();
      if (node) r.selectNodeContents(node); else r.selectNodeContents(el);
      return [...r.getClientRects()].filter((b) => b.width > 0 && b.height > 0);
    };
    const lineCount = (el) => new Set(rangeRects(el).map((b) => Math.round(b.top))).size;
    const coverLines = cover ? split(cover) : [];
    const before = h1.innerHTML;
    h1.textContent = h1.textContent.replace(/\s+/g, ' ').trim();
    const plainLines = lineCount(h1);
    let expected = false;
    if (plainLines > 1 && coverLines.length > 1) {
      h1.replaceChildren(...coverLines.flatMap((p, i) => {
        const t = document.createTextNode(p);
        return i < coverLines.length - 1 ? [t, document.createElement('br')] : [t];
      }));
      expected = coverLines.every((p, i) => {
        const node = h1.childNodes[i * 2];
        if (!node || node.nodeType !== 3) return false;
        const rects = rangeRects(h1, node);
        if (!rects.length) return true;
        return new Set(rects.map((b) => Math.round(b.top))).size === 1 && rects.every((b) => b.width <= h1.clientWidth + 0.5);
      });
    }
    h1.innerHTML = before;
    const lines = split(h1), br = h1.querySelectorAll('br').length;
    const tops = new Set(rangeRects(h1).map((b) => Math.round(b.top))).size;
    const man = JSON.parse(document.getElementById('deck-manifest').textContent);
    return { lines, coverLines, br, lineCount: tops, plainLines, expected, name: man.name, docTitle: document.title,
      text: h1.textContent.replace(/\s+/g, ' ').trim() };
  });
}

function titleChecks(tag, st, where) {
  const nameNorm = st ? String(st.name || '').replace(/\s+/g, ' ').trim() : '';
  ok(Boolean(st) && st.text === nameNorm, `${tag}: ${where} title keeps the page's title words`, st ? JSON.stringify({ got: st.text, want: nameNorm }) : 'no title');
  ok(Boolean(st) && st.docTitle === st.name, `${tag}: ${where} page title stays the document's name`, st ? JSON.stringify({ docTitle: st.docTitle, name: st.name }) : 'no title');
  if (!st) return;
  if (st.expected) {
    ok(st.br > 0 && st.lines.join('|') === st.coverLines.join('|') && st.lineCount === st.lines.length,
      `${tag}: ${where} title breaks where the cover breaks, each part on one line`, JSON.stringify({ lines: st.lines, coverLines: st.coverLines, br: st.br, lineCount: st.lineCount }));
  } else {
    ok(st.br === 0 && (st.plainLines !== 1 || st.lineCount === 1),
      `${tag}: ${where} title stays balanced as before when the cover break cannot be used`, JSON.stringify({ lines: st.lines, br: st.br, plainLines: st.plainLines, lineCount: st.lineCount }));
  }
}

async function radiiOf(page, specs) {
  return page.evaluate((specs) => {
    const out = {};
    for (const [name, sel] of specs) {
      const el = document.querySelector(sel);
      if (!el) { out[name] = null; continue; }
      const cs = getComputedStyle(el);
      out[name] = { tl: cs.borderTopLeftRadius, tr: cs.borderTopRightRadius, br: cs.borderBottomRightRadius, bl: cs.borderBottomLeftRadius };
    }
    return out;
  }, specs);
}

async function docPanels(page) {
  return page.evaluate(() => {
    const parse = (s) => {
      if (!s) return null;
      const t = String(s).trim();
      let m = /^#([0-9a-f]{6})/i.exec(t);
      if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16), 1];
      m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+)(%?))?\s*\)/i.exec(t);
      if (!m) return null;
      const a = m[4] === undefined ? 1 : Number(m[4]) / (m[5] === '%' ? 100 : 1);
      return [+m[1], +m[2], +m[3], a];
    };
    const toHex = (c) => c ? '#' + c.slice(0, 3).map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('') : null;
    const lum = (c) => {
      const a = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
    };
    const con = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const comp = (fg, bg) => { const a = fg[3] ?? 1; return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1]; };
    const effBg = (el) => {
      const layers = [];
      for (let p = el; p; p = p.parentElement) {
        const c = parse(getComputedStyle(p).backgroundColor);
        if (c && c[3] > 0) layers.push(c);
        if (c && c[3] >= 0.999) break;
      }
      let bg = [255, 255, 255, 1];
      for (let i = layers.length - 1; i >= 0; i--) bg = comp(layers[i], bg);
      return bg;
    };
    const word = (fgStr, bg) => { const fg = parse(fgStr); if (!fg) return null; const c = comp(fg, bg); return { fg: toHex(c), ratio: con(c, bg) }; };
    const sheet = effBg(document.getElementById('doc'));
    const out = { sheet: toHex(sheet) };
    const callout = document.querySelector('#doc .callout');
    if (callout) {
      const bg = effBg(callout), cs = getComputedStyle(callout), before = getComputedStyle(callout, '::before');
      out.callout = { bg: toHex(bg), sep: con(bg, sheet), words: [{ what: 'body', ...word(cs.color, bg) }] };
      if (before && before.content !== 'none' && before.content !== 'normal') out.callout.words.push({ what: 'label', ...word(before.color, bg) });
    }
    const cite = document.querySelector('#doc .cite');
    if (cite) {
      const bg = effBg(cite), cs = cite.querySelector('a') ? getComputedStyle(cite.querySelector('a')) : getComputedStyle(cite);
      out.cite = { bg: toHex(bg), sep: con(bg, sheet), ...word(cs.color, bg) };
    }
    const p = document.querySelector('#doc .sec-body p') || document.querySelector('#doc .sec p');
    if (p) {
      const code = document.createElement('code'); code.textContent = 'x'; p.append(code);
      const bg = effBg(code), cs = getComputedStyle(code);
      out.code = { bg: toHex(bg), sep: con(bg, sheet), ...word(cs.color, bg) };
      code.remove();
    }
    const chipOnFigure = document.querySelector('#doc .doc-fig .cite');
    if (chipOnFigure) {
      const bg = effBg(chipOnFigure), fig = effBg(chipOnFigure.closest('.doc-fig'));
      out.chipOnFigure = { bg: toHex(bg), fig: toHex(fig), sep: con(bg, fig) };
    }
    return out;
  });
}

async function docFigureMark(page) {
  return page.evaluate(() => {
    const parse = (s) => {
      const t = String(s || '').trim();
      let m = /^#([0-9a-f]{6})/i.exec(t);
      if (m) return '#' + m[1].toLowerCase();
      m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(t);
      return m ? '#' + [m[1], m[2], m[3]].map((x) => Math.max(0, Math.min(255, Math.round(+x))).toString(16).padStart(2, '0')).join('') : null;
    };
    const cs = getComputedStyle(document.documentElement);
    const resolve = (v) => {
      let s = String(v || '').trim();
      for (let i = 0; i < 6; i++) {
        const m = /^var\(\s*(--[\w-]+)\s*\)$/.exec(s);
        if (!m) break;
        s = (cs.getPropertyValue(m[1]) || '').trim();
      }
      return parse(s);
    };
    const mark = resolve(cs.getPropertyValue('--fig-mark') || cs.getPropertyValue('--fig-main'));
    const fig = document.querySelector('#doc .doc-fig');
    if (!fig) return null;
    const ground = parse(getComputedStyle(fig).backgroundColor);
    const markEl = fig.querySelector('.deep, .ln.on, .edge.on, .tip.on, .box.on');
    let actual = null;
    if (markEl) { const mcs = getComputedStyle(markEl); actual = parse(mcs.fill !== 'none' ? mcs.fill : mcs.stroke); }
    const docEl = document.getElementById('doc');
    const fallback = parse(getComputedStyle(docEl).getPropertyValue('--doc-deep'));
    return { mark, ground, actual, fallback, found: Boolean(markEl) };
  });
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
    const sr = sign.getBoundingClientRect();
    const imgs = [...sign.querySelectorAll('img')].map((im) => {
      const r = im.getBoundingClientRect();
      const wrap = im.closest('.tpl-sign-light,.tpl-sign-dark');
      return { w: r.width, h: r.height, variant: wrap ? (wrap.classList.contains('tpl-sign-dark') ? 'dark' : 'light') : 'single',
        gaps: { left: r.left - sr.left, top: r.top - sr.top, right: sr.right - r.right, bottom: sr.bottom - r.bottom } };
    }).filter((x) => x.w > 0 && x.h > 0);
    const bg = getComputedStyle(sign).backgroundColor;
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
      const pad = img.h / 4;
      ok(Object.values(img.gaps).every((g) => g + 0.75 >= pad), `${tag}: logo plate keeps at least a quarter of the logo height free on every side`,
        `need ${pad.toFixed(1)}px: ${JSON.stringify(Object.fromEntries(Object.entries(img.gaps).map(([k, v]) => [k, +v.toFixed(1)])))}`);
    } else {
      ok(logo.bgAlpha === 0, `${tag}: logo plate is transparent when not needed`, logo.bg);
    }
  }
  if (shots && lang === 'en-US' && logo) {
    // opening desktop screenshot taken later after we set view; take now.
    await page.screenshot({ path: shots.desktopOpen });
  }
  // A5/A6/A3 on the opening page at a wide window.
  titleChecks(tag, await titleState(page), 'opening');
  {
    const doorLight = await lightColours(page, '#door .path em svg');
    const bad = [];
    if (!doorLight || !doorLight.stops.length) bad.push('no light stops');
    else for (const c of [...doorLight.stops, ...doorLight.direct]) if (hex6(c) !== info.lit) bad.push(`${c} want ${info.lit}`);
    ok(!bad.length, `${tag}: opening path light takes the look's lit colour, core and glow alike`, bad.slice(0, 5).join('; '));
  }
  {
    const doorRadii = await radiiOf(page, [['productSign', '#door .product-sign'], ['way', '#door .way'], ['pathPiece', '#door .path i']]);
    const zero = (r) => r && ['tl', 'tr', 'br', 'bl'].every((k) => parseFloat(r[k]) === 0);
    const round = (r) => r && ['tl', 'tr', 'br', 'bl'].every((k) => parseFloat(r[k]) > 0);
    const square = info.cornerFactor === 0, bad = [];
    for (const [name, r] of Object.entries(doorRadii)) {
      if (!r) continue;
      if (name === 'way') { if (!round(r)) bad.push(`${name} ${JSON.stringify(r)}`); continue; }
      if (square ? !zero(r) : !round(r)) bad.push(`${name} ${JSON.stringify(r)}`);
    }
    ok(!bad.length, `${tag}: opening page takes the look's ${square ? 'square' : 'rounded'} corners while its buttons keep theirs`, bad.join('; '));
  }
  // Document view.
  await page.evaluate(() => window.deck.open('#/doc'));
  await page.waitForTimeout(350);
  const docAudit = await audit(page, ['#doc', '#side', '#bar'], { skipTheirs: false });
  ok(!docAudit.badColors.length, `${tag}: document page draws no blue of our look`, docAudit.badColors.join('; '));
  ok(!docAudit.low.length, `${tag}: document page words hold contrast`, docAudit.low.join('; '));
  ok(docAudit.words > 0, `${tag}: document page words were measured`, '0');
  {
    const trailLight = await lightColours(page, '#trail svg');
    const bad = [];
    if (!trailLight || !trailLight.stops.length) bad.push('no light stops');
    else for (const c of [...trailLight.stops, ...trailLight.direct]) if (hex6(c) !== info.lit) bad.push(`${c} want ${info.lit}`);
    ok(!bad.length, `${tag}: bar trail light takes the look's lit colour, core and glow alike`, bad.slice(0, 5).join('; '));
  }
  {
    const panels = await docPanels(page);
    const bad = [];
    if (!panels.callout) bad.push('no note panel');
    else {
      if (!(panels.callout.sep + 1e-9 >= 1.1)) bad.push(`note panel ${panels.callout.bg} ${panels.callout.sep.toFixed(2)}:1 from sheet ${panels.sheet}`);
      for (const w of panels.callout.words) if (w.ratio + 1e-9 < 4.5) bad.push(`note ${w.what} ${w.fg} ${w.ratio.toFixed(2)}:1`);
    }
    if (!panels.cite) bad.push('no slide chip');
    else {
      if (!(panels.cite.sep + 1e-9 >= 1.1)) bad.push(`slide chip ${panels.cite.bg} ${panels.cite.sep.toFixed(2)}:1 from sheet ${panels.sheet}`);
      if (panels.cite.ratio + 1e-9 < 4.5) bad.push(`chip words ${panels.cite.fg} ${panels.cite.ratio.toFixed(2)}:1`);
    }
    if (!panels.code) bad.push('no inline code');
    else {
      if (!(panels.code.sep + 1e-9 >= 1.1)) bad.push(`inline code ${panels.code.bg} ${panels.code.sep.toFixed(2)}:1 from sheet ${panels.sheet}`);
      if (panels.code.ratio + 1e-9 < 4.5) bad.push(`code words ${panels.code.fg} ${panels.code.ratio.toFixed(2)}:1`);
    }
    if (panels.chipOnFigure && !(panels.chipOnFigure.sep + 1e-9 >= 1.1)) bad.push(`chip on figure ${panels.chipOnFigure.bg} ${panels.chipOnFigure.sep.toFixed(2)}:1 from ${panels.chipOnFigure.fig}`);
    ok(!bad.length, `${tag}: document note panel, slide chips and inline code stand apart from the sheet and their words hold`, bad.join('; '));
  }
  {
    const figMark = await docFigureMark(page);
    if (!figMark) ok(false, `${tag}: document figure uses the slide's mark colour where it holds 3:1 on the figure's ground`, 'no #doc .doc-fig');
    else {
      const expected = figMark.mark && figMark.ground && contrast(figMark.mark, figMark.ground) + 1e-9 >= 3 ? figMark.mark : figMark.fallback;
      ok(figMark.found && figMark.actual === expected, `${tag}: document figure uses the slide's mark colour where it holds 3:1 on the figure's ground, else today's colour`,
        JSON.stringify({ ...figMark, expected }));
    }
  }
  {
    const docRadii = await radiiOf(page, [['sheet', '#doc'], ['docTile', '#doc .doc-tile'], ['metaChip', '#doc .doc-meta div'], ['callout', '#doc .callout'],
      ['cite', '#doc .cite'], ['code', '#doc code'], ['docFig', '#doc .doc-fig'], ['docCode', '#doc .doc-code'], ['docImg', '#doc img'], ['barButton', '#bar button']]);
    const zero = (r) => r && ['tl', 'tr', 'br', 'bl'].every((k) => parseFloat(r[k]) === 0);
    const round = (r) => r && ['tl', 'tr', 'br', 'bl'].some((k) => parseFloat(r[k]) > 0);
    const square = info.cornerFactor === 0, bad = [];
    for (const [name, r] of Object.entries(docRadii)) {
      if (!r) continue;
      if (name === 'barButton') { if (!round(r)) bad.push(`${name} ${JSON.stringify(r)}`); continue; }
      if (square ? !zero(r) : !round(r)) bad.push(`${name} ${JSON.stringify(r)}`);
    }
    ok(!bad.length, `${tag}: document takes the look's ${square ? 'square' : 'rounded'} corners while the viewer's bar stays ours`, bad.join('; '));
  }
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
  {
    const docTitle = await page.evaluate(() => {
      const el = document.querySelector('#doc .doc-tile :is(h1,.h)'), tile = document.querySelector('#doc .doc-tile');
      if (!el || !tile) return null;
      const er = el.getBoundingClientRect(), tr = tile.getBoundingClientRect();
      return { weight: getComputedStyle(el).fontWeight, text: el.textContent.trim(),
        fits: el.scrollWidth <= el.clientWidth + 1 && er.right <= tr.right + 1 && er.left >= tr.left - 1 };
    });
    ok(docTitle && Number(docTitle.weight) === Number(info.titleWeight) && docTitle.text.length > 0,
      `${tag}: document title is drawn at the look's title weight`, JSON.stringify({ ...docTitle, want: info.titleWeight }));
    ok(docTitle && docTitle.fits, `${tag}: document title fits its tile`, JSON.stringify(docTitle));
  }
  if (shots && lang === 'en-US') {
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(100);
    await page.screenshot({ path: shots.desktopDoc });
  }
  if (shots) {
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(80);
    const headShot = lang === 'zh-CN' ? shots.docHeadZh : shots.docHeadEn;
    if (headShot) await page.locator('#doc .doc-tile').screenshot({ path: headShot }).catch(() => {});
    if (lang === 'zh-CN') {
      const note = page.locator('#doc .callout').first();
      if (await note.count()) await note.screenshot({ path: shots.docNoteZh }).catch(() => {});
    }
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
    const sr = sign.getBoundingClientRect();
    const im = [...sign.querySelectorAll('img')].map((x) => x.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)[0];
    return { h: im ? im.height : 0, wide: document.documentElement.scrollWidth <= innerWidth + 1, plate: sign.classList.contains('plate'),
      gaps: im ? { left: im.left - sr.left, top: im.top - sr.top, right: sr.right - im.right, bottom: sr.bottom - im.bottom } : null };
  });
  ok(pLogo && Math.abs(pLogo.h - info.expectedHeight) <= 1.5, `${tag}: phone opening logo keeps its height`, JSON.stringify(pLogo));
  if (pLogo && info.expectedPlate) ok(pLogo.plate && pLogo.gaps && Object.values(pLogo.gaps).every((g) => g + 0.75 >= pLogo.h / 4),
    `${tag}: phone opening logo plate keeps a quarter of the logo height on every side`, JSON.stringify(pLogo));
  ok(pLogo && pLogo.wide, `${tag}: phone opening page fits the screen`, JSON.stringify(pLogo));
  {
    const pLayout = await phone.evaluate(() => {
      const door = document.getElementById('door'), h1 = door.querySelector('header h1'), facts = door.querySelector('.top .facts');
      if (!h1 || !facts) return null;
      const hr = h1.getBoundingClientRect(), fr = facts.getBoundingClientRect(), dr = door.getBoundingClientRect();
      const cs = getComputedStyle(door);
      return { titleLeft: hr.left, factsLeft: fr.left, pad: parseFloat(cs.paddingLeft), doorLeft: dr.left };
    });
    ok(pLayout && Math.abs(pLayout.factsLeft - pLayout.titleLeft) <= 1 && Math.abs((pLayout.titleLeft - pLayout.doorLeft) - pLayout.pad) <= 1,
      `${tag}: phone opening facts row starts at the page's left edge with the title`, JSON.stringify(pLayout));
  }
  titleChecks(tag, await titleState(phone), 'phone opening');
  if (shots && lang === 'en-US') await phone.screenshot({ path: shots.phoneOpen });
  if (shots && lang === 'zh-CN' && shots.phoneOpenZh) await phone.screenshot({ path: shots.phoneOpenZh });
  await phone.locator('#door .way--deck').tap();
  await phone.waitForTimeout(500);
  const reading = await phone.evaluate(() => document.documentElement.classList.contains('reading'));
  ok(reading, `${tag}: phone opens the column of slides`);
  const colAudit = await audit(phone, ['#stage', '#bar'], { skipTheirs: true });
  ok(!colAudit.badColors.length, `${tag}: phone column draws no blue of our look`, colAudit.badColors.join('; '));
  ok(!colAudit.low.length, `${tag}: phone column words hold contrast`, colAudit.low.join('; '));
  ok(colAudit.words > 0, `${tag}: phone column words were measured`, '0');
  // 9. Each phone card takes the logo variant that holds on its own ground, with a plate when neither holds.
  await phone.evaluate(() => Promise.all([...document.querySelectorAll('#stage .slide .tpl-logo img')].map((im) => im.decode ? im.decode().catch(() => {}) : Promise.resolve())));
  await phone.waitForTimeout(120);
  const cards = await phone.evaluate(() => {
    const texted = (el) => el && el.textContent.trim().length > 0 && (() => { const c = getComputedStyle(el), r = el.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0 && r.height > 0; })();
    return [...document.querySelectorAll('#stage .slide')].map((s) => {
      const visible = [...s.querySelectorAll('.tpl-logo')].filter((el) => { const cs = getComputedStyle(el), b = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 && b.height > 0; });
      const sr = s.getBoundingClientRect(), sc = getComputedStyle(s);
      const edge = parseFloat(sc.paddingLeft) + (parseFloat(sc.borderLeftWidth) || 0);
      const rangeLeft = (el) => { const range = document.createRange(); range.selectNodeContents(el); const r = range.getBoundingClientRect(); return r.width ? Math.round((r.left - sr.left) * 100) / 100 : null; };
      const labelEls = [...s.querySelectorAll('.tpl-label,.tpl-label-above')].filter(texted);
      const titleEl = s.querySelector('.head h2,.cover>h1,.section h1,.statement h1');
      const srcEl = s.querySelector('.foot .source');
      const firstLogo = visible[0];
      let logoEdge = null;
      if (firstLogo) {
        const plate = firstLogo.classList.contains('tpl-logo-reading') ? firstLogo.classList.contains('tpl-logo-plate') : firstLogo.classList.contains('tpl-logo-shared-plate');
        const target = plate ? firstLogo : (firstLogo.querySelector('img') || firstLogo);
        const r = target.getBoundingClientRect();
        logoEdge = { plate, x: Math.round((r.left - sr.left) * 100) / 100 };
      }
      return {
        id: s.dataset.slideId || '', kind: s.getAttribute('data-zz-kind') || '', ground: getComputedStyle(s).backgroundColor,
        hidden: [...s.querySelectorAll('.tpl-logo:not(.tpl-logo-reading):not(.tpl-logo-shared)')].map((el) => getComputedStyle(el).display),
        sectionNo: (() => { const no = s.querySelector('.section .no'); return no ? { text: no.textContent.trim(), shown: texted(no), display: getComputedStyle(no).display } : null; })(),
        logos: visible.map((el) => {
          const img = el.querySelector('img'), span = el.getBoundingClientRect(), ir = img ? img.getBoundingClientRect() : null, cs = getComputedStyle(el);
          const bg = cs.backgroundColor;
          const plate = el.classList.contains('tpl-logo-reading') ? el.classList.contains('tpl-logo-plate') : el.classList.contains('tpl-logo-shared-plate');
          return { variant: el.dataset.logoVariant || '', plate, bg, bgAlpha: bg.startsWith('rgba') ? Number(bg.split(',').pop().replace(')', '').trim()) : 1,
            img: img && ir && ir.width > 0 && ir.height > 0 ? { w: ir.width, h: ir.height, gaps: { left: ir.left - span.left, top: ir.top - span.top, right: span.right - ir.right, bottom: span.bottom - ir.bottom } } : null };
        }).concat(),
        logoSrcs: [...s.querySelectorAll('.tpl-logo')].map((el) => { const img = el.querySelector('img'); return img ? img.getAttribute('src') || '' : (el.querySelector('svg')?.outerHTML.slice(0, 200) || ''); }),
        oneEdge: {
          edge,
          logo: logoEdge,
          labels: labelEls.map((el) => ({ cls: el.classList.contains('tpl-label-above') ? 'label-above' : 'label', x: rangeLeft(el), color: getComputedStyle(el).color,
            ruleX: el.classList.contains('tpl-label-above') && parseFloat(getComputedStyle(el).borderTopWidth) > 0 ? Math.round((el.getBoundingClientRect().left - sr.left) * 100) / 100 : null })),
          title: texted(titleEl) ? rangeLeft(titleEl) : null,
          fixed: [...s.querySelectorAll('.tpl-fixed')].filter(texted).map((el) => ({ text: el.textContent.trim().slice(0, 40), x: rangeLeft(el), color: getComputedStyle(el).color, cls: el.className, above: Boolean(el.closest('.tpl-label-above')) })),
          foot: texted(srcEl) ? rangeLeft(srcEl) : null,
        },
      };
    });
  });
  const expKinds = info.readingLogos || {};
  const seenKinds = new Set();
  for (const card of cards) {
    const exp = expKinds[card.kind];
    if (!exp) continue;
    seenKinds.add(card.kind);
    const lg = card.logos[0];
    const base = `${tag}: phone ${card.kind} card`;
    if (card.logos.length !== 1 || !lg || !lg.img) { ok(false, `${base} draws one logo`, JSON.stringify({ id: card.id, logos: card.logos.length })); continue; }
    ok(hex6(card.ground) === exp.ground, `${base} is its own ground`, JSON.stringify({ id: card.id, got: card.ground, want: exp.ground }));
    if (!info.sameLogos) ok(lg.variant === exp.variant, `${base} shows the ${exp.variant} logo variant for its ground`, JSON.stringify({ id: card.id, got: lg.variant, want: exp.variant }));
    ok(lg.plate === exp.plate, `${base} ${exp.plate ? 'shows a plate when neither variant holds' : 'stands directly when a variant holds'}`, JSON.stringify({ id: card.id, got: lg.plate, want: exp.plate }));
    if (exp.plate) {
      ok(hex6(lg.bg) === exp.plateGround && lg.bgAlpha > 0.9, `${base} plate has its ground`, JSON.stringify({ id: card.id, got: lg.bg, want: exp.plateGround }));
      const pad = lg.img.h / 4;
      ok(Object.values(lg.img.gaps).every((g) => g + 0.75 >= pad), `${base} plate keeps a quarter of the logo height on every side`, JSON.stringify({ id: card.id, h: lg.img.h, gaps: lg.img.gaps }));
    } else {
      ok(lg.bgAlpha === 0, `${base} logo plate is transparent when not needed`, JSON.stringify({ id: card.id, bg: lg.bg }));
    }
    ok(card.hidden.every((d) => d === 'none'), `${base} hides the slide logo variant`, JSON.stringify({ id: card.id, display: card.hidden }));
    const measuredGround = lg.plate ? hex6(lg.bg) : hex6(card.ground);
    ok(info.holdsDrawn(lg.variant, measuredGround), `${base} drawn ${lg.variant} logo holds on what is under it`, JSON.stringify({ id: card.id, variant: lg.variant, ground: measuredGround, plate: lg.plate }));
  }
  const dupLogos = cards.filter((c) => {
    const srcs = c.logoSrcs.filter(Boolean);
    return new Set(srcs).size !== srcs.length;
  }).map((c) => c.id);
  ok(dupLogos.length === 0, `${tag}: no phone card embeds the same logo twice`, dupLogos.slice(0, 6).join(', '));
  const presentKinds = new Set(cards.map((c) => c.kind));
  const missingKinds = Object.keys(expKinds).filter((k) => presentKinds.has(k) && !seenKinds.has(k));
  const requiredKinds = ['cover', 'section', 'content', 'closing'].filter((k) => expKinds[k] && !seenKinds.has(k));
  ok(missingKinds.length === 0 && requiredKinds.length === 0, `${tag}: every phone card kind with a logo was measured (cover, section and closing included)`, [...missingKinds, ...requiredKinds].join(', '));
  // 11a. Fixed words on a phone card keep their slide pair on their own ground, or take the card's lede colour on another ground.
  const fixedBad = [];
  let fixedChecked = 0;
  for (const card of cards) {
    for (const f of card.oneEdge.fixed) {
      const expCol = info.fixedExpected(f.cls, f.above);
      if (!expCol) continue;
      fixedChecked++;
      const got = hex6(f.color);
      if (got !== expCol) fixedBad.push(`${card.id} "${f.text}" ${got} vs ${expCol}`);
    }
  }
  // Footer words on a phone card keep the colour they have on the slide where they stand on the card's own ground,
  // or take the card's lede colour on another ground (Wrenholt's cover label stays gold, Lumaquill's grey).
  const labelBad = [];
  let labelChecked = 0;
  for (const card of cards) {
    const expCol = info.labelExpected(card.kind);
    if (!expCol) continue;
    for (const l of card.oneEdge.labels) {
      if (l.cls !== 'label') continue;
      labelChecked++;
      const got = hex6(l.color);
      if (got !== hex6(expCol)) labelBad.push(`${card.id} "${card.kind}" label ${got} vs ${hex6(expCol)}`);
    }
  }
  ok(labelChecked > 0 && labelBad.length === 0,
    `${tag}: phone card footer words keep their slide colour on the card's own ground or take the card's lede colour`, labelBad.slice(0, 8).join('; '));
  // 11b. A phone section card draws the section number only where the slide does.
  const secCards = cards.filter((c) => c.kind === 'section' && c.sectionNo);
  const secBad = secCards.filter((c) => c.sectionNo.shown !== info.sectionNumberExpected)
    .map((c) => `${c.id} shown=${c.sectionNo.shown} want=${info.sectionNumberExpected}`);
  ok(secCards.length > 0 && secBad.length === 0,
    `${tag}: phone section card ${info.sectionNumberExpected ? 'draws' : 'does not draw'} the section number as the slide does`, secBad.slice(0, 6).join('; '));
  // 10. One reading column: the logo or plate, label, rule, title, fixed words and footer words start at the left text edge.
  const edgeBad = [], counts = { logo: 0, label: 0, rule: 0, title: 0, fixed: 0, foot: 0 };
  for (const card of cards) {
    if (!['cover', 'section', 'content'].includes(card.kind)) continue;
    const d = card.oneEdge;
    const close = (x) => typeof x === 'number' && Math.abs(x - d.edge) <= 1;
    if (d.logo) { counts.logo++; if (!close(d.logo.x)) edgeBad.push(`${card.id} logo${d.logo.plate ? ' plate' : ''}: ${d.logo.x}`); }
    for (const l of d.labels) {
      counts.label++; if (!close(l.x)) edgeBad.push(`${card.id} ${l.cls}: ${l.x}`);
      if (l.ruleX !== null) { counts.rule++; if (!close(l.ruleX)) edgeBad.push(`${card.id} label rule: ${l.ruleX}`); }
    }
    if (d.title !== null) { counts.title++; if (!close(d.title)) edgeBad.push(`${card.id} title: ${d.title}`); }
    for (const f of d.fixed) {
      counts.fixed++; if (!close(f.x)) edgeBad.push(`${card.id} fixed "${f.text}": ${f.x}`);
    }
    if (d.foot !== null) { counts.foot++; if (!close(d.foot)) edgeBad.push(`${card.id} footer words: ${d.foot}`); }
  }
  ok(edgeBad.length === 0, `${tag}: phone cover, section and content cards start logo or plate, label, rule, title, fixed words and footer words at one left edge`, edgeBad.slice(0, 8).join('; '));
  ok(fixedBad.length === 0, `${tag}: phone fixed words keep their slide pair on their own ground or take the card's lede colour`, fixedBad.join('; '));
  ok(counts.logo > 0 && counts.label > 0 && counts.title > 0 && counts.foot > 0, `${tag}: phone one-edge elements were measured`, JSON.stringify(counts));
  const anyFixed = await phone.evaluate(() => [...document.querySelectorAll('#stage .slide .tpl-fixed')].some((el) => el.textContent.trim() && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0));
  if (anyFixed) ok(counts.fixed > 0 && fixedChecked > 0, `${tag}: phone fixed words were measured`, JSON.stringify({ ...counts, fixedChecked }));
  if (shots && lang === 'en-US') {
    for (const [kind, file] of [['cover', shots.phoneCover], ['content', shots.phoneContent], ['section', shots.phoneSection]]) {
      await phone.locator(`#stage .slide[data-zz-kind="${kind}"]`).first().screenshot({ path: file }).catch(() => {});
    }
  }
  await phone.evaluate(() => window.deck.open('#/doc'));
  await phone.waitForTimeout(350);
  const pDoc = await audit(phone, ['#doc', '#bar'], { skipTheirs: false });
  ok(!pDoc.badColors.length, `${tag}: phone document page draws no blue of our look`, pDoc.badColors.join('; '));
  ok(!pDoc.low.length, `${tag}: phone document page words hold contrast`, pDoc.low.join('; '));
  ok(!perrors.length, `${tag}: no phone script error`, perrors.join('; '));
  await context.close();
}

async function auditPhoneCorners(browser, id, look, sampleHtml) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('file://' + path.resolve(sampleHtml) + '?shot=1');
  await page.evaluate(() => window.deck && window.deck.ready);
  await page.evaluate(() => window.deck?.setMode('reading'));
  await page.waitForFunction(() => document.documentElement.classList.contains('reading')).catch(() => {});
  await page.waitForTimeout(350);
  const radii = await page.evaluate(() => {
    const rad = (el) => { if (!el) return null; const cs = getComputedStyle(el); return { tl: cs.borderTopLeftRadius, tr: cs.borderTopRightRadius, br: cs.borderBottomRightRadius, bl: cs.borderBottomLeftRadius }; };
    const find = (sel) => document.querySelector('#stage ' + sel);
    return {
      frame: rad(find('.frame')),
      tag: rad(find('.slide .tag')),
      chips: rad(find('.slide .chips span')),
      quad: rad(find('.slide .quad>.cell.on')),
      visual: rad(find('.slide>.visual')),
      panel: rad(find('.slide .shot .panel')),
    };
  });
  const factor = Number(look.material.parts?.cornerFactor?.value ?? 1);
  const zero = (r) => r && ['tl', 'tr', 'br', 'bl'].every((k) => parseFloat(r[k]) === 0);
  const round = (r) => r && ['tl', 'tr', 'br', 'bl'].every((k) => parseFloat(r[k]) > 0);
  const want = factor === 0 ? zero : round;
  const label = factor === 0 ? 'square' : 'rounded';
  for (const [name, r] of Object.entries(radii)) {
    if (!r) continue;
    ok(want(r), `${id}: the phone column's ${name} takes the look's ${label} corners`, JSON.stringify(r));
  }
  ok(errors.length === 0, `${id}: the sealed sample opens in the phone column with no script error`, errors.join('; '));
  await context.close();
}

function prepareOurs() {
  const dir = path.join(OUT, 'ours', 'decks');
  fs.mkdirSync(dir, { recursive: true });
  const decks = {};
  for (const lang of LANGS) {
    const deck = path.join(dir, `${lang}.html`);
    must(['deck', 'build', path.join(ROOT, 'checks/samples/sample-set', lang, 'slides.html'),
      '--doc', path.join(ROOT, 'checks/samples/sample-set', lang, 'article.md'), '--lang', lang, '--out', deck]);
    decks[lang] = deck;
  }
  return decks;
}

async function auditOurs(browser, decks) {
  const tag = 'ours';
  for (const lang of LANGS) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('file://' + path.resolve(decks[lang]));
    await page.evaluate(() => window.deck && window.deck.ready);
    await page.waitForTimeout(300);
    titleChecks(`${tag} ${lang}`, await titleState(page), 'opening');
    {
      const light = await lightColours(page, '#door .path em svg');
      ok(light && light.stops.length > 0 && light.stops.concat(light.direct).some((c) => hex6(c) === OUR_LIGHT),
        `${tag} ${lang}: opening path light keeps its own gold`, JSON.stringify(light));
    }
    {
      const r = await radiiOf(page, [['productSign', '#door .product-sign'], ['way', '#door .way'], ['pathPiece', '#door .path i']]);
      const round = (x) => x && ['tl', 'tr', 'br', 'bl'].every((k) => parseFloat(x[k]) > 0);
      const bad = Object.entries(r).filter(([, x]) => x && !round(x)).map(([n, x]) => `${n} ${JSON.stringify(x)}`);
      ok(!bad.length, `${tag} ${lang}: opening page keeps its rounded corners`, bad.join('; '));
    }
    await page.evaluate(() => window.deck.open('#/doc'));
    await page.waitForTimeout(350);
    {
      const light = await lightColours(page, '#trail svg');
      ok(light && light.stops.length > 0 && light.stops.concat(light.direct).some((c) => hex6(c) === OUR_LIGHT),
        `${tag} ${lang}: bar trail light keeps its own gold`, JSON.stringify(light));
    }
    {
      const figMark = await docFigureMark(page);
      if (!figMark) ok(false, `${tag} ${lang}: document figure uses the slide's mark colour`, 'no figure');
      else {
        const expected = figMark.mark && figMark.ground && contrast(figMark.mark, figMark.ground) + 1e-9 >= 3 ? figMark.mark : figMark.fallback;
        ok(figMark.found && figMark.actual === expected, `${tag} ${lang}: document figure uses the slide's mark colour`, JSON.stringify({ ...figMark, expected }));
      }
    }
    {
      const r = await radiiOf(page, [['sheet', '#doc'], ['docTile', '#doc .doc-tile'], ['callout', '#doc .callout'], ['cite', '#doc .cite'], ['docFig', '#doc .doc-fig'], ['barButton', '#bar button']]);
      const round = (x) => x && ['tl', 'tr', 'br', 'bl'].some((k) => parseFloat(x[k]) > 0);
      const bad = Object.entries(r).filter(([, x]) => x && !round(x)).map(([n, x]) => `${n} ${JSON.stringify(x)}`);
      ok(!bad.length, `${tag} ${lang}: document keeps its rounded corners and the viewer's bar its own`, bad.join('; '));
    }
    {
      const title = await page.evaluate(() => {
        const el = document.querySelector('#doc .doc-tile :is(h1,.h)'), tile = document.querySelector('#doc .doc-tile');
        if (!el || !tile) return null;
        const er = el.getBoundingClientRect(), tr = tile.getBoundingClientRect();
        return { weight: getComputedStyle(el).fontWeight, fits: el.scrollWidth <= el.clientWidth + 1 && er.right <= tr.right + 1 && er.left >= tr.left - 1 };
      });
      ok(title && Number(title.weight) === 600, `${tag} ${lang}: document title keeps weight 600`, JSON.stringify(title));
      ok(title && title.fits, `${tag} ${lang}: document title fits its tile`, JSON.stringify(title));
    }
    ok(errors.length === 0, `${tag} ${lang}: no script error`, errors.join('; '));
    await page.close();
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    const phone = await context.newPage();
    await phone.goto('file://' + path.resolve(decks[lang]));
    await phone.evaluate(() => window.deck && window.deck.ready);
    await phone.waitForTimeout(300);
    {
      const pLayout = await phone.evaluate(() => {
        const door = document.getElementById('door'), h1 = door.querySelector('header h1'), facts = door.querySelector('.top .facts');
        if (!h1 || !facts) return null;
        const hr = h1.getBoundingClientRect(), fr = facts.getBoundingClientRect(), dr = door.getBoundingClientRect();
        return { titleLeft: hr.left, factsLeft: fr.left, pad: parseFloat(getComputedStyle(door).paddingLeft), doorLeft: dr.left };
      });
      ok(pLayout && Math.abs(pLayout.factsLeft - pLayout.titleLeft) <= 1 && Math.abs((pLayout.titleLeft - pLayout.doorLeft) - pLayout.pad) <= 1,
        `${tag} ${lang}: phone opening facts row starts at the page's left edge with the title`, JSON.stringify(pLayout));
    }
    titleChecks(`${tag} ${lang}`, await titleState(phone), 'phone opening');
    await context.close();
  }
}

async function makeSheet(shots) {
  const sheetPage = await pw.chromium.launch().then((b) => b.newPage({ viewport: { width: 1900, height: 1000 } }).then(async (p) => ({ b, p })));
  try {
    const img = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
    const rows = COMPANIES.map((id) => {
      const open = path.join(shots.dir, `${id}-opening.png`);
      const doc = path.join(shots.dir, `${id}-document.png`);
      const phone = path.join(shots.dir, `${id}-phone.png`);
      const card = (kind, label) => `<figure><img src="${img(path.join(shots.dir, `${id}-phone-${kind}.png`))}"><figcaption>${id} · ${label} · phone card</figcaption></figure>`;
      return `<section class="row"><figure><img src="${img(open)}"><figcaption>${id} · opening page · computer</figcaption></figure><figure><img src="${img(doc)}"><figcaption>${id} · document page · computer</figcaption></figure><figure class="phone"><img src="${img(phone)}"><figcaption>${id} · opening page · phone</figcaption></figure></section>`
        + `<section class="row row--cards">${card('cover', 'cover')}${card('content', 'content')}${card('section', 'section')}</section>`;
    }).join('');
    await sheetPage.p.setContent(`<style>body{margin:0;background:#6f7177;color:#fff;font:500 20px/1.3 system-ui,sans-serif;padding:16px}.row{display:grid;grid-template-columns:1.55fr 1.55fr .7fr;gap:14px;margin:0 0 18px}.row--cards{grid-template-columns:repeat(3,minmax(0,360px));margin:-6px 0 26px}figure{margin:0}img{width:100%;display:block;border-radius:12px}figcaption{padding:7px 2px 0}</style>${rows}`, { waitUntil: 'load' });
    await sheetPage.p.screenshot({ path: path.join(shots.dir, 'sheet.png'), fullPage: true });
    // The six phone openings in zh-CN.
    const phones = COMPANIES.map((id) => `<figure><img src="${img(path.join(shots.dir, `${id}-phone-zh.png`))}"><figcaption>${id} · opening page · phone · zh-CN</figcaption></figure>`).join('');
    await sheetPage.p.setContent(`<style>body{margin:0;background:#6f7177;color:#fff;font:500 20px/1.3 system-ui,sans-serif;padding:16px}.row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}figure{margin:0}img{width:100%;display:block;border-radius:12px}figcaption{padding:7px 2px 0}</style><section class="row">${phones}</section>`, { waitUntil: 'load' });
    await sheetPage.p.screenshot({ path: path.join(shots.dir, 'phone-openings-zh.png'), fullPage: true });
    // The head and first note of the six documents in zh-CN.
    const docs = COMPANIES.map((id) => `<section class="row"><figure><img src="${img(path.join(shots.dir, `${id}-doc-head-zh.png`))}"><figcaption>${id} · document head</figcaption></figure><figure><img src="${img(path.join(shots.dir, `${id}-doc-note-zh.png`))}"><figcaption>${id} · first note</figcaption></figure></section>`).join('');
    await sheetPage.p.setContent(`<style>body{margin:0;background:#6f7177;color:#fff;font:500 20px/1.3 system-ui,sans-serif;padding:16px}.row{display:grid;grid-template-columns:1.5fr 1fr;gap:16px;margin:0 0 22px;align-items:start}figure{margin:0}img{width:100%;display:block;border-radius:12px}figcaption{padding:7px 2px 0}</style>${docs}`, { waitUntil: 'load' });
    await sheetPage.p.screenshot({ path: path.join(shots.dir, 'document-heads.png'), fullPage: true });
    // The six document heads in both languages.
    const both = COMPANIES.map((id) => `<section class="row"><figure><img src="${img(path.join(shots.dir, `${id}-doc-head-zh.png`))}"><figcaption>${id} · document head · zh-CN</figcaption></figure><figure><img src="${img(path.join(shots.dir, `${id}-doc-head-en.png`))}"><figcaption>${id} · document head · en-US</figcaption></figure></section>`).join('');
    await sheetPage.p.setContent(`<style>body{margin:0;background:#6f7177;color:#fff;font:500 20px/1.3 system-ui,sans-serif;padding:16px}.row{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:0 0 22px;align-items:start}figure{margin:0}img{width:100%;display:block;border-radius:12px}figcaption{padding:7px 2px 0}</style>${both}`, { waitUntil: 'load' });
    await sheetPage.p.screenshot({ path: path.join(shots.dir, 'document-heads-both.png'), fullPage: true });
  } finally { await sheetPage.b.close(); }
}

const looks = await prepareDecks();
const ourDecks = prepareOurs();
const probeLogos = await prepareProbes(looks);
const shotsDir = path.join(OUT, 'shots');
fs.mkdirSync(shotsDir, { recursive: true });
const browser = await pw.chromium.launch();
try {
  for (const id of COMPANIES) {
    const info = looks[id].shell;
    for (const lang of LANGS) {
      const deck = path.join(OUT, id, 'decks', `${lang}.html`);
      const shots = {
        dir: shotsDir,
        ...(lang === 'en-US' ? {
          desktopOpen: path.join(shotsDir, `${id}-opening.png`),
          desktopDoc: path.join(shotsDir, `${id}-document.png`),
          phoneOpen: path.join(shotsDir, `${id}-phone.png`),
          phoneContent: path.join(shotsDir, `${id}-phone-content.png`),
          phoneCover: path.join(shotsDir, `${id}-phone-cover.png`),
          phoneSection: path.join(shotsDir, `${id}-phone-section.png`),
          docHeadEn: path.join(shotsDir, `${id}-doc-head-en.png`),
        } : {
          phoneOpenZh: path.join(shotsDir, `${id}-phone-zh.png`),
          docHeadZh: path.join(shotsDir, `${id}-doc-head-zh.png`),
          docNoteZh: path.join(shotsDir, `${id}-doc-note-zh.png`),
        }),
      };
      await auditDeck(browser, id, lang, deck, info, shots);
    }
    await auditPhoneCorners(browser, id, looks[id].look, looks[id].sampleHtml);
  }
  for (const probe of probeLogos) await auditOpeningLogo(browser, probe);
  // The same opening logo plate and variant for Brimmel whatever slides the deck holds (here: none of its four part-* chapters).
  await auditOpeningLogo(browser, { id: 'brimmel without part slides', deck: looks.brimmel.noPartsDeck, info: looks.brimmel.shell });
  await auditOurs(browser, ourDecks);
} finally {
  await browser.close();
}
await makeSheet({ dir: shotsDir });
console.log(`shell-theirs: ${bad ? `${bad} FAIL` : 'all pass'} · sheets ${path.join(shotsDir, 'sheet.png')}, ${path.join(shotsDir, 'phone-openings-zh.png')}, ${path.join(shotsDir, 'document-heads.png')}, ${path.join(shotsDir, 'document-heads-both.png')}`);
process.exit(bad ? 1 : 0);
