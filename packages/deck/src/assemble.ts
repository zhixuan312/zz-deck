// Build one offline file from the slides and the document, and the shared page checks.
import fs from 'node:fs';
import path from 'node:path';
import { fail, pyOsError } from './fail.ts';
import { HTMLParser, type Attr } from './htmlparser.ts';
import { Document } from './markdown.ts';
import { checkSeries } from './series.ts';
import {
  htmlEscape, htmlUnescape, isFile, pyJsonDumps, pyJsonLoads, pyPathJoin, pyResolve, splitWhitespace,
} from './py.ts';
import { PAYLOAD, meta } from './config.ts';
import { agree, labelAgree, type Finding } from './agree.ts';

export interface BuildArgs {
  slides: string;
  title?: string;
  out: string;
  audienceOut?: string;
  lang: string;
  product: string;
  brand?: string;
  doc?: string;
  docLang?: string;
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

function rgbToHls(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const sum = max + min, range = max - min;
  const l = sum / 2;
  if (min === max) return [0, l, 0];
  const s = l <= 0.5 ? range / (max + min) : range / (2 - max - min);
  const rc = (max - r) / range, gc = (max - g) / range, bc = (max - b) / range;
  let h: number;
  if (r === max) h = bc - gc;
  else if (g === max) h = 2 + rc - bc;
  else h = 4 + gc - rc;
  h = ((h / 6) % 1 + 1) % 1;
  return [h, l, s];
}

function hlsToRgb(h: number, l: number, s: number): [number, number, number] {
  if (s === 0) return [l, l, l];
  const m2 = l <= 0.5 ? l * (1 + s) : l + s - l * s;
  const m1 = 2 * l - m2;
  const v = (hue: number): number => {
    hue = ((hue % 1) + 1) % 1;
    if (hue < 1 / 6) return m1 + (m2 - m1) * hue * 6;
    if (hue < 0.5) return m2;
    if (hue < 2 / 3) return m1 + (m2 - m1) * (2 / 3 - hue) * 6;
    return m1;
  };
  return [v(h + 1 / 3), v(h), v(h - 1 / 3)];
}

function pyRound(v: number): number {
  const floor = Math.floor(v);
  const diff = v - floor;
  if (diff > 0.5) return floor + 1;
  if (diff < 0.5) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

export function palette(value: string): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(value)) fail('Use a six-digit accent such as "#D45C31".');
  const rgb = [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255) as [number, number, number];
  const [h, , sat0] = rgbToHls(...rgb);
  const sat = Math.min(sat0, (Math.max(...rgb) - Math.min(...rgb)) * 2, 0.74);
  const tone = (target: number, amount = 1): string => {
    let low = 0, high = 1;
    let channels: [number, number, number] = [0, 0, 0];
    for (let k = 0; k < 18; k++) {
      const light = (low + high) / 2;
      channels = hlsToRgb(h, light, sat * amount);
      const lum = channels.reduce((sum, v, i) => {
        const w = [0.2126, 0.7152, 0.0722][i]!;
        return sum + w * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      }, 0);
      if (lum > target) high = light; else low = light;
    }
    return '#' + channels.map((v) => pyRound(v * 255).toString(16).padStart(2, '0')).join('');
  };
  const tokens: [string, string][] = [
    ['brand-color', value], ['accent', tone(0.125)], ['deep', tone(0.072, 0.9)], ['focus', tone(0.104)],
    ['mid', tone(0.28, 0.73)], ['pale', tone(0.61, 0.64)], ['mist', tone(0.865, 0.52)],
    ['art-night', tone(0.101, 0.9)], ['art-mist', tone(0.75, 0.5)], ['art-paper', tone(0.072, 0.9)],
    ['art-white', tone(0.89, 0.48)], ['whisper', tone(0.92, 0.4)], ['part-line', tone(0.23, 0.56)],
    ['part-1', tone(0.49, 0.56)], ['part-2', tone(0.61, 0.53)], ['part-3', tone(0.74, 0.49)], ['part-4', tone(0.85, 0.44)],
  ];
  return tokens.map(([k, v]) => `--${k}:${v}`).join(';');
}

const LOGO_MIME: Record<string, string> = { '.svg': 'svg+xml', '.png': 'png', '.webp': 'webp', '.jpg': 'jpeg', '.jpeg': 'jpeg' };

function identity(args: BuildArgs, inputs: string[]): [string, string, string] {
  if (!args.brand) {
    if (args.product === 'general') return ['general', '', ''];
    const preset = (JSON.parse(fs.readFileSync(path.join(PAYLOAD, 'presets.json'), 'utf8')) as Record<string, { css: string; sign: string }>)[args.product]!;
    return [args.product, preset.css, preset.sign];
  }
  const brand = path.normalize(args.brand);
  inputs.push(pyResolve(brand));
  let profile: unknown;
  try {
    profile = pyJsonLoads(fs.readFileSync(brand, 'utf8'));
  } catch (e) {
    fail(`Cannot read brand profile ${brand}. ${e instanceof Error && 'code' in e ? pyOsError(e, brand) : e instanceof Error ? e.message : String(e)}`);
  }
  const rec = profile as Record<string, unknown>;
  if (!rec || typeof rec !== 'object' || Array.isArray(rec) || Object.keys(rec).some((k) => !['name', 'accent', 'logo'].includes(k))) {
    fail('Supply a JSON object with name and optional accent and logo.');
  }
  for (const key of ['name', 'accent', 'logo']) {
    if (key === 'name' || key in rec) {
      if (typeof rec[key] !== 'string' || !(rec[key] as string).trim()) fail(`Provide a nonempty ${key} in the brand profile.`);
    }
  }
  const name = htmlEscape((rec.name as string).trim());
  const css = 'accent' in rec ? palette(rec.accent as string) : '';
  let sign = `<span>${name}</span>`;
  if ('logo' in rec) {
    const logo = pyPathJoin(path.dirname(brand), rec.logo as string);
    inputs.push(pyResolve(logo));
    const mime = LOGO_MIME[path.extname(logo).toLowerCase()];
    if (!mime || !isFile(logo) || !fs.statSync(logo).size) {
      fail(`Use a local SVG, PNG, JPEG or WebP logo relative to ${brand}. Cannot load ${logo}.`);
    }
    const data = fs.readFileSync(logo).toString('base64');
    sign = `<img alt="${name}" src="data:image/${mime};base64,${data}">`;
  }
  return ['custom', css, sign];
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
  const [product, css, sign] = identity(args, paths);
  if (new Set(paths).size !== paths.length) fail('Use separate paths for input files, presentation and audience copy.');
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
  if (args.brand && !parsed.signs) wrong.push('Add <p class="eyebrow" data-sign></p> to the cover for the product name or logo.');
  if (count(base, '/*PROFILE*/') !== 1 || count(base, '/*SIGNS*/{}') !== 1 || count(base, '<!-- ZZ:DOC -->') !== 1) {
    wrong.push('Use deck-chassis.html from the same package as this command.');
  }
  if (wrong.length) fail('Not built.\n- ' + [...new Set(wrong)].join('\n- '));
  const signsJson = pyJsonDumps(sign && parsed.signs ? { [product]: sign } : {}).replaceAll('<', '\\u003c');
  base = base.replace('/*SIGNS*/{}', () => signsJson).replace('/*PROFILE*/', () => (css ? `:root{${css}}` : ''));
  base = base.replace('<!-- ZZ:DOC -->', () => (document ? document.article(args.docLang || args.lang) : ''));
  const about: Record<string, unknown> = document ? { doc: { title: document.title, file: path.basename(document.path) } } : {};
  const [said, unmatched]: [string[], Finding[]] = document ? agree(pages, entries, parsed.cites, document) : [[], []];
  if (unmatched.length) about.numbers = unmatched.map((f) => ({ n: f.n, id: f.id, say: f.say }));
  const [labelSaid, labelFindings]: [string[], Finding[]] = document ? labelAgree(pages, entries, parsed.cites, document) : [[], []];
  if (labelFindings.length) about.labels = labelFindings.map((f) => ({ n: f.n, id: f.id, say: f.say }));
  const write = (outPath: string, body: string, audience: boolean) => {
    const manifest = { name: args.title, version: meta().version, slides: entries, audience, ...about };
    const metaJson = pyJsonDumps(manifest, { ensureAscii: false }).replaceAll('<', '\\u003c');
    let deck = base.replace(marker, () => `${body}\n<script id="deck-manifest" type="application/json">${metaJson}</script>`);
    deck = deck.replace('<html lang="en" data-product="general">', () => `<html lang="${htmlEscape(args.lang)}" data-product="${product}">`);
    deck = deck.replace('<title>ZZ Deck</title>', () => `<title>${htmlEscape(args.title!)}</title>`);
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, deck, 'utf8');
    const notes = parsed.remove.length;
    const tail = audience
      ? `without their ${notes} notes. Everything else is in it${document ? ', the whole document included' : ''}: read it before it is sent.`
      : `${notes} notes.`;
    console.log(`${pyResolve(outPath)}  ${entries.length} slides, ${tail}`);
  };
  write(args.out, pages, false);
  if (args.audienceOut) write(args.audienceOut, parsed.audience(), true);
  if (document) {
    const countWord = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
    console.log(`Whole document included in each file: ${path.basename(document.path)}, ${countWord(document.headings.length, 'heading')}, ${countWord(document.tables, 'table')}, `
      + `${countWord(document.code, 'code block')}, ${countWord(document.figures, 'figure')}, ${countWord(document.pictures, 'picture')}. The file opens on a page that offers both.`);
    console.log(document.report().join('\n'));
    console.log(said.join('\n'));
    if (labelSaid.length) console.log(labelSaid.join('\n'));
  }
  console.log(`Then: npx zz-deck deck check ${args.out} --shots ${path.join(path.dirname(args.out), 'shots')}`);
}
