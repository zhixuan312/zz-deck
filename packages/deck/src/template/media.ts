// The proportions of a logo picture (PNG, SVG, JPEG or WebP), so its slot can be the size its picture actually fills.
import zlib from 'node:zlib';
import { contrast } from './soft.ts';
export function imageAspect(bytes: Buffer, ext: string): number | null {
  const e = ext.toLowerCase();
  if (e === '.png') {
    if (bytes.length < 24 || bytes.readUInt32BE(0) !== 0x89504e47) return null;
    const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20);
    return w > 0 && h > 0 ? w / h : null;
  }
  if (e === '.svg') {
    const text = bytes.toString('utf8');
    const tag = /<svg\b[^>]*>/i.exec(text)?.[0] ?? '';
    const dim = (name: string): number | null => {
      const m = new RegExp(`\\b${name}\\s*=\\s*["']\\s*([0-9.]+)\\s*(?:px)?\\s*["']`, 'i').exec(tag);
      return m ? Number(m[1]) : null;
    };
    const vb = /\bviewBox\s*=\s*["']\s*[-0-9.]+(?:[\s,]+[-0-9.]+){2}[\s,]+([0-9.]+)[\s,]+([0-9.]+)\s*["']/i.exec(tag);
    if (vb && Number(vb[1]) > 0 && Number(vb[2]) > 0) return Number(vb[1]) / Number(vb[2]);
    const w = dim('width'), h = dim('height');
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
interface SvgTag { name: string; id: string; href: string | null; children: SvgTag[] }
export function svgLogoIssue(text: string): string | null {
  if (Buffer.byteLength(text, 'utf8') > MAX_SVG_BYTES) return `the logo SVG is larger than ${MAX_SVG_BYTES} bytes`;
  const re = /<(\/?)([A-Za-z][\w:-]*)([^>]*?)(\/?)>/g;
  let depth = 0, elements = 0, uses = 0;
  const root: SvgTag = { name: '#root', id: '', href: null, children: [] };
  const stack: SvgTag[] = [root];
  const ids = new Map<string, SvgTag>();
  const useNodes: SvgTag[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const closing = m[1] === '/', name = m[2]!.toLowerCase(), attrs = m[3]!, self = m[4] === '/';
    if (closing) { if (stack.length > 1) stack.pop(); continue; }
    elements++;
    if (elements > MAX_SVG_ELEMENTS) return `the logo SVG has more than ${MAX_SVG_ELEMENTS} elements`;
    if (!self) { depth++; if (depth > MAX_SVG_DEPTH) return `the logo SVG nests deeper than ${MAX_SVG_DEPTH} levels`; }
    if (name === 'path') {
      const d = attrOf(attrs, 'd') ?? '';
      if (d.length > MAX_SVG_PATH_CHARS) return `the logo SVG has a path longer than ${MAX_SVG_PATH_CHARS} characters`;
    }
    const id = attrOf(attrs, 'id') ?? '';
    const node: SvgTag = { name, id, href: null, children: [] };
    if (name === 'use') {
      uses++;
      if (uses > MAX_SVG_ELEMENTS) return `the logo SVG has too many use elements`;
      const href = attrOf(attrs, 'href') ?? attrOf(attrs, 'xlink:href') ?? '';
      if (href.startsWith('#') && href.length > 1) node.href = href.slice(1);
      useNodes.push(node);
    }
    stack[stack.length - 1]!.children.push(node);
    if (id && !ids.has(id)) ids.set(id, node);
    if (!self) stack.push(node);
  }
  // Every use chain is followed through its target's whole subtree, with a shared memo so repeated branches stay linear.
  const chainMemo = new Map<SvgTag, number>();
  const chainStack = new Set<SvgTag>();
  let cycle = false;
  const chainOf = (node: SvgTag): number => {
    if (chainMemo.has(node)) return chainMemo.get(node)!;
    if (chainStack.has(node)) { cycle = true; return MAX_SVG_USE_CHAIN + 1; }
    chainStack.add(node);
    let best = 0;
    if (node.name === 'use' && node.href) {
      const target = ids.get(node.href);
      if (target) best = 1 + chainOf(target);
    }
    for (const c of node.children) { const d = chainOf(c); if (d > best) best = d; }
    chainStack.delete(node);
    const capped = Math.min(best, MAX_SVG_USE_CHAIN + 1);
    if (!cycle) chainMemo.set(node, capped);
    return capped;
  };
  for (const u of useNodes) if (chainOf(u) > MAX_SVG_USE_CHAIN) {
    if (cycle) return 'the logo SVG has a use chain that refers to itself';
  }
  if (cycle) return 'the logo SVG has a use chain that refers to itself';
  for (const u of useNodes) if (chainOf(u) > MAX_SVG_USE_CHAIN) return `the logo SVG has a use chain longer than ${MAX_SVG_USE_CHAIN}`;
  // A use expands its target, whose own uses expand too: the element count is summed over the expanded tree, not the text.
  const sizeMemo = new Map<SvgTag, number>();
  const sizeStack = new Set<SvgTag>();
  let sizeCycle = false;
  const expanded = (node: SvgTag): number => {
    if (sizeMemo.has(node)) return sizeMemo.get(node)!;
    if (sizeStack.has(node)) { sizeCycle = true; return MAX_SVG_ELEMENTS + 1; }
    sizeStack.add(node);
    let n = 1;
    for (const c of node.children) { n += expanded(c); if (n > MAX_SVG_ELEMENTS) break; }
    if (n <= MAX_SVG_ELEMENTS && node.name === 'use' && node.href) {
      const target = ids.get(node.href);
      if (target) n += expanded(target);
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
    while (i < L && /\s/.test(text[i]!)) i++;
    if (text[i] !== '(') continue;
    i++;
    const end = text.indexOf(')', i);
    if (end < 0) break;
    const args = text.slice(i, end).trim();
    i = end + 1;
    if (args.length > 512) continue;
    count++;
    const a = args.split(/[\s,]+/).filter(Boolean).slice(0, 8).map(Number);
    if (a.some((v) => !Number.isFinite(v))) continue;
    let t: Mat6 = [...ID] as Mat6;
    if (fn === 'translate') t = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0];
    else if (fn === 'scale') t = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0];
    else if (fn === 'matrix' && a.length >= 6) t = [a[0]!, a[1]!, a[2]!, a[3]!, a[4]!, a[5]!];
    else if (fn === 'rotate' && a.length >= 1) {
      const rad = (a[0]! * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
      const cx = a[1] ?? 0, cy = a[2] ?? 0;
      t = matMul(matMul([1, 0, 0, 1, cx, cy], [c, s, -s, c, 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    }
    m = matMul(m, t);
  }
  return m;
}
function attrOf(attrs: string, name: string): string | undefined {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(attrs);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : undefined;
}
function pathBBox(d: string): [number, number, number, number] | null {
  let i = 0, cx = 0, cy = 0, sx = 0, sy = 0;
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  const add = (x: number, y: number): void => { if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; };
  const skip = (): void => { while (i < d.length && /[\s,]/.test(d[i]!)) i++; };
  const num = (): number | null => {
    skip();
    const m = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/.exec(d.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  };
  while (i < d.length) {
    skip();
    if (i >= d.length) break;
    const c = d[i]!;
    if (!/[A-Za-z]/.test(c)) { i++; continue; }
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
  if (svgLogoIssue(text)) return null;
  const clean = text.replace(/<!--[\s\S]*?-->/g, '');
  const shapes: { colour: string; bbox: [number, number, number, number] }[] = [];
  type State = { name: string; matrix: Mat6; fill: string; stroke: string; skip: boolean };
  const stack: State[] = [{ name: '', matrix: [...ID] as Mat6, fill: '#000000', stroke: 'none', skip: false }];
  const skipTags = new Set(['defs', 'mask', 'clipPath', 'symbol', 'pattern', 'marker']);
  const re = /<(\/?)([A-Za-z][\w:-]*)([^>]*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean))) {
    const closing = m[1] === '/', rawName = m[2]!, name = rawName.toLowerCase(), attrs = m[3]!, self = m[4] === '/';
    if (closing) { if (stack.length > 1) stack.pop(); continue; }
    const parent = stack[stack.length - 1]!;
    const matrix = matMul(parent.matrix, parseTransform(attrOf(attrs, 'transform')));
    const style = attrOf(attrs, 'style') ?? '';
    const styleAttr = (key: string): string | undefined => new RegExp(`(?:^|;)\\s*${key}\\s*:\\s*([^;]+)`).exec(style)?.[1];
    const fillRaw = attrOf(attrs, 'fill') ?? styleAttr('fill') ?? parent.fill;
    const strokeRaw = attrOf(attrs, 'stroke') ?? styleAttr('stroke') ?? parent.stroke;
    const fill = fillRaw === 'none' || fillRaw === 'transparent' ? fillRaw : (normColour(fillRaw, '#000000') ?? fillRaw);
    const stroke = strokeRaw === 'none' || strokeRaw === 'transparent' ? strokeRaw : (normColour(strokeRaw, 'none') ?? strokeRaw);
    const state: State = { name, matrix, fill, stroke, skip: parent.skip || skipTags.has(name) };
    if (!state.skip && (name === 'rect' || name === 'circle' || name === 'ellipse' || name === 'polygon' || name === 'polyline' || name === 'path' || name === 'line')) {
      let local: [number, number, number, number] | null = null;
      const n = (a: string): number => Number(attrOf(attrs, a) ?? 0);
      if (name === 'rect') { const x = n('x'), y = n('y'), w = n('width'), h = n('height'); local = w > 0 && h > 0 ? [x, y, x + w, y + h] : null; }
      else if (name === 'circle') { const cx = n('cx'), cy = n('cy'), r = n('r'); local = r > 0 ? [cx - r, cy - r, cx + r, cy + r] : null; }
      else if (name === 'ellipse') { const cx = n('cx'), cy = n('cy'), rx = n('rx'), ry = n('ry'); local = rx > 0 && ry > 0 ? [cx - rx, cy - ry, cx + rx, cy + ry] : null; }
      else if (name === 'line') { const x1 = n('x1'), y1 = n('y1'), x2 = n('x2'), y2 = n('y2'); local = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]; }
      else if (name === 'polygon' || name === 'polyline') {
        const nums = (attrOf(attrs, 'points') ?? '').match(/[-+]?(?:\d*\.\d+|\d+\.?)/g)?.map(Number) ?? [];
        if (nums.length >= 4) { let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity; for (let k = 0; k + 1 < nums.length; k += 2) { x1 = Math.min(x1, nums[k]!); x2 = Math.max(x2, nums[k]!); y1 = Math.min(y1, nums[k + 1]!); y2 = Math.max(y2, nums[k + 1]!); } local = [x1, y1, x2, y2]; }
      } else if (name === 'path') { local = pathBBox(attrOf(attrs, 'd') ?? ''); }
      if (local) {
        const pts: [number, number][] = [[local[0], local[1]], [local[2], local[1]], [local[0], local[3]], [local[2], local[3]]];
        const tr = pts.map(([x, y]) => [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]] as [number, number]);
        const bbox: [number, number, number, number] = [Math.min(...tr.map((p) => p[0])), Math.min(...tr.map((p) => p[1])), Math.max(...tr.map((p) => p[0])), Math.max(...tr.map((p) => p[1]))];
        const fillC = normColour(fill, '#000000'), strokeC = normColour(stroke, 'none');
        if (fillC) shapes.push({ colour: fillC, bbox });
        if (strokeC) shapes.push({ colour: strokeC, bbox });
        if (shapes.length > MAX_SVG_SHAPES) return null;
      }
    }
    if (!self) stack.push(state);
  }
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
  if (e === '.svg') colours = svgExposedColours(bytes.toString('utf8'));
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
