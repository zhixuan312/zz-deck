// The metadata the package build writes into payload/meta.json: the same tables 2.5.1 baked into assemble.py.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PAYLOAD = path.join(PACKAGE_ROOT, 'payload');

export interface DraftWords { source: string; lq: string; rq: string; start: string; end: string }
export interface Meta {
  version: string;
  products: string[];
  figures: string[];
  figureLayout: Record<string, string>;
  layoutFigure: Record<string, string>;
  draftWords: Record<string, DraftWords>;
  stories: Record<string, string[]>;
}

let cached: Meta | null = null;
export function meta(): Meta {
  if (!cached) cached = JSON.parse(fs.readFileSync(path.join(PAYLOAD, 'meta.json'), 'utf8')) as Meta;
  return cached;
}
