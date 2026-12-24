// The tab icon every page the package writes carries, embedded as a data URI in <link rel="icon">:
// Deck's own icon for our looks, the symbol cut from their logo for a learned look, and a small slide in their
// main colour when there is no symbol to cut. One rule, read from the pixels of the logo.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { PAYLOAD } from '../config.ts';
import { templateLogoPath, TEMPLATES_DIR } from './load.ts';
import type { MaterialJson, ResolvedTemplate } from './types.ts';
import { isHexColour } from './writers.ts';
import { contrast } from './soft.ts';
import { pngRgba, svgRaster, type Raster, type RgbaImage, type SvgDocument, type SvgNode } from './raster.ts';

const SVG_URI = 'data:image/svg+xml;base64,';
const PNG_URI = 'data:image/png;base64,';
const MAX_ADDED = 20 * 1024;
const fmt = (n: number): string => String(Math.round(n * 1000) / 1000);
const withinBudget = (uri: string): boolean => uri.length + 64 <= MAX_ADDED;

interface SymbolFind { x0: number; x1: number; y0: number; y1: number; standalone: boolean; whole: boolean }

function cornersPainted(r: Raster, x0: number, x1: number, y0: number, y1: number): boolean {
  const pw = x1 - x0 + 1, ph = y1 - y0 + 1;
  const dx = Math.max(1, Math.round(pw * 0.05)), dy = Math.max(1, Math.round(ph * 0.05));
  const left = Math.min(x1, x0 + dx), right = Math.max(x0, x1 - dx), top = Math.min(y1, y0 + dy), bottom = Math.max(y0, y1 - dy);
  return r.alpha[top * r.w + left]! > 0 && r.alpha[top * r.w + right]! > 0 && r.alpha[bottom * r.w + left]! > 0 && r.alpha[bottom * r.w + right]! > 0;
}

// The symbol on the pixels: the whole logo when it is about square, else its first piece from the left when a clear
// run of empty columns separates it from the rest and the piece is about square. A piece that fills its own box
// (its corners are painted) stands alone; any other stands on a tile.
function findSymbol(r: Raster): SymbolFind | null {
  const { w, h, alpha } = r;
  const occ = new Uint8Array(w);
  let minx = w, maxx = -1, miny = h, maxy = -1;
  for (let y = 0; y < h; y++) {
    const base = y * w;
    for (let x = 0; x < w; x++) {
      if (alpha[base + x]! > 0) {
        occ[x] = 1;
        if (x < minx) minx = x;
        if (x > maxx) maxx = x;
        if (y < miny) miny = y;
        if (y > maxy) maxy = y;
      }
    }
  }
  if (maxx < 0) return null;
  const square = (pw: number, ph: number): boolean => pw > 0 && ph > 0 && pw / ph >= 0.75 && pw / ph <= 1.33;
  if (square(maxx - minx + 1, maxy - miny + 1)) {
    return { x0: minx, x1: maxx, y0: miny, y1: maxy, standalone: cornersPainted(r, minx, maxx, miny, maxy), whole: true };
  }
  const runs: [number, number][] = [];
  for (let x = minx; x <= maxx;) {
    while (x <= maxx && !occ[x]) x++;
    if (x > maxx) break;
    const start = x;
    while (x <= maxx && occ[x]) x++;
    runs.push([start, x - 1]);
  }
  if (runs.length < 2) return null;
  // A clear gap is a run of empty columns at least 2% of the logo's height (and never one lone column).
  const gapMin = Math.max(2, Math.round(0.02 * h));
  const merged: [number, number][] = [];
  for (const run of runs) {
    const last = merged[merged.length - 1];
    if (last && run[0] - last[1] - 1 < gapMin) last[1] = run[1];
    else merged.push([run[0], run[1]]);
  }
  if (merged.length < 2) return null;
  const [s, e] = merged[0]!;
  let py0 = h, py1 = -1;
  for (let y = 0; y < h; y++) for (let x = s; x <= e; x++) if (alpha[y * w + x]! > 0) { if (y < py0) py0 = y; if (y > py1) py1 = y; }
  if (py1 < 0) return null;
  if (!square(e - s + 1, py1 - py0 + 1)) return null;
  return { x0: s, x1: e, y0: py0, y1: py1, standalone: cornersPainted(r, s, e, py0, py1), whole: false };
}

function cropPixels(img: RgbaImage, x0: number, y0: number, x1: number, y1: number, square: boolean): RgbaImage {
  const cw = x1 - x0, ch = y1 - y0;
  const crop = new Uint8Array(cw * ch * 4);
  for (let y = 0; y < ch; y++) crop.set(img.rgba.subarray(((y0 + y) * img.w + x0) * 4, ((y0 + y) * img.w + x1) * 4), y * cw * 4);
  if (!square) return { w: cw, h: ch, rgba: crop };
  const side = Math.max(cw, ch);
  const out = new Uint8Array(side * side * 4);
  const ox = Math.floor((side - cw) / 2), oy = Math.floor((side - ch) / 2);
  for (let y = 0; y < ch; y++) out.set(crop.subarray(y * cw * 4, (y + 1) * cw * 4), ((oy + y) * side + ox) * 4);
  return { w: side, h: side, rgba: out };
}

function resizePixels(img: RgbaImage, maxSide: number): RgbaImage {
  const m = Math.max(img.w, img.h);
  if (m <= maxSide) return img;
  const dw = Math.max(1, Math.round(img.w * maxSide / m)), dh = Math.max(1, Math.round(img.h * maxSide / m));
  const acc = new Float64Array(dw * dh * 4);
  const cnt = new Uint32Array(dw * dh);
  const src = img.rgba;
  for (let sy = 0; sy < img.h; sy++) {
    const dy = Math.min(dh - 1, Math.floor(sy * dh / img.h));
    for (let sx = 0; sx < img.w; sx++) {
      const dx = Math.min(dw - 1, Math.floor(sx * dw / img.w));
      const o = (sy * img.w + sx) * 4, a = src[o + 3]! / 255, d = dy * dw + dx;
      acc[d * 4] += src[o]! * a;
      acc[d * 4 + 1] += src[o + 1]! * a;
      acc[d * 4 + 2] += src[o + 2]! * a;
      acc[d * 4 + 3] += a;
      cnt[d]!++;
    }
  }
  const out = new Uint8Array(dw * dh * 4);
  for (let d = 0; d < dw * dh; d++) {
    const n = cnt[d]!;
    if (!n) continue;
    const a = acc[d * 4 + 3]!;
    if (a > 0) {
      out[d * 4] = Math.round(acc[d * 4]! / a);
      out[d * 4 + 1] = Math.round(acc[d * 4 + 1]! / a);
      out[d * 4 + 2] = Math.round(acc[d * 4 + 2]! / a);
    }
    out[d * 4 + 3] = Math.round((a / n) * 255);
  }
  return { w: dw, h: dh, rgba: out };
}

const CRC_TABLE = ((): Uint32Array => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function encodePng(img: RgbaImage): Buffer {
  const { w, h, rgba } = img;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function rawSvgNode(n: SvgNode): string {
  return n.self ? n.open : `${n.open}${n.inner}${n.close}`;
}
const localName = (name: string): string => { const i = name.indexOf(':'); return (i < 0 ? name : name.slice(i + 1)).toLowerCase(); };
const SHAPE_TAGS = new Set(['rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path']);
// Only the elements whose own drawn box meets the symbol's columns; a group is kept through the children it keeps.
// Invisible shapes, metadata and elements of an editor's own namespace are dropped from the cut icon.
function keepSvgNode(n: SvgNode, x0: number, x1: number, ns: Map<string, string>): string {
  const ln = localName(n.name);
  if (ln === 'defs' || ln === 'title' || ln === 'desc' || ln === 'metadata' || n.foreign) return '';
  const colon = n.name.indexOf(':');
  if (colon >= 0) {
    const uri = ns.get(n.name.slice(0, colon).toLowerCase());
    if (uri !== 'http://www.w3.org/2000/svg') return '';
  }
  const b = n.bbox;
  if (!b) {
    if (SHAPE_TAGS.has(ln) || ln === 'text' || ln === 'tspan' || ln === 'use') return '';
  } else if (b[2] < x0 - 1e-6 || b[0] > x1 + 1e-6) return '';
  if (!n.children.length) return rawSvgNode(n);
  const kids = n.children.map((c) => keepSvgNode(c, x0, x1, ns)).join('');
  if (!kids.trim()) return '';
  return `${n.open}${kids}${n.close}`;
}
function isWs(ch: string | undefined): boolean {
  if (ch === undefined) return false;
  const c = ch.charCodeAt(0);
  return c === 32 || c === 9 || c === 10 || c === 13 || c === 12 || c === 11 || c === 0xa0 || c === 0x1680
    || (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f || c === 0x3000 || c === 0xfeff;
}
function attrNameStart(ch: string | undefined): boolean {
  if (ch === undefined) return false;
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 58;
}
function attrNameChar(ch: string | undefined): boolean {
  if (ch === undefined) return false;
  const c = ch.charCodeAt(0);
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 58 || c === 45 || c === 46;
}
function xmlnsName(name: string): string | null {
  if (!name.startsWith('xmlns:') || name.length <= 6) return null;
  const first = name[6]!;
  const c = first.charCodeAt(0);
  if (!((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95)) return null;
  for (let i = 7; i < name.length; i++) {
    const k = name.charCodeAt(i);
    if (!((k >= 48 && k <= 57) || (k >= 65 && k <= 90) || (k >= 97 && k <= 122) || k === 95 || k === 46 || k === 45)) return null;
  }
  return name.slice(6).toLowerCase();
}
// Reads each attribute once, left to right; quoted values may hold any character.
function eachAttr(attrs: string, visit: (name: string, value: string, raw: string, quoted: boolean) => void): void {
  let i = 0; const L = attrs.length;
  while (i < L) {
    while (i < L && isWs(attrs[i])) i++;
    if (i >= L) break;
    const ns = i;
    if (!attrNameStart(attrs[i])) { i++; continue; }
    i++;
    while (i < L && attrNameChar(attrs[i])) i++;
    const name = attrs.slice(ns, i);
    let j = i;
    while (j < L && isWs(attrs[j])) j++;
    if (attrs[j] !== '=') { i = j > i ? j : i + 1; continue; }
    j++;
    while (j < L && isWs(attrs[j])) j++;
    const q = attrs[j];
    let value: string;
    if (q === '"' || q === "'") {
      j++;
      const vs = j;
      while (j < L && attrs[j] !== q) j++;
      value = attrs.slice(vs, j);
      if (j < L) j++;
      visit(name, value, attrs.slice(ns, j), true);
    } else {
      const vs = j;
      while (j < L && !isWs(attrs[j]) && attrs[j] !== '>') j++;
      value = attrs.slice(vs, j);
      visit(name, value, attrs.slice(ns, j), false);
    }
    i = j;
  }
}
function treeNamespaces(root: SvgNode): Map<string, string> {
  const ns = new Map<string, string>();
  const walk = (n: SvgNode): void => {
    eachAttr(n.attrs, (name, value, _raw, quoted) => {
      if (!quoted) return;
      const prefix = xmlnsName(name);
      if (prefix) ns.set(prefix, value.trim());
    });
    for (const c of n.children) walk(c);
  };
  walk(root);
  return ns;
}
// The root's inherited rendering attributes (fill, stroke, style, class and the rest) keep applying to the symbol.
const ROOT_RENDER_ATTRS = new Set(['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'opacity', 'color', 'style', 'class', 'transform', 'clip-rule', 'visibility', 'display', 'paint-order', 'vector-effect', 'shape-rendering']);
function rootRenderAttrs(attrs: string): string[] {
  const out: string[] = [];
  eachAttr(attrs, (name, _value, raw) => { if (ROOT_RENDER_ATTRS.has(name.toLowerCase())) out.push(raw); });
  return out;
}
function isNameChar(ch: string | undefined): boolean {
  if (ch === undefined) return false;
  const c = ch.charCodeAt(0);
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 46 || c === 45;
}
// Namespace declarations the kept markup uses (inkscape:label, xlink:href, svg:path), copied from the logo's
// declarations or given their standard URI, so the output is valid XML and every browser decodes it.
function namespacesFor(declared: Map<string, string>, content: string): string {
  const readDecls = (text: string): void => {
    let i = 0;
    while (i < text.length) {
      const p = text.indexOf('xmlns:', i);
      if (p < 0) break;
      i = p + 6;
      if (p > 0 && isNameChar(text[p - 1])) continue;
      const start = p + 6;
      let e = start;
      while (e < text.length && isNameChar(text[e])) e++;
      if (e === start) continue;
      const prefix = text.slice(start, e);
      let j = e;
      while (j < text.length && isWs(text[j])) j++;
      if (text[j] !== '=') continue;
      j++;
      while (j < text.length && isWs(text[j])) j++;
      const q = text[j];
      if (q !== '"' && q !== "'") continue;
      j++;
      const vs = j;
      while (j < text.length && text[j] !== q) j++;
      if (j >= text.length) break;
      declared.set(prefix.toLowerCase(), text.slice(vs, j).trim());
      i = j + 1;
    }
  };
  readDecls(content);
  const used = new Map<string, string>();
  let i = 0;
  while (i < content.length) {
    if (i === 0 || isWs(content[i - 1]) || content[i - 1] === '<') {
      const first = content[i]!;
      const c0 = first.charCodeAt(0);
      if (!((c0 >= 65 && c0 <= 90) || (c0 >= 97 && c0 <= 122) || c0 === 95)) { i++; continue; }
      let e = i + 1;
      while (e < content.length && isNameChar(content[e])) e++;
      if (content[e] === ':') {
        const local = content[e + 1];
        const c1 = local === undefined ? 0 : local.charCodeAt(0);
        if ((c1 >= 65 && c1 <= 90) || (c1 >= 97 && c1 <= 122) || c1 === 95) {
          const prefix = content.slice(i, e), key = prefix.toLowerCase();
          if (key !== 'xmlns' && key !== 'xml') { if (!used.has(key)) used.set(key, prefix); }
          i = e + 1;
          while (i < content.length && isNameChar(content[i])) i++;
          continue;
        }
      }
      i = e;
      continue;
    }
    i++;
  }
  const out: string[] = [];
  for (const [key, prefix] of used) {
    const uri = declared.get(key);
    if (uri !== undefined) out.push(` xmlns:${prefix}="${uri.replace(/"/g, '&quot;')}"`);
    else if (key === 'xlink') out.push(` xmlns:${prefix}="http://www.w3.org/1999/xlink"`);
    else if (key === 'svg') out.push(` xmlns:${prefix}="http://www.w3.org/2000/svg"`);
    else out.push(` xmlns:${prefix}="urn:zz-deck:${key}"`);
  }
  return out.join('');
}
// Rule 4: the icon must hold painted pixels in at least two distinct colours (its white tile included), and its
// symbol must fill at least half of the box's side; otherwise the small slide.
function guardRaster(rgba: Uint8Array, w: number, h: number, x0: number, y0: number, x1: number, y1: number, tiled: boolean): boolean {
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  if (!(bw > 0) || !(bh > 0)) return false;
  let px0 = Infinity, py0 = Infinity, px1 = -1, py1 = -1, painted = 0;
  const counts = new Map<string, number>();
  for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) {
      const o = (y * w + x) * 4;
      const a = rgba[o + 3]!;
      if (a < 128) continue;
      painted++;
      if (x < px0) px0 = x; if (x > px1) px1 = x; if (y < py0) py0 = y; if (y > py1) py1 = y;
      let r = rgba[o]!, g = rgba[o + 1]!, b = rgba[o + 2]!;
      if (tiled) { const al = a / 255; r = Math.round(r * al + 255 * (1 - al)); g = Math.round(g * al + 255 * (1 - al)); b = Math.round(b * al + 255 * (1 - al)); }
      const key = `${r >> 4},${g >> 4},${b >> 4}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  if (!painted) return false;
  const maxDim = Math.max(bw, bh);
  const need = tiled ? 0.625 * maxDim : maxDim / 2;
  if (px1 - px0 + 1 < need || py1 - py0 + 1 < need) return false;
  if (tiled) { const key = '15,15,15'; counts.set(key, (counts.get(key) || 0) + 64 * 64); painted += 64 * 64; }
  const minCount = Math.max(4, Math.ceil(painted * 0.005));
  let strong = 0;
  for (const n of counts.values()) if (n >= minCount) strong++;
  return strong >= 2;
}
function symbolSvg(doc: SvgDocument, sym: SymbolFind): string | null {
  const r = doc.raster, [vx, vy, vw, vh] = doc.vb;
  const sx0 = vx + (sym.x0 * vw) / r.w, sx1 = vx + ((sym.x1 + 1) * vw) / r.w;
  const sy0 = vy + (sym.y0 * vh) / r.h, sy1 = vy + ((sym.y1 + 1) * vh) / r.h;
  const cw = sx1 - sx0, ch = sy1 - sy0;
  if (!(cw > 0) || !(ch > 0)) return null;
  const treeNs = treeNamespaces(doc.root);
  const inner = doc.root.children.map((c) => keepSvgNode(c, sx0, sx1, treeNs)).join('');
  if (!inner.trim()) return null;
  const rootAttrs = rootRenderAttrs(doc.root.attrs);
  const content = rootAttrs.length ? `<g ${rootAttrs.join(' ')}>${inner}</g>` : inner;
  const ns = namespacesFor(treeNs, content);
  const vbAttr = `${fmt(sx0)} ${fmt(sy0)} ${fmt(cw)} ${fmt(ch)}`;
  if (sym.standalone) {
    const side = Math.max(cw, ch);
    const ox = (side - cw) / 2, oy = (side - ch) / 2;
    return `<svg xmlns="http://www.w3.org/2000/svg"${ns} viewBox="0 0 ${fmt(side)} ${fmt(side)}"><svg x="${fmt(ox)}" y="${fmt(oy)}" width="${fmt(cw)}" height="${fmt(ch)}" viewBox="${vbAttr}">${content}</svg></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg"${ns} viewBox="0 0 64 64"><rect width="64" height="64" rx="14.08" fill="#ffffff"/><svg x="6.4" y="6.4" width="51.2" height="51.2" viewBox="${vbAttr}" preserveAspectRatio="xMidYMid meet">${content}</svg></svg>`;
}
function sixHex(h: string): string {
  const s = h.replace('#', '');
  if (s.length === 3) return '#' + s.split('').map((c) => c + c).join('');
  return '#' + s.slice(0, 6);
}
function hexOf(m: MaterialJson, v: string | undefined): string | null {
  if (!v) return null;
  if (isHexColour(v)) return v;
  const c = m.colors?.[v];
  return c && typeof c.value === 'string' && isHexColour(c.value) ? c.value : null;
}
// Main colour: emphasis when the look read it from their file, else accent.
function mainColour(m: MaterialJson): string {
  const em = m.parts?.emphasis?.color;
  if (em && (em.from === 'read' || em.from === 'measured')) { const h = hexOf(m, em.value); if (h) return h; }
  const ec = m.colors?.['emphasis'];
  if (ec && (ec.from === 'read' || ec.from === 'measured') && isHexColour(ec.value)) return ec.value;
  return hexOf(m, m.colors?.['accent']?.value ?? 'accent') ?? hexOf(m, 'accent') ?? '#22242a';
}
// Rule 3: a small slide in their main colour, two bars in white or their ink when white does not reach 3:1.
function slideIcon(m: MaterialJson): string {
  const main = mainColour(m);
  const white = '#ffffff';
  const ink = hexOf(m, m.colors?.['ink']?.value ?? 'ink') ?? hexOf(m, 'ink') ?? '#000000';
  const bar = contrast(white, sixHex(main)) >= 3 ? white : ink;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="0" y="4" width="32" height="24" rx="5" fill="${main}"/><rect x="5" y="10" width="17" height="5" rx="1.5" fill="${bar}"/><rect x="5" y="18" width="9" height="5" rx="1.5" fill="${bar}"/></svg>`;
  const uri = SVG_URI + Buffer.from(svg, 'utf8').toString('base64');
  return withinBudget(uri) ? uri : '';
}
function deckIcon(m: MaterialJson): string {
  try {
    const uri = SVG_URI + fs.readFileSync(path.join(PAYLOAD, 'deck-icon.svg')).toString('base64');
    if (withinBudget(uri)) return uri;
  } catch { /* fall through to our small slide */ }
  return slideIcon(m);
}

// Deck's own icon is worn only by the ten looks that ship in the package's own templates folder. A look's place,
// not a value inside it, decides: a copy of general elsewhere, a hand-written look and the product example are not ours.
const SHIPPED_LOOKS = new Set(['general', 'cinnabar', 'cobalt-violet', 'green-earth', 'indigo', 'ink', 'malachite', 'tyrian-purple', 'verdigris', 'viridian']);
function isShippedLook(rt: ResolvedTemplate): boolean {
  const dir = path.resolve(rt.dir);
  return path.dirname(dir) === path.resolve(TEMPLATES_DIR) && SHIPPED_LOOKS.has(path.basename(dir));
}
/** The tab icon for a look, as a data URI: Deck's own for a look we ship, else the logo's symbol, else a small slide. */
export function tabIcon(rt: ResolvedTemplate): string {
  const m = rt.material;
  if (isShippedLook(rt)) return deckIcon(m);
  try { return learnedIcon(rt); } catch { return slideIcon(m); }
}
function learnedIcon(rt: ResolvedTemplate): string {
  const m = rt.material;
  const logo = m.logos?.light?.value;
  if (!logo || logo.kind !== 'img') return slideIcon(m);
  const ext = path.extname(logo.file).toLowerCase();
  if (ext !== '.png' && ext !== '.svg') return slideIcon(m);
  let bytes: Buffer;
  try { bytes = fs.readFileSync(templateLogoPath(rt, logo.file)); } catch { return slideIcon(m); }
  if (ext === '.png') {
    const img = pngRgba(bytes);
    if (!img) return slideIcon(m);
    const raster: Raster = { w: img.w, h: img.h, alpha: new Uint8Array(img.w * img.h) };
    for (let i = 0; i < raster.alpha.length; i++) raster.alpha[i] = img.rgba[i * 4 + 3]!;
    const sym = findSymbol(raster);
    if (!sym) return slideIcon(m);
    const crop = cropPixels(img, sym.x0, sym.y0, sym.x1 + 1, sym.y1 + 1, sym.standalone);
    if (!guardRaster(crop.rgba, crop.w, crop.h, 0, 0, crop.w - 1, crop.h - 1, !sym.standalone)) return slideIcon(m);
    // A symbol that stands alone is a square PNG at most 128 px a side; a tiled one keeps its crop inside the tile.
    const pngBytes = encodePng(resizePixels(crop, 128));
    if (sym.standalone) {
      const uri = PNG_URI + pngBytes.toString('base64');
      return withinBudget(uri) ? uri : slideIcon(m);
    }
    const pngUri = PNG_URI + pngBytes.toString('base64');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14.08" fill="#ffffff"/><image x="6.4" y="6.4" width="51.2" height="51.2" href="${pngUri}" preserveAspectRatio="xMidYMid meet"/></svg>`;
    const uri = SVG_URI + Buffer.from(svg, 'utf8').toString('base64');
    return withinBudget(uri) ? uri : slideIcon(m);
  }
  const doc = svgRaster(bytes, 512);
  if (!doc) return slideIcon(m);
  const sym = findSymbol(doc.raster);
  if (!sym) return slideIcon(m);
  if (!doc.raster.rgba || !guardRaster(doc.raster.rgba, doc.raster.w, doc.raster.h, sym.x0, sym.y0, sym.x1, sym.y1, !sym.standalone)) return slideIcon(m);
  const svg = symbolSvg(doc, sym);
  if (!svg) return slideIcon(m);
  const uri = SVG_URI + Buffer.from(svg, 'utf8').toString('base64');
  return withinBudget(uri) ? uri : slideIcon(m);
}
