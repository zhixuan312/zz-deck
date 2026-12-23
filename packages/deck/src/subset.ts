// A learned look's fonts, cut for one built deck (or proof) with HarfBuzz's own subsetter in WASM.
// The look's font files are never changed; each embedded cut copy is written as WOFF (zlib only).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { PAYLOAD } from './config.ts';
import { fail } from './fail.ts';
import { fontPath } from './template/load.ts';
import type { ResolvedTemplate } from './template/types.ts';

export interface FontResult {
  data: Buffer;
  mime: string;
  ext: string;
  cut: boolean;
  reason?: string;
}
export interface LearnedFonts {
  drawnFamilies: Set<string>;
  byFile: Map<string, FontResult>;
}
export interface LearnedFontOptions {
  lang: string;
  text: string;
  log?: (line: string) => void;
}

const MIME: Record<string, string> = {
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.otf': 'font/otf', '.ttf': 'font/ttf',
};
export function formatBytes(n: number): string {
  if (n >= 1048576) return `${(n / 1048576).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} bytes`;
}

const ASCII = (() => { let s = ''; for (let c = 0x20; c <= 0x7e; c++) s += String.fromCharCode(c); return s; })();
const CJK_PUNCT = '，。、；：？！“”‘’（）《》〈〉【】「」『』〔〕…—–·～￥％＋－＝／＼｜＜＞＆＃＠＊';
function addCodePoints(set: Set<number>, text: string): void {
  for (const ch of text) { const cp = ch.codePointAt(0)!; if (cp >= 0x20 || cp === 9 || cp === 10 || cp === 13) set.add(cp); }
}
const VIEWER_SYMBOLS = '—−€£¥≈≤≥–°µ·§…';
function subsetCodePoints(actual: Set<number>): Set<number> {
  const out = new Set(actual);
  addCodePoints(out, ASCII);
  addCodePoints(out, CJK_PUNCT);
  addCodePoints(out, VIEWER_SYMBOLS);
  for (let cp = 0x2010; cp <= 0x2027; cp++) out.add(cp);
  for (let cp = 0x3000; cp <= 0x303f; cp++) out.add(cp);
  for (const [a, b] of [[0xff01, 0xff0f], [0xff1a, 0xff20], [0xff3b, 0xff40], [0xff5b, 0xff5e], [0xffe0, 0xffe6]]) {
    for (let cp = a!; cp <= b!; cp++) out.add(cp);
  }
  return out;
}

let chassisCache: string | null = null;
function chassisText(): string {
  if (chassisCache === null) {
    const p = path.join(PAYLOAD, 'deck-chassis.html');
    chassisCache = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
  }
  return chassisCache;
}
function unescapeJs(s: string): string {
  return s.slice(1, -1).replace(/\\(.)/g, (_, c: string) => ({ n: '\n', r: '\r', t: '\t' }[c] ?? c));
}
function unescapeCss(s: string): string {
  return s.replace(/\\([0-9a-fA-F]{1,6})\s?|\\(.)/g, (_, hex: string | undefined, c: string | undefined) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : c ?? '');
}
/** The viewer's own words in one language, read from the bundled viewer script and style sheets. */
export function viewerCharacters(lang: string): Set<number> {
  const zh = lang.toLowerCase().startsWith('zh');
  const text = chassisText();
  const out = new Set<number>();
  const pick = (zhPart: string, enPart: string) => addCodePoints(out, zh ? zhPart : enPart);
  let m: RegExpExecArray | null;
  const reWords = /const words=zh\?\{([\s\S]*?)\}:\{([\s\S]*?)\};/g;
  while ((m = reWords.exec(text))) pick(m[1]!, m[2]!);
  const reAssign = /Object\.assign\(W,\s*zh\?\{([\s\S]*?)\}:\{([\s\S]*?)\}\);/g;
  while ((m = reAssign.exec(text))) pick(m[1]!, m[2]!);
  const reFig = /lang\.startsWith\('zh'\)\?('(?:[^'\\]|\\.)*'):('(?:[^'\\]|\\.)*')/g;
  while ((m = reFig.exec(text))) pick(unescapeJs(m[1]!), unescapeJs(m[2]!));
  // CSS content writes some viewer words, such as the document callout labels (说明, 提示, 重要, 警告, 注意).
  const reCss = /content\s*:\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g;
  while ((m = reCss.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 500), m.index);
    const open = before.lastIndexOf('{');
    if (open < 0) continue;
    const prev = before.lastIndexOf('}', open);
    const sel = before.slice(prev + 1, open);
    if (/:lang\(\s*zh\b/i.test(sel) && !zh) continue;
    const raw = m[1]!;
    addCodePoints(out, unescapeCss(raw.slice(1, -1)));
  }
  return out;
}

// ---- Font table reading (SFNT, WOFF, WOFF2) for cmap, fvar and name; no font outline parsing. ----
const WOFF2_TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep',
  'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS',
  'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln',
  'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf',
  'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];
export const MAX_FONT_TABLES_BYTES = 32 * 1024 * 1024;
const MAX_CMAP_CODE_POINTS = 0x110000;
const MAX_CMAP_TOTAL_CODE_POINTS = MAX_CMAP_CODE_POINTS * 4;
const MAX_CMAP_UNITS = 65536;
const MAX_CMAP_RECORDS = 1024;
/** A font file whose declared sizes or cmap ranges run past their bounds is refused, never expanded. */
export class FontRefusal extends Error {}

function sfntTables(data: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  if (data.length < 12) return out;
  const num = Math.min(data.readUInt16BE(4), Math.floor((data.length - 12) / 16));
  for (let i = 0; i < num; i++) {
    const r = 12 + i * 16;
    const tag = data.toString('latin1', r, r + 4);
    const off = data.readUInt32BE(r + 8), len = data.readUInt32BE(r + 12);
    if (off + len <= data.length) out.set(tag, data.subarray(off, off + len));
  }
  return out;
}

/** Read the tables of an sfnt, WOFF or WOFF2 font, bounding every declared length before decompressing or looping. */
export function readFontTables(data: Buffer): Map<string, Buffer> {
  try {
    const out = new Map<string, Buffer>();
    const sig = data.length >= 4 ? data.toString('latin1', 0, 4) : '';
    if (sig === 'wOFF') {
      if (data.length < 44) throw new FontRefusal('the WOFF header is short');
      const num = data.readUInt16BE(12);
      if (44 + num * 20 > data.length) throw new FontRefusal('the WOFF table directory runs past the file');
      const entries: { tag: string; off: number; comp: number; orig: number }[] = [];
      let total = 0;
      for (let i = 0; i < num; i++) {
        const r = 44 + i * 20;
        const tag = data.toString('latin1', r, r + 4);
        const off = data.readUInt32BE(r + 4), comp = data.readUInt32BE(r + 8), orig = data.readUInt32BE(r + 12);
        if (off + comp > data.length) throw new FontRefusal('a WOFF table runs past the file');
        if (comp > orig) throw new FontRefusal('the WOFF table lengths are invalid');
        if (orig > MAX_FONT_TABLES_BYTES) throw new FontRefusal(`the WOFF tables declare ${formatBytes(orig)} for one table (limit ${formatBytes(MAX_FONT_TABLES_BYTES)})`);
        total += orig;
        if (!Number.isSafeInteger(total) || total > MAX_FONT_TABLES_BYTES) throw new FontRefusal(`the WOFF tables declare ${formatBytes(total)} (limit ${formatBytes(MAX_FONT_TABLES_BYTES)})`);
        entries.push({ tag, off, comp, orig });
      }
      for (const e of entries) {
        let raw: Buffer;
        if (e.comp === e.orig) raw = data.subarray(e.off, e.off + e.comp);
        else {
          try { raw = zlib.inflateSync(data.subarray(e.off, e.off + e.comp), { maxOutputLength: e.orig }); }
          catch { throw new FontRefusal('a WOFF table cannot be decompressed within its declared length'); }
          if (raw.length !== e.orig) throw new FontRefusal('a WOFF table expands past its declared length');
        }
        out.set(e.tag, raw);
      }
      return out;
    }
    if (sig === 'wOF2') {
      if (data.length < 48) throw new FontRefusal('the WOFF2 header is short');
      const num = data.readUInt16BE(12), totalCompressedSize = data.readUInt32BE(20);
      let dir = 48;
      const readBase = (): number => {
        let v = 0;
        for (let i = 0; i < 5; i++) {
          if (dir >= data.length) throw new FontRefusal('the WOFF2 table directory is short');
          const b = data[dir++]!;
          v = v * 128 + (b & 0x7f);
          if (!Number.isSafeInteger(v)) throw new FontRefusal('a WOFF2 table length is too large');
          if (!(b & 0x80)) return v;
        }
        throw new FontRefusal('a WOFF2 base-128 number is malformed');
      };
      const entries: { tag: string; len: number }[] = [];
      let total = 0;
      for (let i = 0; i < num; i++) {
        if (dir >= data.length) throw new FontRefusal('the WOFF2 table directory is short');
        const flags = data[dir++]!, tagIdx = flags & 0x3f, tv = (flags >> 6) & 3;
        let tag: string;
        if (tagIdx === 63) {
          if (dir + 4 > data.length) throw new FontRefusal('the WOFF2 table directory is short');
          tag = data.toString('latin1', dir, dir + 4); dir += 4;
        } else tag = WOFF2_TAGS[tagIdx]!;
        if (!tag) throw new FontRefusal('the WOFF2 names an unknown table');
        const origLen = readBase();
        const transformed = tag === 'glyf' || tag === 'loca' ? tv === 0 : tv !== 0;
        const len = transformed ? readBase() : origLen;
        if (!Number.isSafeInteger(len) || len < 0) throw new FontRefusal('the WOFF2 declares an invalid table length');
        total += len;
        if (!Number.isSafeInteger(total) || total > MAX_FONT_TABLES_BYTES) throw new FontRefusal(`the WOFF2 tables declare ${formatBytes(total)} (limit ${formatBytes(MAX_FONT_TABLES_BYTES)})`);
        entries.push({ tag, len });
      }
      if (!entries.length) return out;
      if (totalCompressedSize <= 0 || dir + totalCompressedSize > data.length) throw new FontRefusal('the WOFF2 compressed data runs past the file');
      let raw: Buffer;
      try { raw = zlib.brotliDecompressSync(data.subarray(dir, dir + totalCompressedSize), { maxOutputLength: total }); }
      catch { throw new FontRefusal('the WOFF2 data cannot be decompressed within its declared size'); }
      if (raw.length !== total) throw new FontRefusal('the WOFF2 data does not match its declared table lengths');
      let pos = 0;
      for (const t of entries) {
        if (pos + t.len > raw.length) throw new FontRefusal('a WOFF2 table runs past the decompressed data');
        out.set(t.tag, raw.subarray(pos, pos + t.len));
        pos += t.len;
      }
      return out;
    }
    return sfntTables(data);
  } catch (e) {
    if (e instanceof FontRefusal) throw e;
    throw new FontRefusal('the font tables cannot be read');
  }
}

interface CmapSelection { fmt12: number; fmt13: number; fmt4: number }
/** Bound the whole cmap table once: every format 4, 12 and 13 subtable is checked by its real code points. */
function validateCmap(table: Buffer): CmapSelection {
  const sel: CmapSelection = { fmt12: -1, fmt13: -1, fmt4: -1 };
  if (!table || table.length < 4) return sel;
  const num = table.readUInt16BE(2);
  if (num > MAX_CMAP_RECORDS) throw new FontRefusal(`the cmap table declares more than ${MAX_CMAP_RECORDS} encoding records`);
  if (4 + num * 8 > table.length) throw new FontRefusal('the cmap directory runs past the font');
  let totalPoints = 0, totalUnits = 0;
  const addPoints = (claimed: number): void => {
    totalPoints += claimed;
    if (totalPoints > MAX_CMAP_TOTAL_CODE_POINTS) throw new FontRefusal(`the cmap table declares more than ${MAX_CMAP_TOTAL_CODE_POINTS} code points`);
  };
  // Several encoding records may point to one subtable; its segments and groups are totalled once, not once per record.
  const seenOffsets = new Set<number>();
  for (let i = 0; i < num; i++) {
    const rec = 4 + i * 8;
    const platform = table.readUInt16BE(rec), enc = table.readUInt16BE(rec + 2), off = table.readUInt32BE(rec + 4);
    if (off + 2 > table.length) throw new FontRefusal('a cmap subtable runs past the font');
    const format = table.readUInt16BE(off);
    if (seenOffsets.has(off)) {
      if ((format === 12 || format === 13) && ((platform === 3 && enc === 10) || platform === 0)) {
        if (format === 12) sel.fmt12 = off; else sel.fmt13 = off;
      } else if (format === 4 && ((platform === 3 && enc === 1) || platform === 0)) sel.fmt4 = off;
      continue;
    }
    seenOffsets.add(off);
    if (format === 12 || format === 13) {
      if (off + 16 > table.length) throw new FontRefusal(`the cmap format ${format} is short`);
      const groups = table.readUInt32BE(off + 12);
      if (groups > Math.floor((table.length - off - 16) / 12)) throw new FontRefusal(`the cmap format ${format} claims more groups than the font holds`);
      totalUnits += groups;
      if (totalUnits > MAX_CMAP_UNITS) throw new FontRefusal(`the cmap table declares more than ${MAX_CMAP_UNITS} segments and groups`);
      let claimed = 0;
      for (let j = 0; j < groups; j++) {
        const g = off + 16 + j * 12;
        const start = table.readUInt32BE(g), end = table.readUInt32BE(g + 4);
        if (start > end || end > 0x10ffff) throw new FontRefusal(`the cmap format ${format} has a range past U+10FFFF`);
        claimed += end - start + 1;
        if (claimed > MAX_CMAP_CODE_POINTS) throw new FontRefusal(`the cmap format ${format} declares more than ${MAX_CMAP_CODE_POINTS} code points`);
      }
      addPoints(claimed);
      if (format === 12 && ((platform === 3 && enc === 10) || platform === 0)) sel.fmt12 = off;
      if (format === 13 && ((platform === 3 && enc === 10) || platform === 0)) sel.fmt13 = off;
    } else if (format === 4) {
      if (off + 14 > table.length) throw new FontRefusal('the cmap format 4 is short');
      const segCountX2 = table.readUInt16BE(off + 6);
      if (segCountX2 % 2) throw new FontRefusal('the cmap format 4 has a bad segment count');
      const segCount = segCountX2 / 2;
      totalUnits += segCount;
      if (totalUnits > MAX_CMAP_UNITS) throw new FontRefusal(`the cmap table declares more than ${MAX_CMAP_UNITS} segments and groups`);
      const endBase = off + 14, startBase = endBase + segCount * 2 + 2;
      const deltaBase = startBase + segCount * 2, rangeBase = deltaBase + segCount * 2;
      if (rangeBase + segCount * 2 > table.length) throw new FontRefusal('the cmap format 4 runs past the font');
      let claimed = 0;
      for (let j = 0; j < segCount; j++) {
        const end = table.readUInt16BE(endBase + j * 2), start = table.readUInt16BE(startBase + j * 2);
        if (end >= start && !(start === 0xffff && end === 0xffff)) {
          claimed += end - start + 1;
          if (claimed > MAX_CMAP_CODE_POINTS) throw new FontRefusal(`the cmap format 4 declares more than ${MAX_CMAP_CODE_POINTS} code points`);
        }
      }
      addPoints(claimed);
      if ((platform === 3 && enc === 1) || platform === 0) sel.fmt4 = off;
    }
  }
  return sel;
}
export function parseCmap(table: Buffer): Set<number> {
  const out = new Set<number>();
  if (!table || table.length < 4) return out;
  const sel = validateCmap(table);
  const off = sel.fmt12 >= 0 ? sel.fmt12 : sel.fmt13 >= 0 ? sel.fmt13 : sel.fmt4;
  if (off < 0) return out;
  const format = table.readUInt16BE(off);
  if (format === 12 || format === 13) {
    const groups = table.readUInt32BE(off + 12);
    for (let i = 0; i < groups; i++) {
      const g = off + 16 + i * 12;
      const start = table.readUInt32BE(g), end = table.readUInt32BE(g + 4), glyph = table.readUInt32BE(g + 8);
      if (!glyph) continue;
      for (let cp = start; cp <= end; cp++) out.add(cp);
    }
  } else if (format === 4) {
    const segCount = table.readUInt16BE(off + 6) / 2;
    const endBase = off + 14, startBase = endBase + segCount * 2 + 2;
    const deltaBase = startBase + segCount * 2, rangeBase = deltaBase + segCount * 2;
    for (let i = 0; i < segCount; i++) {
      const end = table.readUInt16BE(endBase + i * 2), start = table.readUInt16BE(startBase + i * 2);
      const delta = table.readUInt16BE(deltaBase + i * 2), range = table.readUInt16BE(rangeBase + i * 2);
      for (let cp = start; cp <= end && cp !== 0xffff; cp++) {
        let glyph: number;
        if (range === 0) glyph = (cp + delta) & 0xffff;
        else {
          const at = rangeBase + i * 2 + range + (cp - start) * 2;
          glyph = at + 2 <= table.length ? table.readUInt16BE(at) : 0;
          if (glyph) glyph = (glyph + delta) & 0xffff;
        }
        if (glyph) out.add(cp);
      }
    }
  }
  return out;
}
function nameFamily(table: Buffer): string {
  if (!table || table.length < 6) return '';
  const count = table.readUInt16BE(2), strOff = table.readUInt16BE(4);
  let family = '', typo = '';
  for (let i = 0; i < count; i++) {
    const r = 6 + i * 12;
    if (r + 12 > table.length) break;
    const platform = table.readUInt16BE(r), lang = table.readUInt16BE(r + 4), nameID = table.readUInt16BE(r + 6);
    if (nameID !== 1 && nameID !== 16) continue;
    const len = table.readUInt16BE(r + 8), off = strOff + table.readUInt16BE(r + 10);
    const raw = table.subarray(off, off + len);
    let s: string;
    if (platform === 3 || platform === 0) {
      const b = Buffer.from(raw);
      for (let j = 0; j + 1 < b.length; j += 2) { const x = b[j]!; b[j] = b[j + 1]!; b[j + 1] = x; }
      s = b.toString('utf16le');
    } else s = raw.toString('latin1');
    if (nameID === 16 && platform === 3 && lang === 0x409) typo = s;
    else if (nameID === 1 && platform === 3 && lang === 0x409 && !family) family = s;
    else if (nameID === 16 && !typo) typo = s;
    else if (nameID === 1 && !family) family = s;
  }
  return typo || family;
}
function layoutFeatures(tables: Map<string, Buffer>): string[] {
  const tags = new Set<string>();
  for (const key of ['GSUB', 'GPOS']) {
    const t = tables.get(key);
    if (!t || t.length < 10) continue;
    const fl = t.readUInt16BE(6);
    if (fl + 2 > t.length) continue;
    const n = t.readUInt16BE(fl);
    for (let i = 0; i < n; i++) {
      const r = fl + 2 + i * 6;
      if (r + 6 > t.length) break;
      tags.add(t.toString('latin1', r, r + 4));
    }
  }
  return [...tags];
}
function fvarWeightAxis(table: Buffer): { min: number; def: number; max: number } | null {
  if (!table || table.length < 16) return null;
  const axesOffset = table.readUInt16BE(4), axisCount = table.readUInt16BE(8), axisSize = table.readUInt16BE(10);
  for (let i = 0; i < axisCount; i++) {
    const at = axesOffset + i * axisSize;
    if (at + 20 > table.length) break;
    if (table.toString('latin1', at, at + 4) !== 'wght') continue;
    return { min: table.readInt32BE(at + 4) / 65536, def: table.readInt32BE(at + 8) / 65536, max: table.readInt32BE(at + 12) / 65536 };
  }
  return null;
}

// ---- OFL Reserved Font Names ----
export function reservedFontNames(licence: string): string[] {
  const names = new Set<string>();
  const header = licence.split(/SIL OPEN FONT LICENSE/i)[0]!;
  const re = /with\s+Reserved\s+Font\s+Names?\s+([^\n]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(header))) {
    const rest = m[1]!;
    const quoted = [...rest.matchAll(/['‘’"“”]([^'‘’"“”]+)['‘’"“”]/g)].map((x) => x[1]!.trim()).filter(Boolean);
    if (quoted.length) for (const n of quoted) names.add(n);
    else { const token = rest.split(/[.,;]/)[0]!.trim(); if (token) names.add(token); }
  }
  return [...names];
}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A reserved name changes only as a whole word: a word that merely contains it stays.
function replaceName(s: string, from: string, to: string): string {
  if (!from) return s;
  return s.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRe(from)}(?![\\p{L}\\p{N}_])`, 'giu'), to);
}
function replaceAnywhere(s: string, from: string, to: string): string {
  return from ? s.replace(new RegExp(escapeRe(from), 'giu'), to) : s;
}
// Name IDs a viewer shows or that name the family and instance: only these change. Copyright, trademark, vendor,
// licence and all other records keep their exact bytes.
const RENAME_IDS = new Set([1, 2, 3, 4, 6, 16, 17, 21, 22]);
function renamedNameTable(table: Buffer, reserved: string[]): Buffer {
  const oldFamily = nameFamily(table);
  // A reserved name that names the family itself must leave no compound form (SourceSerif4Roman) in a PostScript name.
  const familyRenamed = reserved.some((r) => replaceName(oldFamily, r, 'Deck') !== oldFamily);
  let newFamily = oldFamily;
  for (const r of reserved) newFamily = replaceName(newFamily, r, 'Deck');
  newFamily = newFamily.replace(/\s+/g, ' ').trim();
  if (!newFamily || newFamily === oldFamily) newFamily = `${oldFamily} Subset`.trim();
  const count = table.readUInt16BE(2), strOff = table.readUInt16BE(4);
  const entries: { platform: number; enc: number; lang: number; id: number; raw: Buffer }[] = [];
  for (let i = 0; i < count; i++) {
    const r = 6 + i * 12;
    if (r + 12 > table.length) break;
    const platform = table.readUInt16BE(r), enc = table.readUInt16BE(r + 2), lang = table.readUInt16BE(r + 4), id = table.readUInt16BE(r + 6);
    const len = table.readUInt16BE(r + 8), off = strOff + table.readUInt16BE(r + 10);
    const original = table.subarray(off, off + len);
    if (!RENAME_IDS.has(id)) { entries.push({ platform, enc, lang, id, raw: original }); continue; }
    let s: string;
    if (platform === 3 || platform === 0) {
      const b = Buffer.from(original);
      for (let j = 0; j + 1 < b.length; j += 2) { const x = b[j]!; b[j] = b[j + 1]!; b[j + 1] = x; }
      s = b.toString('utf16le');
    } else s = original.toString('latin1');
    const postscript = id === 3 || id === 6;
    for (const rn of reserved) s = postscript && familyRenamed ? replaceAnywhere(s, rn, 'Deck') : replaceName(s, rn, 'Deck');
    s = postscript ? replaceAnywhere(s, oldFamily, newFamily) : replaceName(s, oldFamily, newFamily);
    const compactOld = oldFamily.replace(/\s+/g, ''), compactNew = newFamily.replace(/\s+/g, '');
    if (compactOld && compactOld !== oldFamily) s = postscript ? replaceAnywhere(s, compactOld, compactNew) : replaceName(s, compactOld, compactNew);
    if (id === 1 || id === 16 || id === 21) s = newFamily;
    if (id === 6) s = s.replace(/[^A-Za-z0-9-]/g, '');
    const raw = platform === 3 || platform === 0
      ? (() => { const b = Buffer.from(s, 'utf16le'); for (let j = 0; j + 1 < b.length; j += 2) { const x = b[j]!; b[j] = b[j + 1]!; b[j + 1] = x; } return b; })()
      : Buffer.from(s, 'latin1');
    entries.push({ platform, enc, lang, id, raw });
  }
  let off = 0;
  for (const e of entries) off += e.raw.length;
  const out = Buffer.alloc(6 + entries.length * 12 + off);
  out.writeUInt16BE(0, 0); out.writeUInt16BE(entries.length, 2); out.writeUInt16BE(6 + entries.length * 12, 4);
  let str = 6 + entries.length * 12;
  entries.forEach((e, i) => {
    const r = 6 + i * 12;
    out.writeUInt16BE(e.platform, r); out.writeUInt16BE(e.enc, r + 2); out.writeUInt16BE(e.lang, r + 4); out.writeUInt16BE(e.id, r + 6);
    out.writeUInt16BE(e.raw.length, r + 8); out.writeUInt16BE(str - (6 + entries.length * 12), r + 10);
    e.raw.copy(out, str);
    str += e.raw.length;
  });
  return out;
}

// HarfBuzz drops the legacy `kern` table when a font has one; for a script it does not name (a mixed Han/Latin run
// falls to DFLT), the GPOS kern feature must also sit under DFLT. Copy the Latn default language system's features
// to DFLT when the original font carried a `kern` table and the subset did not keep it.
function dfltLangSysFromLatn(gpos: Buffer): Buffer | null {
  try {
    const sl = gpos.readUInt16BE(4), count = gpos.readUInt16BE(sl);
    let dflt = -1, latn = -1;
    for (let i = 0; i < count; i++) {
      const r = sl + 2 + i * 6;
      const tag = gpos.toString('latin1', r, r + 4), off = sl + gpos.readUInt16BE(r + 4);
      if (tag === 'DFLT') dflt = off;
      if (tag === 'latn') latn = off;
    }
    if (dflt < 0 || latn < 0) return null;
    const latnLang = latn + gpos.readUInt16BE(latn);
    if (latnLang <= latn) return null;
    const n = gpos.readUInt16BE(latnLang + 4);
    if (!n || latnLang + 6 + n * 2 > gpos.length) return null;
    const lang = Buffer.alloc(6 + n * 2);
    lang.writeUInt16BE(0, 0); lang.writeUInt16BE(0xffff, 2); lang.writeUInt16BE(n, 4);
    gpos.copy(lang, 6, latnLang + 6, latnLang + 6 + n * 2);
    const offset = gpos.length - dflt;
    if (offset > 0xffff) return null;
    const out = Buffer.concat([gpos, lang]);
    out.writeUInt16BE(offset, dflt);
    return out;
  } catch { return null; }
}

// ---- WOFF 1.0 writer: tables deflated with Node's own zlib. ----
function tableChecksum(data: Buffer): number {
  let sum = 0;
  const padded = Buffer.alloc((data.length + 3) & ~3);
  data.copy(padded);
  for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
  return sum >>> 0;
}
function woffFromSfnt(sfnt: Buffer, edit?: (tables: Map<string, Buffer>) => void): Buffer {
  const tables = sfntTables(sfnt);
  if (edit) edit(tables);
  const flavor = sfnt.readUInt32BE(0);
  const list = [...tables.entries()].map(([tag, data]) => ({ tag, data })).sort((a, b) => a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0);
  const totalSfntSize = 12 + list.length * 16 + list.reduce((n, t) => n + ((t.data.length + 3) & ~3), 0);
  const blocks = list.map((t) => {
    const comp = zlib.deflateSync(t.data);
    return { ...t, stored: comp.length < t.data.length ? comp : t.data, checksum: tableChecksum(t.data) };
  });
  let length = 44 + blocks.length * 20;
  for (const b of blocks) length += (b.stored.length + 3) & ~3;
  const out = Buffer.alloc(length);
  out.write('wOFF', 0, 'latin1');
  out.writeUInt32BE(flavor, 4);
  out.writeUInt32BE(length, 8);
  out.writeUInt16BE(blocks.length, 12);
  out.writeUInt16BE(0, 14);
  out.writeUInt32BE(totalSfntSize, 16);
  out.writeUInt16BE(1, 20); out.writeUInt16BE(0, 22);
  let off = 44 + blocks.length * 20;
  blocks.forEach((b, i) => {
    const r = 44 + i * 20;
    out.write(b.tag, r, 4, 'latin1');
    out.writeUInt32BE(off, r + 4);
    out.writeUInt32BE(b.stored.length, r + 8);
    out.writeUInt32BE(b.data.length, r + 12);
    out.writeUInt32BE(b.checksum, r + 16);
    b.stored.copy(out, off);
    off += (b.stored.length + 3) & ~3;
  });
  return out;
}

// ---- HarfBuzz subsetter in WASM ----
type HbExports = Record<string, (...args: number[]) => number> & { memory: WebAssembly.Memory };
let hb: HbExports | null = null;
function hbExports(): HbExports {
  if (hb) return hb;
  const file = path.join(PAYLOAD, 'harfbuzz', 'harfbuzz-subset.wasm');
  if (!fs.existsSync(file)) throw new Error(`HarfBuzz subsetter is not in the payload at ${file}`);
  const mod = new WebAssembly.Module(fs.readFileSync(file));
  const inst = new WebAssembly.Instance(mod, {});
  const ex = inst.exports as unknown as HbExports;
  (ex._initialize as unknown as (() => void) | undefined)?.();
  hb = ex;
  return ex;
}
const hbTag = (s: string): number => ((s.charCodeAt(0) & 255) << 24) | ((s.charCodeAt(1) & 255) << 16) | ((s.charCodeAt(2) & 255) << 8) | (s.charCodeAt(3) & 255);
function hbSubset(data: Buffer, chars: Set<number>, axis: { min: number; def: number; max: number } | null, weights: number[], features: string[]): Buffer | null {
  const e = hbExports();
  const ptr = e.malloc!(data.length);
  if (!ptr) return null;
  new Uint8Array(e.memory.buffer).set(data, ptr);
  const blob = e.hb_blob_create!(ptr, data.length, 2, ptr, 0);
  const face = e.hb_face_create!(blob, 0);
  const input = e.hb_subset_input_create_or_fail!();
  const cleanup = (outBlob: number, outFace: number, out: Buffer | null) => {
    if (outBlob) e.hb_blob_destroy!(outBlob);
    if (outFace) e.hb_face_destroy!(outFace);
    if (input) e.hb_subset_input_destroy!(input);
    if (face) e.hb_face_destroy!(face);
    if (blob) e.hb_blob_destroy!(blob);
    e.free!(ptr);
    return out;
  };
  if (!face || !input) return cleanup(0, 0, null);
  const set = e.hb_subset_input_unicode_set!(input);
  for (const cp of [...chars].sort((a, b) => a - b)) e.hb_set_add!(set, cp);
  // Keep every layout feature the font itself carries: tabular figures, capitals, ligatures, kerning and locl forms.
  const featureSet = e.hb_subset_input_set?.(input, 6);
  if (featureSet) for (const tag of features) e.hb_set_add!(featureSet, hbTag(tag));
  if (axis && weights.length) {
    const used = [...new Set(weights.filter((w) => Number.isFinite(w)).map((w) => Math.max(axis.min, Math.min(axis.max, w))))].sort((a, b) => a - b);
    if (used.length) {
      const lo = used[0]!, hi = used[used.length - 1]!;
      if (lo === hi) e.hb_subset_input_pin_axis_location?.(input, face, hbTag('wght'), lo);
      else e.hb_subset_input_set_axis_range?.(input, face, hbTag('wght'), lo, hi, Math.max(lo, Math.min(hi, axis.def)));
    }
  }
  const outFace = e.hb_subset_or_fail!(face, input);
  if (!outFace) return cleanup(0, 0, null);
  const outBlob = e.hb_face_reference_blob!(outFace);
  if (!outBlob) return cleanup(0, outFace, null);
  const lenPtr = e.malloc!(4);
  if (!lenPtr) return cleanup(outBlob, outFace, null);
  const dataPtr = e.hb_blob_get_data!(outBlob, lenPtr);
  const len = new DataView(e.memory.buffer).getUint32(lenPtr, true);
  const out = dataPtr && len ? Buffer.from(new Uint8Array(e.memory.buffer, dataPtr, len)) : null;
  e.free!(lenPtr);
  return cleanup(outBlob, outFace, out);
}

/** Cut one font file with HarfBuzz; write it as WOFF. On failure return the whole file and the reason. */
export function subsetFontFile(data: Buffer, rel: string, chars: Set<number>, weights: number[], reserved: string[]): FontResult {
  const ext = path.extname(rel).toLowerCase();
  const whole = (reason: string): FontResult => ({ data, mime: MIME[ext] ?? 'font/ttf', ext, cut: false, reason });
  if (data.length < 4) return whole('too short to read');
  const sig = data.toString('latin1', 0, 4);
  const sfnt = (data[0] === 0 && data[1] === 1 && data[2] === 0 && data[3] === 0) || sig === 'OTTO' || sig === 'true' || sig === 'typ1';
  if (!sfnt) return whole(sig === 'wOF2' ? 'WOFF2 input' : sig === 'wOFF' ? 'WOFF input' : 'not a TrueType or OpenType file');
  let tables: Map<string, Buffer>;
  try { tables = sfntTables(data); } catch { return whole('unreadable font tables'); }
  try {
    const cm = tables.get('cmap');
    if (cm) validateCmap(cm);
  } catch (e) {
    if (e instanceof FontRefusal) fail(`Font ${rel} (${formatBytes(data.length)}) refused: ${e.message}.`);
    throw e;
  }
  const originalName = tables.get('name');
  const axis = fvarWeightAxis(tables.get('fvar') ?? Buffer.alloc(0));
  const features = layoutFeatures(tables);
  let out: Buffer | null;
  try { out = hbSubset(data, chars, axis, weights, features); } catch { out = null; }
  if (!out || out.length < 12) return whole('the subsetter could not cut it');
  const lostKern = tables.has('kern') && !sfntTables(out).has('kern');
  try {
    const woff = woffFromSfnt(out, (t) => {
      // Keep the original name table so only the naming records change: copyright, trademark, vendor and licence
      // records stay byte for byte. With a reserved name, rename only the records a viewer shows.
      const name = originalName ?? t.get('name');
      if (name) t.set('name', reserved.length ? renamedNameTable(name, reserved) : name);
      if (lostKern) {
        const gpos = t.get('GPOS');
        if (gpos) { const fixed = dfltLangSysFromLatn(gpos); if (fixed) t.set('GPOS', fixed); }
      }
    });
    return { data: woff, mime: 'font/woff', ext: 'woff', cut: true };
  } catch { return whole('could not write the cut font'); }
}

function stackFamilies(value: string): string[] {
  const out: string[] = [];
  let cur = '', quoted = false;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]!;
    if (ch === '\\' && i + 1 < value.length) { cur += value[++i]; continue; }
    if (ch === '"' || ch === "'") { quoted = !quoted; continue; }
    if (ch === ',' && !quoted) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Which faces draw at least one character, and the cut font for each file they embed. */
export function prepareLearnedFonts(rt: ResolvedTemplate, opts: LearnedFontOptions): LearnedFonts {
  const actual = new Set<number>();
  addCodePoints(actual, opts.text);
  for (const cp of viewerCharacters(opts.lang)) actual.add(cp);
  const chars = subsetCodePoints(actual);
  const stacks = Object.values(rt.material.stacks).map((s) => stackFamilies(s.value));
  const facesByFamily = new Map<string, typeof rt.material.faces>();
  for (const face of rt.material.faces) {
    const key = face.family.value.toLowerCase();
    const list = facesByFamily.get(key) ?? [];
    list.push(face);
    facesByFamily.set(key, list);
  }
  const cmaps = new Map<string, Set<number>>();
  const cmapOf = (rel: string): Set<number> => {
    if (cmaps.has(rel)) return cmaps.get(rel)!;
    let set = new Set<number>();
    let data: Buffer | null = null;
    try {
      data = fs.readFileSync(fontPath(rt, rel));
      const tables = readFontTables(data);
      const cm = tables.get('cmap');
      if (cm) set = parseCmap(cm);
    } catch (e) {
      if (e instanceof FontRefusal) fail(`Font ${rel} (${formatBytes(data?.length ?? 0)}) refused: ${e.message}.`);
    }
    cmaps.set(rel, set);
    return set;
  };
  const faceSupports = (face: (typeof rt.material.faces)[number], cp: number): boolean =>
    face.weights.some((w) => cmapOf(w.file.value).has(cp));
  const drawnFamilies = new Set<string>();
  for (const cp of actual) {
    for (const stack of stacks) {
      for (const family of stack) {
        const key = family.toLowerCase();
        const faces = facesByFamily.get(key);
        if (!faces) continue;
        if (faces.some((f) => faceSupports(f, cp))) { drawnFamilies.add(key); break; }
      }
    }
  }
  const files = new Map<string, { weights: Set<number>; licences: Set<string>; theirs: boolean }>();
  const deckWeights = new Set<number>([400, 500, 600]);
  for (const v of [rt.material.parts.title?.weight?.value, rt.material.parts.label?.weight?.value]) {
    const n = Number(v);
    if (Number.isFinite(n)) deckWeights.add(n);
  }
  for (const face of rt.material.faces) {
    if (!drawnFamilies.has(face.family.value.toLowerCase())) continue;
    for (const w of face.weights) {
      const rel = w.file.value;
      const info = files.get(rel) ?? { weights: new Set<number>(), licences: new Set<string>(), theirs: false };
      for (const n of deckWeights) info.weights.add(n);
      const wn = Number(w.weight.value);
      if (Number.isFinite(wn)) info.weights.add(wn);
      if (w.licence?.value) info.licences.add(w.licence.value);
      if (!face.standIn?.value) info.theirs = true;
      files.set(rel, info);
    }
  }
  const licenceText = new Map<string, string>();
  const reservedFor = (lics: Set<string>): string[] => {
    const names = new Set<string>();
    for (const rel of lics) {
      if (!licenceText.has(rel)) {
        try { licenceText.set(rel, fs.readFileSync(fontPath(rt, rel), 'utf8')); } catch { licenceText.set(rel, ''); }
      }
      for (const n of reservedFontNames(licenceText.get(rel)!)) names.add(n);
    }
    return [...names];
  };
  const byFile = new Map<string, FontResult>();
  for (const [rel, info] of files) {
    let data: Buffer;
    try { data = fs.readFileSync(fontPath(rt, rel)); } catch { continue; }
    const result = subsetFontFile(data, rel, chars, [...info.weights], reservedFor(info.licences));
    byFile.set(rel, result);
    if (!result.cut && info.theirs) {
      opts.log?.(`Font ${rel} (${formatBytes(data.length)}) could not be cut (${result.reason}); embedded whole.`);
    }
  }
  return { drawnFamilies, byFile };
}
