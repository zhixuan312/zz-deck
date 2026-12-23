// Drawing their PDF pages with pdf.js inside the Chrome-family browser the package already finds for deck check.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { CliExit } from '../fail.ts';
import { PAYLOAD } from '../config.ts';
import { groupAlive, killGroup, killTrackedGroups, removeDir, trackDir, trackGroup, untrackDir, untrackGroup } from '../cleanup.ts';

export const PAGE_WIDTH = 960;

class ChromeExitError extends Error {
  constructor(public code: number | null, public stderr: string) { super(`the browser exited (${code})`); }
}

function firstStderrLine(stderr: string): string {
  return stderr.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? '';
}

// The page state the screenshot was asked for: the slide alone, the opening page, the document, or the named slide.
function shotState(url: string): string {
  try {
    const u = new URL(url);
    const what = u.searchParams.get('shot');
    if (what === 'doc') return "document.documentElement.classList.contains('doc')";
    if (what === 'door') return "document.documentElement.classList.contains('door')";
    if (what && /^\d+$/.test(what)) {
      const n = Number(what);
      return `document.documentElement.classList.contains('presenting') && !!document.querySelectorAll('.slide')[${n - 1}]?.classList.contains('active')`;
    }
    const hash = decodeURIComponent(u.hash.slice(1));
    if (hash && !hash.startsWith('/')) return `document.querySelector('.slide.active')?.dataset.slideId === ${JSON.stringify(hash)}`;
  } catch { /* use the general ready state */ }
  return 'true';
}
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const waitNoKeep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms).unref?.(); });

function launchLimitMs(): number {
  const configured = Number(process.env.DECK_CHECK_LIMIT_MS);
  return Number.isFinite(configured) && configured > 0 ? configured : 180000;
}
interface ShotRun { ok: boolean; status: number | null; signal: NodeJS.Signals | null; stderr: string; error?: string }
/** Take one picture over the DevTools protocol, waiting for the page state that was asked for and not for a time. */
function screenshotOnce(exe: string, profile: string, url: string, size: [number, number], outFile: string, extra: string[], noSandbox: boolean): Promise<ShotRun> {
  const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
    `--user-data-dir=${profile}`, `--window-size=${size[0]},${size[1]}`, '--remote-debugging-port=0', ...extra, 'about:blank'];
  if (noSandbox || (typeof process.getuid === 'function' && process.getuid() === 0)) args.unshift('--no-sandbox');
  return new Promise<ShotRun>((resolve) => {
    const child = spawn(exe, args, { stdio: ['ignore', 'ignore', 'pipe'], detached: process.platform !== 'win32' });
    const pid = trackGroup(child.pid);
    let stderr = '', status: number | null = null, signal: NodeJS.Signals | null = null, closed = false, resolved = false, ok = false;
    let stopping: { error?: string } | null = null, ws: WebSocket | null = null, nextId = 1, portReady: ((u: string) => void) | null = null, portFailed: ((e: Error) => void) | null = null;
    const pending = new Map<number, { resolve: (r: Record<string, unknown>) => void; reject: (e: Error) => void }>();
    const timer = setTimeout(() => {
      killGroup(pid, 'SIGKILL');
      setTimeout(() => finish('the page did not reach the requested view'), 2000).unref?.();
    }, launchLimitMs());
    const resolveRun = (error?: string): void => { if (resolved) return; resolved = true; clearTimeout(timer); resolve({ ok, status, signal, stderr, error }); };
    const finish = (error?: string): void => {
      if (stopping || resolved) return;
      stopping = { error };
      for (const p of pending.values()) p.reject(new Error('the browser closed the page'));
      pending.clear();
      try { ws?.close(); } catch { /* already closed */ }
      if (closed) { resolveRun(error); return; }
      killGroup(pid, 'SIGKILL');
    };
    child.on('error', (e: Error) => { if (child.pid === undefined) closed = true; finish(e.message); });
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString('utf8');
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(stderr);
      if (m && portReady) { const done = portReady; portReady = null; portFailed = null; done(m[1]!); }
    });
    child.on('exit', (code, sig) => { status = code; signal = sig; });
    child.on('close', (code, sig) => {
      status = code; signal = sig; closed = true;
      untrackGroup(pid);
      if (portFailed) { const failPort = portFailed; portReady = null; portFailed = null; failPort(new Error('the browser exited')); }
      if (stopping) resolveRun(stopping.error); else finish();
    });
    const run = async (): Promise<void> => {
      const wsUrl = await new Promise<string>((resolveUrl, rejectUrl) => {
        const m = /DevTools listening on (ws:\/\/\S+)/.exec(stderr);
        if (m) { resolveUrl(m[1]!); return; }
        if (closed || stopping) { rejectUrl(new Error('the browser exited')); return; }
        portReady = resolveUrl; portFailed = rejectUrl;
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
      const socket = new WebSocket(target); ws = socket;
      await new Promise<void>((resolveOpen, rejectOpen) => {
        socket.addEventListener('open', () => resolveOpen());
        socket.addEventListener('error', () => rejectOpen(new Error('cannot speak to the browser')));
      });
      socket.addEventListener('message', (ev: MessageEvent) => {
        const msg = JSON.parse(String(ev.data)) as { id?: number; result?: Record<string, unknown>; error?: { message?: string } };
        if (msg.id === undefined) return;
        const p = pending.get(msg.id); if (!p) return; pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message ?? 'browser error')); else p.resolve(msg.result ?? {});
      });
      socket.addEventListener('close', () => { for (const p of pending.values()) p.reject(new Error('the browser closed the page')); pending.clear(); });
      const send = (method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> => new Promise((resolveSend, rejectSend) => {
        if (closed || stopping || socket.readyState !== WebSocket.OPEN) { rejectSend(new Error('the browser closed the page')); return; }
        const id = nextId++; pending.set(id, { resolve: resolveSend, reject: rejectSend });
        socket.send(JSON.stringify({ id, method, params }));
      });
      await send('Page.enable', {});
      await send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
      await send('Page.navigate', { url });
      const expected = shotState(url);
      const expression = `document.documentElement.dataset.deckReady==='1'&&(${expected})`;
      for (;;) {
        if (closed || stopping) return;
        const r = await send('Runtime.evaluate', { expression, returnByValue: true });
        if (closed || stopping) return;
        if ((r.result as { value?: unknown } | undefined)?.value === true) break;
        await sleep(25);
      }
      const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
      if (closed || stopping) return;
      const data = (shot.data as string | undefined) ?? '';
      if (!data) throw new Error('the browser returned no picture');
      fs.writeFileSync(outFile, Buffer.from(data, 'base64'));
      ok = true;
      finish();
    };
    run().catch((e: unknown) => { if (!closed && !stopping) finish(e instanceof Error ? e.message : String(e)); });
  });
}
export async function screenshot(url: string, size: [number, number], outFile: string, extra: string[] = []): Promise<boolean> {
  const exe = findBrowser();
  if (!exe) return false;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-shot-'));
  trackDir(tmp);
  try {
    fs.rmSync(outFile, { force: true });
    const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
    let run = await screenshotOnce(exe, path.join(tmp, 'profile-1'), url, size, outFile, extra, isRoot);
    if (!run.ok && /No usable sandbox/.test(run.stderr) && !isRoot) {
      run = await screenshotOnce(exe, path.join(tmp, 'profile-2'), url, size, outFile, extra, true);
    }
    return run.ok && fs.existsSync(outFile) && fs.statSync(outFile).size > 0;
  } finally {
    killTrackedGroups();
    removeDir(tmp);
    untrackDir(tmp);
  }
}
const BROWSERS = ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser'];

function which(name: string): string | null {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!dir) continue;
    const full = path.join(dir, name);
    try { if (fs.statSync(full).isFile()) { fs.accessSync(full, fs.constants.X_OK); return full; } } catch { /* keep looking */ }
  }
  return null;
}

export function findBrowser(): string | null {
  const named = process.env.DECK_BROWSER;
  if (named) { try { return fs.statSync(named).isFile() ? named : null; } catch { return null; } }
  const found: string[] = [];
  if (process.platform === 'darwin') {
    for (const root of ['/Applications', path.join(os.homedir(), 'Applications')]) {
      for (const name of BROWSERS) found.push(path.join(root, `${name}.app/Contents/MacOS/${name}`));
    }
  } else if (process.platform === 'win32') {
    for (const r of ['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].map((k) => process.env[k]).filter((x): x is string => Boolean(x))) {
      for (const sub of ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'Chromium/Application/chrome.exe', 'BraveSoftware/Brave-Browser/Application/brave.exe']) found.push(path.join(r, sub));
    }
  }
  for (const p of found) { try { if (fs.statSync(p).isFile()) return p; } catch { /* keep looking */ } }
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser', 'chrome']) {
    const hit = which(name);
    if (hit) return hit;
  }
  return null;
}

function pdfJsFile(name: string): string {
  const file = path.join(PAYLOAD, 'pdfjs', name);
  if (!fs.existsSync(file)) throw new CliExit(`template read: pdf.js file ${name} is missing from the package payload. Run npm run build.`, 1);
  return fs.readFileSync(file, 'utf8');
}

async function evaluateInChrome(exe: string, url: string, timeoutMs = 120000): Promise<unknown> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-cdp-'));
  trackDir(tmp);
  const profile = path.join(tmp, 'profile');
  const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'];
  if (typeof process.getuid === 'function' && process.getuid() === 0) args.unshift('--no-sandbox');
  const child = spawn(exe, args, { stdio: ['ignore', 'ignore', 'pipe'], detached: process.platform !== 'win32' });
  const pid = trackGroup(child.pid);
  let stderr = '';
  const conn: { ws: WebSocket | null } = { ws: null };
  let closed = false;
  const closedPromise = new Promise<void>((resolve) => {
    child.on('close', () => { closed = true; untrackGroup(pid); resolve(); });
    child.on('error', () => { if (child.pid === undefined) { closed = true; untrackGroup(pid); resolve(); } });
  });
  let limitTimer: NodeJS.Timeout | undefined;
  const work = (async (): Promise<unknown> => {
    const wsUrl = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('the browser did not open a debugging port')), timeoutMs);
      child.stderr.on('data', (d: Buffer) => {
        stderr += d.toString('utf8');
        const m = /DevTools listening on (ws:\/\/\S+)/.exec(stderr);
        if (m) { clearTimeout(timer); resolve(m[1]!); }
      });
      child.on('close', (code) => { clearTimeout(timer); reject(new ChromeExitError(code, stderr)); });
    });
    const host = /ws:\/\/[^/]+/.exec(wsUrl)![0];
    let target: string | null = null;
    for (let i = 0; i < 100 && !target; i++) {
      try {
        const list = await (await fetch(`http://${host.slice(5)}/json/list`)).json() as { type: string; webSocketDebuggerUrl?: string }[];
        target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)?.webSocketDebuggerUrl ?? null;
      } catch { /* keep waiting */ }
      if (!target) await new Promise((r) => setTimeout(r, 100));
    }
    if (!target) throw new Error('the browser opened no page');
    const socket = new WebSocket(target);
    conn.ws = socket;
    await new Promise<void>((resolve, reject) => { socket.addEventListener('open', () => resolve()); socket.addEventListener('error', () => reject(new Error('cannot speak to the browser'))); });
    let nextId = 1;
    const send = (method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> => new Promise((resolve, reject) => {
      const id = nextId++;
      const listener = (ev: MessageEvent): void => {
        const msg = JSON.parse(String(ev.data)) as { id?: number; result?: Record<string, unknown>; error?: { message?: string } };
        if (msg.id !== id) return;
        socket.removeEventListener('message', listener);
        if (msg.error) reject(new Error(msg.error.message ?? 'browser error')); else resolve(msg.result ?? {});
      };
      socket.addEventListener('message', listener);
      socket.send(JSON.stringify({ id, method, params }));
    });
    await send('Page.enable', {});
    await send('Page.navigate', { url });
    for (let i = 0; i < 200; i++) {
      const r = await send('Runtime.evaluate', { expression: 'typeof window.__result', returnByValue: true });
      if ((r.result as { value?: string } | undefined)?.value === 'object') break;
      await new Promise((res) => setTimeout(res, 100));
    }
    const done = await send('Runtime.evaluate', { expression: 'window.__result', awaitPromise: true, returnByValue: true });
    const result = done.result as { value?: unknown; description?: string } | undefined;
    if (result?.value === undefined) throw new Error(result?.description ?? 'the browser returned no result');
    try { socket.close(); } catch { /* already closed */ }
    conn.ws = null;
    return result.value;
  })();
  try {
    const limit = new Promise<never>((_, reject) => {
      limitTimer = setTimeout(() => reject(new Error('the browser launch passed its limit')), launchLimitMs());
    });
    return await Promise.race([work, limit]);
  } finally {
    if (limitTimer) clearTimeout(limitTimer);
    try { conn.ws?.close(); } catch { /* already closed */ }
    if (!closed) {
      killGroup(pid, 'SIGKILL');
      await Promise.race([closedPromise, waitNoKeep(2000)]);
      if (!closed && groupAlive(pid)) killGroup(pid, 'SIGKILL');
      await Promise.race([closedPromise, waitNoKeep(200)]);
    }
    untrackGroup(pid);
    removeDir(tmp);
    untrackDir(tmp);
  }
}

/** Render every page of a PDF to a PNG at PAGE_WIDTH; returns the buffers and the page count.
 * The page draw opens a company PDF, so it is never retried without the sandbox: on "No usable sandbox" it returns notDrawn. */
export async function renderPdfPages(pdfFile: string, expectedPages?: number): Promise<{ pages: Map<string, Buffer>; count: number; notDrawn?: { stderrLine: string } }> {
  if (!fs.existsSync(pdfFile)) throw new CliExit(`template read: the --pages file ${pdfFile} does not exist.`, 1);
  const exe = findBrowser();
  if (!exe) throw new CliExit('template read: no Chrome, Chromium, Edge or Brave was found to draw the pages. Set DECK_BROWSER to the path of one.', 1);
  const main = pdfJsFile('pdf.min.mjs'), worker = pdfJsFile('pdf.worker.min.mjs');
  const pdf = fs.readFileSync(path.resolve(pdfFile)).toString('base64');
  const html = `<!doctype html><meta charset="utf-8">
<script type="module">
const main = ${JSON.stringify(main)};
const worker = ${JSON.stringify(worker)};
window.__result = (async () => {
  try {
    const pdfjs = await import(URL.createObjectURL(new Blob([main], {type: 'text/javascript'})));
    pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([worker], {type: 'text/javascript'}));
    const raw = atob(${JSON.stringify(pdf)});
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const doc = await pdfjs.getDocument({data: bytes, isEvalSupported: false, enableScripting: false}).promise;
    const expected = ${JSON.stringify(expectedPages ?? null)};
    if (expected !== null && doc.numPages !== expected) return {ok: true, count: doc.numPages, pages: {}};
    const pages = {};
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({scale: 1});
      const scale = ${PAGE_WIDTH} / base.width;
      const viewport = page.getViewport({scale});
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      await page.render({canvasContext: ctx, viewport}).promise;
      pages[n] = canvas.toDataURL('image/png').split(',')[1];
    }
    return {ok: true, count: doc.numPages, pages};
  } catch (e) {
    return {ok: false, error: e && e.message ? e.message : String(e)};
  }
})();
</script>`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-pages-'));
  trackDir(tmp);
  try {
    const htmlFile = path.join(tmp, 'pages.html');
    fs.writeFileSync(htmlFile, html);
    let result: { ok?: boolean; count?: number; pages?: Record<string, string>; error?: string };
    try { result = await evaluateInChrome(exe, pathToFileURL(htmlFile).href) as typeof result; }
    catch (e) {
      const stderr = e instanceof ChromeExitError ? e.stderr : '';
      if (/No usable sandbox/.test(stderr)) return { pages: new Map(), count: 0, notDrawn: { stderrLine: firstStderrLine(stderr) } };
      const line = firstStderrLine(stderr);
      throw new CliExit(`template read: the browser did not draw the pages: ${e instanceof Error ? e.message : String(e)}${line ? ` — ${line}` : ''}.`, 1);
    }
    if (!result || !result.ok) throw new CliExit(`template read: refused ${path.basename(pdfFile)}: ${result?.error || 'pdf.js could not read the file'}`, 1);
    const count = Number(result.count);
    if (!Number.isInteger(count) || count <= 0) throw new CliExit('template read: the PDF has no pages.', 1);
    const pages = new Map<string, Buffer>();
    for (const [n, b64] of Object.entries(result.pages ?? {})) {
      const k = Number(n);
      if (k >= 1 && k <= count && typeof b64 === 'string' && b64.length) pages.set(`page-${k}.png`, Buffer.from(b64, 'base64'));
    }
    if (expectedPages !== undefined && count !== expectedPages) return { pages, count };
    if (pages.size !== count) throw new CliExit(`template read: the browser drew ${pages.size} of ${count} pages.`, 1);
    return { pages, count };
  } finally {
    killTrackedGroups();
    removeDir(tmp);
    untrackDir(tmp);
  }
}
