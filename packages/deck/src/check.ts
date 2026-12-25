// Measure every slide of a built file in a Chrome-family browser already on this machine, ported from check.py.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { CliExit, fail } from './fail.ts';
import { htmlUnescape, isFile, pyResolve } from './py.ts';
import { killGroup, killTrackedGroups, removeDir, trackDir, trackGroup, untrackDir, untrackGroup } from './cleanup.ts';
import { slideLabel } from './appendix.ts';
import { printedOverlaps } from './printcheck.ts';
import { CdpSocket, findBrowser, isRoot, launchLimitMs, sleep } from './browser.ts';
import { resolveTemplate } from './template/load.ts';
import { boxedFrame, learnedLayout, sectionNumberDrawn } from './template/geometry.ts';

interface HeadlessRun extends FailureFields { error?: string }
// Chrome prints the debugging address it was asked to open on stderr; that line is not a fault to show the person.
const firstStderrLine = (stderr: string): string => stderr.split(/\r?\n/).map((line) => line.trim()).find((line) => Boolean(line) && !/^DevTools listening on /.test(line)) ?? '';
type FailureFields = { status: number | null; signal: NodeJS.Signals | null; stderr: string };
const noSandboxFailure = (run: FailureFields): boolean => (run.status !== 0 || run.signal !== null) && /No usable sandbox/.test(run.stderr);
interface ReportRun extends FailureFields {
  report: string | null;
  error?: string;
}

/**
 * Open a deck with ?report in headless Chrome over the DevTools protocol and wait for a state: the report is in the
 * page, or Chrome has exited. No fixed time decides when to stop: under load the page takes as long as it takes.
 * The launch ends only after Chrome has closed, so its profile folder can be removed cleanly.
 */
function reportLaunch(exe: string, profile: string, url: string, size: [number, number], noSandbox: boolean): Promise<ReportRun> {
  const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
    `--user-data-dir=${profile}`, `--window-size=${size[0]},${size[1]}`, '--remote-debugging-port=0', 'about:blank'];
  if (noSandbox || isRoot()) args.unshift('--no-sandbox');
  return new Promise<ReportRun>((resolve) => {
    const child = spawn(exe, args, { stdio: ['ignore', 'ignore', 'pipe'], detached: process.platform !== 'win32' });
    const pid = trackGroup(child.pid);
    let stderr = '';
    let status: number | null = null;
    let signal: NodeJS.Signals | null = null;
    let report: string | null = null;
    let closed = false;
    let resolved = false;
    let stopping: { error?: string } | null = null;
    let sock: CdpSocket | null = null;
    let portReady: ((u: string) => void) | null = null;
    let portFailed: ((e: Error) => void) | null = null;
    const timer = setTimeout(() => {
      finish();
      // SIGKILL ends the group at once; this guards only a pipe held outside it.
      setTimeout(() => { killGroup(pid, 'SIGKILL'); if (!resolved) { stopping ??= {}; resolveRun(stopping.error); } }, 2000).unref?.();
    }, launchLimitMs());
    const resolveRun = (error?: string): void => {
      if (resolved) return;
      resolved = true;
      clearTimeout(timer);
      resolve({ status, signal, stderr, report, error });
    };
    const finish = (error?: string): void => {
      if (stopping || resolved) return;
      stopping = { error };
      sock?.close();
      // End whatever is left of the group even when its leader has already closed by itself.
      killGroup(pid, 'SIGKILL');
      if (closed) { resolveRun(error); return; }
    };
    child.on('error', (e: Error) => {
      if (child.pid === undefined) closed = true;
      finish(e.message);
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString('utf8');
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(stderr);
      if (m && portReady) { const done = portReady; portReady = null; portFailed = null; done(m[1]!); }
    });
    child.on('exit', (code, sig) => { status = code; signal = sig; killGroup(pid, 'SIGKILL'); });
    child.on('close', (code, sig) => {
      status = code; signal = sig;
      closed = true;
      killGroup(pid, 'SIGKILL');
      untrackGroup(pid);
      if (portFailed) { const failPort = portFailed; portReady = null; portFailed = null; failPort(new Error('the browser exited')); }
      if (stopping) resolveRun(stopping.error);
      else finish();
    });
    const run = async (): Promise<void> => {
      const wsUrl = await new Promise<string>((resolveUrl, rejectUrl) => {
        const m = /DevTools listening on (ws:\/\/\S+)/.exec(stderr);
        if (m) { resolveUrl(m[1]!); return; }
        if (closed || stopping) { rejectUrl(new Error('the browser exited')); return; }
        portReady = resolveUrl;
        portFailed = rejectUrl;
      });
      const host = /ws:\/\/[^/]+/.exec(wsUrl)![0];
      let target: string | null = null;
      while (!closed && !stopping && !target) {
        try {
          const list = await (await fetch(`http://${host.slice(5)}/json/list`)).json() as { type: string; webSocketDebuggerUrl?: string }[];
          target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)?.webSocketDebuggerUrl ?? null;
        } catch { /* keep waiting */ }
        if (!target) await sleep(50);
      }
      if (closed || stopping) return;
      if (!target) throw new Error('the browser opened no page');
      const socket = await CdpSocket.open(target);
      sock = socket;
      const send = (method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> => socket.send(method, params);
      await send('Page.enable');
      await send('Page.navigate', { url });
      for (;;) {
        if (closed || stopping) return;
        const r = await send('Runtime.evaluate', {
          expression: "(() => { const e = document.getElementById('deck-report'); return e ? e.textContent : null; })()",
          returnByValue: true,
        });
        if (closed || stopping) return;
        const value = (r.result as { value?: unknown } | undefined)?.value;
        if (typeof value === 'string') { report = value; finish(); return; }
        await sleep(100);
      }
    };
    run().catch((e: unknown) => { if (!closed && !stopping) finish(e instanceof Error ? e.message : String(e)); });
  });
}

async function headless(exe: string, profile: string, url: string, size: [number, number], state: { noSandbox: boolean; retried: boolean }, ...flags: string[]): Promise<HeadlessRun> {
  const run = (noSandbox: boolean): Promise<HeadlessRun> => new Promise((resolve) => {
    const cmd = ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
      `--user-data-dir=${profile}`, `--window-size=${size[0]},${size[1]}`, '--virtual-time-budget=12000', ...flags, url];
    if (noSandbox || isRoot()) cmd.unshift('--no-sandbox');
    const child = spawn(exe, cmd, { stdio: ['ignore', 'ignore', 'pipe'], detached: process.platform !== 'win32' });
    const pid = trackGroup(child.pid);
    let stderr = '';
    let status: number | null = null;
    let signal: NodeJS.Signals | null = null;
    let done = false;
    const finish = (error?: string): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      killGroup(pid, 'SIGKILL');
      untrackGroup(pid);
      resolve({ status, signal, stderr, error });
    };
    const timer = setTimeout(() => {
      killGroup(pid, 'SIGKILL');
      // SIGKILL ends the group at once; the fallback guards only a pipe a process outside the group still holds.
      setTimeout(() => { killGroup(pid, 'SIGKILL'); finish('the browser launch passed its limit'); }, 2000).unref?.();
    }, launchLimitMs());
    child.on('error', (e: Error) => finish(e.message));
    child.stderr.on('data', (d: Buffer) => { stderr += d.toString('utf8'); });
    child.on('exit', (code, sig) => { status = code; signal = sig; killGroup(pid, 'SIGKILL'); });
    child.on('close', (code, sig) => { status = code; signal = sig; finish(); });
  });
  let result = await run(state.noSandbox || isRoot());
  if (noSandboxFailure(result) && !state.noSandbox && !isRoot()) {
    state.noSandbox = true;
    state.retried = true;
    result = await run(true);
  }
  return result;
}

async function picture(exe: string, profile: string, url: string, size: [number, number], state: { noSandbox: boolean; retried: boolean }, ...flags: string[]): Promise<void> {
  try { await headless(exe, profile, url, size, state, ...flags); } catch { /* a picture is extra */ }
}

// Take one picture, and when it was not written take it once more. The launch limit and the profile cleanup belong to
// headless, so both attempts respect the same limit and end every browser they start.
async function takePicture(exe: string, profile: string, url: string, size: [number, number], state: { noSandbox: boolean; retried: boolean }, target: string, ...flags: string[]): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    fs.rmSync(target, { force: true });
    await picture(exe, profile, url, size, state, ...flags, `--screenshot=${target}`);
    if (isFile(target)) return true;
  }
  return false;
}

function notRun(reason: string): never {
  console.log(`Not run: ${reason}\nNothing was checked, so do not report the slides as checked. Open the file with ?qa in a browser and read its Check tab instead.`);
  throw new CliExit('', 2);
}

function isZh(file: string): boolean {
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(65536);
      const n = fs.readSync(fd, buf, 0, buf.length, 0);
      const m = /<html[^>]*\blang\s*=\s*["']([^"']+)["']/i.exec(buf.subarray(0, n).toString('utf8'));
      return !!m && m[1]!.trim().toLowerCase().startsWith('zh');
    } finally { fs.closeSync(fd); }
  } catch { /* English when the file cannot be read yet */ return false; }
}

function sandboxLine(file: string): string {
  return isZh(file) ? '这里的 Chrome 没有可用的沙箱，所以这次检查在没有沙箱的情况下运行。' : 'Chrome has no usable sandbox here, so this check ran without it.';
}

function retryLine(file: string): string {
  return isZh(file) ? 'Chrome 第一次没有给出结果，所以检查又运行了一次。' : 'Chrome gave no report the first time, so the check ran again.';
}

function stripTags(markup: string): string {
  return htmlUnescape(markup.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

interface NumberToken { start: number; end: number; unit: string; raw: string }
function numberTokens(text: string): NumberToken[] {
  const re = /(?<![\p{L}\p{N}])(S\$|US\$|[$\u00a3\u20ac\u00a5])?\s*(\d+(?:,\d{3})*(?:\.\d+)?)(?:\s*(%|[A-Za-z]{1,12}|[\u4e00-\u9fff]{1,3}))?(?![\p{L}\p{N}])/gu;
  const out: NumberToken[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const currency = m[1] ?? '';
    const suffix = (m[3] ?? '').toLowerCase();
    const joiners = new Set(['and', 'or', 'to', 'of', 'the', 'in', 'at', 'on', 'per', 'for', 'by', 'with', 'from', 'a', 'an', '\u548c', '\u53ca', '\u81f3', '\u5230', '\u4e0e', '\u6216', '\u6bcf']);
    const unit = (currency + (joiners.has(suffix) ? '' : suffix)).trim().toLowerCase();
    const end = m.index + m[0].length - (joiners.has(suffix) ? (m[3] ?? '').length : 0);
    out.push({ start: m.index, end, unit, raw: text.slice(m.index, end).trim() });
  }
  return out;
}

/** Three or more numbers in one unit side by side in one block of the article. */
function sideBySideNumbers(article: string): string | null {
  const clean = article.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
  const blocks: string[] = [];
  for (const m of clean.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)) {
    const cells = (m[0].match(/<t[dh]\b[\s\S]*?<\/t[dh]>/g) ?? []).map((c) => stripTags(c));
    blocks.push(cells.filter(Boolean).join(' '));
  }
  for (const m of clean.matchAll(/<(?:p|li|figcaption|pre|blockquote)\b[^>]*>[\s\S]*?<\/(?:p|li|figcaption|pre|blockquote)>/g)) {
    blocks.push(stripTags(m[0]));
  }
  const between = /^\s*(?:,|;|and|&|\u3001|\uff0c|\u53ca|\u548c|to|\u81f3|\u5230|\/|\u2013|\u2014|-)?\s*$/i;
  for (const block of blocks) {
    const tokens = numberTokens(block);
    for (let i = 0; i < tokens.length;) {
      let j = i + 1;
      while (j < tokens.length && tokens[j]!.unit === tokens[i]!.unit && between.test(block.slice(tokens[j - 1]!.end, tokens[j]!.start))) j++;
      if (j - i >= 3) return tokens.slice(i, j).map((t) => t.raw).join(', ').replace(/, ([^,]*)$/, ' and $1');
      i = j > i ? j : i + 1;
    }
  }
  return null;
}

/** Notes that belong to the article and deck as a whole, not to one slide: a table no slide cites, and no figure where numbers invite one. */
function articleNotes(file: string): string[] {
  let html: string;
  try { html = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const found = /<article id="doc"[^>]*>([\s\S]*?)<\/article>/.exec(html);
  if (!found) return [];
  const article = found[1]!;
  const cited = new Set<string>();
  let hasFigure = false;
  const slides = html.match(/<section\b[^>]*\bclass\s*=\s*["'][^"']*\bslide\b[^"']*["'][^>]*>[\s\S]*?<\/section>/g) ?? [];
  for (const sec of slides) {
    if (/\bdata-fig\s*=/.test(sec)) hasFigure = true;
    for (const m of sec.matchAll(/<p class="source"[^>]*>([\s\S]*?)<\/p>/g)) {
      for (const a of m[1]!.matchAll(/href="#\/doc\/([^"]+)"/g)) cited.add(a[1]!);
    }
  }
  // The appendix is looked up, not presented, so its tables ask for no slide.
  const appendix = /<article id="doc"[^>]*\bdata-appendix="([^"]*)"/.exec(html)?.[1];
  let inAppendix = false;
  const notes: string[] = [];
  const stack: { level: number; anchor: string; name: string }[] = [];
  const blocks = /<h([1-6])\b[^>]*\bid="doc-([^"]+)"[^>]*>([\s\S]*?)<\/h\1>|<div class="doc-table"[^>]*>([\s\S]*?)<\/table>\s*<\/div>/g;
  let m: RegExpExecArray | null;
  while ((m = blocks.exec(article))) {
    if (m[1]) {
      const level = Number(m[1]);
      while (stack.length && stack[stack.length - 1]!.level >= level) stack.pop();
      stack.push({ level, anchor: m[2]!, name: stripTags(m[3]!) });
      if (appendix && m[2] === appendix) inAppendix = true;
      continue;
    }
    const table = m[4]!;
    const body = /<tbody>([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? table;
    const rows = body.match(/<tr\b[\s\S]*?<\/tr>/g) ?? [];
    let numeric = 0;
    for (const row of rows) {
      const cells = (row.match(/<t[dh]\b[\s\S]*?<\/t[dh]>/g) ?? []).map((c) => stripTags(c));
      if (cells.some((c) => /\d/.test(c))) numeric += 1;
    }
    if (!inAppendix && numeric >= 2 && !stack.some((h) => cited.has(h.anchor))) {
      const name = stack.length ? stack[stack.length - 1]!.name : '';
      notes.push(`Table note: the article table${name ? ` under "${name}"` : ''} has ${numeric} rows with numbers, and no slide cites this section. Consider a figure or a slide that uses its numbers.`);
    }
  }
  if (!hasFigure) {
    const run = sideBySideNumbers(article);
    if (run) notes.push(`Figure note: the deck has no figure, and the article gives three or more numbers in one unit side by side: ${run}. Consider a figure such as columns or bars.`);
  }
  return notes;
}

/** Words of the author that a learned look hides on a cover when a deck is built: the label its logo replaces and facts its cover has no place for. */
export function hiddenInTemplate(file: string, templateDir: string): { n: number; id: string; message: string }[] {
  const rt = resolveTemplate(templateDir);
  if (rt.source.learnedFrom === null) return [];
  let html: string;
  try { html = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const k = rt.frame.kinds.cover;
  const hasRule = (k.shapes ?? []).some((sh) => sh.rect.measure?.kind === 'word-rule');
  const boxed = boxedFrame(rt.frame);
  const metaPlace = learnedLayout(rt).kinds.cover.meta !== null;
  const sections = [...html.matchAll(/<section\b([^>]*)>([\s\S]*?)<\/section>/g)];
  const attr = (attrs: string, name: string): string => new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`).exec(attrs)?.[1] ?? '';
  const CJK = /[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/;
  const plain = (s: string): string => {
    const raw = htmlUnescape(s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<br\b[^>]*>/gi, '\u0000').replace(/<[^>]*>/g, ' '));
    let out = '', pending = false, pendingBreak = false;
    for (let i = 0; i < raw.length;) {
      const ch = raw[i]!;
      if (ch === '\u0000' || /\s/.test(ch)) {
        let br = ch === '\u0000';
        while (i < raw.length && (raw[i] === '\u0000' || /\s/.test(raw[i]!))) { if (raw[i] === '\u0000' || raw[i] === '\n' || raw[i] === '\r') br = true; i++; }
        pending = true; pendingBreak = pendingBreak || br;
        continue;
      }
      if (pending) {
        if (out && !(pendingBreak && CJK.test(out[out.length - 1]!) && CJK.test(ch))) out += ' ';
        pending = false; pendingBreak = false;
      }
      out += ch; i++;
    }
    return out;
  };
  const out: { n: number; id: string; message: string }[] = [];
  for (const [i, m] of sections.entries()) {
    const attrs = m[1]!, inner = m[2]!;
    if (!/class="[^"]*\bcover\b/.test(inner)) continue;
    const id = attr(attrs, 'data-slide-id') || `slide-${i + 1}`;
    const notes: string[] = [];
    const labelHidden = (k.logos?.length ?? 0) > 0 && !(k.labelAbove || hasRule);
    if (labelHidden) {
      const sign = /<([a-z0-9]+)\b[^>]*\bdata-sign\b[^>]*>([\s\S]*?)<\/\1>/i.exec(inner)
        ?? /<p\b[^>]*class="[^"]*\beyebrow\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i.exec(inner);
      const words = sign ? plain(sign.length > 2 ? sign[2]! : sign[1]!) : '';
      if (words) notes.push(`Not drawn in this look: "${words}" (the logo stands in its place).`);
    }
    if (boxed && !metaPlace) {
      const meta = /<p\b[^>]*class="[^"]*\bmeta\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i.exec(inner);
      if (meta) {
        const words = [...meta[1]!.matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/gi)].map((x) => plain(x[1]!)).filter(Boolean);
        const list = words.length ? words : [plain(meta[1]!)].filter(Boolean);
        const other = plain(inner.replace(meta[0], ' '));
        const missing = list.filter((w) => !other.includes(w));
        if (missing.length) notes.push(`Not drawn in this look: ${missing.map((w) => `"${w}"`).join(', ')} (this cover has no place for them). Put what the room must know in the title or the line under it.`);
      }
    }
    if (notes.length) out.push({ n: i + 1, id, message: notes.join(' ') });
  }
  if (!sectionNumberDrawn(rt.frame)) {
    const nums: string[] = [];
    let first: { n: number; id: string } | null = null;
    for (const [i, m] of sections.entries()) {
      const attrs = m[1]!, inner = m[2]!;
      if (!/class="[^"]*\bsection\b/.test(inner)) continue;
      const no = /<span\b[^>]*class="[^"]*\bno\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i.exec(inner);
      const words = no ? plain(no[1]!) : '';
      if (!words) continue;
      if (!first) first = { n: i + 1, id: attr(attrs, 'data-slide-id') || `slide-${i + 1}` };
      if (!nums.includes(words)) nums.push(words);
    }
    if (first && nums.length) out.push({ ...first, message: `Not drawn in this look: ${nums.map((w) => `"${w}"`).join(', ')} (this look does not draw the section number).` });
  }
  return out;
}

/** How many slides the talk has, as the build recorded it: the slides after them are the backup slides. */
function mainCount(file: string, all: number): number {
  const found = /<script id="deck-manifest"[^>]*>([\s\S]*?)<\/script>/.exec(fs.readFileSync(file, 'utf8'));
  try { return (JSON.parse(found![1]!) as { main?: number }).main ?? all; } catch { return all; }
}

interface BadItem extends Array<string> { 0: string; 1: string }
interface SlideReport { n: number; id: string; title: string; bad: BadItem[] }
interface SectionReport { name: string; anchor: string | null; bad: BadItem[] }
interface Report { slides: SlideReport[]; sections?: SectionReport[]; errors?: string[]; figures?: { say: string; bad: string }[]; document?: boolean }

export async function check(args: { file: string; shots?: string }): Promise<void> {
  const file = pyResolve(args.file);
  if (!isFile(file)) fail(`Cannot find ${args.file}. Build it first.`);
  const exe = findBrowser();
  if (!exe) notRun('no Chrome, Chromium, Edge or Brave was found on this machine. Set DECK_BROWSER to the path of one.');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-check-'));
  trackDir(tmp);
  const profile = path.join(tmp, 'profile');
  const base = pathToFileURL(file).href;
  const state = { noSandbox: false, retried: false };
  try {
    let launches = 0;
    let reportRetried = false;
    const attempt = async (noSandbox: boolean): Promise<ReportRun> => {
      launches++;
      return reportLaunch(exe, profile, base + '?report', [1440, 810], noSandbox);
    };
    let run = await attempt(state.noSandbox || isRoot());
    for (;;) {
      if (run.report !== null || launches >= 2) break;
      if (noSandboxFailure(run) && !state.noSandbox && !isRoot()) {
        state.noSandbox = true;
        state.retried = true;
        run = await attempt(true);
        continue;
      }
      if (!reportRetried) {
        reportRetried = true;
        console.log(retryLine(file));
        run = await attempt(state.noSandbox || isRoot());
        continue;
      }
      break;
    }
    if (run.report === null) {
      if (run.error) notRun(`${exe} did not finish. ${run.error}`);
      const line = firstStderrLine(run.stderr);
      notRun(`${path.basename(exe)} opened the file and it gave no report.${line ? ` Chrome said: ${line}${/[.!?]$/.test(line) ? '' : '.'}` : ''} Build the file again with this package, then check it.`);
    }
    if (state.retried) console.log(sandboxLine(file));
    const report = JSON.parse(htmlUnescape(run.report)) as Report;
    if (args.shots) fs.mkdirSync(args.shots, { recursive: true });
    // The printed handout is its own page: put it through the check on its words, not only on the layout measured here.
    let handoutAt = '';
    let handoutLine = '';
    const handoutFindings: { message: string; page?: number }[] = [];
    if (report.document) {
      const target = args.shots ? path.join(args.shots, 'handout.pdf') : path.join(tmp, 'handout.pdf');
      fs.rmSync(target, { force: true });
      await picture(exe, profile, base + '#/doc', [1440, 810], state, '--no-pdf-header-footer', `--print-to-pdf=${target}`);
      if (isFile(target)) {
        handoutAt = target;
        try {
          const found = await printedOverlaps(target, file, report.slides.map((s) => ({ id: s.id, title: s.title ?? '' })));
          for (const f of found) {
            if (f.n === 0) { handoutFindings.push({ message: f.message, page: f.page }); continue; }
            const slide = report.slides[f.n - 1];
            if (slide && !slide.bad.some(([name, what]) => name === f.name && what === f.message)) slide.bad.push([f.name, f.message]);
          }
        } catch (e) {
          const why = e instanceof Error && e.message ? ` (${e.message})` : '';
          handoutLine = `Handout: the printed handout could not be read${why}, so its pages were not checked.`;
        }
      } else {
        handoutLine = 'Handout: the printed handout could not be made, so its pages were not checked.';
      }
    } else {
      handoutLine = 'Handout: this deck has no document, so no printed handout was checked.';
    }
    const notes = ['Fill', 'Mark', 'Number', 'Label', 'Contrast note', 'Fit note', 'Not drawn'];
    const slides = report.slides;
    const flagged = slides.filter((s) => s.bad.some(([name]) => !notes.includes(name)));
    const sections = (report.sections ?? []).map((s) => ({ ...s, bad: s.bad.filter(([name]) => !notes.includes(name)) })).filter((s) => s.bad.length);
    console.log(`${slides.length} slides measured at 1440 x 810 in ${path.basename(exe)}.`);
    const main = mainCount(file, slides.length);
    if (main < slides.length) console.log(`The talk is slides 1 to ${main}. The backup slides after it read ${slideLabel(main, main)}${slides.length - main > 1 ? ` to ${slideLabel(slides.length - 1, main)}` : ''} on the slide and stand here as ${main + 1}${slides.length - main > 1 ? ` to ${slides.length}` : ''}.`);
    if (handoutLine) console.log(handoutLine);
    for (const s of flagged) {
      for (const [name, what] of s.bad) {
        if (!notes.includes(name)) console.log(`  ${String(s.n).padStart(2, '0')}  ${s.id}  ${name}: ${what}`);
      }
    }
    for (const s of sections) {
      for (const [name, what] of s.bad) console.log(`  \u00a7 ${s.name}  ${name}: ${what}`);
    }
    for (const f of handoutFindings) {
      console.log(`  Handout  Overlap: ${f.message}${f.page ? ` (printed page ${f.page}, not a slide)` : ' (not on a slide)'}`);
    }
    for (const error of report.errors ?? []) console.log(`  The file raised a script error: ${error}`);
    const paperApart = handoutFindings.length ? ` ${handoutFindings.length} overlap${handoutFindings.length === 1 ? '' : 's'} in the printed handout on a page that is not a slide.` : '';
    if (sections.length) {
      console.log(`${flagged.length} flagged, ${slides.length - flagged.length} pass. ${sections.length} section${sections.length === 1 ? '' : 's'} flagged in the document or on paper.${paperApart}`);
    } else {
      console.log((flagged.length ? `${flagged.length} flagged, ${slides.length - flagged.length} pass.` : `All ${slides.length} pass.`) + paperApart);
    }
    const noted: [SlideReport, string][] = [];
    for (const s of slides) for (const [name, what] of s.bad) if (notes.includes(name)) noted.push([s, what]);
    const notedSections: [SectionReport, string][] = [];
    for (const s of report.sections ?? []) for (const [name, what] of s.bad) if (notes.includes(name)) notedSections.push([s, what]);
    const extraNotes = articleNotes(file);
    if (noted.length || notedSections.length || extraNotes.length) {
      console.log('Notes. They do not fail the check: look at each slide and decide.');
      for (const [s, what] of noted) console.log(`  ${String(s.n).padStart(2, '0')}  ${s.id}  ${what}`);
      for (const [s, what] of notedSections) console.log(`  \u00a7 ${s.name}  ${what}`);
      for (const line of extraNotes) console.log(`  ${line}`);
    }
    const broken = report.figures ?? [];
    for (const figure of broken) {
      console.log(`  A figure in the document could not be drawn: ${figure.bad} It is the one that says: ${Array.from(figure.say).slice(0, 90).join('')}`);
    }
    if (args.shots) {
      const out = args.shots;
      const shots: string[] = [];
      const missingSlides: { n: number; id: string }[] = [];
      for (const s of slides) {
        const safe = s.id.replace(/[^A-Za-z0-9_-]/g, '') || 'slide';
        const shot = path.join(out, `${String(s.n).padStart(2, '0')}-${safe}.png`);
        if (await takePicture(exe, profile, base + `?shot=${s.n}`, [1440, 810], state, shot)) shots.push(shot);
        else missingSlides.push({ n: s.n, id: s.id });
      }
      const sheets: string[] = [];
      const missingSheets: string[] = [];
      for (let k = 0; k < shots.length; k += 9) {
        const group = shots.slice(k, k + 9);
        const sheetName = `sheet-${Math.floor(k / 9) + 1}.png`;
        const sheet = path.join(out, sheetName);
        const page = path.join(tmp, 'sheet.html');
        fs.writeFileSync(page, '<body style="margin:0;background:#777;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:10px">'
          + group.map((x) => `<img style="width:100%;display:block" src="${pathToFileURL(pyResolve(x)).href}">`).join('') + '</body>', 'utf8');
        const rows = Math.ceil(group.length / 3);
        if (await takePicture(exe, profile, pathToFileURL(page).href, [2000, 10 + rows * 383], state, sheet)) sheets.push(sheet);
        else missingSheets.push(sheetName);
      }
      const extra: string[] = [];
      const missingExtra: string[] = [];
      if (report.document) {
        for (const [name, what, size] of [['opening.png', 'door', [1440, 810]], ['document.png', 'doc', [1440, 2600]]] as [string, string, [number, number]][]) {
          if (await takePicture(exe, profile, base + `?shot=${what}`, size, state, path.join(out, name))) extra.push(name);
          else missingExtra.push(name);
        }
      }
      if (handoutAt && path.resolve(handoutAt) === path.resolve(path.join(out, 'handout.pdf'))) extra.push('handout.pdf');
      if (shots.length < slides.length) {
        const named = missingSlides.map((s) => `${String(s.n).padStart(2, '0')} ${s.id}`).join(', ');
        console.log(`Pictures: only ${shots.length} of ${slides.length} could be taken. Missing: ${named}. Open the file and look at the others yourself.`);
      } else {
        console.log(`Pictures: ${pyResolve(out)}  one for each slide, and ${sheets.map((x) => path.basename(x)).join(', ')} with nine on each.`);
      }
      const missingOther = [...missingSheets, ...missingExtra];
      if (missingOther.length) console.log(`Pictures missing: ${missingOther.join(', ')}.`);
      if (extra.length) {
        console.log(`Also: ${extra.join(', ')}. The opening page, the top of the document view, and the whole handout as it prints: slides, document, remarks.`);
      }
      console.log('Look at every sheet, and at full size any slide that looks tight.' + (extra.includes('handout.pdf') ? ' Read the document pages of handout.pdf for a list, table or figure drawn wrong.' : ''));
    }
    console.log('The check measures fit, type size, contrast, figures and sources. It cannot judge the argument, a crop, or whether a number is right: read those yourself.');
    const bad = flagged.length > 0 || sections.length > 0 || broken.length > 0 || handoutFindings.length > 0 || (report.errors?.length ?? 0) > 0;
    throw new CliExit('', bad ? 1 : 0);
  } finally {
    killTrackedGroups();
    removeDir(tmp);
    untrackDir(tmp);
  }
}
