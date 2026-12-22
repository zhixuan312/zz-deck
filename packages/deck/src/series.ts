// The figure-data rules shared by the slides (assemble) and the document (markdown), exactly as check_series in 2.5.1.
import { isPyNumber, numValue } from './py.ts';

const keyError = (key: string): never => { throw new Error(`'${key}'`); };

function get(obj: unknown, key: string): unknown {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error(`'${Array.isArray(obj) ? 'list' : typeof obj}' object is not subscriptable`);
  }
  const rec = obj as Record<string, unknown>;
  if (!(key in rec)) keyError(key);
  return rec[key];
}

export function checkSeries(kind: string, data: unknown): void {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('Supply a JSON object.');
  if (!['line', 'bars', 'columns', 'heat', 'stacked', 'grouped'].includes(kind)) return;
  const rec = data as Record<string, unknown>;
  let length: number;
  let rows: unknown[];
  if (kind === 'line') {
    const x = get(rec, 'x');
    if (typeof x !== 'string' && !Array.isArray(x)) throw new Error(`object of type '${typeof x === 'string' ? 'str' : typeof x}' has no len()`);
    length = Array.isArray(x) ? x.length : Array.from(x).length;
    if (length < 2) throw new Error('Supply at least two dates.');
    const series = get(rec, 'series');
    if (!Array.isArray(series)) throw new Error("'series' object is not iterable");
    rows = series.map((s) => get(s, 'values'));
  } else if (kind === 'bars' || kind === 'columns') {
    const items = get(rec, 'items');
    if (!Array.isArray(items)) throw new Error("'items' object is not iterable");
    length = 1;
    rows = items.map((r) => [(r as unknown[])[1]]);
  } else if (kind === 'heat') {
    const cols = get(rec, 'cols');
    if (!Array.isArray(cols) && typeof cols !== 'string') throw new Error(`object of type '${typeof cols}' has no len()`);
    length = Array.isArray(cols) ? cols.length : Array.from(cols).length;
    const heatRows = get(rec, 'rows');
    if (!Array.isArray(heatRows)) throw new Error("'rows' object is not iterable");
    rows = heatRows.map((row) => (row as unknown[])[1]);
  } else {
    const series = get(rec, 'series');
    if (!Array.isArray(series) && typeof series !== 'string') throw new Error(`object of type '${typeof series}' has no len()`);
    length = Array.isArray(series) ? series.length : Array.from(series).length;
    const items = get(rec, 'items');
    if (!Array.isArray(items)) throw new Error("'items' object is not iterable");
    rows = items.map((row) => (row as unknown[])[1]);
  }
  if (!rows.length || !length) throw new Error('Supply observations or explain why they are missing.');
  for (const row of rows) {
    if (!Array.isArray(row)) throw new Error('The number of values must match the labels.');
    if (row.length !== length) throw new Error('The number of values must match the labels.');
    for (const v of row) {
      if (v === null && kind !== 'stacked') continue;
      if (!isPyNumber(v)) throw new Error('Use finite numbers. Stacked parts cannot be missing.');
      const n = numValue(v);
      if (!Number.isFinite(n)) throw new Error('Use finite numbers. Stacked parts cannot be missing.');
      if (n < 0 && kind !== 'bars') throw new Error('Use bars for signed values.');
      if ('max' in rec) {
        const max = rec.max;
        if (!isPyNumber(max)) throw new Error(`'>' not supported between instances of '${typeof v === 'object' ? 'float' : typeof v}' and '${typeof max}'`);
        if (Math.abs(n) > numValue(max)) throw new Error('A value exceeds the axis maximum.');
      }
    }
    if (kind === 'stacked' && rec.unit === '%') {
      let sum = 0;
      for (const v of row) {
        if (!isPyNumber(v)) throw new Error("unsupported operand type(s) for +: 'int' and 'NoneType'");
        sum += numValue(v);
      }
      const close = Math.abs(sum - 100) <= Math.max(1e-9 * Math.max(Math.abs(sum), 100), 0.0001);
      if (!close) throw new Error('Percentage parts must total 100.');
    }
  }
}
