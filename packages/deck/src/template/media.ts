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
    const vbRaw = attrOf(attrs, 'viewBox');
    if (vbRaw !== undefined) {
      const nums = parseNumberList(vbRaw);
      if (nums && nums.length === 4 && nums[2]! > 0 && nums[3]! > 0) return nums[2]! / nums[3]!;
    }
    const wRaw = attrOf(attrs, 'width'), hRaw = attrOf(attrs, 'height');
    const w = wRaw === undefined ? null : svgLength(wRaw), h = hRaw === undefined ? null : svgLength(hRaw);
    return w && h && w > 0 && h > 0 ? w / h : null;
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
function isInheritValue(v: string, budget?: RasterBudget): boolean {
  const t = trimCounted(v, budget).toLowerCase();
  return t === 'inherit';
}
function startsCI(s: string, i: number, w: string): boolean {
  if (i + w.length > s.length) return false;
  for (let k = 0; k < w.length; k++) {
    let c = s.charCodeAt(i + k);
    if (c >= 65 && c <= 90) c += 32;
    if (c !== w.charCodeAt(k)) return false;
  }
  return true;
}
// The SVG functions this measurer does not read (url, var, calc), found in one forward pass.
function hasBlockedFn(s: string): boolean {
  const L = s.length;
  for (let i = 0; i < L; i++) {
    const c = s.charCodeAt(i);
    let len = 0;
    if ((c === 117 || c === 85) && startsCI(s, i, 'url')) len = 3;
    else if ((c === 118 || c === 86) && startsCI(s, i, 'var')) len = 3;
    else if ((c === 99 || c === 67) && startsCI(s, i, 'calc')) len = 4;
    if (len) {
      let j = i + len;
      while (j < L && isWsChar(s[j])) j++;
      if (s[j] === '(') return true;
    }
  }
  return false;
}
export interface SvgAttr { name: string; value: string; raw: string }
export interface SvgNode { name: string; attrs: string; pairs: SvgAttr[]; open: string; close: string; inner: string; self: boolean; children: SvgNode[]; bbox?: [number, number, number, number]; foreign?: boolean }
export interface SvgDocument { vb: [number, number, number, number]; root: SvgNode; raster: Raster }
// The local part of an SVG name: svg:path is path, its prefix a namespace detail.
const localName = (name: string): string => { const i = name.indexOf(':'); return (i < 0 ? name : name.slice(i + 1)).toLowerCase(); };
interface SvgScan { top: SvgNode; svg: SvgNode | null; ok: boolean; hasInstruction: boolean; hasDoctype: boolean; issue: string | null }
interface SvgTagParts { closing: boolean; name: string; attrs: string; pairs: SvgAttr[]; self: boolean; refIssue: string | null }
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
    return { closing: true, name, attrs: '', pairs: [], self: false, refIssue: null };
  }
  const nameEnd = i;
  const pairs: SvgAttr[] = [];
  const seen = new Set<string>();
  let self = false;
  let closed = false;
  let refIssue: string | null = null;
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
    const aln = localName(aname);
    if ((aln === 'd' || aln === 'points' || aln === 'transform') && rawValue.includes('&')) {
      refIssue = refIssue ?? 'the logo SVG has a character reference in path data, points or transform';
      pairs.push({ name: aname, value: rawValue, raw: rawValue });
    } else {
      const value = decodeXmlAttr(rawValue);
      if (value === null) return null;
      pairs.push({ name: aname, value, raw: rawValue });
    }
  }
  if (!closed) return null;
  const contentEnd = self ? L - 2 : L - 1;
  const attrs = tag.slice(nameEnd, contentEnd).trim();
  return { closing: false, name, attrs, pairs, self, refIssue };
}
// The one reader of an SVG file. Comments, CDATA and processing instructions end where an XML parser ends them
// (a processing instruction at ?>, not at its first >), so what the safety check sees and what the icon measures
// is the same tree of elements and attributes. A DOCTYPE or entity declaration is not a well-formed logo SVG.
function scanSvg(text: string, budget?: RasterBudget): SvgScan {
  const top: SvgNode = { name: '#root', attrs: '', pairs: [], open: '', close: '', inner: '', self: false, children: [] };
  const n = text.length;
  const stack: SvgNode[] = [top];
  const starts: number[] = [0];
  let i = 0, svg: SvgNode | null = null, rootClosed = false;
  let ok = true, hasInstruction = false, hasDoctype = false, prologOnlyWs = true;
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
      else hasInstruction = true;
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
    if (tp.refIssue) { ok = false; issue = tp.refIssue; break; }
    const after = j + 1;
    if (tp.closing) {
      if (stack.length <= 1) { ok = false; break; }
      const node = stack[stack.length - 1]!;
      if (node.name !== tp.name) { ok = false; break; }
      const startPos = starts[starts.length - 1]!;
      stack.pop(); starts.pop();
      node.close = rawTag;
      if (!node.children.length) node.inner = text.slice(startPos, lt);
      if (stack.length === 1) rootClosed = true;
      i = after; prologOnlyWs = false; continue;
    }
    if (stack.length === 1) {
      if (rootClosed || svg !== null || localName(tp.name) !== 'svg') { ok = false; break; }
    }
    const node: SvgNode = { name: tp.name, attrs: tp.attrs, pairs: tp.pairs, open: rawTag, close: '', inner: '', self: tp.self, children: [] };
    stack[stack.length - 1]!.children.push(node);
    if (stack.length === 1) svg = node;
    if (!tp.self) { stack.push(node); starts.push(after); }
    i = after; prologOnlyWs = false;
  }
  if (stack.length !== 1) ok = false;
  if (!svg) ok = false;
  if (budget && budget.over) ok = false;
  return { top, svg, ok, hasInstruction, hasDoctype, issue };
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
const PLAIN_HREF_ID = /^[A-Za-z0-9_.:-]+$/;
const EMBEDDED_RASTER_HREF = /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i;
const HREF_RULE_MESSAGE = 'the logo SVG has an href that is not a plain fragment or an embedded raster';
function hrefIssue(p: SvgAttr): string | null {
  if (p.raw.includes('&') || p.raw.includes('%') || p.value.includes('%')) return HREF_RULE_MESSAGE;
  for (const ch of p.raw) if (isWsChar(ch)) return HREF_RULE_MESSAGE;
  for (const ch of p.value) if (isWsChar(ch)) return HREF_RULE_MESSAGE;
  if (p.value.startsWith('#')) return p.value.length > 1 && PLAIN_HREF_ID.test(p.value.slice(1)) ? null : HREF_RULE_MESSAGE;
  return EMBEDDED_RASTER_HREF.test(p.value) ? null : HREF_RULE_MESSAGE;
}
function givenSvgSafetyIssue(root: SvgNode): string | null {
  let hasText = false, hasScript = false;
  const stack: SvgNode[] = [root];
  while (stack.length) {
    const node = stack.pop()!;
    const ln = localName(node.name);
    if (ln === 'text' || ln === 'tspan') hasText = true;
    if (ln === 'script') hasScript = true;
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
      if (ln === 'path' && aln === 'd') {
        if (p.value.length > MAX_SVG_PATH_CHARS) return `the logo SVG has a path longer than ${MAX_SVG_PATH_CHARS} characters`;
      }
      if (aln === 'id' && p.value && !ids.has(p.value)) ids.set(p.value, node);
      if (aln === 'href') {
        const issue = hrefIssue(p);
        if (issue) return issue;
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
  if (options.given) { const issue = givenSvgSafetyIssue(scan.top); if (issue) return issue; }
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

// Pixel measurement for a logo: the alpha coverage of a PNG (8-bit, not interlaced) or an SVG (its painted pixels
// sampled on a bounded grid), so a symbol can be cut and checked on what is drawn, not on file proportions.
export interface RgbaImage { w: number; h: number; rgba: Uint8Array }
export interface Raster { w: number; h: number; alpha: Uint8Array; rgba?: Uint8Array }
export function pngRgba(bytes: Buffer): RgbaImage | null {
  if (bytes.length < 33 || bytes.readUInt32BE(0) !== 0x89504e47 || bytes.readUInt32BE(4) !== 0x0d0a1a0a) return null;
  if (bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR') return null;
  const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20), depth = bytes[24]!, ctype = bytes[25]!, interlace = bytes[28]!;
  if (!w || !h || depth !== 8 || interlace !== 0 || !(ctype === 0 || ctype === 2 || ctype === 3 || ctype === 4 || ctype === 6)) return null;
  if (w > MAX_PNG_DIM || h > MAX_PNG_DIM || w * h > MAX_PNG_PIXELS) return null;
  const ch = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[ctype]!;
  const idat: Buffer[] = []; let plte: Buffer | null = null, trns: Buffer | null = null, sawIdat = false, i = 8;
  while (i + 12 <= bytes.length) {
    const len = bytes.readUInt32BE(i), type = bytes.toString('ascii', i + 4, i + 8);
    if (i + 12 + len > bytes.length) return null;
    if (type === 'IDAT') { sawIdat = true; idat.push(bytes.subarray(i + 8, i + 8 + len)); }
    else if (type === 'PLTE') plte = bytes.subarray(i + 8, i + 8 + len);
    else if (type === 'tRNS') trns = bytes.subarray(i + 8, i + 8 + len);
    i += 12 + len;
    if (type === 'IEND') break;
  }
  if (!sawIdat || !idat.length) return null;
  if (ctype === 3 && (!plte || plte.length < 3)) return null;
  const stride = w * ch, needed = h * (stride + 1);
  if (!Number.isSafeInteger(needed) || needed > MAX_PNG_NEEDED) return null;
  let raw: Buffer;
  try { raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: needed }); } catch { return null; }
  if (raw.length !== needed) return null;
  const bpp = ch;
  let prev = Buffer.alloc(stride), p = 0;
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const f = raw[p++]!;
    if (f > 4) return null;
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
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (ctype === 6) { rgba[o] = line[x * 4]!; rgba[o + 1] = line[x * 4 + 1]!; rgba[o + 2] = line[x * 4 + 2]!; rgba[o + 3] = line[x * 4 + 3]!; }
      else if (ctype === 2) { rgba[o] = line[x * 3]!; rgba[o + 1] = line[x * 3 + 1]!; rgba[o + 2] = line[x * 3 + 2]!; rgba[o + 3] = 255; }
      else if (ctype === 4) { const g = line[x * 2]!; rgba[o] = g; rgba[o + 1] = g; rgba[o + 2] = g; rgba[o + 3] = line[x * 2 + 1]!; }
      else if (ctype === 0) { const g = line[x]!; rgba[o] = g; rgba[o + 1] = g; rgba[o + 2] = g; rgba[o + 3] = 255; }
      else { const idx = line[x]!; rgba[o] = plte![idx * 3]!; rgba[o + 1] = plte![idx * 3 + 1]!; rgba[o + 2] = plte![idx * 3 + 2]!; rgba[o + 3] = trns && idx < trns.length ? trns[idx]! : 255; }
    }
    prev = line;
  }
  return { w, h, rgba };
}
export function pngAlpha(bytes: Buffer): Raster | null {
  const img = pngRgba(bytes);
  if (!img) return null;
  const alpha = new Uint8Array(img.w * img.h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = img.rgba[i * 4 + 3]!;
  return { w: img.w, h: img.h, alpha };
}

export function parseSvgTree(text: string, budget?: RasterBudget): SvgNode | null {
  if (text.length > MAX_SVG_BYTES) return null;
  const scan = scanSvg(text, budget);
  if (!scan.ok || !scan.svg) return null;
  return scan.svg;
}
type Pt = [number, number];
interface SubPath { pts: Pt[]; closed: boolean; box: [number, number, number, number] }
interface SvgPaint { r: number; g: number; b: number; a: number }
type Paint = SvgPaint | null;
interface RasterShape { subs: SubPath[]; fillRule: FillRule; fill: SvgPaint | null; stroke: SvgPaint | null; sw: number; box: [number, number, number, number] }
type FillRule = 'nonzero' | 'evenodd';
// The closed list. Anything outside it, anywhere in the logo, refuses the whole logo before any measuring.
const NS_SVG = 'http://www.w3.org/2000/svg';
const SVG_SKIP = new Set(['defs', 'title', 'desc', 'metadata']);
const SVG_META = new Set(['title', 'desc', 'metadata']);
const SVG_ALLOWED = new Set(['svg', 'g', 'a', 'defs', 'title', 'desc', 'metadata', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path']);
const SVG_SHAPES = new Set(['rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path']);
const SVG_TRANSFORMS = new Set(['translate', 'scale', 'matrix', 'skewx', 'skewy', 'rotate']);
const SVG_STYLE_PROPS = new Set(['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'opacity', 'display', 'visibility', 'color', 'vector-effect']);
// Attributes read for drawing, or checked and refused (clip-path, mask, filter, markers, mix-blend-mode, paint-order).
const SVG_DRAW_ATTRS = new Set(['viewbox', 'preserveaspectratio', 'width', 'height', 'x', 'y', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'points', 'd', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'opacity', 'display', 'visibility', 'color', 'transform', 'style', 'vector-effect', 'clip-path', 'mask', 'filter', 'marker-start', 'marker-mid', 'marker-end', 'mix-blend-mode', 'paint-order']);
// Attributes an SVG viewer never draws through: identity, accessibility and hints. Everything else is refused.
const SVG_INERT_ATTRS = new Set(['id', 'class', 'role', 'tabindex', 'focusable', 'lang', 'version', 'baseprofile', 'enable-background', 'shape-rendering', 'pointer-events', 'cursor', 'xml:space', 'xml:lang', 'xml:id']);
const NAMED_COLOURS: Record<string, string> = {
  transparent: '#00000000', black: '#000000', silver: '#c0c0c0', gray: '#808080', grey: '#808080', white: '#ffffff',
  maroon: '#800000', red: '#ff0000', purple: '#800080', fuchsia: '#ff00ff', magenta: '#ff00ff', green: '#008000',
  lime: '#00ff00', olive: '#808000', yellow: '#ffff00', navy: '#000080', blue: '#0000ff', teal: '#008080',
  aqua: '#00ffff', cyan: '#00ffff', orange: '#ffa500', rebeccapurple: '#663399', brown: '#a52a2a', pink: '#ffc0cb',
  gold: '#ffd700', indigo: '#4b0082', violet: '#ee82ee', tan: '#d2b48c', beige: '#f5f5dc', ivory: '#fffff0',
  khaki: '#f0e68c', lavender: '#e6e6fa', salmon: '#fa8072', coral: '#ff7f50', crimson: '#dc143c', darkblue: '#00008b',
  darkgreen: '#006400', darkred: '#8b0000', darkgray: '#a9a9a9', darkgrey: '#a9a9a9', lightgray: '#d3d3d3',
  lightgrey: '#d3d3d3', lightblue: '#add8e6', lightgreen: '#90ee90', dodgerblue: '#1e90ff', steelblue: '#4682b4',
  royalblue: '#4169e1', skyblue: '#87ceeb', forestgreen: '#228b22', seagreen: '#2e8b57', midnightblue: '#191970',
};
function isHexDigit(ch: string | undefined): boolean {
  if (ch === undefined) return false;
  const c = ch.charCodeAt(0);
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102);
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
function parseAlpha(raw: string, budget?: RasterBudget): number | null {
  const t = trimCounted(raw, budget);
  const pct = t.endsWith('%');
  const body = pct ? stripUnit(t, '%') : t;
  if (body === null) return null;
  const n = parseNumberToken(body, budget);
  if (n === null) return null;
  const v = pct ? n / 100 : n;
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : null;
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
function parseHexColour(hex: string, budget?: RasterBudget): SvgPaint | null {
  spendRead(budget, hex.length);
  const h = hex.slice(1);
  for (let i = 0; i < h.length; i++) if (!isHexDigit(h[i])) return null;
  const two = (s: string): number => parseInt(s, 16);
  if (h.length === 3 || h.length === 4) {
    return { r: two(h[0]! + h[0]!), g: two(h[1]! + h[1]!), b: two(h[2]! + h[2]!), a: h.length === 4 ? two(h[3]! + h[3]!) / 255 : 1 };
  }
  if (h.length === 6 || h.length === 8) {
    return { r: two(h.slice(0, 2)), g: two(h.slice(2, 4)), b: two(h.slice(4, 6)), a: h.length === 8 ? two(h.slice(6, 8)) / 255 : 1 };
  }
  return null;
}
function parseChannel(raw: string, budget?: RasterBudget): number | null {
  const t = trimCounted(raw, budget);
  const pct = t.endsWith('%');
  const body = pct ? stripUnit(t, '%') : t;
  if (body === null) return null;
  const v = parseNumberToken(body, budget);
  if (v === null) return null;
  const n = pct ? (v / 100) * 255 : v;
  return Number.isFinite(n) ? Math.max(0, Math.min(255, Math.round(n))) : null;
}
function splitWsTokens(s: string, budget?: RasterBudget): string[] {
  spendRead(budget, s.length);
  const out: string[] = [];
  let i = 0; const L = s.length;
  while (i < L) {
    while (i < L && isWsChar(s[i])) i++;
    if (i >= L) break;
    const start = i;
    while (i < L && !isWsChar(s[i])) i++;
    out.push(s.slice(start, i));
  }
  return out;
}
function parseColour(raw: string, budget?: RasterBudget): SvgPaint | null {
  const t = trimCounted(raw, budget);
  if (!t) return null;
  if (t[0] === '#') return parseHexColour(t, budget);
  let open = 0;
  if (t.endsWith(')')) {
    if (t.length >= 4 && startsCI(t, 0, 'rgb') && t[3] === '(') open = 4;
    else if (t.length >= 5 && startsCI(t, 0, 'rgba') && t[4] === '(') open = 5;
  }
  if (open) {
    const inner = t.slice(open, t.length - 1).trim();
    spendRead(budget, t.length);
    if (!inner) return null;
    if (inner.includes(',')) {
      if (inner.includes('/')) return null;
      const rawParts = inner.split(',');
      if (rawParts.length !== 3 && rawParts.length !== 4) return null;
      const parts = rawParts.map((s) => s.trim());
      if (parts.some((s) => !s)) return null;
      const r = parseChannel(parts[0]!, budget), g = parseChannel(parts[1]!, budget), b = parseChannel(parts[2]!, budget);
      const a = parts.length === 4 ? parseAlpha(parts[3]!, budget) : 1;
      if (r === null || g === null || b === null || a === null) return null;
      return { r, g, b, a };
    }
    const slash = inner.split('/');
    if (slash.length > 2) return null;
    const channels = splitWsTokens(slash[0]!.trim(), budget);
    if (channels.length !== 3) return null;
    const r = parseChannel(channels[0]!, budget), g = parseChannel(channels[1]!, budget), b = parseChannel(channels[2]!, budget);
    let a: number | null = 1;
    if (slash.length === 2) a = parseAlpha(slash[1]!.trim(), budget);
    if (r === null || g === null || b === null || a === null) return null;
    return { r, g, b, a };
  }
  if (t.length <= 20) {
    const lower = t.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(NAMED_COLOURS, lower)) {
      const named = NAMED_COLOURS[lower]!;
      return parseHexColour(named, budget);
    }
  }
  return null;
}
type PaintToken = { kind: 'none' } | { kind: 'colour'; c: SvgPaint } | { kind: 'inherit' } | { kind: 'current' };
function parsePaintToken(raw: string, budget?: RasterBudget): PaintToken | null {
  const t = trimCounted(raw, budget);
  if (!t || hasBlockedFn(t)) return null;
  if (startsCI(t, 0, 'none') && t.length === 4) return { kind: 'none' };
  if (startsCI(t, 0, 'transparent') && t.length === 11) return { kind: 'none' };
  if (startsCI(t, 0, 'inherit') && t.length === 7) return { kind: 'inherit' };
  if (startsCI(t, 0, 'currentcolor') && t.length === 12) return { kind: 'current' };
  const c = parseColour(t, budget);
  if (!c) return null;
  return c.a <= 0 ? { kind: 'none' } : { kind: 'colour', c };
}
function resolvePaint(tok: PaintToken | null | undefined, parent: Paint, current: SvgPaint): Paint | null {
  if (!tok) return parent;
  if (tok.kind === 'inherit') return parent;
  if (tok.kind === 'none') return null;
  if (tok.kind === 'current') return current.a <= 0 ? null : current;
  return tok.c.a <= 0 ? null : tok.c;
}
function parseColourToken(raw: string, budget?: RasterBudget): { kind: 'inherit' } | { kind: 'current' } | { kind: 'colour'; c: SvgPaint } | null {
  const t = trimCounted(raw, budget);
  if (!t || hasBlockedFn(t)) return null;
  if (startsCI(t, 0, 'inherit') && t.length === 7) return { kind: 'inherit' };
  if (startsCI(t, 0, 'currentcolor') && t.length === 12) return { kind: 'current' };
  const c = parseColour(t, budget);
  return c ? { kind: 'colour', c } : null;
}
function parseStyleAttr(text: string, budget?: RasterBudget): Map<string, string> | null {
  const map = new Map<string, string>();
  spendRead(budget, text.length);
  let allWs = true;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '{' || c === '}' || c === '@' || c === '\\') return null;
    if (c === '/' && text[i + 1] === '*') return null;
    if (!isWsChar(c)) allWs = false;
  }
  if (allWs) return map;
  let start = 0; const L = text.length;
  while (start <= L) {
    let end = text.indexOf(';', start);
    if (end < 0) end = L;
    const p = text.slice(start, end).trim();
    start = end + 1;
    if (!p) { if (end >= L) break; continue; }
    const c = p.indexOf(':');
    if (c < 0) return null;
    const prop = p.slice(0, c).trim().toLowerCase();
    let val = p.slice(c + 1).trim();
    if (!prop || !val) return null;
    if (val.length >= 10 && val.slice(-10).toLowerCase() === '!important') val = val.slice(0, -10).trimEnd();
    if (!val || !SVG_STYLE_PROPS.has(prop)) return null;
    if (hasBlockedFn(val)) return null;
    map.set(prop, val);
    if (end >= L) break;
  }
  return map;
}
function parseTransformStrict(text: string, budget?: RasterBudget): Mat6 | null {
  let m: Mat6 = [...ID] as Mat6;
  if (text.length > 65536) return null;
  spendRead(budget, text.length);
  let i = 0; const L = text.length; let count = 0;
  const skip = (): void => { while (i < L && isWsChar(text[i])) i++; };
  skip();
  while (i < L) {
    if (++count > 256) return null;
    if (text[i] === ',') { i++; skip(); if (i >= L) return null; }
    const start = i;
    while (i < L && isAsciiLetter(text[i])) i++;
    if (i === start) return null;
    const fn = text.slice(start, i).toLowerCase();
    if (!SVG_TRANSFORMS.has(fn)) return null;
    skip();
    if (text[i] !== '(') return null;
    i++;
    const end = text.indexOf(')', i);
    if (end < 0) return null;
    const inner = text.slice(i, end).trim();
    i = end + 1;
    if (!inner || inner.length > 512) return null;
    const a = parseNumberList(inner, budget);
    if (!a) return null;
    let t: Mat6;
    if (fn === 'translate') { if (a.length !== 1 && a.length !== 2) return null; t = [1, 0, 0, 1, a[0]!, a[1] ?? 0]; }
    else if (fn === 'scale') { if (a.length !== 1 && a.length !== 2) return null; t = [a[0]!, 0, 0, a[1] ?? a[0]!, 0, 0]; }
    else if (fn === 'matrix') { if (a.length !== 6) return null; t = [a[0]!, a[1]!, a[2]!, a[3]!, a[4]!, a[5]!]; }
    else if (fn === 'skewx') { if (a.length !== 1) return null; t = [1, 0, Math.tan((a[0]! * Math.PI) / 180), 1, 0, 0]; }
    else if (fn === 'skewy') { if (a.length !== 1) return null; t = [1, Math.tan((a[0]! * Math.PI) / 180), 0, 1, 0, 0]; }
    else if (fn === 'rotate') {
      if (a.length !== 1 && a.length !== 3) return null;
      const rad = (a[0]! * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
      const cx = a[1] ?? 0, cy = a[2] ?? 0;
      t = matMul(matMul([1, 0, 0, 1, cx, cy], [c, s, -s, c, 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    } else return null;
    m = matMul(m, t);
    skip();
  }
  return m;
}
const MAX_RASTER_POINTS = 30000;
const MAX_RASTER_STEPS = 20000000;
const MAX_RASTER_PATH_CHARS = 100000;
const MAX_RASTER_NODES = 4000;
function addPoints(b: RasterBudget, n: number): boolean {
  b.points += n;
  if (b.points > MAX_RASTER_POINTS) { b.over = true; return false; }
  return true;
}
function subBox(pts: Pt[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  return [x0, y0, x1, y1];
}
function flattenQuad(p0: Pt, p1: Pt, p2: Pt, out: Pt[]): void {
  for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t; out.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]); }
}
function flattenCubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, out: Pt[]): void {
  for (let k = 1; k <= 12; k++) {
    const t = k / 12, u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
}
function flattenArc(p0: Pt, rx: number, ry: number, phi: number, laf: number, sf: number, p1: Pt, out: Pt[]): void {
  let rxx = Math.abs(rx), ryy = Math.abs(ry);
  if (rxx < 1e-9 || ryy < 1e-9) { out.push([p1[0], p1[1]]); return; }
  const ph = phi * Math.PI / 180, cp = Math.cos(ph), sp = Math.sin(ph);
  const dx = (p0[0] - p1[0]) / 2, dy = (p0[1] - p1[1]) / 2;
  const x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
  const lam = (x1p * x1p) / (rxx * rxx) + (y1p * y1p) / (ryy * ryy);
  if (lam > 1) { const s = Math.sqrt(lam); rxx *= s; ryy *= s; }
  let num = rxx * rxx * ryy * ryy - rxx * rxx * y1p * y1p - ryy * ryy * x1p * x1p;
  if (num < 0) num = 0;
  const den = rxx * rxx * y1p * y1p + ryy * ryy * x1p * x1p;
  const co = den > 0 ? (laf === sf ? -1 : 1) * Math.sqrt(num / den) : 0;
  const cxp = co * (rxx * y1p / ryy), cyp = co * (-ryy * x1p / rxx);
  const cx = cp * cxp - sp * cyp + (p0[0] + p1[0]) / 2, cy = sp * cxp + cp * cyp + (p0[1] + p1[1]) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number): number => {
    const dot = ux * vx + uy * vy, len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    const a = Math.acos(Math.max(-1, Math.min(1, len > 0 ? dot / len : 1)));
    return ux * vy - uy * vx < 0 ? -a : a;
  };
  const t1 = ang(1, 0, (x1p - cxp) / rxx, (y1p - cyp) / ryy), dt = ang((x1p - cxp) / rxx, (y1p - cyp) / ryy, (-x1p - cxp) / rxx, (-y1p - cyp) / ryy);
  let sweep = dt;
  if (!sf && sweep > 0) sweep -= 2 * Math.PI;
  else if (sf && sweep < 0) sweep += 2 * Math.PI;
  for (let k = 1; k <= 16; k++) {
    const t = t1 + sweep * k / 16, ex = rxx * Math.cos(t), ey = ryy * Math.sin(t);
    out.push([cp * ex - sp * ey + cx, sp * ex + cp * ey + cy]);
  }
}
function pathSubpaths(d: string, budget: RasterBudget): SubPath[] | null {
  const subs: { pts: Pt[]; closed: boolean }[] = [];
  let cur: Pt = [0, 0], start: Pt = [0, 0], cmd = '', lastCtrl: Pt | null = null, lastKind = '';
  let sub: { pts: Pt[]; closed: boolean } | null = null;
  let i = 0;
  const L = d.length;
  const bad = (): null => { budget.over = true; return null; };
  const skip = (): void => { while (i < L && (isWsChar(d[i]) || d[i] === ',')) i++; };
  const num = (): number | null => {
    skip();
    const end = scanNumberAt(d, i, budget);
    if (end < 0) return null;
    const v = Number(d.slice(i, end));
    i = end;
    return Number.isFinite(v) ? v : null;
  };
  const flag = (): number | null => {
    skip();
    if (i < L && (d[i] === '0' || d[i] === '1')) { const v = Number(d[i]!); i++; return v; }
    return null;
  };
  const ensure = (): { pts: Pt[]; closed: boolean } => { if (!sub) { sub = { pts: [[cur[0], cur[1]]], closed: false }; subs.push(sub); } return sub; };
  while (i < L) {
    skip();
    if (i >= L) break;
    spendRead(budget, 1);
    if (isAsciiLetter(d[i])) {
      const c = d[i]!;
      if (!'MmZzLlHhVvCcSsQqTtAa'.includes(c)) return bad();
      cmd = c; i++;
    } else if (!cmd) return bad();
    const rel = cmd === cmd.toLowerCase(), up = cmd.toUpperCase();
    if (up === 'Z') { if (sub) sub.closed = true; cur = [start[0], start[1]]; sub = null; lastCtrl = null; lastKind = ''; cmd = ''; continue; }
    if (up === 'M') {
      const x = num(), y = num();
      if (x === null || y === null) return bad();
      if (!addPoints(budget, 1)) return null;
      cur = rel ? [cur[0] + x, cur[1] + y] : [x, y];
      start = [cur[0], cur[1]];
      sub = { pts: [[cur[0], cur[1]]], closed: false };
      subs.push(sub);
      cmd = rel ? 'l' : 'L'; lastCtrl = null; lastKind = ''; continue;
    }
    if (up === 'L') {
      const x = num(), y = num();
      if (x === null || y === null) return bad();
      if (!addPoints(budget, 1)) return null;
      cur = rel ? [cur[0] + x, cur[1] + y] : [x, y];
      ensure().pts.push([cur[0], cur[1]]);
      lastCtrl = null; lastKind = ''; continue;
    }
    if (up === 'H' || up === 'V') {
      const v = num();
      if (v === null) return bad();
      if (!addPoints(budget, 1)) return null;
      if (up === 'H') cur = [rel ? cur[0] + v : v, cur[1]]; else cur = [cur[0], rel ? cur[1] + v : v];
      ensure().pts.push([cur[0], cur[1]]);
      lastCtrl = null; lastKind = ''; continue;
    }
    if (up === 'C' || up === 'S') {
      let c1: Pt;
      if (up === 'C') {
        const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x = num(), y = num();
        if (x1 === null || y1 === null || x2 === null || y2 === null || x === null || y === null) return bad();
        if (!addPoints(budget, 12)) return null;
        c1 = rel ? [cur[0] + x1, cur[1] + y1] : [x1, y1];
        const c2: Pt = rel ? [cur[0] + x2, cur[1] + y2] : [x2, y2], end: Pt = rel ? [cur[0] + x, cur[1] + y] : [x, y];
        flattenCubic(cur, c1, c2, end, ensure().pts); cur = end; lastCtrl = c2; lastKind = 'c'; continue;
      }
      const x2 = num(), y2 = num(), x = num(), y = num();
      if (x2 === null || y2 === null || x === null || y === null) return bad();
      if (!addPoints(budget, 12)) return null;
      c1 = lastKind === 'c' && lastCtrl ? [2 * cur[0] - lastCtrl[0], 2 * cur[1] - lastCtrl[1]] : [cur[0], cur[1]];
      const c2: Pt = rel ? [cur[0] + x2, cur[1] + y2] : [x2, y2], end: Pt = rel ? [cur[0] + x, cur[1] + y] : [x, y];
      flattenCubic(cur, c1, c2, end, ensure().pts); cur = end; lastCtrl = c2; lastKind = 'c'; continue;
    }
    if (up === 'Q' || up === 'T') {
      let c1: Pt;
      if (up === 'Q') {
        const x1 = num(), y1 = num(), x = num(), y = num();
        if (x1 === null || y1 === null || x === null || y === null) return bad();
        if (!addPoints(budget, 8)) return null;
        c1 = rel ? [cur[0] + x1, cur[1] + y1] : [x1, y1];
        const end: Pt = rel ? [cur[0] + x, cur[1] + y] : [x, y];
        flattenQuad(cur, c1, end, ensure().pts); cur = end; lastCtrl = c1; lastKind = 'q'; continue;
      }
      const x = num(), y = num();
      if (x === null || y === null) return bad();
      if (!addPoints(budget, 8)) return null;
      c1 = lastKind === 'q' && lastCtrl ? [2 * cur[0] - lastCtrl[0], 2 * cur[1] - lastCtrl[1]] : [cur[0], cur[1]];
      const end: Pt = rel ? [cur[0] + x, cur[1] + y] : [x, y];
      flattenQuad(cur, c1, end, ensure().pts); cur = end; lastCtrl = c1; lastKind = 'q'; continue;
    }
    if (up === 'A') {
      const rx = num(), ry = num(), rot = num(), laf = flag(), sf = flag(), x = num(), y = num();
      if (rx === null || ry === null || rot === null || laf === null || sf === null || x === null || y === null) return bad();
      if (!addPoints(budget, 16)) return null;
      const end: Pt = rel ? [cur[0] + x, cur[1] + y] : [x, y];
      flattenArc(cur, rx, ry, rot, laf ? 1 : 0, sf ? 1 : 0, end, ensure().pts); cur = end; lastCtrl = null; lastKind = ''; continue;
    }
    return bad();
  }
  return subs.map((s) => ({ pts: s.pts, closed: s.closed, box: subBox(s.pts) }));
}
function svgShapePolys(name: string, attrs: string, budget: RasterBudget): SubPath[] | null {
  const read = (a: string, def: number, nonneg = false): number | null => {
    const raw = attrOf(attrs, a, budget);
    if (raw === undefined) return def;
    if (isInheritValue(raw, budget)) return null;
    const v = svgLength(raw, budget);
    if (v === null) return null;
    if (nonneg && v < 0) return null;
    return v;
  };
  const bad = (): null => { budget.over = true; return null; };
  const out: SubPath[] = [];
  const one = (pts: Pt[], closed: boolean): SubPath[] | null => {
    if (!pts.length) return [];
    if (!addPoints(budget, pts.length)) return null;
    out.push({ pts, closed, box: subBox(pts) });
    return out;
  };
  if (name === 'rect') {
    const x = read('x', 0), y = read('y', 0), w = read('width', 0, true), h = read('height', 0, true);
    if (x === null || y === null || w === null || h === null) return bad();
    if (!(w > 0) || !(h > 0)) return [];
    const rxRaw = attrOf(attrs, 'rx', budget), ryRaw = attrOf(attrs, 'ry', budget);
    let rxV = 0, ryV = 0;
    if (rxRaw !== undefined) { const v = read('rx', 0, true); if (v === null) return bad(); rxV = v; }
    if (ryRaw !== undefined) { const v = read('ry', 0, true); if (v === null) return bad(); ryV = v; }
    if (rxRaw === undefined && ryRaw !== undefined) rxV = ryV;
    if (ryRaw === undefined && rxRaw !== undefined) ryV = rxV;
    const rx = Math.min(rxV, w / 2), ry = Math.min(ryV, h / 2);
    if (!(rx > 0) && !(ry > 0)) return one([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true);
    const pts: Pt[] = [];
    const corner = (cx: number, cy: number, a0: number): void => { for (let k = 0; k <= 6; k++) { const a = a0 + (Math.PI / 2) * k / 6; pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); } };
    corner(x + w - rx, y + ry, -Math.PI / 2);
    corner(x + w - rx, y + h - ry, 0);
    corner(x + rx, y + h - ry, Math.PI / 2);
    corner(x + rx, y + ry, Math.PI);
    return one(pts, true);
  }
  if (name === 'circle' || name === 'ellipse') {
    const cx = read('cx', 0), cy = read('cy', 0);
    if (cx === null || cy === null) return bad();
    let rx: number | null, ry: number | null;
    if (name === 'circle') { rx = read('r', 0, true); ry = rx; }
    else {
      const rxRaw = attrOf(attrs, 'rx', budget), ryRaw = attrOf(attrs, 'ry', budget);
      rx = rxRaw === undefined ? null : read('rx', 0, true);
      ry = ryRaw === undefined ? null : read('ry', 0, true);
      if (rxRaw !== undefined && rx === null) return bad();
      if (ryRaw !== undefined && ry === null) return bad();
      if (rx === null && ry === null) { rx = 0; ry = 0; }
      else if (rx === null) rx = ry;
      else if (ry === null) ry = rx;
    }
    if (rx === null || ry === null) return bad();
    if (!(rx > 0) || !(ry > 0)) return [];
    const pts: Pt[] = [];
    for (let k = 0; k < 48; k++) { const a = (Math.PI * 2 * k) / 48; pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
    return one(pts, true);
  }
  if (name === 'polygon' || name === 'polyline') {
    const raw = attrOf(attrs, 'points', budget);
    if (raw === undefined) return [];
    if (isInheritValue(raw, budget)) return bad();
    const nums = parseNumberList(raw, budget);
    if (!nums || nums.length % 2 !== 0) return bad();
    const pts: Pt[] = [];
    for (let k = 0; k + 1 < nums.length; k += 2) pts.push([nums[k]!, nums[k + 1]!]);
    return pts.length >= 2 ? one(pts, name === 'polygon') : [];
  }
  if (name === 'line') {
    const x1 = read('x1', 0), y1 = read('y1', 0), x2 = read('x2', 0), y2 = read('y2', 0);
    if (x1 === null || y1 === null || x2 === null || y2 === null) return bad();
    return one([[x1, y1], [x2, y2]], false);
  }
  if (name === 'path') {
    const raw = attrOf(attrs, 'd', budget);
    if (raw === undefined) return [];
    if (isInheritValue(raw, budget)) return bad();
    return pathSubpaths(raw, budget);
  }
  return [];
}
const LINECAPS = new Set(['butt', 'round', 'square', 'inherit']);
const LINEJOINS = new Set(['miter', 'round', 'bevel', 'inherit']);
const DISPLAYS = new Set(['none', 'inline', 'block', 'inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid', 'contents', 'inherit']);
const VISIBILITIES = new Set(['visible', 'hidden', 'collapse', 'inherit']);
function parseDashable(v: string, budget?: RasterBudget): boolean {
  spendRead(budget, v.length);
  const t = v.trim();
  if (!t) return false;
  if (t.length === 4 && startsCI(t, 0, 'none')) return true;
  let i = 0, any = false; const L = t.length;
  while (i < L) {
    while (i < L && isWsChar(t[i])) i++;
    if (i >= L) break;
    if (t[i] === ',') return false;
    const tokStart = i;
    while (i < L && !isWsChar(t[i]) && t[i] !== ',') i++;
    const tok = t.slice(tokStart, i).toLowerCase();
    if (tok !== '0' && tok !== '0px') return false;
    any = true;
    while (i < L && isWsChar(t[i])) i++;
    if (i < L && t[i] === ',') {
      i++;
      while (i < L && isWsChar(t[i])) i++;
      if (i >= L) return false;
    }
  }
  return any;
}
function parseMiter(v: string, budget?: RasterBudget): boolean {
  if (isInheritValue(v, budget)) return true;
  const n = svgLength(v, budget);
  return n !== null && n > 0;
}
function parsePreserveAspectRatio(v: string, budget?: RasterBudget): boolean {
  const tokens = splitWsTokens(trimCounted(v, budget), budget).map((s) => s.toLowerCase());
  return (tokens.length === 1 && tokens[0] === 'xmidymid') || (tokens.length === 2 && tokens[0] === 'xmidymid' && tokens[1] === 'meet');
}
function validateStyleValue(prop: string, value: string, budget?: RasterBudget): boolean {
  spendRead(budget, value.length);
  const v = value.trim();
  const l = v.toLowerCase();
  if (hasBlockedFn(v)) return false;
  switch (prop) {
    case 'fill': case 'stroke': return parsePaintToken(v, budget) !== null;
    case 'fill-opacity': case 'stroke-opacity': return parseAlpha(v, budget) !== null;
    case 'opacity': { const a = parseAlpha(v, budget); return a !== null && (a === 0 || a === 1); }
    case 'fill-rule': return l === 'nonzero' || l === 'evenodd' || l === 'inherit';
    case 'stroke-width': {
      if (l === 'inherit') return true;
      const n = svgLength(v, budget);
      return n !== null && n >= 0;
    }
    case 'stroke-linecap': return LINECAPS.has(l);
    case 'stroke-linejoin': return LINEJOINS.has(l);
    case 'stroke-miterlimit': return parseMiter(v, budget);
    case 'stroke-dasharray': return parseDashable(v, budget);
    case 'display': return DISPLAYS.has(l);
    case 'visibility': return VISIBILITIES.has(l);
    case 'color': return parseColourToken(v, budget) !== null;
    case 'vector-effect': return l === 'none' || l === 'inherit';
    default: return false;
  }
}
// Anything this measurer does not draw truly refuses the whole logo, so the icon never skips a piece and cuts the wrong one.
function validateSvgForRaster(root: SvgNode, budget: RasterBudget): boolean {
  let nodes = 0;
  const bad = (): boolean => { budget.over = true; return false; };
  const rootVb = attrOf(root.attrs, 'viewBox', budget);
  let rootHasVb = false;
  if (rootVb !== undefined) {
    const nums = parseNumberList(rootVb, budget);
    if (!nums || nums.length !== 4 || !(nums[2]! > 0) || !(nums[3]! > 0)) return false;
    rootHasVb = true;
  }
  const nsOf = (pairs: { name: string; value: string }[], parent: Map<string, string>): Map<string, string> => {
    let ns = parent;
    for (const { name, value } of pairs) {
      const lname = name.toLowerCase();
      if (!lname.startsWith('xmlns:')) continue;
      const prefix = lname.slice(6);
      if (!prefix) continue;
      if (ns === parent) ns = new Map(parent);
      ns.set(prefix, value.trim());
    }
    return ns;
  };
  const visit = (node: SvgNode, depth: number, parentNs: Map<string, string>): boolean => {
    if (budget.over) return false;
    if (++nodes > MAX_RASTER_NODES) return bad();
    const rawName = node.name, ln = localName(rawName);
    const pairs = node.pairs;
    const ns = nsOf(pairs, parentNs);
    const colon = rawName.indexOf(':');
    if (colon >= 0) {
      const uri = ns.get(rawName.slice(0, colon).toLowerCase());
      if (!uri) return bad();
      if (uri !== NS_SVG) { node.foreign = true; return true; }
      if (ln === 'svg' && depth > 0) return bad();
    } else if (ln === 'svg' && depth > 0) return bad();
    if (!SVG_ALLOWED.has(ln)) return bad();
    const styleMap = new Map<string, string>();
    for (const { name, value } of pairs) {
      const lname = name.toLowerCase();
      if (lname === 'xmlns') {
        if (trimCounted(value, budget) !== NS_SVG) return bad();
        continue;
      }
      if (lname.startsWith('xmlns:') || lname.startsWith('xml:')) continue;
      const aln = localName(name);
      if (isEventAttrName(aln)) return bad();
      if (name.includes(':')) {
        const prefix = name.slice(0, name.indexOf(':')).toLowerCase();
        const uri = ns.get(prefix);
        if (!uri) return bad();
        if (aln === 'href') {
          if (hasJavascriptScheme(value) || (uri === NS_SVG && ln !== 'a')) return bad();
          continue;
        }
        if (aln === 'style') {
          const map = parseStyleAttr(value, budget);
          if (!map) return bad();
          for (const [p, v] of map) { if (!validateStyleValue(p, v, budget)) return bad(); styleMap.set(p, v); }
          continue;
        }
        continue;
      }
      if (aln === 'href') {
        if (ln !== 'a' || hasJavascriptScheme(value)) return bad();
        continue;
      }
      if (lname.startsWith('aria-') || lname.startsWith('data-')) continue;
      if (SVG_INERT_ATTRS.has(lname)) continue;
      if (!SVG_DRAW_ATTRS.has(lname)) return bad();
      if (value.includes('&')) return bad();
      switch (lname) {
        case 'viewbox': continue;
        case 'preserveaspectratio': if (!parsePreserveAspectRatio(value, budget)) return bad(); continue;
        case 'width': case 'height': {
          if (node === root && rootHasVb) continue;
          const n = svgLength(value, budget);
          if (n === null || n < 0) return bad();
          continue;
        }
        case 'x': case 'y': case 'cx': case 'cy': case 'x1': case 'y1': case 'x2': case 'y2': {
          if (svgLength(value, budget) === null) return bad();
          continue;
        }
        case 'rx': case 'ry': case 'r': {
          const n = svgLength(value, budget);
          if (n === null || n < 0) return bad();
          continue;
        }
        case 'points': {
          const nums = parseNumberList(value, budget);
          if (!nums || nums.length % 2 !== 0) return bad();
          continue;
        }
        case 'd': {
          budget.pathChars += value.length;
          if (budget.pathChars > MAX_RASTER_PATH_CHARS) return bad();
          for (const ch of value) if (isAsciiLetter(ch) && !'MmZzLlHhVvCcSsQqTtAaEe'.includes(ch)) return bad();
          continue;
        }
        case 'fill': case 'stroke': if (!parsePaintToken(value, budget)) return bad(); continue;
        case 'fill-opacity': case 'stroke-opacity': if (parseAlpha(value, budget) === null) return bad(); continue;
        case 'opacity': { const a = parseAlpha(value, budget); if (a === null || (a !== 0 && a !== 1)) return bad(); continue; }
        case 'fill-rule': { const l = trimCounted(value, budget).toLowerCase(); if (l !== 'nonzero' && l !== 'evenodd' && l !== 'inherit') return bad(); continue; }
        case 'stroke-linecap': if (!LINECAPS.has(trimCounted(value, budget).toLowerCase())) return bad(); continue;
        case 'stroke-linejoin': if (!LINEJOINS.has(trimCounted(value, budget).toLowerCase())) return bad(); continue;
        case 'stroke-miterlimit': if (!parseMiter(value, budget)) return bad(); continue;
        case 'stroke-dasharray': if (!parseDashable(value, budget)) return bad(); continue;
        case 'stroke-width': {
          const l = trimCounted(value, budget).toLowerCase();
          if (l === 'inherit') continue;
          const n = svgLength(value, budget);
          if (n === null || n < 0) return bad();
          continue;
        }
        case 'display': if (!DISPLAYS.has(trimCounted(value, budget).toLowerCase())) return bad(); continue;
        case 'visibility': if (!VISIBILITIES.has(trimCounted(value, budget).toLowerCase())) return bad(); continue;
        case 'color': if (!parseColourToken(value, budget)) return bad(); continue;
        case 'transform': if (!parseTransformStrict(value, budget)) return bad(); continue;
        case 'style': {
          const map = parseStyleAttr(value, budget);
          if (!map) return bad();
          for (const [p, v] of map) { if (!validateStyleValue(p, v, budget)) return bad(); styleMap.set(p, v); }
          continue;
        }
        case 'vector-effect': {
          const l = trimCounted(value, budget).toLowerCase();
          if (l !== 'none' && l !== 'inherit') return bad();
          continue;
        }
        case 'clip-path': case 'mask': case 'filter': case 'marker-start': case 'marker-mid': case 'marker-end': case 'mix-blend-mode': {
          const l = trimCounted(value, budget).toLowerCase();
          if (l && l !== 'none') return bad();
          continue;
        }
        case 'paint-order': if (trimCounted(value, budget).toLowerCase() !== 'normal') return bad(); continue;
        default: return bad();
      }
    }
    if (SVG_META.has(ln)) return true;
    for (const c of node.children) if (!visit(c, depth + 1, ns)) return false;
    return true;
  };
  return visit(root, 0, new Map());
}
function svgMatrixScale(m: Mat6): number { return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); }
function svgPaint(text: string, maxSide: number, budget: RasterBudget): { root: SvgNode; vb: [number, number, number, number]; shapes: RasterShape[] } | null {
  if (text.length > MAX_SVG_BYTES) return null;
  const scan = scanSvg(text, budget);
  if (!scan.ok || !scan.svg || scan.hasInstruction) return null;
  const root = scan.svg;
  if (!validateSvgForRaster(root, budget)) return null;
  let vb: [number, number, number, number] | null = null;
  const vbRaw = attrOf(root.attrs, 'viewBox', budget);
  if (vbRaw !== undefined) {
    const nums = parseNumberList(vbRaw, budget);
    if (!nums || nums.length !== 4 || !(nums[2]! > 0) || !(nums[3]! > 0)) return null;
    vb = [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
  }
  if (!vb) {
    const wRaw = attrOf(root.attrs, 'width', budget), hRaw = attrOf(root.attrs, 'height', budget);
    const w = wRaw === undefined ? null : svgLength(wRaw, budget), h = hRaw === undefined ? null : svgLength(hRaw, budget);
    if (w === null || h === null || !(w > 0) || !(h > 0)) return null;
    vb = [0, 0, w, h];
  }
  if (!(maxSide > 0)) maxSide = 512;
  const shapes: RasterShape[] = [];
  interface State {
    matrix: Mat6; fill: Paint; stroke: Paint; sw: number;
    fillOpacity: number; strokeOpacity: number; fillRule: FillRule;
    color: SvgPaint; skip: boolean; vis: string;
  }
  const tf = (m: Mat6, p: Pt): Pt => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
  const walk = (node: SvgNode, parent: State): [number, number, number, number] | null => {
    if (budget.over) return null;
    const ln = localName(node.name);
    if (node.foreign) return null;
    const attrs = node.attrs;
    const styleText = attrOf(attrs, 'style', budget) ?? '';
    const styleMap = parseStyleAttr(styleText, budget);
    if (!styleMap) { budget.over = true; return null; }
    const prop = (name: string): string | undefined => styleMap.get(name) ?? attrOf(attrs, name, budget);
    const trRaw = attrOf(attrs, 'transform', budget);
    const trMat = trRaw === undefined ? ([...ID] as Mat6) : parseTransformStrict(trRaw, budget);
    if (!trMat) { budget.over = true; return null; }
    const matrix = matMul(parent.matrix, trMat);
    const colorRaw = prop('color');
    let color: SvgPaint;
    if (colorRaw === undefined) color = parent.color;
    else {
      const t = parseColourToken(colorRaw, budget);
      if (!t) { budget.over = true; return null; }
      color = t.kind === 'colour' ? t.c : parent.color;
    }
    const fillRaw = prop('fill');
    const fillTok = fillRaw === undefined ? undefined : parsePaintToken(fillRaw, budget);
    if (fillRaw !== undefined && !fillTok) { budget.over = true; return null; }
    const fill = resolvePaint(fillTok, parent.fill, color);
    const strokeRaw = prop('stroke');
    const strokeTok = strokeRaw === undefined ? undefined : parsePaintToken(strokeRaw, budget);
    if (strokeRaw !== undefined && !strokeTok) { budget.over = true; return null; }
    const stroke = resolvePaint(strokeTok, parent.stroke, color);
    const foRaw = prop('fill-opacity');
    const fillOpacity = foRaw === undefined ? parent.fillOpacity : (parseAlpha(foRaw, budget) ?? -1);
    if (fillOpacity < 0) { budget.over = true; return null; }
    const soRaw = prop('stroke-opacity');
    const strokeOpacity = soRaw === undefined ? parent.strokeOpacity : (parseAlpha(soRaw, budget) ?? -1);
    if (strokeOpacity < 0) { budget.over = true; return null; }
    const swRaw = prop('stroke-width');
    let sw = parent.sw;
    if (swRaw !== undefined) {
      if (isInheritValue(swRaw, budget)) sw = parent.sw;
      else { const v = svgLength(swRaw, budget); if (v === null || v < 0) { budget.over = true; return null; } sw = v; }
    }
    const opRaw = prop('opacity');
    let opacity = 1;
    if (opRaw !== undefined) { const a = parseAlpha(opRaw, budget); if (a === null || (a !== 0 && a !== 1)) { budget.over = true; return null; } opacity = a; }
    const dispRaw = prop('display');
    const display = dispRaw === undefined ? '' : trimCounted(dispRaw, budget).toLowerCase();
    if (display && !DISPLAYS.has(display)) { budget.over = true; return null; }
    const visRaw = prop('visibility');
    let vis = parent.vis;
    if (visRaw !== undefined) {
      const l = trimCounted(visRaw, budget).toLowerCase();
      if (!VISIBILITIES.has(l)) { budget.over = true; return null; }
      vis = l === 'inherit' ? parent.vis : l;
    }
    const frRaw = prop('fill-rule');
    let fillRule = parent.fillRule;
    if (frRaw !== undefined) {
      const l = trimCounted(frRaw, budget).toLowerCase();
      if (l === 'nonzero' || l === 'evenodd') fillRule = l;
      else if (l !== 'inherit') { budget.over = true; return null; }
    }
    const dashRaw = prop('stroke-dasharray');
    if (dashRaw !== undefined && !parseDashable(dashRaw, budget)) { budget.over = true; return null; }
    const capRaw = prop('stroke-linecap');
    if (capRaw !== undefined && !LINECAPS.has(trimCounted(capRaw, budget).toLowerCase())) { budget.over = true; return null; }
    const joinRaw = prop('stroke-linejoin');
    if (joinRaw !== undefined && !LINEJOINS.has(trimCounted(joinRaw, budget).toLowerCase())) { budget.over = true; return null; }
    const miterRaw = prop('stroke-miterlimit');
    if (miterRaw !== undefined && !parseMiter(miterRaw, budget)) { budget.over = true; return null; }
    const veRaw = prop('vector-effect');
    if (veRaw !== undefined) { const l = trimCounted(veRaw, budget).toLowerCase(); if (l !== 'none' && l !== 'inherit') { budget.over = true; return null; } }
    const skip = parent.skip || SVG_SKIP.has(ln) || display === 'none' || opacity === 0;
    const state: State = { matrix, fill, stroke, sw, fillOpacity, strokeOpacity, fillRule, color, skip, vis };
    if (skip) return null;
    let box: [number, number, number, number] | null = null;
    const grow = (b: [number, number, number, number]): void => { box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b; };
    const hidden = vis === 'hidden' || vis === 'collapse';
    if (!hidden && SVG_SHAPES.has(ln)) {
      const local = svgShapePolys(ln, attrs, budget);
      if (local === null || budget.over) { budget.over = true; return null; }
      const alpha = (c: SvgPaint | null, op: number): SvgPaint | null => {
        if (!c) return null;
        const a = c.a * op;
        return a > 0 ? { r: c.r, g: c.g, b: c.b, a } : null;
      };
      const fillColour = alpha(fill, fillOpacity);
      const strokeColour = sw > 0 ? alpha(stroke, strokeOpacity) : null;
      const swWorld = sw * svgMatrixScale(matrix);
      const subs: SubPath[] = [];
      for (const sp of local) {
        const pts = sp.pts.map((p) => tf(matrix, p));
        if (pts.length) subs.push({ pts, closed: sp.closed, box: subBox(pts) });
      }
      if (subs.length && (fillColour || strokeColour)) {
        const world: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const sp of subs) { world[0] = Math.min(world[0], sp.box[0]); world[1] = Math.min(world[1], sp.box[1]); world[2] = Math.max(world[2], sp.box[2]); world[3] = Math.max(world[3], sp.box[3]); }
        if (strokeColour) { const r = swWorld / 2; world[0] -= r; world[1] -= r; world[2] += r; world[3] += r; }
        shapes.push({ subs, fillRule, fill: fillColour, stroke: strokeColour, sw: swWorld, box: world });
        node.bbox = world;
        grow(world);
      }
    }
    for (const c of node.children) { if (budget.over) return box; const cb = walk(c, state); if (cb) grow(cb); }
    if (box && ln !== 'svg') node.bbox = box;
    return box;
  };
  walk(root, { matrix: [...ID] as Mat6, fill: { r: 0, g: 0, b: 0, a: 1 }, stroke: null, sw: 1, fillOpacity: 1, strokeOpacity: 1, fillRule: 'nonzero', color: { r: 0, g: 0, b: 0, a: 1 }, skip: false, vis: 'visible' });
  if (budget.over) return null;
  return { root, vb, shapes };
}
function pointInPoly(x: number, y: number, pts: Pt[], rule: FillRule): boolean {
  if (rule === 'evenodd') {
    let inside = false;
    for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
      const ax = pts[a]![0], ay = pts[a]![1], bx = pts[b]![0], by = pts[b]![1];
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  }
  let winding = 0;
  for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
    const ax = pts[a]![0], ay = pts[a]![1], bx = pts[b]![0], by = pts[b]![1];
    const cross = (bx - ax) * (y - ay) - (x - ax) * (by - ay);
    if (ay <= y) { if (by > y && cross > 0) winding++; }
    else { if (by <= y && cross < 0) winding--; }
  }
  return winding !== 0;
}
function dist2Seg(px: number, py: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - a[0]) * dx + (py - a[1]) * dy) / l2 : 0;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  const qx = a[0] + t * dx, qy = a[1] + t * dy;
  return (px - qx) * (px - qx) + (py - qy) * (py - qy);
}
function blendPixel(out: Uint8Array, o: number, c: SvgPaint): void {
  const sa = c.a;
  if (!(sa > 0)) return;
  const da = out[o + 3]! / 255;
  const oa = sa + da * (1 - sa);
  if (!(oa > 0)) return;
  out[o] = Math.round((c.r * sa + out[o]! * da * (1 - sa)) / oa);
  out[o + 1] = Math.round((c.g * sa + out[o + 1]! * da * (1 - sa)) / oa);
  out[o + 2] = Math.round((c.b * sa + out[o + 2]! * da * (1 - sa)) / oa);
  out[o + 3] = Math.round(oa * 255);
}
export function svgRaster(bytes: Buffer, maxSide = 512): SvgDocument | null {
  maxSide = maxSide > 0 ? maxSide : 512;
  const budget: RasterBudget = { points: 0, ops: 0, pathChars: 0, read: 0, over: false };
  const text = decodeSvgBytes(bytes);
  if (text === null) return null;
  const paint = svgPaint(text, maxSide, budget);
  if (!paint || budget.over) return null;
  const spend = (n: number): boolean => { budget.ops += n; if (budget.ops > MAX_RASTER_STEPS) { budget.over = true; return false; } return true; };
  const [vx, vy, vw, vh] = paint.vb;
  const scale = maxSide / Math.max(vw, vh);
  const w = Math.max(1, Math.round(vw * scale)), h = Math.max(1, Math.round(vh * scale));
  const alpha = new Uint8Array(w * h);
  const rgba = new Uint8Array(w * h * 4);
  const r2 = (rad: number): number => rad * rad;
  for (const sh of paint.shapes) {
    const b = sh.box;
    const gx0 = Math.max(0, Math.floor((b[0] - vx) * w / vw - 0.5) - 1), gx1 = Math.min(w - 1, Math.ceil((b[2] - vx) * w / vw - 0.5) + 1);
    const gy0 = Math.max(0, Math.floor((b[1] - vy) * h / vh - 0.5) - 1), gy1 = Math.min(h - 1, Math.ceil((b[3] - vy) * h / vh - 0.5) + 1);
    if (gx1 < gx0 || gy1 < gy0) continue;
    const sr = sh.sw / 2, sr2 = r2(sr);
    const subBoxes = sh.subs.map((sp) => [sp.box[0] - sr, sp.box[1] - sr, sp.box[2] + sr, sp.box[3] + sr] as [number, number, number, number]);
    for (let gy = gy0; gy <= gy1; gy++) {
      const wy = vy + ((gy + 0.5) * vh) / h;
      for (let gx = gx0; gx <= gx1; gx++) {
        if (!spend(1)) return null;
        const wx = vx + ((gx + 0.5) * vw) / w;
        let fillCovered = false, strokeCovered = false;
        if (sh.fill) {
          for (let si = 0; si < sh.subs.length && !fillCovered; si++) {
            const sp = sh.subs[si]!, sb = sp.box;
            if (wx < sb[0] || wx > sb[2] || wy < sb[1] || wy > sb[3]) continue;
            if (!spend(sp.pts.length)) return null;
            if (pointInPoly(wx, wy, sp.pts, sh.fillRule)) fillCovered = true;
          }
        }
        if (sh.stroke) {
          for (let si = 0; si < sh.subs.length && !strokeCovered; si++) {
            const sb = subBoxes[si]!, sp = sh.subs[si]!;
            if (wx < sb[0] || wx > sb[2] || wy < sb[1] || wy > sb[3]) continue;
            const pts = sp.pts, n = pts.length, segs = sp.closed ? n : n - 1;
            if (!spend(segs)) return null;
            for (let k = 0; k < segs; k++) {
              if (dist2Seg(wx, wy, pts[k]!, pts[(k + 1) % n]!) <= sr2) { strokeCovered = true; break; }
            }
          }
        }
        if (fillCovered || strokeCovered) {
          const idx = gy * w + gx;
          alpha[idx] = 255;
          const which = strokeCovered && sh.stroke ? sh.stroke : sh.fill;
          if (which) blendPixel(rgba, idx * 4, which);
        }
      }
    }
  }
  if (budget.over) return null;
  return { vb: paint.vb, root: paint.root, raster: { w, h, alpha, rgba } };
}
export function logoRaster(bytes: Buffer, ext: string, maxSide = 512): Raster | null {
  const e = ext.toLowerCase();
  if (e === '.png') return pngAlpha(bytes);
  if (e === '.svg') { const doc = svgRaster(bytes, maxSide); return doc ? doc.raster : null; }
  return null;
}
