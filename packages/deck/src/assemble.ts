// Build one offline file from the slides and the document, and the shared page checks.
import fs from 'node:fs';
import path from 'node:path';
import { fail } from './fail.ts';
import { HTMLParser, type Attr } from './htmlparser.ts';
import { Document } from './markdown.ts';
import { checkSeries } from './series.ts';
import {
  htmlEscape, htmlUnescape, isFile, pyJsonDumps, pyJsonLoads, pyResolve, splitWhitespace,
} from './py.ts';
import { PAYLOAD, meta } from './config.ts';
import { agree, labelAgree, type Finding } from './agree.ts';
import { resolveTemplate } from './template/load.ts';
import { templateIssues } from './template/check.ts';
import { injectDocument, injectFrame, renderCss, renderFonts, signMarkup, templateMetaTags } from './template/render.ts';
import { excludedLayouts, layoutOfSection, slideSections } from './template/fit.ts';
import { htmlAttr } from './template/writers.ts';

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
  signs = 0;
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
    if (Object.hasOwn(a, 'data-sign') && this.slide) this.signs += 1;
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
  const lookIssues = templateIssues(lookDir).filter((x) => !(args.ignoreMissingPages && x.file === 'theirs/'));
  if (lookIssues.length) {
    fail(`Not built.\n- template check refused ${lookDir}:\n${lookIssues.map((x) => `  - ${x.file}: ${x.item}: ${x.message}`).join('\n')}`);
  }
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
  const marker = '<!-- ZZ:CONTENT -->';
  const count = (text: string, sub: string) => text.split(sub).length - 1;
  if (count(base, marker) !== 1) wrong.push('the chassis has been changed: its marker is missing');
  if (count(base, '/*TEMPLATE*/') !== 1 || count(base, '<!--TEMPLATE_FONTS-->') !== 1 || count(base, '<!--TEMPLATE_META-->') !== 1 || count(base, '<!-- ZZ:DOC -->') !== 1) {
    wrong.push('Use deck-chassis.html from the same package as this command.');
  }
  if (wrong.length) fail('Not built.\n- ' + [...new Set(wrong)].join('\n- '));
  const sign = signMarkup(rt);
  const signsJson = pyJsonDumps(sign ? { [rt.source.id]: sign } : {}).replaceAll('<', '\\u003c');
  base = base.replace('/*SIGNS*/{}', () => signsJson)
    .replace('/*TEMPLATE*/', () => renderCss(rt))
    .replace('<!--TEMPLATE_FONTS-->', () => renderFonts(rt))
    .replace('<!--TEMPLATE_META-->', () => templateMetaTags(rt))
    .replace('/*TEMPLATE_FONTS*/', () => '');
  base = base.replace('<!-- ZZ:DOC -->', () => (document ? injectDocument(document.article(args.docLang || args.lang), rt) : ''));
  const about: Record<string, unknown> = document ? { doc: { title: document.title, file: path.basename(document.path) } } : {};
  const [said, unmatched]: [string[], Finding[]] = document ? agree(pages, entries, parsed.cites, document) : [[], []];
  if (unmatched.length) about.numbers = unmatched.map((f) => ({ n: f.n, id: f.id, say: f.say }));
  const [labelSaid, labelFindings]: [string[], Finding[]] = document ? labelAgree(pages, entries, parsed.cites, document) : [[], []];
  if (labelFindings.length) about.labels = labelFindings.map((f) => ({ n: f.n, id: f.id, say: f.say }));
  const write = (outPath: string, body: string, audience: boolean) => {
    const manifest = { name: args.title, version: meta().version, slides: entries, audience, ...about };
    const metaJson = pyJsonDumps(manifest, { ensureAscii: false }).replaceAll('<', '\\u003c');
    let deck = base.replace(marker, () => `${body}\n<script id="deck-manifest" type="application/json">${metaJson}</script>`);
    deck = deck.replace('<html lang="en" data-product="general">', () => `<html lang="${htmlEscape(args.lang)}" data-product="${htmlAttr(rt.source.id)}">`);
    deck = deck.replace('<title>ZZ Deck</title>', () => `<title>${htmlEscape(args.title!)}</title>`);
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, deck, 'utf8');
    const notes = parsed.remove.length;
    const tail = audience
      ? `without their ${notes} notes. Everything else is in it${document ? ', the whole document included' : ''}: read it before it is sent.`
      : `${notes} notes.`;
    log(`${pyResolve(outPath)}  ${entries.length} slides, ${tail}`);
  };
  write(args.out, injectFrame(pages, rt), false);
  if (args.audienceOut) write(args.audienceOut, injectFrame(parsed.audience(), rt), true);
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
