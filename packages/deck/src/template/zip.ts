// A small, bounded ZIP reader for their PowerPoint file: entry names never become output paths, and every size has a cap.
import zlib from 'node:zlib';

export class ZipRefusal extends Error {}

const MAX_ENTRIES = 1000;
const MAX_ENTRY = 32 * 1024 * 1024;
const MAX_TOTAL = 96 * 1024 * 1024;
const MAX_RATIO = 100;

export interface ZipEntry { name: string; data: Buffer }

function safeName(name: string): void {
  if (!name || name.includes('\0')) throw new ZipRefusal('a zip entry has an empty or invalid name');
  if (name.startsWith('/') || /^[A-Za-z]:/.test(name) || name.includes('\\')) throw new ZipRefusal(`the zip entry "${name}" is not a safe relative path`);
  const parts = name.split('/');
  if (parts.some((p) => p === '..' || p === '.' || p === '')) throw new ZipRefusal(`the zip entry "${name}" is not a safe relative path`);
}

export function readZip(buf: Buffer): { entries: Map<string, Buffer>; names: string[] } {
  if (buf.length < 22) throw new ZipRefusal('the file is not a zip archive');
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ZipRefusal('the file is not a zip archive');
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOff = buf.readUInt32LE(eocd + 16);
  if (count > MAX_ENTRIES) throw new ZipRefusal(`the zip has ${count} entries, more than the ${MAX_ENTRIES} allowed`);
  if (cdOff + cdSize > buf.length) throw new ZipRefusal('the zip central directory lies outside the file');
  const entries = new Map<string, Buffer>();
  const names: string[] = [];
  const meta: { name: string; method: number; compSize: number; rawSize: number; localOff: number }[] = [];
  let total = 0, pos = cdOff;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) throw new ZipRefusal('the zip central directory is corrupt');
    const flags = buf.readUInt16LE(pos + 8);
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const rawSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOff = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString(flags & 0x800 ? 'utf8' : 'latin1');
    safeName(name);
    pos += 46 + nameLen + extraLen + commentLen;
    if (rawSize > MAX_ENTRY) throw new ZipRefusal(`the zip entry "${name}" is larger than the ${MAX_ENTRY} bytes allowed`);
    if (compSize > MAX_ENTRY * 2) throw new ZipRefusal(`the zip entry "${name}" is larger than the allowed size`);
    if (rawSize > 0 && compSize === 0) throw new ZipRefusal(`the zip entry "${name}" has no compressed data`);
    if (compSize > 0 && rawSize / compSize > MAX_RATIO) throw new ZipRefusal(`the zip entry "${name}" has a compression ratio over ${MAX_RATIO}:1`);
    total += rawSize;
    if (total > MAX_TOTAL) throw new ZipRefusal(`the zip expands past the ${MAX_TOTAL} byte total allowed`);
    meta.push({ name, method, compSize, rawSize, localOff });
  }
  for (const m of meta) {
    if (m.localOff + 30 > buf.length || buf.readUInt32LE(m.localOff) !== 0x04034b50) throw new ZipRefusal(`the zip entry "${m.name}" has no local header`);
    const lNameLen = buf.readUInt16LE(m.localOff + 26), lExtraLen = buf.readUInt16LE(m.localOff + 28);
    const start = m.localOff + 30 + lNameLen + lExtraLen;
    if (start + m.compSize > buf.length) throw new ZipRefusal(`the zip entry "${m.name}" runs past the end of the file`);
    const raw = buf.subarray(start, start + m.compSize);
    let data: Buffer;
    if (m.method === 0) data = Buffer.from(raw);
    else if (m.method === 8) {
      try { data = zlib.inflateRawSync(raw, { maxOutputLength: MAX_ENTRY }); }
      catch { throw new ZipRefusal(`the zip entry "${m.name}" could not be expanded within the allowed size`); }
    } else throw new ZipRefusal(`the zip entry "${m.name}" uses compression method ${m.method}, which is not supported`);
    if (data.length !== m.rawSize) throw new ZipRefusal(`the zip entry "${m.name}" does not match its recorded size`);
    entries.set(m.name, data);
    names.push(m.name);
  }
  return { entries, names };
}
