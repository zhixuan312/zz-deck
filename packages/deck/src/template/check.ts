// Checking and sealing a template folder: its schema, its frame, its material, its fonts and its house rules.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PAYLOAD } from '../config.ts';
import { CliExit } from '../fail.ts';
import { readJson, resolveTemplate, sha256, templateFiles, OURS_DIR } from './load.ts';
import {
  COLOR_NAMES, CORNER_NAMES, FORM_MARK, FORM_NUMBERS, FORM_TABLE, FRAME_KEYS, KIND_KEYS, MIN_BODY, PART_NAMES,
  SHELL_BAR_NAMES, SHELL_DOC_NAMES, SHELL_DOOR_NAMES, STACK_NAMES, TEMPLATE_KEYS,
} from './schema.ts';
import { KIND_NAMES } from './types.ts';
import type { FrameJson, MaterialJson, TemplateJson } from './types.ts';

interface Issue { file: string; item: string; message: string }
interface Raw { dir: string; baseDir: string; materialOnly: boolean; template: TemplateJson | null; material: MaterialJson | null; frame: FrameJson | null; frameFile: string }

function existsFile(p: string): boolean { return fs.existsSync(p) && fs.statSync(p).isFile(); }

function readForCheck(dir: string): { raw: Raw; issues: Issue[] } {
  const abs = path.resolve(dir);
  const issues: Issue[] = [];
  let template: TemplateJson | null = null;
  if (!existsFile(path.join(abs, 'template.json'))) issues.push({ file: 'template.json', item: 'file', message: 'the file is missing' });
  else {
    try { template = readJson<TemplateJson>(path.join(abs, 'template.json')); }
    catch (e) { issues.push({ file: 'template.json', item: 'json', message: `cannot be read: ${e instanceof Error ? e.message : String(e)}` }); }
  }
  const materialOnly = template?.materialOnly === true;
  const baseDir = materialOnly ? OURS_DIR : abs;
  let material: MaterialJson | null = null;
  if (!existsFile(path.join(abs, 'material.json'))) issues.push({ file: 'material.json', item: 'file', message: 'the file is missing' });
  else {
    try { material = readJson<MaterialJson>(path.join(abs, 'material.json')); }
    catch (e) { issues.push({ file: 'material.json', item: 'json', message: `cannot be read: ${e instanceof Error ? e.message : String(e)}` }); }
  }
  const frameFile = path.join(baseDir, 'frame.json');
  let frame: FrameJson | null = null;
  if (!existsFile(frameFile)) issues.push({ file: 'frame.json', item: 'file', message: 'the file is missing' });
  else {
    try { frame = readJson<FrameJson>(frameFile); }
    catch (e) { issues.push({ file: 'frame.json', item: 'json', message: `cannot be read: ${e instanceof Error ? e.message : String(e)}` }); }
  }
  return { raw: { dir: abs, baseDir, materialOnly, template, material, frame, frameFile }, issues };
}

function knownLayouts(): Set<string> {
  const ids = new Set<string>(['pair', 'twin']);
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

function walkValues(value: unknown, file: string, dir: string, issues: Issue[]): void {
  walk(value, [], (obj, at) => {
    const keys = Object.keys(obj);
    const isValue = 'value' in obj && keys.every((k) => ['value', 'from', 'page'].includes(k));
    const isBox = Array.isArray(obj.box) && keys.every((k) => ['box', 'from', 'page', 'size', 'text'].includes(k));
    if (isValue || isBox) {
      const from = obj.from;
      if (typeof from !== 'string') { issues.push({ file, item: at || 'value', message: 'the value has no from (read, measured, chosen or ours)' }); return; }
      if (!['read', 'measured', 'chosen', 'ours'].includes(from)) issues.push({ file, item: at || 'value', message: `from "${from}" is not read, measured, chosen or ours` });
      if (from === 'chosen') {
        const page = obj.page;
        if (typeof page !== 'string' || !page.trim()) issues.push({ file, item: at || 'value', message: 'a chosen value names no page of theirs' });
        else if (!existsFile(path.join(dir, 'theirs', page))) issues.push({ file, item: at || 'value', message: `the chosen page "${page}" is not in theirs/` });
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

function checkBox(file: string, item: string, b: unknown, issues: Issue[]): boolean {
  if (!Array.isArray(b) || b.length !== 4 || b.some((n) => typeof n !== 'number' || !Number.isFinite(n))) {
    issues.push({ file, item, message: 'a box must be four numbers [x, y, w, h]' }); return false;
  }
  const [x, y, w, h] = b as number[];
  if (w! < 0 || h! < 0 || x! < 0 || y! < 0 || x! + w! > 1440 || y! + h! > 810) {
    issues.push({ file, item, message: `the box [${x}, ${y}, ${w}, ${h}] is outside the 1440 x 810 canvas` }); return false;
  }
  return true;
}

function checkTemplateJson(t: TemplateJson, raw: Raw, issues: Issue[]): void {
  for (const k of Object.keys(t)) if (!(TEMPLATE_KEYS as readonly string[]).includes(k)) issues.push({ file: 'template.json', item: k, message: `the name "${k}" is not in the schema` });
  if (typeof t.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(t.id)) issues.push({ file: 'template.json', item: 'id', message: 'id must be lower case letters, digits and hyphens' });
  if (typeof t.name !== 'string' || !t.name.trim()) issues.push({ file: 'template.json', item: 'name', message: 'name must be nonempty' });
  if (t.learnedFrom !== null) {
    const lf = t.learnedFrom as unknown as Record<string, unknown>;
    if (!lf || typeof lf !== 'object' || typeof lf.name !== 'string' || !lf.name.trim() || typeof lf.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(lf.sha256)) {
      issues.push({ file: 'template.json', item: 'learnedFrom', message: 'learnedFrom is null or { name, sha256 }' });
    }
  }
  if (typeof t.materialOnly !== 'boolean') issues.push({ file: 'template.json', item: 'materialOnly', message: 'materialOnly must be true or false' });
  if (!t.fingerprint || typeof t.fingerprint !== 'object' || Array.isArray(t.fingerprint)) issues.push({ file: 'template.json', item: 'fingerprint', message: 'fingerprint must be an object of file names and hashes' });
  if (!t.sealed || typeof t.sealed !== 'object' || typeof t.sealed.by !== 'string' || typeof t.sealed.at !== 'string') issues.push({ file: 'template.json', item: 'sealed', message: 'sealed is { by, at }' });
  const fp = t.fingerprint ?? {};
  for (const [file, hash] of Object.entries(fp)) {
    if (file === 'frame.json') continue;
    const actual = path.join(raw.dir, file);
    if (!existsFile(actual) || sha256(fs.readFileSync(actual)) !== hash) issues.push({ file: 'template.json', item: 'fingerprint', message: `the fingerprint of ${file} does not match` });
  }
  if (existsFile(raw.frameFile) && typeof fp['frame.json'] === 'string') {
    if (sha256(fs.readFileSync(raw.frameFile)) !== fp['frame.json']) issues.push({ file: 'frame.json', item: 'hash', message: 'frame.json has changed since it was written (its hash differs from the one recorded)' });
  }
  if (t.sealed?.by?.trim()) {
    const actual = templateFiles(raw.dir).filter((f) => f !== 'template.json');
    for (const f of actual) if (!(f in fp)) issues.push({ file: 'template.json', item: 'fingerprint', message: `the fingerprint does not cover ${f}` });
    for (const f of Object.keys(fp)) if (!actual.includes(f)) issues.push({ file: 'template.json', item: 'fingerprint', message: `the fingerprint names ${f}, which is not in the folder` });
  }
}

function checkMaterial(m: MaterialJson, raw: Raw, issues: Issue[], notes: string[]): void {
  const allowed = ['colors', 'faces', 'stacks', 'parts', 'forms', 'textPairs', 'corners', 'shell', 'logos'];
  for (const k of Object.keys(m as unknown as Record<string, unknown>)) if (!allowed.includes(k)) issues.push({ file: 'material.json', item: k, message: `the name "${k}" is not in the schema` });
  const colors = m.colors ?? {};
  for (const k of Object.keys(colors)) if (!(COLOR_NAMES as readonly string[]).includes(k)) issues.push({ file: 'material.json', item: `colors.${k}`, message: `the name "${k}" is not in the schema` });
  for (const k of COLOR_NAMES) if (!(k in colors)) issues.push({ file: 'material.json', item: `colors.${k}`, message: 'the colour is missing' });
  const colorOf = (name: string): string | undefined => colors[name]?.value;
  for (const [k, v] of Object.entries(colors)) if (v && typeof v.value !== 'string') issues.push({ file: 'material.json', item: `colors.${k}`, message: 'a colour is written as a string' });
  // Faces and their files.
  if (!Array.isArray(m.faces)) issues.push({ file: 'material.json', item: 'faces', message: 'faces must be a list' });
  else {
    for (const [fi, face] of m.faces.entries()) {
      if (!face || typeof face !== 'object') { issues.push({ file: 'material.json', item: `faces.${fi}`, message: 'a face is an object' }); continue; }
      for (const k of Object.keys(face)) if (!['family', 'standIn', 'standsFor', 'weights'].includes(k)) issues.push({ file: 'material.json', item: `faces.${fi}.${k}`, message: `the name "${k}" is not in the schema` });
      const fam = face.family?.value ?? '';
      if (face.standIn?.value === true && !(face.standsFor?.value ?? '').trim()) {
        issues.push({ file: 'fonts/', item: `stand-in face ${fam}`, message: 'a stand-in face must say which face it stands in for (standsFor)' });
      }
      if (!Array.isArray(face.weights) || !face.weights.length) { issues.push({ file: 'material.json', item: `faces.${fi}.weights`, message: 'a face needs at least one weight' }); continue; }
      for (const [wi, w] of face.weights.entries()) {
        for (const k of Object.keys(w)) if (!['weight', 'style', 'file', 'licence'].includes(k)) issues.push({ file: 'material.json', item: `faces.${fi}.weights.${wi}.${k}`, message: `the name "${k}" is not in the schema` });
        const file = w.file?.value ?? '';
        const hasFile = Boolean(file) && existsFile(path.join(raw.baseDir, file));
        if (!hasFile) issues.push({ file: 'material.json', item: `faces.${fi} (${fam} ${w.weight?.value ?? ''})`, message: `the face has no file: ${file || '(none)'}` });
        else if (w.licence?.value) {
          const lic = path.join(raw.baseDir, w.licence.value);
          if (!existsFile(lic) || !fs.readFileSync(lic, 'utf8').trim()) issues.push({ file: file.startsWith('fonts/') ? file : `fonts/${file}`, item: 'licence', message: `the font file has no licence (cannot read ${w.licence.value})` });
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
        if ((w.file?.value ?? '').split('/').pop() === f && w.licence?.value && existsFile(path.join(raw.baseDir, w.licence.value)) && fs.readFileSync(path.join(raw.baseDir, w.licence.value), 'utf8').trim()) licensed = true;
      }
      const sibling = path.join(fontsDir, f + '.license');
      if (existsFile(sibling) && fs.readFileSync(sibling, 'utf8').trim()) licensed = true;
      if (!licensed) issues.push({ file: `fonts/${f}`, item: 'licence', message: 'the font file has no licence' });
    }
  }
  // Stacks, parts, forms, corners, shell, logos.
  for (const k of Object.keys(m.stacks ?? {})) if (!(STACK_NAMES as readonly string[]).includes(k)) issues.push({ file: 'material.json', item: `stacks.${k}`, message: `the name "${k}" is not in the schema` });
  for (const k of STACK_NAMES) if (!m.stacks?.[k]) issues.push({ file: 'material.json', item: `stacks.${k}`, message: 'the stack is missing' });
  for (const k of Object.keys(m.parts ?? {})) if (!(PART_NAMES as readonly string[]).includes(k)) issues.push({ file: 'material.json', item: `parts.${k}`, message: `the name "${k}" is not in the schema` });
  for (const k of PART_NAMES) if (!m.parts || !(k in m.parts)) issues.push({ file: 'material.json', item: `parts.${k}`, message: 'the part is missing' });
  const refColor = (item: string, name: string | undefined): void => { if (name && !(name in colors)) issues.push({ file: 'material.json', item, message: `the colour "${name}" is not named in colors` }); };
  const refStack = (item: string, name: string | undefined): void => { if (name && !(name in (m.stacks ?? {}))) issues.push({ file: 'material.json', item, message: `the stack "${name}" is not named in stacks` }); };
  if (m.parts) {
    refColor('parts.title', m.parts.title?.color?.value); refStack('parts.title', m.parts.title?.face?.value);
    refColor('parts.label', m.parts.label?.color?.value); refStack('parts.label', m.parts.label?.face?.value);
    refColor('parts.keyCard', m.parts.keyCard?.ground?.value); refColor('parts.keyCard', m.parts.keyCard?.ink?.value); refColor('parts.keyCard', m.parts.keyCard?.rule?.value); refColor('parts.keyCard', m.parts.keyCard?.em?.value);
    refColor('parts.tableHead', m.parts.tableHead?.color?.value); refColor('parts.tableHead', m.parts.tableHead?.ground?.value); refColor('parts.tableHead', m.parts.tableHead?.rule?.value);
    refColor('parts.figureMain', m.parts.figureMain?.color?.value); refStack('parts.figureFace', m.parts.figureFace?.value);
    refColor('parts.emphasis', m.parts.emphasis?.color?.value); refColor('parts.mark', m.parts.mark?.color?.value);
  }
  for (const k of Object.keys(m.forms ?? {})) if (!['numbers', 'table', 'sectionMark'].includes(k)) issues.push({ file: 'material.json', item: `forms.${k}`, message: `the name "${k}" is not in the schema` });
  if (m.forms) {
    if (!(FORM_NUMBERS as readonly string[]).includes(m.forms.numbers?.value)) issues.push({ file: 'material.json', item: 'forms.numbers', message: `the value "${m.forms.numbers?.value}" is not in the schema (rules, tiles, ledger or strip)` });
    if (!(FORM_TABLE as readonly string[]).includes(m.forms.table?.value)) issues.push({ file: 'material.json', item: 'forms.table', message: `the value "${m.forms.table?.value}" is not in the schema (rules, fill, grid or zebra)` });
    if (!(FORM_MARK as readonly string[]).includes(m.forms.sectionMark?.value)) issues.push({ file: 'material.json', item: 'forms.sectionMark', message: `the value "${m.forms.sectionMark?.value}" is not in the schema (bar or rule)` });
  } else issues.push({ file: 'material.json', item: 'forms', message: 'forms is missing' });
  for (const k of Object.keys(m.corners ?? {})) if (!(CORNER_NAMES as readonly string[]).includes(k)) issues.push({ file: 'material.json', item: `corners.${k}`, message: `the name "${k}" is not in the schema` });
  for (const k of CORNER_NAMES) if (!m.corners?.[k]) issues.push({ file: 'material.json', item: `corners.${k}`, message: 'the corner is missing' });
  for (const [part, names] of [['bar', SHELL_BAR_NAMES], ['door', SHELL_DOOR_NAMES], ['doc', SHELL_DOC_NAMES]] as const) {
    const shell = (m.shell as unknown as Record<string, Record<string, unknown>> | undefined)?.[part] ?? {};
    for (const k of Object.keys(shell)) if (!(names as readonly string[]).includes(k)) issues.push({ file: 'material.json', item: `shell.${part}.${k}`, message: `the name "${k}" is not in the schema` });
    for (const k of names) if (!(k in shell)) issues.push({ file: 'material.json', item: `shell.${part}.${k}`, message: 'the shell name is missing' });
  }
  for (const [side, logo] of Object.entries(m.logos ?? {})) {
    if (!['light', 'dark'].includes(side)) { issues.push({ file: 'material.json', item: `logos.${side}`, message: `the name "${side}" is not in the schema` }); continue; }
    const val = logo?.value as unknown as Record<string, unknown> | undefined;
    if (!val || !['none', 'img', 'svg', 'text'].includes(String(val.kind))) { issues.push({ file: 'material.json', item: `logos.${side}`, message: 'a logo is none, img, svg or text' }); continue; }
    if (val.kind === 'img' || val.kind === 'svg') {
      const f = path.join(raw.dir, String(val.file ?? ''));
      if (!existsFile(f)) issues.push({ file: 'material.json', item: `logos.${side}`, message: `the logo file ${String(val.file ?? '(none)')} does not exist` });
    }
  }
  // Text pairs: each kind's title, body and footer, with the words' colour and their ground.
  const pairs: { kind: string; part: string; pair: { color?: { value?: string; from?: string }; ground?: { value?: string; from?: string }; from?: string; page?: string } }[] = [];
  const tp = m.textPairs as unknown as Record<string, Record<string, { color?: { value?: string; from?: string }; ground?: { value?: string; from?: string }; from?: string; page?: string }>> | undefined;
  for (const k of Object.keys(tp ?? {})) if (!(KIND_NAMES as readonly string[]).includes(k)) issues.push({ file: 'material.json', item: `textPairs.${k}`, message: `the name "${k}" is not in the schema` });
  for (const kindName of KIND_NAMES) {
    const k = tp?.[kindName];
    if (!k) { issues.push({ file: 'material.json', item: `textPairs.${kindName}`, message: 'the text pairs for this kind are missing' }); continue; }
    for (const key of Object.keys(k)) if (!['title', 'body', 'footer'].includes(key)) issues.push({ file: 'material.json', item: `textPairs.${kindName}.${key}`, message: `the name "${key}" is not in the schema` });
    for (const part of ['title', 'body', 'footer']) {
      const pair = k[part];
      if (!pair) { issues.push({ file: 'material.json', item: `textPairs.${kindName}.${part}`, message: 'the pair is missing' }); continue; }
      for (const key of Object.keys(pair)) if (!['color', 'ground', 'from', 'page'].includes(key)) issues.push({ file: 'material.json', item: `textPairs.${kindName}.${part}.${key}`, message: `the name "${key}" is not in the schema` });
      refColor(`textPairs.${kindName}.${part}`, pair.color?.value); refColor(`textPairs.${kindName}.${part}`, pair.ground?.value);
      if (!pair.color?.value || !(pair.color.value in colors)) issues.push({ file: 'material.json', item: `textPairs.${kindName}.${part}`, message: 'the pair needs a colour named in colors' });
      if (!pair.ground?.value || !(pair.ground.value in colors)) issues.push({ file: 'material.json', item: `textPairs.${kindName}.${part}`, message: 'the pair needs a ground named in colors' });
      if (!['read', 'measured', 'chosen', 'ours'].includes(String(pair.from))) issues.push({ file: 'material.json', item: `textPairs.${kindName}.${part}`, message: 'the pair has no from (read, measured, chosen or ours)' });
      if (pair.from === 'chosen' && (!pair.page?.trim() || !existsFile(path.join(raw.dir, 'theirs', pair.page)))) issues.push({ file: 'material.json', item: `textPairs.${kindName}.${part}`, message: 'a chosen pair names no page of theirs' });
      pairs.push({ kind: kindName, part, pair });
    }
  }
  // Contrast. Our standard refuses only our or chosen pairs; a read or measured pair under it is a note.
  for (const { kind: kName, part: partName, pair } of pairs) {
    const fg = pair.color?.value ? colorOf(pair.color.value) : undefined, bg = pair.ground?.value ? colorOf(pair.ground.value) : undefined;
    if (!fg || !bg) continue;
    const c = contrast(fg, bg);
    if (c === null) continue;
    const frameKind = raw.frame?.kinds?.[kName as keyof FrameJson['kinds']];
    const min = partName === 'title' && (frameKind?.title?.size?.value ?? 0) >= 60 ? 3 : 4.5;
    if (c + 1e-9 >= min) continue;
    const theirs = (pair.from === 'read' || pair.from === 'measured')
      && (pair.color?.from === 'read' || pair.color?.from === 'measured')
      && (pair.ground?.from === 'read' || pair.ground?.from === 'measured');
    const text = `textPairs.${kName}.${partName}: ${c.toFixed(2)}:1 is below ${min}:1`;
    if (theirs) notes.push(`note material.json: ${text} (a read pair; a person decides)`);
    else issues.push({ file: 'material.json', item: `textPairs.${kName}.${partName}`, message: `${c.toFixed(2)}:1 is below ${min}:1` });
  }
  const f = raw.frame;
  if (f?.kinds) {
    const name = (role: string, color: string | undefined, bg: string | undefined, min: number): void => {
      if (!color || !bg) return;
      const fg = colorOf(color), back = colorOf(bg);
      if (!fg || !back) return;
      const c = contrast(fg, back);
      if (c !== null && c + 1e-9 < min) issues.push({ file: 'material.json', item: `contrast ${role} on ${bg}`, message: `${c.toFixed(2)}:1 is below ${min}:1` });
    };
    name('key card', m.parts?.keyCard?.ink?.value, m.parts?.keyCard?.ground?.value, 4.5);
    if (m.parts?.tableHead?.ground?.value && m.parts.tableHead.ground.value !== 'transparent') name('table head', m.parts.tableHead.color?.value, m.parts.tableHead.ground?.value, 4.5);
  }
  const sh = m.shell;
  if (sh) {
    const rawPair = (role: string, fg: string | undefined, bg: string | undefined, min = 4.5): void => {
      if (!fg || !bg) return;
      const c = contrast(fg, bg);
      if (c !== null && c + 1e-9 < min) issues.push({ file: 'material.json', item: `contrast ${role}`, message: `${c.toFixed(2)}:1 is below ${min}:1` });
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
  for (const k of Object.keys(fileFrame as unknown as Record<string, unknown>)) if (!(FRAME_KEYS as readonly string[]).includes(k)) issues.push({ file: 'frame.json', item: k, message: `the name "${k}" is not in the schema` });
  if (!Array.isArray(fileFrame.canvas) || fileFrame.canvas[0] !== 1440 || fileFrame.canvas[1] !== 810) issues.push({ file: 'frame.json', item: 'canvas', message: 'canvas must be [1440, 810]' });
  const kinds = fileFrame.kinds ?? ({} as FrameJson['kinds']);
  for (const k of Object.keys(kinds)) if (!(KIND_NAMES as readonly string[]).includes(k)) issues.push({ file: 'frame.json', item: `kinds.${k}`, message: `the name "${k}" is not in the schema` });
  const colors = raw.material?.colors ?? {};
  for (const kindName of KIND_NAMES) {
    const k = kinds[kindName];
    if (!k) { issues.push({ file: 'frame.json', item: `kinds.${kindName}`, message: 'the kind is missing' }); continue; }
    for (const key of Object.keys(k)) if (!(KIND_KEYS as readonly string[]).includes(key)) issues.push({ file: 'frame.json', item: `${kindName}.${key}`, message: `the name "${key}" is not in the schema` });
    if (!(k.ground?.value in colors)) issues.push({ file: 'frame.json', item: `${kindName}.ground`, message: `the colour "${k.ground?.value}" is not named in material.json` });
    if (k.title) { checkBox('frame.json', `${kindName}.title`, k.title.box, issues); if (typeof k.title.size?.value !== 'number') issues.push({ file: 'frame.json', item: `${kindName}.title.size`, message: 'a title needs its size in canvas pixels' }); }
    else issues.push({ file: 'frame.json', item: `${kindName}.title`, message: 'the title is missing' });
    if (k.body) {
      const ok = checkBox('frame.json', `${kindName}.body`, k.body.box, issues);
      const [, , w, h] = k.body.box ?? [0, 0, 0, 0];
      if (ok && (w! < MIN_BODY.width || h! < MIN_BODY.height)) issues.push({ file: 'frame.json', item: `${kindName}.body`, message: `the body box is smaller than the smallest box the engine's layouts need (${MIN_BODY.width} x ${MIN_BODY.height})` });
    } else issues.push({ file: 'frame.json', item: `${kindName}.body`, message: 'the body box is missing' });
    for (const [key, value] of [['page', k.page], ['source', k.source], ['label', k.label], ['titleMark', k.titleMark]] as const) {
      if (value === null && key === 'titleMark') continue;
      if (!value) { issues.push({ file: 'frame.json', item: `${kindName}.${key}`, message: 'the box is missing' }); continue; }
      checkBox('frame.json', `${kindName}.${key}`, (value as { box?: unknown }).box, issues);
    }
    (k.logos ?? []).forEach((b, i) => checkBox('frame.json', `${kindName}.logos.${i}`, b.box, issues));
    (k.shapes ?? []).forEach((s, i) => {
      checkBox('frame.json', `${kindName}.shapes.${i}`, s.rect?.box, issues);
      if (!(s.fill?.value in colors)) issues.push({ file: 'frame.json', item: `${kindName}.shapes.${i}.fill`, message: `the colour "${s.fill?.value}" is not named in material.json` });
    });
    (k.pictures ?? []).forEach((p, i) => {
      checkBox('frame.json', `${kindName}.pictures.${i}`, p.box?.box, issues);
      if (!p.file?.value || !existsFile(path.join(raw.dir, p.file.value))) issues.push({ file: 'frame.json', item: `${kindName}.pictures.${i}`, message: `the picture ${p.file?.value ?? '(none)'} does not exist` });
    });
  }
  for (const [li, layout] of (fileFrame.layouts ?? []).entries()) {
    const name = layout.name?.value;
    if (name !== 'pair' && name !== 'twin') issues.push({ file: 'frame.json', item: `layouts.${li}.name`, message: `the layout "${name}" is not one the engine has (pair, twin)` });
    for (const [k, v] of Object.entries(layout)) if (k !== 'name') checkBox('frame.json', `layouts.${li}.${k}`, (v as { box?: unknown }).box, issues);
  }
  if (!Array.isArray(fileFrame.not_drawn) || fileFrame.not_drawn.some((x) => typeof x !== 'string')) issues.push({ file: 'frame.json', item: 'not_drawn', message: 'not_drawn is a list of words' });
}

function checkHouse(text: string, raw: Raw, issues: Issue[]): void {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > 10) issues.push({ file: 'house.md', item: 'lines', message: `house.md has ${lines.length} lines; at most ten are allowed` });
  const layouts = knownLayouts();
  const theirs = raw.template?.learnedFrom ? new Set(templateFiles(path.join(raw.dir, 'theirs'))) : null;
  for (const [i, line] of lines.entries()) {
    const m = /^- (.+?) \| (.+?) \| (.+)$/.exec(line);
    if (!m) continue;
    const [, page, layout] = m;
    if (!layout!.startsWith('replaced') && layout !== '*' && !layouts.has(layout!)) {
      issues.push({ file: 'house.md', item: 'layout', message: `line ${i + 1} names the layout "${layout}", which the engine does not have` });
    }
    if (theirs && page !== 'ours' && !theirs.has(page!)) issues.push({ file: 'house.md', item: 'page', message: `line ${i + 1} names the page "${page}", which is not in theirs/` });
  }
}

export function templateReport(dir: string): { issues: Issue[]; notes: string[] } {
  const notes: string[] = [];
  const { raw, issues } = readForCheck(dir);
  if (raw.template) checkTemplateJson(raw.template, raw, issues);
  if (raw.material) {
    checkMaterial(raw.material, raw, issues, notes);
    walkValues(raw.material, 'material.json', raw.dir, issues);
  }
  if (raw.frame) {
    checkFrame(raw.frame, raw, issues);
    if (!raw.materialOnly) walkValues(raw.frame, 'frame.json', raw.dir, issues);
  }
  if (!existsFile(path.join(raw.dir, 'house.md'))) issues.push({ file: 'house.md', item: 'file', message: 'the file is missing' });
  else checkHouse(fs.readFileSync(path.join(raw.dir, 'house.md'), 'utf8'), raw, issues);
  if (raw.template?.learnedFrom) {
    const dirTheirs = path.join(raw.dir, 'theirs');
    const pics = templateFiles(dirTheirs).filter((f) => /\.(png|jpe?g|webp|svg|gif)$/i.test(f));
    if (!pics.length) issues.push({ file: 'theirs/', item: 'pictures', message: 'a template learned from a file has no pictures of their pages in theirs/ and cannot be sealed' });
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
  console.log(`template ${rt.template.id} passes check.`);
  for (const n of notes) console.log(n);
}

export function sealTemplate(dir: string, options: { by?: string; at?: string } = {}): void {
  const issues = templateIssues(dir);
  if (issues.length) report(dir, issues);
  const abs = path.resolve(dir);
  const rt = resolveTemplate(abs);
  const by = options.by ?? process.env.USER ?? os.userInfo().username;
  const at = options.at ?? new Date().toISOString();
  const next: TemplateJson = { ...rt.template, fingerprint: {}, sealed: { by, at } };
  const fp: Record<string, string> = {};
  for (const rel of templateFiles(abs)) {
    if (rel === 'template.json') continue;
    fp[rel] = sha256(fs.readFileSync(path.join(abs, rel)));
  }
  next.fingerprint = fp;
  fs.writeFileSync(path.join(abs, 'template.json'), JSON.stringify(next, null, 2) + '\n');
  console.log(`sealed template ${rt.template.id}: ${Object.keys(fp).length} files, by ${by} at ${at}.`);
}
