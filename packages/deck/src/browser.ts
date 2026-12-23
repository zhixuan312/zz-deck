// Finding a Chrome-family browser and the shared limits of every browser launch (deck check, page drawing).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const BROWSERS = ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser'];

function which(name: string): string | null {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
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

/** The browser deck check and page drawing use: DECK_BROWSER, or a Chrome family browser already on the machine. */
export function findBrowser(): string | null {
  const named = process.env.DECK_BROWSER;
  if (named) {
    try { return fs.statSync(named).isFile() ? named : null; } catch { return null; }
  }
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
  for (const p of found) {
    try { if (fs.statSync(p).isFile()) return p; } catch { /* keep looking */ }
  }
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser', 'chrome']) {
    const hit = which(name);
    if (hit) return hit;
  }
  return null;
}

/** The upper bound on one browser launch; DECK_CHECK_LIMIT_MS overrides it for a test. */
export function launchLimitMs(): number {
  const configured = Number(process.env.DECK_CHECK_LIMIT_MS);
  return Number.isFinite(configured) && configured > 0 ? configured : 180000;
}

export function isRoot(): boolean {
  return typeof process.getuid === 'function' && process.getuid() === 0;
}

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A DevTools connection to one page: one send() per CDP call; close() rejects every pending call. */
export class CdpSocket {
  private nextId = 1;
  private closed = false;
  private pending = new Map<number, { resolve: (r: Record<string, unknown>) => void; reject: (e: Error) => void }>();

  private constructor(private ws: WebSocket) {
    ws.addEventListener('message', (ev: MessageEvent) => {
      const msg = JSON.parse(String(ev.data)) as { id?: number; result?: Record<string, unknown>; error?: { message?: string } };
      if (msg.id === undefined) return;
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message ?? 'browser error')); else p.resolve(msg.result ?? {});
    });
    ws.addEventListener('close', () => {
      const err = new Error('the browser closed the page');
      for (const p of this.pending.values()) p.reject(err);
      this.pending.clear();
    });
  }

  static open(url: string): Promise<CdpSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.addEventListener('open', () => resolve(new CdpSocket(ws)), { once: true });
      ws.addEventListener('error', () => reject(new Error('cannot speak to the browser')), { once: true });
    });
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
      if (this.closed || this.ws.readyState !== WebSocket.OPEN) { reject(new Error('the browser closed the page')); return; }
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    const err = new Error('the browser closed the page');
    for (const p of this.pending.values()) p.reject(err);
    this.pending.clear();
    try { this.ws.close(); } catch { /* already closed */ }
  }
}
