// Reading the structure out of each kind of file: a Word file's headings, a PowerPoint file's slides in the order they
// are shown, and a PDF's bookmarks, type sizes or slide-shaped pages. Words are read, never guessed.
import { attr, child, descendants, nodeText, type XmlNode } from './xml.ts';
import type { Docx } from './docx-file.ts';
import type { Pptx } from './pptx.ts';
import type { Run } from './pdf-measure.ts';
import type { KindName } from './types.ts';
import { deckFrom, documentFrom, plainWords, type Block, type DeckStructure, type DocumentStructure, type Holds, type PageRole } from './structure.ts';

const local = (n: XmlNode): string => n.tag.replace(/^.*:/, '');

/** A paragraph's own words: no deleted text, no field code, no text box drawn over it. */
function wordsOf(p: XmlNode): string {
  let out = '';
  const walk = (n: XmlNode): void => {
    for (const c of n.children) {
      const t = local(c);
      if (t === 't') out += nodeText(c);
      else if (t === 'tab' || t === 'br' || t === 'cr') out += ' ';
      else if (!['del', 'instrText', 'delText', 'drawing', 'pict', 'object', 'AlternateContent', 'pPr', 'rPr'].includes(t)) walk(c);
    }
  };
  walk(p);
  return out;
}

export function docxStructure(doc: Docx, body: XmlNode): DocumentStructure | undefined {
  const styleOf = (p: XmlNode): string => attr(child(child(p, 'pPr') ?? undefined, 'pStyle') ?? undefined, 'val') ?? 'Normal';
  const chain = (id: string): { name: string; node: XmlNode }[] => {
    const out: { name: string; node: XmlNode }[] = [];
    const seen = new Set<string>();
    for (let s = doc.styles.get(id); s && !seen.has(s.id); s = s.basedOn ? doc.styles.get(s.basedOn) : undefined) { seen.add(s.id); out.push(s); }
    return out;
  };
  const levelOf = (p: XmlNode): number => {
    const pPr = child(p, 'pPr');
    const own = pPr ? child(pPr, 'outlineLvl') : undefined;
    if (own) { const n = Number(attr(own, 'val')); return n >= 0 && n < 9 ? n + 1 : 0; }
    const styles = chain(styleOf(p));
    if (/^toc\b/i.test(styles[0]?.name ?? '')) return 0;
    for (const s of styles) {
      const lvl = child(child(s.node, 'pPr') ?? undefined, 'outlineLvl');
      if (lvl) { const n = Number(attr(lvl, 'val')); return n >= 0 && n < 9 ? n + 1 : 0; }
      const named = /^heading\s+([1-9])$/i.exec(s.name);
      if (named) return Number(named[1]);
    }
    return 0;
  };
  const numId = (p: XmlNode): string | null => {
    for (const pPr of [child(p, 'pPr'), ...chain(styleOf(p)).map((s) => child(s.node, 'pPr'))]) {
      const id = attr(child(child(pPr ?? undefined, 'numPr') ?? undefined, 'numId') ?? undefined, 'val');
      if (id !== undefined) return id === '0' ? null : id;
    }
    return null;
  };
  // A list is numbered when its numbering says so; bullets are a list with no order.
  const ordered = new Map<string, boolean>();
  if (doc.names.includes('word/numbering.xml')) {
    const root = doc.xml('word/numbering.xml');
    const abstracts = new Map(root.children.filter((n) => local(n) === 'abstractNum').map((n) => [attr(n, 'abstractNumId') ?? '', n]));
    for (const num of root.children.filter((n) => local(n) === 'num')) {
      const a = abstracts.get(attr(child(num, 'abstractNumId'), 'val') ?? '');
      const lvl = a ? a.children.find((n) => local(n) === 'lvl' && attr(n, 'ilvl') === '0') : undefined;
      const fmt = attr(child(lvl, 'numFmt'), 'val') ?? '';
      ordered.set(attr(num, 'numId') ?? '', fmt !== '' && fmt !== 'bullet' && fmt !== 'none');
    }
  }
  const blocks: Block[] = [];
  const front: XmlNode[] = [];
  let started = false;
  const walk = (nodes: XmlNode[]): void => {
    for (const node of nodes) {
      const tag = local(node);
      if (tag === 'sdt') {
        // A table of contents repeats the headings; every other content control holds the document's own parts.
        const gallery = attr(descendants(child(node, 'sdtPr') ?? node, 'docPartGallery')[0], 'val') ?? '';
        if (/table of contents/i.test(gallery)) continue;
        const inner = child(node, 'sdtContent');
        if (inner) walk(inner.children);
      } else if (tag === 'tbl') {
        if (!started) front.push(node);
        blocks.push({ kind: 'table' });
      } else if (tag === 'p') {
        const level = levelOf(node), words = plainWords(wordsOf(node));
        if (level && words) { started = true; blocks.push({ kind: 'heading', level, text: words, numbered: numId(node) !== null }); continue; }
        if (!started) front.push(node);
        if (descendants(node, 'chart').length) blocks.push({ kind: 'figure' });
        else if (descendants(node, 'drawing').length || descendants(node, 'pict').length) blocks.push({ kind: 'picture' });
        if (!words) continue;
        const name = chain(styleOf(node))[0]?.name ?? '';
        if (/^(?:caption|toc\b)/i.test(name)) continue;
        const id = numId(node);
        blocks.push({ kind: id === null ? 'text' : ordered.get(id) ? 'steps' : 'list' });
      }
    }
  };
  walk(body.children);
  return documentFrom(blocks, 'read', coverFields(front));
}

/** The names of the facts a cover gives: the first cell of each row of its table, and the words before a colon. */
function coverFields(front: XmlNode[]): string[] {
  const out: string[] = [];
  const named = (text: string): void => {
    const m = /^([^:\uff1a]{2,40})[:\uff1a](?!\/\/)/.exec(text);
    if (m && /\p{L}/u.test(m[1]!)) out.push(m[1]!);
  };
  for (const node of front) {
    if (local(node) === 'p') { named(plainWords(wordsOf(node))); continue; }
    for (const row of node.children.filter((n) => local(n) === 'tr')) {
      const cells = row.children.filter((n) => local(n) === 'tc').map((c) => descendants(c, 'p').map((p) => plainWords(wordsOf(p))).filter(Boolean));
      if (cells.length >= 2 && cells.length % 2 === 0) {
        for (let i = 0; i < cells.length; i += 2) {
          const label = (cells[i]![0] ?? '').replace(/\s*[:\uff1a]$/, '');
          if (cells[i]!.length === 1 && label.length <= 40 && /\p{L}/u.test(label)) out.push(label);
        }
      } else for (const c of cells) for (const text of c) named(text);
    }
  }
  return out;
}

export function pptxStructure(deck: Pptx, kinds: KindName[]): DeckStructure | undefined {
  const pages: { role: PageRole; title: string; holds: Holds[] }[] = [];
  deck.slideParts.forEach((part, i) => {
    const root = deck.xml(part);
    // A hidden slide is not shown, so it is no page of the talk.
    if (attr(root, 'show') === '0') return;
    const holds: Holds[] = [];
    let title = '';
    const paragraphs = (sp: XmlNode): string[] => descendants(sp, 'p').map((p) => plainWords(p.children.map((c) => (local(c) === 'br' ? ' ' : local(c) === 'r' || local(c) === 'fld' ? descendants(c, 't').map(nodeText).join('') : '')).join(''))).filter(Boolean);
    for (const sp of descendants(root, 'sp')) {
      const ph = descendants(sp, 'ph')[0];
      const type = ph ? attr(ph, 'type') ?? 'body' : '';
      if (['ftr', 'dt', 'sldNum', 'hdr'].includes(type)) continue;
      const words = paragraphs(sp);
      if (type === 'title' || type === 'ctrTitle') { title ||= words.join(' '); continue; }
      if (!words.length) continue;
      if (descendants(sp, 'buAutoNum').length) holds.push('steps');
      else if (ph && ['body', 'obj'].includes(type) && words.length >= 2) holds.push('list');
      else if (words.join(' ').length >= 20) holds.push('text');
    }
    for (const frame of descendants(root, 'graphicFrame')) {
      if (descendants(frame, 'tbl').length) holds.push('table');
      else if (descendants(frame, 'chart').length || descendants(frame, 'relIds').length) holds.push('figure');
    }
    if (descendants(root, 'pic').length) holds.push('picture');
    const kind = kinds[i] ?? 'content';
    const role: PageRole = i === 0 && kind === 'cover' ? 'cover' : kind === 'section' ? 'section' : kind === 'closing' ? 'closing' : 'content';
    pages.push({ role, title, holds: role === 'content' ? holds : [] });
  });
  return deckFrom(pages, 'read');
}

interface Line { page: number; y: number; x: number; end: number; size: number; least: number; text: string; marks: number }
function linesOf(runs: Run[]): Line[] {
  const out: (Line & { runs: Run[] })[] = [];
  for (const r of runs) {
    if (r.garbled || r.repeat || (!r.words && !r.mark)) continue;
    const hit = out.find((l) => l.page === r.page && Math.abs(l.y - r.y) <= Math.max(1, r.size * 0.3));
    if (hit) { hit.runs.push(r); hit.size = Math.max(hit.size, r.size); hit.least = Math.min(hit.least, r.size); hit.x = Math.min(hit.x, r.x); } else out.push({ page: r.page, y: r.y, x: r.x, end: r.x + r.width, size: r.size, least: r.size, text: '', marks: 0, runs: [r] });
  }
  for (const l of out) {
    l.runs.sort((a, b) => a.x - b.x);
    l.marks = l.runs.filter((r) => r.mark || /^[\u2022\u25aa\u25cf\u25e6\u2013-]$/.test(r.words ?? '')).length;
    l.end = Math.max(...l.runs.map((r) => r.x + r.width));
    let end = -Infinity;
    for (const r of l.runs) {
      // Letters set apart are one word: "S C O P E".
      const words = (r.words ?? '').replace(/^(?:\S )+\S$/u, (m) => m.replace(/ /g, ''));
      if (!words) continue;
      const gap = r.x - end > r.size * 0.15 && !/[\u3400-\u9fff]$/.test(l.text);
      l.text += (l.text && gap ? ' ' : '') + words;
      end = r.x + r.width;
    }
  }
  return out.sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
}

export interface PdfBookmark { title: string; items?: PdfBookmark[] }

/** A PDF's own bookmarks, or, when it has none, its lines set larger than its text. Unclear sizes give nothing. */
export function pdfDocumentStructure(runs: Run[], marks: PdfBookmark[] | null): DocumentStructure | undefined {
  if (marks?.length) {
    const blocks: Block[] = [];
    const walk = (items: PdfBookmark[], level: number): void => {
      for (const it of items) { blocks.push({ kind: 'heading', level, text: String(it.title ?? '') }); if (level < 4) walk(it.items ?? [], level + 1); }
    };
    walk(marks, 1);
    const found = documentFrom(blocks, 'read');
    if (found) return found;
  }
  const lines = linesOf(runs).filter((l) => l.text);
  const bySize = new Map<number, number>();
  const round = (v: number): number => Math.round(v * 2) / 2;
  for (const l of lines) bySize.set(round(l.size), (bySize.get(round(l.size)) ?? 0) + l.text.length);
  const text = [...bySize.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!text) return undefined;
  // A size seen on the first page alone is the title's, not a heading's. A line that holds two sizes is no heading.
  const large = lines.filter((l) => round(l.size) >= text * 1.15 && l.least >= l.size * 0.9 && /\p{L}{2}/u.test(l.text));
  // Headings of one size start at one place, or stand on one middle line, and there are at least two of them: a logo set in
  // type, a specimen or a large number does neither.
  const place = (v: number): number => Math.round(v / 3);
  const most = (values: number[]): number => { const n = new Map<number, number>(); for (const v of values) n.set(v, (n.get(v) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? NaN; };
  const standing = new Set<Line>();
  for (const size of new Set(large.map((l) => round(l.size)))) {
    const same = large.filter((l) => l.page > 1 && round(l.size) === size);
    const left = most(same.map((l) => place(l.x))), middle = most(same.map((l) => place((l.x + l.end) / 2)));
    const atLeft = (l: Line): boolean => Math.abs(place(l.x) - left) <= 1, atMiddle = (l: Line): boolean => Math.abs(place((l.x + l.end) / 2) - middle) <= 1;
    const stands = same.filter(atMiddle).length > same.filter(atLeft).length ? atMiddle : atLeft;
    if (same.filter(stands).length >= 2) for (const l of large) if (round(l.size) === size && stands(l)) standing.add(l);
  }
  const tiers = [...new Set([...standing].map((l) => round(l.size)))].sort((a, b) => b - a).slice(0, 3);
  const heads: { level: number; text: string; page: number; y: number; size: number }[] = [];
  for (const l of large) {
    if (!standing.has(l)) continue;
    const level = tiers.indexOf(round(l.size)) + 1;
    if (!level) continue;
    const prev = heads[heads.length - 1];
    if (prev && prev.level === level && prev.page === l.page && prev.y - l.y > 0 && prev.y - l.y <= l.size * 1.6) { prev.text += /[\u3400-\u9fff]$/.test(prev.text) ? l.text : ` ${l.text}`; prev.y = l.y; } else heads.push({ level, text: l.text, page: l.page, y: l.y, size: l.size });
  }
  if (!heads.length || heads.length > 120 || heads.some((h) => h.text.length > 200) || heads.filter((h) => /[.\u3002;\uff1b]$/.test(h.text)).length * 3 > heads.length) return undefined;
  return documentFrom(heads.map((h) => ({ kind: 'heading' as const, level: h.level, text: h.text })), 'measured');
}

const slidePage = (s: { w: number; h: number }): boolean => Math.abs(s.w / s.h / (16 / 9) - 1) <= 0.02 || Math.abs(s.w / s.h / (4 / 3) - 1) <= 0.02;
export const isSlidePdf = (sizes: { w: number; h: number }[]): boolean => sizes.length > 1 && sizes.every(slidePage);

function pageOf(lines: Line[], pictures: boolean): { title: string; words: number; holds: Holds[] } {
  const large = Math.max(0, ...lines.filter((l) => /\p{L}{2}/u.test(l.text)).map((l) => l.size));
  const first = lines.findIndex((l) => l.size >= large * 0.95 && /\p{L}{2}/u.test(l.text));
  const title: string[] = [];
  for (let i = first; i >= 0 && i < lines.length && title.length < 3; i++) {
    if (lines[i]!.size < large * 0.95 || (title.length && lines[i - 1]!.y - lines[i]!.y > large * 1.6)) break;
    title.push(lines[i]!.text);
  }
  const rest = lines.filter((_l, i) => i < first || i >= first + title.length);
  const words = rest.map((l) => l.text).join(' ');
  const holds: Holds[] = [];
  if (rest.filter((l) => l.marks > 0).length >= 2) holds.push('list');
  else if (words.length >= 20) holds.push('text');
  if (pictures) holds.push('picture');
  return { title: title.join(/[\u3400-\u9fff]$/.test(title[0] ?? '') ? '' : ' '), words: words.split(/\s+/).filter(Boolean).length + (words.match(/[\u3400-\u9fff]/g)?.length ?? 0) / 2, holds };
}

/** A PDF whose pages are slides: one page a slide. A page of few words between others opens a section. */
export function pdfDeckStructure(runs: Run[], pageCount: number, picturePages: Set<number>): DeckStructure | undefined {
  const lines = linesOf(runs);
  const pages = Array.from({ length: pageCount }, (_v, k) => pageOf(lines.filter((l) => l.page === k + 1), picturePages.has(k + 1)));
  return deckFrom(pages.map((p, i) => {
    const few = p.words <= 20 && !p.holds.includes('list') && !p.holds.includes('picture');
    const role: PageRole = i === 0 ? 'cover' : i === pageCount - 1 && few ? 'closing' : few ? 'section' : 'content';
    return { role, title: p.title, holds: role === 'content' ? p.holds : [] };
  }), 'measured');
}

/** The slides a guide shows on its pages, in the order it shows them. */
export function panelDeckStructure(runs: Run[], panels: { page: number; box: [number, number, number, number]; kind: KindName }[]): DeckStructure | undefined {
  return deckFrom(panels.map((p, i) => {
    const [x0, y0, x1, y1] = p.box;
    const got = pageOf(linesOf(runs.filter((r) => r.page === p.page && r.x >= x0 - 1 && r.x <= x1 + 1 && r.y >= y0 - 1 && r.y <= y1 + 1).map((r) => ({ ...r, repeat: false }))), false);
    const role: PageRole = i === 0 && p.kind === 'cover' ? 'cover' : p.kind === 'section' ? 'section' : p.kind === 'closing' ? 'closing' : 'content';
    return { role, title: got.title, holds: role === 'content' ? got.holds : [] };
  }), 'measured');
}
