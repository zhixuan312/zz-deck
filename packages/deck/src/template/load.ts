// Reading a template folder: its schema files, the files they point at, and the hash of every file.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PAYLOAD } from '../config.ts';
import type { FrameJson, MaterialJson, ResolvedTemplate, TemplateJson } from './types.ts';

export const OURS_DIR = path.join(PAYLOAD, 'templates', 'ours');
export const TEMPLATES_DIR = path.join(PAYLOAD, 'templates');

export function sha256(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function templateFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? templateFiles(p).map((f) => path.join(e.name, f)) : [e.name];
  }).map((f) => f.split(path.sep).join('/')).sort();
}

export function fingerprint(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rel of templateFiles(dir)) {
    if (rel === 'template.json') continue;
    out[rel] = sha256(fs.readFileSync(path.join(dir, rel)));
  }
  return out;
}

export function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

export function resolveTemplate(dir: string, fallback = OURS_DIR): ResolvedTemplate {
  const abs = path.resolve(dir);
  const template = readJson<TemplateJson>(path.join(abs, 'template.json'));
  const materialOnly = template.materialOnly === true;
  const baseDir = materialOnly ? fallback : abs;
  const frame = readJson<FrameJson>(path.join(baseDir, 'frame.json'));
  const material = readJson<MaterialJson>(path.join(abs, 'material.json'));
  const house = fs.existsSync(path.join(abs, 'house.md')) ? fs.readFileSync(path.join(abs, 'house.md'), 'utf8') : '';
  return { dir: abs, baseDir, materialOnly, template, frame, material, house };
}

export function fontPath(rt: ResolvedTemplate, file: string): string {
  return path.join(rt.baseDir, file);
}

export function templateLogoPath(rt: ResolvedTemplate, file: string): string {
  return path.join(rt.dir, file);
}
