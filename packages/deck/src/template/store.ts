// The templates kept on this computer: ~/.zz-deck/templates/<name>/ and ~/.zz-deck/default,
// which look a deck wears, and the one command that keeps a sealed look and makes it the default.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fail } from '../fail.ts';
import { templateReport } from './check.ts';
import { LOOK_FILE, OURS_DIR, readJson, readLook, resolveTemplate } from './load.ts';
import { terminalText } from './writers.ts';
import { hasStructure, structureLine } from './structure.ts';
import type { LookJson } from './types.ts';

const NAME_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const RESERVED = 'ours';

export function deckHomeDir(): string {
  return path.resolve(process.env.DECK_HOME || path.join(os.homedir(), '.zz-deck'));
}
export function templatesRoot(): string {
  return path.join(deckHomeDir(), 'templates');
}
export function defaultFilePath(): string {
  return path.join(deckHomeDir(), 'default');
}

/** A name safe to use as one path segment: lower-case letters, digits and hyphens, at most 40, never "ours". */
export function validTemplateName(name: string): boolean {
  return NAME_RE.test(name) && name !== RESERVED;
}

/** A name made from a look's own name: lower-cased, runs outside letters and digits turned into hyphens, cut to 40. */
export function nameFromLook(raw: string): string | null {
  let s = String(raw).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  s = s.slice(0, 40).replace(/-+$/g, '');
  return validTemplateName(s) ? s : null;
}

type DefaultRead = { kind: 'none' } | { kind: 'ok'; name: string } | { kind: 'bad'; reason: string };

function readDefault(): DefaultRead {
  const f = defaultFilePath();
  let st;
  try { st = fs.statSync(f); }
  catch (e) {
    if (e && typeof e === 'object' && (e as NodeJS.ErrnoException).code === 'ENOENT') return { kind: 'none' };
    return { kind: 'bad', reason: `it cannot be read: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (st.isDirectory()) return { kind: 'bad', reason: 'it is a folder' };
  let text: string;
  try { text = fs.readFileSync(f, 'utf8'); }
  catch (e) { return { kind: 'bad', reason: `it cannot be read: ${e instanceof Error ? e.message : String(e)}` }; }
  const name = text.replace(/\r?\n$/, '').trim();
  if (!name) return { kind: 'bad', reason: 'it is blank' };
  return { kind: 'ok', name };
}

function defaultFileFailure(reason: string): string {
  return `The default template file ${defaultFilePath()} cannot be used: ${oneLine(reason)}. Learn it again (npx zz-deck template read <file> --out <folder>, then npx zz-deck template use <folder>), or stop using it with: npx zz-deck template use ours.`;
}

function writeDefault(name: string): void {
  fs.mkdirSync(deckHomeDir(), { recursive: true });
  const tmp = path.join(deckHomeDir(), `.default-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
  fs.writeFileSync(tmp, name + '\n', 'utf8');
  // A folder can sit at the default path by mistake; clear it so the rename holds and every way on the failure line works.
  try {
    if (fs.lstatSync(defaultFilePath()).isDirectory()) fs.rmSync(defaultFilePath(), { recursive: true, force: true });
  } catch { /* missing, or a file the rename replaces */ }
  fs.renameSync(tmp, defaultFilePath());
}

// Whether the process named in a copy folder's tag is still running. ESRCH means it is gone; any other answer
// (including EPERM) means it may be alive, so the folder is left alone.
function processAlive(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; }
  catch (e) { return (e as NodeJS.ErrnoException)?.code !== 'ESRCH'; }
}

// A stopped template use may leave the old kept copy under .<name>.old-* while <name> is missing. Put it back before
// any command reads the kept templates, and clear leftover copy folders, but only when the process that made the
// folder is no longer running: a live template use in another thread still owns its copy.
function recoverOrphans(): void {
  const root = templatesRoot();
  if (!fs.existsSync(root)) return;
  let entries: string[];
  try { entries = fs.readdirSync(root).sort(); } catch { return; }
  for (const entry of entries) {
    const m = /^\.([a-z0-9][a-z0-9-]{0,39})\.(new|old)-(\d+)-([0-9a-f]{8})$/.exec(entry);
    if (!m) continue;
    const name = m[1]!, kind = m[2]!, pid = Number(m[3]);
    if (!validTemplateName(name)) continue;
    if (processAlive(pid)) continue;
    const pathName = path.join(root, entry);
    const dest = path.join(root, name);
    try {
      if (kind === 'new') fs.rmSync(pathName, { recursive: true, force: true });
      else if (!fs.existsSync(dest)) fs.renameSync(pathName, dest);
      else fs.rmSync(pathName, { recursive: true, force: true });
    } catch { /* another command may be using it; leave it for next time */ }
  }
}

function keptDirs(): string[] {
  const root = templatesRoot();
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && validTemplateName(e.name))
    .map((e) => e.name)
    .sort();
}

function isFolder(arg: string): boolean {
  if (arg.includes('/') || arg.includes('\\')) return true;
  try { return fs.existsSync(arg) && fs.statSync(arg).isDirectory(); } catch { return false; }
}

export interface LookChoice {
  dir: string;
  origin: 'given' | 'default' | 'ours';
  /** The kept template's name, when the default of this computer chose it. */
  name?: string;
  /** What was given on the command line, for the line naming where the look came from. */
  label?: string;
  /** The look's own id, when its folder can be read. */
  id: string;
}

function lookId(dir: string): string {
  try { return readLook(dir).source.id; } catch { return ''; }
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function defaultFailure(name: string, reason: string): string {
  return `The default template "${name}" cannot be used: ${oneLine(reason)}. Learn it again (npx zz-deck template read <file> --out <folder>, then npx zz-deck template use <folder> --name ${name}), or stop using it with: npx zz-deck template use ours.`;
}

/** The one rule for which look a deck wears: the one given, else the default of this computer, else our own look. */
export function chooseLook(given?: string): LookChoice {
  recoverOrphans();
  if (given !== undefined) {
    if (given === RESERVED) return { dir: OURS_DIR, origin: 'given', label: RESERVED, id: lookId(OURS_DIR) };
    if (!isFolder(given) && validTemplateName(given)) {
      const kept = path.join(templatesRoot(), given);
      try {
        if (fs.existsSync(kept) && fs.statSync(kept).isDirectory()) return { dir: kept, origin: 'given', label: given, id: lookId(kept) };
      } catch { /* fall through to the folder the command named */ }
    }
    return { dir: given, origin: 'given', label: given, id: lookId(given) };
  }
  const def = readDefault();
  if (def.kind === 'bad') fail(defaultFileFailure(def.reason));
  if (def.kind === 'none') return { dir: OURS_DIR, origin: 'ours', id: lookId(OURS_DIR) };
  const name = def.name;
  if (!validTemplateName(name)) fail(defaultFailure(name, `the name in ${defaultFilePath()} is not a valid template name`));
  const dir = path.join(templatesRoot(), name);
  let st;
  try { st = fs.statSync(dir); } catch { st = null; }
  if (!st || !st.isDirectory()) fail(defaultFailure(name, `its folder ${dir} is missing`));
  let report: { issues: { file: string; item: string; message: string }[] };
  try { report = templateReport(dir); }
  catch (e) { fail(defaultFailure(name, e instanceof Error ? e.message : String(e))); }
  if (report.issues.length) {
    fail(defaultFailure(name, `template check refused it: ${report.issues.map((x) => `${x.file}: ${x.item}: ${x.message}`).join('; ')}`));
  }
  let look: LookJson;
  try { look = readLook(dir); } catch (e) { fail(defaultFailure(name, e instanceof Error ? e.message : String(e))); }
  if (!look.source?.sealed?.by?.trim() || !look.source?.sealed?.at?.trim()) fail(defaultFailure(name, 'it is not sealed'));
  let id: string;
  try { id = resolveTemplate(dir).source.id; }
  catch (e) { fail(defaultFailure(name, e instanceof Error ? e.message : String(e))); }
  return { dir, origin: 'default', name, id };
}

/** The one line `deck build` and `deck start` print naming the look and where it came from. */
export function lookLine(choice: LookChoice): string {
  if (choice.origin === 'default') return `Look: ${choice.id} (default: ${choice.name}).`;
  if (choice.origin === 'ours') return `Look: ${choice.id} (ours).`;
  return `Look: ${choice.id} (given: ${choice.label ?? choice.dir}).`;
}

export function listTemplates(): void {
  recoverOrphans();
  const root = templatesRoot();
  const read = readDefault();
  if (read.kind === 'bad') fail(defaultFileFailure(read.reason));
  const def = read.kind === 'ok' ? read.name : null;
  const kept = keptDirs();
  if (def === null) console.log(terminalText('Default template: ours (our own look).'));
  else {
    const defDir = path.join(root, def);
    const there = kept.includes(def);
    console.log(terminalText(`Default template: ${def}${there ? ` (kept in ${defDir}).` : ` (missing from ${defDir}).`}`));
  }
  if (!kept.length) {
    console.log(terminalText(`No templates are kept in ${root}.`));
    return;
  }
  console.log(terminalText(`Kept templates in ${root}:`));
  for (const name of kept) {
    const dir = path.join(root, name);
    let holds = '';
    try { const s = readLook(dir).structure; if (hasStructure(s)) holds = `  [structure: ${structureLine(s)}]`; } catch { /* a damaged look is named when it is used */ }
    console.log(terminalText(`  ${name}${name === def ? '  (default)' : ''}  ${dir}${holds}`));
  }
}

function copyTemplate(src: string, name: string): string {
  recoverOrphans();
  const root = templatesRoot();
  fs.mkdirSync(root, { recursive: true });
  const tag = `${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  const tmp = path.join(root, `.${name}.new-${tag}`);
  const dest = path.join(root, name);
  const backup = path.join(root, `.${name}.old-${tag}`);
  let hadOld = false;
  try {
    fs.cpSync(src, tmp, { recursive: true, dereference: false, errorOnExist: false, force: true });
    try { fs.lstatSync(dest); hadOld = true; } catch { hadOld = false; }
    if (hadOld) fs.renameSync(dest, backup);
    try { fs.renameSync(tmp, dest); }
    catch (e) {
      if (hadOld) { try { fs.renameSync(backup, dest); } catch { /* leave the backup beside it */ } }
      throw e;
    }
    if (hadOld) fs.rmSync(backup, { recursive: true, force: true });
    return dest;
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* moved already */ }
  }
}

export function useTemplate(target: string, nameOption?: string): void {
  recoverOrphans();
  if (target === RESERVED) {
    if (nameOption !== undefined) fail('--name cannot be used with ours: it clears the default and keeps every kept template.');
    // A folder can sit at the default path by mistake; remove it too so this way on from the failure line works.
    fs.rmSync(defaultFilePath(), { recursive: true, force: true });
    console.log(terminalText('Default template: ours (our own look).'));
    return;
  }
  if (isFolder(target)) {
    const abs = path.resolve(target);
    let st;
    try { st = fs.statSync(abs); } catch { st = null; }
    if (!st || !st.isDirectory()) {
      fail(`Cannot use ${target}: it is not a folder. Give a sealed template folder, a kept template's name, or ours.`);
    }
    const { issues } = templateReport(abs);
    let look: LookJson | null = null;
    try { look = readJson<LookJson>(path.join(abs, LOOK_FILE)); } catch { /* templateReport names the fault */ }
    const sealed = Boolean(look?.source?.sealed?.by?.trim() && look?.source?.sealed?.at?.trim());
    if (issues.length) {
      const changed = issues.every((x) => x.item === 'source.fingerprint' || (x.item === 'source.frameHash' && /changed since/.test(x.message)));
      if (sealed && changed) {
        fail(`The template ${abs} changed after its seal: ${issues.map((x) => `${x.file}: ${x.item}: ${x.message}`).join('; ')}. Check and seal it again: npx zz-deck template seal ${abs}`);
      }
      fail(`template check refused ${abs}:\n${issues.map((x) => `- ${x.file}: ${x.item}: ${x.message}`).join('\n')}\nFix each fault, then run: npx zz-deck template check ${abs}`);
    }
    if (!sealed) fail(`The template ${abs} is not sealed yet. Seal it first: npx zz-deck template seal ${abs}`);
    let rt;
    try { rt = resolveTemplate(abs); } catch (e) { fail(`Cannot read the template ${abs}. ${e instanceof Error ? e.message : String(e)}`); }
    let name: string;
    if (nameOption !== undefined) {
      if (!validTemplateName(nameOption)) {
        fail(`The name "${nameOption}" is not valid. A name is lower-case letters, digits and hyphens, at most 40, and never "ours". Give one with --name <name>.`);
      }
      name = nameOption;
    } else {
      const made = nameFromLook(rt.source.name);
      if (!made) fail(`Cannot make a name from the look's name "${rt.source.name}". Give one: npx zz-deck template use ${target} --name <name>`);
      name = made;
    }
    const dest = copyTemplate(abs, name);
    writeDefault(name);
    console.log(terminalText(`Default template: ${name} (kept in ${dest}).`));
    return;
  }
  if (nameOption !== undefined) fail(`--name names a template being added from a folder. "${target}" is used as a kept template's name.`);
  if (!validTemplateName(target)) fail(`No template is kept under the name "${target}". Run npx zz-deck template to list them.`);
  const dir = path.join(templatesRoot(), target);
  let st;
  try { st = fs.statSync(dir); } catch { st = null; }
  if (!st || !st.isDirectory()) fail(`No template is kept under the name "${target}". Run npx zz-deck template to list them.`);
  writeDefault(target);
  console.log(terminalText(`Default template: ${target} (kept in ${dir}).`));
}
