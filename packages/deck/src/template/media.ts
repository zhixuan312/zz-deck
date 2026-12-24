// The proportions of a logo picture (PNG, SVG, JPEG or WebP), so its slot can be the size its picture actually fills.
import zlib from 'node:zlib';
import { TextDecoder } from 'node:util';
import { contrast } from './soft.ts';
function decodeSvgBytes(bytes: Buffer): string | null {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return null; }
}
export function imageAspect(bytes: Buffer, ext: string): number | null {
  const e = ext.toLowerCase();
  if (e === '.png') {
    if (bytes.length < 24 || bytes.readUInt32BE(0) !== 0x89504e47) return null;
    const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20);
    return w > 0 && h > 0 ? w / h : null;
  }
  if (e === '.svg') {
    const text = decodeSvgBytes(bytes);
    if (text === null) return null;
    const scan = scanSvg(text);
    if (!scan.ok || !scan.svg) return null;
    const attrs = scan.svg.attrs;
    const wRaw = attrOf(attrs, 'width'), hRaw = attrOf(attrs, 'height');
    const w = wRaw === undefined ? null : svgLength(wRaw), h = hRaw === undefined ? null : svgLength(hRaw);
    if (w && h && w > 0 && h > 0) return w / h;
    const vbRaw = attrOf(attrs, 'viewBox');
    if (vbRaw !== undefined) {
      const nums = parseNumberList(vbRaw);
      if (nums && nums.length === 4 && nums[2]! > 0 && nums[3]! > 0) return nums[2]! / nums[3]!;
    }
    return null;
  }
  if (e === '.jpg' || e === '.jpeg') {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) { i++; continue; }
      const marker = bytes[i + 1]!;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const h = bytes.readUInt16BE(i + 5), w = bytes.readUInt16BE(i + 7);
        return w > 0 && h > 0 ? w / h : null;
      }
      const len = bytes.readUInt16BE(i + 2);
      if (len < 2) break;
      i += 2 + len;
    }
    return null;
  }
  if (e === '.webp' && bytes.length >= 30 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    const kind = bytes.toString('ascii', 12, 16);
    if (kind === 'VP8X') {
      const w = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
      const h = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
      return w > 0 && h > 0 ? w / h : null;
    }
    if (kind === 'VP8 ' && bytes.length >= 30) {
      const w = bytes.readUInt16LE(26) & 0x3fff, h = bytes.readUInt16LE(28) & 0x3fff;
      return w > 0 && h > 0 ? w / h : null;
    }
    if (kind === 'VP8L' && bytes.length >= 25) {
      const b = bytes.readUInt32LE(21);
      const w = (b & 0x3fff) + 1, h = ((b >> 14) & 0x3fff) + 1;
      return w > 0 && h > 0 ? w / h : null;
    }
  }
  return null;
}
// The width a logo of that aspect fills at the slot's height, capped by the slot's widest room.
export function logoSlotWidth(bytes: Buffer, ext: string, height: number, maxWidth = 320): number {
  const a = imageAspect(bytes, ext);
  if (!a) return maxWidth;
  return Math.max(24, Math.min(maxWidth, Math.round(height * a)));
}

export interface VisibleBox { imgW: number; imgH: number; left: number; top: number; right: number; bottom: number }
const FULL = (w: number, h: number): VisibleBox => ({ imgW: w, imgH: h, left: 0, top: 0, right: 0, bottom: 0 });
// A PNG is decoded only up to a bounded pixel count, and its inflate output is capped at the exact bytes that
// size needs; a chunk or stream that ends early is not decodable, never a reason to loop past the data.
export const MAX_PNG_PIXELS = 4_000_000;
export const MAX_PNG_DIM = 8192;
const MAX_PNG_NEEDED = 32 * 1024 * 1024;
type PngDecode = { box: VisibleBox; colours?: string[] } | { full: VisibleBox; colours?: string[] } | { issue: string };
function decodePng(bytes: Buffer, wantColours = false): PngDecode {
  if (bytes.length < 8 || bytes.readUInt32BE(0) !== 0x89504e47 || bytes.readUInt32BE(4) !== 0x0d0a1a0a) return { issue: 'the file is not a PNG' };
  if (bytes.length < 33 || bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR') return { issue: 'the PNG has no readable header' };
  const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20), depth = bytes[24]!, ctype = bytes[25]!, interlace = bytes[28]!;
  if (!w || !h) return { issue: 'the PNG has no size' };
  if (w > MAX_PNG_DIM || h > MAX_PNG_DIM || w * h > MAX_PNG_PIXELS) {
    return { issue: `the PNG is too large (${w} x ${h} pixels; the limit is ${MAX_PNG_PIXELS} pixels and ${MAX_PNG_DIM} a side)` };
  }
  const ch = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[ctype];
  if (depth !== 8 || interlace !== 0 || !ch) return { full: FULL(w, h) };
  const idat: Buffer[] = [];
  let sawIdat = false, i = 8, first = true;
  while (i + 12 <= bytes.length) {
    const len = bytes.readUInt32BE(i), type = bytes.toString('ascii', i + 4, i + 8);
    if (i + 12 + len > bytes.length) return { issue: 'the PNG data cannot be decoded (a chunk runs past the end)' };
    if (first) {
      if (type !== 'IHDR' || len !== 13) return { issue: 'the PNG has no readable header' };
      first = false;
    }
    if (type === 'IDAT') { sawIdat = true; idat.push(bytes.subarray(i + 8, i + 8 + len)); }
    i += 12 + len;
    if (type === 'IEND') break;
  }
  if (!sawIdat || !idat.length) return { issue: 'the PNG data cannot be decoded (no image data)' };
  const stride = w * ch, needed = h * (stride + 1);
  if (!Number.isSafeInteger(needed) || needed > MAX_PNG_NEEDED) return { issue: `the PNG is too large (${w} x ${h} pixels)` };
  let raw: Buffer;
  try {
    raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: needed });
  } catch {
    return { issue: 'the PNG data cannot be decoded' };
  }
  if (raw.length !== needed) return { issue: 'the PNG data cannot be decoded (short image data)' };
  const bpp = ch;
  let prev = Buffer.alloc(stride), p = 0;
  let minx = w, miny = h, maxx = -1, maxy = -1;
  const rows: Buffer[] | null = wantColours ? [] : null;
  for (let y = 0; y < h; y++) {
    if (p + 1 + stride > raw.length) return { issue: 'the PNG data cannot be decoded (short image data)' };
    const f = raw[p++]!;
    if (f > 4) return { issue: 'the PNG data cannot be decoded (bad filter)' };
    const line = Buffer.from(raw.subarray(p, p + stride)); p += stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? line[x - bpp]! : 0, b = prev[x]!, c = x >= bpp ? prev[x - bpp]! : 0;
      if (f === 1) line[x] = (line[x]! + a) & 255;
      else if (f === 2) line[x] = (line[x]! + b) & 255;
      else if (f === 3) line[x] = (line[x]! + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        line[x] = (line[x]! + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
    }
    if (ch === 4 || ch === 6) {
      for (let x = 0; x < w; x++) {
        const alpha = line[x * bpp + bpp - 1]!;
        if (alpha > 0) { if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; }
      }
    }
    if (rows) rows.push(Buffer.from(line));
    prev = line;
  }
  let colours: string[] | undefined;
  if (rows && ctype !== 3) {
    const set = new Set<string>();
    const hex2 = (n: number): string => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    const rgbAt = (line: Buffer, x: number): string => {
      if (ctype === 6 || ctype === 2) return `#${hex2(line[x * bpp]!)}${hex2(line[x * bpp + 1]!)}${hex2(line[x * bpp + 2]!)}`.toUpperCase();
      const g = line[x * bpp]!;
      return `#${hex2(g)}${hex2(g)}${hex2(g)}`.toUpperCase();
    };
    const hasAlpha = ctype === 4 || ctype === 6;
    const alphaAt = (line: Buffer, x: number): number => hasAlpha ? line[x * bpp + bpp - 1]! : 255;
    for (let y = 0; y < h; y++) {
      const line = rows[y]!;
      for (let x = 0; x < w; x++) {
        if (alphaAt(line, x) === 0) continue;
        const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
        const exposed = hasAlpha
          ? edge || alphaAt(rows[y - 1]!, x) === 0 || alphaAt(rows[y + 1]!, x) === 0 || alphaAt(line, x - 1) === 0 || alphaAt(line, x + 1) === 0
          : edge;
        if (exposed) set.add(rgbAt(line, x));
      }
    }
    colours = [...set].sort();
  }
  if (maxx < 0) return { full: FULL(w, h), ...(colours ? { colours } : {}) };
  return { box: { imgW: w, imgH: h, left: minx, top: miny, right: w - 1 - maxx, bottom: h - 1 - maxy }, ...(colours ? { colours } : {}) };
}
/** Why a PNG cannot be decoded safely (too large or broken), or null when it can be drawn (or is a format the browser draws but we do not decode). */
export function pngIssue(bytes: Buffer): string | null {
  const r = decodePng(bytes);
  return 'issue' in r ? r.issue : null;
}
// The picture's own rectangle and the transparent margin on each side (PNG alpha; other types as their full frame).
export function imageVisibleBox(bytes: Buffer, ext: string): VisibleBox | null {
  const e = ext.toLowerCase();
  const aspect = imageAspect(bytes, ext);
  if (!aspect) return null;
  if (e !== '.png') {
    const w = 1000, h = Math.round(1000 / aspect);
    return FULL(w, h);
  }
  if (bytes.length < 33 || bytes.readUInt32BE(0) !== 0x89504e47) return null;
  const r = decodePng(bytes);
  if ('issue' in r) return null;
  return 'full' in r ? r.full : r.box;
}

// The colours a logo shows against the page: SVG shapes not enclosed by another coloured shape; PNG opaque pixels on the silhouette.
const HEX6 = /^#[0-9a-fA-F]{6}$/;
function normColour(v: string | undefined | null, inherited: string): string | null {
  const raw = (v ?? '').trim();
  const value = raw === '' ? inherited : raw;
  if (!value || value === 'none' || value === 'transparent' || value.startsWith('url(') || value === 'currentColor') return null;
  if (/^#[0-9a-fA-F]{3}$/.test(value)) return ('#' + value[1]! + value[1]! + value[2]! + value[2]! + value[3]! + value[3]!).toUpperCase();
  if (/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(value)) {
    if (value.length === 9 && value.slice(7).toUpperCase() === '00') return null;
    return value.slice(0, 7).toUpperCase();
  }
  return null;
}
// Bounds on a logo SVG's whole reading: size, elements, nesting, path length and use chains.
export const MAX_SVG_BYTES = 512 * 1024;
export const MAX_SVG_ELEMENTS = 2000;
export const MAX_SVG_DEPTH = 64;
export const MAX_SVG_PATH_CHARS = 20000;
export const MAX_SVG_USE_CHAIN = 8;
export const MAX_SVG_SHAPES = 1000;
interface RasterBudget { points: number; ops: number; pathChars: number; read: number; over: boolean }
const MAX_RASTER_READ_STEPS = 16_000_000;
function spendRead(b: RasterBudget | undefined, n: number): boolean {
  if (!b) return true;
  b.read += n;
  if (b.read > MAX_RASTER_READ_STEPS) { b.over = true; return false; }
  return true;
}
function isWsChar(ch: string | undefined): boolean {
  if (ch === undefined) return false;
  const c = ch.charCodeAt(0);
  return c === 32 || c === 9 || c === 10 || c === 13 || c === 12 || c === 11 || c === 0xa0 || c === 0x1680
    || (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f || c === 0x3000 || c === 0xfeff;
}
function isDigit(ch: string | undefined): boolean {
  if (ch === undefined) return false;
  const c = ch.charCodeAt(0);
  return c >= 48 && c <= 57;
}
function isAsciiLetter(ch: string | undefined): boolean {
  if (ch === undefined) return false;
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}
// Forward-only SVG number scanner: sign, digits with optional decimal, or leading decimal; optional exponent with digits.
function scanNumberAt(s: string, start: number, budget?: RasterBudget): number {
  let i = start; const L = s.length;
  if (i < L && (s[i] === '+' || s[i] === '-')) i++;
  let digits = 0;
  while (i < L && isDigit(s[i])) { i++; digits++; }
  if (i < L && s[i] === '.') {
    i++;
    while (i < L && isDigit(s[i])) { i++; digits++; }
  }
  if (digits === 0) { spendRead(budget, i - start); return -1; }
  if (i < L && (s[i] === 'e' || s[i] === 'E')) {
    let j = i + 1;
    if (j < L && (s[j] === '+' || s[j] === '-')) j++;
    let ed = 0;
    while (j < L && isDigit(s[j])) { j++; ed++; }
    if (ed > 0) i = j;
  }
  spendRead(budget, i - start);
  return i;
}
function trimCounted(raw: string, budget?: RasterBudget): string {
  spendRead(budget, raw.length);
  return raw.trim();
}
function parseNumberToken(raw: string, budget?: RasterBudget): number | null {
  const t = trimCounted(raw, budget);
  if (!t) return null;
  const end = scanNumberAt(t, 0, budget);
  if (end !== t.length) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
function stripUnit(t: string, unit: string): string | null {
  if (t.length <= unit.length) return null;
  if (t.slice(-unit.length).toLowerCase() !== unit) return null;
  const body = t.slice(0, -unit.length);
  if (!body || isWsChar(body[body.length - 1])) return null;
  return body;
}
function svgLength(raw: string | undefined, budget?: RasterBudget): number | null {
  if (raw === undefined) return null;
  const t = trimCounted(raw, budget);
  const body = t.length >= 2 && t.slice(-2).toLowerCase() === 'px' ? stripUnit(t, 'px') : t;
  if (body === null) return null;
  return parseNumberToken(body, budget);
}
function parseNumberList(text: string, budget?: RasterBudget): number[] | null {
  spendRead(budget, text.length);
  const out: number[] = [];
  let i = 0; const L = text.length;
  while (i < L) {
    while (i < L && isWsChar(text[i])) i++;
    if (i < L && text[i] === ',') {
      if (!out.length) return null;
      i++;
      while (i < L && isWsChar(text[i])) i++;
      if (i >= L) return null;
    }
    if (i >= L) break;
    const end = scanNumberAt(text, i, budget);
    if (end < 0) return null;
    const v = Number(text.slice(i, end));
    if (!Number.isFinite(v)) return null;
    out.push(v);
    i = end;
    if (i < L && !isWsChar(text[i]) && text[i] !== ',') return null;
  }
  return out;
}
export interface SvgAttr { name: string; value: string; raw: string }
export interface SvgNode { name: string; attrs: string; pairs: SvgAttr[]; open: string; close: string; inner: string; self: boolean; children: SvgNode[]; bbox?: [number, number, number, number]; foreign?: boolean }
// The local part of an SVG name: svg:path is path, its prefix a namespace detail.
const localName = (name: string): string => { const i = name.indexOf(':'); return (i < 0 ? name : name.slice(i + 1)).toLowerCase(); };
interface SvgScan { top: SvgNode; svg: SvgNode | null; ok: boolean; hasInstruction: boolean; hasDoctype: boolean; scriptContent: boolean; issue: string | null }
interface SvgTagParts { closing: boolean; name: string; attrs: string; pairs: SvgAttr[]; self: boolean }
const isXmlWs = (ch: string | undefined): boolean => ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n';
const isXmlChar = (cp: number): boolean => cp === 0x9 || cp === 0xa || cp === 0xd || (cp >= 0x20 && cp <= 0xd7ff) || (cp >= 0xe000 && cp <= 0xfffd) || (cp >= 0x10000 && cp <= 0x10ffff);
// An attribute value as the XML parser gives it: literal tab, newline and carriage return become spaces (a CRLF pair
// one space), and character and the five predefined entity references are decoded once. Anything else is not XML.
function decodeXmlAttr(raw: string): string | null {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]!;
    if (c === '&') {
      const semi = raw.indexOf(';', i + 1);
      if (semi < 0) return null;
      const ref = raw.slice(i + 1, semi);
      if (ref.startsWith('#')) {
        let cp: number;
        if (ref[1] === 'x') {
          if (!/^[0-9a-fA-F]+$/.test(ref.slice(2))) return null;
          cp = parseInt(ref.slice(2), 16);
        } else {
          if (!/^[0-9]+$/.test(ref.slice(1))) return null;
          cp = parseInt(ref.slice(1), 10);
        }
        if (!Number.isFinite(cp) || !isXmlChar(cp)) return null;
        out += String.fromCodePoint(cp);
      } else if (ref === 'amp') out += '&';
      else if (ref === 'lt') out += '<';
      else if (ref === 'gt') out += '>';
      else if (ref === 'quot') out += '"';
      else if (ref === 'apos') out += "'";
      else return null;
      i = semi;
    } else if (c === '\r') {
      if (raw[i + 1] === '\n') i++;
      out += ' ';
    } else if (c === '\n' || c === '\t') out += ' ';
    else out += c;
  }
  return out;
}
// The XML whitespace character references (#x9, #xA, #xD, #x20), written in decimal or hex, as they stand in a raw value.
function whitespaceRefCode(ref: string): number | null {
  if (!ref.startsWith('#')) return null;
  let cp: number;
  if (ref[1] === 'x') {
    if (!/^[0-9a-fA-F]+$/.test(ref.slice(2))) return null;
    cp = parseInt(ref.slice(2), 16);
  } else {
    if (!/^[0-9]+$/.test(ref.slice(1))) return null;
    cp = parseInt(ref.slice(1), 10);
  }
  return cp === 9 || cp === 10 || cp === 13 || cp === 32 ? cp : null;
}
function onlyWhitespaceRefs(raw: string): boolean {
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== '&') continue;
    const semi = raw.indexOf(';', i + 1);
    if (semi < 0 || whitespaceRefCode(raw.slice(i + 1, semi)) === null) return false;
    i = semi;
  }
  return true;
}
// The XML declaration's pseudo-attributes, read once: version first, then optional encoding and standalone.
function parseXmlDeclaration(text: string, start: number, end: number): { ok: boolean; encoding: string | null } {
  const attrs: [string, string][] = [];
  let i = start;
  const skipWs = (): boolean => { const before = i; while (i < end && isXmlWs(text[i])) i++; return i > before; };
  skipWs();
  while (i < end) {
    const ns = i;
    if (!isSvgNameStart(text[i])) return { ok: false, encoding: null };
    i++;
    while (i < end && isSvgNameChar(text[i])) i++;
    const name = text.slice(ns, i);
    skipWs();
    if (i >= end || text[i] !== '=') return { ok: false, encoding: null };
    i++;
    skipWs();
    const q = text[i];
    if (q !== '"' && q !== "'") return { ok: false, encoding: null };
    i++;
    const vs = i;
    while (i < end && text[i] !== q) i++;
    if (i >= end) return { ok: false, encoding: null };
    attrs.push([name, text.slice(vs, i)]);
    i++;
    if (i < end && !skipWs()) return { ok: false, encoding: null };
  }
  if (!attrs.length) return { ok: false, encoding: null };
  let versionSeen = false, standaloneSeen = false;
  let encoding: string | null = null;
  for (let k = 0; k < attrs.length; k++) {
    const [name, value] = attrs[k]!;
    if (name === 'version') {
      if (versionSeen || k !== 0 || !/^1\.[0-9]+$/.test(value)) return { ok: false, encoding: null };
      versionSeen = true;
    } else if (name === 'encoding') {
      if (!versionSeen || encoding !== null || standaloneSeen || !/^[A-Za-z][A-Za-z0-9._-]*$/.test(value)) return { ok: false, encoding: null };
      encoding = value;
    } else if (name === 'standalone') {
      if (!versionSeen || standaloneSeen || (value !== 'yes' && value !== 'no')) return { ok: false, encoding: null };
      standaloneSeen = true;
    } else return { ok: false, encoding: null };
  }
  if (!versionSeen) return { ok: false, encoding: null };
  return { ok: true, encoding };
}
function declarationEncodingIssue(encoding: string | null): string | null {
  if (encoding === null) return null;
  const e = encoding.toLowerCase();
  if (e === 'utf-8' || e === 'us-ascii') return null;
  return 'the logo SVG has an XML declaration with an encoding other than UTF-8 or US-ASCII';
}
const isSvgNameStart = (ch: string | undefined): boolean => ch !== undefined && (isAsciiLetter(ch) || ch === '_');
const isSvgNameChar = (ch: string | undefined): boolean => {
  if (ch === undefined) return false;
  const c = ch.charCodeAt(0);
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 58 || c === 45 || c === 46;
};
// One XML tag, read forward once: a closing tag has only a name, an open tag has quoted attributes, no duplicates.
function parseTagXml(tag: string, budget?: RasterBudget): SvgTagParts | null {
  spendRead(budget, tag.length);
  const L = tag.length;
  if (L < 3 || tag[0] !== '<' || tag[L - 1] !== '>') return null;
  let i = 1;
  let closing = false;
  if (tag[i] === '/') { closing = true; i++; }
  if (!isSvgNameStart(tag[i])) return null;
  const nameStart = i;
  i++;
  while (i < L - 1 && isSvgNameChar(tag[i])) i++;
  const name = tag.slice(nameStart, i).toLowerCase();
  if (closing) {
    while (i < L - 1 && isWsChar(tag[i])) i++;
    if (i !== L - 1) return null;
    return { closing: true, name, attrs: '', pairs: [], self: false };
  }
  const nameEnd = i;
  const pairs: SvgAttr[] = [];
  const seen = new Set<string>();
  let self = false;
  let closed = false;
  while (i < L) {
    let sawWs = false;
    while (i < L && isWsChar(tag[i])) { i++; sawWs = true; }
    if (i >= L) return null;
    const c = tag[i]!;
    if (c === '>') { i++; closed = true; break; }
    if (c === '/') {
      if (tag[i + 1] !== '>') return null;
      self = true; i += 2; closed = true; break;
    }
    if (!sawWs) return null;
    if (!isSvgNameStart(tag[i])) return null;
    const as = i;
    i++;
    while (i < L && isSvgNameChar(tag[i])) i++;
    const aname = tag.slice(as, i);
    while (i < L && isWsChar(tag[i])) i++;
    if (tag[i] !== '=') return null;
    i++;
    while (i < L && isWsChar(tag[i])) i++;
    const q = tag[i];
    if (q !== '"' && q !== "'") return null;
    i++;
    const vs = i;
    while (i < L && tag[i] !== q) i++;
    if (i >= L) return null;
    const rawValue = tag.slice(vs, i);
    i++;
    const key = aname.toLowerCase();
    if (seen.has(key)) return null;
    seen.add(key);
    const value = decodeXmlAttr(rawValue);
    if (value === null) return null;
    pairs.push({ name: aname, value, raw: rawValue });
  }
  if (!closed) return null;
  const contentEnd = self ? L - 2 : L - 1;
  const attrs = tag.slice(nameEnd, contentEnd).trim();
  return { closing: false, name, attrs, pairs, self };
}
// The one reader of an SVG file. Comments, CDATA and processing instructions end where an XML parser ends them
// (a processing instruction at ?>, not at its first >), so what the safety check sees and what the icon measures
// is the same tree of elements and attributes. A DOCTYPE or entity declaration is not a well-formed logo SVG.
function scanSvg(text: string, budget?: RasterBudget): SvgScan {
  const top: SvgNode = { name: '#root', attrs: '', pairs: [], open: '', close: '', inner: '', self: false, children: [] };
  const n = text.length;
  const stack: SvgNode[] = [top];
  const starts: number[] = [0];
  let i = 0, svg: SvgNode | null = null, rootClosed = false, styleDepth = 0;
  let ok = true, hasInstruction = false, hasDoctype = false, prologOnlyWs = true, scriptContent = false;
  let issue: string | null = null;
  while (i < n) {
    if (budget && budget.over) { ok = false; break; }
    const lt = text.indexOf('<', i);
    const end = lt < 0 ? n : lt;
    if (stack.length === 1) {
      for (let k = i; k < end; k++) {
        const c = text[k]!;
        if (!isWsChar(c) && c !== '\uFEFF') { ok = false; break; }
      }
      if (!ok) break;
    }
    if (lt < 0) break;
    spendRead(budget, end - i + 1);
    if (text.startsWith('<!--', lt)) {
      const e = text.indexOf('-->', lt + 4);
      if (e < 0) { ok = false; break; }
      spendRead(budget, e + 3 - lt);
      i = e + 3; prologOnlyWs = false; continue;
    }
    if (text.startsWith('<![CDATA[', lt)) {
      const e = text.indexOf(']]>', lt + 9);
      if (e < 0) { ok = false; break; }
      spendRead(budget, e + 3 - lt);
      if (hasJavascriptScheme(text.slice(lt + 9, e))) scriptContent = true;
      i = e + 3; prologOnlyWs = false; continue;
    }
    if (text.startsWith('<?', lt)) {
      const e = text.indexOf('?>', lt + 2);
      if (e < 0) { ok = false; break; }
      spendRead(budget, e + 2 - lt);
      let te = lt + 2;
      if (isSvgNameStart(text[te])) {
        te++;
        while (te < e && isSvgNameChar(text[te])) te++;
      }
      const rawTarget = text.slice(lt + 2, te);
      const target = rawTarget.toLowerCase();
      const isDecl = target === 'xml' && prologOnlyWs && svg === null && !rootClosed && !hasInstruction && !hasDoctype && top.children.length === 0;
      if (isDecl) {
        if (rawTarget !== 'xml') { ok = false; break; }
        const decl = parseXmlDeclaration(text, te, e);
        if (!decl.ok) { ok = false; break; }
        const encIssue = declarationEncodingIssue(decl.encoding);
        if (encIssue) { ok = false; issue = encIssue; break; }
      } else if (target === 'xml') { ok = false; break; }
      else {
        hasInstruction = true;
        if (hasJavascriptScheme(text.slice(lt + 2, e))) scriptContent = true;
      }
      i = e + 2; prologOnlyWs = false; continue;
    }
    if (text.startsWith('<!', lt)) {
      hasDoctype = true; ok = false; break;
    }
    let j = lt + 1, q = '';
    while (j < n) {
      const c = text[j]!;
      spendRead(budget, 1);
      if (q) { if (c === q) q = ''; }
      else if (c === '"' || c === "'") q = c;
      else if (c === '>') break;
      j++;
    }
    if (j >= n) { ok = false; break; }
    const rawTag = text.slice(lt, j + 1);
    const tp = parseTagXml(rawTag, budget);
    if (!tp) { ok = false; break; }
    const after = j + 1;
    if (tp.closing) {
      if (stack.length <= 1) { ok = false; break; }
      const node = stack[stack.length - 1]!;
      if (node.name !== tp.name) { ok = false; break; }
      const startPos = starts[starts.length - 1]!;
      stack.pop(); starts.pop();
      node.close = rawTag;
      const ln = localName(node.name);
      // The outermost style's content already holds any nested style's tags and text, so scan it once.
      if (ln === 'style' ? styleDepth === 1 : !node.children.length) node.inner = text.slice(startPos, lt);
      if (ln === 'style') styleDepth--;
      if (stack.length === 1) rootClosed = true;
      i = after; prologOnlyWs = false; continue;
    }
    if (stack.length === 1) {
      if (rootClosed || svg !== null || localName(tp.name) !== 'svg') { ok = false; break; }
    }
    const node: SvgNode = { name: tp.name, attrs: tp.attrs, pairs: tp.pairs, open: rawTag, close: '', inner: '', self: tp.self, children: [] };
    stack[stack.length - 1]!.children.push(node);
    if (stack.length === 1) svg = node;
    if (!tp.self) { stack.push(node); starts.push(after); if (localName(tp.name) === 'style') styleDepth++; }
    i = after; prologOnlyWs = false;
  }
  if (stack.length !== 1) ok = false;
  if (!svg) ok = false;
  if (budget && budget.over) ok = false;
  return { top, svg, ok, hasInstruction, hasDoctype, scriptContent, issue };
}
function isEventAttrName(name: string): boolean {
  return name.length > 2 && name.charCodeAt(0) === 111 && name.charCodeAt(1) === 110 && isAsciiLetter(name[2]);
}
function isXmlnsDecl(name: string): boolean {
  const l = name.toLowerCase();
  return l === 'xmlns' || l.startsWith('xmlns:');
}
// A scheme as a URL parser reads it: tabs and newlines are dropped and outer controls trimmed before javascript:.
function hasJavascriptScheme(value: string): boolean {
  let s = '';
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c !== 9 && c !== 10 && c !== 13) s += value[i];
  }
  s = s.toLowerCase();
  let a = 0, b = s.length;
  while (a < b && s.charCodeAt(a) <= 0x20) a++;
  while (b > a && s.charCodeAt(b - 1) <= 0x20) b--;
  s = s.slice(a, b);
  if (s.startsWith('javascript:')) return true;
  let i = 0;
  while (i < s.length) {
    const p = s.indexOf('javascript', i);
    if (p < 0) return false;
    let j = p + 10;
    while (j < s.length && isWsChar(s[j])) j++;
    if (s[j] === ':') return true;
    i = p + 1;
  }
  return false;
}
const PLAIN_HREF_ID = /^[\p{L}\p{N}\p{M}_.:-]+$/u;
const EMBEDDED_RASTER_PREFIX = /^data:image\/(?:png|jpe?g|webp|gif);base64,/i;
const EMBEDDED_RASTER_BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const HREF_RULE_MESSAGE = 'the logo SVG has an href that is not a plain fragment or an embedded raster';
function hrefIssue(p: SvgAttr): string | null {
  if (p.raw.includes('%') || p.value.includes('%')) return HREF_RULE_MESSAGE;
  if (p.raw.includes('&') && !onlyWhitespaceRefs(p.raw)) return HREF_RULE_MESSAGE;
  if (p.value.startsWith('#')) {
    if (p.raw.includes('&')) return HREF_RULE_MESSAGE;
    for (const ch of p.raw) if (isWsChar(ch)) return HREF_RULE_MESSAGE;
    for (const ch of p.value) if (isWsChar(ch)) return HREF_RULE_MESSAGE;
    return p.value.length > 1 && PLAIN_HREF_ID.test(p.value.slice(1)) ? null : HREF_RULE_MESSAGE;
  }
  const m = EMBEDDED_RASTER_PREFIX.exec(p.value);
  if (!m) return HREF_RULE_MESSAGE;
  let payload = '';
  for (const ch of p.value.slice(m[0].length)) {
    if (isWsChar(ch)) continue;
    payload += ch;
  }
  return EMBEDDED_RASTER_BASE64.test(payload) ? null : HREF_RULE_MESSAGE;
}
function givenSvgSafetyIssue(root: SvgNode, scriptContent: boolean): string | null {
  let hasText = false, hasScript = scriptContent;
  const stack: SvgNode[] = [root];
  while (stack.length) {
    const node = stack.pop()!;
    const ln = localName(node.name);
    if (ln === 'text' || ln === 'tspan') hasText = true;
    if (ln === 'script') hasScript = true;
    if (ln === 'style' && hasJavascriptScheme(node.inner)) hasScript = true;
    for (const p of node.pairs) {
      if (!isXmlnsDecl(p.name) && isEventAttrName(localName(p.name))) hasScript = true;
      if (hasJavascriptScheme(p.value)) hasScript = true;
    }
    for (const c of node.children) stack.push(c);
  }
  if (hasText) return "the logo SVG contains text, and a reader's machine does not have the face to draw it; outline the words as paths, or give a PNG";
  if (hasScript) return 'the given logo SVG contains a script';
  return null;
}
// Only an unprefixed id claims a value; a prefixed id is not an id in a browser, whatever namespace it names.
function isSvgIdAttr(name: string): boolean {
  return name.toLowerCase() === 'id';
}
function logoBoundsIssue(root: SvgNode): string | null {
  let elements = 0, uses = 0;
  const ids = new Map<string, SvgNode>();
  const useNodes: SvgNode[] = [];
  const useHrefs = new Map<SvgNode, string[]>();
  const walk = (node: SvgNode, depth: number): string | null => {
    elements++;
    if (elements > MAX_SVG_ELEMENTS) return `the logo SVG has more than ${MAX_SVG_ELEMENTS} elements`;
    if (!node.self && depth > MAX_SVG_DEPTH) return `the logo SVG nests deeper than ${MAX_SVG_DEPTH} levels`;
    const ln = localName(node.name);
    const targets: string[] = [];
    for (const p of node.pairs) {
      const aln = localName(p.name);
      if ((aln === 'd' || aln === 'points' || aln === 'transform') && p.raw.includes('&') && !onlyWhitespaceRefs(p.raw)) {
        return 'the logo SVG has a character reference in path data, points or transform';
      }
      if (ln === 'path' && aln === 'd') {
        if (p.value.length > MAX_SVG_PATH_CHARS) return `the logo SVG has a path longer than ${MAX_SVG_PATH_CHARS} characters`;
      }
      if (aln === 'id' && isSvgIdAttr(p.name) && p.value && !ids.has(p.value)) ids.set(p.value, node);
      if (aln === 'href') {
        // A link wrapping the mark is never followed from an image; its scheme was already checked above when given.
        if (ln !== 'a') {
          const issue = hrefIssue(p);
          if (issue) return issue;
        }
        if (ln === 'use' && p.value.startsWith('#') && p.value.length > 1) {
          const target = p.value.slice(1);
          if (!targets.includes(target)) targets.push(target);
        }
      }
    }
    if (ln === 'use') {
      uses++;
      if (uses > MAX_SVG_ELEMENTS) return 'the logo SVG has too many use elements';
      if (targets.length) useHrefs.set(node, targets);
      useNodes.push(node);
    }
    for (const c of node.children) { const r = walk(c, depth + 1); if (r) return r; }
    return null;
  };
  for (const c of root.children) { const r = walk(c, 1); if (r) return r; }
  // Every use chain is followed through its target's whole subtree, with a shared memo so repeated branches stay linear.
  const chainMemo = new Map<SvgNode, number>();
  const chainStack = new Set<SvgNode>();
  let cycle = false;
  const chainOf = (node: SvgNode): number => {
    if (chainMemo.has(node)) return chainMemo.get(node)!;
    if (chainStack.has(node)) { cycle = true; return MAX_SVG_USE_CHAIN + 1; }
    chainStack.add(node);
    let best = 0;
    if (localName(node.name) === 'use') {
      for (const href of useHrefs.get(node) ?? []) {
        const target = ids.get(href);
        if (!target) continue;
        const d = 1 + chainOf(target);
        if (d > best) best = d;
        if (cycle) break;
      }
    }
    for (const c of node.children) { const d = chainOf(c); if (d > best) best = d; if (cycle) break; }
    chainStack.delete(node);
    const capped = Math.min(best, MAX_SVG_USE_CHAIN + 1);
    chainMemo.set(node, capped);
    return capped;
  };
  for (const u of useNodes) {
    const d = chainOf(u);
    if (cycle) return 'the logo SVG has a use chain that refers to itself';
    if (d > MAX_SVG_USE_CHAIN) return `the logo SVG has a use chain longer than ${MAX_SVG_USE_CHAIN}`;
  }
  if (cycle) return 'the logo SVG has a use chain that refers to itself';
  // A use expands its target, whose own uses expand too: the element count is summed over the expanded tree, not the text.
  const sizeMemo = new Map<SvgNode, number>();
  const sizeStack = new Set<SvgNode>();
  let sizeCycle = false;
  const expanded = (node: SvgNode): number => {
    if (sizeMemo.has(node)) return sizeMemo.get(node)!;
    if (sizeStack.has(node)) { sizeCycle = true; return MAX_SVG_ELEMENTS + 1; }
    sizeStack.add(node);
    let n = 1;
    for (const c of node.children) { n += expanded(c); if (n > MAX_SVG_ELEMENTS) break; }
    if (n <= MAX_SVG_ELEMENTS && localName(node.name) === 'use') {
      for (const href of useHrefs.get(node) ?? []) {
        const target = ids.get(href);
        if (!target) continue;
        n += expanded(target);
        if (n > MAX_SVG_ELEMENTS) break;
      }
    }
    sizeStack.delete(node);
    const capped = Math.min(n, MAX_SVG_ELEMENTS + 1);
    if (!sizeCycle) sizeMemo.set(node, capped);
    return capped;
  };
  let total = 0;
  for (const c of root.children) { total += expanded(c); if (total > MAX_SVG_ELEMENTS) break; }
  if (sizeCycle) return 'the logo SVG has a use chain that refers to itself';
  if (total > MAX_SVG_ELEMENTS) return `the logo SVG expands to more than ${MAX_SVG_ELEMENTS} elements`;
  return null;
}
export function svgWellFormed(source: Buffer | string): boolean {
  const text = typeof source === 'string' ? source : decodeSvgBytes(source);
  if (text === null) return false;
  return scanSvg(text).ok;
}
export function svgLogoIssue(source: Buffer | string, options: { given?: boolean } = {}): string | null {
  let text: string | null;
  let byteLen: number;
  if (typeof source === 'string') { text = source; byteLen = Buffer.byteLength(source, 'utf8'); }
  else { text = decodeSvgBytes(source); byteLen = source.length; }
  if (text === null) return 'the logo SVG is not valid UTF-8';
  const scan = scanSvg(text);
  if (!scan.ok) return scan.issue ?? 'the logo is not a well-formed SVG';
  if (options.given) { const issue = givenSvgSafetyIssue(scan.top, scan.scriptContent); if (issue) return issue; }
  if (byteLen > MAX_SVG_BYTES) return `the logo SVG is larger than ${MAX_SVG_BYTES} bytes`;
  return logoBoundsIssue(scan.top);
}
type Mat6 = [number, number, number, number, number, number];
const ID: Mat6 = [1, 0, 0, 1, 0, 0];
function matMul(m: Mat6, n: Mat6): Mat6 {
  return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
}
function parseTransform(text: string | undefined): Mat6 {
  let m: Mat6 = [...ID] as Mat6;
  if (!text || text.length > 65536) return m;
  let i = 0, count = 0;
  const L = text.length;
  const isAlpha = (ch: string): boolean => (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z');
  while (i < L && count < 256) {
    while (i < L && !isAlpha(text[i]!)) i++;
    if (i >= L) break;
    const start = i;
    while (i < L && isAlpha(text[i]!)) i++;
    const fn = text.slice(start, i).toLowerCase();
    while (i < L && isWsChar(text[i])) i++;
    if (text[i] !== '(') continue;
    i++;
    const end = text.indexOf(')', i);
    if (end < 0) break;
    const args = text.slice(i, end).trim();
    i = end + 1;
    if (args.length > 512) continue;
    count++;
    const rawTokens: string[] = [];
    let k = 0;
    while (k < args.length) {
      while (k < args.length && (isWsChar(args[k]) || args[k] === ',')) k++;
      if (k >= args.length) break;
      const ts = k;
      while (k < args.length && !isWsChar(args[k]) && args[k] !== ',') k++;
      if (rawTokens.length < 8) rawTokens.push(args.slice(ts, k));
    }
    const a = rawTokens.map(Number);
    if (a.some((v) => !Number.isFinite(v))) continue;
    let t: Mat6 = [...ID] as Mat6;
    if (fn === 'translate') t = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0];
    else if (fn === 'scale') t = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0];
    else if (fn === 'matrix' && a.length >= 6) t = [a[0]!, a[1]!, a[2]!, a[3]!, a[4]!, a[5]!];
    else if (fn === 'skewx') t = [1, 0, Math.tan((a[0] ?? 0) * Math.PI / 180), 1, 0, 0];
    else if (fn === 'skewy') t = [1, Math.tan((a[0] ?? 0) * Math.PI / 180), 0, 1, 0, 0];
    else if (fn === 'rotate' && a.length >= 1) {
      const rad = (a[0]! * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
      const cx = a[1] ?? 0, cy = a[2] ?? 0;
      t = matMul(matMul([1, 0, 0, 1, cx, cy], [c, s, -s, c, 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    }
    m = matMul(m, t);
  }
  return m;
}
function attrOf(attrs: string, name: string, budget?: RasterBudget): string | undefined {
  const target = name.toLowerCase();
  let i = 0; const L = attrs.length;
  const skipValue = (j: number): number => {
    const q = attrs[j];
    if (q === '"' || q === "'") { j++; while (j < L && attrs[j] !== q) j++; return j < L ? j + 1 : j; }
    while (j < L && !isWsChar(attrs[j]) && attrs[j] !== '>') j++;
    return j;
  };
  while (i < L) {
    const from = i;
    while (i < L && isWsChar(attrs[i])) i++;
    if (i >= L) { spendRead(budget, i - from); return undefined; }
    const c0 = attrs.charCodeAt(i);
    const startOk = (c0 >= 65 && c0 <= 90) || (c0 >= 97 && c0 <= 122) || c0 === 95 || c0 === 58;
    if (!startOk) {
      if (attrs[i] === '"' || attrs[i] === "'") { const q = attrs[i++]!; while (i < L && attrs[i] !== q) i++; if (i < L) i++; }
      else if (attrs[i] === '=') {
        i++;
        while (i < L && isWsChar(attrs[i])) i++;
        i = skipValue(i);
      } else i++;
      spendRead(budget, i - from);
      continue;
    }
    const ns = i;
    i++;
    while (i < L) {
      const c = attrs.charCodeAt(i);
      if ((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 58 || c === 45 || c === 46) i++;
      else break;
    }
    const aname = attrs.slice(ns, i).toLowerCase();
    let j = i;
    while (j < L && isWsChar(attrs[j])) j++;
    if (attrs[j] !== '=') { i = j > i ? j : i + 1; spendRead(budget, i - from); continue; }
    j++;
    while (j < L && isWsChar(attrs[j])) j++;
    let value: string;
    const q = attrs[j];
    if (q === '"' || q === "'") {
      j++;
      const vs = j;
      while (j < L && attrs[j] !== q) j++;
      if (j >= L) { spendRead(budget, j - from); return undefined; }
      value = attrs.slice(vs, j);
      j++;
    } else {
      const vs = j;
      while (j < L && !isWsChar(attrs[j]) && attrs[j] !== '>') j++;
      value = attrs.slice(vs, j);
    }
    spendRead(budget, j - from);
    if (aname === target) {
      const decoded = decodeXmlAttr(value);
      return decoded === null ? undefined : decoded;
    }
    i = j;
  }
  return undefined;
}
function pathBBox(d: string): [number, number, number, number] | null {
  let i = 0, cx = 0, cy = 0, sx = 0, sy = 0;
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  const add = (x: number, y: number): void => { if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; };
  const skip = (): void => { while (i < d.length && (isWsChar(d[i]) || d[i] === ',')) i++; };
  const num = (): number | null => {
    skip();
    const end = scanNumberAt(d, i);
    if (end < 0) return null;
    const v = Number(d.slice(i, end));
    i = end;
    return v;
  };
  while (i < d.length) {
    skip();
    if (i >= d.length) break;
    const c = d[i]!;
    if (!isAsciiLetter(c)) { i++; continue; }
    i++;
    const rel = c === c.toLowerCase(), up = c.toUpperCase();
    if (up === 'Z') { cx = sx; cy = sy; add(cx, cy); continue; }
    if (up === 'M' || up === 'L' || up === 'T') {
      let first = true;
      for (;;) {
        const x = num(); if (x === null) break; const y = num(); if (y === null) break;
        const nx = rel ? cx + x : x, ny = rel ? cy + y : y;
        if (up === 'M' && first) { sx = nx; sy = ny; }
        cx = nx; cy = ny; add(cx, cy); first = false;
      }
    } else if (up === 'H' || up === 'V') {
      for (;;) {
        const v = num(); if (v === null) break;
        if (up === 'H') cx = rel ? cx + v : v; else cy = rel ? cy + v : v;
        add(cx, cy);
      }
    } else if (up === 'C') {
      for (;;) {
        const x1 = num(); if (x1 === null) break; const y1 = num(); if (y1 === null) break;
        const x2 = num(); if (x2 === null) break; const y2 = num(); if (y2 === null) break;
        const x = num(); if (x === null) break; const y = num(); if (y === null) break;
        add(rel ? cx + x1 : x1, rel ? cy + y1 : y1); add(rel ? cx + x2 : x2, rel ? cy + y2 : y2);
        cx = rel ? cx + x : x; cy = rel ? cy + y : y; add(cx, cy);
      }
    } else if (up === 'S' || up === 'Q') {
      for (;;) {
        const x1 = num(); if (x1 === null) break; const y1 = num(); if (y1 === null) break;
        const x = num(); if (x === null) break; const y = num(); if (y === null) break;
        add(rel ? cx + x1 : x1, rel ? cy + y1 : y1);
        cx = rel ? cx + x : x; cy = rel ? cy + y : y; add(cx, cy);
      }
    } else if (up === 'A') {
      for (;;) {
        let ok = true;
        for (let k = 0; k < 5; k++) if (num() === null) { ok = false; break; }
        if (!ok) break;
        const x = num(); if (x === null) break; const y = num(); if (y === null) break;
        cx = rel ? cx + x : x; cy = rel ? cy + y : y; add(cx, cy);
      }
    }
  }
  return minx < Infinity ? [minx, miny, maxx, maxy] : null;
}
function svgExposedColours(text: string): string[] | null {
  if (Buffer.byteLength(text, 'utf8') > MAX_SVG_BYTES) return null;
  const scan = scanSvg(text);
  if (!scan.ok || logoBoundsIssue(scan.top)) return null;
  const shapes: { colour: string; bbox: [number, number, number, number] }[] = [];
  type State = { matrix: Mat6; fill: string; stroke: string; skip: boolean };
  const skipTags = new Set(['defs', 'mask', 'clippath', 'symbol', 'pattern', 'marker']);
  const styleAttr = (style: string, key: string): string | undefined => {
    let i = 0; const L = style.length;
    while (i < L) {
      let e = style.indexOf(';', i);
      if (e < 0) e = L;
      const part = style.slice(i, e).trim();
      const c = part.indexOf(':');
      if (c >= 0 && part.slice(0, c).trim().toLowerCase() === key) return part.slice(c + 1).trim();
      i = e + 1;
    }
    return undefined;
  };
  let tooMany = false;
  const visit = (node: SvgNode, parent: State): void => {
    if (tooMany) return;
    const name = localName(node.name), attrs = node.attrs;
    const matrix = matMul(parent.matrix, parseTransform(attrOf(attrs, 'transform')));
    const style = attrOf(attrs, 'style') ?? '';
    const fillRaw = attrOf(attrs, 'fill') ?? styleAttr(style, 'fill') ?? parent.fill;
    const strokeRaw = attrOf(attrs, 'stroke') ?? styleAttr(style, 'stroke') ?? parent.stroke;
    const fill = fillRaw === 'none' || fillRaw === 'transparent' ? fillRaw : (normColour(fillRaw, '#000000') ?? fillRaw);
    const stroke = strokeRaw === 'none' || strokeRaw === 'transparent' ? strokeRaw : (normColour(strokeRaw, 'none') ?? strokeRaw);
    const state: State = { matrix, fill, stroke, skip: parent.skip || skipTags.has(name) };
    if (!state.skip && (name === 'rect' || name === 'circle' || name === 'ellipse' || name === 'polygon' || name === 'polyline' || name === 'path' || name === 'line')) {
      let local: [number, number, number, number] | null = null;
      const n = (a: string): number => Number(attrOf(attrs, a) ?? 0);
      if (name === 'rect') { const x = n('x'), y = n('y'), w = n('width'), h = n('height'); local = w > 0 && h > 0 ? [x, y, x + w, y + h] : null; }
      else if (name === 'circle') { const cx = n('cx'), cy = n('cy'), r = n('r'); local = r > 0 ? [cx - r, cy - r, cx + r, cy + r] : null; }
      else if (name === 'ellipse') { const cx = n('cx'), cy = n('cy'), rx = n('rx'), ry = n('ry'); local = rx > 0 && ry > 0 ? [cx - rx, cy - ry, cx + rx, cy + ry] : null; }
      else if (name === 'line') { const x1 = n('x1'), y1 = n('y1'), x2 = n('x2'), y2 = n('y2'); local = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]; }
      else if (name === 'polygon' || name === 'polyline') {
        const raw = attrOf(attrs, 'points') ?? '';
        const nums: number[] = [];
        let k = 0;
        while (k < raw.length) {
          const e = scanNumberAt(raw, k);
          if (e > k) { nums.push(Number(raw.slice(k, e))); k = e; }
          else k++;
        }
        if (nums.length >= 4) { let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity; for (let q = 0; q + 1 < nums.length; q += 2) { x1 = Math.min(x1, nums[q]!); x2 = Math.max(x2, nums[q]!); y1 = Math.min(y1, nums[q + 1]!); y2 = Math.max(y2, nums[q + 1]!); } local = [x1, y1, x2, y2]; }
      } else if (name === 'path') { local = pathBBox(attrOf(attrs, 'd') ?? ''); }
      if (local) {
        const pts: [number, number][] = [[local[0], local[1]], [local[2], local[1]], [local[0], local[3]], [local[2], local[3]]];
        const tr = pts.map(([x, y]) => [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]] as [number, number]);
        const bbox: [number, number, number, number] = [Math.min(...tr.map((p) => p[0])), Math.min(...tr.map((p) => p[1])), Math.max(...tr.map((p) => p[0])), Math.max(...tr.map((p) => p[1]))];
        const fillC = normColour(fill, '#000000'), strokeC = normColour(stroke, 'none');
        if (fillC) shapes.push({ colour: fillC, bbox });
        if (strokeC) shapes.push({ colour: strokeC, bbox });
        if (shapes.length > MAX_SVG_SHAPES) { tooMany = true; return; }
      }
    }
    for (const c of node.children) visit(c, state);
  };
  const initial: State = { matrix: [...ID] as Mat6, fill: '#000000', stroke: 'none', skip: false };
  for (const c of scan.top.children) visit(c, initial);
  if (tooMany) return null;
  if (!shapes.length) return null;
  const area = (b: [number, number, number, number]): number => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  const exposed = new Set<string>();
  for (const s of shapes) {
    const contained = shapes.some((o) => o !== s && o.colour !== s.colour && area(o.bbox) > area(s.bbox) + 1e-6
      && o.bbox[0] <= s.bbox[0] + 1e-6 && o.bbox[1] <= s.bbox[1] + 1e-6 && o.bbox[2] >= s.bbox[2] - 1e-6 && o.bbox[3] >= s.bbox[3] - 1e-6);
    if (!contained) exposed.add(s.colour);
  }
  return [...exposed].sort();
}
/** The least contrast any exposed part of a logo has against a ground; null when it has no readable parts. */
export function logoMinContrast(bytes: Buffer, ext: string, groundHex: string): number | null {
  const e = ext.toLowerCase();
  let colours: string[] | null = null;
  if (e === '.svg') { const text = decodeSvgBytes(bytes); colours = text === null ? null : svgExposedColours(text); }
  else if (e === '.png') { const r = decodePng(bytes, true); if (!('issue' in r)) colours = r.colours ?? null; }
  if (!colours || !colours.length) return null;
  let min = Infinity;
  for (const c of colours) if (HEX6.test(c)) min = Math.min(min, contrast(c, groundHex));
  return min === Infinity ? null : min;
}
// A content-page logo slot: the visible logo stands on the frame's right edge at the slot's height, transparent margins hang outside.
export function visibleLogoSlot(bytes: Buffer, ext: string, height: number): { width: number; box: VisibleBox } | null {
  const box = imageVisibleBox(bytes, ext);
  if (!box) return null;
  const visW = box.imgW - box.left - box.right, visH = box.imgH - box.top - box.bottom;
  if (visW <= 0 || visH <= 0) return null;
  return { width: Math.max(24, Math.round(height * visW / visH)), box };
}
