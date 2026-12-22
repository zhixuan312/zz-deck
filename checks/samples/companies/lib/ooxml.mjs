// Shared maker helpers: a deterministic zip writer, a local browser for PNG and PDF output, and fixed PDF dates.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';

const CRC = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC[n] = c >>> 0;
}
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

// A zip with fixed timestamps and a fixed entry order, so repeating a build writes the same bytes.
export function zip(parts) {
  const names = Object.keys(parts).sort((a, b) => {
    const rank = (n) => (n === '[Content_Types].xml' ? 0 : n === '_rels/.rels' ? 1 : 2);
    return rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0);
  });
  const chunks = [], central = [];
  let offset = 0;
  const time = 21440, date = 17522; // 2014-03-18 10:30:00
  for (const name of names) {
    const raw = Buffer.isBuffer(parts[name]) ? parts[name] : Buffer.from(parts[name], 'utf8');
    const body = zlib.deflateRawSync(raw, { level: 9 });
    const filename = Buffer.from(name, 'utf8');
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8); local.writeUInt16LE(time, 10); local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(filename.length, 26); local.writeUInt16LE(0, 28);
    chunks.push(local, filename, body);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(8, 10); cd.writeUInt16LE(time, 12); cd.writeUInt16LE(date, 14);
    cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(body.length, 20); cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(filename.length, 28); cd.writeUInt16LE(0, 30); cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34); cd.writeUInt16LE(0, 36); cd.writeUInt32LE(0o644 << 16, 38);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, filename);
    offset += local.length + filename.length + body.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6);
  end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
  return Buffer.concat([...chunks, dir, end]);
}

export function chromePath() {
  const candidates = [
    process.env.DECK_BROWSER,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  ].filter(Boolean);
  for (const p of candidates) if (fs.existsSync(p)) return p;
  const caches = [path.join(os.homedir(), 'Library/Caches/ms-playwright'), path.join(os.homedir(), '.cache/ms-playwright')];
  for (const c of caches) {
    if (!fs.existsSync(c)) continue;
    for (const d of fs.readdirSync(c).filter((x) => x.startsWith('chromium-')).sort().reverse()) {
      const p = path.join(c, d, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium');
      if (fs.existsSync(p)) return p;
    }
  }
  throw new Error('No Chrome-family browser found for rendering: set DECK_BROWSER');
}

function withTemp(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-company-'));
  try { return fn(dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function chrome(args) {
  return withTemp((dir) => {
    const profile = path.join(dir, 'profile');
    const r = spawnSync(chromePath(), ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-sandbox',
      `--user-data-dir=${profile}`, ...args], { encoding: 'utf8', timeout: 120000 });
    return r;
  });
}

// Draw an HTML page (usually one SVG) into a transparent PNG of the given size.
export function screenshot(html, width, height, out) {
  const result = withTemp((dir) => {
    const page = path.join(dir, 'page.html');
    fs.writeFileSync(page, html);
    const tmp = path.join(dir, 'shot.png');
    const r = spawnSync(chromePath(), ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-sandbox',
      '--virtual-time-budget=2000', '--default-background-color=00000000',
      `--window-size=${width},${height}`, `--screenshot=${tmp}`, 'file://' + page], { encoding: 'utf8', timeout: 120000 });
    if (!fs.existsSync(tmp)) throw new Error('Chrome screenshot failed: ' + (r.stderr || r.stdout).slice(0, 400));
    return fs.readFileSync(tmp);
  });
  fs.writeFileSync(out, result);
  return result;
}

// Print an HTML page to PDF, then fix the two dates so repeating a build writes the same bytes.
export function printPdf(htmlPath, out) {
  const raw = withTemp((dir) => {
    const tmp = path.join(dir, 'out.pdf');
    const r = chrome(['--no-pdf-header-footer', `--print-to-pdf=${tmp}`, 'file://' + path.resolve(htmlPath)]);
    if (!fs.existsSync(tmp)) throw new Error('Chrome print failed: ' + (r.stderr || r.stdout).slice(0, 400));
    return fs.readFileSync(tmp);
  });
  let s = raw.toString('latin1');
  s = s.replace(/\/CreationDate \(D:[^)]*\)/g, '/CreationDate (D:20261222000000+00\'00\')');
  s = s.replace(/\/ModDate \(D:[^)]*\)/g, '/ModDate (D:20261222000000+00\'00\')');
  fs.writeFileSync(out, Buffer.from(s, 'latin1'));
}

export function writeHtmlScreenshot(htmlPath, width, height, out) {
  const result = withTemp((dir) => {
    const tmp = path.join(dir, 'shot.png');
    const r = spawnSync(chromePath(), ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-sandbox',
      `--user-data-dir=${path.join(dir, 'profile')}`, '--default-background-color=00000000',
      `--window-size=${width},${height}`, `--screenshot=${tmp}`, 'file://' + path.resolve(htmlPath)], { encoding: 'utf8', timeout: 120000 });
    if (!fs.existsSync(tmp)) throw new Error('Chrome screenshot failed: ' + (r.stderr || r.stdout).slice(0, 400));
    return fs.readFileSync(tmp);
  });
  fs.writeFileSync(out, result);
  return result;
}
