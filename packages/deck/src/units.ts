// Reading a table's unit once, shared by deck draft and the label check.

export interface CellNumber { value: number; unit: string; raw: string }

const CURRENCY_CODES = new Set([
  'USD', 'GBP', 'EUR', 'JPY', 'CNY', 'RMB', 'AUD', 'CAD', 'CHF', 'HKD', 'SGD', 'KRW',
  'INR', 'NZD', 'SEK', 'NOK', 'DKK', 'THB', 'MYR', 'IDR', 'PHP', 'VND', 'ZAR', 'BRL',
  'MXN', 'RUB', 'TRY', 'PLN', 'TWD', 'AED', 'SAR', 'ILS', 'CZK', 'HUF', 'RON', 'BGN',
]);
const CURRENCY_SYMBOLS = 'S\\$|US\\$|HK\\$|NT\\$|A\\$|C\\$|[$€£¥￥]';
const CURRENCY_SYMBOL_RE = new RegExp(`^(?:${CURRENCY_SYMBOLS})`);
const CURRENCY_CODE_RE = new RegExp(`\\b(?:${[...CURRENCY_CODES].join('|')})\\b`, 'i');
// Units of measure, counted in half- or full-width brackets over a heading, never years, ranges or remarks.
const UNIT_RE = /^(?:%|％|‰|percent|per\s+cent|pp|bps|mm?|cm|km|μm|µm|nm|in|ft|yd|mi|mg|g|kg|t|lb|lbs|oz|ton|tons|tonne|tonnes|ms|s|sec|secs|second|seconds|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|wk|week|weeks|mo|month|months|yr|year|years|ml|cl|dl|l|gal|gallon|gallons|m2|m²|cm2|cm²|km2|km²|sq\s*m|sq\s*km|sq\s*ft|ha|acre|acres|m3|m³|ft3|km\/h|kmh|mph|m\/s|mps|fps|rpm|kw|mw|gw|w|watt|watts|kwh|mwh|gwh|v|kv|a|ma|ah|mah|hz|khz|mhz|ghz|b|kb|mb|gb|tb|pb|byte|bytes|bit|bits|°c|°f|℃|℉|kelvin|units?|items?|pcs|pc|qty|each|元|万元|亿元|块|角|分|美元|欧元|英镑|日元|人民币|港元|台币|件|张|人|人次|次|笔|个|台|套|份|册|本|页|秒|分钟|小时|天|日|周|月|年|米|公里|千米|厘米|毫米|千克|公斤|克|吨|升|毫升|平方米|平方公里|立方米|公顷|度|摄氏度|华氏度|瓦|千瓦|兆瓦|伏|安|赫兹|字节|千字节|兆字节|吉字节|人时|工时|台时)$/i;

/** A bracketed heading word is a unit only when it is a currency, a percent or a unit of measure. */
function knownUnit(raw: string): string {
  const s = raw.trim().replace(/\s+/g, ' ');
  if (!s || /\d/.test(s)) return '';
  if (/^[%％]$/.test(s)) return '%';
  if (CURRENCY_SYMBOL_RE.test(s)) return s;
  if (CURRENCY_CODES.has(s.toUpperCase())) return s;
  const scaled = /^([A-Za-z]{3})\s+(thousand|million|billion|k|m|bn|mn)$/i.exec(s);
  if (scaled && CURRENCY_CODES.has(scaled[1]!.toUpperCase())) return s;
  if (UNIT_RE.test(s)) return s;
  return '';
}
export function headingUnit(heading: string): string {
  for (const m of heading.matchAll(/[(（]([^()（）]+)[)）]/g)) {
    const unit = knownUnit(m[1]!);
    if (unit) return unit;
  }
  if (/[%％]/.test(heading)) return '%';
  const cur = new RegExp(`(?:${CURRENCY_SYMBOLS})|${CURRENCY_CODE_RE.source}`, 'i').exec(heading);
  return cur ? cur[0] : '';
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
  if (unit) return true;
  if (nums.some((n) => /[.,]/.test(n.raw))) return true;
  const values = nums.map((n) => n.value);
  if (!values.every((v) => Number.isInteger(v))) return false;
  const digits = values.map((v) => String(Math.abs(v)).length);
  if (new Set(digits).size < 2) return false;
  const followByOne = values.every((v, i) => i === 0 || Math.abs(v - values[i - 1]!) === 1);
  return !followByOne;
}
