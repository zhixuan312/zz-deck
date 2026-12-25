// A first set of slides from the document, one for each section.
import fs from 'node:fs';
import path from 'node:path';
import { fail, pyOsError } from './fail.ts';
import { Document, type ListEntry, type Part } from './markdown.ts';
import { Pages } from './assemble.ts';
import { slideLabel } from './appendix.ts';
import { meta } from './config.ts';
import { shellWord, templateReport } from './template/check.ts';
import type { LookJson } from './template/types.ts';
import { chooseLook } from './template/store.ts';
import { readLook, resolveTemplate } from './template/load.ts';
import { excludedLayouts } from './template/fit.ts';
import { hasStructure, sameHeading, withoutNumber, type Structure } from './template/structure.ts';
import { amountsOf, cellNumber, headingUnit, type CellNumber } from './units.ts';
import {
  cpLen, htmlEscape, pyJsonDumps, pyResolve, pyRound, splitWhitespace, stripChars,
} from './py.ts';

export const BRIEF_FILE = `Audience:
Point:
Ask:
Time:
Language:

<!--
Fill each line from the article once it is written, best effort. One line each.

Audience   Who is in the room, what they know already and what they care about.
Point      The one sentence they should be able to repeat afterwards.
Ask        What they are asked to decide or do. Write "none" when nothing is asked.
Time       Minutes for the talk, as a number.
Language   The audience's language as a tag, such as zh-CN or en-US.
-->
`;

const BRIEF = ['Audience', 'Point', 'Ask', 'Time', 'Language'] as const;
type BriefName = typeof BRIEF[number];
export interface Brief extends Record<BriefName, string> { template: string; structure: boolean; minutes: number; asks: boolean }

// A brief's Template line is a folder (relative to the brief), "ours", or empty (follow the default rule).
function briefTemplate(raw: string, briefPath: string): string {
  if (!raw || raw === 'ours') return raw;
  const base = path.dirname(path.resolve(briefPath));
  const value = raw.trim();
  if (value.includes('/') || value.includes('\\') || path.isAbsolute(value)) return path.resolve(base, value);
  const candidate = path.resolve(base, value);
  try { if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) return candidate; } catch { /* leave the name */ }
  return value;
}

function briefText(filePath: string): string {
  let text: string;
  try { text = fs.readFileSync(filePath, 'utf8'); }
  catch (e) {
    fail(`Cannot read the brief ${filePath}. ${pyOsError(e, filePath)}\nMake one with: npx zz-deck deck start --out ${path.dirname(filePath)}`);
  }
  return text.replace(/<!--.*?-->/gs, '');
}

/** The two lines that name the look and say whether its structure is taken. Left out, the look is the default and the structure stays unused. */
export function briefLook(filePath: string): { template: string; structure: boolean } {
  const text = briefText(filePath);
  const line = (name: string): string => new RegExp(`^[ \\t]*${name}[ \\t]*[:\\uff1a][ \\t]*(.*)$`, 'mi').exec(text)?.[1]!.trim() ?? '';
  const said = line('Structure').replace(/[.\u3002]$/, '').toLowerCase();
  if (!['', 'yes', 'no', '\u662f', '\u5426'].includes(said)) fail(`The brief ${filePath} is not finished.\n- Structure is "yes" or "no": yes only when this deck is a new edition of the file the look was learned from.`);
  return { template: briefTemplate(line('Template'), filePath), structure: said === 'yes' || said === '\u662f' };
}

/** A look whose words go to a person or an agent: read only after template check passes, as `deck build` does. */
export function checkedLook(dir: string): LookJson {
  let issues: { file: string; item: string; message: string }[];
  try { issues = templateReport(dir).issues; }
  catch (e) { fail(`Cannot read the template ${dir}. ${e instanceof Error ? e.message : String(e)}`); }
  if (issues.length) fail(`template check refused ${dir}:\n${issues.map((x) => `- ${x.file}: ${x.item}: ${x.message}`).join('\n')}`);
  return readLook(dir);
}

/** The structure of the look a brief names, when the brief takes it. */
export function briefStructure(brief: { template: string; structure: boolean }): { structure: Structure; id: string; dir: string } | null {
  if (!brief.structure) return null;
  const look = chooseLook(brief.template || undefined);
  const structure = checkedLook(look.dir).structure;
  if (!hasStructure(structure)) {
    console.log(`Structure: the brief says yes, and the look ${look.id || look.dir} carries none. It is made as any other deck. To learn it, read the company's file again with npx zz-deck template read.`);
    return null;
  }
  return { structure, id: look.id, dir: look.dir };
}

export function readBrief(filePath: string): Brief {
  const text = briefText(filePath);
  const brief: Partial<Brief> & Record<string, unknown> = {};
  const wrong: string[] = [];
  for (const name of BRIEF) {
    const m = new RegExp(`^[ \\t]*${name}[ \\t]*[:\\uff1a][ \\t]*(.*)$`, 'mi').exec(text);
    const value = m ? m[1]!.trim() : '';
    brief[name] = value;
    if (!value) wrong.push(`${name} is empty.`);
  }
  const minutes = /\d+/.exec(brief.Time as string);
  if ((brief.Time as string) && !minutes) wrong.push('Time needs the minutes as a number, such as "Time: 10".');
  if ((brief.Language as string) && !/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(brief.Language as string)) {
    wrong.push('Language needs a tag such as zh-CN or en-US.');
  }
  if (wrong.length) fail(`The brief ${filePath} is not finished.\n- ${wrong.join('\n- ')}\nFill it from the article, best effort, and name the value you chose in the handover.`);
  brief.minutes = parseInt(minutes![0], 10);
  brief.asks = !['none', 'nothing', 'no', '\u65e0', '\u6ca1\u6709'].includes(stripChars(brief.Ask as string, ' ."\'').toLowerCase());
  Object.assign(brief, briefLook(filePath));
  return brief as Brief;
}

export function sentence(text: string): string {
  const m = /^.+?(?:[.!?](?=["\u201d')\]]*(?:\s|$))|[\u3002\uff01\uff1f][\u201d\u300d]?)/s.exec(text);
  return (m ? m[0] : text).trim();
}

interface Unit {
  top: boolean;
  heading: string;
  anchor: string;
  blocks: Part[];
  children: Unit[];
  chapter: string;
  appendix: boolean;
  layout?: string;
  stage?: string;
  held?: string;
  todo?: string;
  info?: string;
}

function units(document: Document): Unit[] {
  const levels = document.parts.filter((p) => p[0] === 'h').map((p) => (p as ['h', number, string, string])[1]);
  let base = 2;
  for (let n = 1; n <= 6; n++) {
    if (levels.filter((l) => l === n).length > 1) { base = n; break; }
  }
  const out: Unit[] = [];
  let unit: Unit | null = null, parent: Unit | null = null, appendix = false;
  for (const part of document.parts) {
    if (part[0] === 'h' && document.appendix && part[3] === document.appendix) appendix = true;
    if (part[0] === 'h' && base <= part[1] && part[1] <= base + 1) {
      const [, level, text, anchor] = part;
      const top: boolean = level === base || parent === null;
      unit = { top, heading: text, anchor, blocks: [], children: [], chapter: top ? text : parent!.heading, appendix };
      if (top) parent = unit;
      else parent!.children.push(unit);
      out.push(unit);
    } else if (unit && part[0] !== 'h') {
      unit.blocks.push(part);
    }
  }
  return out;
}

// "Appendix A. Replay results" names its slide "Replay results": the chapter already says it is the appendix.
function backupName(heading: string): string {
  const name = bare(heading);
  return name.replace(/^(?:appendix|\u9644\u5f55)(?:\s*(?:[A-Z]|\d{1,2}|[\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341]{1,2})(?![\p{L}\p{N}]))?\s*[.:\uff1a\u3001\u2013\u2014-]*\s*/iu, '').trim() || name;
}

function bare(heading: string): string {
  const out = heading.replace(/^\s*(?:\d+[a-z]?[.)\u3001](?!\d)|[\u7b2c][\d\u4e00-\u9fff]+[\u7ae0\u8282\u90e8\u5206]+)\s*/, '').trim();
  return out || heading;
}

const NUMBER = /^[-+\u2212~\u2248<>]?\s*[A-Z]{0,3}[$\u20ac\u00a3\u00a5]?\d[\d,.]*\s*(?:%|[A-Za-z\u4e00-\u9fff]{1,3})?$/;

let WORDS = meta().draftWords['en-US']!;
let cut = 0;
let zhLang = false;

function periodRun(values: string[]): boolean {
  const v = values.map((x) => x.trim());
  if (v.length < 3) return false;
  const all = (re: RegExp) => v.every((x) => re.test(x));
  if (all(/^(?:19|20)\d{2}(?:\s*年)?$/)) return true;
  if (all(/^(?:19|20)\d{2}[-/.]\d{1,2}(?:[-/.]\d{1,2})?$/)) return true;
  if (all(/^\d{1,2}\s*月$/)) return true;
  if (all(/^(?:Q[1-4]|(?:19|20)?\d{2}\s*Q[1-4]|(?:第)?[一二三四1-4]季度)$/i)) return true;
  if (all(/^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?$/i)) return true;
  if (all(/^\d{1,2}[-/]\d{1,2}(?:[-/]\d{2,4})?$/)) return true;
  if (all(/^(?:week|wk|day|month|year|周|第)\s*\d+$/i)) return true;
  if (all(/^(?:W|D|M|Y)\d+$/)) return true;
  if (all(/^\d+$/) && v.every((x, i) => i === 0 || Number(x) > Number(v[i - 1]))) return true;
  return false;
}

function briefWords(rest: string): string {
  if (cpLen(rest) <= 150) return rest;
  cut += 1;
  return sentence(rest);
}

function rowsOf(items: ListEntry[]): string {
  const e = htmlEscape;
  return '<div class="rows">' + items.map(([name, rest], i) =>
    `<div class="row"><span class="no">${i + 1}</span><h3>${e(name)}</h3>` + (rest ? `<p>${e(briefWords(rest))}</p>` : '') + '</div>').join('') + '</div>';
}

function choose(unit: Unit): [string, string, string, string, string] {
  const e = htmlEscape;
  const blocks = unit.blocks;
  const kinds = blocks.map((b) => b[0]);
  if (kinds.includes('figure')) {
    const block = blocks[kinds.indexOf('figure')] as ['figure', string, string, unknown];
    const [, kind, say, data] = block;
    const body = `<figure class="fig" data-fig="${kind}" aria-label="${e(say)}"><script type="application/json">`
      + pyJsonDumps(data, { ensureAscii: false }).replaceAll('<', '\\u003c') + '</script></figure>';
    const table = blocks.find((b) => b[0] === 'table') as ['table', string[], string[][]] | undefined;
    const todo = table
      ? `its table (${table[2].length} row${table[2].length === 1 ? '' : 's'} and ${table[1].length} column${table[1].length === 1 ? '' : 's'}) is left out: a slide holds a figure or a table, not both`
      : '';
    return [meta().figureLayout[kind] ?? kind, body, '', todo, ''];
  }
  let held = '';
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i]!;
    if (block[0] === 'table') {
      const [, head, rows] = block;
      if (!(rows.length >= 1 && rows.length <= 7) || !(head.length >= 2 && head.length <= 5)) {
        if (!held) held = `its table has ${rows.length} rows and ${head.length} columns, and a slide holds seven and five: choose the rows that carry the point`;
        continue;
      }
      let tableNote = '';
      if (head.length === 2 && rows.length >= 3 && rows.length <= 7) {
        const nums = rows.map((r) => cellNumber(r[1] ?? ''));
        const hUnit = headingUnit(head[1] ?? '');
        const units = new Set(nums.map((n) => (n ? n.unit || hUnit : '').toLowerCase()));
        if (nums.every(Boolean) && units.size === 1) {
          const unit = nums[0]!.unit || hUnit;
          if (amountsOf(nums as CellNumber[], unit)) {
            const kind = periodRun(rows.map((r) => r[0] ?? '')) ? 'columns' : 'bars';
            const data: Record<string, unknown> = { items: rows.map((r, k) => [r[0] ?? '', nums[k]!.value]) };
            if (unit) data.unit = unit;
            const say = zhLang
              ? `${head[1]}：${rows.map((r, k) => `${r[0]} ${nums[k]!.raw}`).join('，')}。`
              : `${head[1]} by ${head[0]}: ${rows.map((r, k) => `${r[0]} ${nums[k]!.raw}`).join(', ')}.`;
            const layout = meta().figureLayout[kind] ?? kind;
            const body = `<figure class="fig" data-fig="${kind}" aria-label="${e(say)}"><script type="application/json">`
              + pyJsonDumps(data, { ensureAscii: false }).replaceAll('<', '\\u003c') + '</script></figure>';
            const info = `its table (one text column and one numeric column in one unit) is drawn as ${kind} (${layout}); run npx zz-deck layouts records to keep it as a table`;
            return [layout, body, '', '', info];
          }
          tableNote = 'its numbers have no unit; when they are amounts, draw them as bars (ranking): write the unit in the cells or the column heading, or run npx zz-deck layouts bars';
        }
      }
      const side = head.map((_h, k) => {
        const filled = rows.filter((r) => r[k]);
        return filled.length > 0 && filled.every((r) => NUMBER.test(r[k]!));
      });
      const n = side.map((s, k) => (s && k ? ' class="n"' : ''));
      const body = '<table class="table table--fill table--data"><thead><tr>'
        + head.map((c, k) => `<th${n[k]}>${e(c)}</th>`).join('') + '</tr></thead><tbody>'
        + rows.map((r) => '<tr>' + r.map((c, k) => (k ? `<td${n[k]}>${e(c)}</td>` : `<th>${e(c)}</th>`)).join('') + '</tr>').join('')
        + '</tbody></table>';
      return ['records', body, '', '', tableNote];
    }
    if (block[0] === 'ol' || block[0] === 'ul') {
      let items = block[1];
      const listBlocks = blocks.map((b, k) => [b, k] as const).filter(([b]) => b[0] === 'ol' || b[0] === 'ul');
      const others = listBlocks.filter(([, k]) => k !== i).map(([b]) => b as ['ol' | 'ul', ListEntry[]]);
      const also = !others.length ? ''
        : others.length === 1
          ? `its ${['first', 'second', 'third', 'fourth', 'fifth'][listBlocks.findIndex(([, k]) => k === blocks.indexOf(others[0]!))] ?? 'other'} list (${others[0]![1].length} item${others[0]![1].length === 1 ? '' : 's'}) is left out: a slide holds one list, so choose which one`
          : `its other ${others.length} lists are left out: a slide holds one list, so choose which one`;
      let named = items.every(([name]) => Boolean(name));
      if (block[0] === 'ol' && (named || items.every(([, rest]) => rest.length <= 48))) {
        if (!(items.length >= 3 && items.length <= 5)) {
          if (!held) held = `its ${items.length} steps do not fit the three to five a slide holds: group them, or use timeline or lanes`;
          continue;
        }
        const steps = items.map(([name, rest], k) =>
          `<div class="step "><span class="no">${k + 1}</span><div><h3>${e(name || rest)}</h3>`
          + (name && rest ? `<p>${e(briefWords(rest))}</p>` : '') + '</div></div>').join('');
        return ['process', `<div class="steps">${steps}</div>`, '', also, ''];
      }
      if (!named && items.every(([, rest]) => cpLen(sentence(rest)) <= 80)) {
        items = items.map(([, rest]) => {
          const first = sentence(rest);
          return [stripChars(first, '.\u3002'), rest.slice(first.length).trim()];
        });
        named = true;
      }
      if (named) {
        if (!(items.length >= 3 && items.length <= 5)) {
          if (!held) {
            held = items.length > 1
              ? `its ${items.length} points do not fit the three to five a slide holds: choose, or group them`
              : 'its one point does not fill a slide: fold it into the slide beside it';
          }
          continue;
        }
        return ['reasons', rowsOf(items), '', also, ''];
      }
      if (!held) held = 'its list has long items with no name in bold: a slide needs a short name for each point';
    }
    if (block[0] === 'quote' && splitWhitespace(block[1]).length <= 40 && cpLen(block[1]) <= 220) {
      const next = blocks[i + 1];
      const after = next && next[0] === 'p' ? next[1] : '';
      if (!after || cpLen(after) > 160) {
        if (!held) held = 'its quotation has no line after it that names the speaker and the date';
        continue;
      }
      const words = stripChars(block[1].trim(), '"\u201c\u201d\u300c\u300d');
      return ['quote', `<div class="quote"><blockquote>${WORDS.lq}${e(words)}${WORDS.rq}</blockquote><p class="lede">${e(after)}</p></div>`, '', '', ''];
    }
  }
  return ['', '', held, '', ''];
}

export interface DraftArgs { doc: string; brief: string; out: string }

export function draft(args: DraftArgs): void {
  const brief = readBrief(args.brief);
  const document = new Document(args.doc);
  if (document.errors.length) fail(`Not drafted. The document cannot be included yet.\n- ${document.errors.join('\n- ')}`);
  const out = args.out;
  if (fs.existsSync(out)) fail(`${path.basename(out)} already exists at ${out}. Delete or move it, or choose a new path with --out, so an edited file is never written over.`);
  const e = htmlEscape;
  const zh = brief.Language.toLowerCase().startsWith('zh');
  WORDS = meta().draftWords[zh ? 'zh-CN' : 'en-US']!;
  zhLang = zh;
  cut = 0;
  const slides: string[] = [];
  const lines: [string, string, string][] = [];
  const used = new Set<string>();
  const add = (key: string, chapter: string, title: string, layout: string, stage: string, unit?: Unit, head = true, ground = '', note = '', todo = '') => {
    while (used.has(key)) key += '-slide';
    used.add(key);
    const source = unit ? `\n<p class="source">${WORDS.source}<a href="#/doc/${e(unit.anchor)}">${e(unit.heading)}</a></p>` : '';
    slides.push(`<section class="slide" data-slide-id="${e(key)}" data-chapter="${e(chapter)}"` + (ground ? ` data-ground="${ground}"` : '') + (todo ? ` data-todo="${e(todo)}"` : '') + ` aria-label="${e(title)}">\n`
      + (head ? `<header class="head"><h2>${e(title)}</h2></header>\n` : '') + `<div class="stage">${stage}</div>${source}\n</section>`);
    lines.push([key, layout, note]);
  };
  const point = brief.Point, title = document.title;
  const stripWord = (s: string) => s.replace(/[^\p{L}\p{N}_]/gu, '').toLowerCase();
  const same = stripWord(point) === stripWord(title);
  add('cover', WORDS.start, title, 'cover', `<div class="cover"><p class="eyebrow" data-sign></p><h1>${e(title)}</h1>`
    + (same ? '' : `<p class="lede">${e(point)}</p>`) + '</div>', undefined, false, 'paper',
    "the article's title" + (same ? '' : ", and the brief's point under it"));
  let todo = 0;
  const shown = new Set<Unit>();
  const every = units(document);
  const allUnits = every.filter((u) => !u.appendix), backups = every.filter((u) => u.appendix);
  // Their order of pages, when this deck is a new edition of their file: a contents page after the cover, and an opener
  // before each section that takes two slides or more. What a content slide draws is still chosen by its own section.
  const taken = briefStructure(brief);
  const pages = taken?.structure.deck?.pages ?? [];
  const unfit = taken ? new Set(excludedLayouts(['reasons', 'section'], resolveTemplate(taken.dir).frame.kinds.content.body.box).map((x) => x.id)) : new Set<string>();
  const contents = pages.find((p) => p.role === 'contents');
  if (contents && !unfit.has('reasons')) {
    const tops = allUnits.filter((u) => u.top), fits = tops.length >= 3 && tops.length <= 5;
    const why = fits ? '' : `their contents page lists the main sections, and the article has ${tops.length}: a slide holds three to five, so group them`;
    if (!fits) todo += 1;
    add('contents', WORDS.start, withoutNumber(contents.title) || 'Contents', fits ? 'reasons' : 'TO DO', fits ? rowsOf(tops.map((u) => [bare(u.heading), ''])) : '<div class="copy"></div>', undefined, true, '', why || 'the article\'s main sections, where their file has its contents page', why);
  }
  const opens = pages.some((p) => p.role === 'section') && !unfit.has('section');
  let part = 0;
  const opener = (unit: Unit): void => {
    if (!opens || !unit.top) return;
    part += 1;
    const slidesOf = [unit, ...unit.children].filter((u) => u.layout).length;
    if (slidesOf < 2) return;
    const name = bare(unit.heading);
    add(`part-${unit.anchor}`, name, name, 'section', `<div class="section"><span class="no">${String(part).padStart(2, '0')}</span><h1>${e(name)}</h1></div>`, undefined, false, 'mist', 'opens the section, as their file does');
  };
  for (const unit of every) [unit.layout, unit.stage, unit.held, unit.todo, unit.info] = choose(unit);
  for (const unit of allUnits) {
    const name = bare(unit.heading), chapter = bare(unit.chapter);
    opener(unit);
    if (unit.layout) {
      const quote = unit.layout === 'quote', left = unit.todo || '';
      if (left) todo += 1;
      add(unit.anchor, chapter, name, unit.layout, unit.stage!, unit, !quote, quote ? 'paper' : '', left || unit.info || '', left);
      shown.add(unit);
    } else if (unit.top && !unit.children.some((c) => c.layout)) {
      shown.add(unit);
      for (const c of unit.children) shown.add(c);
      const parts: ListEntry[] = unit.children.map((c) => {
        const p = c.blocks.find((b) => b[0] === 'p');
        return [bare(c.heading), p && p[0] === 'p' ? p[1] : ''];
      });
      if (parts.length >= 3 && parts.length <= 5) {
        add(unit.anchor, chapter, name, 'reasons', rowsOf(parts), unit, true, '', 'its sub-headings, each with its first sentence');
        continue;
      }
      const firstBlock = unit.blocks.find((b) => b[0] === 'p');
      const first = firstBlock && firstBlock[0] === 'p' ? firstBlock[1] : '';
      todo += 1;
      const why = unit.held || unit.children.find((c) => c.held)?.held || 'it is reasoning with no list, table, figure or quotation';
      add(unit.anchor, chapter, name, 'TO DO', '<div class="copy">' + (first ? `<h3>${e(sentence(first))}</h3>` : '') + '</div>', unit, true, '', why, why);
    }
  }
  if (brief.asks) {
    add('close', WORDS.end, brief.Ask, 'statement', `<div class="statement"><h1>${e(brief.Ask)}</h1><p class="lede">${e(point)}</p></div>`,
      undefined, false, 'paper',
      "the brief's ask, with its point. When the room must decide, rebuild it as decision or verdict with the owners and dates the article gives");
  } else {
    add('close', WORDS.end, point, 'statement', `<div class="statement"><h1>${e(point)}</h1></div>`, undefined, false, 'paper', "the brief's point");
  }
  const n = slides.length;
  // The backup slides stand after the close. A section of the appendix takes one when a slide holds its shape; the rest are read in the document.
  for (const unit of backups) {
    if (!unit.layout) continue;
    const quote = unit.layout === 'quote';
    add(unit.anchor, WORDS.appendix, backupName(unit.heading), unit.layout, unit.stage!, unit, !quote, quote ? 'paper' : '', unit.todo || unit.info || '');
  }
  const text = slides.join('\n\n') + '\n';
  const wrong = new Pages(text).errors.filter((x) => !x.includes('TO DO'));
  if (wrong.length) fail(`Not drafted. Report this with the article:\n- ${wrong.join('\n- ')}`);
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, text, 'utf8');
  const low = Math.max(3, pyRound(brief.minutes / 2));
  const high = Math.max(low, pyRound(brief.minutes / 1.25));
  const backup = slides.length - n;
  const fit = low <= n && n <= high ? 'which fits' : n > high ? `so merge or cut ${n - high}` : 'so the talk has room for more evidence';
  console.log(`${pyResolve(out)}  ${n} slides${backup ? ` and ${backup} backup slide${backup === 1 ? '' : 's'}` : ''} drafted from ${path.basename(document.path)}. ${brief.minutes} minutes hold ${low} to ${high}, ${fit}.`);
  const width = Math.max(...lines.map(([key]) => cpLen(key)));
  lines.forEach(([key, layout, note], k) => {
    console.log(`  ${slideLabel(k, n).padStart(2, '0')}  ${key.padEnd(width)}  ${layout.padEnd(10)}` + (note ? `  ${note}` : ''));
  });
  const left = allUnits.filter((u) => !shown.has(u) && u.blocks.some((b) => b[0] !== 'h')).map((u) => bare(u.heading));
  const firstIdx = document.parts.findIndex((p) => p[0] === 'h' && allUnits.length > 0 && (p as ['h', number, string, string])[3] === allUnits[0]!.anchor);
  const first = firstIdx >= 0 ? firstIdx : document.parts.length;
  const above = document.parts.slice(0, first).some((p) => p[0] !== 'h');
  if (n <= 2) {
    console.log('No slide was drafted between the cover and the close: the document has no section a slide could take. Give the article a heading for each claim and draft again, or write the slides yourself with npx zz-deck layouts.');
  }
  console.log('Still for you, because no command can do them:');
  if (left.length) {
    console.log(`- ${left.length} section${left.length > 1 ? 's have' : ' has'} no slide and stay${left.length > 1 ? '' : 's'} in the document only: ${left.join('; ')}. Read each: a limit or a risk the room must hear goes on the slide beside it.`);
  }
  const aside = backups.filter((u) => !u.layout && u.blocks.length).map((u) => backupName(u.heading));
  if (aside.length) console.log(`- ${aside.length} section${aside.length > 1 ? 's' : ''} of the appendix stay${aside.length > 1 ? '' : 's'} in the document only: ${aside.join('; ')}. A slide can still cite them.`);
  if (taken) {
    const without = pages.filter((p) => (p.role === 'content' || p.role === 'summary') && p.title && !every.some((u) => sameHeading(u.heading, p.title)));
    console.log(`- The order is that of ${taken.id}, as the brief asks.${without.length ? ` Their pages with no section of their name here: ${without.map((p) => `"${p.title}"`).join('; ')}. Add the section when the material holds it.` : ''}`);
  }
  if (above && n > 2) console.log("- The text above the first section stays in the document only. The cover carries the brief's point in its place.");
  const last = brief.asks ? brief.Ask : point;
  if (!zh && splitWhitespace(title).length > 9) {
    console.log(`- The cover's title runs to ${splitWhitespace(title).length} words, and a cover holds nine. Shorten it on the cover, and keep the cover's aria-label the same.`);
  }
  if (!zh && splitWhitespace(last).length > 14) {
    console.log(`- The last slide's sentence runs to ${splitWhitespace(last).length} words, and a statement holds 14. Shorten it there, and say the rest in the line under it.`);
  }
  console.log('- Every title is the heading of its section. Rewrite each as the claim its slide proves.');
  if (todo) {
    console.log(`- ${todo} slide${todo > 1 ? 's' : ''} marked TO DO hold${todo > 1 ? '' : 's'} a heading and one sentence, and carr${todo > 1 ? 'y' : 'ies'} data-todo with the reason. `
      + 'Give each a layout, fold it into the slide beside it or delete it. The build refuses a slide that still has data-todo.');
  }
  if (cut) {
    console.log(`- ${cut} long point${cut > 1 ? 's were' : ' was'} cut to the first sentence. Read the section, and put back a caveat or a "not known" the cut removed.`);
  }
  console.log('- Every slide has its own chapter, named by its section. Group neighbouring slides under one name of a word or two, two to five chapters for a talk.');
  if (slides.some((s) => s.includes('data-fig=') || s.includes('class="table') || s.includes('<table'))) {
    console.log('- A figure or a table was copied whole. Mark the one bar, row or number the claim rests on.');
  }
  console.log('- Add speaker notes where the speaker needs a transition or a qualification.');
  const parent = path.dirname(out);
  const talk = parent === '.' ? 'talk.html' : path.join(parent, 'talk.html');
  const tpl = brief.template ? ` --template ${shellWord(brief.template)}` : '';
  console.log(`Then: npx zz-deck deck build ${args.out} --doc ${args.doc} --lang ${brief.Language}${tpl} --out ${talk}`);
}

