// Build one offline file from the slides and the document, and the shared page checks.
import fs from 'node:fs';
import path from 'node:path';
import { fail } from './fail.ts';
import { HTMLParser, type Attr } from './htmlparser.ts';
import { Document } from './markdown.ts';
import { backupFrom, isAppendix, slideLabel } from './appendix.ts';
import { checkSeries } from './series.ts';
import {
  htmlEscape, htmlUnescape, isFile, pyJsonDumps, pyJsonLoads, pyResolve, splitWhitespace,
} from './py.ts';
import { PAYLOAD, meta } from './config.ts';
import { agree, labelAgree, type Finding } from './agree.ts';
import { resolveTemplate } from './template/load.ts';
import { templateReport } from './template/check.ts';
import { injectDocument, injectFrame, renderCss, renderFonts, signMarkup, templateMetaTags } from './template/render.ts';
import { tabIcon } from './template/icon.ts';
import { excludedLayouts, layoutOfSection, slideSections } from './template/fit.ts';
import { htmlAttr } from './template/writers.ts';
import { formatBytes } from './subset.ts';
import { KIND_NAMES, type FrameKind, type ResolvedTemplate } from './template/types.ts';

export interface BuildArgs {
  slides: string;
  title?: string;
  out: string;
  audienceOut?: string;
  lang: string;
  template?: string;
  doc?: string;
  docLang?: string;
  quiet?: boolean;
  ignoreMissingPages?: boolean;
}

export interface GuideSlide {
  number: number;
  id: string;
  chapter: string;
  title: string;
  layout: string;
  job?: string;
  use: string;
  avoid: string;
  limits: string;
}

export interface GuideEntry { number: number; id: string | null; title: string | null; chapter: string }
export interface SlideFigures { number: number; id: string; say?: string }

export function guide(): { slides: GuideSlide[]; sections: string[] } {
  const text = fs.readFileSync(path.join(PAYLOAD, 'deck-guidebook.html'), 'utf8');
  const manifest = JSON.parse(/<script id="deck-manifest"[^>]*>(.*?)<\/script>/s.exec(text)![1]!) as { slides: GuideSlide[] };
  const sections = text.match(/<section class="slide.*?<\/section>/gs) ?? [];
  return { slides: manifest.slides, sections };
}

export class Pages extends HTMLParser {
  entries: GuideEntry[] = [];
  remove: [number, number][] = [];
  errors: string[] = [];
  private slide: GuideEntry | null = null;
  private notes: number | null = null;
  chart: string | null = null;
  private chartData = false;
  private dataStart: number | null = null;
  private stage = 0;
  private depth = 0;
  cites: [number, string][] = [];
  private starts: number[];

  constructor(content: string) {
    super();
    this.starts = [0, ...[...content.matchAll(/\n/g)].map((m) => m.index! + 1)];
    this.feed(content);
    this.close();
    if (this.notes !== null || this.slide) this.errors.push('Close each slide and notes block.');
    if (!this.entries.length) this.errors.push('No slides found.');
  }

  private positionInSource(): number {
    const [row, col] = this.getpos();
    return this.starts[row - 1]! + col;
  }

  override handle_starttag(tag: string, attrs: Attr[]): void {
    const a: Record<string, string | null> = {};
    for (const [k, v] of attrs) a[k] = v;
    const classes = splitWhitespace(a.class ?? '');
    if (classes.includes('notes') && tag !== 'aside') this.errors.push('Use <aside class="notes"> for speaker notes.');
    if (tag === 'aside') {
      if (classes.includes('notes') && this.notes === null) this.notes = this.positionInSource();
      if (this.notes !== null) this.depth += 1;
    }
    if (this.notes !== null) return;
    if (tag === 'section') {
      if (this.slide || !classes.includes('slide')) this.errors.push('Use one section.slide for each slide, never one inside another.');
      if (Object.hasOwn(a, 'data-todo')) {
        const todo = a['data-todo'] || 'no layout yet';
        this.errors.push(`Slide ${this.entries.length + 1} is still marked TO DO: ${todo}. Give it a layout, fold it into another slide or delete it, then remove data-todo.`);
      }
      this.slide = { number: this.entries.length + 1, id: a['data-slide-id'] ?? null, title: a['aria-label'] ?? null, chapter: a['data-chapter'] || '' };
      this.entries.push(this.slide);
      this.stage = 0;
    }
    if (classes.includes('stage') && this.slide) this.stage += 1;
    if (tag === 'figure' && classes.includes('fig')) {
      this.chart = a['data-fig'] ?? null;
      this.chartData = false;
      if (!this.chart || !(a['aria-label'] ?? '').trim()) {
        this.errors.push(`Slide ${this.entries.length} needs a figure type and a description.`);
      }
    }
    if (tag === 'script' && this.chart && a.type === 'application/json') {
      this.dataStart = this.positionInSource() + this.get_starttag_text().length;
    }
    if (tag === 'a' && (a.href ?? '').startsWith('#/doc')) this.cites.push([this.entries.length, a.href!.slice(6)]);
    if (tag === 'img' && !Object.hasOwn(a, 'alt')) this.errors.push(`Slide ${this.entries.length} needs image alt text.`);
    if (['img', 'source', 'audio', 'video', 'iframe', 'script', 'link'].includes(tag)) {
      for (const key of ['src', 'poster', 'srcset', 'href']) {
        const url = a[key] || '';
        if (url && !url.startsWith('data:') && !url.startsWith('#')) {
          this.errors.push(`Slide ${this.entries.length} has an unembedded ${key}. Use a local media file or embed it.`);
        }
      }
    }
  }

  override handle_endtag(tag: string): void {
    if (tag === 'aside' && this.notes !== null) {
      this.depth -= 1;
      if (!this.depth) {
        this.remove.push([this.notes, this.content.indexOf('>', this.positionInSource()) + 1]);
        this.notes = null;
      }
      return;
    }
    if (this.notes !== null) return;
    if (tag === 'section') {
      if (!this.slide || this.stage !== 1) this.errors.push(`Slide ${this.entries.length} needs one stage and a matching section.`);
      this.slide = null;
    }
    if (tag === 'script' && this.chart && this.dataStart !== null) {
      this.chartData = true;
      try {
        const data = pyJsonLoads(this.content.slice(this.dataStart, this.positionInSource()));
        checkSeries(this.chart, data);
      } catch (e) {
        this.errors.push(`Slide ${this.entries.length} (${this.chart}) needs valid data. ${e instanceof Error ? e.message : String(e)}`);
      }
      this.dataStart = null;
    }
    if (tag === 'figure') {
      if (this.chart && !this.chartData) this.errors.push(`Slide ${this.entries.length} needs a JSON data block.`);
      this.chart = null;
    }
  }

  audience(): string {
    const chunks: string[] = [];
    let cursor = 0;
    for (const [start, stop] of this.remove) {
      chunks.push(this.content.slice(cursor, start));
      cursor = stop;
    }
    return chunks.join('') + this.content.slice(cursor);
  }
}

const MIME: Record<string, string> = {
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.avif': 'image/avif', '.bmp': 'image/bmp', '.ico': 'image/vnd.microsoft.icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/x-wav', '.ogg': 'audio/ogg',
};

function guessType(file: string): string {
  return MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
}


/** Pairs the look states with both sides from their file, beyond the page-kind pairs render.ts already embeds. */
function templateTheirsMeta(rt: ResolvedTemplate): string {
  const m = rt.material;
  const hexOf = (name: string): string => {
    const v = name.startsWith('#') ? name : (m.colors[name]?.value ?? '');
    return /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v) ? v.slice(0, 7).toLowerCase() : '';
  };
  const theirsFrom = (v?: { from?: string }): boolean => v?.from === 'read' || v?.from === 'measured';
  type Pair = { c: string; g: string; t: boolean };
  const pair = (fg?: string, bg?: string, fgFrom?: { from?: string }, bgFrom?: { from?: string }): Pair | null => {
    if (!fg || !bg) return null;
    const c = hexOf(fg), g = hexOf(bg);
    if (!c || !g) return null;
    return { c, g, t: theirsFrom(fgFrom) && theirsFrom(bgFrom) };
  };
  const groundAt = (kind: FrameKind, box: [number, number, number, number]): { hex: string; from?: string } => {
    let hex = hexOf(kind.ground.value), from = kind.ground.from as string | undefined;
    const cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2;
    for (const shape of kind.shapes) {
      const b = shape.rect.box;
      if (cx >= b[0] && cx <= b[0] + b[2] && cy >= b[1] && cy <= b[1] + b[3]) {
        const fill = hexOf(shape.fill.value);
        if (fill) { hex = fill; from = shape.fill.from; }
      }
    }
    return { hex, from };
  };
  const out: {
    tableHead?: Pair;
    keyCard?: { ink?: Pair; em?: Pair };
    emphasis?: Record<string, Pair>;
    page?: Record<string, Pair>;
    fixed?: Record<string, Pair[]>;
  } = {};
  let anyTheirs = Object.values(m.textPairs).some((kind) => Object.values(kind).some((p) =>
    theirsFrom(p) && theirsFrom(p.color) && theirsFrom(p.ground)));
  const keep = (p: Pair | null | undefined): Pair | null => {
    if (p?.t) anyTheirs = true;
    return p ?? null;
  };
  const parts = m.parts;
  if (parts.tableHead) {
    const c = hexOf(parts.tableHead.color.value), g = hexOf(parts.tableHead.ground.value);
    if (c) out.tableHead = keep({ c, g, t: Boolean(g) && theirsFrom(parts.tableHead.color) && theirsFrom(parts.tableHead.ground) }) ?? undefined;
  }
  const keyCard: { ink?: Pair; em?: Pair } = {};
  if (parts.keyCard) {
    const ground = parts.keyCard.ground;
    const ink = keep(pair(parts.keyCard.ink.value, ground.value, parts.keyCard.ink, ground));
    const em = keep(parts.keyCard.em ? pair(parts.keyCard.em.value, ground.value, parts.keyCard.em, ground) : null);
    if (ink) keyCard.ink = ink;
    if (em) keyCard.em = em;
  }
  if (keyCard.ink || keyCard.em) out.keyCard = keyCard;
  for (const kindName of KIND_NAMES) {
    const k = rt.frame.kinds[kindName];
    if (k.pageStyle) {
      const g = groundAt(k, k.page.box);
      const p = keep(pair(k.pageStyle.color.value, g.hex, k.pageStyle.color, { from: g.from }));
      if (p) (out.page ??= {})[kindName] = p;
    }
    (k.fixed ?? []).forEach((item) => {
      if (!item.color) return;
      const g = groundAt(k, item.box.box);
      const p = keep(pair(item.color.value, g.hex, item.color, { from: g.from }));
      if (p) ((out.fixed ??= {})[kindName] ??= []).push(p);
    });
    const ep = keep(pair(parts.emphasis?.color?.value, k.ground.value, parts.emphasis?.color, k.ground));
    if (ep) (out.emphasis ??= {})[kindName] = ep;
  }
  if (!anyTheirs) return '';
  return `\n<script type="application/json" id="zz-template-theirs">${JSON.stringify(out).replace(/</g, '\\u003c')}</script>`;
}

export function build(args: BuildArgs): void {
  const log = (...v: unknown[]): void => { if (!args.quiet) console.log(...v); };
  const source = args.slides;
  let pages = fs.readFileSync(source, 'utf8').replace(/<!--.*?-->/gs, '').trim();
  const wrong: string[] = [];
  const paths = [pyResolve(source), pyResolve(args.out)];
  if (args.audienceOut) paths.push(pyResolve(args.audienceOut));
  const document = args.doc ? new Document(args.doc) : null;
  if (document) {
    paths.push(pyResolve(document.path));
    wrong.push(...document.errors);
  }
  let rt;
  const lookDir = args.template ?? path.join(PAYLOAD, 'templates', 'general');
  try {
    rt = resolveTemplate(lookDir);
  } catch (e) {
    fail(`Cannot read the template ${args.template ?? 'ours'}. ${e instanceof Error ? e.message : String(e)}`);
  }
  const lookReport = templateReport(lookDir);
  const lookIssues = lookReport.issues.filter((x) => !(args.ignoreMissingPages && x.file === 'theirs/'));
  if (lookIssues.length) {
    fail(`Not built.\n- template check refused ${lookDir}:\n${lookIssues.map((x) => `  - ${x.file}: ${x.item}: ${x.message}`).join('\n')}`);
  }
  for (const n of lookReport.notes) if (n.startsWith('note theirs/page-')) console.log(n);
  if (new Set(paths).size !== paths.length) fail('Use separate paths for input files, presentation and audience copy.');
  // Layouts that do not fit this look's body box are left out: build refuses a slide that uses one.
  {
    const body = rt.frame.kinds.content.body.box;
    const excluded = new Set(excludedLayouts(guide().slides.map((s) => s.id), body).map((x) => x.id));
    if (excluded.size) {
      const gs = guide().slides.map((s, k) => ({ id: s.id, html: guide().sections[k] ?? '' }));
      const sections = slideSections(pages);
      sections.forEach((sec, i) => {
        const id = layoutOfSection(sec, gs);
        if (!id || !excluded.has(id)) return;
        const need = excludedLayouts([id], body)[0]!.need;
        const label = /aria-label="([^"]*)"/.exec(sec)?.[1] ?? '';
        wrong.push(`Slide ${i + 1}${label ? ` ("${label}")` : ''} uses the layout "${id}", which is left out for this look: it needs a body box of at least ${need.w} x ${need.h}, and the body box is ${body[2]} x ${body[3]}.`);
      });
    }
  }
  pages = pages.replace(/(<(?:img|source|video|audio)\b[^>]*?\s(?:src|poster)\s*=\s*)(["'])(.*?)\2/gi, (match, head: string, _quote: string, raw: string) => {
    const target = htmlUnescape(raw);
    if (/^(data:|https?:|#)/.test(target)) {
      if (target.startsWith('http')) wrong.push(`${target} needs a network. Save the picture and use its path`);
      return match;
    }
    const file = path.join(path.dirname(source), target);
    if (!isFile(file)) {
      wrong.push(`picture not found: ${file}`);
      return match;
    }
    const kind = guessType(file);
    return `${head}"data:${kind};base64,${fs.readFileSync(file).toString('base64')}"`;
  });
  const parsed = new Pages(pages);
  const entries = parsed.entries;
  wrong.push(...parsed.errors);
  const ids = entries.filter((e) => e.id).map((e) => e.id!);
  for (const e of entries) {
    for (const key of ['id', 'title'] as const) {
      if (!(e[key] ?? '').trim()) wrong.push(`Slide ${e.number} needs a ${key}.`);
    }
  }
  // The backup slides are the chapter Appendix, and they stand after the closing slide.
  const main = backupFrom(entries.map((e) => e.chapter));
  if (main === 0 && entries.length) wrong.push(`Slide 1 is in the chapter "${entries[0]!.chapter}". The backup slides stand after the talk: give the slides before them their own chapters.`);
  else {
    const stray = entries.findIndex((e, i) => i > main && !isAppendix(e.chapter));
    if (stray >= 0) wrong.push(`Slide ${stray + 1} is in the chapter "${entries[stray]!.chapter}", after the backup slides that begin at slide ${main + 1}. Backup slides stand last: move the slide before them, or give it the chapter "${entries[main]!.chapter}".`);
  }
  args.title = args.title || (entries[0]?.title ?? '') || 'Presentation';
  for (const i of [...new Set(ids.filter((id) => ids.filter((x) => x === id).length > 1))].sort()) wrong.push(`Two slides have the id "${i}".`);
  for (const i of ids) if (i.startsWith('/')) wrong.push(`The slide id "${i}" cannot begin with a slash.`);
  const known = new Set(document ? document.headings.map((h) => h[2]) : []);
  for (const [number, anchor] of parsed.cites) {
    if (!document) wrong.push(`Slide ${number} links to the document. Add --doc with its Markdown file.`);
    else if (anchor && !known.has(anchor)) {
      wrong.push(`Slide ${number} links to "#/doc/${anchor}", which is not a heading. Run: npx zz-deck deck outline ${args.doc}`);
    }
  }
  let base = fs.readFileSync(path.join(PAYLOAD, 'deck-chassis.html'), 'utf8');
  const marker = '<!-- deck:content -->';
  const count = (text: string, sub: string) => text.split(sub).length - 1;
  if (count(base, marker) !== 1) wrong.push('the chassis has been changed: its marker is missing');
  if (count(base, '/*TEMPLATE*/') !== 1 || count(base, '<!--TEMPLATE_FONTS-->') !== 1 || count(base, '<!--TEMPLATE_META-->') !== 1 || count(base, '<!--TEMPLATE_ICON-->') !== 1 || count(base, '<!-- deck:doc -->') !== 1) {
    wrong.push('Use deck-chassis.html from the same package as this command.');
  }
  if (wrong.length) fail('Not built.\n- ' + [...new Set(wrong)].join('\n- '));
  const templateLogo = signMarkup(rt);
  const documentHtml = document ? injectDocument(document.article(args.docLang || args.lang), rt) : '';
  const fontText = [pages, documentHtml, JSON.stringify(rt.frame), JSON.stringify(rt.material.logos), args.title ?? '', rt.source.name ?? ''].join('\n');
  base = base.replace('/*TEMPLATE_LOGO*/""', () => JSON.stringify(templateLogo).replaceAll('<', '\\u003c'))
    .replace('/*TEMPLATE*/', () => renderCss(rt))
    .replace('<!--TEMPLATE_FONTS-->', () => renderFonts(rt, { lang: args.lang, text: fontText, log: (line) => console.log(line) }))
    .replace('<!--TEMPLATE_META-->', () => templateMetaTags(rt) + templateTheirsMeta(rt))
    .replace('<!--TEMPLATE_ICON-->', () => `<link rel="icon" href="${tabIcon(rt)}">`)
    .replace('/*TEMPLATE_FONTS*/', () => '');
  base = base.replace('<!-- deck:doc -->', () => documentHtml);
  const about: Record<string, unknown> = document ? { doc: { title: document.title, file: path.basename(document.path) } } : {};
  const [said, unmatched]: [string[], Finding[]] = document ? agree(pages, entries, parsed.cites, document) : [[], []];
  if (unmatched.length) about.numbers = unmatched.map((f) => ({ n: f.n, id: f.id, say: f.say }));
  const [labelSaid, labelFindings]: [string[], Finding[]] = document ? labelAgree(pages, entries, parsed.cites, document) : [[], []];
  if (labelFindings.length) about.labels = labelFindings.map((f) => ({ n: f.n, id: f.id, say: f.say }));
  const write = (outPath: string, body: string, audience: boolean) => {
    const manifest = { name: args.title, version: meta().version, slides: entries, ...(main < entries.length ? { main } : {}), audience, ...about };
    const metaJson = pyJsonDumps(manifest, { ensureAscii: false }).replaceAll('<', '\\u003c');
    let deck = base.replace(marker, () => `${body}\n<script id="deck-manifest" type="application/json">${metaJson}</script>`);
    deck = deck.replace('<html lang="en" data-product="general">', () => `<html lang="${htmlEscape(args.lang)}" data-product="${htmlAttr(rt.source.id)}">`);
    deck = deck.replace('<title>zz-deck</title>', () => `<title>${htmlEscape(args.title!)}</title>`);
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, deck, 'utf8');
    const notes = parsed.remove.length;
    const tail = audience
      ? `without their ${notes} notes. Everything else is in it${document ? ', the whole document included' : ''}: read it before it is sent.`
      : `${notes} notes.`;
    const size = Buffer.byteLength(deck, 'utf8');
    const backup = entries.length - main;
    const held = backup ? `${main} slides and ${backup} backup slide${backup === 1 ? '' : 's'} (${slideLabel(main, main)}${backup > 1 ? ` to ${slideLabel(entries.length - 1, main)}` : ''})` : `${entries.length} slides`;
    log(`${pyResolve(outPath)}  ${held}, ${tail} Size: ${formatBytes(size)}.`);
    if (size > 8 * 1024 * 1024) {
      const parts: { name: string; size: number }[] = [
        { name: 'the document', size: Buffer.byteLength(documentHtml, 'utf8') },
        { name: 'the slides', size: Buffer.byteLength(body, 'utf8') },
      ];
      const fontRe = /@font-face\{font-family:([^;]+);src:url\(data:[^;]+;base64,([^)]*)\)/g;
      let m: RegExpExecArray | null;
      while ((m = fontRe.exec(deck))) parts.push({ name: `the embedded font ${m[1]!.replace(/^["']|["']$/g, '')}`, size: Math.floor(m[2]!.length * 3 / 4) });
      const imgRe = /src="data:image\/[^;]+;base64,([^"]+)"/g;
      while ((m = imgRe.exec(deck))) parts.push({ name: 'a picture', size: Math.floor(m[1]!.length * 3 / 4) });
      const largest = parts.sort((x, y) => y.size - x.size)[0]!;
      log(`Largest part: ${largest.name} (${formatBytes(largest.size)}).`);
    }
  };
  write(args.out, injectFrame(pages, rt, main), false);
  if (args.audienceOut) write(args.audienceOut, injectFrame(parsed.audience(), rt, main), true);
  if (document) {
    const countWord = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
    log(`Whole document included in each file: ${path.basename(document.path)}, ${countWord(document.headings.length, 'heading')}, ${countWord(document.tables, 'table')}, `
      + `${countWord(document.code, 'code block')}, ${countWord(document.figures, 'figure')}, ${countWord(document.pictures, 'picture')}. The file opens on a page that offers both.`);
    log(document.report().join('\n'));
    log(said.join('\n'));
    if (labelSaid.length) log(labelSaid.join('\n'));
  }
  log(`Then: npx zz-deck deck check ${args.out} --shots ${path.join(path.dirname(args.out), 'shots')}`);
}
