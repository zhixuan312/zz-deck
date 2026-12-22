// A small, tolerant HTML tokenizer with the events and positions the Python engine's html.parser users rely on.
import { htmlUnescape } from './py.ts';

export type Attr = [string, string | null];

export class HTMLParser {
  protected content = '';
  protected pos = 0;
  protected rawStart = '';
  private lineStarts: number[] = [0];
  private cdata: string | null = null;

  feed(data: string): void {
    this.content = data;
    this.lineStarts = [0];
    for (let i = 0; i < data.length; i++) if (data[i] === '\n') this.lineStarts.push(i + 1);
    this.pos = 0;
    this.parse();
  }

  close(): void { /* everything is parsed during feed */ }

  getpos(): [number, number] {
    const starts = this.lineStarts;
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid]! <= this.pos) lo = mid; else hi = mid - 1;
    }
    return [lo + 1, this.pos - starts[lo]!];
  }

  get_starttag_text(): string { return this.rawStart; }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  handle_starttag(_tag: string, _attrs: Attr[]): void {}
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  handle_endtag(_tag: string): void {}
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  handle_data(_data: string): void {}

  private startend(tag: string, attrs: Attr[]): void {
    this.handle_starttag(tag, attrs);
    this.handle_endtag(tag);
  }

  private parse(): void {
    const s = this.content;
    let i = 0;
    const n = s.length;
    const cdataRaw = (text: string) => text; // script and style data keep character references as written
    const normalData = (text: string) => htmlUnescape(text);

    while (i < n) {
      if (this.cdata) {
        const re = new RegExp(`</\\s*${this.cdata}\\s*>`, 'i');
        const rest = s.slice(i);
        const m = re.exec(rest);
        if (!m) { if (rest) { this.pos = i; this.handle_data(cdataRaw(rest)); } return; }
        const at = i + m.index;
        if (at > i) { this.pos = i; this.handle_data(cdataRaw(s.slice(i, at))); }
        this.cdata = null;
        i = at;
        continue;
      }
      const lt = s.indexOf('<', i);
      if (lt < 0) { if (i < n) { this.pos = i; this.handle_data(normalData(s.slice(i))); } return; }
      if (s.startsWith('<!--', lt)) {
        const end = s.indexOf('-->', lt + 4);
        if (end < 0) return;
        i = end + 3;
        continue;
      }
      if (s[lt + 1] === '!' || s[lt + 1] === '?') {
        const end = s.indexOf('>', lt + 2);
        if (end < 0) return;
        i = end + 1;
        continue;
      }
      if (s[lt + 1] === '/') {
        const m = /^<\/\s*([a-zA-Z][-.a-zA-Z0-9:_]*)\s*>/.exec(s.slice(lt));
        if (!m) { // not an end tag: the `<` is data
          if (lt > i) { this.pos = i; this.handle_data(normalData(s.slice(i, lt))); }
          this.pos = lt; this.handle_data(normalData('<')); i = lt + 1; continue;
        }
        if (lt > i) { this.pos = i; this.handle_data(normalData(s.slice(i, lt))); }
        this.pos = lt;
        this.handle_endtag(m[1]!.toLowerCase());
        i = lt + m[0].length;
        continue;
      }
      if (!/[a-zA-Z]/.test(s[lt + 1] ?? '')) {
        if (lt > i) { this.pos = i; this.handle_data(normalData(s.slice(i, lt))); }
        this.pos = lt; this.handle_data(normalData('<')); i = lt + 1; continue;
      }
      // A start tag: find its `>` outside quotes.
      let j = lt + 1;
      while (j < n && !/[\s/>]/.test(s[j]!)) j++;
      const tag = s.slice(lt + 1, j).toLowerCase();
      const attrs: Attr[] = [];
      let selfClose = false;
      for (;;) {
        while (j < n && /\s/.test(s[j]!)) j++;
        if (j >= n) break;
        if (s[j] === '>') { j++; break; }
        if (s[j] === '/' && s[j + 1] === '>') { selfClose = true; j += 2; break; }
        if (s[j] === '/') { j++; continue; }
        const nameStart = j;
        while (j < n && !/[\s=/>]/.test(s[j]!)) j++;
        const name = s.slice(nameStart, j).toLowerCase();
        while (j < n && /\s/.test(s[j]!)) j++;
        let value: string | null = null;
        if (s[j] === '=') {
          j++;
          while (j < n && /\s/.test(s[j]!)) j++;
          if (s[j] === '"' || s[j] === "'") {
            const q = s[j++]!;
            const start = j;
            while (j < n && s[j] !== q) j++;
            value = htmlUnescape(s.slice(start, j));
            if (j < n) j++;
          } else {
            const start = j;
            while (j < n && !/[\s>]/.test(s[j]!)) j++;
            value = htmlUnescape(s.slice(start, j));
          }
        }
        if (name) attrs.push([name, value]);
      }
      if (lt > i) { this.pos = i; this.handle_data(normalData(s.slice(i, lt))); }
      this.pos = lt;
      this.rawStart = s.slice(lt, j);
      if (selfClose) this.startend(tag, attrs);
      else {
        this.handle_starttag(tag, attrs);
        if (tag === 'script' || tag === 'style') this.cdata = tag;
      }
      i = j;
    }
  }
}
