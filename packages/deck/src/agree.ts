// Slides against the document they cite: a number on a slide should stand in a section its source line cites.
// It reads digits only, and it is a note, not a failure.
import { HTMLParser, type Attr } from './htmlparser.ts';
import { Document } from './markdown.ts';
import { cellUnit, headingLabels } from './units.ts';
import { isPyFloat, isPyNumber, pyFormatFixed, pyJsonLoads, splitWhitespace } from './py.ts';

const FULL_WIDTH = new Map([...'０１２３４５６７８９．，：％'].map((ch, i) => [ch, '0123456789.,:%'[i]!] as [string, string]));
const FIGURE = /(?<![A-Za-z\d.])(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?::\d\d)+|\d+(?:\.\d+)*)/g;

function translateFullWidth(text: string): string {
  let out = '';
  for (const ch of text) out += FULL_WIDTH.get(ch) ?? ch;
  return out;
}

export function figuresIn(text: unknown): string[] {
  const found: string[] = [];
  for (const raw of translateFullWidth(String(text)).match(FIGURE) ?? []) {
    let token = raw.includes(':') ? raw : raw.replaceAll(',', '');
    if ((token.match(/\./g) ?? []).length === 1) {
      let b = token.length;
      while (b > 0 && token[b - 1] === '0') b--;
      token = token.slice(0, b);
      if (token.endsWith('.')) token = token.slice(0, -1);
      if (!token) token = '0';
    }
    found.push(token);
  }
  return found;
}

export function valuesIn(kind: string | null, data: unknown): string[] {
  let got: unknown[];
  try {
    const rec = data as Record<string, unknown>;
    const get = (key: string): unknown => {
      if (rec === null || typeof rec !== 'object' || Array.isArray(rec) || !(key in rec)) throw new Error('KeyError');
      return rec[key];
    };
    if (kind === 'columns' || kind === 'bars' || kind === 'funnel' || kind === 'waterfall') {
      const items = get('items') as unknown[];
      got = items.map((row) => (row as unknown[])[1]);
      if (kind === 'columns' && rec.target) got = got.concat([((rec.target as Record<string, unknown>).value)]);
    } else if (kind === 'grouped' || kind === 'stacked') {
      const items = get('items') as unknown[];
      got = items.flatMap((row) => (row as unknown[])[1] as unknown[]);
    } else if (kind === 'line' || kind === 'radar') {
      const series = get('series') as { values: unknown[] }[];
      got = series.flatMap((s) => s.values);
    } else if (kind === 'heat') {
      const rows = get('rows') as unknown[];
      got = rows.flatMap((row) => (row as unknown[])[1] as unknown[]);
    } else if (kind === 'dots') {
      got = [get('value'), 'total' in (data as object) ? (data as Record<string, unknown>).total : 100];
    } else if (kind === 'scatter') {
      const points = get('points') as unknown[][];
      got = points.filter((point) => point.length > 3 && point[3]).flatMap((point) => point.slice(0, 2));
    } else got = [];
  } catch { return []; }
  return got.filter(isPyNumber).map((v) => {
    const text = isPyFloat(v) ? pyFormatFixed(v.value) : Number.isInteger(v) ? String(v) : pyFormatFixed(v);
    return figuresIn(text)[0] ?? '';
  });
}

interface SlideNow { found: [string, string][]; counts: string[] }
export interface Finding {
  n: number; id: string; value: string; places: string[]; cites: string; elsewhere: string; say?: string;
}

class SlideFigures extends HTMLParser {
  slides: SlideNow[] = [];
  private now: SlideNow | null = null;
  private stack: [string, string][] = [];
  private kind: string | null = null;
  private json: string | null = null;

  constructor(content: string) {
    super();
    this.feed(content);
    this.close();
  }

  private add(place: string, text: string): void {
    if (!this.now) return;
    for (const n of figuresIn(text)) this.now.found.push([n, place]);
  }

  override handle_starttag(tag: string, attrs: Attr[]): void {
    const a: Record<string, string | null> = {};
    for (const [k, v] of attrs) a[k] = v;
    const classes = splitWhitespace(a.class ?? '');
    if (tag === 'section' && classes.includes('slide')) {
      this.now = { found: [], counts: [] };
      this.slides.push(this.now);
      this.stack = [];
      this.add('title', a['aria-label'] ?? '');
    }
    if (!this.now) return;
    if (tag === 'figure' && classes.includes('fig')) {
      this.kind = a['data-fig'] ?? null;
      this.add('figure', a['aria-label'] ?? '');
    }
    if (tag === 'script') this.json = '';
    if (!['br', 'img', 'hr', 'input', 'meta', 'link', 'source', 'path', 'rect', 'circle', 'line'].includes(tag)) {
      const place = classes.includes('notes') ? 'notes'
        : classes.some((c) => c === 'source' || c === 'app') ? 'source'
          : classes.some((c) => c === 'no' || c === 'pin') ? 'count'
            : (tag === 'h1' || tag === 'h2') ? 'title' : '';
      this.stack.push([tag, place]);
    }
  }

  override handle_endtag(tag: string): void {
    if (!this.now) return;
    if (tag === 'script' && this.json !== null) {
      try {
        const data = pyJsonLoads(this.json);
        for (const value of valuesIn(this.kind, data)) this.now.found.push([value, 'figure']);
      } catch { /* invalid JSON adds nothing, as in Python */ }
      this.json = null;
    }
    if (tag === 'figure') this.kind = null;
    for (let k = this.stack.length - 1; k >= 0; k--) {
      if (this.stack[k]![0] === tag) { this.stack.length = k; break; }
    }
    if (tag === 'section') {
      const counts = this.now.counts;
      if (JSON.stringify(counts) !== JSON.stringify(counts.map((_c, k) => String(k + 1)))) {
        for (const c of counts) this.now.found.push([c, 'slide']);
      }
      this.now = null;
    }
  }

  override handle_data(data: string): void {
    if (!this.now) return;
    if (this.json !== null) { this.json += data; return; }
    const places = this.stack.map(([, place]) => place);
    if (places.includes('source')) return;
    if (places.includes('count') && !places.includes('notes')) {
      if (data.trim()) this.now.counts.push(...figuresIn(data));
      return;
    }
    const place = places.includes('notes') ? 'notes' : places.includes('title') ? 'title' : this.kind ? 'figure' : 'slide';
    this.add(place, data);
  }
}

interface SectionInfo { name: string; found: Set<string>; size: number }

function sectionsOf(document: Document): Map<string, SectionInfo> {
  const marks: [number, number, string][] = [];
  for (const m of document.html.matchAll(/<h([1-6]) id="doc-([^"]*)"/g)) {
    marks.push([m.index!, parseInt(m[1]!, 10), m[2]!]);
  }
  const names = new Map<string, string>();
  for (const [, name, anchor] of document.headings) names.set(anchor, name);
  const out = new Map<string, SectionInfo>();
  for (let k = 0; k < marks.length; k++) {
    const [start, level, anchor] = marks[k]!;
    const next = marks.slice(k + 1).find(([, lvl]) => lvl <= level);
    const stop = next ? next[0] : document.html.length;
    const part = document.html.slice(start, stop);
    const found = new Set<string>();
    for (const m of part.matchAll(/<figure class="fig doc-fig" data-fig="([^"]*)"[^>]*><script type="application\/json">(.*?)<\/script>/gs)) {
      try { for (const v of valuesIn(m[1]!, pyJsonLoads(m[2]!))) found.add(v); } catch { /* skip */ }
    }
    const words = Document.words(part.replace(/<script\b.*?<\/script>/gs, ' '));
    for (const v of figuresIn(words)) found.add(v);
    out.set(anchor, { name: names.get(anchor) ?? anchor, found, size: stop - start });
  }
  return out;
}

export function agree(pages: string, entries: { number: number; id: string | null }[], cites: [number, string][], document: Document): [string[], Finding[]] {
  const sections = sectionsOf(document);
  const whole = new Set<string>();
  for (const info of sections.values()) for (const v of info.found) whole.add(v);
  const allWords = Document.words(document.html.replace(/<script\b.*?<\/script>/gs, ' '));
  for (const v of figuresIn(allWords)) whole.add(v);
  const slides = new SlideFigures(pages).slides;
  const findings: Finding[] = [];
  let compared = 0, cited = 0;
  const total = Math.min(entries.length, slides.length);
  for (let idx = 0; idx < total; idx++) {
    const entry = entries[idx]!, slide = slides[idx]!;
    const anchors = cites.filter(([n]) => n === entry.number).map(([, a]) => a);
    if (!anchors.length) continue;
    cited += 1;
    const known = anchors.includes('') ? whole : new Set<string>();
    if (known !== whole) for (const a of anchors) { const info = sections.get(a); if (info) for (const v of info.found) known.add(v); }
    const names = [...new Set(anchors)].filter((a) => sections.has(a)).map((a) => `"${sections.get(a)!.name}"`).join(', ') || 'the document';
    const missing = new Map<string, string[]>();
    for (const [value, place] of slide.found) {
      compared += 1;
      if (!known.has(value)) {
        const places = missing.get(value);
        if (places) places.push(place); else missing.set(value, [place]);
      }
    }
    for (const [value, places] of missing) {
      let elsewhere = '';
      let best: [number, string] | null = null;
      for (const [anchor, info] of sections) {
        if (info.found.has(value) && !anchors.includes(anchor)) {
          if (!best || info.size < best[0] || (info.size === best[0] && info.name < best[1])) best = [info.size, info.name];
        }
      }
      if (best) elsewhere = best[1];
      findings.push({ n: entry.number, id: entry.id ?? '', value, places: [...new Set(places)], cites: names, elsewhere });
    }
  }
  const limit = 'Digits only are compared. A number written as a word, one you worked out, or one from the brief is not found this way: '
    + 'write a worked-out number into the document, or leave the note.';
  const left = entries.length - cited;
  const apart = left ? ` ${left} slide${left !== 1 ? 's' : ''} cite${left === 1 ? 's' : ''} no section and ${left === 1 ? 'was' : 'were'} not compared.` : '';
  if (!cited) {
    return [['Numbers: none compared. No slide\'s source line links to a section of the document, so there was nothing to look a number up in. '
      + 'Link each slide to its section: <p class="source">Source: <a href="#/doc/ADDRESS">Heading</a></p>, with the address that outline prints.'], []];
  }
  if (!findings.length) {
    return [[`Numbers: ${compared} on ${cited} slide${cited !== 1 ? 's' : ''} were looked for in the sections those slides cite, and each was found there.${apart}`, limit], []];
  }
  const by = new Map<number, Finding[]>();
  for (const f of findings) {
    const group = by.get(f.n);
    if (group) group.push(f); else by.set(f.n, [f]);
  }
  const lines = [`Numbers: ${by.size} slide${by.size !== 1 ? 's' : ''} carr${by.size !== 1 ? 'y' : 'ies'} a number that the section it cites does not. `
    + 'Change the slide, change the document, or cite the section that holds the number.'];
  for (const [n, group] of by) {
    const one = (f: Finding) => `${f.value} (${f.places.join(', ')})`;
    let say: string;
    if (group.length <= 3) {
      const what = group.slice(0, -1).map(one).join(', ') + (group.length > 1 ? ' and ' : '') + one(group[group.length - 1]!);
      say = `${what} ${group.length === 1 ? 'is' : 'are'} not in ${group[0]!.cites}.`;
      for (const f of group) if (f.elsewhere) say += ` ${f.value} is in "${f.elsewhere}".`;
    } else {
      const places = [...new Set(group.flatMap((f) => f.places))];
      const more = group.length - 8;
      say = `${group.length} numbers (${places.join(', ')}) are not in ${group[0]!.cites}: `
        + group.slice(0, 8).map((f) => f.value).join(', ') + (more > 0 ? ` and ${more} more` : '') + '.';
    }
    group[0]!.say = say;
    lines.push(`  ${String(n).padStart(2, '0')}  ${group[0]!.id}  ${say}`);
  }
  const out = [...by.values()].map((group) => group[0]!);
  lines.push(`${compared} numbers on ${cited} slide${cited !== 1 ? 's' : ''} were compared.${apart}`);
  lines.push(limit);
  return [lines, out];
}

// Figure labels: the words a figure draws must stand in the document's figure of the same type in the section the slide cites.
interface FigureMark { label: string; series: string | null; value: string }
interface FigureLabels { kind: string; labels: string[]; marks: FigureMark[] }

function figureNumber(v: unknown): string {
  if (!isPyNumber(v)) return '';
  const text = isPyFloat(v) ? pyFormatFixed(v.value) : Number.isInteger(v) ? String(v) : pyFormatFixed(v);
  return figuresIn(text)[0] ?? '';
}
function figureMarks(kind: string, data: unknown): FigureMark[] {
  const marks: FigureMark[] = [];
  try {
    const rec = data as Record<string, unknown>;
    const seriesNames = Array.isArray(rec.series) ? rec.series : [];
    const multi = seriesNames.length > 1;
    const add = (label: unknown, value: unknown, series?: unknown): void => {
      if (typeof label !== 'string' || !label.trim()) return;
      const v = figureNumber(value);
      if (!v) return;
      marks.push({ label: label.trim(), series: multi && typeof series === 'string' ? series.trim() : null, value: v });
    };
    if (['bars', 'columns', 'funnel', 'waterfall'].includes(kind) && Array.isArray(rec.items)) {
      for (const row of rec.items as unknown[]) if (Array.isArray(row)) add(row[0], row[1]);
    } else if (['grouped', 'stacked'].includes(kind) && Array.isArray(rec.items)) {
      for (const row of rec.items as unknown[]) {
        if (Array.isArray(row) && Array.isArray(row[1])) (row[1] as unknown[]).forEach((v, j) => add(row[0], v, seriesNames[j]));
      }
    } else if (kind === 'line' && Array.isArray(rec.series) && Array.isArray(rec.x)) {
      const xs = rec.x as unknown[];
      for (const s of rec.series as unknown[]) {
        if (!s || typeof s !== 'object') continue;
        const q = s as Record<string, unknown>;
        const values = Array.isArray(q.values) ? q.values : [];
        values.forEach((v, i) => add(xs[i], v, q.name));
      }
    }
  } catch { /* no marks to pair */ }
  return marks;
}
function labelStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') {
    if (value.trim()) out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) labelStrings(item, out);
  } else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (['id', 'from', 'to', 'sides', 'via'].includes(key)) continue;
      labelStrings(item, out);
    }
  }
  return out;
}
// The units a table heading or a numeric cell names, matching what deck draft puts in a figure's unit.
function tableLabels(head: string[], rows: string[][]): string[] {
  const out = new Set<string>();
  for (const h of head) {
    out.add(h);
    for (const unit of headingLabels(h)) out.add(unit);
  }
  for (const row of rows) for (const cell of row) {
    out.add(cell);
    const unit = cellUnit(cell);
    if (unit) out.add(unit);
  }
  return [...out];
}

interface DocTable { head: string[]; rows: string[][]; labels: Set<string> }
interface PairFailure { label: string; series: string | null; slide: string; table: string }
const normText = (s: string): string => s.replace(/\s+/g, ' ').trim();
// A row label or column heading may stand on more than one row or column; pairing checks every one of them.
const rowIndexes = (t: DocTable, label: string): number[] => t.rows.flatMap((r, i) => normText(r[0] ?? '') === normText(label) ? [i] : []);
const colIndexes = (t: DocTable, label: string): number[] => t.head.flatMap((h, j) => j >= 1 && normText(h) === normText(label) ? [j] : []);
const rowNumbers = (t: DocTable, i: number): string[] => t.rows[i]!.slice(1).flatMap((c) => figuresIn(c));
const colNumbers = (t: DocTable, j: number): string[] => t.rows.flatMap((r) => figuresIn(r[j] ?? ''));
const uniqueNumbers = (nums: string[]): string[] => [...new Set(nums)];
const listNumbers = (nums: string[]): string => nums.length ? nums.join(', ') : 'no number';
const cellsOf = (t: DocTable, rows: number[], cols: number[]): string[] => rows.flatMap((i) => cols.map((j) => t.rows[i]?.[j] ?? ''));
const cellsTableValue = (cells: string[]): string => {
  const nums = uniqueNumbers(cells.flatMap((c) => figuresIn(c)));
  if (nums.length) return listNumbers(nums);
  return cells.map((c) => c.trim()).filter(Boolean).join('; ') || 'no number';
};
function matchingRowNumbers(t: DocTable, label: string): string[] {
  return uniqueNumbers(rowIndexes(t, label).flatMap((i) => rowNumbers(t, i)));
}
function matchingColNumbers(t: DocTable, label: string): string[] {
  return uniqueNumbers(colIndexes(t, label).flatMap((j) => colNumbers(t, j)));
}
function labelTableValue(t: DocTable, m: FigureMark): string {
  const rows = matchingRowNumbers(t, m.label);
  if (rows.length) return listNumbers(rows);
  const cols = matchingColNumbers(t, m.label);
  if (cols.length) return listNumbers(cols);
  return 'no matching value';
}
function evalRowSingle(t: DocTable, marks: FigureMark[]): PairFailure[] {
  const fails: PairFailure[] = [];
  for (const m of marks) {
    if (!rowIndexes(t, m.label).length) { fails.push({ ...m, slide: m.value, table: labelTableValue(t, m) }); continue; }
    const nums = matchingRowNumbers(t, m.label);
    if (nums.includes(m.value)) continue;
    fails.push({ ...m, slide: m.value, table: listNumbers(nums) });
  }
  return fails;
}
function evalColSingle(t: DocTable, marks: FigureMark[]): PairFailure[] {
  const fails: PairFailure[] = [];
  for (const m of marks) {
    if (!colIndexes(t, m.label).length) { fails.push({ ...m, slide: m.value, table: labelTableValue(t, m) }); continue; }
    const nums = matchingColNumbers(t, m.label);
    if (nums.includes(m.value)) continue;
    fails.push({ ...m, slide: m.value, table: listNumbers(nums) });
  }
  return fails;
}
function crossCells(t: DocTable, label: string, series: string): string[] {
  const byRow = cellsOf(t, rowIndexes(t, label), colIndexes(t, series));
  if (byRow.length) return byRow;
  return cellsOf(t, rowIndexes(t, series), colIndexes(t, label));
}
function evalRowSeries(t: DocTable, marks: FigureMark[]): PairFailure[] {
  const fails: PairFailure[] = [];
  for (const m of marks) {
    if (!m.series) {
      if (rowIndexes(t, m.label).length) {
        const nums = matchingRowNumbers(t, m.label);
        if (nums.includes(m.value)) continue;
        fails.push({ ...m, slide: m.value, table: listNumbers(nums) }); continue;
      }
      fails.push({ ...m, slide: m.value, table: labelTableValue(t, m) }); continue;
    }
    const rows = rowIndexes(t, m.label), cols = colIndexes(t, m.series);
    if (rows.length && cols.length) {
      const cells = cellsOf(t, rows, cols), nums = uniqueNumbers(cells.flatMap((c) => figuresIn(c)));
      if (nums.includes(m.value)) continue;
      fails.push({ ...m, slide: m.value, table: cellsTableValue(cells) }); continue;
    }
    const cells = crossCells(t, m.label, m.series);
    fails.push({ ...m, slide: m.value, table: cells.length ? cellsTableValue(cells) : labelTableValue(t, m) });
  }
  return fails;
}
function evalColSeries(t: DocTable, marks: FigureMark[]): PairFailure[] {
  const fails: PairFailure[] = [];
  for (const m of marks) {
    if (!m.series) {
      if (colIndexes(t, m.label).length) {
        const nums = matchingColNumbers(t, m.label);
        if (nums.includes(m.value)) continue;
        fails.push({ ...m, slide: m.value, table: listNumbers(nums) }); continue;
      }
      fails.push({ ...m, slide: m.value, table: labelTableValue(t, m) }); continue;
    }
    const cols = colIndexes(t, m.label), rows = rowIndexes(t, m.series);
    if (rows.length && cols.length) {
      const cells = cellsOf(t, rows, cols), nums = uniqueNumbers(cells.flatMap((c) => figuresIn(c)));
      if (nums.includes(m.value)) continue;
      fails.push({ ...m, slide: m.value, table: cellsTableValue(cells) }); continue;
    }
    const cells = crossCells(t, m.label, m.series);
    fails.push({ ...m, slide: m.value, table: cells.length ? cellsTableValue(cells) : labelTableValue(t, m) });
  }
  return fails;
}
function pairTable(t: DocTable, marks: FigureMark[], multi: boolean): { ok: boolean; failures: PairFailure[] } {
  const tries = multi ? [() => evalRowSeries(t, marks), () => evalColSeries(t, marks)] : [() => evalRowSingle(t, marks), () => evalColSingle(t, marks)];
  let best: PairFailure[] | null = null;
  for (const fn of tries) {
    const failures = fn();
    if (!failures.length) return { ok: true, failures: [] };
    if (!best || failures.length < best.length) best = failures;
  }
  return { ok: false, failures: best ?? [] };
}

export function labelAgree(pages: string, entries: { number: number; id: string | null }[], cites: [number, string][], document: Document): [string[], Finding[]] {
  interface LabelSlide { figures: FigureLabels[] }
  class SlideLabels extends HTMLParser {
    slides: LabelSlide[] = [];
    private now: LabelSlide | null = null;
    private kind: string | null = null;
    private json: string | null = null;
    constructor(content: string) {
      super();
      this.feed(content);
      this.close();
    }
    override handle_starttag(tag: string, attrs: Attr[]): void {
      const a: Record<string, string | null> = {};
      for (const [k, v] of attrs) a[k] = v;
      const classes = splitWhitespace(a.class ?? '');
      if (tag === 'section' && classes.includes('slide')) this.slides.push(this.now = { figures: [] });
      if (this.now && tag === 'figure' && classes.includes('fig')) { this.kind = a['data-fig'] ?? ''; this.json = null; }
      if (this.now && this.kind !== null && tag === 'script' && a.type === 'application/json') this.json = '';
    }
    override handle_endtag(tag: string): void {
      if (!this.now) return;
      if (tag === 'script' && this.json !== null && this.kind !== null) {
        try {
          const data = pyJsonLoads(this.json);
          this.now.figures.push({ kind: this.kind, labels: [...new Set(labelStrings(data))], marks: figureMarks(this.kind, data) });
        } catch { /* skip */ }
        this.json = null;
      }
      if (tag === 'figure') this.kind = null;
      if (tag === 'section') this.now = null;
    }
    override handle_data(data: string): void {
      if (this.json !== null) this.json += data;
    }
  }
  const slides = new SlideLabels(pages).slides;
  const docLabels = new Map<string, Map<string, Set<string>>>();
  const tablesByAnchor = new Map<string, DocTable[]>();
  const addDoc = (anchor: string, kind: string, labels: string[]): void => {
    let kinds = docLabels.get(anchor);
    if (!kinds) docLabels.set(anchor, kinds = new Map());
    let set = kinds.get(kind);
    if (!set) kinds.set(kind, set = new Set());
    for (const label of labels) set.add(label);
  };
  const addTable = (anchor: string, table: DocTable): void => {
    const list = tablesByAnchor.get(anchor) ?? [];
    list.push(table);
    tablesByAnchor.set(anchor, list);
  };
  const stack: [number, string][] = [];
  for (const part of document.parts) {
    if (part[0] === 'h') {
      while (stack.length && stack[stack.length - 1]![0] >= part[1]) stack.pop();
      stack.push([part[1], part[3]]);
    } else if (part[0] === 'figure') {
      const labels = [...new Set(labelStrings(part[3]))];
      for (const [, anchor] of stack) addDoc(anchor, part[1], labels);
    } else if (part[0] === 'table') {
      const head = part[1], rows = part[2];
      const labels = tableLabels(head, rows);
      const table: DocTable = { head, rows, labels: new Set(labels) };
      for (const [, anchor] of stack) {
        for (const kind of ['bars', 'columns', 'grouped', 'stacked', 'funnel', 'waterfall', 'line']) addDoc(anchor, kind, labels);
        addTable(anchor, table);
      }
    }
  }
  const names = new Map(document.headings.map((h) => [h[2], h[1]]));
  interface PairInfo { slide: string; table: string; series: string | null }
  interface LabelFinding extends Finding { label: string; kind: string; pair?: PairInfo }
  const findings: LabelFinding[] = [];
  let compared = 0, cited = 0;
  const total = Math.min(entries.length, slides.length);
  for (let idx = 0; idx < total; idx++) {
    const entry = entries[idx]!, slide = slides[idx]!;
    const anchors = cites.filter(([n]) => n === entry.number).map(([, a]) => a);
    if (!anchors.length) continue;
    cited += 1;
    const namesOf = [...new Set(anchors)].map((a) => `"${names.get(a) ?? a}"`).join(', ') || 'the document';
    for (const figure of slide.figures) {
      const known = new Set<string>();
      for (const anchor of anchors) for (const label of docLabels.get(anchor)?.get(figure.kind) ?? []) known.add(label);
      for (const label of figure.labels) {
        compared += 1;
        if (known.has(label)) continue;
        findings.push({ n: entry.number, id: entry.id ?? '', value: label, places: ['figure'], cites: namesOf, elsewhere: '', label, kind: figure.kind });
      }
      if (!figure.marks.length) continue;
      const tables = anchors.flatMap((a) => tablesByAnchor.get(a) ?? []);
      if (!tables.length) continue;
      const multi = figure.marks.some((m) => m.series !== null);
      let best: { table: DocTable; failures: PairFailure[] } | null = null;
      let passed = false;
      for (const table of tables) {
        if (!figure.labels.every((label) => table.labels.has(label))) continue;
        const result = pairTable(table, figure.marks, multi);
        if (result.ok) { passed = true; break; }
        if (!best || result.failures.length < best.failures.length) best = { table, failures: result.failures };
      }
      if (!passed && best) {
        for (const f of best.failures) {
          findings.push({
            n: entry.number, id: entry.id ?? '', value: f.slide, places: ['figure'], cites: namesOf, elsewhere: '',
            label: f.label, kind: figure.kind, pair: { slide: f.slide, table: f.table, series: f.series },
          });
        }
      }
    }
  }
  if (!findings.length) return [[], []];
  const by = new Map<number, LabelFinding[]>();
  for (const f of findings) {
    const group = by.get(f.n);
    if (group) group.push(f); else by.set(f.n, [f]);
  }
  const lines = [`Labels: ${by.size} slide${by.size !== 1 ? 's' : ''} carr${by.size !== 1 ? 'y' : 'ies'} a figure label that the section it cites does not have. `
    + 'Change the slide, change the document, or cite the section that holds the label.'];
  for (const [n, group] of by) {
    const one = (f: LabelFinding): string => {
      if (f.pair) {
        const series = f.pair.series ? ` series "${f.pair.series}"` : '';
        return `"${f.label}"${series} (${f.kind} figure) has ${f.pair.slide} on the slide, but the table gives ${f.pair.table} in ${f.cites}`;
      }
      return `"${f.label}" (${f.kind} figure)`;
    };
    const paired = group.some((f) => f.pair);
    const say = paired
      ? `${group.map(one).join('; ')}.`
      : group.length <= 3
        ? group.slice(0, -1).map(one).join(', ') + (group.length > 1 ? ' and ' : '') + one(group[group.length - 1]!) + ` ${group.length === 1 ? 'is' : 'are'} not in ${group[0]!.cites}.`
        : `${group.length} figure labels (${[...new Set(group.map((f) => f.kind))].join(', ')} figure) are not in ${group[0]!.cites}: `
          + group.slice(0, 8).map((f) => `"${f.label}"`).join(', ') + (group.length > 8 ? ` and ${group.length - 8} more` : '') + '.';
    group[0]!.say = say;
    lines.push(`  ${String(n).padStart(2, '0')}  ${group[0]!.id}  ${say}`);
  }
  lines.push(`${compared} labels on ${cited} slide${cited !== 1 ? 's' : ''} were compared.`);
  const out = [...by.values()].map((group) => group[0]!);
  return [lines, out];
}
