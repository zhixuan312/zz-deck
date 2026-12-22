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
import { KIND_NAMES } from './types.ts';
import type { FrameJson, LookJson, LookSource, MaterialJson } from './types.ts';

interface Issue { file: string; item: string; message: string }
interface Raw { dir: string; baseDir: string; materialOnly: boolean; look: LookJson | null; material: MaterialJson | null; frame: FrameJson | null }

// The engine's own type scale is fixed; these are the title sizes each kind draws, used only for the 60 px contrast rule.
const TITLE_PX: Record<string, number> = { content: 44, cover: 108, dark: 86, section: 69 };

function existsFile(p: string): boolean { return fs.existsSync(p) && fs.statSync(p).isFile(); }
function inside(root: string, rel: unknown): string | null {
  return typeof rel === 'string' ? resolveInside(root, rel) : null;
}
function isHexColour(v: string): boolean { return /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v); }
function isColourValue(v: unknown): v is string { return typeof v === 'string' && (v === 'transparent' || isHexColour(v)); }
function isSafeStack(v: unknown): boolean { return typeof v === 'string' && v.trim().length > 0 && /^[\p{L}\p{N} _,"'().-]+$/u.test(v); }
function isSafeLength(v: unknown): boolean { return typeof v === 'string' && /^[0-9a-zA-Z.%()/\s,+-]+$/.test(v); }
function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);?/g, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (_m, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&(amp|lt|gt|quot|apos|colon|Tab|NewLine);/gi, (_m, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', tab: '\t', newline: '\n' } as Record<string, string>)[e.toLowerCase()] ?? '');
}
const SAFE_SVG_TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'use', 'title', 'desc', 'text', 'tspan', 'symbol', 'pattern']);
const SAFE_SVG_ATTRS = new Set(['xmlns', 'xmlns:xlink', 'xml:space', 'viewbox', 'width', 'height', 'role', 'aria-label', 'aria-hidden', 'focusable', 'fill', 'fill-rule', 'fill-opacity', 'clip-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity', 'opacity', 'class', 'id', 'd', 'points', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'transform', 'offset', 'stop-color', 'stop-opacity', 'gradientunits', 'gradienttransform', 'spreadmethod', 'fx', 'fy', 'fr', 'patternunits', 'patterncontentunits', 'patterntransform', 'clippathunits', 'maskunits', 'maskcontentunits', 'preserveaspectratio', 'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'dx', 'dy', 'version', 'href', 'xlink:href']);
interface SvgToken { name: string; closing: boolean; self: boolean; attrs: { name: string; value: string }[] }
function tokenizeSvg(text: string): SvgToken[] | null {
  if (/<!(?!\-\-)/.test(text)) return null;
  const tags: SvgToken[] = [];
  let i = 0;
  while (i < text.length) {
    const lt = text.indexOf('<', i);
    if (lt < 0) break;
    if (text.startsWith('<!--', lt)) { const e = text.indexOf('-->', lt + 4); if (e < 0) return null; i = e + 3; continue; }
    if (text.startsWith('<?', lt)) { const e = text.indexOf('?>', lt + 2); if (e < 0) return null; i = e + 2; continue; }
    let j = lt + 1, closing = false;
    if (text[j] === '/') { closing = true; j++; }
    const nm = /^[A-Za-z_][\w:.-]*/.exec(text.slice(j));
    if (!nm) return null;
    const name = nm[0]; j += name.length;
    const attrs: { name: string; value: string }[] = [];
    let self = false, closed = false;
    while (j < text.length) {
      while (j < text.length && /\s/.test(text[j]!)) j++;
      if (text[j] === '>') { j++; closed = true; break; }
      if (text[j] === '/' && text[j + 1] === '>') { self = true; j += 2; closed = true; break; }
      if (text[j] === '/') return null;
      const am = /^[A-Za-z_][\w:.-]*/.exec(text.slice(j));
      if (!am) return null;
      const an = am[0]; j += an.length;
      while (j < text.length && /\s/.test(text[j]!)) j++;
      if (text[j] !== '=') return null;
      j++;
      while (j < text.length && /\s/.test(text[j]!)) j++;
      const q = text[j];
      if (q !== '"' && q !== "'") return null;
      j++;
      const qe = text.indexOf(q, j);
      if (qe < 0) return null;
      attrs.push({ name: an, value: text.slice(j, qe) });
      j = qe + 1;
    }
    if (!closed) return null;
    tags.push({ name, closing, self, attrs });
    i = j;
  }
  return tags;
}
function unsafeSvg(text: string): boolean {
  const decoded = decodeEntities(decodeEntities(text));
  const tags = tokenizeSvg(decoded);
  if (!tags || !tags.length) return true;
  let depth = 0, rootSeen = false;
  for (const t of tags) {
    const lname = t.name.toLowerCase().replace(/^.*:/, '');
    if (!SAFE_SVG_TAGS.has(lname)) return true;
    if (t.closing) { depth--; if (depth < 0) return true; continue; }
    if (!rootSeen) { if (lname !== 'svg') return true; rootSeen = true; }
    if (!t.self) depth++;
    for (const a of t.attrs) {
      const an = a.name.toLowerCase();
      if (!SAFE_SVG_ATTRS.has(an)) return true;
      const val = decodeEntities(a.value);
      if (/(?:javascript|vbscript)\s*:|data\s*:\s*text\/html|expression\s*\(/i.test(val)) return true;
      if ((an === 'href' || an === 'xlink:href') && val.trim() && !val.trim().startsWith('#')) return true;
    }
  }
  return depth !== 0 || !rootSeen;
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

function knownLayouts(): Set<string> {
  const ids = new Set<string>();
  try {
    const text = fs.readFileSync(path.join(PAYLOAD, 'deck-guidebook.html'), 'utf8');
    const m = /<script id="deck-manifest"[^>]*>(.*?)<\/script>/s.exec(text);
    if (m) for (const s of (JSON.parse(m[1]!) as { slides: { id: string }[] }).slides) ids.add(s.id);
  } catch { /* the guidebook is not built here */ }
  return ids;
}

function walk(value: unknown, where: string[], on: (obj: Record<string, unknown>, at: string) => void): void {
  if (Array.isArray(value)) { value.forEach((v, i) => walk(v, [...where, String(i)], on)); return; }
  if (!value || typeof value !== 'object') return;
  const obj = value as Record<string, unknown>;
  on(obj, where.join('.'));
  for (const [k, v] of Object.entries(obj)) walk(v, [...where, k], on);
}

function walkValues(value: unknown, prefix: string, dir: string, issues: Issue[]): void {
  walk(value, [], (obj, at) => {
    const keys = Object.keys(obj);
    const isValue = 'value' in obj && keys.every((k) => ['value', 'from', 'page'].includes(k));
    const isBox = Array.isArray(obj.box) && keys.every((k) => ['box', 'from', 'page'].includes(k));
    if (isValue || isBox) {
      const from = obj.from;
      const item = at ? `${prefix}.${at}` : prefix;
      if (typeof from !== 'string') { issues.push({ file: LOOK_FILE, item, message: 'the value has no from (read, measured, chosen or ours)' }); return; }
      if (!['read', 'measured', 'chosen', 'ours'].includes(from)) issues.push({ file: LOOK_FILE, item, message: `from "${from}" is not read, measured, chosen or ours` });
      if (from === 'chosen') {
        const page = obj.page;
        if (typeof page !== 'string' || !page.trim()) issues.push({ file: LOOK_FILE, item, message: 'a chosen value names no page of theirs' });
        else if (!existsFile(inside(path.join(dir, 'theirs'), page) ?? '')) issues.push({ file: LOOK_FILE, item, message: `the chosen page "${page}" is not in theirs/` });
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

function checkSource(s: LookSource, raw: Raw, look: LookJson, issues: Issue[]): void {
  for (const k of Object.keys(s as unknown as Record<string, unknown>)) if (!(SOURCE_KEYS as readonly string[]).includes(k)) issues.push({ file: LOOK_FILE, item: `source.${k}`, message: `the name "${k}" is not in the schema` });
  if (typeof s.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(s.id)) issues.push({ file: LOOK_FILE, item: 'source.id', message: 'id must be lower case letters, digits and hyphens' });
  if (typeof s.name !== 'string' || !s.name.trim()) issues.push({ file: LOOK_FILE, item: 'source.name', message: 'name must be nonempty' });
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
    const actual = frameHash(look.frame);
    if (typeof s.frameHash !== 'string') issues.push({ file: LOOK_FILE, item: 'source.frameHash', message: 'frameHash must be the hash of the frame section' });
    else if (actual !== null && s.frameHash !== actual) issues.push({ file: LOOK_FILE, item: 'source.frameHash', message: 'the frame has changed since it was written (its hash differs from the one recorded)' });
  }
  if (!s.fingerprint || typeof s.fingerprint !== 'object' || Array.isArray(s.fingerprint)) issues.push({ file: LOOK_FILE, item: 'source.fingerprint', message: 'fingerprint must be an object of file names and hashes' });
  if (!s.sealed || typeof s.sealed !== 'object' || typeof s.sealed.by !== 'string' || typeof s.sealed.at !== 'string') issues.push({ file: LOOK_FILE, item: 'source.sealed', message: 'sealed is { by, at }' });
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
  const allowed = ['colors', 'faces', 'stacks', 'parts', 'forms', 'textPairs', 'corners', 'shell', 'logos'];
  for (const k of Object.keys(m as unknown as Record<string, unknown>)) if (!allowed.includes(k)) issues.push({ file: F, item: `${P}.${k}`, message: `the name "${k}" is not in the schema` });
  const colors = m.colors ?? {};
  for (const k of Object.keys(colors)) if (!(COLOR_NAMES as readonly string[]).includes(k)) issues.push({ file: F, item: `${P}.colors.${k}`, message: `the name "${k}" is not in the schema` });
  for (const k of COLOR_NAMES) if (!(k in colors)) issues.push({ file: F, item: `${P}.colors.${k}`, message: 'the colour is missing' });
  const colorOf = (name: string): string | undefined => colors[name]?.value;
  for (const [k, v] of Object.entries(colors)) {
    if (v && typeof v.value !== 'string') issues.push({ file: F, item: `${P}.colors.${k}`, message: 'a colour is written as a string' });
    else if (v && !isColourValue(v.value)) issues.push({ file: F, item: `${P}.colors.${k}`, message: 'the colour value is not a hex colour or transparent' });
  }
  // Faces and their files.
  if (!Array.isArray(m.faces)) issues.push({ file: F, item: `${P}.faces`, message: 'faces must be a list' });
  else {
    for (const [fi, face] of m.faces.entries()) {
      if (!face || typeof face !== 'object') { issues.push({ file: F, item: `${P}.faces.${fi}`, message: 'a face is an object' }); continue; }
      for (const k of Object.keys(face)) if (!['family', 'standIn', 'standsFor', 'weights'].includes(k)) issues.push({ file: F, item: `${P}.faces.${fi}.${k}`, message: `the name "${k}" is not in the schema` });
      const fam = face.family?.value ?? '';
      if (face.standIn?.value === true && !(face.standsFor?.value ?? '').trim()) {
        issues.push({ file: 'fonts/', item: `stand-in face ${fam}`, message: 'a stand-in face must say which face it stands in for (standsFor)' });
      }
      if (!Array.isArray(face.weights) || !face.weights.length) { issues.push({ file: F, item: `${P}.faces.${fi}.weights`, message: 'a face needs at least one weight' }); continue; }
      for (const [wi, w] of face.weights.entries()) {
        for (const k of Object.keys(w)) if (!['weight', 'style', 'file', 'licence'].includes(k)) issues.push({ file: F, item: `${P}.faces.${fi}.weights.${wi}.${k}`, message: `the name "${k}" is not in the schema` });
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
  const refColor = (item: string, name: string | undefined): void => { if (name && !(name in colors)) issues.push({ file: F, item, message: `the colour "${name}" is not named in colors` }); };
  const refStack = (item: string, name: string | undefined): void => { if (name && !(name in (m.stacks ?? {}))) issues.push({ file: F, item, message: `the stack "${name}" is not named in stacks` }); };
  if (m.parts) {
    refColor(`${P}.parts.title`, m.parts.title?.color?.value); refStack(`${P}.parts.title`, m.parts.title?.face?.value);
    refColor(`${P}.parts.label`, m.parts.label?.color?.value); refStack(`${P}.parts.label`, m.parts.label?.face?.value);
    refColor(`${P}.parts.keyCard`, m.parts.keyCard?.ground?.value); refColor(`${P}.parts.keyCard`, m.parts.keyCard?.ink?.value); refColor(`${P}.parts.keyCard`, m.parts.keyCard?.rule?.value); refColor(`${P}.parts.keyCard`, m.parts.keyCard?.em?.value);
    refColor(`${P}.parts.tableHead`, m.parts.tableHead?.color?.value); refColor(`${P}.parts.tableHead`, m.parts.tableHead?.ground?.value); refColor(`${P}.parts.tableHead`, m.parts.tableHead?.rule?.value);
    refColor(`${P}.parts.figureMain`, m.parts.figureMain?.color?.value); refStack(`${P}.parts.figureFace`, m.parts.figureFace?.value);
    refColor(`${P}.parts.emphasis`, m.parts.emphasis?.color?.value); refColor(`${P}.parts.mark`, m.parts.mark?.color?.value);
  }
  for (const k of Object.keys(m.forms ?? {})) if (!['numbers', 'table', 'sectionMark'].includes(k)) issues.push({ file: F, item: `${P}.forms.${k}`, message: `the name "${k}" is not in the schema` });
  for (const [k, v] of Object.entries(m.parts ?? {})) {
    if (k === 'title' || k === 'label') {
      const w = (v as { weight?: { value?: unknown } }).weight?.value;
      if (typeof w !== 'number' || !Number.isFinite(w) || w < 100 || w > 900) issues.push({ file: F, item: `${P}.parts.${k}.weight`, message: 'the weight must be a number from 100 to 900' });
    }
    if (k === 'cornerFactor') {
      const cf = (v as { value?: unknown }).value;
      if (typeof cf !== 'number' || !Number.isFinite(cf) || cf < 0 || cf > 1) issues.push({ file: F, item: `${P}.parts.cornerFactor`, message: 'the corner factor must be a number from 0 to 1' });
    }
  }
  if (m.forms) {
    if (!(FORM_NUMBERS as readonly string[]).includes(m.forms.numbers?.value)) issues.push({ file: F, item: `${P}.forms.numbers`, message: `the value "${m.forms.numbers?.value}" is not in the schema (rules, tiles, ledger or strip)` });
    if (!(FORM_TABLE as readonly string[]).includes(m.forms.table?.value)) issues.push({ file: F, item: `${P}.forms.table`, message: `the value "${m.forms.table?.value}" is not in the schema (rules, fill, grid or zebra)` });
    if (!(FORM_MARK as readonly string[]).includes(m.forms.sectionMark?.value)) issues.push({ file: F, item: `${P}.forms.sectionMark`, message: `the value "${m.forms.sectionMark?.value}" is not in the schema (bar or rule)` });
  } else issues.push({ file: F, item: `${P}.forms`, message: 'forms is missing' });
  for (const k of Object.keys(m.corners ?? {})) if (!(CORNER_NAMES as readonly string[]).includes(k)) issues.push({ file: F, item: `${P}.corners.${k}`, message: `the name "${k}" is not in the schema` });
  for (const k of CORNER_NAMES) if (!m.corners?.[k]) issues.push({ file: F, item: `${P}.corners.${k}`, message: 'the corner is missing' });
  for (const [k, v] of Object.entries(m.stacks ?? {})) if (!isSafeStack(v?.value)) issues.push({ file: F, item: `${P}.stacks.${k}`, message: 'the stack is not a plain font-family list' });
  for (const [k, v] of Object.entries(m.corners ?? {})) if (!isSafeLength(v?.value)) issues.push({ file: F, item: `${P}.corners.${k}`, message: 'the corner is not a CSS length or corner shorthand' });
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
    if (!val || !['none', 'img', 'svg', 'text'].includes(String(val.kind))) { issues.push({ file: F, item: `${P}.logos.${side}`, message: 'a logo is none, img, svg or text' }); continue; }
    if (val.kind === 'img' || val.kind === 'svg') {
      const rel = String(val.file ?? '');
      const f = inside(raw.dir, rel);
      if (!f || !existsFile(f)) issues.push({ file: F, item: `${P}.logos.${side}`, message: `the logo file ${rel || '(none)'} does not exist inside the look folder` });
      else if ((val.kind === 'svg' || /\.svg$/i.test(rel)) && unsafeSvg(fs.readFileSync(f, 'utf8'))) issues.push({ file: F, item: `${P}.logos.${side}`, message: 'the inline SVG logo contains a script, an event handler, a foreignObject or javascript:' });
    }
  }
  // Text pairs: each kind's title, body and footer, with the words' colour and their ground.
  const pairs: { kind: string; part: string; pair: { color?: { value?: string; from?: string }; ground?: { value?: string; from?: string }; from?: string; page?: string } }[] = [];
  const tp = m.textPairs as unknown as Record<string, Record<string, { color?: { value?: string; from?: string }; ground?: { value?: string; from?: string }; from?: string; page?: string }>> | undefined;
  for (const k of Object.keys(tp ?? {})) if (!(KIND_NAMES as readonly string[]).includes(k)) issues.push({ file: F, item: `${P}.textPairs.${k}`, message: `the name "${k}" is not in the schema` });
  for (const kindName of KIND_NAMES) {
    const k = tp?.[kindName];
    if (!k) { issues.push({ file: F, item: `${P}.textPairs.${kindName}`, message: 'the text pairs for this kind are missing' }); continue; }
    for (const key of Object.keys(k)) if (!['title', 'body', 'footer'].includes(key)) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${key}`, message: `the name "${key}" is not in the schema` });
    for (const part of ['title', 'body', 'footer']) {
      const pair = k[part];
      if (!pair) { issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'the pair is missing' }); continue; }
      for (const key of Object.keys(pair)) if (!['color', 'ground', 'from', 'page'].includes(key)) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}.${key}`, message: `the name "${key}" is not in the schema` });
      if (!pair.color?.value || !(pair.color.value in colors)) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'the pair needs a colour named in colors' });
      if (!pair.ground?.value || !(pair.ground.value in colors)) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'the pair needs a ground named in colors' });
      if (!['read', 'measured', 'chosen', 'ours'].includes(String(pair.from))) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'the pair has no from (read, measured, chosen or ours)' });
      if (pair.color?.value && !(pair.color.value in colors) && !isHexColour(pair.color.value)) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'the pair colour is not a colour name or hex value' });
      if (pair.ground?.value && !(pair.ground.value in colors) && !isHexColour(pair.ground.value)) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'the pair ground is not a colour name or hex value' });
      if (pair.from === 'chosen' && (!pair.page?.trim() || !existsFile(inside(path.join(raw.dir, 'theirs'), pair.page) ?? ''))) issues.push({ file: F, item: `${P}.textPairs.${kindName}.${part}`, message: 'a chosen pair names no page of theirs' });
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
    if (c + 1e-9 >= min) continue;
    const theirs = (pair.from === 'read' || pair.from === 'measured')
      && (pair.color?.from === 'read' || pair.color?.from === 'measured')
      && (pair.ground?.from === 'read' || pair.ground?.from === 'measured');
    const text = `textPairs.${kName}.${partName}: ${c.toFixed(2)}:1 is below ${min}:1`;
    if (theirs) notes.push(`note ${LOOK_FILE}: ${text} (a read pair; a person decides)`);
    else issues.push({ file: F, item: `${P}.textPairs.${kName}.${partName}`, message: `${c.toFixed(2)}:1 is below ${min}:1` });
  }
  if (raw.frame?.kinds) {
    const name = (role: string, color: string | undefined, bg: string | undefined, min: number): void => {
      if (!color || !bg) return;
      const fg = colorOf(color), back = colorOf(bg);
      if (!fg || !back) return;
      const c = contrast(fg, back);
      if (c !== null && c + 1e-9 < min) issues.push({ file: F, item: `${P}.contrast ${role} on ${bg}`, message: `${c.toFixed(2)}:1 is below ${min}:1` });
    };
    name('key card', m.parts?.keyCard?.ink?.value, m.parts?.keyCard?.ground?.value, 4.5);
    if (m.parts?.tableHead?.ground?.value && m.parts.tableHead.ground.value !== 'transparent') name('table head', m.parts.tableHead.color?.value, m.parts.tableHead.ground?.value, 4.5);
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

function checkFrame(fileFrame: FrameJson, raw: Raw, issues: Issue[]): void {
  const F = LOOK_FILE, P = 'frame';
  for (const k of Object.keys(fileFrame as unknown as Record<string, unknown>)) if (!(FRAME_KEYS as readonly string[]).includes(k)) issues.push({ file: F, item: `${P}.${k}`, message: `the name "${k}" is not in the schema` });
  if (!Array.isArray(fileFrame.canvas) || fileFrame.canvas[0] !== 1440 || fileFrame.canvas[1] !== 810) issues.push({ file: F, item: `${P}.canvas`, message: 'canvas must be [1440, 810]' });
  const kinds = fileFrame.kinds ?? ({} as FrameJson['kinds']);
  for (const k of Object.keys(kinds)) if (!(KIND_NAMES as readonly string[]).includes(k)) issues.push({ file: F, item: `${P}.kinds.${k}`, message: `the name "${k}" is not in the schema` });
  const colors = raw.material?.colors ?? {};
  for (const kindName of KIND_NAMES) {
    const k = kinds[kindName];
    if (!k) { issues.push({ file: F, item: `${P}.kinds.${kindName}`, message: 'the kind is missing' }); continue; }
    for (const key of Object.keys(k)) if (!(KIND_KEYS as readonly string[]).includes(key)) issues.push({ file: F, item: `${P}.${kindName}.${key}`, message: `the name "${key}" is not in the schema` });
    if (!k.ground?.value || !(k.ground.value in colors) && !isHexColour(String(k.ground.value))) issues.push({ file: F, item: `${P}.${kindName}.ground`, message: 'the colour is not a hex colour or a name in material' });
    if (k.title) checkBox(`${P}.${kindName}.title`, k.title.box, issues);
    else issues.push({ file: F, item: `${P}.${kindName}.title`, message: 'the title is missing' });
    if (k.body) {
      const ok = checkBox(`${P}.${kindName}.body`, k.body.box, issues);
      const [, , w, h] = k.body.box ?? [0, 0, 0, 0];
      if (ok && (w! < MIN_BODY.width || h! < MIN_BODY.height)) issues.push({ file: F, item: `${P}.${kindName}.body`, message: `the body box is smaller than the smallest box the engine's layouts need (${MIN_BODY.width} x ${MIN_BODY.height})` });
    } else issues.push({ file: F, item: `${P}.${kindName}.body`, message: 'the body box is missing' });
    for (const [key, value] of [['page', k.page], ['source', k.source], ['label', k.label], ['titleMark', k.titleMark]] as const) {
      if (value === null && key === 'titleMark') continue;
      if (!value) { issues.push({ file: F, item: `${P}.${kindName}.${key}`, message: 'the box is missing' }); continue; }
      checkBox(`${P}.${kindName}.${key}`, (value as { box?: unknown }).box, issues);
    }
    (k.logos ?? []).forEach((b, i) => checkBox(`${P}.${kindName}.logos.${i}`, b.box, issues));
    (k.shapes ?? []).forEach((s, i) => {
      checkBox(`${P}.${kindName}.shapes.${i}`, s.rect?.box, issues);
      const fill = s.fill?.value;
      if (!fill || (!(fill in colors) && !isHexColour(String(fill)))) issues.push({ file: F, item: `${P}.${kindName}.shapes.${i}.fill`, message: 'the colour is not a hex colour or a name in material' });
      if (s.radius && !isSafeLength(s.radius.value)) issues.push({ file: F, item: `${P}.${kindName}.shapes.${i}.radius`, message: 'the radius is not a corner name or a CSS length' });
    });
    (k.pictures ?? []).forEach((p, i) => {
      checkBox(`${P}.${kindName}.pictures.${i}`, p.box?.box, issues);
      const f = inside(raw.dir, p.file?.value);
      if (!p.file?.value || !f || !existsFile(f)) issues.push({ file: F, item: `${P}.${kindName}.pictures.${i}`, message: `the picture ${p.file?.value ?? '(none)'} does not exist inside the look folder` });
    });
  }
  if (!Array.isArray(fileFrame.not_drawn) || fileFrame.not_drawn.some((x) => typeof x !== 'string')) issues.push({ file: F, item: `${P}.not_drawn`, message: 'not_drawn is a list of words' });
}

function checkHouse(lines: unknown, raw: Raw, issues: Issue[]): void {
  const F = LOOK_FILE;
  if (!Array.isArray(lines) || lines.some((x) => typeof x !== 'string')) { issues.push({ file: F, item: 'house', message: 'house is a list of lines' }); return; }
  if (lines.length > 10) issues.push({ file: F, item: 'house.lines', message: `house has ${lines.length} lines; at most ten are allowed` });
  const layouts = knownLayouts();
  const theirs = raw.look?.source.learnedFrom ? new Set(templateFiles(path.join(raw.dir, 'theirs'))) : null;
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
    if (look.source?.learnedFrom) {
      const dirTheirs = path.join(raw.dir, 'theirs');
      const pics = templateFiles(dirTheirs).filter((f) => /\.(png|jpe?g|webp|svg|gif)$/i.test(f));
      if (!pics.length) issues.push({ file: 'theirs/', item: 'pictures', message: 'a look learned from a file has no pictures of their pages in theirs/ and cannot be sealed' });
    }
  }
  return { issues, notes };
}

export function templateIssues(dir: string): Issue[] {
  return templateReport(dir).issues;
}

function report(dir: string, issues: Issue[]): never {
  const lines = [`template check: refused ${path.resolve(dir)}`, ...issues.map((x) => `- ${x.file}: ${x.item}: ${x.message}`)];
  throw new CliExit(lines.join('\n'), 1);
}

export function checkTemplate(dir: string): void {
  const { issues, notes } = templateReport(dir);
  if (issues.length) report(dir, issues);
  const rt = resolveTemplate(dir);
  console.log(`template ${rt.source.id} passes check.`);
  for (const n of notes) console.log(n);
}

export function sealTemplate(dir: string, options: { by?: string; at?: string } = {}): void {
  const issues = templateIssues(dir);
  if (issues.length) report(dir, issues);
  const abs = path.resolve(dir);
  const rt = resolveTemplate(abs);
  const look = readJson<LookJson>(path.join(abs, LOOK_FILE));
  const by = options.by ?? process.env.USER ?? os.userInfo().username;
  const at = options.at ?? new Date().toISOString();
  const source: LookSource = { ...look.source, frameHash: look.source.materialOnly ? null : frameHash(look.frame), fingerprint: {}, sealed: { by, at } };
  const withSource: LookJson = { ...look, source };
  const fp: Record<string, string> = { [LOOK_FILE]: lookSelfHash(withSource) };
  for (const rel of templateFiles(abs)) {
    if (rel === LOOK_FILE) continue;
    fp[rel] = sha256(fs.readFileSync(path.join(abs, rel)));
  }
  withSource.source.fingerprint = fp;
  fs.writeFileSync(path.join(abs, LOOK_FILE), stableJson(withSource));
  console.log(`sealed template ${rt.source.id}: ${Object.keys(fp).length} files, by ${by} at ${at}.`);
}
