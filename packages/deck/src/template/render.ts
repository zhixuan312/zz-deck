// Drawing from a template: its material as CSS names, its frame as CSS boxes and real elements.
// Every look string reaches HTML or CSS through a named writer in writers.ts.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fontPath, templateLogoPath } from './load.ts';
import { CORNER_NAMES } from './schema.ts';
import { learnedCss, learnedLayout, sourceBoxOf, stageBoxOf } from './geometry.ts';
import {
  base64Text, cssColor, cssCustomName, cssFamily, cssLength, cssNumber, cssPx, cssStack, cssStyle, cssWeight,
  htmlAttr, htmlText, isColourValue, isHexColour, isLengthValue,
} from './writers.ts';
import type { FrameJson, FrameKind, KindName, LogoValue, MaterialJson, ResolvedTemplate } from './types.ts';
import { KIND_NAMES } from './types.ts';
import { isDarkColour } from './pptx.ts';
import { prepareLearnedFonts } from '../subset.ts';

export const htmlEsc = htmlAttr;
const kebab = (s: string): string => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
function colourLuminance(hex: string): number {
  const h = hex.replace('#', '').slice(0, 6);
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
function colourContrast(a: string, b: string): number {
  const x = colourLuminance(a), y = colourLuminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function colourHexOf(m: MaterialJson, v: string): string | null {
  if (v.startsWith('#')) return isHexColour(v) ? v : null;
  const c = m.colors[v];
  return c && typeof c.value === 'string' && isHexColour(c.value) ? c.value : null;
}
// Their logo keeps its face: choose the light or dark logo by the ground under its own slot, not by the kind's flag.
function logoDarkFor(m: MaterialJson, k: FrameKind): boolean {
  let ground = colourHexOf(m, k.ground.value) ?? '#FFFFFF';
  const slot = k.logos[0]?.box;
  if (slot) {
    const cx = slot[0] + slot[2] / 2, cy = slot[1] + slot[3] / 2;
    for (const s of k.shapes) {
      const b = s.rect.box;
      if (cx >= b[0] && cx <= b[0] + b[2] && cy >= b[1] && cy <= b[1] + b[3]) {
        const f = colourHexOf(m, s.fill.value);
        if (f) ground = f;
      }
    }
  }
  return isDarkColour(ground);
}

export function stackValue(m: MaterialJson, id: string): string {
  const s = m.stacks[id];
  if (!s) throw new Error(`The template names no stack "${id}".`);
  return cssStack(s.value);
}

function dataUrl(file: string, mime: string): string {
  return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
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
    const rootTag = /<svg\b[^>]*>/i.exec(text)?.[0] ?? '';
    if (!/\sxmlns\s*=/.test(rootTag)) text = text.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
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

function kindSelector(kind: KindName): string {
  if (kind === 'cover') return '.slide:has(.cover)';
  if (kind === 'section') return '.slide:has(.section)';
  if (kind === 'dark') return '.slide[data-ground=night]';
  return '.slide';
}

function boxCss(b: [number, number, number, number]): string {
  return `left:${cssPx(b[0])};top:${cssPx(b[1])};width:${cssPx(b[2])};height:${cssPx(b[3])}`;
}

// The weight range a variable font holds (its fvar 'wght' axis), read from an sfnt, WOFF or WOFF2 file; null when it holds one weight.
function variableRange(data: Buffer): [number, number] | null {
  const fvarAxis = (t: Buffer): [number, number] | null => {
    if (t.length < 16 || t.toString('ascii', 0, 4) !== '\x00\x01\x00\x00') return null;
    const axes = t.readUInt16BE(4), count = t.readUInt16BE(8), size = t.readUInt16BE(10);
    for (let i = 0; i < count; i++) {
      const q = axes + i * size;
      if (q + 16 > t.length) break;
      if (t.toString('ascii', q, q + 4) === 'wght') return [Math.round(t.readInt32BE(q + 4) / 65536), Math.round(t.readInt32BE(q + 12) / 65536)];
    }
    return null;
  };
  try {
    if (data.length >= 44 && data.toString('ascii', 0, 4) === 'wOFF') {
      const num = data.readUInt16BE(12);
      for (let i = 0; i < num; i++) {
        const r = 44 + i * 20;
        if (r + 20 > data.length) break;
        if (data.toString('latin1', r, r + 4) === 'fvar') {
          const off = data.readUInt32BE(r + 4), comp = data.readUInt32BE(r + 8), orig = data.readUInt32BE(r + 12);
          if (off + comp > data.length) return null;
          const raw = data.subarray(off, off + comp);
          return fvarAxis(comp < orig ? zlib.inflateSync(raw) : raw);
        }
      }
      return null;
    }
    if (data.length >= 48 && data.toString('ascii', 0, 4) === 'wOF2') {
      const known = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];
      const MAX_WOFF2_RAW = 32 * 1024 * 1024;
      const u128 = (o: { p: number }): number => {
        let v = 0;
        for (let i = 0; i < 5; i++) {
          const c = data[o.p++];
          if (c === undefined) throw new Error('bad u128');
          v = v * 128 + (c & 0x7f);
          if (!(c & 0x80)) return v;
        }
        throw new Error('bad u128');
      };
      const num = data.readUInt16BE(12), entries: { tag: string; tl: number }[] = [];
      let pos = 48, total = 0;
      for (let i = 0; i < num; i++) {
        if (pos >= data.length) throw new Error('short WOFF2 directory');
        const flags = data[pos++]!, ti = flags & 0x3f, tr = (flags >> 6) & 3;
        let tag: string;
        if (ti === 63) { if (pos + 4 > data.length) throw new Error('short WOFF2 directory'); tag = data.toString('ascii', pos, pos + 4); pos += 4; }
        else tag = known[ti]!;
        if (!tag) throw new Error('unknown WOFF2 table');
        const o = { p: pos }; const orig = u128(o); pos = o.p; let tl = orig;
        if ((tag === 'glyf' || tag === 'loca') ? tr !== 3 : tr !== 0) { const o2 = { p: pos }; tl = u128(o2); pos = o2.p; }
        if (!Number.isSafeInteger(tl) || tl < 0) throw new Error('bad WOFF2 table length');
        total += tl;
        if (!Number.isSafeInteger(total) || total > MAX_WOFF2_RAW) throw new Error('WOFF2 table data is too large');
        entries.push({ tag, tl });
      }
      const compressed = data.readUInt32BE(20);
      if (compressed <= 0 || pos + compressed > data.length) throw new Error('short WOFF2 data');
      // Brotli output is capped at the bytes the table directory says it holds; a short result is not a font we can read.
      const raw = zlib.brotliDecompressSync(data.subarray(pos, pos + compressed), { maxOutputLength: total });
      if (raw.length !== total) return null;
      let at = 0;
      for (const e of entries) { if (e.tag === 'fvar') return fvarAxis(raw.subarray(at, at + e.tl)); at += e.tl; }
      return null;
    }
    const num = data.readUInt16BE(4);
    for (let i = 0; i < num; i++) {
      const p = 12 + i * 16;
      if (p + 16 > data.length) break;
      if (data.toString('ascii', p, p + 4) === 'fvar') {
        const off = data.readUInt32BE(p + 8), len = data.readUInt32BE(p + 12);
        if (off + len > data.length) return null;
        return fvarAxis(data.subarray(off, off + len));
      }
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

function variables(m: MaterialJson, f: FrameJson): string {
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
    `--table-head-color:${colour(p.tableHead.color.value)}`, `--table-head-ground:${colour(p.tableHead.ground.value)}`, `--table-head-rule:${colour(p.tableHead.rule.value)}`,
    `--fig-main:${color(p.figureMain.color.value)}`, `--fig-corner:${cssNumber(p.cornerFactor.value)}`,
    `--emphasis:${color(p.emphasis.color.value)}`, `--mark:${color(p.mark.color.value)}`,
  ].join(';');
  const shell: string[] = [];
  for (const part of ['bar', 'door', 'doc'] as const) {
    for (const [k, v] of Object.entries(m.shell[part])) shell.push(`--${part}-${cssCustomName(kebab(k))}:${cssColor(v.value)}`);
  }
  rules.push(`:root{${colorDecl};${stackDecl};--sans:${stackValue(m, 'sans')};--display:${stackValue(m, 'display')};--doc-sans:${stackValue(m, 'doc')};--mono:${stackValue(m, 'mono')};--fig-font:${figFace};${cornerDecl};--card-radius:var(--corner-card);--r1:var(--card-radius);--r2:var(--corner-r2);--r3:var(--corner-r3);${parts};${shell.join(';')}}`);
  if (p.title.align) rules.push(`.slide .head h2,.slide .cover>h1,.slide .section h1,.slide .statement h1{text-align:${p.title.align.value === 'center' ? 'center' : 'left'}}`);
  // A learned look reads its title alignment for each page kind; that kind's own value stands over the look's.
  const titleSel = { content: '.slide .head h2', cover: '.slide .cover>h1', section: '.slide .section h1', dark: '.slide .statement h1' } as const;
  for (const kind of KIND_NAMES) {
    const a = f.kinds[kind].title.align?.value;
    if (a === 'left' || a === 'center') rules.push(`${titleSel[kind]}{text-align:${a}}`);
  }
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
  rules.push(`.tpl-doc-frame{display:flex;align-items:center;gap:12px;margin-top:24px;font:var(--label-weight) 12px/16px var(--label-face);color:var(--doc-quiet)}`);
  rules.push(`.tpl-doc-frame .tpl-doc-logo img,.tpl-doc-frame .tpl-doc-logo svg{display:block;max-height:24px;width:auto}`);
  rules.push(`.tpl-doc-frame .tpl-doc-title-mark{display:block;width:44px;height:6px;background:var(--mark)}`);
  rules.push(`.tpl-doc-frame .tpl-doc-label{position:static;display:inline;font:inherit;color:inherit;white-space:normal;overflow:visible;pointer-events:auto}`);
  const light = m.logos.light.value, dark = m.logos.dark.value;
  if (JSON.stringify(light) !== JSON.stringify(dark)) {
    rules.push(`#door .tpl-sign-light{display:contents!important}#door .tpl-sign-dark{display:none!important}`);
    rules.push(`.slide .tpl-sign-dark{display:none}.slide .tpl-sign-light{display:contents}`);
    for (const kindName of KIND_NAMES) {
      if (!f.kinds[kindName].dark.value) continue;
      const sel = kindName === 'content' ? '.slide:not(:has(.cover)):not(:has(.section)):not([data-ground=night])' : kindSelector(kindName);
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

  // Material names that drive figure drawing.
  rules.push(`.fig text{font-family:var(--fig-font)}`);

  // Frame boxes, one kind at a time.
  for (const kindName of KIND_NAMES) {
    const k = f.kinds[kindName];
    const sel = kindSelector(kindName);
    const pair = m.textPairs[kindName];
    const ink = (name: string): string => name.startsWith('#') ? cssColor(name) : color(name);
    const inkVars = `--bg:${ink(k.ground.value)};--fg:${ink(pair.title.color.value)};--sub:${ink(pair.footer.color.value)};--body:${ink(pair.body.color.value)}${k.dark.value ? ';--rule:var(--on-deep-rule);--em:var(--on-deep)' : ''}`;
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
      rules.push(`${sel} .tpl-label{${boxCss(k.label.box)}}`);
    }
    if (k.titleMark) rules.push(`${sel} .tpl-title-mark{${boxCss(k.titleMark.box)}}`);
    k.logos.forEach((slot, i) => {
      // A logo slot at the frame's right edge draws its picture against that edge, in line with the rule and the body.
      const rightEdge = k.body.box[0] + k.body.box[2];
      const flushRight = slot.box[0] + slot.box[2] >= rightEdge - 2 && slot.box[0] > k.body.box[0] + k.body.box[2] / 2;
      rules.push(`${sel} .tpl-logo-${kindName}-${i}{${boxCss(slot.box)}${flushRight ? ';justify-content:flex-end' : ''}}`);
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
      const radius = shape.ellipse?.value ? 'border-radius:50%;' : shape.radius
        ? (isLengthValue(shape.radius.value) ? `border-radius:${cssLength(shape.radius.value)};`
          : (CORNER_NAMES as readonly string[]).includes(shape.radius.value) ? `border-radius:var(--corner-${cssCustomName(shape.radius.value)});`
            : (() => { throw new Error('A shape radius is not a length or a corner name.'); })())
        : '';
      rules.push(`${sel} .tpl-shape-${kindName}-${i}{${boxCss(shape.rect.box)};background:${colour(shape.fill.value)};${radius}}`);
    });
    k.pictures.forEach((pic, i) => {
      const fit = pic.fit?.value ?? 'cover';
      if (fit !== 'cover' && fit !== 'contain') throw new Error('A picture fit is cover or contain.');
      rules.push(`${sel} .tpl-picture-${kindName}-${i}{${boxCss(pic.box.box)};object-fit:${fit}}`);
    });
    (k.fixed ?? []).forEach((item, i) => {
      const fc = item.color ? `;color:${ink(item.color.value)}` : '';
      rules.push(`${sel} .tpl-fixed-${kindName}-${i}{${boxCss(item.box.box)}${fc}}`);
    });
  }
  // The cover logo slot sizes the product sign.
  const coverLogo = f.kinds.cover.logos[0];
  if (coverLogo) rules.push(`:root{--logo-w:${cssPx(coverLogo.box[2])};--logo-h:${cssPx(coverLogo.box[3])}}`);

  // The parts forms (numbers, table, section mark).
  const forms = m.forms;
  if (forms.table.value !== 'rules') {
    const t = forms.table.value;
    if (t === 'fill') {
      rules.push(`html:not(.reading) .table thead th{background:var(--table-head-ground);color:var(--table-head-color);border-bottom:0}`);
      rules.push(`html:not(.reading) .table :is(th,td):first-child{padding-left:24px}`);
    } else if (t === 'grid') {
      rules.push(`html:not(.reading) .table{border-top:1px solid var(--rule);border-left:1px solid var(--rule)}`);
      rules.push(`html:not(.reading) .table :is(th,td){border-right:1px solid var(--rule);border-bottom:1px solid var(--rule)}`);
      rules.push(`html:not(.reading) .table thead th{background:var(--table-head-ground);color:var(--table-head-color);border-bottom:1px solid var(--rule)}`);
      rules.push(`html:not(.reading) .table :is(th,td):first-child{padding-left:24px}`);
    } else if (t === 'zebra') {
      rules.push(`html:not(.reading) .table :is(th,td){border-bottom:0}`);
      rules.push(`html:not(.reading) .table thead th{border-bottom:1.5px solid var(--rule)}`);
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

export function renderCss(rt: ResolvedTemplate): string {
  const base = variables(rt.material, rt.frame);
  return rt.source.learnedFrom ? `${base}\n${learnedCss(rt)}` : base;
}

export function kindOfSlide(openTag: string, inner: string): KindName {
  if (/class="[^"]*\bcover\b/.test(inner)) return 'cover';
  if (/class="[^"]*\bsection\b/.test(inner)) return 'section';
  if (/data-ground="night"/.test(openTag)) return 'dark';
  return 'content';
}

function frameElements(kind: KindName, k: FrameKind, rt: ResolvedTemplate, hasSign: boolean, openTag: string, inner: string, learned: boolean): string {
  const out: string[] = [];
  if (k.label.text.value) out.push(`<p class="tpl-label">${htmlText(k.label.text.value)}</p>`);
  if (k.titleMark) out.push('<span class="tpl-title-mark" aria-hidden="true"></span>');
  const logos = rt.material.logos;
  if (logos.light.value.kind !== 'none' || logos.dark.value.kind !== 'none') {
    const markup = logos[logoDarkFor(rt.material, k) ? 'dark' : 'light'].value;
    if (!(kind === 'cover' && hasSign && !learned)) {
      k.logos.forEach((_slot, i) => out.push(`<span class="tpl-logo tpl-logo-${kind}-${i}" aria-hidden="true">${logoMarkup(rt, markup)}</span>`));
    }
  }
  // A picture of theirs is usually a background; their panels and bands stand over it.
  k.pictures.forEach((pic, i) => {
    const file = templateLogoPath(rt, pic.file.value);
    const ext = path.extname(file).toLowerCase();
    const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    out.push(`<img class="tpl-picture tpl-picture-${kind}-${i}" alt="" src="${dataUrl(file, mime)}">`);
  });
  k.shapes.forEach((_s, i) => out.push(`<span class="tpl-shape tpl-shape-${kind}-${i}" aria-hidden="true"></span>`));
  (k.fixed ?? []).forEach((item, i) => out.push(`<span class="tpl-fixed tpl-fixed-${kind}-${i}">${htmlText(item.text.value)}</span>`));
  void openTag; void inner;
  return out.join('');
}

export function injectFrame(pages: string, rt: ResolvedTemplate): string {
  const hasFrame = KIND_NAMES.some((k) => {
    const kind = rt.frame.kinds[k];
    return kind.label.text.value || kind.titleMark || kind.shapes.length || kind.pictures.length || kind.logos.length;
  });
  if (!hasFrame) return pages;
  return pages.replace(/<section\b([^>]*)>([\s\S]*?)<\/section>/g, (whole, attrs: string, inner: string) => {
    const open = `<section${attrs}>`;
    if (!/class="[^"]*\bslide\b/.test(open)) return whole;
    const kind = kindOfSlide(open, inner);
    const hasSign = /\bdata-sign\b/.test(inner);
    const extra = frameElements(kind, rt.frame.kinds[kind], rt, hasSign, open, inner, rt.source.learnedFrom !== null);
    return extra ? `${whole.replace(/<\/section>$/, '')}${extra}</section>` : whole;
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
      const b = sh.rect.box;
      if (cx >= b[0] && cx <= b[0] + b[2] && cy >= b[1] && cy <= b[1] + b[3]) {
        const f = resolveHex(sh.fill.value);
        if (f) g = f;
      }
    }
    return g;
  };
  const pairs: Record<string, Record<string, { c: string; g: string; t: boolean }>> = {};
  for (const kind of KIND_NAMES) {
    const k = rt.material.textPairs[kind];
    pairs[kind] = {};
    for (const role of ['title', 'body', 'footer'] as const) {
      const p = k[role];
      const theirs = (p.from === 'read' || p.from === 'measured')
        && (p.color.from === 'read' || p.color.from === 'measured')
        && (p.ground.from === 'read' || p.ground.from === 'measured');
      pairs[kind]![role] = { c: hexOf(p.color.value), g: hexOf(p.ground.value), t: theirs };
    }
    const ps = rt.frame.kinds[kind].pageStyle;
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
    for (const sh of fk.shapes) { const b = sh.rect.box; if (cx >= b[0] && cx <= b[0] + b[2] && cy >= b[1] && cy <= b[1] + b[3]) { const f = resolveHex(sh.fill.value); if (f) g = f; } }
    if (fg && g) {
      const rgb = (v: string): number[] => [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
      const a = fg.length === 9 ? parseInt(fg.slice(7, 9), 16) / 255 : 1;
      const f = rgb(fg), gr = rgb(g);
      const comp = '#' + f.map((v, i) => Math.round(v * a + gr[i]! * (1 - a)).toString(16).padStart(2, '0')).join('');
      pairs.section!.body = { c: comp, g: g.slice(0, 7), t: true };
    }
  }
  const json = JSON.stringify(pairs).replace(/</g, '\\u003c');
  const learned = rt.source.learnedFrom !== null;
  const slots = Object.fromEntries(KIND_NAMES.map((kind) => {
    const fk = rt.frame.kinds[kind];
    // A section page's chapter number stands in its own box, which counts as a frame slot for overlap checks.
    const body = (learned && kind === 'content') ? stageBoxOf(rt, kind) : (kind === 'section' && fk.number ? fk.number.box.box : fk.body.box);
    return [kind, { title: fk.title.box, body, label: fk.label.box, page: fk.page.box, source: learned ? sourceBoxOf(rt, kind) : fk.source.box }];
  }));
  const extra = learned
    ? `\n<meta name="zz-template-frame" content="learned">\n<script type="application/json" id="zz-template-layout">${JSON.stringify(learnedLayout(rt)).replace(/</g, '\\u003c')}</script>\n<script type="application/json" id="zz-template-slots">${JSON.stringify({ kinds: slots }).replace(/</g, '\\u003c')}</script>`
    : '';
  return `<meta name="zz-template" content="${htmlAttr(rt.source.id)}">\n<meta name="zz-template-seal" content="${htmlAttr(seal)}">\n<script type="application/json" id="zz-template-pairs">${json}</script>${extra}`;
}
