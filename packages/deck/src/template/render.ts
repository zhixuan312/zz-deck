// Drawing from a template: its material as CSS names, its frame as CSS boxes and real elements.
// Every look string reaches HTML or CSS through a named writer in writers.ts.
import fs from 'node:fs';
import path from 'node:path';
import { fontPath, templateLogoPath } from './load.ts';
import { CORNER_NAMES } from './schema.ts';
import { learnedCss, learnedLayout, markedOnFill, sourceBoxOf, stageBoxOf, textOnFill } from './geometry.ts';
import {
  base64Text, cssBoolean, cssColor, cssCustomName, cssFamily, cssKeyword, cssLength, cssNumber, cssPositiveNumber, cssPx, cssStack, cssStyle, cssWeight,
  htmlAttr, htmlText, isColourValue, isHexColour, isLengthValue,
} from './writers.ts';
import type { FrameJson, FrameKind, KindName, LogoValue, MaterialJson, ResolvedTemplate } from './types.ts';
import { ALL_KIND_NAMES, KIND_NAMES } from './types.ts';
import { isDarkColour } from './pptx.ts';
import { prepareLearnedFonts, readFontTables } from '../subset.ts';
import { imageAspect, logoMinContrast } from './media.ts';

export const htmlEsc = htmlAttr;
const kebab = (s: string): string => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
// A colour value may be written short (#rgb or #rgba) or long (#rrggbb or #rrggbbaa): expand it once for every reader.
function expandHex(hex: string): string {
  const h = hex.trim().replace(/^#/, '');
  if (h.length === 3 || h.length === 4) return h.slice(0, 3).split('').map((c) => c + c).join('') + (h.length === 4 ? h[3]! + h[3]! : '');
  return h;
}
function colourLuminance(hex: string): number {
  const h = expandHex(hex).slice(0, 6);
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
function colourContrast(a: string, b: string): number {
  const x = colourLuminance(a), y = colourLuminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
// Derived figure colours are mixed only between one of their colours and the ground it stands on.
function hexToRgb(hex: string): [number, number, number] {
  const h = expandHex(hex).slice(0, 6);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgbToHex(rgb: number[]): string {
  return '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
function mixHex(a: string, b: string, t: number): string {
  const ra = hexToRgb(a), rb = hexToRgb(b);
  return rgbToHex(ra.map((v, i) => v * t + rb[i]! * (1 - t)));
}
// Mix colour a into b until it stands at least target contrast from b.
function mixToContrast(a: string, b: string, target: number): string {
  const full = colourContrast(a, b);
  if (!(target > 1) || !Number.isFinite(full)) return b;
  if (full + 1e-9 <= target) return a;
  let lo = 0, hi = 1;
  for (let k = 0; k < 45; k++) {
    const mid = (lo + hi) / 2;
    if (colourContrast(mixHex(a, b, mid), b) < target) lo = mid; else hi = mid;
  }
  let t = hi, out = rgbToHex(hexToRgb(mixHex(a, b, t)));
  for (let k = 0; k < 12 && colourContrast(out, b) + 1e-9 < target; k++) {
    t = Math.min(1, t + 0.004);
    out = rgbToHex(hexToRgb(mixHex(a, b, t)));
  }
  return out;
}
// Mix colour a into b to reach a target relative luminance between the two.
function mixToLuminance(a: string, b: string, targetL: number): string {
  const la = colourLuminance(a), lb = colourLuminance(b);
  if (targetL <= Math.min(la, lb) + 1e-9) return la < lb ? a : b;
  if (targetL >= Math.max(la, lb) - 1e-9) return la > lb ? a : b;
  let lo = 0, hi = 1;
  for (let k = 0; k < 50; k++) {
    const mid = (lo + hi) / 2;
    const l = colourLuminance(mixHex(a, b, mid));
    if (la > lb ? l < targetL : l > targetL) lo = mid; else hi = mid;
  }
  return rgbToHex(hexToRgb(mixHex(a, b, (lo + hi) / 2)));
}
function targetLuminanceForContrast(ground: string, mark: string, ratio: number): number {
  const lg = colourLuminance(ground), lm = colourLuminance(mark);
  return lm > lg ? ratio * (lg + 0.05) - 0.05 : (lg + 0.05) / ratio - 0.05;
}

function colourHexOf(m: MaterialJson, v: string): string | null {
  if (v.startsWith('#')) return isHexColour(v) ? v : null;
  const c = m.colors[v];
  return c && typeof c.value === 'string' && isHexColour(c.value) ? c.value : null;
}
// A learned look's emphasis colour: their chart mark, or the first of accent, emphasis and their other roles
// that holds 3:1 on the content ground (the chosen mark of every figure).
function emphasisMarkHex(m: MaterialJson, groundHex: string): string | null {
  const roles = new Map<string, string>();
  for (const [name, v] of Object.entries(m.colors)) {
    if (v && (v.from === 'read' || v.from === 'measured') && typeof v.value === 'string' && isHexColour(v.value)) roles.set(name, v.value);
  }
  const order = ['accent', 'emphasis', 'deep', 'ink', 'quiet', 'mid', 'pale', 'mist', 'white', 'on-deep', 'focus', 'press', 'whisper'];
  const held = order.map((k) => roles.get(k)).find((h) => h && colourContrast(h, groundHex) + 1e-9 >= 3);
  return held ?? colourHexOf(m, 'accent') ?? colourHexOf(m, 'emphasis') ?? colourHexOf(m, 'deep');
}
// The ink for a swatch's ground: the preferred pair first, then their ink, paper, white and light ground, when it holds 4.5:1.
function kitInkHex(m: MaterialJson, bgHex: string, preferred: (string | undefined)[] = []): string | null {
  const seen = new Set<string>();
  for (const name of [...preferred, 'ink', 'paper', 'white', 'on-deep']) {
    if (!name) continue;
    const h = colourHexOf(m, name);
    if (!h || seen.has(h.toLowerCase())) continue;
    seen.add(h.toLowerCase());
    if (colourContrast(h, bgHex) + 1e-9 >= 4.5) return h;
  }
  return null;
}
// The ground under the logo slot: the kind's ground, or a shape of theirs that covers the slot's centre.
function logoGroundHex(m: MaterialJson, k: FrameKind): string {
  let ground = colourHexOf(m, k.ground.value) ?? '#FFFFFF';
  const slot = k.logos[0]?.box;
  if (slot) {
    const cx = slot[0] + slot[2] / 2, cy = slot[1] + slot[3] / 2;
    for (const s of k.shapes) {
      if (s.arc) continue;
      const b = s.rect.box;
      if (cx >= b[0] && cx <= b[0] + b[2] && cy >= b[1] && cy <= b[1] + b[3]) {
        const f = colourHexOf(m, s.fill.value);
        if (f) ground = f;
      }
    }
  }
  return ground;
}
// The ground where their own file places the logo directly, or null when a picture or a non-hex shape (an arc's gradient) is in between.
function logoDirectGround(m: MaterialJson, k: FrameKind): string | null {
  const base = colourHexOf(m, k.ground.value);
  if (!base) return null;
  const slot = k.logos[0]?.box;
  if (!slot) return base;
  const cx = slot[0] + slot[2] / 2, cy = slot[1] + slot[3] / 2;
  const covers = (b: number[]): boolean => cx >= b[0]! && cx <= b[0]! + b[2]! && cy >= b[1]! && cy <= b[1]! + b[3]!;
  let picture = false;
  for (const p of k.pictures) if (covers(p.box.box)) { picture = true; break; }
  let ground = base, panel = false;
  for (const s of k.shapes) {
    if (!covers(s.rect.box)) continue;
    if (s.arc || s.gradient) return null;
    const f = colourHexOf(m, s.fill.value);
    if (!f) return null;
    ground = f;
    panel = true;
  }
  if (picture && !panel) return null;
  return ground;
}
// Their logo keeps its face: choose the light or dark logo by the ground under its own slot, not by the kind's flag.
function logoDarkFor(m: MaterialJson, k: FrameKind): boolean {
  return isDarkColour(logoGroundHex(m, k));
}
// Given logos may be two variants: each page takes the one whose every exposed part holds 1.25:1 or more on its ground,
// and among those the highest contrast. When none holds, the best is placed on a plate in the content page's ground.
const logoScoreCache = new WeakMap<object, Map<string, number | null>>();
function logoScore(rt: ResolvedTemplate, file: string, ext: string, ground: string): number | null {
  let cache = logoScoreCache.get(rt);
  if (!cache) { cache = new Map(); logoScoreCache.set(rt, cache); }
  const key = `${file}|${ext}|${ground}`;
  if (cache.has(key)) return cache.get(key) ?? null;
  const full = templateLogoPath(rt, file);
  const score = fs.existsSync(full) ? logoMinContrast(fs.readFileSync(full), ext, ground) : null;
  cache.set(key, score);
  return score;
}
function logoChoice(rt: ResolvedTemplate, k: FrameKind): { logo: LogoValue; plate: boolean; plateGround: string } {
  const m = rt.material, light = m.logos.light, dark = m.logos.dark;
  const contentGround = colourHexOf(m, rt.frame.kinds.content.ground.value) ?? '#FFFFFF';
  if (!(light.from === 'given' || dark.from === 'given')) {
    return { logo: logoDarkFor(m, k) ? dark.value : light.value, plate: false, plateGround: contentGround };
  }
  const ground = logoGroundHex(m, k);
  const cands: { key: 'light' | 'dark'; logo: LogoValue; score: number }[] = [];
  for (const key of ['light', 'dark'] as const) {
    const entry = m.logos[key];
    if (!entry || entry.value.kind === 'none') continue;
    let score = 21;
    if (entry.value.kind === 'img') {
      const ext = path.extname(entry.value.file).toLowerCase();
      score = logoScore(rt, entry.value.file, ext, ground) ?? 21;
    }
    if (!cands.some((c) => JSON.stringify(c.logo) === JSON.stringify(entry.value))) cands.push({ key, logo: entry.value, score });
  }
  if (!cands.length) return { logo: light.value, plate: false, plateGround: contentGround };
  const holds = cands.filter((c) => c.score >= 1.25 - 1e-9).sort((a, b) => b.score - a.score || (a.key === 'light' ? -1 : 1));
  if (holds.length) return { logo: holds[0]!.logo, plate: false, plateGround: contentGround };
  // Neither given logo holds on the page ground: set the logo on a ground of the look where none of its parts disappears.
  const grounds: string[] = [];
  for (const kk of ALL_KIND_NAMES) { const fk = rt.frame.kinds[kk]; if (!fk) continue; const h = colourHexOf(m, fk.ground.value); if (h && !grounds.includes(h)) grounds.push(h); }
  for (const nm of ['paper', 'white', 'on-deep', 'ink', 'deep', 'accent', 'pale', 'mist']) { const h = colourHexOf(m, nm); if (h && !grounds.includes(h)) grounds.push(h); }
  let best: { c: typeof cands[number]; ground: string; score: number } | null = null;
  for (const c of cands) {
    if (c.logo.kind !== 'img') continue;
    const ext = path.extname(c.logo.file).toLowerCase();
    for (const g of grounds) {
      const sc = logoScore(rt, c.logo.file, ext, g) ?? 0;
      if (!best || sc > best.score + 1e-9 || (Math.abs(sc - best.score) <= 1e-9 && g === contentGround)) best = { c, ground: g, score: sc };
    }
  }
  if (!best) return { logo: cands[0]!.logo, plate: true, plateGround: contentGround };
  return { logo: best.c.logo, plate: true, plateGround: best.ground };
}

// In the phone's column each card shows the logo variant that holds on that card's own ground, by the rule the
// opening page uses: a variant their file places straight on the ground holds; otherwise a variant whose every
// exposed part holds 1.25:1; when neither holds, the best is placed on the opening page's plate ground.
function logoScoreOf(rt: ResolvedTemplate, logo: LogoValue, ground: string): number | null {
  if (logo.kind === 'text') return 21;
  if (logo.kind !== 'img') return null;
  return logoScore(rt, logo.file, path.extname(logo.file).toLowerCase(), ground);
}
function logoDirectOnGround(rt: ResolvedTemplate, key: 'light' | 'dark', ground: string): boolean {
  const m = rt.material;
  if (m.logos[key]?.from !== 'read') return false;
  const goal = ground.toLowerCase();
  for (const k of Object.values(rt.frame.kinds)) {
    if (!k?.logos?.length) continue;
    const kg = colourHexOf(m, k.ground.value);
    if (!kg || kg.toLowerCase() !== goal) continue;
    const lg = logoDirectGround(m, k);
    if (lg && lg.toLowerCase() === goal && (isDarkColour(lg) ? 'dark' : 'light') === key) return true;
  }
  return false;
}
function readingLogoChoice(rt: ResolvedTemplate, k: FrameKind): { logo: LogoValue; key: 'light' | 'dark' | 'single'; plate: boolean; plateGround: string } {
  const m = rt.material, light = m.logos.light.value, dark = m.logos.dark.value;
  const contentGround = colourHexOf(m, rt.frame.kinds.content.ground.value) ?? '#FFFFFF';
  const plateGround = colourHexOf(m, m.shell.door.plateGround.value) ?? contentGround;
  if (light.kind === 'none' && dark.kind === 'none') return { logo: light, key: 'light', plate: false, plateGround };
  const ground = colourHexOf(m, k.ground.value) ?? '#FFFFFF';
  const holds = (score: number | null): boolean => score !== null && score >= 1.25 - 1e-9;
  if (JSON.stringify(light) === JSON.stringify(dark)) {
    const ok = logoDirectOnGround(rt, 'light', ground) || logoDirectOnGround(rt, 'dark', ground) || holds(logoScoreOf(rt, light, ground));
    return { logo: light, key: 'single', plate: !ok, plateGround };
  }
  const ls = logoScoreOf(rt, light, ground), ds = logoScoreOf(rt, dark, ground);
  const lHolds = logoDirectOnGround(rt, 'light', ground) || holds(ls);
  const dHolds = logoDirectOnGround(rt, 'dark', ground) || holds(ds);
  if (lHolds || dHolds) {
    let darkPick = isDarkColour(ground);
    if (darkPick) { if (!dHolds && lHolds) darkPick = false; }
    else if (!lHolds && dHolds) darkPick = true;
    return { logo: darkPick ? dark : light, key: darkPick ? 'dark' : 'light', plate: false, plateGround };
  }
  const lps = logoScoreOf(rt, light, plateGround), dps = logoScoreOf(rt, dark, plateGround);
  const lPlateHolds = logoDirectOnGround(rt, 'light', plateGround) || holds(lps);
  const dPlateHolds = logoDirectOnGround(rt, 'dark', plateGround) || holds(dps);
  let darkPick: boolean;
  if (lPlateHolds && !dPlateHolds) darkPick = false;
  else if (dPlateHolds && !lPlateHolds) darkPick = true;
  else if (lPlateHolds && dPlateHolds) darkPick = (dps ?? 0) > (lps ?? 0);
  else darkPick = (dps ?? -1) > (lps ?? -1);
  return { logo: darkPick ? dark : light, key: darkPick ? 'dark' : 'light', plate: true, plateGround };
}

export function stackValue(m: MaterialJson, id: string): string {
  const s = m.stacks[id];
  if (!s) throw new Error(`The template names no stack "${id}".`);
  return cssStack(s.value);
}

function dataUrl(file: string, mime: string): string {
  return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
}

// The first element open tag, skipping leading comments, processing instructions and CDATA, so a namespace is
// added to the root and never to a "<svg" written inside a leading comment.
function rootOpenTag(text: string): { start: number; end: number; nameEnd: number; tag: string } | null {
  let i = 0;
  const n = text.length;
  while (i < n) {
    const lt = text.indexOf('<', i);
    if (lt < 0) return null;
    if (text.startsWith('<!--', lt)) { const e = text.indexOf('-->', lt + 4); if (e < 0) return null; i = e + 3; continue; }
    if (text.startsWith('<![CDATA[', lt)) { const e = text.indexOf(']]>', lt + 9); if (e < 0) return null; i = e + 3; continue; }
    if (text.startsWith('<?', lt)) { const e = text.indexOf('?>', lt + 2); if (e < 0) return null; i = e + 2; continue; }
    if (text.startsWith('<!', lt)) { const e = text.indexOf('>', lt + 2); if (e < 0) return null; i = e + 1; continue; }
    const nm = /^<[A-Za-z_][\w:.-]*/.exec(text.slice(lt));
    if (!nm) { i = lt + 1; continue; }
    let j = lt + nm[0].length, q = '';
    while (j < n) {
      const c = text[j]!;
      if (q) { if (c === q) q = ''; }
      else if (c === '"' || c === "'") q = c;
      else if (c === '>') break;
      j++;
    }
    if (j >= n) return null;
    return { start: lt, end: j + 1, nameEnd: lt + nm[0].length, tag: text.slice(lt, j + 1) };
  }
  return null;
}

export function logoMarkup(rt: ResolvedTemplate, logo: LogoValue): string {
  if (logo.kind === 'none') return '';
  if (logo.kind === 'text') return `<span>${htmlText(logo.text)}</span>`;
  const file = templateLogoPath(rt, logo.file);
  const ext = path.extname(file).toLowerCase();
  const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  const alt = htmlAttr(logo.alt ?? rt.source.name);
  let data = fs.readFileSync(file);
  // Every picture enters the deck as an img data URL, never as markup. An SVG needs its namespace to load as an image.
  if (mime === 'image/svg+xml') {
    let text = data.toString('utf8');
    const root = rootOpenTag(text);
    if (root && !/\sxmlns\s*=/.test(root.tag)) {
      text = text.slice(0, root.nameEnd) + ' xmlns="http://www.w3.org/2000/svg"' + text.slice(root.nameEnd);
    }
    // An SVG drawn as an image does not inherit CSS colour: give currentColor the look's emphasis colour.
    const emphasis = rt.material.colors[rt.material.parts.emphasis.color.value]?.value;
    if (isColourValue(emphasis) && text.includes('currentColor')) text = text.replaceAll('currentColor', emphasis);
    data = Buffer.from(text, 'utf8');
  }
  return `<img alt="${alt}" src="data:${mime};base64,${data.toString('base64')}">`;
}

export function signMarkup(rt: ResolvedTemplate): string {
  const light = rt.material.logos.light.value, dark = rt.material.logos.dark.value;
  if (light.kind === 'none' && dark.kind === 'none') return '';
  if (JSON.stringify(light) === JSON.stringify(dark)) return logoMarkup(rt, light);
  return `<span class="tpl-sign-light">${logoMarkup(rt, light)}</span><span class="tpl-sign-dark">${logoMarkup(rt, dark)}</span>`;
}

function kindSelector(kind: KindName, learned = false): string {
  if (kind === 'cover') return learned ? '.slide[data-zz-kind="cover"]' : '.slide:has(.cover)';
  if (kind === 'section') return learned ? ':is(.slide[data-zz-kind="section"],.slide[data-zz-kind="statement-section"])' : '.slide:has(.section)';
  if (kind === 'dark') return learned ? '.slide[data-zz-kind="dark"]' : '.slide[data-ground=night]';
  if (kind === 'closing') return '.slide[data-zz-kind="closing"]';
  return learned ? ':is(.slide[data-zz-kind="content"],.slide[data-zz-kind="verdict"])' : '.slide';
}

function boxCss(b: [number, number, number, number]): string {
  return `left:${cssPx(b[0])};top:${cssPx(b[1])};width:${cssPx(b[2])};height:${cssPx(b[3])}`;
}

// The weight range a variable font holds (its fvar 'wght' axis), read through the shared bounded font reader.
function variableRange(data: Buffer): [number, number] | null {
  try {
    const t = readFontTables(data).get('fvar');
    if (!t || t.length < 16 || t.toString('ascii', 0, 4) !== '\x00\x01\x00\x00') return null;
    const axes = t.readUInt16BE(4), count = t.readUInt16BE(8), size = t.readUInt16BE(10);
    for (let i = 0; i < count; i++) {
      const q = axes + i * size;
      if (q + 16 > t.length) break;
      if (t.toString('ascii', q, q + 4) === 'wght') return [Math.round(t.readInt32BE(q + 4) / 65536), Math.round(t.readInt32BE(q + 12) / 65536)];
    }
  } catch { /* not a variable font we can read */ }
  return null;
}

export interface RenderFontsOptions { lang?: string; text?: string; log?: (line: string) => void }
export function renderFonts(rt: ResolvedTemplate, opts?: RenderFontsOptions): string {
  const faces: string[] = [], licences: string[] = [];
  const learned = rt.source.learnedFrom !== null;
  // A learned look's fonts are cut when the build gives the words it draws; without words the look's files stay whole.
  const prepared = learned && typeof opts?.text === 'string'
    ? prepareLearnedFonts(rt, { lang: opts.lang ?? 'en', text: opts.text, log: opts.log })
    : null;
  const ranges = new Map<string, [number, number] | null>();
  for (const face of rt.material.faces) {
    if (prepared && !prepared.drawnFamilies.has(face.family.value.toLowerCase())) continue;
    const family = cssFamily(face.family.value);
    const groups = new Map<string, { file: string; mime: string; style: string; weights: string[]; data: string; bytes: Buffer }>();
    for (const w of face.weights) {
      let file: string, mime: string, bytes: Buffer, data: string;
      const cut = prepared?.byFile.get(w.file.value);
      if (cut) { file = w.file.value; mime = cut.mime; bytes = cut.data; data = bytes.toString('base64'); }
      else if (prepared) continue;
      else {
        const abs = fontPath(rt, w.file.value);
        const ext = path.extname(abs).toLowerCase();
        file = w.file.value;
        mime = ext === '.woff2' ? 'font/woff2' : ext === '.woff' ? 'font/woff' : ext === '.otf' ? 'font/otf' : 'font/ttf';
        bytes = fs.readFileSync(abs);
        data = bytes.toString('base64');
      }
      const styleValue = cssStyle(w.style.value);
      const style = styleValue !== 'normal' ? `;font-style:${styleValue}` : '';
      if (learned) {
        // Weights of one variable file are declared once with the range of weights the file holds.
        const key = `${file}|${style}`;
        const g = groups.get(key) ?? { file, mime, style, weights: [], data, bytes };
        g.weights.push(cssWeight(w.weight.value));
        groups.set(key, g);
      } else {
        faces.push(`@font-face{font-family:${family};src:url(data:${mime};base64,${data});font-weight:${cssWeight(w.weight.value)}${style};font-display:swap}`);
      }
      if (w.licence && w.licence.value) {
        const lic = base64Text(fs.readFileSync(fontPath(rt, w.licence.value), 'utf8'));
        if (!licences.includes(lic)) licences.push(lic);
      }
    }
    for (const g of groups.values()) {
      if (!ranges.has(g.file)) ranges.set(g.file, variableRange(g.bytes));
      const range = ranges.get(g.file);
      if (range) faces.push(`@font-face{font-family:${family};src:url(data:${g.mime};base64,${g.data});font-weight:${range[0]} ${range[1]}${g.style};font-display:swap}`);
      else for (const wt of g.weights) faces.push(`@font-face{font-family:${family};src:url(data:${g.mime};base64,${g.data});font-weight:${wt}${g.style};font-display:swap}`);
    }
  }
  // Licence text is never raw in the document: it is base64 inside a JSON script; a display decodes it if it shows it.
  return `<style id="zz-offline-fonts">${faces.join('')}</style>\n<script type="application/json" id="zz-font-licenses" data-encoding="base64">${JSON.stringify(licences).replace(/</g, '\\u003c')}</script>`;
}

function variables(m: MaterialJson, f: FrameJson, rt?: ResolvedTemplate): string {
  const rules: string[] = [];
  const colorDecl = Object.entries(m.colors).map(([k, v]) => `--${cssCustomName(k)}:${cssColor(v.value)}`).join(';');
  const color = (name: string): string => {
    if (name.startsWith('#')) return cssColor(name);
    if (!(name in m.colors)) throw new Error(`A template names colour "${name}", which it does not set.`);
    return `var(--${cssCustomName(name)})`;
  };
  const colour = (value: string): string => value.startsWith('#') ? cssColor(value) : color(value);
  const cornerDecl = Object.entries(m.corners).map(([k, v]) => `--corner-${cssCustomName(k)}:${cssLength(v.value)}`).join(';');
  const stackDecl = Object.entries(m.stacks).map(([k, v]) => `--stack-${cssCustomName(k)}:${cssStack(v.value)}`).join(';');
  const p = m.parts;
  const figFace = stackValue(m, p.figureFace.value);
  const titleFace = stackValue(m, p.title.face.value);
  const labelFace = stackValue(m, p.label.face.value);
  const parts = [
    `--title-color:${color(p.title.color.value)}`, `--title-face:${titleFace}`, `--title-weight:${cssNumber(p.title.weight.value)}`,
    `--label-color:${color(p.label.color.value)}`, `--label-face:${labelFace}`, `--label-weight:${cssNumber(p.label.weight.value)}`,
    `--key-ground:${colour(p.keyCard.ground.value)}`, `--key-ink:${colour(p.keyCard.ink.value)}`, `--key-rule:${colour(p.keyCard.rule.value)}`, `--key-em:${colour(p.keyCard.em.value)}`,
    `--table-head-color:${colour(p.tableHead.color.value)}`, `--table-head-ground:${colour(p.tableHead.ground.value)}`, `--table-head-rule:${colour(p.tableHead.rule.value)}`, `--table-head-weight:${cssNumber(p.tableHead.weight?.value ?? 500)}`,
    `--fig-main:${color(p.figureMain.color.value)}`, `--fig-corner:${cssNumber(p.cornerFactor.value)}`,
    `--emphasis:${color(p.emphasis.color.value)}`, `--mark:${color(p.mark.color.value)}`,
  ].join(';');
  const shell: string[] = [];
  for (const part of ['bar', 'door', 'doc'] as const) {
    for (const [k, v] of Object.entries(m.shell[part])) shell.push(`--${part}-${cssCustomName(kebab(k))}:${cssColor(v.value)}`);
  }
  rules.push(`:root{${colorDecl};${stackDecl};--sans:${stackValue(m, 'sans')};--display:${stackValue(m, 'display')};--doc-sans:${stackValue(m, 'doc')};--mono:${stackValue(m, 'mono')};--fig-font:${figFace};${cornerDecl};--card-radius:var(--corner-card);--r1:var(--card-radius);--r2:var(--corner-r2);--r3:var(--corner-r3);${parts};${shell.join(';')}}`);
  const learned = Boolean(rt && rt.source.learnedFrom !== null);
  const frameKinds = learned && f.kinds.closing ? ALL_KIND_NAMES : KIND_NAMES;
  if (p.title.align) rules.push(`.slide .head h2,.slide .cover>h1,.slide .section h1,.slide .statement h1{text-align:${p.title.align.value === 'center' ? 'center' : 'left'}}`);
  // A learned look reads its title alignment for each page kind; that kind's own value stands over the look's.
  const titleSel = { content: '.slide .head h2', cover: '.slide .cover>h1', section: '.slide .section h1', dark: '.slide .statement h1', closing: '.slide[data-zz-kind="closing"] .statement h1' } as const;
  for (const kind of KIND_NAMES) {
    const a = f.kinds[kind].title.align?.value;
    if (a === 'left' || a === 'center') rules.push(`${titleSel[kind]}{text-align:${a}}`);
  }
  if (learned && f.kinds.closing?.title.align) rules.push(`${titleSel.closing}{text-align:${cssKeyword(f.kinds.closing.title.align.value, ['left', 'center'])}}`);
  if (p.title.caps?.value === true) rules.push(`.slide .head h2,.slide .cover>h1,.slide .section h1,.slide .statement h1{text-transform:uppercase}`);
  if (p.title.tracking) rules.push(`.slide .head h2,.slide .cover>h1,.slide .section h1,.slide .statement h1{letter-spacing:${cssLength(p.title.tracking.value)}}`);
  rules.push(`.tpl-label{position:absolute;margin:0;display:flex;align-items:center;font:var(--label-weight) 18px/1.3 var(--label-face);color:var(--label-color);z-index:1;pointer-events:none;white-space:nowrap;overflow:hidden}`);
  rules.push(`.slide :where(.lede){color:var(--body,inherit)}`);
  rules.push(`.tpl-title-mark{position:absolute;display:block;background:var(--mark);z-index:1;pointer-events:none}`);
  rules.push(`.tpl-logo{position:absolute;display:flex;align-items:center;z-index:1;pointer-events:none}`);
  rules.push(`.tpl-logo>img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;object-position:left center}`);
  rules.push(`.tpl-logo>svg{display:block;max-width:100%;max-height:100%;width:auto;height:auto}`);
  rules.push(`.tpl-shape{position:absolute;display:block;z-index:-1;pointer-events:none}`);
  rules.push(`.tpl-picture{position:absolute;display:block;z-index:-1;object-fit:cover}`);
  rules.push(`.tpl-fixed{position:absolute;display:flex;align-items:center;z-index:1;pointer-events:none;white-space:nowrap;overflow:hidden;color:var(--body);font:400 18px/1.3 var(--sans)}`);
  rules.push(`html.reading .slide .tpl-label{position:static;order:9;align-self:flex-start;white-space:normal;height:auto;overflow:visible;margin-top:4px}`);
  rules.push(`html.reading .slide .tpl-title-mark{position:static;order:-1;width:44px;height:6px;margin:0 0 4px}`);
  rules.push(`html.reading .slide .tpl-logo{position:static;order:-1;width:auto;height:calc(var(--logo-h,40px) * .8);max-width:60%;margin:0 0 4px}`);
  rules.push(`html.reading .slide .tpl-shape,html.reading .slide .tpl-picture{display:none}`);
  if (learned) {
    rules.push(`html:not(.reading) .slide .tpl-logo-reading{display:none}`);
    rules.push(`html.reading .slide .tpl-logo:not(.tpl-logo-reading):not(.tpl-logo-shared){display:none}`);
    rules.push(`html.reading .slide :is(.tpl-logo-reading.tpl-logo-plate,.tpl-logo-shared-plate){box-sizing:content-box;height:calc(var(--logo-h,40px) * .8);padding:calc(var(--logo-h,40px) * .8 * .25);background:var(--door-plate-ground);border-radius:var(--corner-tile)}`);
  }
  rules.push(`.tpl-doc-frame{display:flex;align-items:center;gap:12px;margin-top:24px;font:var(--label-weight) 12px/16px var(--label-face);color:var(--doc-quiet)}`);
  rules.push(`.tpl-doc-frame .tpl-doc-logo img,.tpl-doc-frame .tpl-doc-logo svg{display:block;max-height:24px;width:auto}`);
  rules.push(`.tpl-doc-frame .tpl-doc-title-mark{display:block;width:44px;height:6px;background:var(--mark)}`);
  rules.push(`.tpl-doc-frame .tpl-doc-label{position:static;display:inline;font:inherit;color:inherit;white-space:normal;overflow:visible;pointer-events:auto}`);
  const light = m.logos.light.value, dark = m.logos.dark.value;
  if (JSON.stringify(light) !== JSON.stringify(dark)) {
    rules.push(`#door .tpl-sign-light{display:contents!important}#door .tpl-sign-dark{display:none!important}`);
    rules.push(`.slide .tpl-sign-dark{display:none}.slide .tpl-sign-light{display:contents}`);
    for (const kindName of frameKinds) {
      const fk = f.kinds[kindName];
      if (!fk || !fk.dark.value) continue;
      const sel = kindName === 'content' ? '.slide:not(:has(.cover)):not(:has(.section)):not([data-ground=night])' : kindSelector(kindName, learned);
      rules.push(`${sel} .tpl-sign-light{display:none!important}${sel} .tpl-sign-dark{display:contents!important}`);
    }
  }

  // A look read from their file draws figure series in the chart colours their own pages use, in order.
  if (m.theme) {
    const readParts = ['part-1', 'part-2', 'part-3', 'part-4'].some((k) => m.colors[k]?.from === 'read');
    const palette = readParts ? ['part-1', 'part-2', 'part-3', 'part-4'] : ['accent', 'deep', 'mid', 'pale'];
    const white = m.colors['white']?.value, ink = m.colors['ink']?.value;
    palette.forEach((name, i) => {
      const ref = `var(--${cssCustomName(name)})`;
      rules.push(`:root{--fig-part-${i + 1}:${ref}}`);
      rules.push(`.fig .s${i + 1},.fig .part-${i + 1}{fill:${ref}}`);
      rules.push(`.fig .ln.s${i + 1}{fill:none;stroke:${ref}}`);
      rules.push(`.fig .area.s${i + 1}{fill:${ref};stroke:${ref}}`);
      const bg = m.colors[name]?.value;
      let text = 'var(--ink)';
      if (white && ink && bg && isHexColour(white) && isHexColour(ink) && isHexColour(bg)) {
        text = colourContrast(bg, white) > colourContrast(bg, ink) ? 'var(--white)' : 'var(--ink)';
      }
      rules.push(`.fig text.p${i + 1},.fig text.p${i + 1}.l{fill:${text}}`);
    });
  }

  // In a learned look one chosen mark, a timeline dot, a heat grid and share pieces keep their company's own colours:
  // the chosen mark keeps their first chart series (or the chart mark their file measured), the other marks mix it
  // only with the ground, and a heat grid or a share bar without four chart colours of theirs steps its main colour
  // between the ground and the chosen colour.
  if (learned) {
    const contentGround = f.kinds.content ? colourHexOf(m, f.kinds.content.ground.value) : null;
    if (contentGround) {
      const readParts = ['part-1', 'part-2', 'part-3', 'part-4'].some((k) => m.colors[k]?.from === 'read');
      const partNames = ['part-1', 'part-2', 'part-3', 'part-4'];
      const palette = m.theme ? (readParts ? partNames : ['accent', 'deep', 'mid', 'pale']) : partNames;
      const figMainColor = p.figureMain.color;
      const figMainHex = colourHexOf(m, figMainColor.value);
      const mainFromFile = figMainColor.from === 'read' || figMainColor.from === 'measured';
      // A chart their file draws with one mark in another colour keeps that mark and its other colour.
      const keepFromFile = !m.theme && mainFromFile && figMainHex !== null;
      const firstSeriesHex = m.theme
        ? colourHexOf(m, readParts ? 'part-1' : 'accent')
        : (figMainHex ?? colourHexOf(m, 'part-1') ?? colourHexOf(m, 'accent'));
      let markHex = keepFromFile ? figMainHex : null;
      if (!markHex) {
        const groundInk = colourHexOf(m, m.textPairs.content?.body.color.value ?? m.textPairs.cover?.body.color.value ?? 'ink') ?? colourHexOf(m, 'ink');
        const candidates = [firstSeriesHex, colourHexOf(m, 'accent'), groundInk, colourHexOf(m, 'ink')];
        const held = candidates.find((h) => h && colourContrast(h, contentGround) + 1e-9 >= 3);
        markHex = held ?? candidates.find((h) => h !== null) ?? contentGround;
      }
      // The chosen mark of every figure is one colour: their chart mark when the file shows one; otherwise their
      // emphasis colour when it holds 3:1 from the content ground (accent, emphasis, then their other colours),
      // and the ink only when none does.
      let figureMark = figMainHex ?? markHex;
      if (!mainFromFile) {
        const roles = new Map<string, string>();
        for (const [name, v] of Object.entries(m.colors)) {
          if (v && (v.from === 'read' || v.from === 'measured') && typeof v.value === 'string' && isHexColour(v.value)) roles.set(name, v.value);
        }
        const order = ['accent', 'emphasis', 'deep', 'ink', 'quiet', 'mid', 'pale', 'mist', 'white', 'on-deep', 'focus', 'press', 'whisper'];
        const held = order.map((k) => roles.get(k)).find((h) => h && colourContrast(h, contentGround) + 1e-9 >= 3);
        if (held) figureMark = held;
      }
      const mark = figureMark;
      const maxContrast = colourContrast(mark, contentGround);
      // The other bars take their first chart series when it holds 1.6:1 from the mark and 1.5:1 from the ground;
      // otherwise they take the mark mixed only with the ground.
      const other = keepFromFile
        ? (colourHexOf(m, 'mid') ?? mark)
        : (firstSeriesHex && colourContrast(firstSeriesHex, mark) + 1e-9 >= 1.6 && colourContrast(firstSeriesHex, contentGround) + 1e-9 >= 1.5
          ? firstSeriesHex
          : mixToContrast(mark, contentGround, Math.min(2, Math.sqrt(1.5 * maxContrast / 1.6))));
      rules.push(`:root{--fig-mark:${cssColor(mark)};--fig-other:${cssColor(other)};--fig-main:${cssColor(figureMark)}}`);
      // The look's series colours in order, for the radar's lines, its key and the bars it becomes on a phone.
      const seriesVars = palette.map((name, i) => `--fig-series-${i + 1}:${name in m.colors ? color(name) : 'transparent'}`).join(';');
      rules.push(`:root{${seriesVars}}`);
      if (!m.theme) {
        // A look read from a PDF has no theme: its radar takes its marked figure colour and the other colour its trend figure uses.
        rules.push(':root{--fig-radar-focus:var(--fig-mark);--fig-radar-other:var(--fig-other)}');
        // A radar with no marked series keeps the look's series colours; one with a marked series draws the marked line and dots in its chosen mark, the others in its other colour.
        const radarSel = (cls: string) => [1, 2, 3, 4].map((i) => `html.tpl-frame .fig[data-fig="radar"]:has(.area,.deep) ${cls}.s${i}`).join(',');
        rules.push(`${radarSel(':is(.mid,.pale)')}{fill:var(--fig-radar-other)}`);
        rules.push(`${radarSel('.deep')}{fill:var(--fig-radar-focus)}`);
        rules.push(`${radarSel('.ln')}{stroke:var(--fig-radar-other)}`);
        rules.push(`${radarSel('.area')}{fill:var(--fig-radar-focus);stroke:var(--fig-radar-focus)}`);
      }
      // Single-series columns and bars: the chosen bar takes the mark, the others their first series or its lighter mix.
      rules.push(`.fig[data-fig="columns"] .deep.s1,.fig[data-fig="bars"] .deep.s1{fill:var(--fig-mark)}`);
      rules.push(`.fig[data-fig="columns"]:has(.deep.s1) .mid.s1,.fig[data-fig="bars"]:has(.deep.s1) .mid.s1{fill:var(--fig-other)}`);
      // Heat grid: six steps from just above the ground to the chosen mark, evenly spaced in contrast.
      const minContrast = 1.3;
      const heat: string[] = [];
      for (let k = 0; k < 5; k++) {
        const ck = minContrast * Math.pow(maxContrast / minContrast, k / 5);
        heat.push(mixToLuminance(mark, contentGround, targetLuminanceForContrast(contentGround, mark, ck)));
      }
      heat.push(mark);
      rules.push(`:root{${heat.map((h, i) => `--fig-heat-${i}:${cssColor(h)}`).join(';')}}`);
      // Share pieces: when their file gives no four chart colours that hold on the ground, or a piece is a colour of ours,
      // four steps of the chosen colour from the lightest visible step to the chosen colour itself.
      const partOurs = partNames.some((k) => m.colors[k]?.from === 'ours');
      const theirFour = palette.every((name) => {
        const c = m.colors[name];
        if (!c || (c.from !== 'read' && c.from !== 'measured')) return false;
        const h = colourHexOf(m, name);
        return Boolean(h && colourContrast(h, contentGround) + 1e-9 >= 1.25);
      });
      if (!theirFour || partOurs) {
        // The first piece (the one the title speaks of) is the strongest step; each next piece is weaker, the last weakest.
        const shares: string[] = [mark];
        for (let j = 1; j < 4; j++) {
          const cj = minContrast * Math.pow(maxContrast / minContrast, (3 - j) / 3);
          shares.push(mixToLuminance(mark, contentGround, targetLuminanceForContrast(contentGround, mark, cj)));
        }
        rules.push(`:root{${shares.map((h, i) => `--fig-share-${i + 1}:${cssColor(h)}`).join(';')}}`);
        rules.push(`.fig .part-1{fill:var(--fig-share-1)}.fig .part-2{fill:var(--fig-share-2)}.fig .part-3{fill:var(--fig-share-3)}.fig .part-4{fill:var(--fig-share-4)}`);
      }
      // A mark needs 3:1 from its ground; its words need 4.5:1: their ink, their paper, black, white, the first that holds.
      const inkHex = colourHexOf(m, 'ink') ?? '#000000';
      const paperHex = colourHexOf(m, 'paper') ?? '#FFFFFF';
      const wordCandidates: [string, string][] = [[inkHex, cssColor(inkHex)], [paperHex, cssColor(paperHex)], ['#000000', '#000000'], ['#FFFFFF', '#ffffff']];
      const wordOn = (fill: string): string => {
        for (const [hex, css] of wordCandidates) if (colourContrast(hex, fill) + 1e-9 >= 4.5) return css;
        const white = colourContrast('#FFFFFF', fill), black = colourContrast('#000000', fill);
        return white >= black ? '#ffffff' : '#000000';
      };
      const figureWord = wordOn(figureMark);
      // The ground a figure in the stage stands on: the content ground, or the card shape of theirs behind the stage.
      const stageGroundHex = (() => {
        const kc = f.kinds.content;
        const body = kc?.body?.box;
        if (!body || body.length !== 4) return contentGround;
        let best: string | null = null, area = Infinity;
        for (const sh of kc.shapes ?? []) {
          if (sh.arc || sh.ellipse?.value) continue;
          const b = sh.rect?.box;
          if (!b || b.length !== 4) continue;
          if (b[0] <= body[0] && b[1] <= body[1] && b[0] + b[2] >= body[0] + body[2] && b[1] + b[3] >= body[1] + body[3]) {
            const h = colourHexOf(m, sh.fill.value);
            if (!h) continue;
            const a = b[2] * b[3];
            if (a < area) { area = a; best = h; }
          }
        }
        return best ?? contentGround;
      })();
      // The inner box of the rings takes that ground, its words the mark when it holds 4.5:1 there, otherwise the ink.
      const coreWord = colourContrast(figureMark, stageGroundHex) + 1e-9 >= 4.5 ? cssColor(figureMark) : cssColor(inkHex);
      rules.push(`:root{--fig-ground:${cssColor(stageGroundHex)}}`);
      // In a learned look a marked layer takes the chosen mark's colour with words that hold on it; the marked step's
      // line takes the mark too, while its words keep the look's emphasis; words on the chosen mark hold on its fill.
      rules.push(`html.tpl-frame .slide .stage .layer.on{background:var(--fig-main);color:${figureWord};--body:${figureWord};--sub:${figureWord};--em:${figureWord}}`);
      rules.push(`html.tpl-frame .slide .stage .quad>.cell.on{background:var(--fig-main);color:${figureWord};--body:${figureWord};--sub:${figureWord};--em:${figureWord}}`);
      rules.push(`html.tpl-frame .slide .stage .ring.ring.ring.on{background:var(--fig-main);color:${figureWord};--body:${figureWord};--sub:${figureWord};--em:${figureWord};box-shadow:none}`);
      rules.push(`html.tpl-frame .slide .stage .ring.on>.core{background:var(--fig-ground);color:${coreWord}}`);
      rules.push(`html.tpl-frame .slide .stage .step.on{border-color:var(--fig-main)}`);
      rules.push(`html.tpl-frame .slide .stage .fig text.w{fill:${figureWord}}`);
      rules.push(`html.tpl-frame .fig text.g-paper{fill:var(--paper)}`);
      rules.push(`html.tpl-frame .fig text.g-black{fill:#000000}`);
      rules.push(`html.tpl-frame .fig text.g-white{fill:#ffffff}`);
    }
  }

  // Material names that drive figure drawing.
  rules.push(`.fig text{font-family:var(--fig-font)}`);

  // Frame boxes, one kind at a time.
  for (const kindName of frameKinds) {
    const k = f.kinds[kindName];
    if (!k) continue;
    const sel = kindSelector(kindName, learned);
    const pair = m.textPairs[kindName] ?? m.textPairs.cover;
    const ink = (name: string): string => name.startsWith('#') ? cssColor(name) : color(name);
    // Our secondary words take the footer pair when it holds 4.5:1 on the kind's ground, else the body pair.
    const groundHex = colourHexOf(m, k.ground.value), footHex = colourHexOf(m, pair.footer.color.value), bodyHex = colourHexOf(m, pair.body.color.value);
    const subValue = k.dark.value && groundHex && footHex && colourContrast(footHex, groundHex) + 1e-9 < 4.5 && bodyHex ? pair.body.color.value : pair.footer.color.value;
    let emValue = '';
    if (k.dark.value) {
      const em = m.parts.emphasis?.color;
      let chosenEm = '';
      if (em && (em.from === 'read' || em.from === 'measured')) {
        const eh = colourHexOf(m, em.value);
        if (eh && groundHex && colourContrast(eh, groundHex) >= 4.5 - 1e-9) chosenEm = ink(em.value);
      }
      if (!chosenEm) {
        const th = colourHexOf(m, pair.title.color.value), bh = colourHexOf(m, pair.body.color.value);
        const pick = th && groundHex && colourContrast(th, groundHex) >= 4.5 - 1e-9 ? pair.title.color.value : (bh && groundHex && colourContrast(bh, groundHex) >= 4.5 - 1e-9 ? pair.body.color.value : pair.title.color.value);
        chosenEm = ink(pick);
      }
      emValue = `;--em:${chosenEm}`;
    }
    const inkVars = `--bg:${ink(k.ground.value)};--fg:${ink(pair.title.color.value)};--sub:${ink(subValue)};--body:${ink(pair.body.color.value)}${k.dark.value ? `;--rule:var(--on-deep-rule)${emValue}` : ''}`;
    rules.push(`${sel}{${inkVars}}`);
    if (k.label.text.value) {
      rules.push(`${sel} .tpl-label{color:${ink(pair.footer.color.value)}}`);
      rules.push(`@media screen{html:not(.reading) ${sel} .foot .source{position:absolute;left:${cssPx(k.source.box[0])};top:${cssPx(k.source.box[1])};width:${cssPx(k.source.box[2])};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}html:not(.reading) ${sel} .foot .no{margin-left:auto}}`);
    }
    const titleY = k.title.box[1];
    const pageBottom = 810 - (k.page.box[1] + k.page.box[3]);
    const gap = Math.max(0, k.page.box[1] - (k.body.box[1] + k.body.box[3]));
    rules.push(`${sel}{padding:${cssPx(titleY)} ${cssPx(1440 - (k.body.box[0] + k.body.box[2]))} ${cssPx(pageBottom)} ${cssPx(k.body.box[0])};grid-template-rows:auto minmax(0,1fr) ${cssPx(k.page.box[3])};row-gap:${cssPx(gap)};--foot-gap:${cssPx(Math.max(0, k.page.box[0] - (k.source.box[0] + k.source.box[2])))};--page-w:${cssPx(k.page.box[2])};--source-w:${cssPx(k.source.box[2])}}`);
    // Our cover-with-picture layout bleeds to the top, right and bottom inside our own frame. A look whose body box is theirs keeps its inset.
    if (kindName === 'content' && k.body.from === 'ours') rules.push(`${sel}.bleed{padding:0 0 ${cssPx(pageBottom)} ${cssPx(k.body.box[0])}}`);
    if (kindName === 'content') {
      rules.push(`${sel} .head h2{max-width:${cssPx(k.title.box[2])}}`);
    } else if (kindName === 'cover') {
      rules.push(`${sel} .cover>h1{max-width:${cssPx(k.title.box[2])}}`);
    } else if (kindName === 'section') {
      rules.push(`${sel} .section{max-width:${cssPx(k.title.box[2])}}`);
    } else {
      rules.push(`${sel} .statement{max-width:${cssPx(k.title.box[2])}}`);
    }
    if (k.label.text.value) {
      const la = k.label.align?.value;
      rules.push(`${sel} .tpl-label{${boxCss(k.label.box)}${la === 'center' ? ';justify-content:center;text-align:center' : la === 'right' ? ';justify-content:flex-end;text-align:right' : ''}}`);
    }
    if (k.titleMark) rules.push(`${sel} .tpl-title-mark{${boxCss(k.titleMark.box)}}`);
    const pick = k.logos.length && rt ? logoChoice(rt, k) : null;
    k.logos.forEach((slot, i) => {
      // A logo slot at the frame's right edge draws its picture against that edge, in line with the rule and the body.
      const rightEdge = k.body.box[0] + k.body.box[2];
      const flushRight = slot.box[0] + slot.box[2] >= rightEdge - 2 && slot.box[0] > k.body.box[0] + k.body.box[2] / 2;
      rules.push(`${sel} .tpl-logo-${kindName}-${i}{${boxCss(slot.box)}${flushRight ? ';justify-content:flex-end' : ''}}`);
      if (pick?.plate) {
        // The plate is as wide as the logo drawn, with the same space on both sides.
        let aspect: number | null = null;
        if (pick.logo.kind === 'img') {
          const lp = templateLogoPath(rt!, pick.logo.file), le = path.extname(lp).toLowerCase();
          if (fs.existsSync(lp)) aspect = imageAspect(fs.readFileSync(lp), le);
        }
        const drawW = aspect ? Math.min(slot.box[2], slot.box[3] * aspect) : slot.box[2];
        const drawH = aspect ? drawW / aspect : slot.box[3];
        const q = Math.round(drawH / 4);
        const vOff = Math.round((slot.box[3] - drawH) / 2 - q);
        const side = flushRight ? `right:-${q}px` : `left:-${q}px`;
        rules.push(`${learned ? 'html:not(.reading) ' : ''}${sel} .tpl-logo-${kindName}-${i}::before{content:"";position:absolute;${side};top:${vOff}px;width:${Math.round(drawW + 2 * q)}px;height:${Math.round(drawH + 2 * q)}px;background:${colour(pick.plateGround)};z-index:-1}`);
      }
      // A content logo read with the visible part of its picture sized to the slot: its transparent margins hang outside the box.
      const lm = slot.measure;
      if (lm && typeof lm.slot_height_px === 'number' && typeof lm.image_width_px === 'number' && typeof lm.visible_right_px === 'number') {
        const iw = Number(lm.image_width_px), ih = Number(lm.image_height_px ?? 0);
        const visW = iw - Number(lm.visible_left_px ?? 0) - Number(lm.visible_right_px ?? 0);
        const visH = ih - Number(lm.visible_top_px ?? 0) - Number(lm.visible_bottom_px ?? 0);
        if (visW > 0 && visH > 0) {
          const sc = Number(lm.slot_height_px) / visH;
          const px = (v: number): string => `${Math.round(v * 100) / 100}px`;
          const tw = iw * sc, th = ih * sc;
          const ml = Number(lm.visible_left_px ?? 0) * sc, mr = Number(lm.visible_right_px ?? 0) * sc;
          const mt = Number(lm.visible_top_px ?? 0) * sc, mb = Number(lm.visible_bottom_px ?? 0) * sc;
          rules.push(`html:not(.reading) ${sel} .tpl-logo-${kindName}-${i}>img{width:${px(tw)};height:${px(th)};max-width:none;max-height:none;object-fit:fill;margin:${px(-mt)} ${px(-mr)} ${px(-mb)} ${px(-ml)}}`);
        }
      }
    });
    k.shapes.forEach((shape, i) => {
      if (shape.arc) {
        const w = shape.rect.box[2], h = shape.rect.box[3];
        const a1 = Number(cssNumber(shape.arc.from.value)), a2 = Number(cssNumber(shape.arc.to.value));
        const s = ((a1 + 90) % 360 + 360) % 360, eRaw = ((a2 + 90) % 360 + 360) % 360;
        const e = eRaw <= s ? eRaw + 360 : eRaw;
        const c = colour(shape.fill.value), wt = Number(cssPositiveNumber(shape.arc.weight.value));
        const mask = `radial-gradient(farthest-side,transparent calc(100% - ${cssPositiveNumber(wt)}px),#000 calc(100% - ${cssPositiveNumber(wt)}px))`;
        rules.push(`${sel} .tpl-shape-${kindName}-${i}{${boxCss(shape.rect.box)};background:conic-gradient(from 0deg,transparent 0deg ${s}deg,${c} ${s}deg ${e}deg,transparent ${e}deg 360deg);border-radius:50%;-webkit-mask:${mask};mask:${mask}}`);
        // Paper breaks a border-radius at the page edge; the same shape as a clip path keeps its arc in print.
        rules.push(`@media print{${sel} .tpl-shape-${kindName}-${i}{clip-path:ellipse(50% 50% at 50% 50%)}}`);
        if (shape.arc.round !== undefined && cssBoolean(shape.arc.round.value) === 'true') {
          const pt = (deg: number): [number, number] => [(w / 2) + Math.cos(deg * Math.PI / 180) * (w / 2), (h / 2) + Math.sin(deg * Math.PI / 180) * (h / 2)];
          for (const [j, deg] of [[0, a1], [1, a2]] as const) {
            const [x, y] = pt(deg);
            rules.push(`${sel} .tpl-shape-${kindName}-${i}::${j === 0 ? 'before' : 'after'}{content:"";position:absolute;left:${cssPx(x - wt / 2)};top:${cssPx(y - wt / 2)};width:${cssPx(wt)};height:${cssPx(wt)};border-radius:50%;background:${c}}`);
            rules.push(`@media print{${sel} .tpl-shape-${kindName}-${i}::${j === 0 ? 'before' : 'after'}{clip-path:circle(50%)}}`);
          }
        }
        return;
      }
      const radiusSpec = shape.ellipse?.value ? '50%' : shape.radius
        ? (isLengthValue(shape.radius.value) ? cssLength(shape.radius.value)
          : (CORNER_NAMES as readonly string[]).includes(shape.radius.value) ? `var(--corner-${cssCustomName(shape.radius.value)})`
            : (() => { throw new Error('A shape radius is not a length or a corner name.'); })())
        : '';
      const radius = radiusSpec ? `border-radius:${radiusSpec};` : '';
      const gradientCss = ((): string | null => {
        if (!shape.gradient) return null;
        const stops = shape.gradient.stops.map((s) => {
          const hex = colourHexOf(m, s.color.value);
          const a = Math.max(0, Math.min(1, Number(s.alpha.value)));
          const c = hex ? (a < 1 ? cssColor(`${hex.slice(0, 7)}${Math.round(a * 255).toString(16).padStart(2, '0')}`) : cssColor(hex)) : colour(s.color.value);
          return `${c} ${cssPositiveNumber(s.at.value)}%`;
        });
        return `linear-gradient(${cssNumber(shape.gradient.angle.value)}deg, ${stops.join(', ')})`;
      })();
      rules.push(`${sel} .tpl-shape-${kindName}-${i}{${boxCss(shape.rect.box)};background:${gradientCss ?? colour(shape.fill.value)};${radius}}`);
      // A shape that runs past the slide edge is cut by that edge in print and otherwise as on the screen.
      if (radiusSpec) {
        const clip = shape.ellipse?.value ? 'ellipse(50% 50% at 50% 50%)' : `inset(0 round ${radiusSpec})`;
        rules.push(`@media print{${sel} .tpl-shape-${kindName}-${i}{clip-path:${clip}}}`);
      }
    });
    k.pictures.forEach((pic, i) => {
      const fit = pic.fit?.value ?? 'cover';
      if (fit !== 'cover' && fit !== 'contain') throw new Error('A picture fit is cover or contain.');
      rules.push(`${sel} .tpl-picture-${kindName}-${i}{${boxCss(pic.box.box)};object-fit:${fit}}`);
    });
    (k.fixed ?? []).forEach((item, i) => {
      const fc = item.color ? `;color:${ink(item.color.value)}` : '';
      const al = item.align ? `;justify-content:${item.align.value === 'center' ? 'center' : item.align.value === 'right' ? 'flex-end' : 'flex-start'};text-align:${item.align.value}` : '';
      rules.push(`${sel} .tpl-fixed-${kindName}-${i}{${boxCss(item.box.box)}${fc}${al}}`);
    });
  }
  // The cover logo slot sizes the product sign.
  const coverLogo = f.kinds.cover.logos[0];
  if (coverLogo) rules.push(`:root{--logo-w:${cssPx(coverLogo.box[2])};--logo-h:${cssPx(coverLogo.box[3])}}`);

  // The parts forms (numbers, table, section mark).
  const forms = m.forms;
  rules.push(`html:not(.reading) .table thead th:not(.on){font-weight:var(--table-head-weight)}`);
  if (forms.table.value !== 'rules') {
    const t = forms.table.value;
    if (t === 'fill') {
      rules.push(`html:not(.reading) .table thead th{background:var(--table-head-ground);color:var(--table-head-color);border-bottom:0}`);
      rules.push(`html:not(.reading) .table :is(th,td):first-child{padding-left:24px}`);
    } else if (t === 'grid') {
      rules.push(`html:not(.reading) .table{border-top:1px solid var(--rule);border-left:1px solid var(--rule)}`);
      rules.push(`html:not(.reading) .table :is(th,td){border-right:1px solid var(--rule);border-bottom:1px solid var(--rule)}`);
      rules.push(`html:not(.reading) .table :is(tbody,tfoot) tr:last-child :is(th,td){border-bottom:1px solid var(--rule)}`);
      rules.push(`html:not(.reading) .table thead th{background:var(--table-head-ground);color:var(--table-head-color);border-bottom:1px solid var(--rule)}`);
      rules.push(`html:not(.reading) .table :is(th,td):first-child{padding-left:24px}`);
    } else if (t === 'zebra') {
      rules.push(`html:not(.reading) .table :is(th,td){border-bottom:0}`);
      rules.push(`html:not(.reading) .table thead th{background:var(--table-head-ground);color:var(--table-head-color);border-bottom:1.5px solid var(--rule)}`);
      rules.push(`html:not(.reading) .table tbody tr:nth-child(odd)>:not(.on){background:var(--mist)}`);
      rules.push(`html:not(.reading) .table :is(th,td):first-child{padding-left:24px}`);
    }
  }
  if (forms.numbers.value !== 'rules') {
    const n = forms.numbers.value;
    if (n === 'tiles') {
      rules.push(`html:not(.reading) .metrics{column-gap:var(--gap);row-gap:var(--gap)}`);
      rules.push(`html:not(.reading) .metric{border-top:0;background:var(--key-ground);color:var(--key-ink);border-radius:var(--r1);padding:30px 36px;align-content:center}`);
      rules.push(`html.reading .slide .stage .metric{border-top:0;background:var(--key-ground);color:var(--key-ink);border-radius:var(--r2);padding:16px 18px}`);
    } else if (n === 'ledger') {
      rules.push(`html:not(.reading) .metrics:not([data-rows="1"]){grid-template-columns:minmax(0,1fr);height:100%;border-bottom:1.5px solid var(--rule)}`);
      rules.push(`html:not(.reading) .metrics:not([data-rows="1"]) .metric{grid-template-columns:minmax(0,1fr) auto;align-items:center;align-content:center;padding-top:0;column-gap:48px}`);
      rules.push(`html:not(.reading) .metrics:not([data-rows="1"]) .metric .figure-no{grid-area:1/2;font-size:var(--t6);--unit:var(--t4);text-align:right}`);
      rules.push(`html:not(.reading) .metrics:not([data-rows="1"]) .metric>:not(.figure-no){grid-column:1}`);
    } else if (n === 'strip') {
      rules.push(`html:not(.reading) .metrics{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);column-gap:0;align-self:center;height:auto}`);
      rules.push(`html:not(.reading) .metric{border-top:0;border-left:1.5px solid var(--rule);padding:8px 28px 8px 32px;gap:18px}`);
      rules.push(`html:not(.reading) .metric:first-child{border-left:0;padding-left:0}`);
      rules.push(`html:not(.reading) .metrics:not([data-rows="1"]) .metric .figure-no{font-size:var(--t8);--unit:var(--t5)}`);
    }
  }
  if (forms.sectionMark.value === 'bar') {
    rules.push(`#doc .sec{border-top:0}`);
    rules.push(`#doc .sec-head{border-left:3px solid var(--mark);padding-left:16px}`);
  }
  return rules.join('\n');
}

// A learned look's marked table cell stands at least 1.2:1 from the sheet and, in a striped table, from the stripe too,
// with its words at 4.5:1 on its ground (slide and phone column). The grounds follow the soft-mark derivation:
// the look's mist when it holds, otherwise the first of deep, ink and accent whose words hold in ink or the light colour.
function tableMarkCss(m: MaterialJson, f: FrameJson): string {
  const sheet = colourHexOf(m, f.kinds.content.ground.value) ?? '#FFFFFF';
  const stripe = m.forms.table.value === 'zebra' ? colourHexOf(m, 'mist') : null;
  const behinds: string[] = stripe ? [sheet, stripe] : [sheet];
  const stands = (g: string | null): g is string => {
    if (g == null) return false;
    return behinds.every((b) => colourContrast(g, b) + 1e-9 >= 1.2);
  };
  const ink = colourHexOf(m, 'ink'), light = colourHexOf(m, 'on-deep');
  const fgFor = (gh: string): string | null => {
    if (!ink || !light) return null;
    const ci = colourContrast(ink, gh), cl = colourContrast(light, gh);
    const okI = ci + 1e-9 >= 4.5, okL = cl + 1e-9 >= 4.5;
    if (!okI && !okL) return null;
    return okI && (!okL || ci >= cl) ? 'ink' : 'on-deep';
  };
  const current = markedOnFill(m, 'mist', sheet) ?? textOnFill(m, 'mist');
  let pick: { ground: string; fg: string; weight?: number; mix?: boolean } | null = null;
  if (current) {
    const gh = colourHexOf(m, current.ground), fgh = colourHexOf(m, current.fg);
    if (gh && fgh && stands(gh) && fgFor(gh) && colourContrast(fgh, gh) + 1e-9 >= 4.5) pick = current;
  }
  if (!pick) {
    // When mist does not hold, step their main figure colour into the sheet in 5 % steps: the weakest mix that
    // stands 1.35:1 from the sheet and the stripe with their ink on it at 4.5:1, weighted like the row heads.
    const inkHex = colourHexOf(m, 'ink');
    const main = colourHexOf(m, m.parts.figureMain.color.value)
      ?? colourHexOf(m, m.parts.mark.color.value)
      ?? ['accent', 'emphasis', 'deep', 'ink'].map((n) => colourHexOf(m, n)).find((h): h is string => Boolean(h))
      ?? null;
    if (main && inkHex) {
      for (let step = 5; step <= 100; step += 5) {
        const mixed = mixHex(main, sheet, step / 100);
        if (colourContrast(mixed, sheet) + 1e-9 < 1.35) continue;
        if (stripe && colourContrast(mixed, stripe) + 1e-9 < 1.35) continue;
        if (colourContrast(inkHex, mixed) + 1e-9 < 4.5) continue;
        pick = { ground: mixed, fg: 'ink', weight: 600, mix: true };
        break;
      }
    }
  }
  if (!pick) {
    for (const name of ['mist', 'deep', 'ink', 'accent']) {
      const gh = colourHexOf(m, name);
      if (!gh || !stands(gh)) continue;
      const fg = fgFor(gh);
      if (fg) { pick = { ground: name, fg }; break; }
    }
  }
  if (!pick) return '';
  const bg = pick.mix ? cssColor(pick.ground) : `var(--${cssCustomName(pick.ground)})`;
  const fg = `var(--${cssCustomName(pick.fg)})`;
  const weight = pick.weight ? `;font-weight:${pick.weight}` : '';
  // A marked cell on a slide or in the phone column takes this pair; the stage keeps it over the frame's own table rules.
  return `html.tpl-frame .slide .stage .table tbody .on,html.tpl-frame .slide .stage .table thead .on{background:${bg};color:${fg}${weight}}`;
}

// In a learned look the body starts close under the title: a finding's copy draws no top rule and no padding for it,
// so its first line starts at the top of the figure's area on the slide, in print and in the phone's column.
const FINDING_COPY_CSS = 'html.tpl-frame .slide .stage .finding .copy{border-top:0;padding-top:0}';

export function renderCss(rt: ResolvedTemplate): string {
  const base = variables(rt.material, rt.frame, rt);
  if (!rt.source.learnedFrom) return base;
  const mark = tableMarkCss(rt.material, rt.frame);
  return [base, learnedCss(rt), mark, FINDING_COPY_CSS].filter(Boolean).join('\n');
}

// `main` is the count of the slides of the talk: the backup slides after it never close it.
export function kindOfSlide(openTag: string, inner: string, learned = false, index = 0, main = 0): KindName {
  if (/class="[^"]*\bcover\b/.test(inner)) return 'cover';
  if (/class="[^"]*\bsection\b/.test(inner)) return 'section';
  if (learned) {
    if (/class="[^"]*\bverdict\b/.test(inner)) return 'content';
    if (/class="[^"]*\bstatement\b/.test(inner)) return main > 0 && index === main - 1 ? 'closing' : 'section';
  }
  if (/data-ground="night"/.test(openTag)) return 'dark';
  return 'content';
}

function frameElements(kind: KindName, k: FrameKind, rt: ResolvedTemplate, hasSign: boolean, openTag: string, inner: string, learned: boolean): string {
  const out: string[] = [];
  if (k.label.text.value) out.push(`<p class="tpl-label">${htmlText(k.label.text.value)}</p>`);
  if (k.titleMark) out.push('<span class="tpl-title-mark" aria-hidden="true"></span>');
  const logos = rt.material.logos;
  if (logos.light.value.kind !== 'none' || logos.dark.value.kind !== 'none') {
    const pick = logoChoice(rt, k);
    const readingPick = learned ? readingLogoChoice(rt, k) : null;
    if (!(kind === 'cover' && hasSign && !learned)) {
      k.logos.forEach((_slot, i) => {
        const shared = Boolean(readingPick && JSON.stringify(pick.logo) === JSON.stringify(readingPick.logo));
        const cls = ['tpl-logo', `tpl-logo-${kind}-${i}`];
        if (pick.plate) cls.push('tpl-logo-plate');
        if (shared) { cls.push('tpl-logo-shared'); if (readingPick!.plate) cls.push('tpl-logo-shared-plate'); }
        const variant = shared ? ` data-logo-variant="${readingPick!.key}"` : '';
        out.push(`<span class="${cls.join(' ')}"${variant} aria-hidden="true">${logoMarkup(rt, pick.logo)}</span>`);
        if (readingPick && !shared) out.push(`<span class="tpl-logo tpl-logo-${kind}-${i} tpl-logo-reading${readingPick.plate ? ' tpl-logo-plate' : ''}" data-logo-variant="${readingPick.key}" aria-hidden="true">${logoMarkup(rt, readingPick.logo)}</span>`);
      });
    }
  }
  // A picture of theirs is usually a background; their panels and bands stand over it.
  k.pictures.forEach((pic, i) => {
    const file = templateLogoPath(rt, pic.file.value);
    const ext = path.extname(file).toLowerCase();
    const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    out.push(`<img class="tpl-picture tpl-picture-${kind}-${i}" alt="" src="${dataUrl(file, mime)}">`);
  });
  k.shapes.forEach((sh, i) => {
    if (sh.arc) out.push(`<span class="tpl-shape tpl-arc tpl-shape-${kind}-${i}" aria-hidden="true"></span>`);
    else out.push(`<span class="tpl-shape tpl-shape-${kind}-${i}" aria-hidden="true"></span>`);
  });
  (k.fixed ?? []).forEach((item, i) => out.push(`<span class="tpl-fixed tpl-fixed-${kind}-${i}">${htmlText(item.text.value)}</span>`));
  void openTag; void inner;
  return out.join('');
}

// Appends a small line at the end of the first panel in a slide's body.
function appendToPanel(inner: string, snippet: string): string {
  const pm = /<div\b[^>]*\bclass="[^"]*\bpanel\b[^"]*"[^>]*>/.exec(inner);
  if (!pm) return inner;
  let depth = 0, end = -1;
  const re = /<\/?div\b[^>]*>/g;
  re.lastIndex = pm.index;
  let m: RegExpExecArray | null;
  while ((m = re.exec(inner))) {
    if (m[0].startsWith('</')) { depth--; if (depth === 0) { end = m.index; break; } }
    else depth++;
  }
  if (end < 0) return inner;
  return inner.slice(0, end) + snippet + inner.slice(end);
}

// The two colour pages of the kit draw the look's own grounds, in their own ink; words that no ink holds on
// stand under a whole swatch instead of inside it.
function kitColourPage(body: string, rt: ResolvedTemplate, slideId: string): string {
  const m = rt.material, f = rt.frame;
  const contentGround = colourHexOf(m, f.kinds.content?.ground.value ?? 'white') ?? '#FFFFFF';
  const inkHex = colourHexOf(m, 'ink') ?? '#000000';
  const emphasisHex = emphasisMarkHex(m, contentGround) ?? colourHexOf(m, 'deep') ?? inkHex;
  const lineStyle = ';box-shadow:inset 0 0 0 1.5px var(--hair)';
  if (slideId === 'colour') {
    const defs: Record<string, string> = {
      ink: inkHex,
      deep: emphasisHex,
      mid: colourHexOf(m, 'mid') ?? emphasisHex,
      pale: colourHexOf(m, 'pale') ?? colourHexOf(m, 'mid') ?? emphasisHex,
      mist: colourHexOf(m, 'mist') ?? contentGround,
    };
    return body.replace(/<div\b[^>]*\bdata-swatch="([^"]+)"[^>]*>([\s\S]*?)<\/div>/g, (whole, role: string, innerHtml: string) => {
      const bg = defs[role];
      if (!bg) return whole;
      const words = kitInkHex(m, bg);
      const line = colourContrast(bg, contentGround) < 1.2 ? lineStyle : '';
      if (words) {
        return `<div class="swatch" data-swatch="${htmlAttr(role)}" style="background:${cssColor(bg)};color:${cssColor(words)}${line}">${innerHtml}</div>`;
      }
      return `<div class="swatch swatch--under" data-swatch="${htmlAttr(role)}"><span class="swatch-chip" style="background:${cssColor(bg)}${line}"></span><div class="swatch-words">${innerHtml}</div></div>`;
    });
  }
  const contentPair = m.textPairs.content ?? m.textPairs.cover;
  const darkPair = m.textPairs.dark ?? contentPair;
  const darkGround = colourHexOf(m, f.kinds.dark?.ground.value ?? 'deep') ?? emphasisHex;
  const defs: Record<string, string> = {
    white: colourHexOf(m, 'white') ?? contentGround,
    paper: colourHexOf(m, 'paper') ?? contentGround,
    mist: colourHexOf(m, 'mist') ?? contentGround,
    night: darkGround,
  };
  return body.replace(/<div\b[^>]*\bdata-ground-swatch="([^"]+)"[^>]*>([\s\S]*?)<\/div>/g, (whole, role: string, innerHtml: string) => {
    const bg = defs[role];
    if (!bg) return whole;
    const pref = role === 'night'
      ? [darkPair?.title.color.value, darkPair?.body.color.value]
      : [contentPair?.body.color.value, contentPair?.title.color.value];
    const words = kitInkHex(m, bg, pref);
    const line = role === 'white' || colourContrast(bg, contentGround) < 1.2 ? lineStyle : '';
    if (words) {
      return `<div class="panel" data-ground-swatch="${htmlAttr(role)}" style="background:${cssColor(bg)};color:${cssColor(words)};padding:32px${line}">${innerHtml}</div>`;
    }
    return `<div class="panel panel--swatch" data-ground-swatch="${htmlAttr(role)}"><span class="swatch-chip" style="background:${cssColor(bg)}${line}"></span>${innerHtml}</div>`;
  });
}

// A source line written on a picture-full slide stands inside the panel's clear part, under its words.
function moveFullSource(pages: string): string {
  return pages.replace(/(<section\b[^>]*class="[^"]*\bfull\b[^"]*"[^>]*>)([\s\S]*?)(<\/section>)/g, (whole, open: string, inner: string, close: string) => {
    const sm = /<p\b[^>]*\bclass="[^"]*\bsource\b[^"]*"[^>]*>[\s\S]*?<\/p>/.exec(inner);
    if (!sm) return whole;
    const pm = /<div\b[^>]*\bclass="[^"]*\bpanel\b[^"]*"[^>]*>/.exec(inner);
    if (!pm) return whole;
    if (sm.index > pm.index) {
      let depth = 0, end = -1;
      const re = /<\/?div\b[^>]*>/g; re.lastIndex = pm.index;
      let m: RegExpExecArray | null;
      while ((m = re.exec(inner))) { if (m[0].startsWith('</')) { depth--; if (depth === 0) { end = m.index; break; } } else depth++; }
      if (end < 0 || sm.index < end) return whole;
      const without = inner.slice(0, sm.index) + inner.slice(sm.index + sm[0].length);
      return open + without.slice(0, end) + sm[0] + without.slice(end) + close;
    }
    // A source written inside the panel already is left as it is.
    return whole;
  });
}

export function injectFrame(pages: string, rt: ResolvedTemplate, main?: number): string {
  pages = moveFullSource(pages);
  const hasFrame = KIND_NAMES.some((k) => {
    const kind = rt.frame.kinds[k];
    return kind.label.text.value || kind.titleMark || kind.shapes.length || kind.pictures.length || kind.logos.length || kind.labelAbove || kind.panel;
  });
  if (!hasFrame) return pages;
  const learned = rt.source.learnedFrom !== null;
  const last = main ?? (pages.match(/<section\b[^>]*class="[^"]*\bslide\b/g) ?? []).length;
  let index = 0;
  return pages.replace(/<section\b([^>]*)>([\s\S]*?)<\/section>/g, (whole, attrs: string, inner: string) => {
    const isSlide = /class="[^"]*\bslide\b/.test(`<section${attrs}>`);
    if (!isSlide) return whole;
    const rawOpen = `<section${attrs}>`;
    const kind = kindOfSlide(rawOpen, inner, learned, index, last);
    index++;
    let marker = '';
    if (learned) {
      if (kind === 'closing') marker = 'closing';
      else if (kind === 'section' && /class="[^"]*\bstatement\b/.test(inner)) marker = 'statement-section';
      else if (kind === 'content' && /class="[^"]*\bverdict\b/.test(inner)) marker = 'verdict';
      else marker = kind;
    }
    const open = marker ? `<section${attrs} data-zz-kind="${marker}">` : rawOpen;
    const hasSign = /\bdata-sign\b/.test(inner);
    const k = rt.frame.kinds[kind] ?? (kind === 'closing' ? rt.frame.kinds.cover : undefined);
    const isFull = /\bfull\b/.test((/class="([^"]*)"/.exec(attrs)?.[1]) ?? '');
    // On a full picture in a learned look no frame is drawn: the picture covers the slide and its note stands on it.
    const extra = learned && isFull ? '' : (k ? frameElements(kind, k, rt, hasSign, open, inner, learned) : '');
    let body = inner;
    if (learned && isFull) {
      // Their footer words stand as the last small line inside the note's white panel, under the source when there is one.
      const footWords = rt.frame.kinds.content?.label.text.value ?? '';
      if (footWords) body = appendToPanel(body, `<p class="tpl-full-foot">${htmlText(footWords)}</p>`);
    }
    if (learned) {
      const slideId = /data-slide-id="([^"]*)"/.exec(attrs)?.[1];
      if (slideId === 'colour' || slideId === 'grounds') body = kitColourPage(body, rt, slideId);
    }
    if (kind === 'cover' && learned) {
      const k = rt.frame.kinds.cover;
      const hasRule = (k.shapes ?? []).some((sh) => sh.rect.measure?.kind === 'word-rule');
      if (k.labelAbove || hasRule) {
        // Our cover label above the title: its words from our eyebrow, styled with theirs; the product sign steps aside for the frame's logo.
        const m = /<p[^>]*\bclass="[^"]*\beyebrow\b[^"]*"[^>]*>([\s\S]*?)<\/p>/.exec(inner);
        const words = m ? m[1]!.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim() : '';
        const label = `<p class="tpl-label-above"><span class="tpl-fixed">${htmlText(words)}</span></p>`;
        body = body.replace(/(<div[^>]*\bclass="[^"]*\bcover\b[^"]*"[^>]*>)/i, (tag) => tag + label);
      }
    }
    if (kind === 'content' && learned && /class="[^"]*\bverdict\b/.test(inner)) {
      // A verdict's sentence is the page title: move its h1 into the head so it takes the content title box, its face, size and colours.
      const hm = /<h1\b([^>]*)>([\s\S]*?)<\/h1>/i.exec(body);
      if (hm) {
        const title = `<header class="head"><h2 class="verdict-title"${hm[1]}>${hm[2]}</h2></header>\n`;
        body = body.replace(hm[0], '');
        body = body.replace(/(<div\b[^>]*class="[^"]*\bstage\b[^"]*"[^>]*>)/i, (tag) => title + tag);
      }
    }
    if (extra || body !== inner || open !== rawOpen) return `${open}${body}${extra}</section>`;
    return whole;
  });
}

export function injectDocument(html: string, rt: ResolvedTemplate): string {
  const k = rt.frame.kinds.cover;
  if (!k.titleMark && !k.label.text.value) return html;
  const parts: string[] = [];
  const logos = rt.material.logos;
  if (k.logos.length && (logos.light.value.kind !== 'none' || logos.dark.value.kind !== 'none')) {
    parts.push(`<span class="tpl-doc-logo" aria-hidden="true">${logoMarkup(rt, logos.light.value)}</span>`);
  }
  if (k.titleMark) parts.push('<span class="tpl-doc-title-mark" aria-hidden="true"></span>');
  if (k.label.text.value) parts.push(`<span class="tpl-doc-label">${htmlText(k.label.text.value)}</span>`);
  if (!parts.length) return html;
  return html.replace(/<\/article>$/, `<div class="tpl-doc-frame">${parts.join('')}</div>\n</article>`);
}

export function templateMetaTags(rt: ResolvedTemplate): string {
  const seal = rt.source.sealed.by && rt.source.sealed.at ? `${rt.source.sealed.by} ${rt.source.sealed.at}` : '';
  // The built deck carries which text pairs are theirs (read or measured on both words and ground) so deck check can note them.
  const hexOf = (name: string): string => {
    const v = name.startsWith('#') ? name : (rt.material.colors[name]?.value ?? '');
    return isHexColour(v) ? v.slice(0, 7).toLowerCase() : '';
  };
  const resolveHex = (name: string): string => {
    const v = name.startsWith('#') ? name : (rt.material.colors[name]?.value ?? '');
    return isHexColour(v) ? v.slice(0, 7).toLowerCase() : '';
  };
  const pageGround = (kind: KindName): string => {
    const fk = rt.frame.kinds[kind];
    let g = resolveHex(fk.ground.value);
    const cx = fk.page.box[0] + fk.page.box[2] / 2, cy = fk.page.box[1] + fk.page.box[3] / 2;
    for (const sh of fk.shapes) {
      if (sh.arc) continue;
      const b = sh.rect.box;
      if (cx >= b[0] && cx <= b[0] + b[2] && cy >= b[1] && cy <= b[1] + b[3]) {
        const f = resolveHex(sh.fill.value);
        if (f) g = f;
      }
    }
    return g;
  };
  const pairs: Record<string, Record<string, { c: string; g: string; t: boolean }>> = {};
  const pairKinds = rt.source.learnedFrom && rt.frame.kinds.closing ? ALL_KIND_NAMES : KIND_NAMES;
  for (const kind of pairKinds) {
    const k = rt.material.textPairs[kind] ?? rt.material.textPairs.cover;
    pairs[kind] = {};
    for (const role of ['title', 'body', 'footer'] as const) {
      const p = k[role];
      const theirs = (p.from === 'read' || p.from === 'measured')
        && (p.color.from === 'read' || p.color.from === 'measured')
        && (p.ground.from === 'read' || p.ground.from === 'measured');
      pairs[kind]![role] = { c: hexOf(p.color.value), g: hexOf(p.ground.value), t: theirs };
    }
    const ps = (rt.frame.kinds[kind] ?? rt.frame.kinds.cover).pageStyle;
    if (ps) pairs[kind]!.page = { c: hexOf(ps.color.value), g: pageGround(kind), t: ps.color.from === 'read' || ps.color.from === 'measured' };
  }
  // A read chapter number on the ground under its own box is their pair by the same rule as any read pair.
  const num = rt.frame.kinds.section.number;
  if (num) {
    const fullHex = (name: string): string => { const v = name.startsWith('#') ? name : (rt.material.colors[name]?.value ?? ''); return isHexColour(v) ? v.toLowerCase() : ''; };
    const fg = fullHex(num.color.value);
    const fk = rt.frame.kinds.section;
    let g = resolveHex(fk.ground.value);
    const [x, y, w, h] = num.box.box;
    const cx = x + w / 2, cy = y + h / 2;
    for (const sh of fk.shapes) { if (sh.arc) continue; const b = sh.rect.box; if (cx >= b[0] && cx <= b[0] + b[2] && cy >= b[1] && cy <= b[1] + b[3]) { const f = resolveHex(sh.fill.value); if (f) g = f; } }
    if (fg && g) {
      const rgb = (v: string): number[] => [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
      const a = fg.length === 9 ? parseInt(fg.slice(7, 9), 16) / 255 : 1;
      const f = rgb(fg), gr = rgb(g);
      const comp = '#' + f.map((v, i) => Math.round(v * a + gr[i]! * (1 - a)).toString(16).padStart(2, '0')).join('');
      pairs.section!.body = { c: comp, g: g.slice(0, 7), t: true };
    }
  }
  const learned = rt.source.learnedFrom !== null;
  const slotKinds = learned && rt.frame.kinds.closing ? ALL_KIND_NAMES : KIND_NAMES;
  const slotLayout = learned ? learnedLayout(rt) : null;
  if (slotLayout) {
    for (const kind of slotKinds) {
      const talk = slotLayout.kinds?.[kind]?.talk;
      if (!talk || !talk.color.startsWith('#') || !talk.ground) continue;
      const g = talk.ground.startsWith('#') ? talk.ground.slice(0, 7).toLowerCase() : resolveHex(talk.ground).toLowerCase();
      if (pairs[kind] && g) {
        const pair = { c: talk.color.slice(0, 7).toLowerCase(), g, t: true };
        pairs[kind]!.talk = pair;
      }
    }
  }
  const json = JSON.stringify(pairs).replace(/</g, '\\u003c');
  const slots = Object.fromEntries(slotKinds.map((kind) => {
    const fk = rt.frame.kinds[kind];
    // A section page's chapter number stands in its own box, which counts as a frame slot for overlap checks.
    const body = (learned && kind === 'content') ? stageBoxOf(rt, kind) : (kind === 'section' && fk.number ? fk.number.box.box : fk.body.box);
    const talk = slotLayout?.kinds?.[kind]?.talk;
    const labelBox = kind === 'cover' && talk && !fk.label.text.value.trim() ? [talk.left, talk.top, talk.width, talk.height] : fk.label.box;
    const union = (a: number[], b: number[]): number[] => {
      if (!a || a.length !== 4 || !b || b.length !== 4) return a || b || [];
      const x = Math.min(a[0]!, b[0]!), y = Math.min(a[1]!, b[1]!);
      const r = Math.max(a[0]! + a[2]!, b[0]! + b[2]!), bt = Math.max(a[1]! + a[3]!, b[1]! + b[3]!);
      return [x, y, r - x, bt - y];
    };
    const cl = learned && rt.frame.kinds.closing && kind !== 'closing' ? rt.frame.kinds.closing : null;
    const clSource = cl && learned ? sourceBoxOf(rt, 'closing') : null;
    const slot = {
      title: cl ? union(fk.title?.box ?? [], cl.title.box) : (fk.title?.box ?? []),
      body: cl ? union(body, cl.body.box) : body,
      label: cl ? union(labelBox, cl.label.box) : labelBox,
      page: cl ? union(fk.page.box, cl.page.box) : fk.page.box,
      source: cl && clSource ? union(learned ? sourceBoxOf(rt, kind) : fk.source.box, clSource) : (learned ? sourceBoxOf(rt, kind) : fk.source.box),
    };
    return [kind, slot];
  }));
  // Which logo variants their own file places straight on a frame kind's ground, whatever slides a deck holds.
  const directLogos: Record<'light' | 'dark', string[]> = { light: [], dark: [] };
  for (const k of Object.values(rt.frame.kinds)) {
    if (!k?.logos?.length) continue;
    const kg = colourHexOf(rt.material, k.ground.value);
    if (!kg) continue;
    const lg = logoDirectGround(rt.material, k);
    if (!lg || lg.toLowerCase() !== kg.toLowerCase()) continue;
    const key = isDarkColour(lg) ? 'dark' : 'light';
    if (rt.material.logos[key]?.from === 'read') {
      const h = lg.toLowerCase();
      if (!directLogos[key].includes(h)) directLogos[key].push(h);
    }
  }
  const extra = learned
    ? `\n<meta name="zz-template-frame" content="learned">\n<script type="application/json" id="zz-template-layout">${JSON.stringify(learnedLayout(rt)).replace(/</g, '\\u003c')}</script>\n<script type="application/json" id="zz-template-slots">${JSON.stringify({ kinds: slots }).replace(/</g, '\\u003c')}</script>\n<script type="application/json" id="zz-template-logos">${JSON.stringify({ direct: directLogos }).replace(/</g, '\\u003c')}</script>`
    : '';
  return `<meta name="zz-template" content="${htmlAttr(rt.source.id)}">\n<meta name="zz-template-seal" content="${htmlAttr(seal)}">\n<script type="application/json" id="zz-template-pairs">${json}</script>${extra}`;
}
