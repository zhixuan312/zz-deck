// Small helpers that keep the port's text, number, JSON and path behaviour identical to the Python 2.5.1 engine.
import fs from 'node:fs';
import path from 'node:path';

export function htmlEscape(value: unknown, quote = true): string {
  let s = String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  if (quote) s = s.replaceAll('"', '&quot;').replaceAll("'", '&#x27;');
  return s;
}

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', iexcl: '\u00a1', cent: '\u00a2', pound: '\u00a3',
  curren: '\u00a4', yen: '\u00a5', brvbar: '\u00a6', sect: '\u00a7', uml: '\u00a8', copy: '\u00a9', ordf: '\u00aa',
  laquo: '\u00ab', not: '\u00ac', shy: '\u00ad', reg: '\u00ae', macr: '\u00af', deg: '\u00b0', plusmn: '\u00b1',
  sup2: '\u00b2', sup3: '\u00b3', acute: '\u00b4', micro: '\u00b5', para: '\u00b6', middot: '\u00b7', cedil: '\u00b8',
  sup1: '\u00b9', ordm: '\u00ba', raquo: '\u00bb', frac14: '\u00bc', frac12: '\u00bd', frac34: '\u00be', iquest: '\u00bf',
  times: '\u00d7', divide: '\u00f7', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', zwnj: '\u200c', zwj: '\u200d',
  lrm: '\u200e', rlm: '\u200f', ndash: '\u2013', mdash: '\u2014', lsquo: '\u2018', rsquo: '\u2019', sbquo: '\u201a',
  ldquo: '\u201c', rdquo: '\u201d', bdquo: '\u201e', dagger: '\u2020', Dagger: '\u2021', bull: '\u2022', hellip: '\u2026',
  permil: '\u2030', lsaquo: '\u2039', rsaquo: '\u203a', euro: '\u20ac', trade: '\u2122', larr: '\u2190', uarr: '\u2191',
  rarr: '\u2192', darr: '\u2193', harr: '\u2194', crarr: '\u21b5', le: '\u2264', ge: '\u2265', ne: '\u2260',
  equiv: '\u2261', minus: '\u2212', infin: '\u221e', asymp: '\u2248', sum: '\u2211', prod: '\u220f', radic: '\u221a',
  int: '\u222b', part: '\u2202', nabla: '\u2207', isin: '\u2208', notin: '\u2209', ni: '\u220b', empty: '\u2205',
  and: '\u2227', or: '\u2228', cap: '\u2229', cup: '\u222a', sub: '\u2282', sup: '\u2283', sube: '\u2286', supe: '\u2287',
  oplus: '\u2295', otimes: '\u2297', perp: '\u22a5', sdot: '\u22c5', alpha: '\u03b1', beta: '\u03b2', gamma: '\u03b3',
  delta: '\u03b4', epsilon: '\u03b5', zeta: '\u03b6', eta: '\u03b7', theta: '\u03b8', iota: '\u03b9', kappa: '\u03ba',
  lambda: '\u03bb', mu: '\u03bc', nu: '\u03bd', xi: '\u03be', omicron: '\u03bf', pi: '\u03c0', rho: '\u03c1',
  sigma: '\u03c3', tau: '\u03c4', upsilon: '\u03c5', phi: '\u03c6', chi: '\u03c7', psi: '\u03c8', omega: '\u03c9',
  Alpha: '\u0391', Beta: '\u0392', Gamma: '\u0393', Delta: '\u0394', Epsilon: '\u0395', Zeta: '\u0396', Eta: '\u0397',
  Theta: '\u0398', Iota: '\u0399', Kappa: '\u039a', Lambda: '\u039b', Mu: '\u039c', Nu: '\u039d', Xi: '\u039e',
  Omicron: '\u039f', Pi: '\u03a0', Rho: '\u03a1', Sigma: '\u03a3', Tau: '\u03a4', Upsilon: '\u03a5', Phi: '\u03a6',
  Chi: '\u03a7', Psi: '\u03a8', Omega: '\u03a9',
};
const WIN1252: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02c6,
  0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c,
  0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a,
  0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178,
};

function numericRef(code: number): string {
  if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '\ufffd';
  if (WIN1252[code] !== undefined) code = WIN1252[code]!;
  return String.fromCodePoint(code);
}

export function htmlUnescape(value: unknown): string {
  const s = String(value);
  return s.replace(/&(#[0-9]+;?|#[xX][0-9a-fA-F]+;?|[^\t\n\f <&#;]{1,32};?)/g, (whole, ref: string) => {
    if (ref[0] === '#') {
      const hex = ref[1] === 'x' || ref[1] === 'X';
      const digits = ref.slice(hex ? 2 : 1).replace(/;$/, '');
      const code = parseInt(digits, hex ? 16 : 10);
      return Number.isFinite(code) ? numericRef(code) : whole;
    }
    if (Object.hasOwn(NAMED, ref)) return NAMED[ref]!;
    if (ref.endsWith(';')) {
      const name = ref.slice(0, -1);
      if (Object.hasOwn(NAMED, name)) return NAMED[name]!;
    }
    for (let len = ref.length - 1; len >= 2; len--) {
      const prefix = ref.slice(0, len);
      if (Object.hasOwn(NAMED, prefix)) return NAMED[prefix]! + ref.slice(len);
    }
    return whole;
  });
}

export function pyRound(x: number): number {
  const floor = Math.floor(x);
  const diff = x - floor;
  if (diff > 0.5) return floor + 1;
  if (diff < 0.5) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

export function expandTabs(text: string, size = 8): string {
  let out = '', col = 0;
  for (const ch of text) {
    if (ch === '\t') { const n = size - (col % size); out += ' '.repeat(n); col += n; }
    else { out += ch; if (ch === '\n' || ch === '\r') col = 0; else col++; }
  }
  return out;
}

export const cpLen = (s: string) => Array.from(s).length;

export function stripChars(s: string, chars: string): string {
  let a = 0, b = s.length;
  while (a < b && chars.includes(s[a]!)) a++;
  while (b > a && chars.includes(s[b - 1]!)) b--;
  return s.slice(a, b);
}

export function splitWhitespace(s: string): string[] {
  const t = s.trim();
  return t ? t.split(/\s+/u) : [];
}

export function isFile(p: string): boolean {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}

/** Python Path.resolve(strict=False): absolute, with symlinks resolved for the part that exists. */
export function pyResolve(p: string): string {
  const abs = path.resolve(p);
  let cur = abs;
  const tail: string[] = [];
  while (!fs.existsSync(cur)) {
    const dir = path.dirname(cur);
    if (dir === cur) break;
    tail.unshift(path.basename(cur));
    cur = dir;
  }
  let real = cur;
  try { real = fs.realpathSync.native(cur); } catch { /* keep cur */ }
  return tail.length ? path.join(real, ...tail) : real;
}

/** Python's `Path(parent) / child`: an absolute child replaces the parent. */
export function pyPathJoin(parent: string, child: string): string {
  return path.isAbsolute(child) ? child : path.join(parent, child);
}

/** A float parsed from JSON: Python keeps int and float apart, and prints a float with its point. */
export class PyFloat {
  constructor(public readonly value: number) {}
  valueOf(): number { return this.value; }
  toString(): string { return pyFloatRepr(this.value); }
}

export const isPyFloat = (v: unknown): v is PyFloat => v instanceof PyFloat;
export const isPyNumber = (v: unknown): v is number | PyFloat => typeof v === 'number' || v instanceof PyFloat;
export const numValue = (v: number | PyFloat): number => (v instanceof PyFloat ? v.value : v);

export function pyFloatRepr(v: number): string {
  if (Number.isNaN(v)) return 'NaN';
  if (v === Infinity) return 'Infinity';
  if (v === -Infinity) return '-Infinity';
  if (Object.is(v, -0)) return '-0.0';
  const abs = Math.abs(v);
  if (abs !== 0 && (abs < 1e-4 || abs >= 1e16)) {
    const [mant, exp] = v.toExponential().split('e') as [string, string];
    const sign = exp[0];
    const digits = exp.slice(1).padStart(2, '0');
    return `${mant}e${sign}${digits}`;
  }
  let s = String(v);
  if (!s.includes('.')) s += '.0';
  return s;
}

/** Python format(v, 'f'): six places after the point by default. */
export function pyFormatFixed(v: number): string {
  const s = v.toFixed(6);
  if (!s.includes('e') && !s.includes('E')) return s;
  // toFixed switches to exponential at 1e21; expand it as Python's 'f' does.
  const neg = s.startsWith('-');
  const body = neg ? s.slice(1) : s;
  const [mant, expStr] = body.toLowerCase().split('e') as [string, string];
  const exp = parseInt(expStr, 10);
  const digits = (mant.split('.')[0] ?? '0') + (mant.split('.')[1] ?? '');
  const point = 1 + exp;
  let out: string;
  if (point <= 0) out = '0.' + '0'.repeat(-point) + digits;
  else if (point >= digits.length) out = digits + '0'.repeat(point - digits.length) + '.000000';
  else out = digits.slice(0, point) + '.' + digits.slice(point);
  return (neg ? '-' : '') + out;
}

function jsonEscapeString(s: string, ensureAscii: boolean): string {
  let out = '"';
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\b') out += '\\b';
    else if (ch === '\f') out += '\\f';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (cp < 0x20) out += '\\u' + cp.toString(16).padStart(4, '0');
    else if (ensureAscii && cp > 0x7e) {
      if (cp > 0xffff) {
        const v = cp - 0x10000;
        out += '\\u' + (0xd800 + (v >> 10)).toString(16).padStart(4, '0') + '\\u' + (0xdc00 + (v & 0x3ff)).toString(16).padStart(4, '0');
      } else out += '\\u' + cp.toString(16).padStart(4, '0');
    } else out += ch;
  }
  return out + '"';
}

export function pyJsonDumps(value: unknown, { ensureAscii = true }: { ensureAscii?: boolean } = {}): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return Number.isNaN(value) ? 'NaN' : value > 0 ? 'Infinity' : '-Infinity';
    return Number.isInteger(value) ? String(value) : pyFloatRepr(value);
  }
  if (value instanceof PyFloat) return pyFloatRepr(value.value);
  if (typeof value === 'string') return jsonEscapeString(value, ensureAscii);
  if (Array.isArray(value)) return '[' + value.map((v) => pyJsonDumps(v, { ensureAscii })).join(', ') + ']';
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    return '{' + entries.map(([k, v]) => `${jsonEscapeString(k, ensureAscii)}: ${pyJsonDumps(v, { ensureAscii })}`).join(', ') + '}';
  }
  throw new TypeError(`Object of type ${typeof value} is not JSON serializable`);
}

class JsonError extends Error {}

function jsonPos(text: string, at: number): string {
  let line = 1, col = 1;
  for (let i = 0; i < at && i < text.length; i++) {
    if (text[i] === '\n') { line++; col = 1; } else col++;
  }
  return `: line ${line} column ${col} (char ${at})`;
}

export function pyJsonLoads(text: string): unknown {
  let i = 0;
  const n = text.length;
  const fail = (msg: string, at = i): never => { throw new JsonError(msg + jsonPos(text, at)); };
  const ws = () => { while (i < n && ' \t\n\r'.includes(text[i]!)) i++; };
  const string = (): string => {
    const start = i;
    i++;
    let out = '';
    while (i < n) {
      const ch = text[i]!;
      if (ch === '"') { i++; return out; }
      if (ch === '\\') {
        i++;
        if (i >= n) fail('Unterminated string starting at', start);
        const e = text[i++]!;
        if (e === '"' || e === '\\' || e === '/') out += e;
        else if (e === 'b') out += '\b';
        else if (e === 'f') out += '\f';
        else if (e === 'n') out += '\n';
        else if (e === 'r') out += '\r';
        else if (e === 't') out += '\t';
        else if (e === 'u') {
          const hex = text.slice(i, i + 4);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('Invalid \\uXXXX escape', i - 2);
          let cp = parseInt(hex, 16);
          i += 4;
          if (cp >= 0xd800 && cp <= 0xdbff && text.slice(i, i + 2) === '\\u') {
            const lowHex = text.slice(i + 2, i + 6);
            if (/^[0-9a-fA-F]{4}$/.test(lowHex)) {
              const low = parseInt(lowHex, 16);
              if (low >= 0xdc00 && low <= 0xdfff) { cp = 0x10000 + ((cp - 0xd800) << 10) + (low - 0xdc00); i += 6; }
            }
          }
          out += String.fromCodePoint(cp);
        } else fail('Invalid \\escape', i - 1);
        continue;
      }
      if (ch.charCodeAt(0) < 0x20) fail('Invalid control character at', i);
      out += ch;
      i++;
    }
    return fail('Unterminated string starting at', start);
  };
  const number = (): number | PyFloat => {
    const m = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?/.exec(text.slice(i));
    if (!m) fail('Expecting value', i);
    const raw = m![0];
    i += raw.length;
    if (/[.eE]/.test(raw)) return new PyFloat(Number(raw));
    const v = Number(raw);
    if (!Number.isSafeInteger(v)) return new PyFloat(v);
    return v;
  };
  const value = (): unknown => {
    ws();
    if (i >= n) fail('Expecting value', i);
    const ch = text[i]!;
    if (ch === '{') {
      i++;
      const obj: Record<string, unknown> = {};
      ws();
      if (text[i] === '}') { i++; return obj; }
      for (;;) {
        ws();
        if (text[i] !== '"') fail('Expecting property name enclosed in double quotes', i);
        const key = string();
        ws();
        if (text[i] !== ':') fail("Expecting ':' delimiter", i);
        i++;
        obj[key] = value();
        ws();
        if (text[i] === '}') { i++; return obj; }
        if (text[i] !== ',') fail("Expecting ',' delimiter", i);
        i++;
      }
    }
    if (ch === '[') {
      i++;
      const arr: unknown[] = [];
      ws();
      if (text[i] === ']') { i++; return arr; }
      for (;;) {
        arr.push(value());
        ws();
        if (text[i] === ']') { i++; return arr; }
        if (text[i] !== ',') fail("Expecting ',' delimiter", i);
        i++;
      }
    }
    if (ch === '"') return string();
    if (text.startsWith('true', i)) { i += 4; return true; }
    if (text.startsWith('false', i)) { i += 5; return false; }
    if (text.startsWith('null', i)) { i += 4; return null; }
    if (text.startsWith('NaN', i)) { i += 3; return new PyFloat(NaN); }
    if (text.startsWith('Infinity', i)) { i += 8; return new PyFloat(Infinity); }
    if (text.startsWith('-Infinity', i)) { i += 9; return new PyFloat(-Infinity); }
    if (ch === '-' || (ch >= '0' && ch <= '9')) return number();
    return fail('Expecting value', i);
  };
  const out = value();
  ws();
  if (i < n) fail('Extra data', i);
  return out;
}
