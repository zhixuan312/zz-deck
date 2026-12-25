// Reading a look folder: its one look.json, the files it points at, and canonical hashes.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PAYLOAD } from '../config.ts';
import type { FrameJson, LookJson, ResolvedTemplate } from './types.ts';

export const OURS_DIR = path.join(PAYLOAD, 'templates', 'general');
export const TEMPLATES_DIR = path.join(PAYLOAD, 'templates');
export const LOOK_FILE = 'look.json';

export function sha256(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) out[k] = sortDeep((value as Record<string, unknown>)[k]);
    return out;
  }
  return value;
}

export function stableJson(value: unknown): string {
  return JSON.stringify(sortDeep(value), null, 2) + '\n';
}

export function frameHash(frame: FrameJson | null): string | null {
  return frame === null ? null : sha256(JSON.stringify(sortDeep(frame)));
}

export function templateFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) return [e.name];
    return e.isDirectory() ? templateFiles(p).map((f) => path.join(e.name, f)) : [e.name];
  }).map((f) => f.split(path.sep).join('/')).sort();
}

/** A path inside root: no absolute path, no .. segment, no NUL, and no symlink leading outside root. */
export function resolveInside(root: string, rel: string): string | null {
  if (!rel || rel.includes('\0')) return null;
  const norm = rel.replace(/\\/g, '/');
  if (norm.startsWith('/') || /^[A-Za-z]:/.test(norm)) return null;
  if (norm.split('/').some((p) => p === '..' || p === '.' || p === '')) return null;
  const absRoot = path.resolve(root), target = path.resolve(absRoot, norm);
  if (target !== absRoot && !target.startsWith(absRoot + path.sep)) return null;
  try {
    const realRoot = fs.realpathSync(absRoot);
    const real = fs.realpathSync(target);
    if (real !== realRoot && !real.startsWith(realRoot + path.sep)) return null;
  } catch { /* a missing file is reported as missing by the caller */ }
  return target;
}

export function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

export function readLook(dir: string): LookJson {
  return readJson<LookJson>(path.join(dir, LOOK_FILE));
}

/** The hash of look.json with its seal fields empty: the fingerprint a seal records for look.json itself. */
export function lookSelfHash(look: LookJson): string {
  const copy: LookJson = { ...look, source: { ...look.source, fingerprint: {}, sealed: { by: '', at: '' } } };
  return sha256(stableJson(copy));
}

export function resolveTemplate(dir: string, fallback = OURS_DIR): ResolvedTemplate {
  const abs = path.resolve(dir);
  const look = readLook(abs);
  const materialOnly = look.source.materialOnly === true;
  const baseDir = materialOnly ? fallback : abs;
  const frame = materialOnly ? readLook(fallback).frame : look.frame;
  if (!frame) throw new Error(`The look in ${abs} has no frame.`);
  return { dir: abs, baseDir, materialOnly, source: look.source, frame, material: look.material, house: look.house, ...(look.structure ? { structure: look.structure } : {}) };
}

export function fontPath(rt: ResolvedTemplate, file: string): string {
  const p = resolveInside(rt.baseDir, file);
  if (!p) throw new Error(`The look names the font file "${file}", which is outside its folder.`);
  return p;
}

export function templateLogoPath(rt: ResolvedTemplate, file: string): string {
  const p = resolveInside(rt.dir, file);
  if (!p) throw new Error(`The look names the picture "${file}", which is outside its folder.`);
  return p;
}
