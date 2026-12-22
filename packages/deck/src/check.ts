// Measure every slide of a built file in a Chrome-family browser already on this machine, ported from check.py.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { CliExit, fail } from './fail.ts';
import { htmlUnescape, isFile, pyResolve } from './py.ts';

const BROWSERS = ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser'];

function which(name: string): string | null {
  const dirs = (process.env.PATH ?? '').split(path.delimiter);
  for (const dir of dirs) {
    if (!dir) continue;
    const full = path.join(dir, name);
    try {
      if (!fs.statSync(full).isFile()) continue;
      fs.accessSync(full, fs.constants.X_OK);
      return full;
    } catch { /* keep looking */ }
  }
  return null;
}

function browser(): string | null {
  const named = process.env.DECK_BROWSER;
  if (named) return isFile(named) ? named : null;
  let found: string[] = [];
  if (process.platform === 'darwin') {
    found = [];
    for (const root of ['/Applications', path.join(os.homedir(), 'Applications')]) {
      for (const name of BROWSERS) found.push(path.join(root, `${name}.app/Contents/MacOS/${name}`));
    }
  } else if (process.platform === 'win32') {
    const roots = ['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].map((k) => process.env[k]).filter((r): r is string => Boolean(r));
    for (const r of roots) {
      for (const sub of ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'Chromium/Application/chrome.exe', 'BraveSoftware/Brave-Browser/Application/brave.exe']) {
        found.push(path.join(r, sub));
      }
    }
  }
  for (const p of found) if (isFile(p)) return p;
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser', 'chrome']) {
    const hit = which(name);
    if (hit) return hit;
  }
  return null;
}

type HeadlessRun = ReturnType<typeof spawnSync>;
const outputText = (x: unknown): string => Buffer.isBuffer(x) ? x.toString('utf8') : typeof x === 'string' ? x : '';
const stderrText = (run: HeadlessRun): string => outputText(run.stderr);
const firstStderrLine = (run: HeadlessRun): string => stderrText(run).split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? '';
const noSandboxFailure = (run: HeadlessRun): boolean => (run.status !== 0 || run.signal !== null) && /No usable sandbox/.test(stderrText(run));

function headless(exe: string, profile: string, url: string, size: [number, number], state: { noSandbox: boolean; retried: boolean }, ...flags: string[]): HeadlessRun {
  const run = (noSandbox: boolean): HeadlessRun => {
    const cmd = ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
      `--user-data-dir=${profile}`, `--window-size=${size[0]},${size[1]}`, '--virtual-time-budget=12000', ...flags, url];
    if (noSandbox || (typeof process.getuid === 'function' && process.getuid() === 0)) cmd.unshift('--no-sandbox');
    return spawnSync(exe, cmd, { timeout: 180000, maxBuffer: 256 * 1024 * 1024 });
  };
  let result = run(state.noSandbox || (typeof process.getuid === 'function' && process.getuid() === 0));
  if (noSandboxFailure(result) && !state.noSandbox && !(typeof process.getuid === 'function' && process.getuid() === 0)) {
    state.noSandbox = true;
    state.retried = true;
    result = run(true);
  }
  return result;
}

function picture(exe: string, profile: string, url: string, size: [number, number], state: { noSandbox: boolean; retried: boolean }, ...flags: string[]): void {
  try { headless(exe, profile, url, size, state, ...flags); } catch { /* a picture is extra */ }
}

function notRun(reason: string): never {
  console.log(`Not run: ${reason}\nNothing was checked, so do not report the slides as checked. Open the file with ?qa in a browser and read its Check tab instead.`);
  throw new CliExit('', 2);
}

function sandboxLine(file: string): string {
  let zh = false;
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(65536);
      const n = fs.readSync(fd, buf, 0, buf.length, 0);
      const m = /<html[^>]*\blang\s*=\s*["']([^"']+)["']/i.exec(buf.subarray(0, n).toString('utf8'));
      zh = !!m && m[1]!.trim().toLowerCase().startsWith('zh');
    } finally { fs.closeSync(fd); }
  } catch { /* English when the file cannot be read yet */ }
  return zh ? '这里的 Chrome 没有可用的沙箱，所以这次检查在没有沙箱的情况下运行。' : 'Chrome has no usable sandbox here, so this check ran without it.';
}

interface BadItem extends Array<string> { 0: string; 1: string }
interface SlideReport { n: number; id: string; bad: BadItem[] }
interface SectionReport { name: string; anchor: string | null; bad: BadItem[] }
interface Report { slides: SlideReport[]; sections?: SectionReport[]; errors?: string[]; figures?: { say: string; bad: string }[]; document?: boolean }

export function check(args: { file: string; shots?: string }): void {
  const file = pyResolve(args.file);
  if (!isFile(file)) fail(`Cannot find ${args.file}. Build it first.`);
  const exe = browser();
  if (!exe) notRun('no Chrome, Chromium, Edge or Brave was found on this machine. Set DECK_BROWSER to the path of one.');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-check-'));
  const profile = path.join(tmp, 'profile');
  const base = pathToFileURL(file).href;
  const state = { noSandbox: false, retried: false };
  try {
    let run: HeadlessRun;
    try {
      run = headless(exe, profile, base + '?report', [1440, 810], state, '--dump-dom');
      if (run.error) throw run.error;
    } catch (e) {
      notRun(`${exe} did not finish. ${e instanceof Error ? e.message : String(e)}`);
    }
    const stdout = (run.stdout as Buffer).toString('utf8');
    const found = /<script[^>]*id="deck-report"[^>]*>(.*?)<\/script>/s.exec(stdout);
    if (!found) {
      const line = firstStderrLine(run);
      notRun(`${path.basename(exe)} opened the file and it gave no report.${line ? ` Chrome said: ${line}${/[.!?]$/.test(line) ? '' : '.'}` : ''} Build the file again with this package, then check it.`);
    }
    if (state.retried) console.log(sandboxLine(file));
    const report = JSON.parse(htmlUnescape(found![1]!)) as Report;
    const notes = ['Fill', 'Mark', 'Number', 'Label', 'Contrast note'];
    const slides = report.slides;
    const flagged = slides.filter((s) => s.bad.some(([name]) => !notes.includes(name)));
    const sections = (report.sections ?? []).map((s) => ({ ...s, bad: s.bad.filter(([name]) => !notes.includes(name)) })).filter((s) => s.bad.length);
    console.log(`${slides.length} slides measured at 1440 x 810 in ${path.basename(exe)}.`);
    for (const s of flagged) {
      for (const [name, what] of s.bad) {
        if (!notes.includes(name)) console.log(`  ${String(s.n).padStart(2, '0')}  ${s.id}  ${name}: ${what}`);
      }
    }
    for (const s of sections) {
      for (const [name, what] of s.bad) console.log(`  \u00a7 ${s.name}  ${name}: ${what}`);
    }
    for (const error of report.errors ?? []) console.log(`  The file raised a script error: ${error}`);
    if (sections.length) {
      console.log(`${flagged.length} flagged, ${slides.length - flagged.length} pass. ${sections.length} section${sections.length === 1 ? '' : 's'} flagged in the document or on paper.`);
    } else {
      console.log(flagged.length ? `${flagged.length} flagged, ${slides.length - flagged.length} pass.` : `All ${slides.length} pass.`);
    }
    const noted: [SlideReport, string][] = [];
    for (const s of slides) for (const [name, what] of s.bad) if (notes.includes(name)) noted.push([s, what]);
    if (noted.length) {
      console.log('Notes. They do not fail the check: look at each slide and decide.');
      for (const [s, what] of noted) console.log(`  ${String(s.n).padStart(2, '0')}  ${s.id}  ${what}`);
    }
    const broken = report.figures ?? [];
    for (const figure of broken) {
      console.log(`  A figure in the document could not be drawn: ${figure.bad} It is the one that says: ${Array.from(figure.say).slice(0, 90).join('')}`);
    }
    if (args.shots) {
      const out = args.shots;
      fs.mkdirSync(out, { recursive: true });
      const shots: string[] = [];
      for (const s of slides) {
        const safe = s.id.replace(/[^A-Za-z0-9_-]/g, '') || 'slide';
        const shot = path.join(out, `${String(s.n).padStart(2, '0')}-${safe}.png`);
        fs.rmSync(shot, { force: true });
        picture(exe, profile, base + `?shot=${s.n}`, [1440, 810], state, `--screenshot=${shot}`);
        if (isFile(shot)) shots.push(shot);
      }
      const sheets: string[] = [];
      for (let k = 0; k < shots.length; k += 9) {
        const group = shots.slice(k, k + 9);
        const sheet = path.join(out, `sheet-${Math.floor(k / 9) + 1}.png`);
        const page = path.join(tmp, 'sheet.html');
        fs.writeFileSync(page, '<body style="margin:0;background:#777;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:10px">'
          + group.map((x) => `<img style="width:100%;display:block" src="${pathToFileURL(pyResolve(x)).href}">`).join('') + '</body>', 'utf8');
        const rows = Math.ceil(group.length / 3);
        fs.rmSync(sheet, { force: true });
        picture(exe, profile, pathToFileURL(page).href, [2000, 10 + rows * 383], state, `--screenshot=${sheet}`);
        if (isFile(sheet)) sheets.push(sheet);
      }
      const extra: string[] = [];
      if (report.document) {
        for (const [name, what, size] of [['opening.png', 'door', [1440, 810]], ['document.png', 'doc', [1440, 2600]]] as [string, string, [number, number]][]) {
          fs.rmSync(path.join(out, name), { force: true });
          picture(exe, profile, base + `?shot=${what}`, size, state, `--screenshot=${path.join(out, name)}`);
          if (isFile(path.join(out, name))) extra.push(name);
        }
        fs.rmSync(path.join(out, 'handout.pdf'), { force: true });
        picture(exe, profile, base + '#/doc', [1440, 810], state, '--no-pdf-header-footer', `--print-to-pdf=${path.join(out, 'handout.pdf')}`);
        if (isFile(path.join(out, 'handout.pdf'))) extra.push('handout.pdf');
      }
      if (shots.length < slides.length) {
        console.log(`Pictures: only ${shots.length} of ${slides.length} could be taken. Open the file and look at the others yourself.`);
      } else {
        console.log(`Pictures: ${pyResolve(out)}  one for each slide, and ${sheets.map((x) => path.basename(x)).join(', ')} with nine on each.`);
      }
      if (extra.length) {
        console.log(`Also: ${extra.join(', ')}. The opening page, the top of the document view, and the whole handout as it prints: slides, document, remarks.`);
      }
      console.log('Look at every sheet, and at full size any slide that looks tight.' + (extra.includes('handout.pdf') ? ' Read the document pages of handout.pdf for a list, table or figure drawn wrong.' : ''));
    }
    console.log('The check measures fit, type size, contrast, figures and sources. It cannot judge the argument, a crop, or whether a number is right: read those yourself.');
    const bad = flagged.length > 0 || sections.length > 0 || broken.length > 0 || (report.errors?.length ?? 0) > 0;
    throw new CliExit('', bad ? 1 : 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
