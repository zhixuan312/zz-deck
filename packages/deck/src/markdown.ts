// A Markdown file as HTML for the document view: standard library only, nothing dropped in silence.
import fs from 'node:fs';
import path from 'node:path';
import { CliExit, pyOsError } from './fail.ts';
import {
  cpLen, expandTabs, htmlEscape, htmlUnescape, isFile, pyJsonDumps, pyJsonLoads,
  pyPathJoin, splitWhitespace, stripChars,
} from './py.ts';
import { checkSeries } from './series.ts';
import { appendixAt } from './appendix.ts';
import { meta as deckMeta } from './config.ts';

export type FormName = 'plain' | 'cards' | 'rows' | 'steps' | 'columns' | 'tree';
export type ListEntry = [string, string];
export type Part =
  | ['p', string]
  | ['h', number, string, string]
  | ['ol' | 'ul', ListEntry[]]
  | ['table', string[], string[][]]
  | ['quote' | 'note', string]
  | ['figure', string, string, unknown]
  | ['code'];

const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])( +|$)(.*)/;
const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^`]*?)[ \t]*$/;
const HEAD = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const DELIM = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const HAN = '\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef';
const CALLOUT = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*$/i;
const LEAD = /^(?:<span class="box"[^>]*><\/span>)?(<p>)?<strong>(.+?)<\/strong>/s;
const FORMS: FormName[] = ['plain', 'cards', 'rows', 'steps', 'columns', 'tree'];
const MIME: Record<string, string> = {
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
};

const lstripChars = (s: string, chars: string): string => {
  let a = 0;
  while (a < s.length && chars.includes(s[a]!)) a++;
  return s.slice(a);
};

const pyReEscape = (s: string): string => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

export class Document {
  path: string;
  errors: string[] = [];
  headings: [number, string, string][] = [];
  hold: string[] = [];
  used: Record<string, number> = {};
  refs: Record<string, string> = {};
  meta: [string, string][] = [];
  tables = 0;
  code = 0;
  pictures = 0;
  kept = 0;
  figures = 0;
  depth = 0;
  forms: Partial<Record<FormName, number[]>> = {};
  plain: number[] = [];
  lost: string[] = [];
  long: number[] = [];
  parts: Part[] = [];
  html = '';
  title = '';
  /** The address of the heading that opens the appendix, or empty. Everything from it to the end is the appendix. */
  appendix = '';
  want: { form: string; arr: string[]; len: number } | null = null;

  constructor(filePath: string) {
    this.path = filePath;
    let text: string;
    try { text = fs.readFileSync(this.path, 'utf8'); }
    catch (e) { throw new CliExit(`Cannot read the document ${this.path}. ${pyOsError(e, this.path)}`); }
    const lines = expandTabs(text.replaceAll('\r\n', '\n').replaceAll('\r', '\n').replaceAll('\x00', ''), 4).split('\n');
    let first = 0;
    if (lines.length && lines[0]!.trim() === '---') {
      for (let i = 1; i < lines.length; i++) {
        if (['---', '...'].includes(lines[i]!.trim())) {
          for (const row of lines.slice(1, i)) {
            const m = /^([\p{L}_][\p{L}\p{N}_ -]*)(?::[ \t]+|\uff1a[ \t]*)(\S.*)/u.exec(row);
            if (m) this.meta.push([m[1]!.trim(), stripChars(m[2]!.trim(), '"\'')]);
          }
          first = i + 1;
          break;
        }
      }
    }
    const body: string[] = [];
    for (const row of lines.slice(first)) {
      const m = /^ {0,3}\[([^\]^][^\]]*)\]:[ \t]*<?(\S+?)>?(?:[ \t]+["'(].*["')])?[ \t]*$/.exec(row);
      if (m) {
        this.refs[m[1]!.trim().toLowerCase()] = m[2]!;
        body.push('');
      } else body.push(row);
    }
    let html = this.blocks(body, first);
    html = html.replace(/<a href="#\/doc\/([^"]*)">(.*?)<\/a>/gs, (whole, raw: string, inner: string) => {
      const a = htmlUnescape(raw);
      if (this.headings.some((h) => h[2] === a)) return whole;
      this.kept += 1;
      this.lost.push('#' + a);
      return inner;
    });
    this.html = html;
    this.title = this.headings.find((h) => h[0] === 1)?.[1] ?? path.parse(this.path).name;
    const outline = this.parts.filter((p) => p[0] === 'h') as ['h', number, string, string][];
    const at = appendixAt(outline.map(([, level, text]) => ({ level, text })));
    if (at >= 0) this.appendix = outline[at]![3];
    if (!this.html.trim()) this.errors.push('the document is empty');
  }

  // Blocks
  blocks(lines: string[], no: number, tight = false): string {
    const out: string[] = [];
    let para: string[] = [];
    let i = 0;
    const n = lines.length;
    const flush = () => {
      if (!para.length) return;
      const text = this.inline(para.map((x) => x.trim()).join('\n'));
      out.push(tight ? text : `<p>${text}</p>`);
      this.part('p', Document.words(text));
      if (cpLen(text.replace(/<[^>]+>/g, '')) > 2600) this.long.push(no + i - para.length + 1);
      para = [];
    };
    while (i < n) {
      const line = lines[i]!;
      if (!line.trim()) { flush(); i += 1; continue; }
      const fm = FENCE.exec(line);
      if (fm) {
        flush();
        const mark = fm[1]!;
        const info = fm[2] ?? '';
        const lang = info ? (splitWhitespace(info)[0] ?? '') : '';
        const pad = line.length - line.replace(/^ */, '').length;
        const end = new RegExp(`^ {0,3}${pyReEscape(mark[0]!)}{${mark.length},}[ \\t]*$`);
        let j = i + 1;
        const body: string[] = [];
        while (j < n && !end.test(lines[j]!)) {
          const row = lines[j]!;
          const lead = row.length - row.replace(/^ */, '').length;
          body.push(row.slice(Math.min(pad, lead)));
          j += 1;
        }
        if (j === n) this.errors.push(`line ${no + i + 1}: the code fence is not closed`);
        out.push(lang === 'figure' ? this.figure(splitWhitespace(info).slice(1), body, no + i + 1) : this.pre(body, lang));
        i = j + 1;
        continue;
      }
      if (!para.length && /^ {4,}\S/.test(line)) {
        let j = i;
        const body: string[] = [];
        while (j < n && (!lines[j]!.trim() || /^ {4}/.test(lines[j]!))) { body.push(lines[j]!.slice(4)); j += 1; }
        while (body.length && !body[body.length - 1]!.trim()) { body.pop(); j -= 1; }
        out.push(this.pre(body, ''));
        i = j;
        continue;
      }
      const hm = HEAD.exec(line);
      if (hm) { flush(); out.push(this.heading(hm[1]!.length, hm[2] ?? '')); i += 1; continue; }
      if (para.length && /^ {0,3}(=+|-+)[ \t]*$/.test(line)) {
        const text = para.map((x) => x.trim()).join('\n');
        para = [];
        out.push(this.heading(line.includes('=') ? 1 : 2, text));
        i += 1;
        continue;
      }
      if (RULE.test(line)) { flush(); out.push('<hr>'); i += 1; continue; }
      if (/^ {0,3}<!--/.test(line)) {
        let j = i;
        while (j < n && !lines[j]!.includes('-->')) j += 1;
        if (j < n && !lines[j]!.split('-->')[1]!.trim() && !line.split('<!--')[0]!.trim()) {
          flush();
          const content = lines.slice(i, j + 1).join(' ').split('<!--')[1]!.split('-->')[0]!;
          const form = /^\s*form:\s*([a-z]+)\s*$/.exec(content);
          if (form && (FORMS as string[]).includes(form[1]!)) {
            this.want = { form: form[1]!, arr: out, len: out.length };
          } else if (form) {
            this.errors.push(`line ${no + i + 1}: "${form[1]}" is not a form. Use one of: ${FORMS.join(', ')}`);
          }
          i = j + 1;
          continue;
        }
      }
      if (line.includes('|') && i + 1 < n && DELIM.test(lines[i + 1]!) && lines[i + 1]!.includes('-')) {
        const head = this.cells(line);
        const rule = this.cells(lines[i + 1]!);
        if (head.length === rule.length) {
          flush();
          let j = i + 2;
          const rows: string[][] = [];
          while (j < n && lines[j]!.trim() && lines[j]!.includes('|')) {
            const row = this.cells(lines[j]!);
            if (row.length > head.length) {
              this.errors.push(`line ${no + j + 1}: this table row has ${row.length} cells and its header ${head.length}. Write a literal | as \\|`);
            }
            rows.push(row.concat(Array(Math.max(0, head.length - row.length)).fill('')));
            j += 1;
          }
          out.push(this.table(head, rule, rows));
          i = j;
          continue;
        }
      }
      if (/^ {0,3}>/.test(line)) {
        flush();
        let j = i;
        const body: string[] = [];
        while (j < n && lines[j]!.trim() && (/^ {0,3}>/.test(lines[j]!) || !this.starts(lines, j))) {
          body.push(lines[j]!.replace(/^ {0,3}> ?/, ''));
          j += 1;
        }
        const kind = CALLOUT.exec(body[0]!.trim());
        this.depth += 1;
        let inner: string;
        if (kind) inner = `<blockquote class="callout" data-kind="${kind[1]!.toLowerCase()}">${this.blocks(body.slice(1), no + i + 1)}</blockquote>`;
        else inner = `<blockquote>${this.blocks(body, no + i)}</blockquote>`;
        this.depth -= 1;
        out.push(inner);
        this.part(kind ? 'note' : 'quote', Document.words(inner));
        i = j;
        continue;
      }
      const im = ITEM.exec(line);
      if (im && (im[4] || !para.length) && (!para.length || !/^\d/.test(im[2]![0]!) || im[2]!.slice(0, -1) === '1')) {
        flush();
        i = this.list(lines, i, no, out);
        continue;
      }
      para.push(line);
      i += 1;
    }
    flush();
    return out.join('\n');
  }

  starts(lines: string[], i: number): boolean {
    const line = lines[i]!;
    return FENCE.test(line) || HEAD.test(line) || RULE.test(line) || ITEM.test(line);
  }

  list(lines: string[], startIndex: number, no: number, out: string[]): number {
    const n = lines.length;
    let i = startIndex;
    const first = ITEM.exec(lines[i]!)!;
    const ordered = /^\d/.test(first[2]![0]!);
    const kind = first[2]!.slice(-1);
    const items: [string[], number][] = [];
    let loose = false;
    while (i < n) {
      const m = ITEM.exec(lines[i]!);
      if (!m || /^\d/.test(m[2]![0]!) !== ordered || m[2]!.slice(-1) !== kind || RULE.test(lines[i]!)) break;
      const gap = m[3]!.length;
      const width = m[1]!.length + m[2]!.length + (gap >= 1 && gap <= 4 ? gap : 1);
      const body = [m[4]!];
      const start = i;
      i += 1;
      while (i < n) {
        const row = lines[i]!;
        if (!row.trim()) {
          let j = i;
          while (j < n && !lines[j]!.trim()) j += 1;
          if (j < n && lines[j]!.length - lines[j]!.replace(/^ */, '').length >= width) {
            body.push(...Array(j - i).fill(''));
            i = j;
            continue;
          }
          break;
        }
        const indent = row.length - row.replace(/^ */, '').length;
        if (indent >= width) body.push(row.slice(width));
        else if (this.starts(lines, i) || /^ {0,3}>/.test(row)) break;
        else body.push(row.trim());
        i += 1;
      }
      items.push([body, start]);
      let j = i;
      while (j < n && !lines[j]!.trim()) j += 1;
      if (j > i) {
        const m2 = j < n ? ITEM.exec(lines[j]!) : null;
        if (!m2 || /^\d/.test(m2[2]![0]!) !== ordered || m2[2]!.slice(-1) !== kind) break;
        loose = true;
        i = j;
      }
    }
    loose = loose || items.some(([body]) => body.includes(''));
    const tag = ordered ? 'ol' : 'ul';
    const begin = first[2]!.slice(0, -1);
    const top = this.depth === 0;
    const want = top && this.want && this.want.arr === out && this.want.len === out.length ? this.want.form : null;
    this.want = null;
    this.depth += 1;
    let cells: string[] = [];
    for (const [body, start] of items) {
      const box = /^\[([ xX])\][ \t]+/.exec(body[0]!);
      if (box) body[0] = body[0]!.slice(box[0].length);
      let inner = this.blocks(body, no + start, !loose);
      if (box) inner = `<span class="box" data-done="${box[1] !== ' ' ? 'true' : 'false'}"></span>` + inner;
      cells.push(inner);
    }
    this.depth -= 1;
    this.part(ordered ? 'ol' : 'ul', cells.map((c) => this.named(c)));
    const form = top ? this.shape(tag, cells, want) : '';
    if (form) {
      (this.forms[form as FormName] ??= []).push(no + items[0]![1] + 1);
      cells = cells.map((c) => this.lead(c, form));
    } else if (top) this.plain.push(no + items[0]![1] + 1);
    const beginNo = parseInt(begin, 10);
    const style = form && ordered && beginNo !== 1 ? ` style="counter-reset:item ${beginNo - 1}"` : '';
    out.push(`<${tag}${form ? ` class="form form-${form}"` : ''}${ordered && beginNo !== 1 ? ` start="${beginNo}"` : ''}${style}>`);
    out.push(...cells.map((c) => `<li>${c}</li>`));
    out.push(`</${tag}>`);
    return i;
  }

  // Forms
  shape(tag: string, cells: string[], want: string | null): string {
    if (want) return want === 'plain' ? '' : want;
    const own = (cell: string): number =>
      cpLen(htmlUnescape(cell.replace(/<(ul|ol)\b.*<\/\1>/gs, '').replace(/<[^>]+>/g, '')).trim());
    const leads = cells.map((c) => LEAD.exec(c));
    const named = cells.length >= 2 && leads.every((x) => x && cpLen(x[2]!.replace(/<[^>]+>/g, '')) <= 80);
    if (named && !leads.some((x) => x![1]) && (cells.length > 12 || cells.some((c) => own(c) > 420))) return 'rows';
    if (named && cells.length <= 12) return 'cards';
    if (cells.some((c) => /<(ul|ol)\b/.test(c))) return 'tree';
    if (tag === 'ol' && cells.length >= 2) return 'steps';
    if (cells.length >= 6 && cells.every((c) => own(c) <= 44)) return 'columns';
    return '';
  }

  lead(cell: string, form: string): string {
    const x = LEAD.exec(cell);
    if (!['cards', 'rows'].includes(form) || !x) return cell;
    const head = cell.slice(0, x[0].length).replace('<strong>', '<strong class="lead">');
    const rest = cell.slice(x[0].length);
    return head + (form === 'rows' && !x[1] ? `<span class="rest">${rest}</span>` : rest);
  }

  part(...part: Part): void {
    if (!this.depth) this.parts.push(part);
  }

  static words(markup: string): string {
    return splitWhitespace(htmlUnescape(markup.replace(/<[^>]+>/g, ' '))).join(' ');
  }

  named(cell: string): ListEntry {
    const own = cell.replace(/<(ul|ol)\b.*<\/\1>/gs, '');
    const x = LEAD.exec(own);
    if (!x) return ['', Document.words(own)];
    const stripEnd = (s: string, chars: string): string => {
      let b = s.length;
      while (b > 0 && chars.includes(s[b - 1]!)) b -= 1;
      return s.slice(0, b);
    };
    return [stripEnd(Document.words(x[2]!), '.:\uff1a\u3002 '), lstripChars(Document.words(own.slice(x[0].length)), '.:\uff1a\u3002 ')];
  }

  pre(body: string[], lang: string): string {
    this.code += 1;
    this.part('code');
    const tag = lang ? ` data-lang="${htmlEscape(lang)}"` : '';
    return `<pre tabindex="0"${tag}><code>${htmlEscape(body.join('\n'), false)}</code></pre>`;
  }

  figure(words: string[], body: string[], line: number): string {
    const kind = words[0] ?? '';
    let start = -1;
    for (let k = 0; k < body.length; k++) {
      const first = body[k]!.trimStart()[0];
      if (first === '{' || first === '[') { start = k; break; }
    }
    const say = body.slice(0, start >= 0 ? start : body.length).filter((x) => x.trim()).map((x) => x.trim()).join(' ');
    if (!deckMeta().figures.includes(kind)) {
      this.errors.push(`line ${line}: "${kind}" is not a figure. Use one of: ${deckMeta().figures.join(', ')}`);
      return '';
    }
    if (start < 0 || !say) {
      this.errors.push(`line ${line}: a figure needs a sentence that says what it shows, with its numbers, and then its JSON data`);
      return '';
    }
    let data: unknown;
    try {
      data = pyJsonLoads(body.slice(start).join('\n'));
      checkSeries(kind, data);
    } catch (e) {
      this.errors.push(`line ${line}: the figure's data cannot be drawn. ${e instanceof Error ? e.message : String(e)}`);
      return '';
    }
    this.figures += 1;
    this.part('figure', kind, say, data);
    const label = htmlEscape(say);
    return `<figure class="fig doc-fig" data-fig="${kind}" aria-label="${label}" data-ui><script type="application/json">${pyJsonDumps(data, { ensureAscii: false }).replaceAll('<', '\\u003c')}</script><figcaption>${htmlEscape(say, false)}</figcaption></figure>`;
  }

  heading(level: number, text: string): string {
    const inner = this.inline(text.trim());
    const plain = htmlUnescape(inner.replace(/<[^>]+>/g, '')).trim();
    const key = plain.toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replaceAll(' ', '-') || 'section';
    const count = this.used[key] ?? 0;
    this.used[key] = count + 1;
    const anchor = count ? `${key}-${count}` : key;
    this.headings.push([level, plain, anchor]);
    this.part('h', level, plain, anchor);
    return `<h${level} id="doc-${htmlEscape(anchor)}">${inner}</h${level}>`;
  }

  cells(row: string): string[] {
    let s = row.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
    return s.split(/(?<!\\)\|/).map((c) => c.trim().replaceAll('\\|', '|'));
  }

  table(head: string[], rule: string[], rows: string[][]): string {
    this.tables += 1;
    const side = rule.map((r) => r.startsWith(':') && r.endsWith(':') ? ' style="text-align:center"' : r.endsWith(':') ? ' style="text-align:right"' : '');
    const headHtml = head.map((c) => this.inline(c));
    const rowsHtml = rows.map((row) => row.map((c) => this.inline(c)));
    const names = headHtml.map((c) => Document.words(c));
    const out: string[] = [`<div class="doc-table" tabindex="0" role="region" aria-label="${htmlEscape(names.join(' · '))}"><table><thead><tr>`];
    out.push(...headHtml.map((c, k) => `<th scope="col"${side[k] ?? ''}>${c}</th>`));
    out.push('</tr></thead><tbody>');
    for (const row of rowsHtml) {
      out.push('<tr>' + row.map((c, j) => {
        const s = side[j] ?? '';
        return j && j < names.length && names[j]
          ? `<td${s} data-column="${htmlEscape(names[j]!)}"><span>${c}</span></td>`
          : `<td${s}>${c}</td>`;
      }).join('') + '</tr>');
    }
    out.push('</tbody></table></div>');
    this.part('table', names, rowsHtml.map((row) => row.map((c) => Document.words(c))));
    return out.join('');
  }

  // Inline text
  keep(markup: string): string {
    this.hold.push(markup);
    return `\x00${this.hold.length - 1}\x00`;
  }

  inline(text: string): string {
    text = this.spans(text);
    while (text.includes('\x00')) text = text.replace(/\x00(\d+)\x00/g, (_m, d: string) => this.hold[Number(d)]!);
    return text;
  }

  spans(text: string): string {
    text = text.replace(/(?<![\\`])(`+)(?!`)(.+?)(?<!`)\1(?!`)/gs, (_m, _ticks: string, body: string) => {
      let b = body.replaceAll('\n', ' ');
      if (b.startsWith(' ') && b.endsWith(' ') && b.trim()) b = b.slice(1, -1);
      return this.keep('<code>' + htmlEscape(b, false) + '</code>');
    });
    text = text.replace(/(?: {2,}|\\)\n/g, () => this.keep('<br>'));
    text = text.replace(/\\([!-/:-@\[-`{-~])/g, (_m, ch: string) => this.keep(htmlEscape(ch, false)));
    text = text.replace(/<!--.*?-->/gs, '');
    const label = '((?:[^\\[\\]]|\\[[^\\[\\]]*\\])*)';
    const linkRe = new RegExp('(!?)\\[' + label + '\\]\\(\\s*(<[^<>\\n]*>|(?:[^\\s()]|\\([^\\s()]*\\))*)(?:\\s+(?:"([^"]*)"|\'([^\']*)\'))?\\s*\\)', 'g');
    text = text.replace(linkRe, (_m, bang: string, lab: string, url: string) =>
      this.keep(this.link(bang, lab, stripChars(url, '<>'))));
    const refRe = new RegExp('(!?)\\[' + label + '\\](?:\\[([^\\[\\]]*)\\])?', 'g');
    text = text.replace(refRe, (whole, bang: string, lab: string, ref: string | undefined) => {
      const key = (ref || lab).trim().toLowerCase();
      return Object.hasOwn(this.refs, key) ? this.keep(this.link(bang, lab, this.refs[key]!)) : whole;
    });
    text = text.replace(/<((?:https?:\/\/|mailto:)[^\s<>]+)>/g, (_m, url: string) =>
      this.keep(this.link('', url.replaceAll('mailto:', ''), url, true)));

    text = text.replace(/(?<![\p{L}\p{N}_/"=\x00])https?:\/\/[^\s<>\x00]+/gu, (m) => {
      let url = m;
      const tm = /[.,;:!?)\\]'"]+$/.exec(url);
      let tail = tm ? tm[0] : '';
      if (tail.includes(')') && (url.match(/\(/g) ?? []).length >= (url.match(/\)/g) ?? []).length) tail = '';
      if (tail) url = url.slice(0, url.length - tail.length);
      return this.keep(this.link('', url, url, true)) + tail;
    });
    text = text.replace(/<(br)[ \t]*\/?>|<(\/?(?:kbd|sub|sup))>/gi, (_m, br: string | undefined, tag: string | undefined) =>
      this.keep(`<${br ?? tag}>`));
    text = htmlEscape(text, false);
    text = text.replace(new RegExp(`(?<=[${HAN}])\\n(?=[${HAN}])`, 'g'), '');
    const simple = (re: RegExp, open: string, close: string) => { text = text.replace(re, (_m, inner: string) => `${open}${inner}${close}`); };
    simple(/\*\*(?=\S)(.+?)(?<=\S)\*\*/gs, '<strong>', '</strong>');
    simple(/(?<![A-Za-z0-9_])__(?=\S)(.+?)(?<=\S)__(?![A-Za-z0-9_])/gs, '<strong>', '</strong>');
    simple(/(?<![*A-Za-z0-9])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![*A-Za-z0-9])/gs, '<em>', '</em>');
    simple(/(?<![A-Za-z0-9_])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![A-Za-z0-9_])/gs, '<em>', '</em>');
    simple(/~~(?=\S)(.+?)(?<=\S)~~/gs, '<del>', '</del>');
    return text;
  }

  link(picture: string, label: string, target: string, plain = false): string {
    target = htmlUnescape(target.trim());
    if (picture) {
      const alt = htmlEscape(htmlUnescape(this.inline(label).replace(/<[^>]+>/g, '')));
      if (/^data:image\//.test(target)) return `<img alt="${alt}" src="${htmlEscape(target)}">`;
      const file = pyPathJoin(path.dirname(this.path), target);
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || !isFile(file)) {
        this.errors.push(`the document's picture "${target}" is not a local file beside it`);
        return '';
      }
      this.pictures += 1;
      const kind = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
      return `<img alt="${alt}" src="data:${kind};base64,${fs.readFileSync(file).toString('base64')}">`;
    }
    const inner = plain ? htmlEscape(label, false) : this.spans(label);
    if (/^(https?:\/\/|mailto:)/i.test(target)) {
      return `<a href="${htmlEscape(target)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
    }
    if (target.startsWith('#')) return `<a href="#/doc/${htmlEscape(target.slice(1).toLowerCase())}">${inner}</a>`;
    this.kept += 1;
    this.lost.push(target);
    return `<span class="elsewhere" title="${htmlEscape(target)}">${inner}</span>`;
  }

  report(): string[] {
    const at = (rows: number[]): string => `line${rows.length > 1 ? 's' : ''} ${rows.join(', ')}`;
    const drawn = Object.entries(this.forms)
      .map(([form, rows]) => `${rows!.length} as ${form} (${at(rows!)})`).join(', ') || 'none in a form';
    const lines = [`Lists: ${drawn}` + (this.plain.length ? `; ${this.plain.length} left plain (${at(this.plain)})` : '') + '.'];
    if (this.plain.length) lines.push('A plain list is right for a few sentences with no name. Give it a shape when its items have names, an order or parts.');
    if (this.long.length) lines.push(`${this.long.length} paragraph${this.long.length > 1 ? 's' : ''} longer than a screen (${at(this.long)}). One thought a paragraph: break each where the thought changes, or the reader faces a wall of words.`);
    if (this.lost.length) lines.push(`${this.lost.length} link${this.lost.length > 1 ? 's' : ''} kept as plain words, because the file or heading is not in this document: ${[...new Set(this.lost)].join(', ')}.`);
    return lines;
  }

  article(lang: string): string {
    const metaHtml = this.meta.map(([k, v]) => `<div><dt>${htmlEscape(k)}</dt><dd>${htmlEscape(v)}</dd></div>`).join('');
    return `<article id="doc" lang="${htmlEscape(lang)}" data-file="${htmlEscape(path.basename(this.path))}" data-title="${htmlEscape(this.title)}"${this.appendix ? ` data-appendix="${htmlEscape(this.appendix)}"` : ''}>\n`
      + (metaHtml ? `<dl class="doc-meta">${metaHtml}</dl>\n` : '') + this.html + '\n</article>';
  }
}
