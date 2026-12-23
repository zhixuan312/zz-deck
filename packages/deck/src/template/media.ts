// The proportions of a logo picture (PNG, SVG, JPEG or WebP), so its slot can be the size its picture actually fills.
import zlib from 'node:zlib';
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
type PngDecode = { box: VisibleBox } | { full: VisibleBox } | { issue: string };
function decodePng(bytes: Buffer): PngDecode {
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
    prev = line;
  }
  if (maxx < 0) return { full: FULL(w, h) };
  return { box: { imgW: w, imgH: h, left: minx, top: miny, right: w - 1 - maxx, bottom: h - 1 - maxy } };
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
// A content-page logo slot: the visible logo stands on the frame's right edge at the slot's height, transparent margins hang outside.
export function visibleLogoSlot(bytes: Buffer, ext: string, height: number): { width: number; box: VisibleBox } | null {
  const box = imageVisibleBox(bytes, ext);
  if (!box) return null;
  const visW = box.imgW - box.left - box.right, visH = box.imgH - box.top - box.bottom;
  if (visW <= 0 || visH <= 0) return null;
  return { width: Math.max(24, Math.round(height * visW / visH)), box };
}
