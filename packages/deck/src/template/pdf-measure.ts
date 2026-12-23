// Measuring a PDF in Node with pdf.js: paths and areas, embedded font names, text helpers.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PAYLOAD } from '../config.ts';
import { CliExit } from '../fail.ts';
import { isStyleValue, isWeightValue } from './writers.ts';
import { classFromPdf } from './standins.ts';
import type { FaceClass } from './types.ts';

export type Mat = [number, number, number, number, number, number];
export interface FaceInfo { family: string; weight: string; style: string; postscript: string; id: string; fontClass: FaceClass; classMeasure: Record<string, string> }
export interface RunState { fill: string | null; alpha: number; fontId: string; size: number }
export interface Run {
  page: number; str: string; raw: string; x: number; y: number; width: number; size: number;
  colour: string | null; alpha: number; fontId: string; face: FaceInfo | null; trackingEm?: number | null;
  mark?: boolean; garbled?: boolean; words?: string; repeat?: boolean;
}
export interface FillRec { hex: string; alpha: number; area: number; pages: number[]; transform: Mat; text?: boolean }

export const IDENT: Mat = [1, 0, 0, 1, 0, 0];
export const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export const apply = (m: Mat, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const hex2 = (n: number): string => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
export const rgbHex = (r: number, g: number, b: number): string => `#${hex2(r * 255)}${hex2(g * 255)}${hex2(b * 255)}`.toUpperCase();
export const cmykHex = (c: number, m: number, y: number, k: number): string => rgbHex((1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k));

export function luminance(hex: string): number {
  const h = hex.replace('#', '').slice(0, 6);
  const parts = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const a = parts.map((c) => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * a[0]! + 0.7152 * a[1]! + 0.0722 * a[2]!;
}
export function saturation(hex: string): number {
  const h = hex.replace('#', '').slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const max = Math.max(r!, g!, b!), min = Math.min(r!, g!, b!);
  return max === 0 ? 0 : (max - min) / max;
}

// Clip a polygon to the page rectangle and return its area in page point squared; curves are sampled, holes not removed.
function clipPoly(poly: [number, number][], W: number, H: number): [number, number][] {
  const clip = (pts: [number, number][], inside: (p: [number, number]) => boolean, cut: (a: [number, number], b: [number, number]) => [number, number]): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
      const ia = inside(a), ib = inside(b);
      if (ia && ib) out.push(b);
      else if (ia && !ib) out.push(cut(a, b));
      else if (!ia && ib) { out.push(cut(a, b)); out.push(b); }
    }
    return out;
  };
  let p = poly;
  p = clip(p, (q) => q[0] >= 0, (a, b) => { const t = (0 - a[0]) / (b[0] - a[0]); return [0, a[1] + t * (b[1] - a[1])]; });
  if (!p.length) return p;
  p = clip(p, (q) => q[0] <= W, (a, b) => { const t = (W - a[0]) / (b[0] - a[0]); return [W, a[1] + t * (b[1] - a[1])]; });
  if (!p.length) return p;
  p = clip(p, (q) => q[1] >= 0, (a, b) => { const t = (0 - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), 0]; });
  if (!p.length) return p;
  p = clip(p, (q) => q[1] <= H, (a, b) => { const t = (H - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), H]; });
  return p;
}
function polygonArea(pts: [number, number][]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i]!, b = pts[(i + 1) % pts.length]!; s += a[0] * b[1] - b[0] * a[1]; }
  return Math.abs(s) / 2;
}
export function pathArea(data: ArrayLike<number>, ctm: Mat, W: number, H: number): number {
  const polys: [number, number][][] = [];
  let cur: [number, number][] | null = null;
  const to = (x: number, y: number): void => { if (cur) cur.push(apply(ctm, x, y)); };
  let i = 0, last: [number, number] = [0, 0];
  while (i < data.length) {
    const op = data[i++]!;
    if (op === 0) { if (cur && cur.length > 1) polys.push(cur); cur = []; const x = data[i++]!, y = data[i++]!; last = [x, y]; to(x, y); }
    else if (op === 1) { const x = data[i++]!, y = data[i++]!; last = [x, y]; to(x, y); }
    else if (op === 2) {
      const x1 = data[i++]!, y1 = data[i++]!, x2 = data[i++]!, y2 = data[i++]!, x3 = data[i++]!, y3 = data[i++]!;
      for (let s = 1; s <= 12; s++) { const t = s / 12, u = 1 - t; to(u ** 3 * last[0] + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3, u ** 3 * last[1] + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3); }
      last = [x3, y3];
    } else if (op === 3) {
      const x1 = data[i++]!, y1 = data[i++]!, x2 = data[i++]!, y2 = data[i++]!;
      for (let s = 1; s <= 10; s++) { const t = s / 10, u = 1 - t; to(u * u * last[0] + 2 * u * t * x1 + t * t * x2, u * u * last[1] + 2 * u * t * y1 + t * t * y2); }
      last = [x2, y2];
    } else if (op === 4) { if (cur && cur.length > 1) polys.push(cur); cur = cur && cur.length ? [cur[0]!] : []; }
  }
  if (cur && cur.length > 1) polys.push(cur);
  let total = 0;
  for (const poly of polys) total += polygonArea(clipPoly(poly, W, H));
  return total;
}

function stripSubset(name: string): string { return name.replace(/^[A-Z]{6}\+/, ''); }
function nameTable(buf: Uint8Array): Record<number, string> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.length < 12) return {};
  const numTables = dv.getUint16(4);
  let off = -1;
  for (let i = 0; i < numTables; i++) {
    const p = 12 + i * 16;
    if (p + 16 > buf.length) break;
    const tag = String.fromCharCode(buf[p]!, buf[p + 1]!, buf[p + 2]!, buf[p + 3]!);
    if (tag === 'name') { off = dv.getUint32(p + 8); break; }
  }
  if (off < 0 || off + 6 > buf.length) return {};
  const count = dv.getUint16(off + 2), strOff = off + dv.getUint16(off + 4);
  const out: Record<number, string> = {};
  for (let i = 0; i < count; i++) {
    const r = off + 6 + i * 12;
    if (r + 12 > buf.length) break;
    const pid = dv.getUint16(r), nid = dv.getUint16(r + 6), len = dv.getUint16(r + 8), so = dv.getUint16(r + 10);
    if (strOff + so + len > buf.length) continue;
    let s = '';
    if (pid === 3 || pid === 0) { for (let j = 0; j + 1 < len; j += 2) s += String.fromCharCode(dv.getUint16(strOff + so + j)); }
    else { for (let j = 0; j < len; j++) s += String.fromCharCode(buf[strOff + so + j]!); }
    if (!(nid in out) || pid === 3) out[nid] = s;
  }
  return out;
}
const WEIGHT_WORDS: [RegExp, number][] = [
  [/\b(thin|hairline|extralight|ultralight)\b/i, 100], [/\b(light)\b/i, 300], [/\b(regular|book|roman|normal)\b/i, 400],
  [/\b(medium)\b/i, 500], [/\b(semibold|demibold|semibold)\b/i, 600], [/\b(bold)\b/i, 700],
  [/\b(extrabold|ultrabold)\b/i, 800], [/\b(black|heavy)\b/i, 900],
];
export function faceFromFont(id: string, fo: { name?: string; data?: Uint8Array; isSerifFont?: boolean; isMonospace?: boolean; isMonospaceFont?: boolean } | null): FaceInfo {
  const postscript = stripSubset(fo?.name ?? id);
  let family = '';
  let sub = '';
  try {
    if (fo?.data && fo.data.length) {
      const names = nameTable(fo.data);
      if (names[1]) family = stripSubset(names[1]);
      if (names[2]) sub = stripSubset(names[2]);
    }
  } catch { /* fall back to the PDF name */ }
  const fromNameTable = Boolean(family);
  if (!family) {
    // The PDF font name: its first hyphen part is the family, the rest is style (e.g. SpaceGrotesk-Medium).
    const parts = postscript.split(/[-_]/);
    let raw = parts[0] ?? postscript;
    for (const w of ['Mono', 'Sans', 'Serif', 'Grotesk', 'Display', 'Headline', 'Text', 'Roman', 'Pro', 'Std']) {
      raw = raw.replace(new RegExp(`(?<=[a-z])(${w})(?=[A-Z0-9]|$)`, 'g'), ' $1');
    }
    raw = raw.replace(/([A-Za-z])(\d)/g, '$1 $2');
    const known = raw !== (parts[0] ?? postscript);
    if (!known) raw = raw.replace(/([a-z])([A-Z])/g, '$1 $2');
    family = raw.replace(/\s+/g, ' ').trim();
    sub = parts.slice(1).join(' ');
  }
  const all = `${family} ${sub} ${postscript}`;
  const italic = /italic|oblique|(?:^|[-_ ])it(?:$|[-_ ])/i.test(all);
  let weight = 400;
  for (const [re, w] of WEIGHT_WORDS) if (re.test(all)) weight = Math.max(weight, w);
  if (/\b(semibold|demibold)\b/i.test(all)) weight = 600;
  if (/\b(extrabold|ultrabold)\b/i.test(all)) weight = 800;
  if (/\b(black|heavy)\b/i.test(all)) weight = 900;
  if (/\bthin|hairline|extralight|ultralight\b/i.test(all)) weight = 200;
  // Pull a trailing style word out of the family name (e.g. "Space Grotesk Medium").
  const styleWord = /\s+(Thin|ExtraLight|Light|Regular|Medium|SemiBold|DemiBold|Bold|ExtraBold|Black|Italic|Oblique|It)$/i;
  const base = (fromNameTable ? family.replace(styleWord, '').trim() : family) || family;
  const wStr = isWeightValue(String(weight)) ? String(weight) : '400';
  const style = isStyleValue(italic ? 'italic' : 'normal') ? (italic ? 'italic' : 'normal') : 'normal';
  const cls = classFromPdf(fo);
  const classMeasure: Record<string, string> = Object.fromEntries(Object.entries(cls.measure ?? {}).map(([k, v]) => [k, String(v)]));
  return { family: base, weight: wStr, style, postscript, id, fontClass: cls.value, classMeasure };
}

export let pdfModule: any = null;
export async function pdfjs(): Promise<any> {
  if (pdfModule) return pdfModule;
  const legacy = path.join(PAYLOAD, 'pdfjs', 'pdf-legacy.mjs');
  const main = path.join(PAYLOAD, 'pdfjs', 'pdf.min.mjs'), worker = path.join(PAYLOAD, 'pdfjs', 'pdf.worker.min.mjs');
  if (!fs.existsSync(main) || !fs.existsSync(worker)) throw new CliExit('template read: pdf.js is missing from the package payload. Run npm run build.', 1);
  const origWarn = console.warn;
  console.warn = (): void => {};
  try {
    if (fs.existsSync(legacy)) {
      pdfModule = await import(pathToFileURL(legacy).href);
      pdfModule.GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(PAYLOAD, 'pdfjs', 'pdf.worker.min.mjs')).href;
    } else {
      pdfModule = await import(pathToFileURL(main).href);
      pdfModule.GlobalWorkerOptions.workerSrc = pathToFileURL(worker).href;
    }
  } finally { console.warn = origWarn; }
  return pdfModule;
}

export function isPua(ch: string): boolean { return /\p{Co}/u.test(ch); }
export function isControl(ch: string): boolean { return /\p{Cc}/u.test(ch); }
