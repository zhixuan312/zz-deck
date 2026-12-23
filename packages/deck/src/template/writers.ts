// Named writers: the only way a look string reaches the deck's HTML or CSS. Each takes an allow-list form or escapes its context.
export function isFamilyName(v: unknown): v is string {
  return typeof v === 'string' && v.length <= 64 && /^[\p{L}\p{N} -]+$/u.test(v);
}
export function isWeightValue(v: unknown): v is string {
  return typeof v === 'string' && /^[1-9]00(?: [1-9]00)?$/.test(v);
}
export function isStyleValue(v: unknown): v is string {
  return v === 'normal' || v === 'italic';
}
export function isHexColour(v: unknown): v is string {
  return typeof v === 'string' && /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v);
}
export function isColourValue(v: unknown): v is string {
  return typeof v === 'string' && (v === 'transparent' || isHexColour(v));
}
export function isStackValue(v: unknown): v is string {
  if (typeof v !== 'string' || v.trim().length === 0 || v.length > 400 || !/^[\p{L}\p{N} ,"'()._-]+$/u.test(v)) return false;
  let quote = '';
  for (const ch of v) {
    if (quote) { if (ch === quote) quote = ''; }
    else if (ch === '"' || ch === "'") quote = ch;
  }
  return quote === '';
}
export function isLengthValue(v: unknown): v is string {
  return typeof v === 'string' && v.length <= 120 && /^[0-9a-zA-Z.%()/\s,+-]+$/.test(v) && (v.match(/\(/g)?.length ?? 0) === (v.match(/\)/g)?.length ?? 0);
}
export function isCustomName(v: unknown): v is string {
  return typeof v === 'string' && /^[a-z][a-z0-9-]*$/.test(v);
}

// Text for the terminal: control characters shown as \xNN so no escape reaches the console; newlines stay.
export function terminalText(v: unknown): string {
  let out = '';
  for (const ch of String(v)) {
    const code = ch.codePointAt(0)!;
    if ((code < 0x20 && code !== 0x0a) || code === 0x7f || (code >= 0x80 && code <= 0x9f)) out += `\\x${code.toString(16).padStart(2, '0')}`;
    else out += ch;
  }
  return out;
}
export function htmlText(v: unknown): string {
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
export function htmlAttr(v: unknown): string {
  return htmlText(v).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
export function cssString(v: unknown): string {
  const s = String(v);
  let out = '"';
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    if (ch === '"' || ch === '\\' || ch === '<' || ch === '>' || ch === '&' || code < 0x20 || code === 0x7f) out += `\\${code.toString(16)} `;
    else out += ch;
  }
  return out + '"';
}
function fail(kind: string, v: unknown): never {
  throw new Error(`A look value does not fit the ${kind} writer: ${String(v).slice(0, 40)}`);
}
export function cssColor(v: unknown): string {
  if (!isColourValue(v)) fail('colour', v);
  return v;
}
export function cssStack(v: unknown): string {
  if (!isStackValue(v)) fail('font stack', v);
  return v;
}
export function cssLength(v: unknown): string {
  if (!isLengthValue(v)) fail('length', v);
  return v;
}
export function cssNumber(v: unknown): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail('number', v);
  return String(v);
}

export function cssKeyword(v: unknown, allowed: readonly string[]): string {
  if (typeof v !== 'string' || !allowed.includes(v)) fail('keyword', v);
  return v;
}
export function cssBoolean(v: unknown): string {
  if (typeof v !== 'boolean') fail('boolean', v);
  return v ? 'true' : 'false';
}
export function cssPositiveNumber(v: unknown): string {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) fail('positive number', v);
  return String(v);
}
export function cssPx(v: unknown): string {
  return `${cssNumber(v)}px`;
}
export function cssFamily(v: unknown): string {
  if (!isFamilyName(v)) fail('family name', v);
  return cssString(v);
}
export function cssWeight(v: unknown): string {
  if (!isWeightValue(v)) fail('weight', v);
  return v;
}
export function cssStyle(v: unknown): string {
  if (!isStyleValue(v)) fail('style', v);
  return v;
}
export function cssCustomName(v: unknown): string {
  if (!isCustomName(v)) fail('CSS name', v);
  return v;
}
export function base64Text(v: string): string {
  return Buffer.from(v, 'utf8').toString('base64');
}
