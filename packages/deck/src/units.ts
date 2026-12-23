// Reading a table's unit once, shared by deck draft and the label check.

export interface CellNumber { value: number; unit: string; raw: string }

const CURRENCY_CODES = new Set([
  'USD', 'GBP', 'EUR', 'JPY', 'CNY', 'RMB', 'AUD', 'CAD', 'CHF', 'HKD', 'SGD', 'KRW',
  'INR', 'NZD', 'SEK', 'NOK', 'DKK', 'THB', 'MYR', 'IDR', 'PHP', 'VND', 'ZAR', 'BRL',
  'MXN', 'RUB', 'TRY', 'PLN', 'TWD', 'AED', 'SAR', 'ILS', 'CZK', 'HUF', 'RON', 'BGN',
]);
const CURRENCY_SYMBOLS = 'S\\$|US\\$|HK\\$|NT\\$|A\\$|C\\$|[$€£¥￥]';
const CURRENCY_SYMBOL_FULL = new RegExp(`^(?:${CURRENCY_SYMBOLS})$`);
// Units of measure, counted in half- or full-width brackets over a heading, never years, ranges or remarks.
// Count words (parcels, people, tickets, items, pieces, and the Chinese counters) are not units for the choice.
const UNIT_RE = /^(?:%|％|‰|percent|per\s+cent|pp|bps|mm?|cm|km|μm|µm|nm|ft|yd|mi|mg|g|kg|t|lb|lbs|oz|ton|tons|tonne|tonnes|ms|sec|secs|second|seconds|min|mins|minute|minutes|hr|hrs|hour|hours|d|day|days|wk|week|weeks|mo|month|months|yr|year|years|ml|cl|dl|l|gal|gallon|gallons|m2|m²|cm2|cm²|km2|km²|sq\s*m|sq\s*km|sq\s*ft|ha|acre|acres|m3|m³|ft3|km\/h|kmh|mph|m\/s|mps|fps|rpm|kw|mw|gw|w|watt|watts|kwh|mwh|gwh|v|kv|ma|ah|mah|hz|khz|mhz|ghz|b|kb|mb|gb|tb|pb|byte|bytes|bit|bits|°c|°f|℃|℉|kelvin|元|万元|亿元|块|角|分|美元|欧元|英镑|日元|人民币|港元|台币|秒|分钟|小时|天|日|周|月|年|米|公里|千米|厘米|毫米|千克|公斤|克|吨|升|毫升|平方米|平方公里|立方米|公顷|度|摄氏度|华氏度|瓦|千瓦|兆瓦|伏|安|赫兹|字节|千字节|兆字节|吉字节|人时|工时|台时)$/i;
const NOT_UNITS = new Set(['in', 'no', 'per']);

/** A bracketed word or cell suffix is a unit only when it is a currency, a percent or a unit of measure. */
export function knownUnit(raw: string): string {
  const s = raw.trim().replace(/\s+/g, ' ');
  if (!s) return '';
  if (/^[%％]$/.test(s)) return '%';
  if (CURRENCY_SYMBOL_FULL.test(s)) return s;
  if (/^[A-Z]{3}$/.test(s) && CURRENCY_CODES.has(s)) return s;
  const scaled = /^([A-Z]{3})\s+(thousand|million|billion|k|m|bn|mn)$/.exec(s);
  if (scaled && CURRENCY_CODES.has(scaled[1]!)) return s;
  // A single letter (A, B, s, a) can be read two ways, and so can in, no and per.
  if (/^[A-Za-z]$/.test(s) || NOT_UNITS.has(s.toLowerCase())) return '';
  return UNIT_RE.test(s) ? s : '';
}
export function headingUnit(heading: string): string {
  for (const m of heading.matchAll(/[(（]([^()（）]+)[)）]/g)) {
    const unit = knownUnit(m[1]!);
    if (unit) return unit;
  }
  return '';
}
/** Every unit-like word the heading holds (its bracketed words, and % or a currency written in it), for the label check. */
export function headingLabels(heading: string): string[] {
  const out = new Set<string>();
  for (const m of heading.matchAll(/[(（]([^()（）]+)[)）]/g)) {
    const s = m[1].trim().replace(/\s+/g, ' ');
    if (s) out.add(s);
  }
  if (/[%％]/.test(heading)) out.add('%');
  for (const m of heading.matchAll(new RegExp(`(?:${CURRENCY_SYMBOLS})|\\b(?:${[...CURRENCY_CODES].join('|')})\\b`, 'g'))) out.add(m[0]);
  for (const m of heading.matchAll(/[\p{L}\p{N}]+/gu)) {
    const w = m[0];
    if (w.length < 2) continue;
    out.add(w);
    if (w.toLowerCase() !== w) out.add(w.toLowerCase());
  }
  return [...out];
}
export function cellNumber(cell: string): CellNumber | null {
  const s = cell.trim();
  const m = /^([-\u2212+]?)\s*(S\$|US\$|[$€£¥￥])?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(%|[A-Za-z\u4e00-\u9fff]{1,12})?$/.exec(s);
  if (!m) return null;
  const value = Number(m[3]!.replaceAll(',', ''));
  if (!Number.isFinite(value)) return null;
  const sign = m[1] === '-' || m[1] === '\u2212' ? -1 : 1;
  return { value: sign * value, unit: `${m[2] ?? ''}${m[4] ?? ''}`.trim(), raw: s };
}
export function cellUnit(cell: string): string {
  return cellNumber(cell)?.unit ?? '';
}
export function amountsOf(nums: CellNumber[], unit: string): boolean {
  // A count word does not make the numbers amounts; they must carry a real unit or an amount's own form.
  if (unit && knownUnit(unit)) return true;
  if (nums.some((n) => /[.,]/.test(n.raw))) return true;
  const values = nums.map((n) => n.value);
  if (!values.every((v) => Number.isInteger(v))) return false;
  const digits = values.map((v) => String(Math.abs(v)).length);
  if (new Set(digits).size < 2) return false;
  const followByOne = values.every((v, i) => i === 0 || Math.abs(v - values[i - 1]!) === 1);
  return !followByOne;
}
