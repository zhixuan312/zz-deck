// Checking and sealing a look folder: its look.json schema, frame, material, fonts and house rules.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PAYLOAD } from '../config.ts';
import { CliExit } from '../fail.ts';
import { frameHash, LOOK_FILE, lookSelfHash, OURS_DIR, readJson, resolveInside, resolveTemplate, sha256, stableJson, templateFiles } from './load.ts';
import {
  COLOR_NAMES, CORNER_NAMES, FORM_MARK, FORM_NUMBERS, FORM_TABLE, FRAME_KEYS, KIND_KEYS, LOOK_KEYS, MIN_BODY, PART_NAMES,
  SHELL_BAR_NAMES, SHELL_DOC_NAMES, SHELL_DOOR_NAMES, SOURCE_KEYS, STACK_NAMES,
} from './schema.ts';
import { ALL_KIND_NAMES, KIND_NAMES, TITLE_PX } from './types.ts';
import { excludedLayouts, layoutOfSection } from './fit.ts';
import { learnedFitNotes } from './geometry.ts';
import { questionLine } from './slides.ts';
import { build, guide } from '../assemble.ts';
import { isColourValue, isFamilyName, isHexColour, isLengthValue, isStackValue, isStyleValue, isWeightValue, terminalText } from './writers.ts';
import { pngIssue, svgLogoIssue, svgWellFormed } from './media.ts';
import { HOLDS, MAX_FIELDS, MAX_PAGES, MAX_SECTIONS, MAX_WORDS, PAGE_ROLES, isPlainWords } from './structure.ts';
import type { FrameJson, LookJson, LookSource, MaterialJson } from './types.ts';

interface Issue { file: string; item: string; message: string }
interface Raw { dir: string; baseDir: string; materialOnly: boolean; look: LookJson | null; material: MaterialJson | null; frame: FrameJson | null }

function existsFile(p: string): boolean { return fs.existsSync(p) && fs.statSync(p).isFile(); }
export function hasTheirsPictures(dir: string): boolean {
  const theirs = path.join(dir, 'theirs');
  return fs.existsSync(theirs) && templateFiles(theirs).some((f) => /\.(png|jpe?g|webp|svg|gif)$/i.test(f));
}
// A printed command is pasted as one shell word per argument: control characters and newlines never reach the output,
// and single quotes keep any space or shell metacharacter inside the name or path.
export function shellWord(s: string): string {
  const clean = s.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').trim();
  return `'${clean.replace(/'/g, `'\\''`)}'`;
}
export function missingPagesCommand(dir: string, sourceName?: string): string {
  const abs = path.resolve(dir);
  let name = sourceName;
  if (!name) {
    try { name = readJson<LookJson>(path.join(abs, LOOK_FILE)).source.learnedFrom?.name; } catch { /* the look is named below */ }
  }
  const cleanName = typeof name === 'string' ? name.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').trim() : '';
  return `zz-deck template read ${shellWord(cleanName || 'their-file.pptx')} --pages <their.pdf> --out ${shellWord(abs)}`;
}
export function missingPagesNote(dir: string, sourceName?: string): string {
  return `note theirs/: no pictures of their pages were seen; run: ${missingPagesCommand(dir, sourceName)}`;
}
function inside(root: string, rel: unknown): string | null {
  return typeof rel === 'string' ? resolveInside(root, rel) : null;
}
function isPngData(bytes: Buffer): boolean {
  return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
}
/** A logo file's safety rule: known type, a PNG that starts as a PNG, a well-formed SVG, and for a given SVG no script.
 * A given PNG is also decoded within bounds, so a huge or broken one is refused; a logo read from their file falls back instead. */
export function logoFileIssue(file: string, bytes: Buffer, options: { given?: boolean } = {}): string | null {
  const ext = path.extname(file).toLowerCase();
  if (!['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext)) return 'the logo is not a known image type (png, jpg, jpeg, webp or svg)';
  if (ext === '.png' && !isPngData(bytes)) return 'the logo is not a PNG file';
  if (ext === '.png' && options.given) {
    const issue = pngIssue(bytes);
    if (issue) return issue;
  }
  if (ext === '.svg') {
    const issue = svgLogoIssue(bytes, { given: options.given });
    if (issue) return issue;
  }
  return null;
}

function readForCheck(dir: string): { raw: Raw; issues: Issue[] } {
  const abs = path.resolve(dir);
  const issues: Issue[] = [];
  let look: LookJson | null = null;
  if (!existsFile(path.join(abs, LOOK_FILE))) issues.push({ file: LOOK_FILE, item: 'file', message: 'the file is missing' });
  else {
    try { look = readJson<LookJson>(path.join(abs, LOOK_FILE)); }
    catch (e) { issues.push({ file: LOOK_FILE, item: 'json', message: `cannot be read: ${e instanceof Error ? e.message : String(e)}` }); }
  }
  const materialOnly = look?.source?.materialOnly === true;
  const baseDir = materialOnly ? OURS_DIR : abs;
  let frame: FrameJson | null = look?.frame ?? null;
  if (materialOnly) {
    try { frame = readJson<LookJson>(path.join(baseDir, LOOK_FILE)).frame; } catch { /* reported on the base look */ }
  }
  return { raw: { dir: abs, baseDir, materialOnly, look, material: look?.material ?? null, frame }, issues };
}

function knownIds(): string[] {
  try {
    const text = fs.readFileSync(path.join(PAYLOAD, 'deck-guidebook.html'), 'utf8');
    const m = /<script id="deck-manifest"[^>]*>(.*?)<\/script>/s.exec(text);
    if (m) return (JSON.parse(m[1]!) as { slides: { id: string }[] }).slides.map((s) => s.id);
  } catch { /* the guidebook is not built here */ }
  return [];
}

function knownLayouts(): Set<string> {
  return new Set<string>(knownIds());
}

function walk(value: unknown, where: string[], on: (obj: Record<string, unknown>, at: string) => void): void {
  if (Array.isArray(value)) { value.forEach((v, i) => walk(v, [...where, String(i)], on)); return; }
  if (!value || typeof value !== 'object') return;
  const obj = value as Record<string, unknown>;
  on(obj, where.join('.'));
  for (const [k, v] of Object.entries(obj)) walk(v, [...where, k], on);
}

const VALUE_KEYS = ['value', 'from', 'page', 'measure'];
const BOX_VALUE_KEYS = ['box', 'from', 'page', 'measure'];
function walkValues(value: unknown, prefix: string, dir: string, issues: Issue[]): void {
  walk(value, [], (obj, at) => {
    const keys = Object.keys(obj);
    const isValue = 'value' in obj && (('from' in obj) || keys.every((k) => VALUE_KEYS.includes(k)));
    const isBox = keys.includes('box') && keys.every((k) => BOX_VALUE_KEYS.includes(k));
    if (isValue || isBox) {
      const from = obj.from;
      const item = at ? `${prefix}.${at}` : prefix;
      const allowed = isValue ? VALUE_KEYS : BOX_VALUE_KEYS;
      for (const k of keys) if (!allowed.includes(k)) issues.push({ file: LOOK_FILE, item: `${item}.${k}`, message: `the name "${k}" is not in the schema` });
      if (typeof from !== 'string') { issues.push({ file: LOOK_FILE, item, message: 'the value has no from (read, measured, chosen, ours or given)' }); return; }
      if (!['read', 'measured', 'chosen', 'ours', 'given'].includes(from)) issues.push({ file: LOOK_FILE, item, message: `from "${from}" is not read, measured, chosen, ours or given` });
      if (from === 'chosen') {
        const page = obj.page;
        if (page === 'none') {
          if (hasTheirsPictures(dir)) issues.push({ file: LOOK_FILE, item, message: 'a chosen value names page "none" while theirs/ holds a picture; name the page' });
        } else if (typeof page !== 'string' || !page.trim()) issues.push({ file: LOOK_FILE, item, message: 'a chosen value names no page of theirs' });
        else if (!existsFile(inside(path.join(dir, 'theirs'), page) ?? '')) issues.push({ file: LOOK_FILE, item, message: `the chosen page "${page}" is not in theirs/` });
      }
      if ('measure' in obj) {
        const m = obj.measure;
        const ok = m && typeof m === 'object' && !Array.isArray(m) && Object.keys(m).length > 0
          && Object.values(m as Record<string, unknown>).every((v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.trim().length > 0));
        if (!ok) issues.push({ file: LOOK_FILE, item, message: 'measure is an object of numbers or words' });
      }
    }
  });
}

function hexRgb(value: string): [number, number, number, number] | null {
  const m = /^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.exec(value.trim());
  if (!m) return null;
  let h = m[1]!;
  if (h.length <= 4) h = [...h].map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
  return [r!, g!, b!, a];
}
function lum(c: [number, number, number]): number {
  const a = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * a[0]! + 0.7152 * a[1]! + 0.0722 * a[2]!;
}
function contrast(fg: string, bg: string): number | null {
  const f = hexRgb(fg), b = hexRgb(bg);
  if (!f || !b) return null;
  const mix: [number, number, number] = [0, 1, 2].map((i) => f[i]! * f[3] + b[i]! * (1 - f[3])) as [number, number, number];
  const la = lum(mix), lb = lum([b[0], b[1], b[2]]);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function checkBox(item: string, b: unknown, issues: Issue[]): boolean {
  if (!Array.isArray(b) || b.length !== 4 || b.some((n) => typeof n !== 'number' || !Number.isFinite(n))) {
    issues.push({ file: LOOK_FILE, item, message: 'a box must be four numbers [x, y, w, h]' }); return false;
  }
  const [x, y, w, h] = b as number[];
  if (w! < 0 || h! < 0 || x! < 0 || y! < 0 || x! + w! > 1440 || y! + h! > 810) {
    issues.push({ file: LOOK_FILE, item, message: `the box [${x}, ${y}, ${w}, ${h}] is outside the 1440 x 810 canvas` }); return false;
  }
  return true;
}

// A shape of theirs may bleed off the slide (a circle cut by the edge), so its own box may run past the canvas;
// it is drawn clipped by the slide without stretching, and must have a positive size and touch the canvas.
function checkShapeBox(item: string, b: unknown, issues: Issue[]): boolean {
  if (!Array.isArray(b) || b.length !== 4 || b.some((n) => typeof n !== 'number' || !Number.isFinite(n))) {
    issues.push({ file: LOOK_FILE, item, message: 'a box must be four numbers [x, y, w, h]' }); return false;
  }
  const [x, y, w, h] = b as number[];
  if (w! <= 0 || h! <= 0) {
    issues.push({ file: LOOK_FILE, item, message: `the box [${x}, ${y}, ${w}, ${h}] has no area` }); return false;
  }
  if (x! + w! <= 0 || y! + h! <= 0 || x! >= 1440 || y! >= 810) {
    issues.push({ file: LOOK_FILE, item, message: `the box [${x}, ${y}, ${w}, ${h}] is outside the 1440 x 810 canvas` }); return false;
  }
  return true;
}

function checkSource(s: LookSource, raw: Raw, look: LookJson, issues: Issue[]): void {
  for (const k of Object.keys(s as unknown as Record<string, unknown>)) if (!(SOURCE_KEYS as readonly string[]).includes(k)) issues.push({ file: LOOK_FILE, item: `source.${k}`, message: `the name "${k}" is not in the schema` });
  if (typeof s.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(s.id)) issues.push({ file: LOOK_FILE, item: 'source.id', message: 'id must be lower case letters, digits and hyphens' });
  if (typeof s.name !== 'string' || !s.name.trim()) issues.push({ file: LOOK_FILE, item: 'source.name', message: 'name must be nonempty' });
  else if (s.name.length > 120 || !/^[\p{L}\p{N} .,:;'()&!?+\/-]*$/u.test(s.name)) issues.push({ file: LOOK_FILE, item: 'source.name', message: 'name is plain words, at most 120 characters' });
  if (s.learnedFrom !== null) {
    const lf = s.learnedFrom as unknown as Record<string, unknown>;
    if (!lf || typeof lf !== 'object' || typeof lf.name !== 'string' || !lf.name.trim() || typeof lf.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(lf.sha256)) {
      issues.push({ file: LOOK_FILE, item: 'source.learnedFrom', message: 'learnedFrom is null or { name, sha256 }' });
    }
  }
  if (typeof s.materialOnly !== 'boolean') issues.push({ file: LOOK_FILE, item: 'source.materialOnly', message: 'materialOnly must be true or false' });
  if (s.materialOnly) {
    if (s.frameHash !== null) issues.push({ file: LOOK_FILE, item: 'source.frameHash', message: 'a material-only look takes our frame and records frameHash null' });
  } else {
    const actual = look.frame && typeof look.frame === 'object' ? frameHash(look.frame as FrameJson) : null;
    if (typeof s.frameHash !== 'string') issues.push({ file: LOOK_FILE, item: 'source.frameHash', message: 'frameHash must be the hash of the frame section' });
    else if (actual !== null && s.frameHash !== actual) issues.push({ file: LOOK_FILE, item: 'source.frameHash', message: 'the frame has changed since it was written (its hash differs from the one recorded)' });
  }
  if (!s.fingerprint || typeof s.fingerprint !== 'object' || Array.isArray(s.fingerprint)) issues.push({ file: LOOK_FILE, item: 'source.fingerprint', message: 'fingerprint must be an object of file names and hashes' });
  if (!s.sealed || typeof s.sealed !== 'object' || typeof s.sealed.by !== 'string' || typeof s.sealed.at !== 'string') issues.push({ file: LOOK_FILE, item: 'source.sealed', message: 'sealed is { by, at }' });
  else {
    for (const key of ['by', 'at'] as const) {
      const v = s.sealed[key];
      if (v.length > 120 || /[^A-Za-z0-9 .,:@_+\/-]/.test(v)) issues.push({ file: LOOK_FILE, item: `source.sealed.${key}`, message: 'the sealing line is plain letters, digits, spaces and . , : @ _ + / -' });
    }
    if ('pages' in s.sealed && typeof s.sealed.pages !== 'boolean') issues.push({ file: LOOK_FILE, item: 'source.sealed.pages', message: 'sealed.pages is true or false' });
  }
  const fp = s.fingerprint ?? {};
  for (const rel of templateFiles(raw.dir)) {
    try { if (fs.lstatSync(path.join(raw.dir, rel)).isSymbolicLink()) issues.push({ file: LOOK_FILE, item: 'source.files', message: `the symbolic link ${rel} is not allowed in a look folder` }); }
    catch { /* missing is reported elsewhere */ }
  }
  for (const [file, hash] of Object.entries(fp)) {
    if (file === LOOK_FILE) {
      if (lookSelfHash(look) !== hash) issues.push({ file: LOOK_FILE, item: 'source.fingerprint', message: 'the fingerprint of look.json does not match' });
      continue;
    }
    const actual = inside(raw.dir, file);
    if (!actual || !existsFile(actual) || sha256(fs.readFileSync(actual)) !== hash) {
      issues.push({ file: LOOK_FILE, item: 'source.fingerprint', message: `the fingerprint of ${file} does not match` });
    }
  }
  if (s.sealed?.by?.trim()) {
    const actual = templateFiles(raw.dir);
    for (const f of actual) if (!(f in fp)) issues.push({ file: LOOK_FILE, item: 'source.fingerprint', message: `the fingerprint does not cover ${f}` });
    for (const f of Object.keys(fp)) if (!actual.includes(f)) issues.push({ file: LOOK_FILE, item: 'source.fingerprint', message: `the fingerprint names ${f}, which is not in the folder` });
  }
}

function checkMaterial(m: MaterialJson, raw: Raw, issues: Issue[], notes: string[]): void {
  const F = LOOK_FILE, P = 'material';
  const allowed = ['colors', 'faces', 'stacks', 'parts', 'forms', 'textPairs', 'corners', 'shell', 'logos', 'theme'];
  for (const k of Object.keys(m as unknown as Record<string, unknown>)) if (!allowed.includes(k)) issues.push({ file: F, item: `${P}.${k}`, message: `the name "${k}" is not in the schema` });
  const colors = m.colors ?? {};
  for (const k of Object.keys(colors)) if (!(COLOR_NAMES as readonly string[]).includes(k)) issues.push({ file: F, item: `${P}.colors.${k}`, message: `the name "${k}" is not in the schema` });
  for (const k of COLOR_NAMES) if (!(k in colors)) issues.push({ file: F, item: `${P}.colors.${k}`, message: 'the colour is missing' });
  const colorOf = (name: string): string | undefined => name.startsWith('#') ? (isHexColour(name) ? name : undefined) : colors[name]?.value;
  for (const [k, v] of Object.entries(colors)) {
    if (v && typeof v.value !== 'string') issues.push({ file: F, item: `${P}.colors.${k}`, message: 'a colour is written as a string' });
    else if (v && !isColourValue(v.value)) issues.push({ file: F, item: `${P}.colors.${k}`, message: 'the colour value is not a hex colour or transparent' });
  }
  if (m.theme) {
    const th = m.theme as unknown as Record<string, unknown>;
    for (const k of Object.keys(th)) if (!['name', 'colourScheme', 'slots', 'custom'].includes(k)) issues.push({ file: F, item: `${P}.theme.${k}`, message: `the name "${k}" is not in the schema` });
    const slots = (th.slots ?? {}) as Record<string, { value?: unknown }>;
    for (const [k, v] of Object.entries(slots)) if (!isColourValue(v?.value)) issues.push({ file: F, item: `${P}.theme.slots.${k}`, message: 'a theme slot is not a hex colour' });
    const custom = (th.custom ?? []) as { name?: { value?: unknown }; value?: { value?: unknown } }[];
    if (!Array.isArray(custom)) issues.push({ file: F, item: `${P}.theme.custom`, message: 'theme.custom must be a list' });
    else custom.forEach((c, i) => { if (!isColourValue(c?.value?.value)) issues.push({ file: F, item: `${P}.theme.custom.${i}`, message: 'a custom theme colour is not a hex colour' }); });
  }
  // Faces and their files.
  if (!Array.isArray(m.faces)) issues.push({ file: F, item: `${P}.faces`, message: 'faces must be a list' });
  else {
    for (const [fi, face] of m.faces.entries()) {
      if (!face || typeof face !== 'object') { issues.push({ file: F, item: `${P}.faces.${fi}`, message: 'a face is an object' }); continue; }
      for (const k of Object.keys(face)) if (!['family', 'standIn', 'standsFor', 'class', 'weights'].includes(k)) issues.push({ file: F, item: `${P}.faces.${fi}.${k}`, message: `the name "${k}" is not in the schema` });
      const fam = face.family?.value ?? '';
      if (!isFamilyName(fam)) issues.push({ file: F, item: `${P}.faces.${fi}.family`, message: 'the family name must be letters, digits, spaces and hyphens, at most 64 characters' });
      if (face.class !== undefined && !['sans', 'serif', 'mono'].includes(face.class?.value as string)) {
        issues.push({ file: F, item: `${P}.faces.${fi}.class`, message: 'a face class must be sans, serif or mono' });
      }
      if (face.standIn?.value === true && !(face.standsFor?.value ?? '').trim()) {
        issues.push({ file: 'fonts/', item: `stand-in face ${fam}`, message: 'a stand-in face must say which face it stands in for (standsFor)' });
      }
      if (!Array.isArray(face.weights) || !face.weights.length) { issues.push({ file: F, item: `${P}.faces.${fi}.weights`, message: 'a face needs at least one weight' }); continue; }
      for (const [wi, w] of face.weights.entries()) {
        for (const k of Object.keys(w)) if (!['weight', 'style', 'file', 'licence'].includes(k)) issues.push({ file: F, item: `${P}.faces.${fi}.weights.${wi}.${k}`, message: `the name "${k}" is not in the schema` });
        if (!isWeightValue(w.weight?.value)) issues.push({ file: F, item: `${P}.faces.${fi}.weights.${wi}.weight`, message: 'the weight must be 100 to 900 in steps of 100' });
        if (!isStyleValue(w.style?.value)) issues.push({ file: F, item: `${P}.faces.${fi}.weights.${wi}.style`, message: 'the style must be normal or italic' });
        const file = w.file?.value ?? '';
        const filePath = Boolean(file) ? inside(raw.baseDir, file) : null;
        const hasFile = Boolean(filePath) && existsFile(filePath!);
        if (!hasFile) issues.push({ file: F, item: `${P}.faces.${fi} (${fam} ${w.weight?.value ?? ''})`, message: `the face has no file: ${file || '(none)'}` });
        else if (w.licence?.value) {
          const lic = inside(raw.baseDir, w.licence.value);
          if (!lic || !existsFile(lic) || !fs.readFileSync(lic, 'utf8').trim()) issues.push({ file: file.startsWith('fonts/') ? file : `fonts/${file}`, item: 'licence', message: `the font file has no licence (cannot read ${w.licence.value})` });
        }
      }
    }
  }
  const fontsDir = path.join(raw.dir, 'fonts');
  if (fs.existsSync(fontsDir)) {
    const fontFiles = fs.readdirSync(fontsDir).filter((f) => /\.(woff2?|ttf|otf)$/i.test(f));
    for (const f of fontFiles) {
      let licensed = false;
      for (const face of m.faces ?? []) for (const w of face.weights ?? []) {
        const lic = w.licence?.value ? inside(raw.baseDir, w.licence.value) : null;
        if ((w.file?.value ?? '').split('/').pop() === f && lic && existsFile(lic) && fs.readFileSync(lic, 'utf8').trim()) licensed = true;
      }
      const sibling = path.join(fontsDir, f + '.license');
      if (existsFile(sibling) && fs.readFileSync(sibling, 'utf8').trim()) licensed = true;
      if (!licensed) issues.push({ file: `fonts/${f}`, item: 'licence', message: 'the font file has no licence' });
    }
  }
  // Stacks, parts, forms, corners, shell, logos.
  for (const k of Object.keys(m.stacks ?? {})) if (!(STACK_NAMES as readonly string[]).includes(k)) issues.push({ file: F, item: `${P}.stacks.${k}`, message: `the name "${k}" is not in the schema` });
  for (const k of STACK_NAMES) if (!m.stacks?.[k]) issues.push({ file: F, item: `${P}.stacks.${k}`, message: 'the stack is missing' });
  for (const k of Object.keys(m.parts ?? {})) if (!(PART_NAMES as readonly string[]).includes(k)) issues.push({ file: F, item: `${P}.parts.${k}`, message: `the name "${k}" is not in the schema` });
  for (const k of PART_NAMES) if (!m.parts || !(k in m.parts)) issues.push({ file: F, item: `${P}.parts.${k}`, message: 'the part is missing' });
  const refColor = (item: string, name: string | undefined): void => {
    if (!name) return;
    if (name.startsWith('#')) {
      if (!isHexColour(name)) issues.push({ file: F, item, message: `the colour "${name}" is not a hex colour` });
    } else if (!(name in colors)) issues.push({ file: F, item, message: `the colour "${name}" is not named in colors` });
  };
  const refStack = (item: string, name: string | undefined): void => { if (name && !(name in (m.stacks ?? {}))) issues.push({ file: F, item, message: `the stack "${name}" is not named in stacks` }); };
  if (m.parts) {
    const need = (item: string, v: unknown): void => {
      const val = v as { value?: unknown; from?: unknown } | undefined;
      if (!val || typeof val !== 'object') { issues.push({ file: F, item: `${P}.parts.${item}`, message: 'the part value is missing' }); return; }
      if (!('value' in val)) issues.push({ file: F, item: `${P}.parts.${item}`, message: 'the part value is missing its value' });
    };
    for (const [k, field] of [['title', 'color'], ['title', 'face'], ['title', 'weight'], ['label', 'color'], ['label', 'face'], ['label', 'weight'],
      ['keyCard', 'ground'], ['keyCard', 'ink'], ['keyCard', 'rule'], ['keyCard', 'em'],
      ['tableHead', 'color'], ['tableHead', 'ground'], ['tableHead', 'rule'], ['figureMain', 'color'], ['figureFace', ''],
      ['emphasis', 'color'], ['mark', 'color']] as const) {
      const part = (m.parts as unknown as Record<string, Record<string, unknown>>)[k];
      if (!part) continue;
      if (field === '') need(k, part);
      else need(`${k}.${field}`, part[field]);
    }
    refColor(`${P}.parts.title`, m.parts.title?.color?.value); refStack(`${P}.parts.title`, m.parts.title?.face?.value);
    refColor(`${P}.parts.label`, m.parts.label?.color?.value); refStack(`${P}.parts.label`, m.parts.label?.face?.value);
    refColor(`${P}.parts.keyCard`, m.parts.keyCard?.ground?.value); refColor(`${P}.parts.keyCard`, m.parts.keyCard?.ink?.value); refColor(`${P}.parts.keyCard`, m.parts.keyCard?.rule?.value); refColor(`${P}.parts.keyCard`, m.parts.keyCard?.em?.value);
    refColor(`${P}.parts.tableHead`, m.parts.tableHead?.color?.value); refColor(`${P}.parts.tableHead`, m.parts.tableHead?.ground?.value); refColor(`${P}.parts.tableHead`, m.parts.tableHead?.rule?.value);
    if (m.parts.tableHead?.weight !== undefined) {
      const tw = m.parts.tableHead.weight as { value?: unknown; from?: unknown };
      if (typeof tw.value !== 'number' || !Number.isFinite(tw.value) || tw.value < 100 || tw.value > 900 || tw.value % 100 !== 0) issues.push({ file: F, item: `${P}.parts.tableHead.weight`, message: 'the table head weight must be a weight from 100 to 900 in steps of 100' });
      if (!FROM_VALUES.includes(String(tw.from))) issues.push({ file: F, item: `${P}.parts.tableHead.weight`, message: 'the table head weight must say where it came from' });
    }
    refColor(`${P}.parts.figureMain`, m.parts.figureMain?.color?.value); refStack(`${P}.parts.figureFace`, m.parts.figureFace?.value);
    refColor(`${P}.parts.emphasis`, m.parts.emphasis?.color?.value); refColor(`${P}.parts.mark`, m.parts.mark?.color?.value);
    if (!m.parts.cornerFactor || typeof m.parts.cornerFactor.value !== 'number') issues.push({ file: F, item: `${P}.parts.cornerFactor`, message: 'the part value is missing' });
  }
  for (const k of Object.keys(m.forms ?? {})) if (!['numbers', 'table', 'sectionMark'].includes(k)) issues.push({ file: F, item: `${P}.forms.${k}`, message: `the name "${k}" is not in the schema` });
  for (const [k, v] of Object.entries(m.parts ?? {})) {
    if (k === 'title' || k === 'label') {
      const w = (v as { weight?: { value?: unknown } }).weight?.value;
      if (typeof w !== 'number' || !Number.isFinite(w) || w < 100 || w > 900 || w % 100 !== 0) issues.push({ file: F, item: `${P}.parts.${k}.weight`, message: 'the weight must be 100 to 900 in steps of 100' });
    }
    if (k === 'cornerFactor') {
      const cf = (v as { value?: unknown }).value;
      if (typeof cf !== 'number' || !Number.isFinite(cf) || cf < 0 || cf > 1) issues.push({ file: F, item: `${P}.parts.cornerFactor`, message: 'the corner factor must be a number from 0 to 1' });
    }
  }
  if (m.parts?.title) {
    const t = m.parts.title as unknown as { align?: { value?: unknown }; caps?: { value?: unknown }; tracking?: { value?: unknown } };
    if (t.align !== undefined && t.align?.value !== 'left' && t.align?.value !== 'center') issues.push({ file: F, item: `${P}.parts.title.align`, message: 'the title alignment must be left or center' });
    if (t.caps !== undefined && typeof t.caps?.value !== 'boolean') issues.push({ file: F, item: `${P}.parts.title.caps`, message: 'the title capitals must be true or false' });
    if (t.tracking !== undefined && !isLengthValue(t.tracking?.value)) issues.push({ file: F, item: `${P}.parts.title.tracking`, message: 'the title tracking must be a CSS length' });
  }
  if (m.forms) {
    if (!(FORM_NUMBERS as readonly string[]).includes(m.forms.numbers?.value)) issues.push({ file: F, item: `${P}.forms.numbers`, message: `the value "${m.forms.numbers?.value}" is not in the schema (rules, tiles, ledger or strip)` });
    if (!(FORM_TABLE as readonly string[]).includes(m.forms.table?.value)) issues.push({ file: F, item: `${P}.forms.table`, message: `the value "${m.forms.table?.value}" is not in the schema (rules, fill, grid or zebra)` });
    if (!(FORM_MARK as readonly string[]).includes(m.forms.sectionMark?.value)) issues.push({ file: F, item: `${P}.forms.sectionMark`, message: `the value "${m.forms.sectionMark?.value}" is not in the schema (bar or rule)` });
  } else issues.push({ file: F, item: `${P}.forms`, message: 'forms is missing' });
  for (const k of Object.keys(m.corners ?? {})) if (!(CORNER_NAMES as readonly string[]).includes(k)) issues.push({ file: F, item: `${P}.corners.${k}`, message: `the name "${k}" is not in the schema` });
  for (const k of CORNER_NAMES) if (!m.corners?.[k]) issues.push({ file: F, item: `${P}.corners.${k}`, message: 'the corner is missing' });
  for (const [k, v] of Object.entries(m.stacks ?? {})) if (!isStackValue(v?.value)) issues.push({ file: F, item: `${P}.stacks.${k}`, message: 'the stack is not a plain font-family list' });
  for (const [k, v] of Object.entries(m.corners ?? {})) if (!isLengthValue(v?.value)) issues.push({ file: F, item: `${P}.corners.${k}`, message: 'the corner is not a CSS length or corner shorthand' });
  for (const [part, names] of [['bar', SHELL_BAR_NAMES], ['door', SHELL_DOOR_NAMES], ['doc', SHELL_DOC_NAMES]] as const) {
    const shell = (m.shell as unknown as Record<string, Record<string, { value?: unknown }>> | undefined)?.[part] ?? {};
    for (const k of Object.keys(shell)) {
      if (!(names as readonly string[]).includes(k)) issues.push({ file: F, item: `${P}.shell.${part}.${k}`, message: `the name "${k}" is not in the schema` });
      if (!isColourValue(shell[k]?.value)) issues.push({ file: F, item: `${P}.shell.${part}.${k}`, message: 'a shell value is not a hex colour or transparent' });
    }
    for (const k of names) if (!(k in shell)) issues.push({ file: F, item: `${P}.shell.${part}.${k}`, message: 'the shell name is missing' });
  }
  for (const [side, logo] of Object.entries(m.logos ?? {})) {
    if (!['light', 'dark'].includes(side)) { issues.push({ file: F, item: `${P}.logos.${side}`, message: `the name "${side}" is not in the schema` }); continue; }
    const val = logo?.value as unknown as Record<string, unknown> | undefined;
    if (!val || !['none', 'img', 'text'].includes(String(val.kind))) { issues.push({ file: F, item: `${P}.logos.${side}`, message: 'a logo is none, img or text' }); continue; }
    for (const key of Object.keys(val)) if (!['kind', 'file', 'text', 'alt'].includes(key)) issues.push({ file: F, item: `${P}.logos.${side}.${key}`, message: `the name "${key}" is not in the schema` });
    const logoTextOk = (v: unknown): boolean => typeof v === 'string' && v.length <= 120 && /^[\p{L}\p{N} .,:;'()&!?+\/-]*$/u.test(v);
    if (val.alt !== undefined && !logoTextOk(val.alt)) issues.push({ file: F, item: `${P}.logos.${side}.alt`, message: 'the logo alt is plain words, at most 120 characters' });
    if (val.kind === 'text' && !logoTextOk(val.text)) issues.push({ file: F, item: `${P}.logos.${side}.text`, message: 'a text logo is plain words, at most 120 characters' });
    if (val.kind === 'img') {
      const rel = String(val.file ?? '');
      const f = inside(raw.dir, rel);
      if (!f || !existsFile(f)) issues.push({ file: F, item: `${P}.logos.${side}`, message: `the logo file ${rel || '(none)'} does not exist inside the look folder` });
      else {
        const issue = logoFileIssue(f, fs.readFileSync(f), { given: (logo as { from?: string } | undefined)?.from === 'given' });
        if (issue) issues.push({ file: F, item: `${P}.logos.${side}`, message: issue });
      }
    }
  }
  // Text pairs: each kind's title, body and footer, with the words' colour and their ground.
  const pairs: { kind: string; part: string; pair: { color?: { value?: string; from?: string }; ground?: { value?: string; from?: string }; from?: string; page?: string } }[] = [];
  const tp = m.textPairs as unknown as Record<string, Record<string, { color?: { value?: string; from?: string }; ground?: { value?: string; from?: string }; from?: string; page?: string }>> | undefined;
  for (const k of Object.keys(tp ?? {})) if (!(ALL_KIND_NAMES as readonly string[]).includes(k)) issues.push({ file: F, item: `${P}.textPairs.${k}`, message: `the name "${k}" is not in the schema` });
  for (const kindName of ALL_KIND_NAMES) {
    const k = tp?.[kindName];
    if (!k) { if (kindName === 'closing') continue; issues.push({ file: F, item: `${P}.textPairs.${kindName}`, message: 'the text pairs for this kind are missing' }); continue; }
    for (const key of Object.keys(k)) if (!['title', 'body', 'footer'].includes(key)) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${key}`, message: `the name "${key}" is not in the schema` });
    for (const part of ['title', 'body', 'footer']) {
      const pair = k[part];
      if (!pair) { issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'the pair is missing' }); continue; }
      for (const key of Object.keys(pair)) if (!['color', 'ground', 'from', 'page'].includes(key)) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}.${key}`, message: `the name "${key}" is not in the schema` });
      if (!pair.color?.value || !(isHexColour(pair.color.value) || pair.color.value in colors)) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'the pair needs a colour named in colors or a hex value' });
      if (!pair.ground?.value || !(isHexColour(pair.ground.value) || pair.ground.value in colors)) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'the pair needs a ground named in colors or a hex value' });
      if (!['read', 'measured', 'chosen', 'ours', 'given'].includes(String(pair.from))) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'the pair has no from (read, measured, chosen, ours or given)' });
      if (pair.color?.value && !(pair.color.value in colors) && !isHexColour(pair.color.value)) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'the pair colour is not a colour name or hex value' });
      if (pair.ground?.value && !(pair.ground.value in colors) && !isHexColour(pair.ground.value)) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'the pair ground is not a colour name or hex value' });
      if (pair.from === 'chosen') {
        if (pair.page === 'none') {
          if (hasTheirsPictures(raw.dir)) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'a chosen pair names page "none" while theirs/ holds a picture; name the page' });
        } else if (!pair.page?.trim() || !existsFile(inside(path.join(raw.dir, 'theirs'), pair.page) ?? '')) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'a chosen pair names no page of theirs' });
      }
      pairs.push({ kind: kindName, part, pair });
    }
  }
  // Contrast. Our standard refuses only our or chosen pairs; a read or measured pair under it is a note.
  for (const { kind: kName, part: partName, pair } of pairs) {
    const fg = pair.color?.value ? colorOf(pair.color.value) : undefined, bg = pair.ground?.value ? colorOf(pair.ground.value) : undefined;
    if (!fg || !bg) continue;
    const c = contrast(fg, bg);
    if (c === null) continue;
    const min = partName === 'title' && (TITLE_PX[kName] ?? 0) >= 60 ? 3 : 4.5;
    const theirs = (pair.from === 'read' || pair.from === 'measured')
      && (pair.color?.from === 'read' || pair.color?.from === 'measured')
      && (pair.ground?.from === 'read' || pair.ground?.from === 'measured');
    if (theirs) {
      if (c + 1e-9 < min) notes.push(`note ${LOOK_FILE}: textPairs.${kName}.${partName}: ${c.toFixed(2)}:1 (${pair.color?.value} on ${pair.ground?.value}; a read pair; a person decides)`);
      continue;
    }
    if (c + 1e-9 >= min) continue;
    issues.push({ file: F, item: `${P}.textPairs.${kName}.${partName}`, message: `${c.toFixed(2)}:1 is below ${min}:1` });
  }
  // Chosen parts hold the standard where the engine draws them, in every page kind they are drawn on.
  const chosen = (v: { from?: string } | undefined): boolean => v?.from === 'chosen';
  const valOf = (v: { value?: string } | undefined): string | undefined => (v && typeof v.value === 'string') ? v.value : undefined;
  const hexOfName = (name: string | undefined): string | undefined => {
    if (!name) return undefined;
    if (name.startsWith('#')) return isHexColour(name) ? name : undefined;
    const c = colors[name];
    return c && typeof c.value === 'string' && isHexColour(c.value) ? c.value : undefined;
  };
  const shapeGround = (kind: FrameJson['kinds'][keyof FrameJson['kinds']], box: [number, number, number, number] | undefined): string | undefined => {
    let ground = hexOfName(valOf(kind?.ground));
    if (!Array.isArray(box) || box.length < 4) return ground;
    const cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2;
    if (!Array.isArray(kind?.shapes)) return ground;
    for (const s of kind.shapes) {
      const b = s?.rect?.box;
      if (!Array.isArray(b) || b.length < 4) continue;
      if (cx >= b[0] && cx <= b[0] + b[2] && cy >= b[1] && cy <= b[1] + b[3]) {
        const f = hexOfName(valOf(s.fill));
        if (f) ground = f;
      }
    }
    return ground;
  };
  const partPair = (itemName: string, partLabel: string, groundLabel: string, kindName: string, fg: string | undefined, bg: string | undefined, min: number): void => {
    if (!fg || !bg) return;
    const c = contrast(fg, bg);
    if (c === null || c + 1e-9 >= min) return;
    issues.push({ file: F, item: `${P}.${itemName}`, message: `part ${partLabel}, ground ${groundLabel}, page kind ${kindName}: ${c.toFixed(2)}:1 is below ${min}:1` });
  };
  const fk = raw.frame?.kinds;
  if (fk && m.parts) {
    const parts = m.parts;
    if (chosen(parts.emphasis?.color)) {
      for (const kindName of KIND_NAMES) {
        const k = fk[kindName];
        if (!k || k.dark?.value) continue;
        const min = kindName === 'section' ? 3 : 4.5;
        partPair('emphasis.color', 'emphasis.color', `${kindName}.ground`, kindName, hexOfName(valOf(parts.emphasis.color)), hexOfName(valOf(k.ground)), min);
      }
    }
    if (chosen(parts.title?.color)) {
      for (const kindName of KIND_NAMES) {
        const k = fk[kindName];
        if (!k) continue;
        const size = TITLE_PX[kindName] ?? 0;
        partPair('title.color', 'title.color', `${kindName}.ground`, kindName, hexOfName(valOf(parts.title.color)), shapeGround(k, k.title?.box), size >= 60 ? 3 : 4.5);
      }
    }
    if (chosen(parts.label?.color)) {
      for (const kindName of KIND_NAMES) {
        const k = fk[kindName];
        if (!k || !k.label?.text?.value?.trim()) continue;
        partPair('label.color', 'label.color', `${kindName}.ground`, kindName, hexOfName(valOf(parts.label.color)), shapeGround(k, k.label?.box), 4.5);
      }
    }
    if (parts.keyCard && (chosen(parts.keyCard.ground) || chosen(parts.keyCard.ink))) {
      const item = chosen(parts.keyCard.ink) ? 'keyCard.ink' : 'keyCard.ground';
      partPair(item, 'keyCard.ink', 'keyCard.ground', 'content', hexOfName(valOf(parts.keyCard.ink)), hexOfName(valOf(parts.keyCard.ground)), 4.5);
    }
    if (parts.keyCard && chosen(parts.keyCard.em)) {
      partPair('keyCard.em', 'keyCard.em', 'keyCard.ground', 'content', hexOfName(valOf(parts.keyCard.em)), hexOfName(valOf(parts.keyCard.ground)), 4.5);
    }
    if (parts.tableHead && (chosen(parts.tableHead.color) || chosen(parts.tableHead.ground))) {
      const gh = valOf(parts.tableHead.ground);
      const transparent = gh === 'transparent';
      const ck = fk.content;
      const gname = transparent ? `${ck?.ground?.value ?? ''}` : 'tableHead.ground';
      const bg = transparent ? shapeGround(ck, ck?.body?.box) : hexOfName(gh);
      partPair('tableHead.color', 'tableHead.color', gname, 'content', hexOfName(valOf(parts.tableHead.color)), bg, 4.5);
    }
    if (parts.figureMain && chosen(parts.figureMain.color)) {
      const onDeep = hexOfName('on-deep') ?? '#FFFFFF';
      partPair('figureMain.color', 'figureMain.color', 'on-deep (words on figureMain)', 'content', onDeep, hexOfName(valOf(parts.figureMain.color)), 4.5);
    }
  }
  if (raw.frame?.kinds) {
    const theirsFrom = (a?: { from?: string }, b?: { from?: string }): boolean =>
      Boolean(a && b && (a.from === 'read' || a.from === 'measured') && (b.from === 'read' || b.from === 'measured'));
    const name = (role: string, color: string | undefined, bg: string | undefined, min: number, theirs: boolean): void => {
      if (!color || !bg) return;
      const fg = colorOf(color), back = colorOf(bg);
      if (!fg || !back) return;
      const c = contrast(fg, back);
      if (c === null || c + 1e-9 >= min) return;
      if (theirs) notes.push(`note ${F}: ${P}.contrast ${role} on ${bg}: ${c.toFixed(2)}:1 is below ${min}:1 (read from their file; a person decides)`);
      else issues.push({ file: F, item: `${P}.contrast ${role} on ${bg}`, message: `${c.toFixed(2)}:1 is below ${min}:1` });
    };
    name('key card', m.parts?.keyCard?.ink?.value, m.parts?.keyCard?.ground?.value, 4.5, theirsFrom(m.parts?.keyCard?.ink, m.parts?.keyCard?.ground));
    if (m.parts?.tableHead?.ground?.value && m.parts.tableHead.ground.value !== 'transparent') name('table head', m.parts.tableHead.color?.value, m.parts.tableHead.ground?.value, 4.5, theirsFrom(m.parts.tableHead.color, m.parts.tableHead.ground));
  }
  const sh = m.shell;
  if (sh) {
    const rawPair = (role: string, fg: string | undefined, bg: string | undefined, min = 4.5): void => {
      if (!fg || !bg) return;
      const c = contrast(fg, bg);
      if (c !== null && c + 1e-9 < min) issues.push({ file: F, item: `${P}.contrast ${role}`, message: `${c.toFixed(2)}:1 is below ${min}:1` });
    };
    rawPair('bar ink on ground', sh.bar?.ink?.value, sh.bar?.ground?.value);
    rawPair('bar quiet on ground', sh.bar?.quiet?.value, sh.bar?.ground?.value);
    rawPair('bar active on ground', sh.bar?.activeInk?.value, sh.bar?.activeGround?.value);
    rawPair('bar primary on ground', sh.bar?.primaryInk?.value, sh.bar?.primaryGround?.value);
    rawPair('door ink on ground', sh.door?.ink?.value, sh.door?.ground?.value);
    rawPair('door lede on ground', sh.door?.lede?.value, sh.door?.ground?.value);
    rawPair('door muted on ground', sh.door?.muted?.value, sh.door?.ground?.value);
    rawPair('door way on ground', sh.door?.wayInk?.value, sh.door?.wayGround?.value);
    rawPair('door plate ink on ground', sh.door?.plateInk?.value, sh.door?.plateGround?.value);
    rawPair('doc ink on ground', sh.doc?.ink?.value, sh.doc?.ground?.value);
    rawPair('doc quiet on ground', sh.doc?.quiet?.value, sh.doc?.ground?.value);
    rawPair('doc deep on ground', sh.doc?.deep?.value, sh.doc?.ground?.value);
    rawPair('doc tile ink on ground', sh.doc?.tileInk?.value, sh.doc?.tileGround?.value);
    rawPair('doc tile muted on ground', sh.doc?.tileMuted?.value, sh.doc?.tileGround?.value);
    rawPair('doc tile lede on ground', sh.doc?.tileLede?.value, sh.doc?.tileGround?.value);
    rawPair('doc figure on ground', sh.doc?.deep?.value, sh.doc?.figureGround?.value);
  }
}

const FROM_VALUES = ['read', 'measured', 'chosen', 'ours', 'given'];
function checkValueFrom(item: string, obj: unknown, issues: Issue[], keys: string[]): obj is { value?: unknown; from?: unknown } {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { issues.push({ file: LOOK_FILE, item, message: 'the value must be an object with a value and from' }); return false; }
  for (const k of Object.keys(obj as Record<string, unknown>)) if (!keys.includes(k)) issues.push({ file: LOOK_FILE, item: `${item}.${k}`, message: `the name "${k}" is not in the schema` });
  const from = (obj as { from?: unknown }).from;
  if (!FRAME_FROM.includes(String(from))) issues.push({ file: LOOK_FILE, item, message: 'the value must say where it came from' });
  return true;
}
const FRAME_FROM = FROM_VALUES;
function checkFrame(fileFrame: FrameJson, raw: Raw, issues: Issue[]): void {
  const F = LOOK_FILE, P = 'frame';
  for (const k of Object.keys(fileFrame as unknown as Record<string, unknown>)) if (!(FRAME_KEYS as readonly string[]).includes(k)) issues.push({ file: F, item: `${P}.${k}`, message: `the name "${k}" is not in the schema` });
  if (!Array.isArray(fileFrame.canvas) || fileFrame.canvas[0] !== 1440 || fileFrame.canvas[1] !== 810) issues.push({ file: F, item: `${P}.canvas`, message: 'canvas must be [1440, 810]' });
  const kinds = fileFrame.kinds ?? ({} as FrameJson['kinds']);
  for (const k of Object.keys(kinds)) if (!(ALL_KIND_NAMES as readonly string[]).includes(k)) issues.push({ file: F, item: `${P}.kinds.${k}`, message: `the name "${k}" is not in the schema` });
  const colors = raw.material?.colors ?? {};
  for (const kindName of ALL_KIND_NAMES) {
    const k = kinds[kindName];
    if (!k) { if (kindName === 'closing') continue; issues.push({ file: F, item: `${P}.kinds.${kindName}`, message: 'the kind is missing' }); continue; }
    for (const key of Object.keys(k)) if (!(KIND_KEYS as readonly string[]).includes(key)) issues.push({ file: F, item: `${P}.${kindName}.${key}`, message: `the name "${key}" is not in the schema` });
    if (!k.ground?.value || (!(k.ground.value in colors) && !isHexColour(String(k.ground.value)))) issues.push({ file: F, item: `${P}.${kindName}.ground`, message: 'the colour is not a hex colour or a name in material' });
    if (k.title) {
      checkBox(`${P}.${kindName}.title`, k.title.box, issues);
      for (const key of Object.keys(k.title)) if (!['box', 'from', 'page', 'anchor', 'align'].includes(key)) issues.push({ file: F, item: `${P}.${kindName}.title.${key}`, message: `the name "${key}" is not in the schema` });
      const anchor = (k.title as unknown as { anchor?: { value?: unknown; from?: unknown } }).anchor;
      if (anchor !== undefined) {
        if (!anchor || typeof anchor !== 'object') issues.push({ file: F, item: `${P}.${kindName}.title.anchor`, message: 'the title anchor must be an object with a value and from' });
        else {
          for (const key of Object.keys(anchor)) if (!['value', 'from'].includes(key)) issues.push({ file: F, item: `${P}.${kindName}.title.anchor.${key}`, message: `the name "${key}" is not in the schema` });
          if (!['top', 'middle', 'bottom'].includes(String(anchor.value))) issues.push({ file: F, item: `${P}.${kindName}.title.anchor`, message: 'the title anchor must be top, middle or bottom' });
          if (!['read', 'measured', 'chosen', 'ours', 'given'].includes(String(anchor.from))) issues.push({ file: F, item: `${P}.${kindName}.title.anchor`, message: 'the title anchor must say where it came from' });
        }
      }
      const talign = (k.title as unknown as { align?: { value?: unknown; from?: unknown } }).align;
      if (talign !== undefined) {
        if (!talign || typeof talign !== 'object') issues.push({ file: F, item: `${P}.${kindName}.title.align`, message: 'the title alignment must be an object with a value and from' });
        else {
          for (const key of Object.keys(talign)) if (!['value', 'from', 'measure'].includes(key)) issues.push({ file: F, item: `${P}.${kindName}.title.align.${key}`, message: `the name "${key}" is not in the schema` });
          if (!['left', 'center'].includes(String(talign.value))) issues.push({ file: F, item: `${P}.${kindName}.title.align`, message: 'the title alignment must be left or center' });
          if (!['read', 'measured', 'chosen', 'ours', 'given'].includes(String(talign.from))) issues.push({ file: F, item: `${P}.${kindName}.title.align`, message: 'the title alignment must say where it came from' });
        }
      }
    } else issues.push({ file: F, item: `${P}.${kindName}.title`, message: 'the title is missing' });
    const num = (k as unknown as { number?: Record<string, unknown> }).number;
    if (num !== undefined) {
      if (kindName !== 'section') issues.push({ file: F, item: `${P}.${kindName}.number`, message: 'only a section page has a chapter number' });
      else if (!num || typeof num !== 'object') issues.push({ file: F, item: `${P}.${kindName}.number`, message: 'the number is an object' });
      else {
        for (const key of Object.keys(num)) if (!['box', 'align', 'anchor', 'color'].includes(key)) issues.push({ file: F, item: `${P}.${kindName}.number.${key}`, message: `the name "${key}" is not in the schema` });
        checkBox(`${P}.${kindName}.number.box`, (num.box as { box?: unknown } | undefined)?.box, issues);
        const align = num.align as { value?: unknown; from?: unknown } | undefined;
        const anchor = num.anchor as { value?: unknown; from?: unknown } | undefined;
        const color = num.color as { value?: unknown; from?: unknown } | undefined;
        if (!align || !['left', 'center', 'right'].includes(String(align.value)) || !['read', 'measured', 'chosen', 'ours', 'given'].includes(String(align.from))) issues.push({ file: F, item: `${P}.${kindName}.number.align`, message: 'the number alignment must be left, center or right, with a from' });
        if (!anchor || !['top', 'middle', 'bottom'].includes(String(anchor.value)) || !['read', 'measured', 'chosen', 'ours', 'given'].includes(String(anchor.from))) issues.push({ file: F, item: `${P}.${kindName}.number.anchor`, message: 'the number anchor must be top, middle or bottom, with a from' });
        if (!color || typeof color.value !== 'string' || !(color.value in colors || isHexColour(color.value)) || !['read', 'measured', 'chosen', 'ours', 'given'].includes(String(color.from))) issues.push({ file: F, item: `${P}.${kindName}.number.color`, message: 'the number colour must be a colour name or hex value, with a from' });
      }
    }
    if (k.body) {
      const ok = checkBox(`${P}.${kindName}.body`, k.body.box, issues);
      const [, , w, h] = k.body.box ?? [0, 0, 0, 0];
      if (ok && kindName === 'content' && (w! < MIN_BODY.width || h! < MIN_BODY.height)) issues.push({ file: F, item: `${P}.${kindName}.body`, message: `the body box is smaller than the smallest box the engine's layouts need (${MIN_BODY.width} x ${MIN_BODY.height})` });
    } else issues.push({ file: F, item: `${P}.${kindName}.body`, message: 'the body box is missing' });
    for (const [key, value] of [['page', k.page], ['source', k.source], ['label', k.label], ['titleMark', k.titleMark]] as const) {
      if (value === null && key === 'titleMark') continue;
      if (!value) { issues.push({ file: F, item: `${P}.${kindName}.${key}`, message: 'the box is missing' }); continue; }
      checkBox(`${P}.${kindName}.${key}`, (value as { box?: unknown }).box, issues);
    }
    if (k.label && !k.label.text) issues.push({ file: F, item: `${P}.${kindName}.label.text`, message: 'the label text is missing' });
    else if (k.label && (typeof k.label.text !== 'object' || typeof (k.label.text as { value?: unknown }).value !== 'string')) issues.push({ file: F, item: `${P}.${kindName}.label.text`, message: 'the label text must be a value with a string' });
    if (k.label) {
      const lb = k.label as unknown as Record<string, unknown>;
      for (const key of Object.keys(lb)) if (!['box', 'text', 'from', 'page', 'align'].includes(key)) issues.push({ file: F, item: `${P}.${kindName}.label.${key}`, message: `the name "${key}" is not in the schema` });
      if (lb.from !== undefined && !FRAME_FROM.includes(String(lb.from))) issues.push({ file: F, item: `${P}.${kindName}.label.from`, message: 'the label must say where it came from' });
      const la = lb.align as { value?: unknown; from?: unknown } | undefined;
      if (la !== undefined) {
        if (!la || typeof la !== 'object') issues.push({ file: F, item: `${P}.${kindName}.label.align`, message: 'the label alignment must be an object with a value and from' });
        else {
          for (const key of Object.keys(la)) if (!['value', 'from', 'measure'].includes(key)) issues.push({ file: F, item: `${P}.${kindName}.label.align.${key}`, message: `the name "${key}" is not in the schema` });
          if (!['left', 'center', 'right'].includes(String(la.value))) issues.push({ file: F, item: `${P}.${kindName}.label.align`, message: 'the label alignment must be left, center or right' });
          if (!FRAME_FROM.includes(String(la.from))) issues.push({ file: F, item: `${P}.${kindName}.label.align`, message: 'the label alignment must say where it came from' });
        }
      }
    }
    // The label above the cover title: colour, capitals and tracking; and the shaded cover panel.
    const lab = (k as unknown as { labelAbove?: Record<string, unknown> }).labelAbove;
    if (lab !== undefined) {
      const item = `${P}.${kindName}.labelAbove`;
      if (!lab || typeof lab !== 'object' || Array.isArray(lab)) issues.push({ file: F, item, message: 'the label above title must be an object' });
      else {
        for (const key of Object.keys(lab)) if (!['color', 'caps', 'tracking', 'face'].includes(key)) issues.push({ file: F, item: `${item}.${key}`, message: `the name "${key}" is not in the schema` });
        const col = lab.color as { value?: unknown; from?: unknown } | undefined;
        if (!checkValueFrom(`${item}.color`, col, issues, VALUE_KEYS)) { /* reported */ }
        else {
          if (typeof col.value !== 'string' || (!(col.value in colors) && !isHexColour(col.value))) issues.push({ file: F, item: `${item}.color`, message: 'the colour is not a hex colour or a name in material' });
          if (!FRAME_FROM.includes(String(col.from))) issues.push({ file: F, item: `${item}.color`, message: 'the colour must say where it came from' });
        }
        const caps = lab.caps as { value?: unknown; from?: unknown } | undefined;
        if (!checkValueFrom(`${item}.caps`, caps, issues, VALUE_KEYS)) { /* reported */ }
        else {
          if (typeof caps.value !== 'boolean') issues.push({ file: F, item: `${item}.caps`, message: 'the capitals must be true or false' });
          if (!FRAME_FROM.includes(String(caps.from))) issues.push({ file: F, item: `${item}.caps`, message: 'the capitals must say where they came from' });
        }
        const lface = lab.face as { value?: unknown; from?: unknown } | undefined;
        if (lface !== undefined) {
          if (!checkValueFrom(`${item}.face`, lface, issues, VALUE_KEYS)) { /* reported */ }
          else {
            if (!['sans', 'display', 'mono', 'figure', 'doc'].includes(String(lface.value))) issues.push({ file: F, item: `${item}.face`, message: 'the label face must be a stack name' });
            if (!FRAME_FROM.includes(String(lface.from))) issues.push({ file: F, item: `${item}.face`, message: 'the label face must say where it came from' });
          }
        }
        const trk = lab.tracking as { value?: unknown; from?: unknown } | undefined;
        if (!checkValueFrom(`${item}.tracking`, trk, issues, VALUE_KEYS)) { /* reported */ }
        else {
          if (!isLengthValue(trk.value)) issues.push({ file: F, item: `${item}.tracking`, message: 'the tracking must be a CSS length' });
          if (!FRAME_FROM.includes(String(trk.from))) issues.push({ file: F, item: `${item}.tracking`, message: 'the tracking must say where it came from' });
        }
      }
    }
    const pan = (k as unknown as { panel?: Record<string, unknown> }).panel;
    if (pan !== undefined) {
      const item = `${P}.${kindName}.panel`;
      if (!pan || typeof pan !== 'object' || Array.isArray(pan)) issues.push({ file: F, item, message: 'the panel must be an object' });
      else {
        for (const key of Object.keys(pan)) if (!['box', 'fill', 'label', 'value'].includes(key)) issues.push({ file: F, item: `${item}.${key}`, message: `the name "${key}" is not in the schema` });
        const bx = pan.box as { box?: unknown; from?: unknown } | undefined;
        if (!bx || typeof bx !== 'object' || !checkBox(`${item}.box`, bx.box, issues)) issues.push({ file: F, item: `${item}.box`, message: 'the panel box is missing' });
        else if (!FRAME_FROM.includes(String(bx.from))) issues.push({ file: F, item: `${item}.box`, message: 'the panel box must say where it came from' });
        for (const key of ['fill', 'label', 'value'] as const) {
          const v = pan[key] as { value?: unknown; from?: unknown } | undefined;
          if (!checkValueFrom(`${item}.${key}`, v, issues, VALUE_KEYS)) continue;
          if (typeof v.value !== 'string' || (!(v.value in colors) && !isHexColour(v.value))) issues.push({ file: F, item: `${item}.${key}`, message: 'the colour is not a hex colour or a name in material' });
          if (!FRAME_FROM.includes(String(v.from))) issues.push({ file: F, item: `${item}.${key}`, message: 'the colour must say where it came from' });
        }
      }
    }
    if (k.pageStyle !== undefined) {
      const ps = k.pageStyle as unknown as Record<string, { value?: unknown } | undefined>;
      if (!ps || typeof ps !== 'object') issues.push({ file: F, item: `${P}.${kindName}.pageStyle`, message: 'pageStyle must be an object' });
      else {
        for (const key of Object.keys(ps)) if (!['color', 'align', 'weight', 'face'].includes(key)) issues.push({ file: F, item: `${P}.${kindName}.pageStyle.${key}`, message: `the name "${key}" is not in the schema` });
        const col = ps.color?.value;
        if (typeof col !== 'string' || (!(col in colors) && !isHexColour(col))) issues.push({ file: F, item: `${P}.${kindName}.pageStyle.color`, message: 'the colour is not a hex colour or a name in material' });
        if (!['left', 'center', 'right'].includes(String(ps.align?.value))) issues.push({ file: F, item: `${P}.${kindName}.pageStyle.align`, message: 'the page number alignment must be left, center or right' });
        const w = ps.weight?.value;
        if (ps.weight !== undefined && (typeof w !== 'number' || !Number.isFinite(w) || w < 100 || w > 900 || w % 100 !== 0)) issues.push({ file: F, item: `${P}.${kindName}.pageStyle.weight`, message: 'the page number weight must be 100 to 900 in steps of 100' });
        const pf = ps.face as { value?: unknown; from?: unknown } | undefined;
        if (pf !== undefined) {
          if (!['sans', 'display', 'mono', 'figure', 'doc'].includes(String(pf.value))) issues.push({ file: F, item: `${P}.${kindName}.pageStyle.face`, message: 'the page number face must be a stack name' });
          if (!FRAME_FROM.includes(String(pf.from))) issues.push({ file: F, item: `${P}.${kindName}.pageStyle.face`, message: 'the page number face must say where it came from' });
        }
      }
    }
    (k.logos ?? []).forEach((b, i) => checkBox(`${P}.${kindName}.logos.${i}`, b.box, issues));
    (k.shapes ?? []).forEach((s, i) => {
      const item = `${P}.${kindName}.shapes.${i}`;
      if (!s || typeof s !== 'object' || Array.isArray(s)) { issues.push({ file: F, item, message: 'a shape must be an object with a rect and a fill' }); return; }
      for (const key of Object.keys(s)) if (!['rect', 'fill', 'gradient', 'radius', 'ellipse', 'arc'].includes(key)) issues.push({ file: F, item: `${item}.${key}`, message: `the name "${key}" is not in the schema` });
      const rect = s.rect as { box?: unknown; from?: unknown } | undefined;
      if (!rect || typeof rect !== 'object' || !checkShapeBox(`${item}.rect`, rect.box, issues)) { /* reported */ }
      else if (!FRAME_FROM.includes(String(rect.from))) issues.push({ file: F, item: `${item}.rect`, message: 'the shape rect must say where it came from' });
      const fill = s.fill?.value;
      if (!s.fill || typeof s.fill !== 'object' || typeof fill !== 'string' || (!(fill in colors) && !isHexColour(fill))) issues.push({ file: F, item: `${item}.fill`, message: 'the colour is not a hex colour or a name in material' });
      else if (!FRAME_FROM.includes(String((s.fill as { from?: unknown }).from))) issues.push({ file: F, item: `${item}.fill`, message: 'the fill must say where it came from' });
      const grad = s.gradient as Record<string, unknown> | undefined;
      if (grad !== undefined) {
        const gi = `${item}.gradient`;
        if (!grad || typeof grad !== 'object' || Array.isArray(grad)) issues.push({ file: F, item: gi, message: 'the gradient must be an object with an angle and stops' });
        else {
          for (const key of Object.keys(grad)) if (!['angle', 'stops'].includes(key)) issues.push({ file: F, item: `${gi}.${key}`, message: `the name "${key}" is not in the schema` });
          const angle = grad.angle as { value?: unknown; from?: unknown } | undefined;
          if (!checkValueFrom(`${gi}.angle`, angle, issues, VALUE_KEYS)) { /* reported */ }
          else {
            if (typeof angle.value !== 'number' || !Number.isFinite(angle.value)) issues.push({ file: F, item: `${gi}.angle`, message: 'the gradient angle must be a finite number in degrees' });
            if (!FRAME_FROM.includes(String(angle.from))) issues.push({ file: F, item: `${gi}.angle`, message: 'the gradient angle must say where it came from' });
          }
          const stops = grad.stops as unknown[] | undefined;
          if (!Array.isArray(stops) || stops.length === 0) issues.push({ file: F, item: `${gi}.stops`, message: 'the gradient needs stops' });
          else stops.forEach((rawStop, si) => {
            const stop = rawStop as Record<string, unknown> | undefined;
            const siItem = `${gi}.stops.${si}`;
            if (!stop || typeof stop !== 'object' || Array.isArray(stop)) { issues.push({ file: F, item: siItem, message: 'a gradient stop must be an object with color, alpha and at' }); return; }
            for (const key of Object.keys(stop)) if (!['color', 'alpha', 'at'].includes(key)) issues.push({ file: F, item: `${siItem}.${key}`, message: `the name "${key}" is not in the schema` });
            const col = stop.color as { value?: unknown; from?: unknown } | undefined;
            if (!checkValueFrom(`${siItem}.color`, col, issues, VALUE_KEYS)) { /* reported */ }
            else if (typeof col.value !== 'string' || (!(col.value in colors) && !isHexColour(col.value))) issues.push({ file: F, item: `${siItem}.color`, message: 'the colour is not a hex colour or a name in material' });
            const al = stop.alpha as { value?: unknown; from?: unknown } | undefined;
            if (!checkValueFrom(`${siItem}.alpha`, al, issues, VALUE_KEYS)) { /* reported */ }
            else if (typeof al.value !== 'number' || !Number.isFinite(al.value) || al.value < 0 || al.value > 1) issues.push({ file: F, item: `${siItem}.alpha`, message: 'the opacity must be a number from 0 to 1' });
            const at = stop.at as { value?: unknown; from?: unknown } | undefined;
            if (!checkValueFrom(`${siItem}.at`, at, issues, VALUE_KEYS)) { /* reported */ }
            else if (typeof at.value !== 'number' || !Number.isFinite(at.value) || at.value < 0 || at.value > 100) issues.push({ file: F, item: `${siItem}.at`, message: 'the stop position must be a number from 0 to 100' });
          });
        }
      }
      const rad = s.radius as { value?: unknown; from?: unknown } | undefined;
      if (rad !== undefined) {
        if (!checkValueFrom(`${item}.radius`, rad, issues, VALUE_KEYS)) { /* reported */ }
        else {
          if (!isLengthValue(rad.value) && !(CORNER_NAMES as readonly string[]).includes(String(rad.value))) issues.push({ file: F, item: `${item}.radius`, message: 'the radius is not a corner name or a CSS length' });
          if (!FRAME_FROM.includes(String(rad.from))) issues.push({ file: F, item: `${item}.radius`, message: 'the radius must say where it came from' });
        }
      }
      const ell = s.ellipse as { value?: unknown; from?: unknown } | undefined;
      if (ell !== undefined) {
        if (!checkValueFrom(`${item}.ellipse`, ell, issues, VALUE_KEYS)) { /* reported */ }
        else {
          if (typeof ell.value !== 'boolean') issues.push({ file: F, item: `${item}.ellipse`, message: 'the ellipse flag must be true or false' });
          if (!FRAME_FROM.includes(String(ell.from))) issues.push({ file: F, item: `${item}.ellipse`, message: 'the ellipse must say where it came from' });
        }
      }
      const arc = s.arc as Record<string, unknown> | undefined;
      if (arc !== undefined) {
        const ai = `${item}.arc`;
        if (!arc || typeof arc !== 'object' || Array.isArray(arc)) issues.push({ file: F, item: ai, message: 'the arc must be an object with from, to and weight' });
        else {
          for (const key of Object.keys(arc)) if (!['from', 'to', 'weight', 'round'].includes(key)) issues.push({ file: F, item: `${ai}.${key}`, message: `the name "${key}" is not in the schema` });
          for (const [key, min, max] of [['from', -36000, 36000], ['to', -36000, 36000], ['weight', 0, 200]] as const) {
            const v = arc[key] as { value?: unknown; from?: unknown } | undefined;
            if (!checkValueFrom(`${ai}.${key}`, v, issues, VALUE_KEYS)) continue;
            if (typeof v.value !== 'number' || !Number.isFinite(v.value) || v.value < min || v.value > max) issues.push({ file: F, item: `${ai}.${key}`, message: `the arc ${key} must be a finite number from ${min} to ${max}` });
            if (!FRAME_FROM.includes(String(v.from))) issues.push({ file: F, item: `${ai}.${key}`, message: `the arc ${key} must say where it came from` });
          }
          const rnd = arc.round as { value?: unknown; from?: unknown } | undefined;
          if (rnd !== undefined) {
            if (!checkValueFrom(`${ai}.round`, rnd, issues, VALUE_KEYS)) { /* reported */ }
            else {
              if (typeof rnd.value !== 'boolean') issues.push({ file: F, item: `${ai}.round`, message: 'the arc round flag must be true or false' });
              if (!FRAME_FROM.includes(String(rnd.from))) issues.push({ file: F, item: `${ai}.round`, message: 'the arc round flag must say where it came from' });
            }
          }
        }
      }
    });
    (k.fixed ?? []).forEach((item, i) => {
      const fi = `${P}.${kindName}.fixed.${i}`;
      if (!item || typeof item !== 'object') { issues.push({ file: F, item: fi, message: 'a fixed item must be an object' }); return; }
      for (const key of Object.keys(item)) if (!['box', 'text', 'color', 'align'].includes(key)) issues.push({ file: F, item: `${fi}.${key}`, message: `the name "${key}" is not in the schema` });
      checkBox(fi, item.box?.box, issues);
      if (!(item.box as { from?: unknown } | undefined) || !FRAME_FROM.includes(String((item.box as { from?: unknown }).from))) issues.push({ file: F, item: `${fi}.box`, message: 'the fixed box must say where it came from' });
      if (!item.text || typeof item.text !== 'object' || typeof (item.text as { value?: unknown }).value !== 'string') issues.push({ file: F, item: `${fi}.text`, message: 'the fixed text must be a value with a string' });
      else if (!FRAME_FROM.includes(String((item.text as { from?: unknown }).from))) issues.push({ file: F, item: `${fi}.text`, message: 'the fixed text must say where it came from' });
      const fc = item.color?.value;
      if (item.color !== undefined && (typeof fc !== 'string' || (!(fc in colors) && !isHexColour(fc)))) issues.push({ file: F, item: `${fi}.color`, message: 'the colour is not a hex colour or a name in material' });
      else if (item.color !== undefined && !FRAME_FROM.includes(String((item.color as { from?: unknown }).from))) issues.push({ file: F, item: `${fi}.color`, message: 'the colour must say where it came from' });
      const fa = item.align as { value?: unknown; from?: unknown } | undefined;
      if (fa !== undefined) {
        if (!checkValueFrom(`${fi}.align`, fa, issues, VALUE_KEYS)) { /* reported */ }
        else {
          if (!['left', 'center', 'right'].includes(String(fa.value))) issues.push({ file: F, item: `${fi}.align`, message: 'the alignment must be left, center or right' });
          if (!FRAME_FROM.includes(String(fa.from))) issues.push({ file: F, item: `${fi}.align`, message: 'the alignment must say where it came from' });
        }
      }
    });
    (k.pictures ?? []).forEach((p, i) => {
      const pi = `${P}.${kindName}.pictures.${i}`;
      if (!p || typeof p !== 'object') { issues.push({ file: F, item: pi, message: 'a picture must be an object' }); return; }
      for (const key of Object.keys(p)) if (!['file', 'box', 'fit'].includes(key)) issues.push({ file: F, item: `${pi}.${key}`, message: `the name "${key}" is not in the schema` });
      checkBox(pi, p.box?.box, issues);
      if (!(p.box as { from?: unknown } | undefined) || !FRAME_FROM.includes(String((p.box as { from?: unknown }).from))) issues.push({ file: F, item: `${pi}.box`, message: 'the picture box must say where it came from' });
      if (!p.file || typeof p.file !== 'object' || typeof (p.file as { value?: unknown }).value !== 'string') issues.push({ file: F, item: `${pi}.file`, message: 'the picture file must be a value with a string' });
      const fit = p.fit as { value?: unknown; from?: unknown } | undefined;
      if (fit !== undefined) {
        if (!checkValueFrom(`${pi}.fit`, fit, issues, VALUE_KEYS)) { /* reported */ }
        else {
          if (!['cover', 'contain'].includes(String(fit.value))) issues.push({ file: F, item: `${pi}.fit`, message: 'the picture fit must be cover or contain' });
          if (!FRAME_FROM.includes(String(fit.from))) issues.push({ file: F, item: `${pi}.fit`, message: 'the picture fit must say where it came from' });
        }
      }
      const f = inside(raw.dir, p.file?.value);
      if (!p.file?.value || !f || !existsFile(f)) issues.push({ file: F, item: `${P}.${kindName}.pictures.${i}`, message: `the picture ${p.file?.value ?? '(none)'} does not exist inside the look folder` });
      else {
        const ext = path.extname(f).toLowerCase();
        if (!['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext)) issues.push({ file: F, item: `${P}.${kindName}.pictures.${i}`, message: 'the picture is not a known image type (png, jpg, jpeg, webp or svg)' });
        else if (ext === '.svg' && !svgWellFormed(fs.readFileSync(f))) issues.push({ file: F, item: `${P}.${kindName}.pictures.${i}`, message: 'the picture is not a well-formed SVG' });
      }
    });
  }
  if (!Array.isArray(fileFrame.not_drawn) || fileFrame.not_drawn.some((x) => typeof x !== 'string')) issues.push({ file: F, item: `${P}.not_drawn`, message: 'not_drawn is a list of words' });
  {
    const sl = (fileFrame as unknown as { slides?: unknown }).slides;
    if (sl !== undefined) {
      if (!sl || typeof sl !== 'object' || Array.isArray(sl)) issues.push({ file: F, item: `${P}.slides`, message: 'slides must be an object with answer and its pages or questions' });
      else {
        const o = sl as Record<string, unknown>;
        for (const key of Object.keys(o)) if (!['answer', 'pages', 'questions', 'panels'].includes(key)) issues.push({ file: F, item: `${P}.slides.${key}`, message: `the name "${key}" is not in the schema` });
        if (!['', 'slides', 'none'].includes(String(o.answer))) issues.push({ file: F, item: `${P}.slides.answer`, message: 'slides.answer must be "", slides or none' });
        if (o.pages !== undefined && (!Array.isArray(o.pages) || o.pages.some((x) => !Number.isInteger(x) || (x as number) < 1))) issues.push({ file: F, item: `${P}.slides.pages`, message: 'slides.pages must be a list of page numbers' });
        if (o.questions !== undefined && (!Array.isArray(o.questions) || o.questions.some((q) => !q || typeof q !== 'object' || !Number.isInteger((q as { page?: unknown }).page) || !Number.isInteger((q as { count?: unknown }).count) || ((q as { count?: number }).count ?? 0) < 2))) issues.push({ file: F, item: `${P}.slides.questions`, message: 'slides.questions must be a list of { page, count } with count at least 2' });
        if (o.panels !== undefined && (!Array.isArray(o.panels) || o.panels.some((q) => {
          if (!q || typeof q !== 'object') return true;
          const p = q as { page?: unknown; box?: unknown; kind?: unknown; page_pt?: unknown };
          const nums = (v: unknown): boolean => Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x));
          if (!Number.isInteger(p.page) || !nums(p.box) || (p.box as unknown[]).length !== 4) return true;
          if (!nums(p.page_pt) || (p.page_pt as unknown[]).length !== 2 || (p.page_pt as number[]).some((x) => x <= 0)) return true;
          return !['content', 'cover', 'dark', 'section', 'closing'].includes(String(p.kind));
        }))) issues.push({ file: F, item: `${P}.slides.panels`, message: 'slides.panels must be a list of { page, box, page_pt, kind } with page_pt two positive numbers' });
      }
    }
  }
}

/** The structure is names and roles from a closed list: every word of it is one plain line, bounded in length and in count. */
function checkStructure(value: unknown, issues: Issue[]): void {
  if (value === undefined) return;
  const say = (item: string, message: string): void => { issues.push({ file: LOOK_FILE, item: `structure${item}`, message }); };
  const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const keys = (o: Record<string, unknown>, at: string, known: string[]): void => { for (const k of Object.keys(o)) if (!known.includes(k)) say(`${at}.${k}`, `the name "${k}" is not in the schema`); };
  const from = (o: Record<string, unknown>, at: string): void => { if (o.from !== 'read' && o.from !== 'measured' && o.from !== 'chosen') say(`${at}.from`, 'the structure must say where it came from: read, measured or chosen'); };
  const holds = (v: unknown, at: string): void => { if (!Array.isArray(v) || v.some((x) => !(HOLDS as readonly unknown[]).includes(x))) say(`${at}.holds`, `holds is a list of ${HOLDS.join(', ')}`); };
  if (!isObject(value)) { say('', 'structure is an object with document, deck or both'); return; }
  keys(value, '', ['document', 'deck']);
  if (value.document !== undefined) {
    const d = value.document;
    if (!isObject(d)) say('.document', 'the document structure must be an object');
    else {
      keys(d, '.document', ['from', 'numbered', 'fields', 'sections']);
      from(d, '.document');
      if (typeof d.numbered !== 'boolean') say('.document.numbered', 'numbered must be true or false');
      if (!Array.isArray(d.fields) || d.fields.length > MAX_FIELDS || d.fields.some((x) => !isPlainWords(x) || !x || x.length > 40)) say('.document.fields', `fields is a list of at most ${MAX_FIELDS} names, each one plain line of at most 40 characters`);
      if (!Array.isArray(d.sections) || !d.sections.length || d.sections.length > MAX_SECTIONS) say('.document.sections', `sections is a list of 1 to ${MAX_SECTIONS} sections`);
      else d.sections.forEach((x: unknown, i) => {
        const at = `.document.sections.${i}`;
        if (!isObject(x)) { say(at, 'a section must be an object'); return; }
        keys(x, at, ['level', 'heading', 'holds', 'appendix']);
        if (![1, 2, 3].includes(x.level as number)) say(`${at}.level`, 'a level is 1, 2 or 3');
        else if (i === 0 && x.level !== 1) say(`${at}.level`, 'the first section must be level 1');
        if (!isPlainWords(x.heading) || !x.heading) say(`${at}.heading`, `a heading is one plain line of 1 to ${MAX_WORDS} characters`);
        holds(x.holds, at);
        if (x.appendix !== undefined && typeof x.appendix !== 'boolean') say(`${at}.appendix`, 'appendix must be true or false');
      });
    }
  }
  if (value.deck !== undefined) {
    const d = value.deck;
    if (!isObject(d)) say('.deck', 'the slide structure must be an object');
    else {
      keys(d, '.deck', ['from', 'pages']);
      from(d, '.deck');
      if (!Array.isArray(d.pages) || !d.pages.length || d.pages.length > MAX_PAGES) say('.deck.pages', `pages is a list of 1 to ${MAX_PAGES} pages`);
      else d.pages.forEach((x: unknown, i) => {
        const at = `.deck.pages.${i}`;
        if (!isObject(x)) { say(at, 'a page must be an object'); return; }
        keys(x, at, ['role', 'title', 'holds']);
        if (!(PAGE_ROLES as readonly unknown[]).includes(x.role)) say(`${at}.role`, `a role is one of ${PAGE_ROLES.join(', ')}`);
        if (!isPlainWords(x.title)) say(`${at}.title`, `a title is one plain line of at most ${MAX_WORDS} characters`);
        holds(x.holds, at);
      });
    }
  }
}

function checkHouse(lines: unknown, raw: Raw, issues: Issue[]): void {
  const F = LOOK_FILE;
  if (!Array.isArray(lines) || lines.some((x) => typeof x !== 'string')) { issues.push({ file: F, item: 'house', message: 'house is a list of lines' }); return; }
  if (lines.length > 10) issues.push({ file: F, item: 'house.lines', message: `house has ${lines.length} lines; at most ten are allowed` });
  const layouts = knownLayouts();
  const theirs = raw.look?.source?.learnedFrom ? new Set(templateFiles(path.join(raw.dir, 'theirs'))) : null;
  for (const [i, rawLine] of (lines as string[]).entries()) {
    const line = rawLine.trim().replace(/^- /, '');
    if (!line) continue;
    const m = /^(.+?) \| (.+?) \| (.+)$/.exec(line);
    if (!m) continue;
    const [, page, layout] = m;
    if (!layout!.startsWith('replaced') && layout !== '*' && !layouts.has(layout!)) {
      issues.push({ file: F, item: 'house.layout', message: `line ${i + 1} names the layout "${layout}", which the engine does not have` });
    }
    if (theirs && page !== 'ours' && !theirs.has(page!)) issues.push({ file: F, item: 'house.page', message: `line ${i + 1} names the page "${page}", which is not in theirs/` });
  }
}

export function templateReport(dir: string): { issues: Issue[]; notes: string[] } {
  const notes: string[] = [];
  const { raw, issues } = readForCheck(dir);
  const look = raw.look;
  if (look) {
    for (const k of Object.keys(look as unknown as Record<string, unknown>)) if (!(LOOK_KEYS as readonly string[]).includes(k)) issues.push({ file: LOOK_FILE, item: k, message: `the name "${k}" is not in the schema` });
    if (look.source) checkSource(look.source, raw, look, issues);
    else issues.push({ file: LOOK_FILE, item: 'source', message: 'the source section is missing' });
    if (!raw.materialOnly) {
      if (look.frame) {
        checkFrame(look.frame, raw, issues);
        walkValues(look.frame, 'frame', raw.dir, issues);
      } else issues.push({ file: LOOK_FILE, item: 'frame', message: 'the frame section is missing' });
    } else if (raw.frame) {
      checkFrame(raw.frame, raw, issues);
    }
    if (raw.material) {
      checkMaterial(raw.material, raw, issues, notes);
      walkValues(raw.material, 'material', raw.dir, issues);
    } else issues.push({ file: LOOK_FILE, item: 'material', message: 'the material section is missing' });
    checkHouse(look.house, raw, issues);
    checkStructure((look as unknown as Record<string, unknown>).structure, issues);
    if (raw.frame?.kinds?.content?.body?.box) {
      const left = excludedLayouts(knownIds(), raw.frame.kinds.content.body.box);
      if (left.length > 8) notes.push(`note ${LOOK_FILE}: ${left.length} layouts of ours do not fit the body box ${raw.frame.kinds.content.body.box.join(', ')}; they are left out for this look.`);
    }
    if (look.source?.learnedFrom && look.frame && look.material) {
      try { notes.push(...learnedFitNotes(resolveTemplate(raw.dir))); } catch { /* the frame issues are already reported */ }
    }
    const slMeta = look.frame?.slides;
    if (slMeta && slMeta.answer === '' && Array.isArray(slMeta.questions)) {
      for (const q of slMeta.questions) {
        if (q && typeof q === 'object' && Number.isInteger(q.page) && Number.isInteger(q.count) && q.count >= 2) notes.push(`note ${questionLine(q.page, q.count)}`);
      }
    }
    if (look.source?.learnedFrom && !hasTheirsPictures(raw.dir)) notes.push(missingPagesNote(raw.dir));
  }
  return { issues, notes };
}

export function templateIssues(dir: string): Issue[] {
  return templateReport(dir).issues;
}

function report(dir: string, issues: Issue[]): never {
  const lines = [`template check: refused ${path.resolve(dir)}`, ...issues.map((x) => `- ${x.file}: ${x.item}: ${x.message}`)].map(terminalText);
  throw new CliExit(lines.join('\n'), 1);
}

export function checkTemplate(dir: string): void {
  const { issues, notes } = templateReport(dir);
  if (issues.length) report(dir, issues);
  const rt = resolveTemplate(dir);
  console.log(terminalText(`template ${rt.source.id} passes check.`));
  for (const n of notes) console.log(terminalText(n));
}

export function sealTemplate(dir: string, options: { by?: string; at?: string } = {}): void {
  const issues = templateIssues(dir);
  if (issues.length) report(dir, issues);
  const abs = path.resolve(dir);
  const rt = resolveTemplate(abs);
  const look = readJson<LookJson>(path.join(abs, LOOK_FILE));
  const by = options.by ?? process.env.USER ?? os.userInfo().username;
  const at = options.at ?? new Date().toISOString();
  const withPics = hasTheirsPictures(abs);
  const source: LookSource = { ...look.source, frameHash: look.source.materialOnly ? null : frameHash(look.frame), fingerprint: {}, sealed: withPics ? { by, at } : { by, at, pages: false } };
  const withSource: LookJson = { ...look, source };
  // Build the sample deck beside look.json, then stamp it with the new sealing line before fingerprinting.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-seal-'));
  const sampleFile = path.join(abs, 'sample.html');
  try {
    const { slides, sections } = guide();
    const body = rt.frame.kinds.content.body.box;
    const left = new Set(excludedLayouts(slides.map((s) => s.id), body).map((x) => x.id));
    const gs = slides.map((s, k) => ({ id: s.id, html: sections[k] ?? '' }));
    const parts = sections.filter((sec) => {
      const id = layoutOfSection(sec, gs);
      return !id || !left.has(id);
    });
    const slidesFile = path.join(tmp, 'slides.html');
    fs.writeFileSync(slidesFile, parts.join('\n') + '\n', 'utf8');
    build({ slides: slidesFile, lang: 'en', template: abs, out: sampleFile, quiet: true });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const sealLine = `${by} ${at}`.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const sample = fs.readFileSync(sampleFile, 'utf8');
  fs.writeFileSync(sampleFile, sample.replace(/<meta name="zz-template-seal" content="[^"]*">/, `<meta name="zz-template-seal" content="${sealLine}">`));
  const fp: Record<string, string> = { [LOOK_FILE]: lookSelfHash(withSource) };
  for (const rel of templateFiles(abs)) {
    if (rel === LOOK_FILE) continue;
    fp[rel] = sha256(fs.readFileSync(path.join(abs, rel)));
  }
  withSource.source.fingerprint = fp;
  fs.writeFileSync(path.join(abs, LOOK_FILE), stableJson(withSource));
  console.log(terminalText(`sealed template ${rt.source.id}: ${Object.keys(fp).length} files, by ${by} at ${at}.`));
  if (!withPics) console.log(terminalText(missingPagesNote(abs)));
}
