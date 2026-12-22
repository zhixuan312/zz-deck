// Drawing their PDF pages with pdf.js inside the Chrome-family browser the package already finds for deck check.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { CliExit } from '../fail.ts';
import { PAYLOAD } from '../config.ts';

export const PAGE_WIDTH = 960;

class ChromeExitError extends Error {
  constructor(public code: number | null, public stderr: string) { super(`the browser exited (${code})`); }
}

function firstStderrLine(stderr: string): string {
  return stderr.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? '';
}

export function screenshot(url: string, size: [number, number], outFile: string, extra: string[] = []): boolean {
  const exe = findBrowser();
  if (!exe) return false;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-shot-'));
  try {
    const profile = path.join(tmp, 'profile');
    const cmd = ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
      `--user-data-dir=${profile}`, `--window-size=${size[0]},${size[1]}`, '--virtual-time-budget=8000', ...extra, `--screenshot=${outFile}`, url];
    if (typeof process.getuid === 'function' && process.getuid() === 0) cmd.unshift('--no-sandbox');
    spawnSync(exe, cmd, { timeout: 120000, maxBuffer: 64 * 1024 * 1024 });
    return fs.existsSync(outFile) && fs.statSync(outFile).size > 0;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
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
  const profile = path.join(tmp, 'profile');
  const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'];
  if (typeof process.getuid === 'function' && process.getuid() === 0) args.unshift('--no-sandbox');
  const child = spawn(exe, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  try {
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
    const ws = new WebSocket(target);
    await new Promise<void>((resolve, reject) => { ws.addEventListener('open', () => resolve()); ws.addEventListener('error', () => reject(new Error('cannot speak to the browser'))); });
    let nextId = 1;
    const send = (method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> => new Promise((resolve, reject) => {
      const id = nextId++;
      const listener = (ev: MessageEvent): void => {
        const msg = JSON.parse(String(ev.data)) as { id?: number; result?: Record<string, unknown>; error?: { message?: string } };
        if (msg.id !== id) return;
        ws.removeEventListener('message', listener);
        if (msg.error) reject(new Error(msg.error.message ?? 'browser error')); else resolve(msg.result ?? {});
      };
      ws.addEventListener('message', listener);
      ws.send(JSON.stringify({ id, method, params }));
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
    ws.close();
    return result.value;
  } finally {
    try { child.kill('SIGKILL'); } catch { /* already gone */ }
    await new Promise((r) => setTimeout(r, 150));
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* the browser may still be closing */ }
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
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
