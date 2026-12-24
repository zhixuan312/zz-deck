import { useEmptyDeckHome } from './deck-home.mjs';
useEmptyDeckHome();
// template decks: every company sample is read into a look, sealed, and drawn through real decks (the talk, the
// product and a cover-only deck with each literal cover title), in both languages; every deck runs deck check.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fontArgsFor, attachCompanyFonts } from './company-fonts.mjs';
import * as pw from '@playwright/test';
import { imageAspect, logoMinContrast, svgWellFormed } from '../packages/deck/dist/template/media.js';
import { pngRgba, svgRaster } from '../packages/deck/dist/template/raster.js';
import { logoFileIssue } from '../packages/deck/dist/template/check.js';
import { logoMarkup } from '../packages/deck/dist/template/render.js';
import { tabIcon } from '../packages/deck/dist/template/icon.js';
import { contrast } from '../packages/deck/dist/template/soft.js';

const ROOT = process.cwd();
const CLI = path.join(ROOT, 'packages/deck/dist/cli.js');
const SAMPLES = process.env.ZZ_SAMPLES_DIR ? path.resolve(process.env.ZZ_SAMPLES_DIR) : path.join(ROOT, 'checks/samples/companies');
const OUT = path.join(ROOT, 'out/template-decks');
const CHROME_BIN = process.env.DECK_BROWSER || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
].find((f) => fs.existsSync(f)) || pw.chromium.executablePath();

function cli(args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, out: (r.stdout || '') + (r.stderr || '') };
}
function must(args) {
  const r = cli(args);
  if (r.status !== 0) throw new Error(`zz-deck ${args.join(' ')} failed (${r.status}):\n${r.out.trim()}`);
  return r.out;
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const COVERS = {
  'en-US': { title: 'Give every customer its own rate limit', lede: "One customer's burst should cost only that customer." },
  'zh-CN': { title: '让每个客户有自己的限流额度', lede: '一个客户的突发流量，只应该影响这一个客户。' },
};

function sampleOf(dir, id) {
  const all = fs.readdirSync(dir).sort();
  const pptx = all.find((f) => /\.pptx?$/i.test(f) || /\.potx$/i.test(f));
  const docx = all.find((f) => /\.docx$/i.test(f) || /\.dotx$/i.test(f));
  const pdf = (id === 'lumaquill' ? all.find((f) => /brand-guidelines\.pdf$/i.test(f)) : undefined) ?? all.find((f) => /\.pdf$/i.test(f) && f !== 'pages.pdf');
  if (pptx) return { file: pptx, kind: 'pptx' };
  if (docx) return { file: docx, kind: 'docx' };
  if (pdf) return { file: pdf, kind: 'pdf' };
  return null;
}

function coverHtml(lang) {
  const c = COVERS[lang];
  return `<section class="slide" data-slide-id="cover" data-ground="paper" aria-label="${esc(c.title)}">
<div class="stage"><div class="cover"><p class="eyebrow" data-sign></p><h1>${esc(c.title)}</h1><p class="lede">${esc(c.lede)}</p><p class="meta"><span>${lang === 'zh-CN' ? '董事会' : 'Board meeting'}</span><span>${lang === 'zh-CN' ? '3 月 12 日' : '12 March'}</span></p></div></div>
</section>
`;
}

function closingHtml(lang) {
  const text = lang === 'zh-CN'
    ? { title: '批准四个晚上的固定样例', lede: '两个人在大堂值守四晚，每晚两小时。' }
    : { title: 'Approve four fixed evenings', lede: 'Two people at the desk for two hours on each of four evenings.' };
  return `<section class="slide" data-slide-id="close" data-chapter="Close" data-ground="paper" aria-label="${esc(text.title)}">
<div class="stage"><div class="statement"><h1>${esc(text.title)}</h1><p class="lede">${esc(text.lede)}</p></div></div>
<p class="source">Source: fictional example.</p>
</section>
`;
}

function fullHtml(lang) {
  const t = lang === 'zh-CN'
    ? { title: '一张图说明一件事', note: '照片拍下大堂的晚间服务台。', source: '虚构示例。' }
    : { title: 'One picture carries one note', note: 'The photograph shows the evening desk in the lobby.', source: 'Fictional example.' };
  return `<section class="slide full" data-slide-id="picture-full" data-chapter="Open" data-ground="paper" aria-label="${esc(t.title)}">
<div class="visual"><svg viewBox="0 0 1440 810" width="1440" height="810" aria-hidden="true"><rect width="1440" height="810" fill="#b9b2a4"/></svg></div>
<div class="stage"><div class="panel"><h3>${esc(t.title)}</h3><p>${esc(t.note)}</p></div></div>
<p class="source">Source: <a href="#/doc">${esc(t.source)}</a></p>
</section>
`;
}
// A person's own reasons slide may take the id `type`; the kit's type page is keyed on its markup, so this one takes no kit spacing.
function userTypeHtml() {
  return `<section class="slide" data-slide-id="type" data-chapter="Say it" aria-label="A staffed desk answers our question first">
<header class="head"><h2>A staffed desk answers our question first</h2></header>
<div class="stage"><div class="rows"><div class="row"><span class="no">1</span><h3>We learn within a month</h3><p>Four evenings are enough to see whether readers come, before we order anything.</p></div><div class="row"><span class="no">2</span><h3>Every reader can use it</h3><p>A person can check a library card, find a late book and help with a pram at the door.</p></div><div class="row"><span class="no">3</span><h3>We can stop the same week</h3><p>Nothing is installed. The lobby is a lobby again on Friday morning.</p></div></div></div>
</section>
`;
}
// A cover with no facts and, for a look with a cover panel, a cover whose long title leaves no room for the chapter row.
function coverStackSlides(kind) {
  const cover = kind === 'long'
    ? '<p class="tpl-label-above"><span class="tpl-fixed">Central Library</span></p><p class="eyebrow" data-sign>Central Library</p><h1>Reserve books every Thursday, keep desk open two hours</h1><p class="lede">Reserved books, handed over until 8 PM for four weeks.</p><p class="meta"><span>Reader Services</span><span>Proposal to the board · Fictional example</span></p>'
    : '<p class="eyebrow" data-sign></p><h1>Pick up on Thursday, two hours later</h1><p class="lede">Reserved books, handed over until 8 PM for four weeks.</p>';
  return `<section class="slide" data-slide-id="cover" data-chapter="The problem" data-ground="paper" aria-label="Reserve books every Thursday, keep desk open two hours"><div class="stage"><div class="cover">${cover}</div></div></section>
<section class="slide" data-slide-id="s1" data-chapter="The trial" aria-label="Trial"><header class="head"><h2>A staffed desk answers our question first</h2></header><div class="stage"><div class="copy"><p>One.</p></div></div><p class="source">Source: test</p></section>
<section class="slide" data-slide-id="s2" data-chapter="The decision" aria-label="Decision"><header class="head"><h2>Four evenings are enough to see it</h2></header><div class="stage"><div class="copy"><p>Two.</p></div></div><p class="source">Source: test</p></section>
`;
}
// A cover with eyebrow words, a two-line title, a two-line lede and a chapter row: the label above the title
// stands above the body box in some looks, and the cover itself is right. With `longTitle`, the title is four lines.
function eyebrowCoverSlides(lang, opts = {}) {
  const c = lang === 'zh-CN'
    ? { sign: '客户服务', title: opts.longTitle ? '让一位<br>AI agent<br>先接<br>一线工单' : '让一位 AI agent<br>先接一线工单', label: '让一位 AI agent 先接一线工单',
        lede: '六周试点，覆盖三类客服工单，<br>由一支团队在前线接单。', ch1: '现状', ch2: '方案',
        t1: '一个月内就能看出', t2: '同一周就可以停下', p1: '四个晚上足以看出读者是否愿意来，然后再决定要不要添置。', p2: '不需要安装任何东西，周五早上大堂还是原来的大堂。' }
    : { sign: 'Customer Support', title: opts.longTitle ? 'Let an<br>AI agent<br>answer<br>first' : 'Let an AI agent<br>answer first', label: 'Let an AI agent answer first',
        lede: 'A six-week pilot on three types of support ticket,<br>with one team on the front line.', ch1: 'The problem', ch2: 'The proposal',
        t1: 'We learn within a month', t2: 'We can stop the same week', p1: 'Four evenings are enough to see whether readers come, before we order anything.', p2: 'Nothing is installed. The lobby is a lobby again on Friday morning.' };
  return `<section class="slide" data-slide-id="cover" data-chapter="${esc(c.ch1)}" data-ground="paper" aria-label="${esc(c.label)}">
<div class="stage"><div class="cover"><p class="eyebrow" data-sign>${esc(c.sign)}</p><h1>${c.title}</h1><p class="lede">${c.lede}</p></div></div>
</section>
<section class="slide" data-slide-id="s1" data-chapter="${esc(c.ch1)}" data-ground="paper" aria-label="${esc(c.t1)}"><header class="head"><h2>${esc(c.t1)}</h2></header><div class="stage"><div class="copy"><p>${esc(c.p1)}</p></div></div></section>
<section class="slide" data-slide-id="s2" data-chapter="${esc(c.ch2)}" data-ground="paper" aria-label="${esc(c.t2)}"><header class="head"><h2>${esc(c.t2)}</h2></header><div class="stage"><div class="copy"><p>${esc(c.p2)}</p></div></div></section>
`;
}
// A title of 200 characters and a lede of 300, broken into short lines so no look's box can hold them at its smallest step.
function longText(ch, n) {
  return ch.repeat(n).match(/.{1,6}/g).join('<br>');
}
// The same overfull words alone: a 300-character subtitle with every title short, and a 200-character title
// with every subtitle short. The Fit line must name the part that does not fit with that part's own first words.
function overfullSubtitleSlides(lang) {
  const L = longText('N', 300);
  const source = lang === 'zh-CN' ? 'Source: 虚构示例。' : 'Source: fictional example.';
  return `<section class="slide" data-slide-id="cover" data-chapter="Open" data-ground="paper" aria-label="cover"><div class="stage"><div class="cover"><h1>Short cover title</h1><p class="lede">${L}</p></div></div></section>
<section class="slide" data-slide-id="statement" data-chapter="Say" data-ground="night" aria-label="statement"><div class="stage"><div class="statement"><h1>Short statement</h1><p class="lede">${L}</p></div></div></section>
<section class="slide" data-slide-id="close" data-chapter="Close" data-ground="night" aria-label="close"><div class="stage"><div class="statement"><h1>Short closing</h1><p class="lede">${L}</p></div></div><p class="source">${source}</p></section>`;
}
function overfullTitleSlides(lang) {
  const T = longText('M', 200);
  const source = lang === 'zh-CN' ? 'Source: 虚构示例。' : 'Source: fictional example.';
  return `<section class="slide" data-slide-id="cover" data-chapter="Open" data-ground="paper" aria-label="cover"><div class="stage"><div class="cover"><h1>${T}</h1><p class="lede">Short subtitle.</p></div></div></section>
<section class="slide" data-slide-id="content" data-chapter="Open" data-ground="paper" aria-label="content"><header class="head"><h2>${T}</h2></header><div class="stage"><div class="copy"><p>One sentence.</p></div></div></section>
<section class="slide" data-slide-id="statement" data-chapter="Say" data-ground="night" aria-label="statement"><div class="stage"><div class="statement"><h1>${T}</h1><p class="lede">Short subtitle.</p></div></div></section>
<section class="slide" data-slide-id="section" data-chapter="Say" data-ground="paper" aria-label="section"><div class="stage"><div class="section"><span class="no">02</span><h1>${T}</h1></div></div></section>
<section class="slide" data-slide-id="close" data-chapter="Close" data-ground="night" aria-label="close"><div class="stage"><div class="statement"><h1>${T}</h1><p class="lede">Short subtitle.</p></div></div><p class="source">${source}</p></section>`;
}
// Near the limit: section openers whose titles run from 8 to 22 lines, and statement-sections whose short title and
// long subtitle only fail together (the line counts where each look's pair just passes the box height).
const NEAR_SECTION_LINES = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
const NEAR_STATEMENT_LINES = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 32, 33, 34, 35, 36, 37, 38, 39, 40, 45];
function overfullNearSectionSlides(lang) {
  return NEAR_SECTION_LINES.map((n) => `<section class="slide" data-slide-id="s${n}" data-chapter="Say ${n}" data-ground="paper" aria-label="section ${n}"><div class="stage"><div class="section"><span class="no">02</span><h1>${Array(n).fill('title').join('<br>')}</h1></div></div></section>`).join('\n');
}
function overfullNearStatementSlides(lang) {
  const body = NEAR_STATEMENT_LINES.map((n) => `<section class="slide" data-slide-id="st${n}" data-chapter="Say ${n}" data-ground="night" aria-label="statement ${n}"><div class="stage"><div class="statement"><h1>Short statement</h1><p class="lede">${Array(n).fill('line').join('<br>')}</p></div></div></section>`).join('\n');
  return `${body}\n<section class="slide" data-slide-id="content" data-chapter="Close" data-ground="paper" aria-label="content"><header class="head"><h2>A content title</h2></header><div class="stage"><div class="copy"><p>One sentence.</p></div></div></section>`;
}
// A cover near its limit: a short title with a subtitle of about 60 words (6 to 7 lines in the Lumaquill look),
// and a long title with a short subtitle. The part that has to be cut is named; the other part is quoted in no Fit line.
function coverNearSubtitleSlides(lang) {
  const title = lang === 'zh-CN' ? '短封面标题' : 'Short cover title';
  const words = lang === 'zh-CN' ? '示例词 '.repeat(60).trim() : 'word '.repeat(60).trim();
  const copy = lang === 'zh-CN' ? '一张图说明一件事。' : 'One sentence.';
  return `<section class="slide" data-slide-id="cover" data-chapter="${lang === 'zh-CN' ? '开' : 'Open'}" data-ground="paper" aria-label="cover"><div class="stage"><div class="cover"><h1>${title}</h1><p class="lede">${words}</p></div></div></section>
<section class="slide" data-slide-id="content" data-chapter="${lang === 'zh-CN' ? '结' : 'Close'}" data-ground="paper" aria-label="content"><header class="head"><h2>${lang === 'zh-CN' ? '一个内容标题' : 'A content title'}</h2></header><div class="stage"><div class="copy"><p>${copy}</p></div></div></section>`;
}
function coverLongTitleSlides(lang) {
  const T = longText('M', 200);
  const sub = lang === 'zh-CN' ? '短副标题。' : 'Short subtitle.';
  const copy = lang === 'zh-CN' ? '一张图说明一件事。' : 'One sentence.';
  return `<section class="slide" data-slide-id="cover" data-chapter="${lang === 'zh-CN' ? '开' : 'Open'}" data-ground="paper" aria-label="cover"><div class="stage"><div class="cover"><h1>${T}</h1><p class="lede">${sub}</p></div></div></section>
<section class="slide" data-slide-id="content" data-chapter="${lang === 'zh-CN' ? '结' : 'Close'}" data-ground="paper" aria-label="content"><header class="head"><h2>${lang === 'zh-CN' ? '一个内容标题' : 'A content title'}</h2></header><div class="stage"><div class="copy"><p>${copy}</p></div></div></section>`;
}
// One slide of each kind that no fixed box can hold: cover title and lede, content title, a night statement's title and
// lede, a section opener's number and title, and a closing title and lede.
function overfullSlides(lang) {
  const T = longText('M', 200), L = longText('N', 300);
  const copy = lang === 'zh-CN' ? '一张图说明一件事。' : 'One sentence.';
  const source = lang === 'zh-CN' ? 'Source: 虚构示例。' : 'Source: fictional example.';
  return `<section class="slide" data-slide-id="cover" data-chapter="Open" data-ground="paper" aria-label="cover"><div class="stage"><div class="cover"><h1>${T}</h1><p class="lede">${L}</p></div></div></section>
<section class="slide" data-slide-id="content" data-chapter="Open" data-ground="paper" aria-label="content"><header class="head"><h2>${T}</h2></header><div class="stage"><div class="copy"><p>${copy}</p></div></div></section>
<section class="slide" data-slide-id="statement" data-chapter="Say" data-ground="night" aria-label="statement"><div class="stage"><div class="statement"><h1>${T}</h1><p class="lede">${L}</p></div></div></section>
<section class="slide" data-slide-id="section" data-chapter="Say" data-ground="paper" aria-label="section"><div class="stage"><div class="section"><span class="no">02</span><h1>${T}</h1></div></div></section>
<section class="slide" data-slide-id="close" data-chapter="Close" data-ground="night" aria-label="close"><div class="stage"><div class="statement"><h1>${T}</h1><p class="lede">${L}</p></div></div><p class="source">${source}</p></section>`;
}
function flagsOf(out) {
  const lines = out.split('\n');
  const flagLines = [];
  let rest = false;
  for (const line of lines) {
    if (/^Notes\. They do not fail the check/.test(line) || /^The check measures/.test(line)) rest = true;
    if (rest) continue;
    if (/^\s+\d+\s+\S+\s+(Fill|Mark|Number|Label|Contrast note|Fit note):/.test(line)) continue;
    if (/^\s+\d+\s+\S+\s+\w/.test(line) && !/Their pair:/.test(line)) flagLines.push(line.trim());
    else if (/^The file raised a script error/.test(line)) flagLines.push(line.trim());
    else if (/^\s+§\s/.test(line)) flagLines.push(line.trim());
  }
  return flagLines;
}
function countOf(out) {
  const m = /(\d+) flagged, (\d+) pass\./.exec(out) || /All (\d+) pass\./.exec(out);
  if (!m) return null;
  return { flagged: m.length === 3 ? Number(m[1]) : 0, pass: Number(m[m.length - 1]) };
}

fs.mkdirSync(OUT, { recursive: true });
const companyDirs = fs.existsSync(SAMPLES)
  ? fs.readdirSync(SAMPLES, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(SAMPLES, e.name, 'facts.md'))).map((e) => path.join(SAMPLES, e.name)).sort()
  : [];
let totalDecks = 0, totalPass = 0, totalFlagged = 0, totalNotRun = 0, looks = 0;
const failures = [];
const lookInfos = [];
for (const dir of companyDirs) {
  const id = path.basename(dir);
  const sample = sampleOf(dir, id);
  if (!sample) continue;
  const dest = path.join(OUT, id);
  fs.rmSync(dest, { recursive: true, force: true });
  const template = path.join(dest, 'template');
  fs.mkdirSync(dest, { recursive: true });
  const args = ['template', 'read', path.join(dir, sample.file), '--out', template];
  const pages = path.join(dir, 'pages.pdf');
  if (sample.kind !== 'pdf' && fs.existsSync(pages)) args.push('--pages', pages);
  if (id === 'lumaquill' && sample.kind === 'pdf') args.push('--slides', '6');
  if (sample.kind === 'pdf') {
    for (const logoName of ['logo.svg', 'logo-light.svg']) {
      const f = path.join(dir, logoName);
      if (fs.existsSync(f)) args.push('--logo', f);
    }
  }
  if (sample.kind !== 'pdf') args.push(...fontArgsFor(dir, path.join(dir, sample.file), sample.kind));
  must(args);
  if (sample.kind === 'pdf') attachCompanyFonts(template, dir);
  must(['template', 'seal', template, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
  const checked = must(['template', 'check', template]);
  if (!/passes check/.test(checked)) throw new Error(`${id}: template check did not pass`);
  looks++;
  const info = { id, dir, template, dest, sampleCheck: '' };
  lookInfos.push(info);
  const sampleDeck = path.join(template, 'sample.html');
  if (fs.existsSync(sampleDeck)) {
    const r = cli(['deck', 'check', sampleDeck]);
    info.sampleCheck = r.out;
    const c = countOf(r.out);
    totalDecks++;
    if (r.status === 0 && c && c.flagged === 0) { totalPass++; console.log(`${id} sample: pass`); }
    else {
      const flags = flagsOf(r.out);
      if (!c || /^Not run:/m.test(r.out)) {
        totalNotRun++;
        console.log(`${id} sample: check did not run`);
      } else {
        totalFlagged += c.flagged;
        console.log(`${id} sample: ${c.flagged} flagged, ${c.pass} pass`);
      }
      for (const f of flags) console.log(`    ${f}`);
      if (!flags.length) console.log(`    ${r.out.trim().split('\n').slice(0, 4).join('\n    ')}`);
      failures.push(`${id} sample`);
    }
  }
  for (const lang of ['en-US', 'zh-CN']) {
    const exDir = path.join(dest, 'examples', lang);
    for (const kind of ['talk', 'product']) {
      must(['example', kind, '--lang', lang, '--out', path.join(exDir, kind)]);
      const slides = path.join(exDir, kind, 'slides.html');
      const doc = path.join(exDir, kind, 'article.md');
      const deck = path.join(dest, 'decks', `${id}-${lang}-${kind}.html`);
      must(['deck', 'build', slides, '--doc', doc, '--lang', lang, '--template', template, '--out', deck]);
      const r = cli(['deck', 'check', deck]);
      const c = countOf(r.out);
      totalDecks++;
      if (r.status === 0 && c && c.flagged === 0) { totalPass++; console.log(`${id} ${lang} ${kind}: pass`); }
      else {
        const flags = flagsOf(r.out);
        if (!c || /^Not run:/m.test(r.out)) {
          totalNotRun++;
          console.log(`${id} ${lang} ${kind}: check did not run`);
        } else {
          totalFlagged += c.flagged;
          console.log(`${id} ${lang} ${kind}: ${c.flagged} flagged, ${c.pass} pass`);
        }
        for (const f of flags) console.log(`    ${f}`);
        if (!flags.length) console.log(`    ${r.out.trim().split('\n').slice(0, 4).join('\n    ')}`);
        failures.push(`${id} ${lang} ${kind}`);
      }
    }
    const coverSlides = path.join(dest, 'examples', lang, 'cover-only.html');
    fs.mkdirSync(path.dirname(coverSlides), { recursive: true });
    fs.writeFileSync(coverSlides, coverHtml(lang), 'utf8');
    const cover = path.join(dest, 'decks', `${id}-${lang}-cover.html`);
    must(['deck', 'build', coverSlides, '--lang', lang, '--template', template, '--out', cover]);
    const r = cli(['deck', 'check', cover]);
    const c = countOf(r.out);
    totalDecks++;
    if (r.status === 0 && c && c.flagged === 0) { totalPass++; console.log(`${id} ${lang} cover: pass`); }
    else {
      const flags = flagsOf(r.out);
      if (!c || /^Not run:/m.test(r.out)) {
        totalNotRun++;
        console.log(`${id} ${lang} cover: check did not run`);
      } else {
        totalFlagged += c.flagged;
        console.log(`${id} ${lang} cover: ${c.flagged} flagged, ${c.pass} pass`);
      }
      for (const f of flags) console.log(`    ${f}`);
      if (!flags.length) console.log(`    ${r.out.trim().split('\n').slice(0, 4).join('\n    ')}`);
      failures.push(`${id} ${lang} cover`);
    }
    const closingSlides = path.join(dest, 'examples', lang, 'closing-only.html');
    fs.writeFileSync(closingSlides, closingHtml(lang), 'utf8');
    const closingDeck = path.join(dest, 'decks', `${id}-${lang}-closing.html`);
    must(['deck', 'build', closingSlides, '--lang', lang, '--template', template, '--out', closingDeck]);
    const rc = cli(['deck', 'check', closingDeck]);
    const cc = countOf(rc.out);
    totalDecks++;
    if (rc.status === 0 && cc && cc.flagged === 0) { totalPass++; console.log(`${id} ${lang} closing: pass`); }
    else {
      const flags = flagsOf(rc.out);
      if (!cc || /^Not run:/m.test(rc.out)) {
        totalNotRun++;
        console.log(`${id} ${lang} closing: check did not run`);
      } else {
        totalFlagged += cc.flagged;
        console.log(`${id} ${lang} closing: ${cc.flagged} flagged, ${cc.pass} pass`);
      }
      for (const f of flags) console.log(`    ${f}`);
      if (!flags.length) console.log(`    ${rc.out.trim().split('\n').slice(0, 4).join('\n    ')}`);
      failures.push(`${id} ${lang} closing`);
    }
    if (lang === 'en-US') {
      const fullSlides = path.join(dest, 'examples', lang, 'picture-full.html');
      fs.writeFileSync(fullSlides, fullHtml(lang), 'utf8');
      const fullDeck = path.join(dest, 'decks', `${id}-en-US-full.html`);
      must(['deck', 'build', fullSlides, '--doc', path.join(exDir, 'talk', 'article.md'), '--lang', lang, '--template', template, '--out', fullDeck]);
      const rf = cli(['deck', 'check', fullDeck]);
      const cf = countOf(rf.out);
      totalDecks++;
      if (rf.status === 0 && cf && cf.flagged === 0) { totalPass++; console.log(`${id} en-US picture-full source: pass`); }
      else {
        const flags = flagsOf(rf.out);
        if (!cf || /^Not run:/m.test(rf.out)) { totalNotRun++; console.log(`${id} en-US picture-full source: check did not run`); }
        else { totalFlagged += cf.flagged; console.log(`${id} en-US picture-full source: ${cf.flagged} flagged, ${cf.pass} pass`); }
        for (const f of flags) console.log(`    ${f}`);
        if (!flags.length) console.log(`    ${rf.out.trim().split('\n').slice(0, 4).join('\n    ')}`);
        failures.push(`${id} en-US picture-full source`);
      }
      const userSlides = path.join(dest, 'examples', lang, 'user-type.html');
      fs.writeFileSync(userSlides, userTypeHtml(), 'utf8');
      const userDeck = path.join(dest, 'decks', `${id}-en-US-user-type.html`);
      must(['deck', 'build', userSlides, '--lang', lang, '--template', template, '--out', userDeck]);
      const ru = cli(['deck', 'check', userDeck]);
      const cu = countOf(ru.out);
      totalDecks++;
      if (ru.status === 0 && cu && cu.flagged === 0) { totalPass++; console.log(`${id} en-US user slide id type: pass`); }
      else {
        const flags = flagsOf(ru.out);
        if (!cu || /^Not run:/m.test(ru.out)) { totalNotRun++; console.log(`${id} en-US user slide id type: check did not run`); }
        else { totalFlagged += cu.flagged; console.log(`${id} en-US user slide id type: ${cu.flagged} flagged, ${cu.pass} pass`); }
        for (const f of flags) console.log(`    ${f}`);
        if (!flags.length) console.log(`    ${ru.out.trim().split('\n').slice(0, 4).join('\n    ')}`);
        failures.push(`${id} en-US user slide id type`);
      }
    }
  }
}
// Their typefaces in the browser: the computed family of one title, one body line, one big number and a zh-CN title,
// printed as a table beside what facts.md says, so a title drawn in the text face cannot come back.
function firstFamily(stack) {
  return String(stack || '').split(',')[0].replace(/^["']|["']$/g, '').trim();
}
function stackFamilies(stack) {
  return String(stack || '').split(',').map((x) => x.trim().replace(/^["']|["']$/g, ''));
}
function weightCovered(declared, weight) {
  const w = Number(weight) || 400;
  const parts = String(declared || '').trim().split(/\s+/).map(Number).filter((v) => Number.isFinite(v));
  if (!parts.length) return false;
  if (parts.length > 1) return w >= parts[0] - 0.01 && w <= parts[1] + 0.01;
  return Math.abs(w - parts[0]) <= 0.01;
}
function factsLine(factsText, patterns) {
  for (const line of factsText.split(/\r?\n/)) if (patterns.every((re) => re.test(line))) return line.replace(/\s+/g, ' ').replace(/[*`]/g, '').trim();
  return '';
}
async function fontProof() {
  if (!lookInfos.length) return;
  const rows = [];
  const fail = [];
  const browser = await pw.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
    const readDeck = async (file) => {
      await page.goto('file://' + path.resolve(file) + '?shot=1');
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      return page.evaluate(() => {
        const clean = (s) => String(s || '').split(',')[0].replace(/^["']|["']$/g, '').trim();
        const all = [...document.querySelectorAll('.slide')];
        const pick = (sel, skip) => {
          for (const s of all) {
            for (const e of s.querySelectorAll(sel)) {
              if (!e.textContent.trim() || (skip && (e.matches(skip) || e.closest(skip)))) continue;
              const cs = getComputedStyle(e);
              return { family: cs.fontFamily, first: clean(cs.fontFamily), weight: cs.fontWeight, size: cs.fontSize, text: e.textContent.trim().slice(0, 28) };
            }
          }
          return null;
        };
        const title = pick('.head h2');
        const body = pick('.stage p', '.figure-no,.label,.tpl-label-above,.kicker,.eyebrow');
        const big = pick('.figure-no');
        const label = pick('.tpl-label');
        const faces = [...document.fonts].map((f) => ({ family: f.family.replace(/^["']|["']$/g, ''), weight: f.weight, status: f.status }));
        return { title, body, big, label, faces };
      });
    };
    for (const info of lookInfos) {
      const { id, dir, template, dest } = info;
      const look = JSON.parse(fs.readFileSync(path.join(template, 'look.json'), 'utf8'));
      const m = look.material;
      const stacks = m.stacks || {};
      const titleStack = stacks[m.parts.title.face.value]?.value ?? stacks.display?.value ?? '';
      const figureStack = stacks[m.parts.figureFace.value]?.value ?? stacks.figure?.value ?? '';
      const en = await readDeck(path.join(dest, 'decks', `${id}-en-US-talk.html`));
      const zh = await readDeck(path.join(dest, 'decks', `${id}-zh-CN-talk.html`));
      const factsText = fs.readFileSync(path.join(dir, 'facts.md'), 'utf8');
      const typeStart = factsText.search(/^## (?:Typefaces|Faces and sizes)/m);
      let typeText = factsText;
      if (typeStart >= 0) {
        const rest = factsText.slice(typeStart);
        const next = rest.slice(4).search(/^## /m);
        typeText = next < 0 ? rest : rest.slice(0, 4 + next);
      }
      const zhFace = /Chinese face \*\*([^*]+)\*\*/.exec(factsText)?.[1]?.trim() ?? '';
      const standIn = (face) => m.faces?.some((f) => f.standIn?.value === true && (f.family.value === face || f.standsFor?.value === face));
      const standsForOf = (face) => m.faces?.find((f) => f.family.value.toLowerCase() === face.toLowerCase() && f.standIn?.value === true)?.standsFor?.value ?? face;
      const faceFacts = (face) => {
        const names = [face, standsForOf(face)].filter(Boolean).map((s) => s.toLowerCase());
        const hit = typeText.split(/\r?\n/).find((line) => names.some((n) => line.toLowerCase().includes(n)));
        return hit ? hit.replace(/\s+/g, ' ').replace(/[*`]/g, '').trim() : '';
      };
      const labelStack = stacks[m.parts.label.face.value]?.value ?? stacks.sans?.value ?? '';
      const checks = [
        { element: 'title', expected: firstFamily(titleStack), got: en.title, facts: faceFacts(firstFamily(titleStack)) || factsLine(typeText, [/heading|title|one face/i, /font|face|\|/i]) || (en.title ? en.title.text : '') },
        { element: 'body line', expected: firstFamily(stacks.sans?.value ?? ''), got: en.body, facts: faceFacts(firstFamily(stacks.sans?.value ?? '')) || factsLine(typeText, [/body|text|minor|one face/i, /font|face|\|/i]) || (en.body ? en.body.text : '') },
        { element: 'big number', expected: firstFamily(figureStack), got: en.big, facts: faceFacts(firstFamily(figureStack)) || factsLine(typeText, [/number|figure|heading|title|one face/i, /font|face|\||\*\*/i]) || (en.big ? en.big.text : '') },
        { element: 'label', expected: firstFamily(labelStack), got: en.label, facts: faceFacts(firstFamily(labelStack)) || factsLine(typeText, [/label|footer|kicker|mono/i, /font|face|\|/i]) || (en.label ? en.label.text : '') },
        { element: 'zh-CN title', expected: zhFace || firstFamily(zh.title?.family || ''), got: zh.title, facts: (/The [^.]*Chinese face[^.]*\.[^.]*\./.exec(factsText)?.[0] ?? factsLine(factsText, [/Chinese face/i]) ?? zhFace).replace(/\s+/g, ' ').replace(/[*`]/g, '').trim(), zh: true },
      ];
      for (const c of checks) {
        const got = c.got;
        let ok = Boolean(got) && Boolean(c.expected);
        if (ok) {
          if (c.zh) {
            const fams = stackFamilies(got.family);
            ok = fams.some((f) => f.toLowerCase() === c.expected.toLowerCase());
          } else {
            ok = got.first.toLowerCase() === c.expected.toLowerCase();
          }
          const famFaces = en.faces.concat(zh.faces).filter((f) => f.family.toLowerCase() === c.expected.toLowerCase() && f.status === 'loaded');
          // A variable font declares the range it holds and must cover the weight drawn; a static face is picked by nearest weight.
          ok = ok && famFaces.length > 0 && (!got || famFaces.some((f) => !f.weight.includes(' ') || weightCovered(f.weight, got.weight)));
        }
        if (!ok) fail.push(`${id} ${c.element}`);
        const computed = c.element === 'zh-CN title' && c.expected ? `${got ? got.first : '(none)'} + ${c.expected}` : (got ? got.first : '(none)');
        rows.push(`${id.padEnd(10)} ${c.element.padEnd(11)} ${(c.facts || '(facts line not found)').slice(0, 66).padEnd(66)} ${(c.expected + (standIn(c.expected) ? ' (stand-in)' : '')).padEnd(21)} ${computed.padEnd(22)} ${ok ? 'ok' : 'MISMATCH'}`);
      }
    }
  } finally { await browser.close(); }
  console.log('\nFont proof: computed family beside what facts.md says');
  console.log(`${'look'.padEnd(10)} ${'element'.padEnd(11)} ${'facts.md'.padEnd(66)} ${'expected'.padEnd(21)} ${'computed'.padEnd(22)} result`);
  for (const r of rows) console.log(r);
  console.log(`font proof: ${rows.length - fail.length} of ${rows.length} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}`);
  if (fail.length) failures.push('font proof');
}

function rgbOf(hex) {
  const h = String(hex || '').replace('#', '').slice(0, 6);
  if (h.length !== 6) return '';
  return `rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})`;
}
function hexOfLook(look, name) {
  const v = typeof name === 'string' && name.startsWith('#') ? name : look.material?.colors?.[name]?.value;
  return typeof v === 'string' ? v.slice(0, 7) : '';
}
function lumOfHex(hex) {
  const h = String(hex || '').replace('#', '').slice(0, 6);
  if (h.length !== 6) return NaN;
  const a = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
}
function contrastOf(fgHex, bgHex) {
  const a = lumOfHex(fgHex), b = lumOfHex(bgHex);
  return Number.isFinite(a) && Number.isFinite(b) ? (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) : 0;
}
function rgbCssToHex(rgb) {
  const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(String(rgb || ''));
  return m ? '#' + [m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('') : '';
}
// On the drawn page: the cover label, rule, shapes and panel; the chosen or plated logo; the PowerPoint arc.
async function drawnProof() {
  if (!lookInfos.length) return;
  const browser = await pw.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  const fail = [];
  let checks = 0;
  const ok = (cond, label) => { checks++; if (!cond) fail.push(label); };
  try {
    for (const info of lookInfos) {
      const { id, template, dest } = info;
      const look = JSON.parse(fs.readFileSync(path.join(template, 'look.json'), 'utf8'));
      const cover = look.frame.kinds.cover;
      const deck = path.join(dest, 'decks', `${id}-en-US-talk.html`);
      await page.goto('file://' + path.resolve(deck) + '?shot=1');
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      const got = await page.evaluate(() => {
        const s = document.querySelector('.slide');
        const rect = (e) => {
          if (!e) return null;
          const b = e.getBoundingClientRect(), cs = getComputedStyle(e);
          return { x: b.x, y: b.y, w: b.width, h: b.height, color: cs.color, bg: cs.backgroundColor, display: cs.display, textTransform: cs.textTransform, letterSpacing: cs.letterSpacing, fontSize: cs.fontSize, borderTopWidth: cs.borderTopWidth, borderTopColor: cs.borderTopColor, text: e.textContent.trim() };
        };
        const talkGap = (() => {
          let min = Infinity;
          for (const sl of document.querySelectorAll('.slide')) {
            const t = sl.querySelector('.talk'), l = sl.querySelector('.tpl-label');
            if (!t || !l) continue;
            const tb = t.getBoundingClientRect(), lb = l.getBoundingClientRect();
            if (!tb.height || !lb.height || getComputedStyle(l).display === 'none') continue;
            min = Math.min(min, lb.top - tb.bottom);
          }
          return min === Infinity ? null : min;
        })();
        const verdictSlide = [...document.querySelectorAll('.slide')].find((x) => x.querySelector('.verdict'));
        const allSlides = [...document.querySelectorAll('.slide')];
        const last = allSlides[allSlides.length - 1];
        return {
          label: rect(s.querySelector('.tpl-label-above')),
          h1: rect(s.querySelector('.cover>h1')),
          lede: rect(s.querySelector('.cover>.lede')),
          footLabel: rect(s.querySelector('.tpl-label')),
          meta: rect(s.querySelector('.cover>.meta')),
          metaSpans: [...s.querySelectorAll('.cover>.meta>span')].map(rect),
          shapes: [...s.querySelectorAll('[class*=tpl-shape-cover-]')].map((e) => ({ ...rect(e), cls: e.getAttribute('class') })),
          coverLogo: rect(s.querySelector('.tpl-logo-cover-0')),
          coverLogoImg: s.querySelector('.tpl-logo-cover-0 img') ? s.querySelector('.tpl-logo-cover-0 img').getAttribute('src') : null,
          coverPlate: Boolean(s.querySelector('.tpl-logo-cover-0.tpl-logo-plate')),
          coverTalk: rect(s.querySelector('.talk')),
          talkColor: s.querySelector('.talk') ? getComputedStyle(s.querySelector('.talk')).color : null,
          talkSlot: (() => { try { const tl = JSON.parse(document.getElementById('zz-template-layout')?.textContent || 'null'); return Boolean(tl?.kinds?.cover?.talk); } catch { return false; } })(),
          labelColor: s.querySelector('.tpl-label') ? getComputedStyle(s.querySelector('.tpl-label')).color : null,
          labelText: s.querySelector('.tpl-label')?.textContent ?? null,
          contentRules: Object.fromEntries([...document.querySelectorAll('.slide[data-zz-kind="content"] [class*=tpl-shape-content-],.slide[data-zz-kind="verdict"] [class*=tpl-shape-content-]')].map((e) => [e.getAttribute('class').match(/tpl-shape-content-(\d+)/)?.[1], getComputedStyle(e).backgroundColor])),
          talkGap,
          footerAlign: (() => { const l = [...document.querySelectorAll('.slide[data-zz-kind="content"] .tpl-label,.slide[data-zz-kind="verdict"] .tpl-label')].find((e) => e.textContent.trim() && !e.classList.contains('tpl-label-above')) || [...document.querySelectorAll('.slide .tpl-label')].find((e) => e.textContent.trim() && !e.classList.contains('tpl-label-above')); return l ? getComputedStyle(l).justifyContent : null; })(),
          verdictTitle: verdictSlide ? Boolean(verdictSlide.querySelector('.head h2.verdict-title')) && !verdictSlide.querySelector('.verdict h1') : null,
          lastMarker: last ? last.getAttribute('data-zz-kind') : null,
          lastHasHeader: last ? Boolean(last.querySelector('.head h2')) : null,
          lastHasStatement: last ? Boolean(last.querySelector('.statement')) : false,
          arcs: [...document.querySelectorAll('.tpl-arc')].map((e) => {
            const b = e.getBoundingClientRect(), cs = getComputedStyle(e);
            return { w: b.width, h: b.height, bg: cs.backgroundImage, mask: cs.maskImage || cs.webkitMaskImage || '' };
          }),
          solidAlphas: Object.fromEntries([...document.querySelectorAll('.slide[data-zz-kind="content"] [class*=tpl-shape-content-],.slide[data-zz-kind="verdict"] [class*=tpl-shape-content-]')].map((e) => {
            const m = (e.getAttribute('class') || '').match(/tpl-shape-content-(\d+)/);
            return m ? [m[1], getComputedStyle(e).backgroundColor] : null;
          }).filter(Boolean)),
          tableHeadWeight: (() => { const th = document.querySelector('.table thead th'); return th ? getComputedStyle(th).fontWeight : null; })(),
          figureNoColor: (() => { const f = [...document.querySelectorAll('.figure-no')].find((e) => e.textContent.trim()); return f ? getComputedStyle(f).color : null; })(),
          sectionGradient: (() => {
            const els = [...document.querySelectorAll('[class*=tpl-shape-section-],[class*=tpl-shape-dark-]')];
            const hit = els.map((e) => getComputedStyle(e).backgroundImage).find((x) => x && x.includes('linear-gradient'));
            return hit || null;
          })(),
        };
      });
      if (cover.labelAbove) {
        const la = cover.labelAbove;
        const wantColor = rgbOf(hexOfLook(look, la.color.value));
        ok(got.label && got.label.display !== 'none' && got.label.text.length > 0, `${id} cover label is drawn`);
        ok(got.label && got.label.color === wantColor, `${id} cover label colour matches the read colour`);
        ok(got.label && (la.caps.value ? got.label.textTransform === 'uppercase' : got.label.textTransform !== 'uppercase'), `${id} cover label capitals match the read value`);
        const wantLs = parseFloat(la.tracking.value) * parseFloat(got.label?.fontSize || '18');
        ok(got.label && Math.abs(parseFloat(got.label.letterSpacing) - wantLs) <= 0.6, `${id} cover label tracking matches the read value`);
        if (got.label && got.h1) ok(got.label.y + got.label.h <= got.h1.y + 2, `${id} cover label stands above the title`);
      }
      const coverShapeChecks = [];
      cover.shapes.forEach((sh, i) => {
        const d = got.shapes.find((x) => x.cls && x.cls.split(/\s+/).includes(`tpl-shape-cover-${i}`));
        if (sh.arc) return;
        if (sh.rect.measure?.kind === 'word-rule') {
          ok(got.label && parseFloat(got.label.borderTopWidth) > 0 && got.label.borderTopColor === rgbOf(hexOfLook(look, sh.fill.value)), `${id} cover rule is drawn above the label in its colour`);
        } else {
          const panelShape = cover.panel && sh.rect.box.every((v, k2) => v === cover.panel.box.box[k2]);
          const flowBlock = panelShape && got.meta && got.meta.display !== 'none' && got.meta.bg === rgbOf(hexOfLook(look, sh.fill.value));
          ok((d && d.display !== 'none' && d.bg === rgbOf(hexOfLook(look, sh.fill.value)) && d.w > 0 && d.h > 0) || flowBlock, `${id} cover shape ${i} is drawn in its fill`);
          coverShapeChecks.push(sh);
        }
      });
      if (cover.panel) {
        const pn = cover.panel;
        const b = pn.box.box;
        // The stack is logo, rule, label, title, line below, dark block, chapter row, footer words; the block is its facts plus 24 px above and below,
        // 28 px under the line below, the row 24 px under the block and 24 px or more above the footer words.
        const panelIdx = cover.shapes.findIndex((sh) => !sh.arc && sh.rect.measure?.kind !== 'word-rule' && sh.rect.box.every((v, i) => v === b[i]));
        const drawnPanel = got.shapes.find((x) => x.cls && x.cls.split(/\s+/).includes(`tpl-shape-cover-${panelIdx}`));
        const panelFill = rgbOf(hexOfLook(look, pn.fill.value));
        // In our flow the block is the facts' own box, painted in the panel's fill; on a boxed frame it is their read shape.
        const flowBlock = got.meta && got.meta.bg === panelFill && got.meta.display !== 'none';
        const pb = flowBlock ? got.meta : (drawnPanel && drawnPanel.w > 0 && drawnPanel.h > 0 ? drawnPanel : { x: b[0], y: b[1], w: b[2], h: b[3] });
        ok(got.meta && got.meta.x >= pb.x - 2 && got.meta.y >= pb.y - 2 && got.meta.x + got.meta.w <= pb.x + pb.w + 2 && got.meta.y + got.meta.h <= pb.y + pb.h + 2, `${id} cover facts stand inside the panel`);
        ok(got.metaSpans.length >= 1 && got.metaSpans[0].color === rgbOf(hexOfLook(look, pn.label.value)), `${id} panel label words take the label colour`);
        if (got.metaSpans.length >= 2) ok(got.metaSpans[1].color === rgbOf(hexOfLook(look, pn.value.value)), `${id} panel value words take the value colour`);
        if (got.meta && got.lede && panelIdx >= 0) {
          ok(flowBlock || (drawnPanel && drawnPanel.display !== 'none' && drawnPanel.w > 0 && drawnPanel.h > 0), `${id} cover panel is drawn`);
          const spanTop = Math.min(...got.metaSpans.map((x) => x.y)), spanBottom = Math.max(...got.metaSpans.map((x) => x.y + x.h));
          ok(Math.abs((spanTop - pb.y) - 24) <= 1.5, `${id} cover panel holds 24 px above its facts`, `${(spanTop - pb.y).toFixed(1)} px`);
          ok(Math.abs((pb.y + pb.h) - spanBottom - 24) <= 1.5, `${id} cover panel holds 24 px below its facts`, `${(pb.y + pb.h - spanBottom).toFixed(1)} px`);
          ok(Math.abs(pb.y - (got.lede.y + got.lede.h) - 28) <= 1.5, `${id} cover panel stands 28 px under the line below the title`, `${(pb.y - (got.lede.y + got.lede.h)).toFixed(1)} px`);
          if (flowBlock && got.metaSpans.length >= 2) {
            // The facts stand side by side in equal columns over the block's width, 24 px in from its sides, when each fits one line.
            const sameLine = got.metaSpans.every((sp) => Math.abs(sp.y - got.metaSpans[0].y) <= 1.5);
            if (sameLine) {
              const inner = got.meta.w - 48, col = inner / got.metaSpans.length;
              ok(got.metaSpans.every((sp) => Math.abs(sp.w - col) <= 1.5), `${id} cover facts stand in equal columns`, JSON.stringify(got.metaSpans.map((sp) => [sp.x, sp.w])));
              ok(Math.abs(got.metaSpans[0].x - (got.meta.x + 24)) <= 1.5 && Math.abs(got.metaSpans[got.metaSpans.length - 1].x + got.metaSpans[got.metaSpans.length - 1].w - (got.meta.x + got.meta.w - 24)) <= 1.5, `${id} cover facts keep 24 px from the block's sides`, JSON.stringify(got.metaSpans.map((sp) => [sp.x, sp.x + sp.w])));
              ok(Math.abs(got.meta.h - (spanBottom - spanTop + 48)) <= 1.5, `${id} cover block with one line of facts is one line high plus 24 px above and below`, `${got.meta.h.toFixed(1)} vs ${(spanBottom - spanTop + 48).toFixed(1)}`);
            }
          }
          if (got.coverTalk && got.footLabel) {
            ok(got.coverTalk.w > 0 && got.coverTalk.h > 0, `${id} cover chapter row is drawn`, JSON.stringify(got.coverTalk));
            ok(Math.abs(got.coverTalk.y - (pb.y + pb.h) - 24) <= 1.5, `${id} cover chapter row stands 24 px under the panel`, `${(got.coverTalk.y - (pb.y + pb.h)).toFixed(1)} px`);
            ok(got.footLabel.y - (got.coverTalk.y + got.coverTalk.h) >= 23.5, `${id} cover chapter row keeps 24 px above the footer words`, `${(got.footLabel.y - (got.coverTalk.y + got.coverTalk.h)).toFixed(1)} px`);
          }
        }
      }
      if (cover.labelAbove && cover.logos?.length && got.label && got.coverLogo) ok(got.label.y >= got.coverLogo.y + got.coverLogo.h, `${id} cover rule stands under the logo`, `${got.label.y} vs ${got.coverLogo.y + got.coverLogo.h}`);
      if (cover.labelAbove && got.lede && got.h1) ok(got.lede.y >= got.h1.y + got.h1.h + 27.5, `${id} cover line below the title stands 28 px under it`, `${(got.lede.y - (got.h1.y + got.h1.h)).toFixed(1)} px`);
      if (cover.labelAbove && cover.shapes.some((sh) => sh.rect.measure?.kind === 'word-rule')) {
        const zhTalk = path.join(dest, 'decks', `${id}-zh-CN-talk.html`);
        if (fs.existsSync(zhTalk)) {
          await page.goto('file://' + path.resolve(zhTalk) + '?shot=1');
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(200);
          const zhRuleY = await page.evaluate(() => { const l = document.querySelector('.slide .tpl-label-above'); return l ? l.getBoundingClientRect().y : null; });
          ok(zhRuleY !== null && Math.abs(zhRuleY - got.label.y) <= 1.5, `${id} cover rule under the logo stands at the same height in both languages`, `${zhRuleY} vs ${got.label.y}`);
        }
      }
      if (cover.panel) {
        for (const kind of ['empty', 'long']) {
          const slides = path.join(dest, 'examples', 'en-US', `${id}-${kind}-stack.html`);
          fs.mkdirSync(path.dirname(slides), { recursive: true });
          fs.writeFileSync(slides, coverStackSlides(kind), 'utf8');
          const deckFile = path.join(dest, 'decks', `${id}-en-US-${kind}-stack.html`);
          must(['deck', 'build', slides, '--lang', 'en-US', '--template', template, '--out', deckFile]);
          await page.goto('file://' + path.resolve(deckFile) + '?shot=1');
          await page.evaluate(() => window.deck?.ready);
          await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(220);
          const st = await page.evaluate(() => {
            const s = document.querySelector('.slide');
            const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(), cs = getComputedStyle(e); return { y: b.y, h: b.height, w: b.width, display: cs.display, bg: cs.backgroundColor }; };
            const metaEl = s.querySelector('.cover>.meta'), shape = s.querySelector('.tpl-shape-cover-1');
            const flow = Boolean(metaEl && getComputedStyle(metaEl).backgroundColor !== 'rgba(0, 0, 0, 0)' && getComputedStyle(metaEl).position === 'static');
            return { flow, panel: flow ? r(metaEl) : r(shape), lede: r(s.querySelector('.cover>.lede')), meta: r(metaEl), metaSpans: [...s.querySelectorAll('.cover>.meta>span')].map(r), h1: r(s.querySelector('.cover>h1')), talk: r(s.querySelector('.talk')), foot: r(s.querySelector('.tpl-label')) };
          });
          if (kind === 'empty') {
            ok(st.panel && st.panel.display === 'none', `${id} cover with no facts draws no dark block`, JSON.stringify(st.panel));
            ok(st.talk && st.lede && Math.abs(st.talk.y - (st.lede.y + st.lede.h) - 28) <= 1.5, `${id} cover with no facts moves the chapter row up to the block's place`, st.talk && st.lede ? `${(st.talk.y - (st.lede.y + st.lede.h)).toFixed(1)} px` : 'no talk');
          } else {
            ok(!st.talk, `${id} long cover title removes the chapter row first`, JSON.stringify(st.talk));
            const linesH = st.flow && st.metaSpans.length ? Math.max(...st.metaSpans.map((x) => x.y + x.h)) - Math.min(...st.metaSpans.map((x) => x.y)) : (st.meta?.h ?? 0);
            ok(st.panel && st.panel.display !== 'none' && st.meta && (!st.flow || (Math.abs(st.panel.y - st.meta.y) < 0.01 && Math.abs(st.panel.h - st.meta.h) < 0.01)) && Math.abs(st.panel.h - (linesH + 48)) <= 1.5, `${id} long cover title does not squeeze the dark block`, st.panel && st.meta ? `${st.panel.h.toFixed(1)} vs ${(linesH + 48).toFixed(1)}` : 'no panel');
            ok(st.panel && st.lede && Math.abs(st.panel.y - (st.lede.y + st.lede.h) - 28) <= 1.5, `${id} long cover title keeps the 28 px above the dark block`);
          }
        }
      }
      // Given logos: choose by contrast on the cover ground, or plate in the content ground when none holds.
      if (look.material.logos?.light?.from === 'given') {
        const files = [];
        for (const side of ['light', 'dark']) {
          const v = look.material.logos[side].value;
          if (v?.kind === 'img' && !files.some((f) => f.file === v.file)) files.push({ file: v.file });
        }
        if (files.length > 1) {
          const groundHex = hexOfLook(look, cover.ground.value);
          const contentHex = hexOfLook(look, look.frame.kinds.content.ground.value);
          for (const f of files) {
            const full = path.join(template, f.file);
            const ext = path.extname(full).toLowerCase();
            f.bytes = fs.readFileSync(full);
            f.ext = ext;
            f.score = logoMinContrast(f.bytes, ext, groundHex) ?? 21;
            f.plateScore = logoMinContrast(f.bytes, ext, contentHex) ?? 21;
          }
          const holds = files.filter((f) => f.score >= 1.25 - 1e-9).sort((a, b) => b.score - a.score);
          const pick = holds[0] ?? [...files].sort((a, b) => b.plateScore - a.plateScore)[0];
          const plate = holds.length === 0;
          const mime = pick.ext === '.png' ? 'image/png' : 'image/svg+xml';
          const wantSrc = `data:${mime};base64,${pick.bytes.toString('base64')}`;
          ok(got.coverLogoImg === wantSrc, `${id} cover takes the logo variant that holds on its ground`);
          ok(got.coverPlate === plate, `${id} logo plate is ${plate ? 'drawn' : 'not drawn'}`);
        }
      }
      if (got.tableHeadWeight !== null) ok(Number(got.tableHeadWeight) === Number(look.material.parts.tableHead.weight?.value ?? 500), `${id} table header words take the weight their header has (${look.material.parts.tableHead.weight?.value ?? 500})`, got.tableHeadWeight);
      (look.frame.kinds.content.shapes ?? []).forEach((sh, i) => {
        const m = /^#([0-9A-Fa-f]{6})([0-9A-Fa-f]{2})$/i.exec(String(sh.fill?.value ?? ''));
        if (sh.arc || sh.gradient || !m || m[2].toUpperCase() === 'FF') return;
        const bg = got.solidAlphas[String(i)] || '';
        const am = /rgba?\([^)]*,\s*([\d.]+)\)/.exec(bg);
        const alpha = am ? Number(am[1]) : 1;
        const want = parseInt(m[2], 16) / 255;
        ok(Math.abs(alpha - want) <= 0.01, `${id} solid fill ${i} keeps its opacity (${m[2]})`, `${bg} alpha ${alpha} vs ${want}`);
      });
      if (look.material.parts.emphasis?.color?.measure?.kind === 'large number') {
        const wantEm = rgbOf(hexOfLook(look, look.material.parts.emphasis.color.value));
        ok(got.figureNoColor === wantEm, `${id} the large number is drawn in the measured emphasis colour`, `${got.figureNoColor} vs ${wantEm}`);
      }
      if ((look.frame.kinds.section.shapes ?? []).some((sh) => sh.gradient)) {
        const g = look.frame.kinds.section.shapes.find((sh) => sh.gradient).gradient;
        const bg = got.sectionGradient || '';
        const hasAngle = bg.includes(`${g.angle.value}deg`) || (g.angle.value === 180 && !/-?\d+deg/.test(bg));
        const firstHex = (hexOfLook(look, g.stops[0].color.value) || '#000000').toLowerCase();
        const rgbText = firstHex.slice(1).match(/../g).map((h) => parseInt(h, 16)).join(', ');
        ok(bg.includes('linear-gradient') && hasAngle && (bg.includes(`rgba(${rgbText},`) || bg.includes(`rgb(${rgbText})`)) && bg.includes(String(g.stops[g.stops.length - 1].alpha.value)), `${id} the gradient scrim is drawn with its stops, opacity and direction`, bg);
      }
      if (got.talkGap !== null) ok(got.talkGap >= 11.5, `${id} chapter names and footer words keep 12 px apart`, got.talkGap);
      if (got.coverTalk && got.h1 && got.coverTalk.w > 0) ok(Math.abs(got.coverTalk.x - got.h1.x) <= 1.5, `${id} cover chapter line starts at the title's left edge`, `${got.coverTalk.x} vs ${got.h1.x}`);
      // (a) Cover chapter names take the furthest from that cover's ground among the colours it draws for its small
      // words (subtitle, facts, footer), at full strength; when none holds 3:1, the look's ink or paper.
      if (got.talkSlot) {
        ok(got.coverTalk && got.coverTalk.w > 0 && got.talkColor, `${id} cover chapter line is drawn`);
        let groundHex = hexOfLook(look, cover.ground.value);
        const cx = (got.coverTalk?.x ?? 0) + (got.coverTalk?.w ?? 0) / 2, cy = (got.coverTalk?.y ?? 0) + (got.coverTalk?.h ?? 0) / 2;
        for (const sh of [...got.shapes].reverse()) {
          if (sh.display === 'none' || !sh.w || !sh.h) continue;
          if (cx >= sh.x && cx <= sh.x + sh.w && cy >= sh.y && cy <= sh.y + sh.h) { const fh = rgbCssToHex(sh.bg); if (fh) { groundHex = fh; break; } }
        }
        const colorHexOver = (css, bgHex) => {
          const m = /rgba?\(([^)]+)\)/.exec(String(css || ''));
          if (!m) return rgbCssToHex(css);
          const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number), a = p.length > 3 ? p[3] : 1;
          const bg = [1, 3, 5].map((i) => parseInt(bgHex.slice(i, i + 2), 16));
          return '#' + [0, 1, 2].map((i) => Math.round(p[i] * a + bg[i] * (1 - a)).toString(16).padStart(2, '0')).join('');
        };
        const fullHexOf = (name) => typeof name === 'string' && name.startsWith('#') ? name : (look.material?.colors?.[name]?.value ?? '');
        const fullOver = (full, bgHex) => {
          const m = /^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/.exec(String(full || ''));
          if (!m) return '';
          if (!m[2] || m[2].toUpperCase() === 'FF') return '#' + m[1].toLowerCase();
          const a = parseInt(m[2], 16) / 255, bg = [1, 3, 5].map((i) => parseInt(bgHex.slice(i, i + 2), 16)), fg = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
          return '#' + [0, 1, 2].map((i) => Math.round(fg[i] * a + bg[i] * (1 - a)).toString(16).padStart(2, '0')).join('');
        };
        const talkHex = colorHexOver(got.talkColor, groundHex);
        const tpair = look.material.textPairs.cover, fpair = tpair.footer;
        const opaque = (full) => { const m = /^#([0-9a-fA-F]{6})/.exec(String(full || '')); return m ? '#' + m[1].toLowerCase() : ''; };
        const pickFurthest = (list) => {
          let best = '', bestRatio = -1;
          for (const h of list.filter(Boolean)) { const r = contrastOf(h, groundHex); if (r > bestRatio) { best = h; bestRatio = r; } }
          return { best, bestRatio };
        };
        const small = pickFurthest([opaque(fullHexOf(tpair.body.color.value)), opaque(fullHexOf(fpair.color.value))]);
        const want = (small.best && small.bestRatio >= 3 - 1e-9)
          ? small.best
          : pickFurthest(['ink', 'paper'].map((n) => opaque(fullHexOf(n)))).best;
        ok(talkHex === want, `${id} cover chapter names take the furthest small-words colour at full strength (${want})`, `${talkHex} vs ${want}`);
        const footerDrawn = colorHexOver(got.labelColor, groundHex) || fullOver(fullHexOf(fpair.color.value), groundHex);
        const talkRatio = contrastOf(talkHex, groundHex), footerRatio = footerDrawn ? contrastOf(footerDrawn, groundHex) : 0;
        ok(talkRatio >= footerRatio - 0.01, `${id} cover chapter names stand at least as far from the ground as the footer words`, `${talkRatio.toFixed(2)}:1 vs ${footerRatio.toFixed(2)}:1 (${talkHex} vs ${footerDrawn} on ${groundHex})`);
      }
      if (String(cover.label?.text?.value ?? '').trim()) {
        const pair = look.material.textPairs.cover;
        const wantLabel = pair.footer.color.from === 'ours' ? pair.title.color.value : pair.footer.color.value;
        ok(got.labelColor === rgbOf(hexOfLook(look, wantLabel)), `${id} cover footer words take ${pair.footer.color.from === 'ours' ? "the cover's text colour" : 'their read cover colour'}`, `${got.labelColor} vs ${rgbOf(hexOfLook(look, wantLabel))}`);
      }
      // (g) The rule under slide titles is drawn in the colour read from their file.
      const contentShapes = look.frame.kinds.content.shapes ?? [];
      const ruleIdx = contentShapes.findIndex((sh) => sh.rect?.measure?.kind === 'word-rule');
      if (ruleIdx >= 0) {
        const wantRule = rgbOf(hexOfLook(look, contentShapes[ruleIdx].fill.value));
        const gotRule = got.contentRules[String(ruleIdx)] ?? null;
        ok(gotRule === wantRule, `${id} slide title rule is drawn in the colour read from their file`, `${gotRule} vs ${wantRule}`);
        if (id === 'wrenholt') ok(gotRule === rgbOf('#A67C3D'), `${id} slide title rule is Moor Bronze #A67C3D from Heading 1`, gotRule);
      }
      // (b) No words of their pages' body are carried into a deck; only footer words and a tagline beside the logo stay.
      if (id === 'hadrevin') {
        const built = fs.readFileSync(path.join(dest, 'decks', `${id}-en-US-talk.html`), 'utf8');
        ok(!/Questions\?/.test(built) && !(look.frame.kinds.closing.fixed ?? []).some((f) => /Questions/i.test(f.text.value)), `${id} closing body words are not carried into a deck`);
      }
      const alignWanted = look.frame.kinds.content.label?.align?.value;
      if (alignWanted && got.footerAlign) ok(got.footerAlign === (alignWanted === 'center' ? 'center' : alignWanted === 'right' ? 'flex-end' : 'flex-start') || (alignWanted === 'left' && got.footerAlign === 'normal'), `${id} footer words take their read alignment`);
      if (got.verdictTitle !== null) ok(got.verdictTitle, `${id} verdict sentence is the content page title`);
      if (got.lastHasStatement) {
        ok(got.lastMarker === 'closing', `${id} closing statement takes the closing page kind`, got.lastMarker);
        ok(got.lastHasHeader === false, `${id} closing statement leaves no empty title band`);
      }
      // The closing-only deck has a statement as its last slide and exercises the closing frame.
      const closeDeck = path.join(dest, 'decks', `${id}-en-US-closing.html`);
      if (fs.existsSync(closeDeck)) {
        await page.goto('file://' + path.resolve(closeDeck) + '?shot=1');
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(150);
        const cg = await page.evaluate(() => {
          const sl = document.querySelector('.slide');
          const st = sl.querySelector('.statement'), h = st?.querySelector('h1'), lede = st?.querySelector('.lede'), src = sl.querySelector('.foot .source');
          const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(), cs = getComputedStyle(e); return { x: b.x, y: b.y, w: b.width, h: b.height, fs: parseFloat(cs.fontSize), ta: cs.textAlign, visible: b.width > 0 && b.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden', txt: (e.textContent || '').trim() }; };
          const fixed = [...sl.querySelectorAll('.tpl-fixed')].filter((e) => (e.textContent || '').trim()).map(r);
          return {
            marker: sl.getAttribute('data-zz-kind'), head: Boolean(sl.querySelector('.head h2')), h: r(h), lede: r(lede), src: r(src), footNo: r(sl.querySelector('.foot .no')),
            label: r(sl.querySelector('.tpl-label')), fixed,
            logo: r(sl.querySelector('[class*=tpl-logo-closing]')), logoImg: sl.querySelector('[class*=tpl-logo-closing] img')?.getAttribute('src') ?? null,
            shapes: [...sl.querySelectorAll('[class*=tpl-shape-closing]')].map((e) => ({ ...r(e), bg: getComputedStyle(e).backgroundColor })),
            maxOther: Math.max(0, ...[r(lede)?.fs ?? 0, r(src)?.fs ?? 0, r(sl.querySelector('.tpl-label'))?.fs ?? 0, ...fixed.map((f) => f.fs)]),
          };
        });
        ok(cg.marker === 'closing' && !cg.head && cg.h && cg.h.w > 0, `${id} closing page kind draws the closing statement with no title band`);
        if (cg.lede && cg.h) ok(cg.lede.y >= cg.h.y + cg.h.h - 2, `${id} closing supporting sentence stands under the statement`);
        if (cg.src && cg.lede) ok(cg.src.y >= cg.lede.y + cg.lede.h - 2, `${id} closing source line stands under the supporting sentence`);
        // (c) On a closing page the title is the largest words; the line under it goes down with the title, and the source keeps the space of other lines.
        if (cg.h && cg.maxOther) ok(cg.h.fs > cg.maxOther + 0.1, `${id} closing title is the largest words on the page`, `${cg.h.fs} vs ${cg.maxOther}`);
        if (cg.src && cg.lede) ok(cg.src.y - (cg.lede.y + cg.lede.h) >= 24 - 1e-6, `${id} closing source line keeps the space of the other lines`, (cg.src.y - (cg.lede.y + cg.lede.h)).toFixed(1));
        // (d) The closing source line shares the title's alignment and its centre axis when centred.
        if (cg.h && cg.src) {
          ok(cg.src.ta === cg.h.ta, `${id} closing source line shares the title's alignment`, `${cg.src.ta} vs ${cg.h.ta}`);
          if (cg.h.ta === 'center') ok(Math.abs((cg.src.x + cg.src.w / 2) - (cg.h.x + cg.h.w / 2)) <= 2, `${id} centred closing source line stands on the title's axis`, `${cg.src.x + cg.src.w / 2} vs ${cg.h.x + cg.h.w / 2}`);
        }
        // (e) A look with no closing page of its own closes on the cover's frame: logo, rule or bar and footer words, no panel.
        if (id === 'wrenholt' || id === 'lumaquill') {
          ok(cg.label && cg.label.visible && cg.label.txt === cover.label.text.value, `${id} closing page keeps the cover's footer words`, cg.label?.txt);
          ok(cg.logo && cg.logo.visible && Boolean(cg.logoImg), `${id} closing page draws the cover's logo`);
          ok(cg.shapes.length >= 1 && cg.shapes.every((sh) => sh.visible && sh.w > 0 && sh.h > 0), `${id} closing page draws the cover's rule or bar`);
          const panelBox = cover.panel?.box?.box;
          ok(!cg.shapes.some((sh) => panelBox && Math.abs(sh.x - panelBox[0]) < 2 && Math.abs(sh.y - panelBox[1]) < 2 && Math.abs(sh.w - panelBox[2]) < 2 && Math.abs(sh.h - panelBox[3]) < 2), `${id} closing page leaves out the cover's panel`);
          if (id === 'wrenholt') {
            const ruleSh = cg.shapes.find((sh) => sh.bg === rgbOf('#A67C3D'));
            ok(Boolean(ruleSh), `${id} closing page draws the bronze cover rule`, JSON.stringify(cg.shapes.map((x) => x.bg)));
            if (ruleSh && cg.logo) {
              const closeGap = ruleSh.y - (cg.logo.y + cg.logo.h);
              ok(closeGap >= 11.5, `${id} closing rule stands below the logo with clear space`, `${closeGap.toFixed(1)} px`);
              ok(!cg.h || ruleSh.y + ruleSh.h <= cg.h.y, `${id} closing rule stands above the closing title`);
              // The cover draws its rule under the logo; the closing keeps that order and space.
              if (got.label && got.coverLogo) {
                const coverGap = got.label.y - (got.coverLogo.y + got.coverLogo.h);
                ok(Math.abs(closeGap - coverGap) <= 6, `${id} closing rule keeps the cover's space below the logo`, `${closeGap.toFixed(1)} px vs cover ${coverGap.toFixed(1)} px`);
              }
            }
          }
          if (id === 'lumaquill') {
            const edgeV = cover.shapes.find((sh) => sh.rect.measure?.kind === 'edge');
            const edgeC = cg.shapes[0];
            ok(Boolean(edgeV) && Boolean(edgeC) && Math.abs(edgeC.x - edgeV.rect.box[0]) <= 1 && Math.abs(edgeC.y - edgeV.rect.box[1]) <= 1 && Math.abs(edgeC.w - edgeV.rect.box[2]) <= 1 && Math.abs(edgeC.h - edgeV.rect.box[3]) <= 1, `${id} closing page keeps the cover's edge bar unchanged`, JSON.stringify({ cover: edgeV?.rect.box, closing: edgeC ? [edgeC.x, edgeC.y, edgeC.w, edgeC.h] : null }));
          }
        }
      }
      {
        const shortSlides = path.join(dest, 'examples', 'en-US', 'short-closing.html');
        fs.writeFileSync(shortSlides, `<section class="slide" data-slide-id="close" data-chapter="Close" data-ground="paper" aria-label="We report to the trustees in October"><div class="stage"><div class="statement"><h1>We report to the trustees in October</h1><p class="lede">The draft goes to the board two weeks before.</p></div></div><p class="source">Source: fictional example.</p></section>\n`);
        const shortDeck = path.join(dest, 'decks', `${id}-en-US-short-closing.html`);
        must(['deck', 'build', shortSlides, '--lang', 'en-US', '--template', template, '--out', shortDeck]);
        await page.goto('file://' + path.resolve(shortDeck) + '?shot=1');
        await page.evaluate(() => window.deck?.ready); await page.waitForTimeout(150);
        const sf = await page.evaluate(() => { const h = document.querySelector('.statement h1'), l = document.querySelector('.statement .lede'), fs = (e) => e ? parseFloat(getComputedStyle(e).fontSize) : null; return { h: fs(h), l: fs(l) }; });
        ok(sf.l !== null && sf.l >= 18 - 0.01, `${id} closing lede is never under 18`, `${sf.l} px`);
        if (sf.h && sf.l) ok(sf.h > sf.l + 0.1, `${id} closing title stays largest when the lede is 18 or more`, `${sf.h} vs ${sf.l}`);
      }
      // (f) A Chinese title twice as short keeps the same cover size when both fit (Hadrevin 69 px in en-US and zh-CN).
      if (id === 'hadrevin') {
        const zhTalk = path.join(dest, 'decks', `${id}-zh-CN-talk.html`);
        if (fs.existsSync(zhTalk)) {
          await page.goto('file://' + path.resolve(zhTalk) + '?shot=1');
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(200);
          const zhFs = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.cover>h1')).fontSize));
          const enFs = parseFloat(got.h1?.fontSize || '0');
          ok(enFs > 0 && Math.abs(zhFs - enFs) <= 0.5, `${id} cover title keeps the same size in zh-CN and en-US when both fit`, `${zhFs} vs ${enFs}`);
        }
      }
      // A source line on a picture-full slide stands inside the panel's clear part, in its words' colour and the footer's size, on the slide, in print and on a phone.
      const fullDeck = path.join(dest, 'decks', `${id}-en-US-full.html`);
      if (fs.existsSync(fullDeck)) {
        const readFull = () => page.evaluate(() => {
          const sl = document.querySelector('.slide.full'), panel = sl?.querySelector('.panel'), src = sl?.querySelector('.panel>.source'), p = panel?.querySelector('p'), no = sl?.querySelector('.foot .no'), footSrc = sl?.querySelector('.foot .source'), link = src?.querySelector('a');
          const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(), cs = getComputedStyle(e); return { x: b.x, y: b.y, w: b.width, h: b.height, color: cs.color, fontSize: cs.fontSize, visible: b.width > 0 && b.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' }; };
          return { panel: r(panel), src: r(src), p: r(p), no: r(no), footSrc: r(footSrc), href: link ? link.getAttribute('href') : null, hasDoc: Boolean(document.querySelector('#doc')), reading: document.documentElement.classList.contains('reading') };
        });
        await page.goto('file://' + path.resolve(fullDeck) + '?shot=1');
        await page.evaluate(() => window.deck?.ready);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(150);
        const fu = await readFull();
        ok(fu.src && fu.src.visible, `${id} picture-full source line is shown`);
        ok(fu.src && fu.panel && fu.src.x >= fu.panel.x - 1 && fu.src.y >= fu.panel.y - 1 && fu.src.x + fu.src.w <= fu.panel.x + fu.panel.w + 1 && fu.src.y + fu.src.h <= fu.panel.y + fu.panel.h + 1, `${id} picture-full source line stands inside the clear part`);
        ok(fu.src && fu.p && fu.src.color === fu.p.color, `${id} picture-full source line takes the words' colour`, `${fu.src?.color} vs ${fu.p?.color}`);
        ok(fu.src && Math.abs(parseFloat(fu.src.fontSize) - 18) <= 0.5, `${id} picture-full source line takes the footer's size`, fu.src?.fontSize);
        ok(fu.href === '#/doc' && fu.hasDoc, `${id} picture-full source line links to the document`);
        ok(fu.no && !fu.no.visible && (!fu.footSrc || !fu.footSrc.visible), `${id} picture-full source hides the page number and chapter name`);
        await page.emulateMedia({ media: 'print' });
        const fp = await readFull();
        ok(fp.src && fp.src.visible, `${id} picture-full source line is shown in print`);
        await page.emulateMedia({ media: null });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('file://' + path.resolve(fullDeck) + '?shot=1');
        await page.evaluate(() => window.deck?.ready);
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => window.deck?.setMode('reading'));
        await page.waitForFunction(() => document.documentElement.classList.contains('reading')).catch(() => {});
        await page.waitForTimeout(500);
        const fph = await readFull();
        ok(fph.src && fph.src.visible && Math.abs(parseFloat(fph.src.fontSize) - 12) <= 0.5, `${id} picture-full source line is shown in the phone column`, JSON.stringify({ src: fph.src, reading: fph.reading }));
        await page.setViewportSize({ width: 1440, height: 810 });
      }
      // A person's own slide with the id `type` uses rows without taking the kit type page's spacing.
      const userDeck = path.join(dest, 'decks', `${id}-en-US-user-type.html`);
      if (fs.existsSync(userDeck)) {
        await page.goto('file://' + path.resolve(userDeck) + '?shot=1');
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(120);
        const ur = await page.evaluate(() => {
          const sl = document.querySelector('.slide');
          const rows = sl?.querySelector('.stage>.rows'), row = rows?.querySelector('.row');
          if (!rows || !row) return null;
          const cs = getComputedStyle(rows), rc = getComputedStyle(row);
          return { id: sl.getAttribute('data-slide-id'), rowsPadTop: parseFloat(cs.paddingTop), gridAutoRows: cs.gridAutoRows, rowPadTop: parseFloat(rc.paddingTop), rowPadBottom: parseFloat(rc.paddingBottom) };
        });
        ok(ur && ur.id === 'type' && ur.rowsPadTop === 0 && ur.rowPadTop === 0 && ur.rowPadBottom === 0 && !/min-content/.test(ur.gridAutoRows), `${id} user slide with id type using rows takes no kit spacing`, JSON.stringify(ur));
      }
      const arcs = (look.frame.kinds.content.shapes ?? []).filter((sh) => sh.arc);
      if (arcs.length) {
        const a = arcs[0];
        const drawn = got.arcs.find((x) => x.w > 0 && x.h > 0 && /conic-gradient/.test(x.bg));
        ok(Boolean(drawn), `${id} arc shape is drawn`);
        ok(Boolean(drawn) && drawn.bg.includes(rgbOf(hexOfLook(look, a.fill.value))), `${id} arc takes its stroke colour`);
      }
      // The sealed sample shows every layout: grid tables close their last row, and content on a panel keeps 24 px from it.
      const sample = path.join(template, 'sample.html');
      if (fs.existsSync(sample)) {
        await page.goto('file://' + path.resolve(sample) + '?shot=1');
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(120);
        const sp = await page.evaluate(() => {
          const tables = [...document.querySelectorAll('table.table')].map((t) => {
            const rows = [...t.querySelectorAll('tbody tr,tfoot tr')];
            const lastCell = rows.length ? rows[rows.length - 1].querySelector('th,td') : null;
            const firstCell = rows.length ? rows[0].querySelector('th,td') : null;
            return { bottom: lastCell ? parseFloat(getComputedStyle(lastCell).borderBottomWidth) : 0, firstBottom: firstCell ? parseFloat(getComputedStyle(firstCell).borderBottomWidth) : 0 };
          });
          const slides = [...document.querySelectorAll('.slide')];
          let cardBox = null, stageBox = null, sourceBox = null;
          for (const sl of slides) {
            const sh = [...sl.querySelectorAll(':scope>.tpl-shape')].map((e) => e.getBoundingClientRect()).find((b) => b.width > 400 && b.height > 300);
            const st = sl.querySelector(':scope>.stage'), src = sl.querySelector(':scope>.foot .source');
            if (sh && st && src && !sl.querySelector('.cover,.section,.statement,.verdict')) {
              cardBox = { x: sh.x, y: sh.y, r: sh.right, b: sh.bottom };
              const sb = st.getBoundingClientRect(), rb = src.getBoundingClientRect();
              stageBox = { x: sb.x, y: sb.y, r: sb.right, b: sb.bottom };
              sourceBox = { x: rb.x, y: rb.y, r: rb.right, b: rb.bottom };
              break;
            }
          }
          const section = (() => {
            const sl = [...document.querySelectorAll('.slide')].find((x) => x.querySelector('.section'));
            if (!sl) return null;
            const h = sl.querySelector('.section h1'), t = sl.querySelector(':scope>.talk'), f = sl.querySelector(':scope>.foot .source');
            const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(), cs = getComputedStyle(e); return { x: b.x, y: b.y, w: b.width, h: b.height, visible: b.width > 0 && b.height > 0 && cs.display !== 'none' }; };
            const out = { chapter: sl.dataset.chapter, h1: box(h), talk: box(t), foot: box(f), rules: [] };
            if (h) out.rules = [...sl.querySelectorAll('.tpl-shape')].map(box).filter((b) => b.visible && b.h > 0 && b.h <= 12 && b.w >= 8 && b.y >= h.getBoundingClientRect().bottom - 2);
            if (t) {
              const keep = t.nextSibling; t.remove();
              const f2 = sl.querySelector(':scope>.foot .source');
              out.noTalkFoot = box(f2);
              sl.insertBefore(t, keep);
            }
            return out;
          })();
          const ganttCross = [];
          for (const svg of document.querySelectorAll('figure.fig[data-fig=gantt] svg')) {
            const rects = [...svg.querySelectorAll('rect')].map((e) => e.getBoundingClientRect());
            const lines = [...svg.querySelectorAll('line.grid')].map((e) => e.getBoundingClientRect());
            for (const tx of svg.querySelectorAll('text')) {
              const b = tx.getBoundingClientRect(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
              if (rects.some((r) => cx >= r.x && cx <= r.right && cy >= r.y && cy <= r.bottom)) continue;
              const cross = lines.some((l) => (l.width < 2 && l.x >= b.x && l.x <= b.right && l.bottom >= b.y && l.top <= b.bottom) || (l.height < 2 && l.y >= b.y && l.y <= b.bottom && l.right >= b.x && l.left <= b.right));
              if (cross) ganttCross.push(tx.textContent.trim());
            }
          }
          const kitType = (() => {
            const sl = slides.find((x) => x.querySelector(':scope>.stage>.rows>.row>span.num.em'));
            if (!sl) return null;
            const rows = sl.querySelector('.stage>.rows'), row = rows.querySelector('.row');
            const cs = getComputedStyle(rows), rc = getComputedStyle(row);
            return { rowsPadTop: parseFloat(cs.paddingTop), gridAutoRows: cs.gridAutoRows, rowPadTop: parseFloat(rc.paddingTop), rowPadBottom: parseFloat(rc.paddingBottom) };
          })();
          return { tables, cardBox, stageBox, sourceBox, section, ganttCross, kitType };
        });
        if (sp.kitType) ok(sp.kitType.rowsPadTop >= 11.5 && sp.kitType.rowPadTop >= 13.5 && sp.kitType.rowPadBottom >= 13.5, `${id} kit type page keeps its row spacing`, JSON.stringify(sp.kitType));
        if (look.material.forms?.table?.value === 'grid' && sp.tables.length) {
          ok(sp.tables.every((t) => t.bottom > 0 && Math.abs(t.bottom - t.firstBottom) < 0.6), `${id} grid table last row closes with the same rule as the others`, JSON.stringify(sp.tables.slice(0, 4)));
        }
        if (sp.cardBox && sp.stageBox && sp.sourceBox) {
          const c = sp.cardBox, sbox = sp.stageBox, sb = sp.sourceBox;
          ok(sbox.y >= c.y + 23.5 && sbox.b <= c.b - 23.5 && sb.b <= c.b - 23.5 && sb.x >= c.x + 23.5 && sb.r <= c.r - 23.5, `${id} content and source keep 24 px from the panel`, JSON.stringify(sp));
        }
        if (sp.section) {
          const sn = sp.section;
          if (sn.talk && sn.talk.visible) {
            ok(sn.foot && !sn.foot.visible, `${id} section page says the chapter name once (the standalone foot chapter is left out)`);
            if (sn.h1 && sn.talk.w > 0) ok(Math.abs(sn.talk.x - sn.h1.x) <= 1.5, `${id} section chapter line starts at the title's left edge`, `${sn.talk.x} vs ${sn.h1.x}`);
          }
          if (sn.noTalkFoot && sn.h1) {
            ok(sn.noTalkFoot.visible, `${id} section chapter name stays when no chapter line is drawn`);
            const gap = sn.noTalkFoot.y - (sn.h1.y + sn.h1.h);
            const rules = (sn.rules || []).filter((r) => r.y >= sn.h1.y + sn.h1.h - 2 && r.y <= sn.noTalkFoot.y);
            if (rules.length) {
              const rb = Math.max(...rules.map((r) => r.y + r.h));
              ok(sn.noTalkFoot.y - rb >= 11.5, `${id} section chapter name keeps 12 px below the rule under the title`, `${(sn.noTalkFoot.y - rb).toFixed(1)} px`);
            } else ok(gap >= -1 && gap <= 24.5, `${id} section chapter name without a chapter line stands within 24 px under the title`, gap);
          }
        }
        ok(sp.ganttCross.length === 0, `${id} no gantt grid line crosses a label outside its bar`, JSON.stringify(sp.ganttCross));
      }
    }
  } finally { await browser.close(); }
  console.log(`\nDrawn page proof: cover labels, shapes, panels, logos and arcs`);
  console.log(`drawn proof: ${checks - fail.length} of ${checks} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}`);
  if (fail.length) failures.push('drawn proof');
}
await fontProof();
await drawnProof();

// Chapter rows: every part at least its name plus 12 px, a row with a missing name left out whole, and print keeping the screen's choice.
async function chapterRowProof() {
  if (!lookInfos.length) return;
  const browser = await pw.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const fail = [];
  let checks = 0;
  const ok = (cond, label, extra) => { checks++; if (!cond) fail.push(label + (extra !== undefined ? ` (${extra})` : '')); };
  try {
    for (const info of lookInfos) {
      for (const lang of ['en-US', 'zh-CN']) {
        const deck = path.join(info.dest, 'decks', `${info.id}-${lang}-talk.html`);
        if (!fs.existsSync(deck)) continue;
        await page.emulateMedia({ media: 'screen' });
        // Open the file at the door in a small window, where the stage is scaled down when the first layout is chosen.
        await page.goto('file://' + path.resolve(deck));
        await page.evaluate(() => window.deck?.ready);
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => { const s = document.querySelector('.slide'); location.hash = '#' + encodeURIComponent(s.dataset.slideId); });
        await page.waitForTimeout(450);
        const rows = () => page.evaluate(() => [...document.querySelectorAll('.slide')].map((s) => {
          const line = s.querySelector(':scope>.talk');
          if (!line) return null;
          const prev = s.style.visibility; s.style.visibility = 'visible';
          const k = s.getBoundingClientRect().width / 1440 || 1;
          const cs = getComputedStyle(line);
          const out = {
            id: s.dataset.slideId, kind: s.getAttribute('data-zz-kind'),
            shown: cs.display !== 'none' && line.offsetWidth > 0 && line.offsetHeight > 0,
            display: cs.display, inline: line.style.display,
            names: [...line.querySelectorAll(':scope>span')].map((sp) => {
              const b = sp.querySelector('b'), r = document.createRange();
              r.selectNodeContents(b);
              const bc = getComputedStyle(b), bb = b.getBoundingClientRect();
              return { text: b.textContent, nameW: r.getBoundingClientRect().width / k, w: sp.getBoundingClientRect().width / k, vis: bc.visibility !== 'hidden' && bc.visibility !== 'collapse' && bc.display !== 'none', bW: bb.width };
            }),
          };
          s.style.visibility = prev;
          return out;
        }).filter(Boolean));
        const screen = await rows();
        for (const r of screen) {
          if (!r.shown) continue;
          ok(r.names.length > 0 && r.names.every((n) => n.vis && n.bW > 0), `${info.id} ${lang} ${r.id}: every drawn chapter part shows its name`, JSON.stringify(r.names.map((n) => [n.text, n.vis, n.bW])));
          ok(r.names.every((n) => n.w >= n.nameW + 12 - 0.75), `${info.id} ${lang} ${r.id}: each chapter part is at least its name plus 12 px`, JSON.stringify(r.names.map((n) => [n.text, n.w.toFixed(1), n.nameW.toFixed(1)])));
        }
        const cover = screen.find((r) => r.kind === 'cover') || screen[0];
        if (info.id === 'brimmel' && lang === 'en-US') ok(cover && cover.shown && cover.names.length === 3 && cover.names.every((n) => n.vis && n.bW > 0), 'brimmel en-US cover chapter row draws all three names', JSON.stringify(cover));
        if (info.id === 'wrenholt' && lang === 'zh-CN') ok(cover && cover.shown && cover.names.every((n) => n.vis && n.bW > 0), 'wrenholt zh-CN cover chapter row is drawn on the screen', JSON.stringify(cover));
        // The same cover keeps the same chapter row at every window size.
        if (info.id === 'wrenholt' && lang === 'zh-CN') {
          for (const [vw, vh] of [[2560, 1440], [1920, 1080], [1440, 810], [1280, 720], [1024, 768], [800, 450]]) {
            await page.setViewportSize({ width: vw, height: vh });
            await page.emulateMedia({ media: 'screen' });
            await page.goto('file://' + path.resolve(deck));
            await page.evaluate(() => window.deck?.ready);
            await page.evaluate(() => document.fonts.ready);
            await page.evaluate(() => { const s = document.querySelector('.slide'); location.hash = '#' + encodeURIComponent(s.dataset.slideId); });
            await page.waitForTimeout(350);
            const at = (await rows()).find((r) => r.kind === 'cover');
            ok(at && at.shown === cover.shown && (!at.shown || at.names.every((n) => n.vis && n.bW > 0)), `wrenholt zh-CN cover chapter row is the same at ${vw} x ${vh}`, JSON.stringify(at && { shown: at.shown, names: at.names.map((n) => [n.text, n.vis, n.bW]) }));
          }
          await page.setViewportSize({ width: 1280, height: 720 });
          await page.goto('file://' + path.resolve(deck));
          await page.evaluate(() => window.deck?.ready);
          await page.evaluate(() => document.fonts.ready);
          await page.evaluate(() => { const s = document.querySelector('.slide'); location.hash = '#' + encodeURIComponent(s.dataset.slideId); });
          await page.waitForTimeout(350);
        }
        // The row's choice is made once on the screen; print keeps it.
        await page.emulateMedia({ media: 'print' });
        await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
        await page.waitForTimeout(80);
        const printed = await rows();
        await page.emulateMedia({ media: 'screen' });
        for (let i = 0; i < screen.length; i++) {
          const a = screen[i], b = printed[i];
          ok(a && b && a.shown === b.shown, `${info.id} ${lang} ${a?.id}: the printed chapter row keeps the screen's choice`, JSON.stringify([a?.shown, a?.display, a?.inline, b?.shown, b?.display, b?.inline]));
          if (a?.shown && b?.shown) ok(b.names.every((n) => n.vis && n.bW > 0), `${info.id} ${lang} ${a.id}: the printed chapter row shows every name`, JSON.stringify(b.names.map((n) => [n.text, n.vis, n.bW])));
        }
      }
    }
    // Names that cannot fit the whole line leave no row behind, and a section page then says its chapter in the foot.
    const base = lookInfos[0].dest;
    const a = 'A first chapter name that is much too long to share the line', b = 'A second chapter name that is much too long to share the line', cName = 'A third chapter name that is much too long to share the line';
    const overflowSlides = path.join(base, 'examples', 'en-US', 'chapter-overflow.html');
    fs.mkdirSync(path.dirname(overflowSlides), { recursive: true });
    fs.writeFileSync(overflowSlides, `<section class="slide" data-slide-id="cover" data-chapter="${a}" data-ground="paper" aria-label="A long chapter cover"><div class="stage"><div class="cover"><h1>A long chapter cover</h1><p class="lede">One line.</p></div></div></section>
<section class="slide" data-slide-id="s1" data-chapter="${a}" aria-label="First page"><header class="head"><h2>First page</h2></header><div class="stage"><div class="copy"><p>One.</p></div></div></section>
<section class="slide" data-slide-id="s2" data-chapter="${b}" aria-label="Second page"><header class="head"><h2>Second page</h2></header><div class="stage"><div class="copy"><p>Two.</p></div></div></section>
<section class="slide" data-slide-id="s3" data-chapter="${cName}" aria-label="Third chapter"><div class="stage"><div class="section"><p class="no">3</p><h1>${cName}</h1></div></div></section>
`, 'utf8');
    const overflowDeck = path.join(base, 'decks', 'chapter-overflow.html');
    must(['deck', 'build', overflowSlides, '--lang', 'en-US', '--out', overflowDeck]);
    await page.emulateMedia({ media: 'screen' });
    await page.goto('file://' + path.resolve(overflowDeck) + '?shot=4');
    await page.evaluate(() => window.deck?.ready);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(200);
    const overflow = await page.evaluate(() => ({
      talks: document.querySelectorAll('.talk').length,
      names: [...document.querySelectorAll('.talk b')].map((b) => b.textContent),
      secFoot: (() => { const s = document.querySelector('.slide[data-slide-id="s3"]'), f = s?.querySelector(':scope>.foot .source'); if (!f) return null; const cs = getComputedStyle(f); return { text: f.textContent.trim(), display: cs.display, visible: cs.visibility !== 'hidden' && f.getBoundingClientRect().width > 0 }; })(),
    }));
    ok(overflow.talks === 0 && overflow.names.length === 0, 'chapter row whose names cannot fit is left out whole', JSON.stringify(overflow));
    ok(overflow.secFoot && overflow.secFoot.visible && overflow.secFoot.text === cName, 'section page says its chapter in the foot when its chapter row is left out', JSON.stringify(overflow.secFoot));
    await page.emulateMedia({ media: 'print' });
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    await page.waitForTimeout(80);
    const printedOverflow = await page.evaluate(() => document.querySelectorAll('.talk').length);
    await page.emulateMedia({ media: 'screen' });
    ok(printedOverflow === 0, 'the printed chapter row whose names cannot fit stays left out', String(printedOverflow));
    // A cover whose long title leaves no room for the row by height: the whole row is removed as when the names are too
    // wide, and a section page says its chapter in the foot on screen and in fresh print.
    const wh = lookInfos.find((x) => x.id === 'wrenholt');
    if (wh) {
      const secName = 'The decision';
      const heightSlides = path.join(base, 'examples', 'en-US', 'chapter-height.html');
      fs.writeFileSync(heightSlides, `<section class="slide" data-slide-id="cover" data-chapter="The problem" data-ground="paper" aria-label="Reserve books every Thursday, keep desk open two hours"><div class="stage"><div class="cover"><p class="tpl-label-above"><span class="tpl-fixed">Central Library</span></p><p class="eyebrow" data-sign>Central Library</p><h1>Reserve books every Thursday, keep desk open two hours</h1><p class="lede">Reserved books, handed over until 8 PM for four weeks.</p><p class="meta"><span>Reader Services</span><span>Proposal to the board · Fictional example</span></p></div></div></section>
<section class="slide" data-slide-id="c1" data-chapter="The trial" aria-label="Trial"><header class="head"><h2>A staffed desk answers our question first</h2></header><div class="stage"><div class="copy"><p>One.</p></div></div></section>
<section class="slide" data-slide-id="part" data-chapter="${secName}" data-ground="mist" aria-label="${secName}"><div class="stage"><div class="section"><span class="no">03</span><h1>${secName}</h1></div></div></section>
`, 'utf8');
      const heightDeck = path.join(base, 'decks', 'chapter-height.html');
      must(['deck', 'build', heightSlides, '--lang', 'en-US', '--template', wh.template, '--out', heightDeck]);
      const heightState = () => page.evaluate(() => ({
        talks: document.querySelectorAll('.talk').length,
        sec: (() => { const s = document.querySelector('.slide[data-slide-id="part"]'), f = s?.querySelector(':scope>.foot .source'); if (!f) return null; const cs = getComputedStyle(f); return { text: f.textContent.trim(), display: cs.display, visible: cs.visibility !== 'hidden' && f.getBoundingClientRect().width > 0 }; })(),
      }));
      await page.emulateMedia({ media: 'screen' });
      await page.goto('file://' + path.resolve(heightDeck) + '?shot=3');
      await page.evaluate(() => window.deck?.ready);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      const hScreen = await heightState();
      ok(hScreen.talks === 0, 'a height leave-out removes the chapter row from the whole deck', String(hScreen.talks));
      ok(hScreen.sec && hScreen.sec.visible && hScreen.sec.text === secName, 'section page says its chapter in the foot when the row is left out for height on screen', JSON.stringify(hScreen.sec));
      const pHeight = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      try {
        await pHeight.emulateMedia({ media: 'print' });
        await pHeight.goto('file://' + path.resolve(heightDeck) + '?shot=3');
        await pHeight.evaluate(() => window.deck?.ready);
        await pHeight.evaluate(() => document.fonts.ready);
        await pHeight.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
        await pHeight.waitForTimeout(120);
        const hPrint = await pHeight.evaluate(() => ({
          talks: document.querySelectorAll('.talk').length,
          sec: (() => { const s = document.querySelector('.slide[data-slide-id="part"]'), f = s?.querySelector(':scope>.foot .source'); if (!f) return null; const cs = getComputedStyle(f); return { text: f.textContent.trim(), display: cs.display, visible: cs.visibility !== 'hidden' && f.getBoundingClientRect().width > 0 }; })(),
        }));
        ok(hPrint.talks === 0, 'a height leave-out removes the chapter row in fresh print', String(hPrint.talks));
        ok(hPrint.sec && hPrint.sec.visible && hPrint.sec.text === secName, 'section page says its chapter in the foot when the row is left out for height in fresh print', JSON.stringify(hPrint.sec));
      } finally { await pHeight.close(); }
      // Footer words and a page number standing above the title block constrain nothing on an otherwise fitting deck.
      const fitSlides = path.join(base, 'examples', 'en-US', 'chapter-top-label.html');
      fs.writeFileSync(fitSlides, `<section class="slide" data-slide-id="cover" data-chapter="The problem" data-ground="paper" aria-label="A short cover"><div class="stage"><div class="cover"><h1>A short cover</h1><p class="lede">One line.</p><p class="meta"><span>Support team</span><span>Decision proposal</span><span>Fictional sample</span></p></div></div></section>
<section class="slide" data-slide-id="part" data-chapter="The problem" data-ground="mist" aria-label="A section page"><div class="stage"><div class="section"><span class="no">01</span><h1>A section page</h1></div></div></section>
<section class="slide" data-slide-id="c1" data-chapter="The proposal" aria-label="Page 1"><header class="head"><h2>Page 1</h2></header><div class="stage"><div class="copy"><p>Words.</p></div></div></section>
<section class="slide" data-slide-id="c2" data-chapter="The decision" aria-label="Page 2"><header class="head"><h2>Page 2</h2></header><div class="stage"><div class="copy"><p>Words.</p></div></div></section>
`, 'utf8');
      const fitDeck = path.join(base, 'decks', 'chapter-top-label.html');
      must(['deck', 'build', fitSlides, '--lang', 'en-US', '--template', wh.template, '--out', fitDeck]);
      const topDeck = path.join(base, 'decks', 'chapter-top-label-deck.html');
      fs.writeFileSync(topDeck, fs.readFileSync(fitDeck, 'utf8').replace('</head>', '<style>.slide>.tpl-label,.slide>.foot .no{top:40px!important}</style></head>'));
      const rowState = () => page.evaluate(() => [...document.querySelectorAll('.slide')].map((s) => {
        const t = s.querySelector(':scope>.talk');
        if (!t) return { id: s.dataset.slideId, kind: s.getAttribute('data-zz-kind'), absent: true };
        const b = t.getBoundingClientRect();
        return { id: s.dataset.slideId, kind: s.getAttribute('data-zz-kind'), display: getComputedStyle(t).display, w: b.width, h: b.height, shown: getComputedStyle(t).display !== 'none' && b.width > 0 && b.height > 0 };
      }));
      await page.emulateMedia({ media: 'screen' });
      await page.goto('file://' + path.resolve(topDeck) + '?shot=1');
      await page.evaluate(() => window.deck?.ready);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      const topRows = await rowState();
      for (const kind of ['cover', 'section']) {
        const r = topRows.find((x) => x.kind === kind);
        ok(r && r.shown, `${kind} chapter row is drawn when the footer words and page number stand above the title block`, JSON.stringify(r));
      }
      await page.emulateMedia({ media: 'print' });
      await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
      await page.waitForTimeout(80);
      const topPrint = await rowState();
      await page.emulateMedia({ media: 'screen' });
      for (const kind of ['cover', 'section']) {
        const r = topPrint.find((x) => x.kind === kind);
        ok(r && r.shown, `${kind} chapter row is drawn in print when the footer words and page number stand above the title block`, JSON.stringify(r));
      }
    }
  } finally { await browser.close(); }
  console.log('\nChapter rows: names or no row, on screen and in print');
  console.log(`chapter rows: ${checks - fail.length} of ${checks} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}`);
  if (fail.length) failures.push('chapter rows');
}

// A fresh print of the agreed sample through every look and ours: every slide that has a figure on the screen has it in the PDF,
// and the PDF has one page for each slide.
async function figurePrintProof() {
  const CHROME = CHROME_BIN;
  const tmp = path.join(OUT, 'figure-print');
  fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  const browser = await pw.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  const cmpPage = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const fail = [];
  let checks = 0;
  const ok = (cond, label, extra) => { checks++; if (!cond) fail.push(label + (extra !== undefined ? ` (${extra})` : '')); };
  const looks = [...lookInfos.map((i) => ({ id: i.id, template: i.template })), { id: 'general', template: null }];
  const compare = async (withBuf, noBuf, pdfBuf, box) => cmpPage.evaluate(async ({ a, b, c, box }) => {
    const load = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
    const [ia, ib, ic] = await Promise.all([load(a), load(b), load(c)]);
    const W = ia.naturalWidth, H = ia.naturalHeight;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    const data = (im) => { ctx.clearRect(0, 0, W, H); ctx.drawImage(im, 0, 0); return ctx.getImageData(0, 0, W, H).data; };
    const da = data(ia), db = data(ib), dc = data(ic);
    const x0 = Math.max(0, Math.floor(box.x)), y0 = Math.max(0, Math.floor(box.y));
    const x1 = Math.min(W, Math.ceil(box.x + box.w)), y1 = Math.min(H, Math.ceil(box.y + box.h));
    let sab = 0, sac = 0, n = 0;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
      const i = (y * W + x) * 4;
      const ra = da[i] + da[i + 1] + da[i + 2], rb = db[i] + db[i + 1] + db[i + 2], rc = dc[i] + dc[i + 1] + dc[i + 2];
      sab += Math.abs(ra - rb); sac += Math.abs(ra - rc); n++;
    }
    return { with: sab / (3 * n), without: sac / (3 * n) };
  }, { a: 'data:image/png;base64,' + withBuf.toString('base64'), b: 'data:image/png;base64,' + pdfBuf.toString('base64'), c: 'data:image/png;base64,' + noBuf.toString('base64'), box });
  try {
    for (const look of looks) {
      for (const lang of ['en-US', 'zh-CN']) {
        const slides = path.join(ROOT, 'checks/samples/sample-set', lang, 'slides.html');
        const doc = path.join(ROOT, 'checks/samples/sample-set', lang, 'article.md');
        if (!fs.existsSync(slides)) continue;
        const deck = path.join(tmp, `${look.id}-${lang}.html`);
        const args = ['deck', 'build', slides, '--doc', doc, '--lang', lang, '--out', deck];
        if (look.template) args.push('--template', look.template);
        must(args);
        await page.emulateMedia({ media: 'screen' });
        await page.goto('file://' + path.resolve(deck));
        await page.evaluate(() => window.deck?.ready);
        await page.waitForTimeout(250);
        const screen = await page.evaluate(() => ({
          slides: document.querySelectorAll('.slide').length,
          figs: [...document.querySelectorAll('.slide')].map((s, i) => ({
            n: i + 1, id: s.dataset.slideId,
            figs: [...s.querySelectorAll('.fig')].filter((g) => g.querySelector('svg')).map(() => ({})),
          })).filter((x) => x.figs.length),
        }));
        const pdf = path.join(tmp, `${look.id}-${lang}.pdf`);
        const prof = fs.mkdtempSync(path.join(tmp, 'prof-'));
        spawnSync(CHROME, ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', `--user-data-dir=${prof}`, '--window-size=1440,810', '--virtual-time-budget=12000', '--no-pdf-header-footer', `--print-to-pdf=${pdf}`, 'file://' + path.resolve(deck)], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        fs.rmSync(prof, { recursive: true, force: true });
        if (!fs.existsSync(pdf)) { ok(false, `${look.id} ${lang} fresh print makes a PDF`); continue; }
        const info = spawnSync('pdfinfo', [pdf], { encoding: 'utf8' }).stdout || '';
        const pages = Number((/Pages:\s+(\d+)/.exec(info) || [])[1] || 0);
        ok(pages === screen.slides, `${look.id} ${lang} fresh PDF has one page for each slide`, `${pages} vs ${screen.slides}`);
        const pageTexts = (spawnSync('pdftotext', [pdf, '-'], { encoding: 'utf8' }).stdout || '').split('\f');
        for (let i = 1; i <= screen.slides; i++) ok((pageTexts[i - 1] || '').trim().length > 0, `${look.id} ${lang} fresh PDF page ${i} has its content`);
        for (const sl of screen.figs) {
          const base = path.join(tmp, `${look.id}-${lang}-p${sl.n}`);
          spawnSync('pdftoppm', ['-f', String(sl.n), '-l', String(sl.n), '-r', '96', '-png', '-singlefile', pdf, base], { encoding: 'utf8' });
          const pdfPng = base + '.png';
          if (!fs.existsSync(pdfPng)) { ok(false, `${look.id} ${lang} slide ${sl.id} page ${sl.n} renders`); continue; }
          await page.goto('file://' + path.resolve(deck) + '?shot=' + sl.n);
          await page.evaluate(() => window.deck?.ready);
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(260);
          const box0 = await page.evaluate(() => {
            const s = document.querySelector('.slide.active'), g = s.querySelector('.fig'), b = g.getBoundingClientRect(), sb = s.getBoundingClientRect(), k = sb.width / 1440;
            return { x: (b.x - sb.x) / k, y: (b.y - sb.y) / k, w: b.width / k, h: b.height / k };
          });
          const withBuf = await page.screenshot({ type: 'png' });
          await page.evaluate(() => { for (const g of document.querySelectorAll('.slide.active .fig')) g.style.visibility = 'hidden'; });
          await page.waitForTimeout(40);
          const noBuf = await page.screenshot({ type: 'png' });
          const pdfBuf = fs.readFileSync(pdfPng);
          const res = await compare(withBuf, noBuf, pdfBuf, { x: box0.x - 4, y: box0.y - 4, w: box0.w + 8, h: box0.h + 8 });
          ok(res.with < res.without, `${look.id} ${lang} slide ${sl.id} (${sl.figs.length} figure${sl.figs.length > 1 ? 's' : ''}) has its figure in a fresh PDF`, `with ${res.with.toFixed(2)} vs without ${res.without.toFixed(2)}`);
        }
      }
    }
  } finally { await browser.close(); }
  console.log('\nFigure print proof: every slide with a figure has it in a fresh PDF');
  console.log(`figure print proof: ${checks - fail.length} of ${checks} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}`);
  if (fail.length) failures.push('figure print proof');
}
// The block's facts stand side by side in one line, 24 px in from its sides (or under one another when one does not fit),
// and the chapter row has its place in the agreed sample in both languages, at three window sizes, on screen and in fresh print.
async function coverFactsProof() {
  const info = lookInfos.find((i) => i.id === 'wrenholt');
  if (!info) return;
  const CHROME = CHROME_BIN;
  const tmp = path.join(OUT, 'cover-facts'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  const look = JSON.parse(fs.readFileSync(path.join(info.template, 'look.json'), 'utf8'));
  const fillHex = (look.frame.kinds.cover.panel?.fill?.value || '').startsWith('#') ? look.frame.kinds.cover.panel.fill.value : (look.material.colors[look.frame.kinds.cover.panel.fill.value]?.value || '#17382F');
  const fillRgb = [parseInt(fillHex.slice(1, 3), 16), parseInt(fillHex.slice(3, 5), 16), parseInt(fillHex.slice(5, 7), 16)];
  const browser = await pw.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  const fail = [];
  let checks = 0;
  const ok = (cond, label, extra) => { checks++; if (!cond) fail.push(label + (extra !== undefined ? ` (${extra})` : '')); };
  const decode = (t) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const wordsOfPdf = (pdf) => {
    const xml = spawnSync('pdftotext', ['-f', '1', '-l', '1', '-bbox', pdf, '-'], { encoding: 'utf8' }).stdout || '';
    return [...xml.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([\s\S]*?)<\/word>/g)].map((m) => ({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], t: decode(m[5]) }));
  };
  try {
    for (const lang of ['en-US', 'zh-CN']) {
      const slides = path.join(ROOT, 'checks/samples/sample-set', lang, 'slides.html');
      const doc = path.join(ROOT, 'checks/samples/sample-set', lang, 'article.md');
      if (!fs.existsSync(slides)) continue;
      const deck = path.join(tmp, `wrenholt-${lang}.html`);
      must(['deck', 'build', slides, '--doc', doc, '--lang', lang, '--template', info.template, '--out', deck]);
      const deckText = fs.readFileSync(deck, 'utf8');
      ok(!/anchor\(|anchor-name|position-anchor|position-try/.test(deckText), `wrenholt ${lang} deck carries no CSS anchor positioning`);
      let screenRef = null;
      for (const [vw, vh] of [[1440, 810], [1280, 720], [1024, 576]]) {
        await page.setViewportSize({ width: vw, height: vh });
        await page.emulateMedia({ media: 'screen' });
        await page.goto('file://' + path.resolve(deck));
        await page.evaluate(() => window.deck?.ready);
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => { const s = document.querySelector('.slide'); location.hash = '#' + encodeURIComponent(s.dataset.slideId); });
        await page.waitForTimeout(380);
        const cov = await page.evaluate(() => {
          const s = document.querySelector('.slide'), sr = s.getBoundingClientRect(), k = sr.width / 1440;
          const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(), cs = getComputedStyle(e); return { x: (b.x - sr.x) / k, y: (b.y - sr.y) / k, w: b.width / k, h: b.height / k, display: cs.display, bg: cs.backgroundColor, color: cs.color, vis: cs.visibility !== 'hidden' && cs.display !== 'none' && b.width > 0 && b.height > 0 }; };
          const meta = s.querySelector('.cover>.meta'), spans = [...s.querySelectorAll('.cover>.meta>span')];
          return {
            meta: R(meta), metaClass: meta?.className || '',
            spans: spans.map((e) => ({ ...R(e), t: e.textContent.trim() })),
            talk: R(s.querySelector('.talk')), names: [...s.querySelectorAll('.talk>span')].map((sp) => ({ ...R(sp), t: sp.querySelector('b')?.textContent.trim(), vis: sp.querySelector('b') ? getComputedStyle(sp.querySelector('b')).visibility !== 'hidden' : false })),
            foot: R(s.querySelector('.tpl-label')), h1: R(s.querySelector('.cover>h1')), lede: R(s.querySelector('.cover>.lede')),
          };
        });
        if (!screenRef) screenRef = cov;
        ok(cov.meta && cov.meta.display !== 'none' && cov.spans.length >= 2, `wrenholt ${lang} ${vw}x${vh} block is drawn with its facts`, JSON.stringify(cov.meta));
        const sameLine = cov.spans.every((sp) => Math.abs(sp.y - cov.spans[0].y) <= 1.5);
        ok(sameLine && !cov.metaClass.includes('stacked'), `wrenholt ${lang} ${vw}x${vh} facts stand side by side in one line`, JSON.stringify(cov.spans.map((sp) => [sp.t, sp.y])));
        if (sameLine && cov.meta) {
          const inner = cov.meta.w - 48, col = inner / cov.spans.length;
          ok(cov.spans.every((sp) => Math.abs(sp.w - col) <= 1.5), `wrenholt ${lang} ${vw}x${vh} facts stand in equal columns over the block's width`, JSON.stringify(cov.spans.map((sp) => sp.w)));
          ok(Math.abs(cov.spans[0].x - (cov.meta.x + 24)) <= 1.5 && Math.abs(cov.spans[cov.spans.length - 1].x + cov.spans[cov.spans.length - 1].w - (cov.meta.x + cov.meta.w - 24)) <= 1.5, `wrenholt ${lang} ${vw}x${vh} facts keep 24 px from the block's sides`);
          const lineH = Math.max(...cov.spans.map((sp) => sp.y + sp.h)) - Math.min(...cov.spans.map((sp) => sp.y));
          ok(Math.abs(cov.meta.h - (lineH + 48)) <= 1.5, `wrenholt ${lang} ${vw}x${vh} block is one line high plus 24 px above and below`, `${cov.meta.h.toFixed(2)} vs ${(lineH + 48).toFixed(2)}`);
          ok(cov.talk && cov.talk.vis && cov.names.length >= 2 && cov.names.every((n) => n.vis), `wrenholt ${lang} ${vw}x${vh} chapter row is drawn with every name`, JSON.stringify(cov.names.map((n) => [n.t, n.vis])));
          ok(cov.talk && Math.abs(cov.talk.y - (cov.meta.y + cov.meta.h) - 24) <= 1.5, `wrenholt ${lang} ${vw}x${vh} chapter row stands 24 px under the block`, cov.talk ? `${(cov.talk.y - (cov.meta.y + cov.meta.h)).toFixed(2)} px` : 'no talk');
          ok(cov.talk && cov.foot && cov.foot.y - (cov.talk.y + cov.talk.h) >= 23.5, `wrenholt ${lang} ${vw}x${vh} chapter row keeps 24 px above the footer words`);
        }
        // Fresh print at this window size: one page per slide, the same block and chapter row in the PDF.
        const pdf = path.join(tmp, `wrenholt-${lang}-${vw}.pdf`);
        const prof = fs.mkdtempSync(path.join(tmp, 'prof-'));
        spawnSync(CHROME, ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', `--user-data-dir=${prof}`, `--window-size=${vw},${vh}`, '--virtual-time-budget=12000', '--no-pdf-header-footer', `--print-to-pdf=${pdf}`, 'file://' + path.resolve(deck)], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        fs.rmSync(prof, { recursive: true, force: true });
        if (!fs.existsSync(pdf)) { ok(false, `wrenholt ${lang} ${vw}x${vh} fresh print makes a PDF`); continue; }
        const pdfPngBase = path.join(tmp, `wrenholt-${lang}-${vw}-p1`);
        spawnSync('pdftoppm', ['-f', '1', '-l', '1', '-r', '96', '-png', '-singlefile', pdf, pdfPngBase], { encoding: 'utf8' });
        const png = pdfPngBase + '.png';
        if (!fs.existsSync(png)) { ok(false, `wrenholt ${lang} ${vw}x${vh} PDF page 1 renders`); continue; }
        const bounds = await page.evaluate(async ({ src, rgb, yMin, yMax }) => {
          const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
          const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
          const ctx = cv.getContext('2d'); ctx.drawImage(im, 0, 0);
          const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
          let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
          for (let y = Math.max(0, Math.floor(yMin)); y < Math.min(cv.height, Math.ceil(yMax)); y++) for (let x = 80; x < Math.min(cv.width, 1360); x++) {
            const i = (y * cv.width + x) * 4;
            if (Math.abs(d[i] - rgb[0]) <= 6 && Math.abs(d[i + 1] - rgb[1]) <= 6 && Math.abs(d[i + 2] - rgb[2]) <= 6) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          }
          return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
        }, { src: 'data:image/png;base64,' + fs.readFileSync(png).toString('base64'), rgb: fillRgb, yMin: cov.meta.y - 20, yMax: cov.meta.y + cov.meta.h + 20 });
        ok(bounds && Math.abs(bounds.w - cov.meta.w) <= 2 && Math.abs(bounds.h - cov.meta.h) <= 2 && Math.abs(bounds.x - cov.meta.x) <= 2 && Math.abs(bounds.y - cov.meta.y) <= 2, `wrenholt ${lang} ${vw}x${vh} fresh PDF draws the same block`, JSON.stringify(bounds) + ' vs ' + JSON.stringify({ x: cov.meta.x, y: cov.meta.y, w: cov.meta.w, h: cov.meta.h }));
        const words = wordsOfPdf(pdf);
        const pt = (v) => v * 0.75;
        const bx0 = pt(cov.meta.x) - 2, bx1 = pt(cov.meta.x + cov.meta.w) + 2, by0 = pt(cov.meta.y) - 3, by1 = pt(cov.meta.y + cov.meta.h) + 3;
        const inBlock = words.filter((w) => { const cx = (w.x0 + w.x1) / 2, cy = (w.y0 + w.y1) / 2; return cx >= bx0 && cx <= bx1 && cy >= by0 && cy <= by1; });
        const wantFacts = cov.spans.flatMap((sp) => sp.t.split(/\s+/).filter(Boolean));
        const gotFacts = inBlock.map((w) => w.t);
        ok(wantFacts.every((tok) => gotFacts.includes(tok)) && inBlock.length <= wantFacts.length + 1, `wrenholt ${lang} ${vw}x${vh} fresh PDF draws the facts inside the block`, JSON.stringify({ want: wantFacts, got: gotFacts }));
        if (inBlock.length) ok(Math.max(...inBlock.map((w) => w.y0)) - Math.min(...inBlock.map((w) => w.y0)) <= 2, `wrenholt ${lang} ${vw}x${vh} fresh PDF facts stand in one line`);
        const belowBlock = words.filter((w) => (w.y0 + w.y1) / 2 > by1);
        const wantNames = cov.names.flatMap((n) => (n.t || '').split(/\s+/).filter(Boolean));
        const nameWords = belowBlock.filter((w) => cov.foot && (w.y0 + w.y1) / 2 <= pt(cov.foot.y) + 2 && cov.names.some((n) => Math.abs((w.x0 + w.x1) / 2 - pt(n.x + n.w / 2)) <= pt(n.w / 2) + 6));
        ok(wantNames.every((tok) => nameWords.some((w) => w.t === tok)), `wrenholt ${lang} ${vw}x${vh} fresh PDF draws every chapter name below the block`, JSON.stringify({ want: wantNames, got: nameWords.map((w) => w.t) }));
        if (nameWords.length && cov.foot) ok(nameWords.every((w) => w.y1 <= pt(cov.foot.y) + 4), `wrenholt ${lang} ${vw}x${vh} fresh PDF chapter row stays above the footer words`);
      }
      // A long fact wraps the facts under one another as now.
      {
        const lf = path.join(tmp, `longfacts-${lang}.html`);
        const longText = lang === 'zh-CN'
          ? ['读者服务与晚间服务台团队以及夜间值班人员安排', '提交董事会与财务委员会的提案以及下一季度的预算', '虚构样例']
          : ['Reader Services and the evening desk team every night', 'Proposal to the board of trustees and the finance committee', 'Fictional sample'];
        fs.writeFileSync(lf, `<section class="slide" data-slide-id="cover" data-chapter="The problem" data-ground="paper" aria-label="Long facts"><div class="stage"><div class="cover"><p class="tpl-label-above"><span class="tpl-fixed">Central Library</span></p><p class="eyebrow" data-sign>Central Library</p><h1>Pick up on Thursday</h1><p class="lede">Reserved books.</p><p class="meta">${longText.map((t) => `<span>${esc(t)}</span>`).join('')}</p></div></div></section>
<section class="slide" data-slide-id="s1" data-chapter="The trial" aria-label="Trial"><header class="head"><h2>A staffed desk answers our question first</h2></header><div class="stage"><div class="copy"><p>One.</p></div></div><p class="source">Source: test</p></section>\n`, 'utf8');
        const ldeck = path.join(tmp, `longfacts-${lang}-deck.html`);
        must(['deck', 'build', lf, '--lang', lang, '--template', info.template, '--out', ldeck]);
        await page.setViewportSize({ width: 1440, height: 810 });
        await page.goto('file://' + path.resolve(ldeck) + '?shot=1');
        await page.evaluate(() => window.deck?.ready);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(260);
        const st = await page.evaluate(() => { const m = document.querySelector('.cover>.meta'), b = m.getBoundingClientRect(); return { cls: m.className, spans: [...m.children].map((e) => { const r = e.getBoundingClientRect(); return { y: r.y, h: r.height }; }), h: b.height }; });
        ok(st.cls.includes('stacked') && st.spans.every((sp, i) => i === 0 || sp.y > st.spans[i - 1].y + st.spans[i - 1].h - 1), `wrenholt ${lang} a fact wider than its column stands the facts under one another`, JSON.stringify(st));
      }
    }
  } finally { await browser.close(); }
  console.log('\nCover facts proof: side by side in one line, or under one another');
  console.log(`cover facts proof: ${checks - fail.length} of ${checks} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}`);
  if (fail.length) failures.push('cover facts proof');
}
// A section page's chapter line in the foot prints under the title, not at the top-left corner: every look, one chapter,
// printed fresh and after the page was open; long chapter names that leave the row out print as on the screen.
async function sectionPrintProof() {
  const tmp = path.join(OUT, 'section-print'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  const browser = await pw.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  const fail = [];
  let checks = 0;
  const ok = (cond, label, extra) => { checks++; if (!cond) fail.push(label + (extra !== undefined ? ` (${extra})` : '')); };
  const wordsOf = (pdf, p) => {
    const xml = spawnSync('pdftotext', ['-f', String(p), '-l', String(p), '-bbox', pdf, '-'], { encoding: 'utf8' }).stdout || '';
    return [...xml.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([\s\S]*?)<\/word>/g)].map((m) => ({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], t: m[5] }));
  };
  const pageCount = (pdf) => Number((/Pages:\s+(\d+)/.exec(spawnSync('pdfinfo', [pdf], { encoding: 'utf8' }).stdout || '') || [])[1] || 0);
  const fresh = (deck, pdf) => {
    const prof = fs.mkdtempSync(path.join(tmp, 'prof-'));
    spawnSync(CHROME_BIN, ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', `--user-data-dir=${prof}`, '--window-size=1440,810', '--virtual-time-budget=10000', '--no-pdf-header-footer', `--print-to-pdf=${pdf}`, 'file://' + path.resolve(deck)], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    fs.rmSync(prof, { recursive: true, force: true });
  };
  const afterOpen = async (deck, pdf) => {
    await page.goto('file://' + path.resolve(deck));
    await page.evaluate(() => window.deck?.ready);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.emulateMedia({ media: 'print' });
    await page.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true });
    await page.emulateMedia({ media: 'screen' });
  };
  const oneSlides = `<section class="slide" data-slide-id="cover" data-chapter="Only chapter" data-ground="paper" aria-label="A short cover"><div class="stage"><div class="cover"><h1>A short cover</h1><p class="lede">One line.</p></div></div></section>
<section class="slide" data-slide-id="part" data-chapter="Only chapter" aria-label="How do we try it safely?"><div class="stage"><div class="section"><span class="no">01</span><h1>How do we try it safely?</h1></div></div></section>
<section class="slide" data-slide-id="c1" data-chapter="Only chapter" aria-label="A content page"><header class="head"><h2>A content page</h2></header><div class="stage"><div class="copy"><p>Words.</p></div></div></section>
`;
  const longNames = ['A first chapter name thirty eight c', 'A second chapter name thirty eight', 'A third chapter name thirty eight c', 'A fourth chapter name thirty eight'];
  const longSlides = `<section class="slide" data-slide-id="cover" data-chapter="${longNames[0]}" data-ground="paper" aria-label="A short cover"><div class="stage"><div class="cover"><h1>A short cover</h1><p class="lede">One line.</p></div></div></section>\n`
    + longNames.map((n, i) => `<section class="slide" data-slide-id="s${i}" data-chapter="${n}" data-ground="paper" aria-label="Section heading ${i + 1}"><div class="stage"><div class="section"><span class="no">0${i + 1}</span><h1>Section heading ${i + 1}</h1></div></div></section>`).join('\n') + '\n';
  try {
    fs.writeFileSync(path.join(tmp, 'one.html'), oneSlides, 'utf8');
    fs.writeFileSync(path.join(tmp, 'long.html'), longSlides, 'utf8');
    for (const info of lookInfos) {
      const deck = path.join(tmp, `one-${info.id}.html`);
      must(['deck', 'build', path.join(tmp, 'one.html'), '--lang', 'en-US', '--template', info.template, '--out', deck]);
      for (const how of ['fresh', 'open']) {
        const pdf = path.join(tmp, `one-${info.id}-${how}.pdf`);
        if (how === 'fresh') fresh(deck, pdf); else await afterOpen(deck, pdf);
        if (!fs.existsSync(pdf)) { ok(false, `${info.id} ${how} one-chapter PDF written`); continue; }
        ok(pageCount(pdf) === 3, `${info.id} ${how} one-chapter PDF has 3 pages`, String(pageCount(pdf)));
        const ws = wordsOf(pdf, 2);
        const title = ws.filter((w) => ['How', 'do', 'we', 'try', 'it', 'safely?'].includes(w.t));
        const chap = ws.filter((w) => w.t === 'Only' || w.t === 'chapter');
        const ty = title.length ? Math.min(...title.map((w) => w.y0)) : -1, tx = title.length ? Math.min(...title.map((w) => w.x0)) : 0;
        ok(chap.length >= 2 && chap.every((w) => w.y0 > ty + 12 && w.y0 > 40 && w.x0 >= tx - 6), `${info.id} ${how} section chapter line stands under the title in print`, JSON.stringify({ ty, tx, chap: chap.map((w) => [w.x0, w.y0]) }));
      }
    }
    // Long chapter names that leave the row out: the same in a fresh print and after the page was open.
    const longDeck = path.join(tmp, 'long-esk.html');
    must(['deck', 'build', path.join(tmp, 'long.html'), '--lang', 'en-US', '--template', lookInfos.find((i) => i.id === 'eskerlune')?.template || path.join(ROOT, 'out/template-decks/eskerlune/template'), '--out', longDeck]);
    await page.emulateMedia({ media: 'screen' });
    await page.goto('file://' + path.resolve(longDeck) + '?shot=2');
    await page.evaluate(() => window.deck?.ready);
    await page.waitForTimeout(250);
    const talks = await page.evaluate(() => [...document.querySelectorAll('.talk')].filter((l) => getComputedStyle(l).display !== 'none' && l.getBoundingClientRect().width > 0).length);
    ok(talks === 0, 'long chapter names leave no chapter row on the screen', String(talks));
    for (const how of ['fresh', 'open']) {
      const pdf = path.join(tmp, `long-${how}.pdf`);
      if (how === 'fresh') fresh(longDeck, pdf); else await afterOpen(longDeck, pdf);
      const p1 = spawnSync('pdftotext', ['-f', '1', '-l', '1', pdf, '-'], { encoding: 'utf8' }).stdout || '';
      ok(longNames.every((n) => !p1.replace(/\s+/g, ' ').includes(n)), `long chapter names ${how} print without the row on the cover`);
      const ws = wordsOf(pdf, 2);
      const head = ws.filter((w) => w.t === 'Section' || w.t === 'heading' || w.t === '1');
      const hy = head.length ? Math.max(...head.map((w) => w.y1)) : -1;
      const firstWords = longNames[0].split(/\s+/).slice(0, 3);
      const chap = ws.filter((w) => firstWords.includes(w.t));
      ok(chap.length >= 2 && chap.every((w) => w.y0 > hy && w.y0 > 40), `long chapter names ${how} print the section chapter line under the title`, JSON.stringify(chap.map((w) => [w.t, w.x0, w.y0])));
    }
  } finally { await browser.close(); }
  console.log('\nSection print proof: the chapter line stands under the title in print');
  console.log(`section print proof: ${checks - fail.length} of ${checks} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}`);
  if (fail.length) failures.push('section print proof');
}
await sectionPrintProof();
// A shape, picture or logo past a slide edge is cut by that edge in print as on screen: compare every page of the agreed
// sample through every look and ours, in both languages, screen beside fresh PDF, masking the letters' own edges.
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let pos = 8, w = 0, h = 0, depth = 0, ct = 0; const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; ct = data[9]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (depth !== 8 || ![2, 6, 0].includes(ct)) throw new Error(`unsupported PNG ${depth}/${ct}`);
  const bpp = ct === 2 ? 3 : ct === 6 ? 4 : 1, stride = w * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat)), out = Buffer.alloc(stride * h);
  let p = 0, prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[p++]; const line = Buffer.from(raw.subarray(p, p + stride)); p += stride;
    if (f === 1) for (let x = bpp; x < stride; x++) line[x] = (line[x] + line[x - bpp]) & 255;
    else if (f === 2) for (let x = 0; x < stride; x++) line[x] = (line[x] + prev[x]) & 255;
    else if (f === 3) for (let x = 0; x < stride; x++) line[x] = (line[x] + (((x >= bpp ? line[x - bpp] : 0) + prev[x]) >> 1)) & 255;
    else if (f === 4) for (let x = 0; x < stride; x++) { const a = x >= bpp ? line[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0; const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); line[x] = (line[x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255; }
    line.copy(out, y * stride); prev = line;
  }
  return { w, h, bpp, data: out };
}
function maskedDiff(a, b, rects, gradBoxes = [], picBoxes = []) {
  const W = Math.min(a.w, b.w), H = Math.min(a.h, b.h), mask = new Uint8Array(W * H);
  for (const [x, y, w, h] of rects) {
    const x0 = Math.max(0, Math.floor(x - 4)), x1 = Math.min(W, Math.ceil(x + w + 4)), y0 = Math.max(0, Math.floor(y - 4)), y1 = Math.min(H, Math.ceil(y + h + 4));
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) mask[yy * W + xx] = 1;
  }
  // Compare edges (luminance gradients) outside the letters' own boxes: a photo's colour shift keeps its edges,
  // while a shape cut at the wrong edge moves or removes its outline.
  const lum = (img) => {
    const g = new Int32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * img.w + x) * img.bpp;
      const r = img.data[i], gg = img.bpp === 1 ? r : img.data[i + 1], bb = img.bpp === 1 ? r : img.data[i + 2];
      g[y * W + x] = (r * 299 + gg * 587 + bb * 114) / 1000 | 0;
    }
    return g;
  };
  const edgesOf = (g) => {
    const e = new Uint8Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const k = y * W + x;
      if (Math.abs(g[k + 1] - g[k - 1]) + Math.abs(g[k + W] - g[k - W]) > 16) e[k] = 1;
    }
    return e;
  };
  const ea = edgesOf(lum(a)), eb = edgesOf(lum(b));
  const dilate = (e, r) => {
    const d = new Uint8Array(W * H);
    for (let y = r; y < H - r; y++) for (let x = r; x < W - r; x++) if (e[y * W + x]) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) d[(y + dy) * W + x + dx] = 1;
    }
    return d;
  };
  const da = dilate(ea, 2), db = dilate(eb, 2), daPic = dilate(ea, 4), dbPic = dilate(eb, 4);
  // Edges and dilation are computed on the whole images; the letters' mask only skips reporting inside text,
  // so a mask boundary cannot hide a shape edge on one side only (wrenholt zh-CN page 9 was 0.68% with the old order).
  // Chrome re-encodes raster photographs when printing to PDF, so their edges may shift a couple of pixels; inside
  // a picture's own box edges are matched with 4 px of tolerance, and elsewhere with 2 px.
  let na = 0, nb = 0, mis = 0, outEdges = 0, outMis = 0, inEdges = 0, inMis = 0;
  for (let y = 2; y < H - 2; y += 2) for (let x = 2; x < W - 2; x += 2) {
    const k = y * W + x;
    if (mask[k]) continue;
    const inGrad = gradBoxes.some(([gx, gy, gw, gh]) => x >= gx && x < gx + gw && y >= gy && y < gy + gh);
    const inPic = picBoxes.some(([px, py, pw, ph]) => x >= px && x < px + pw && y >= py && y < py + ph);
    const A = inPic ? daPic : da, B = inPic ? dbPic : db;
    if (ea[k]) {
      na++; if (inGrad) inEdges++; else outEdges++;
      if (!B[k]) { mis++; if (inGrad) inMis++; else outMis++; }
    }
    if (eb[k]) {
      nb++; if (inGrad) inEdges++; else outEdges++;
      if (!A[k]) { mis++; if (inGrad) inMis++; else outMis++; }
    }
  }
  return {
    rate: mis / Math.max(1, na + nb), edges: na + nb, mis,
    outRate: outMis / Math.max(1, outEdges), inRate: inMis / Math.max(1, inEdges), outEdges, inEdges,
  };
}
async function shapePrintProof() {
  const tmp = path.join(OUT, 'figure-print');
  if (!fs.existsSync(tmp)) return;
  const browser = await pw.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  const fail = [];
  let checks = 0;
  const ok = (cond, label, extra) => { checks++; if (!cond) fail.push(label + (extra !== undefined ? ` (${extra})` : '')); };
  const looks = [...lookInfos.map((i) => i.id), 'general'];
  try {
    for (const id of looks) {
      for (const lang of ['en-US', 'zh-CN']) {
        const deck = path.join(tmp, `${id}-${lang}.html`), pdf = path.join(tmp, `${id}-${lang}.pdf`);
        if (!fs.existsSync(deck) || !fs.existsSync(pdf)) continue;
        const prefix = path.join(tmp, `shape-${id}-${lang}`);
        spawnSync('pdftoppm', ['-r', '96', '-png', pdf, prefix], { encoding: 'utf8' });
        const pages = fs.readdirSync(tmp).filter((f) => f.startsWith(`shape-${id}-${lang}-`) && f.endsWith('.png')).sort();
        await page.emulateMedia({ media: 'screen' });
        await page.goto('file://' + path.resolve(deck) + '?shot=1');
        await page.evaluate(() => window.deck?.ready);
        await page.evaluate(() => document.fonts.ready);
        await page.addStyleTag({ content: '*{transition:none!important}' });
        await page.waitForTimeout(120);
        const n = await page.evaluate(() => document.querySelectorAll('.slide').length);
        ok(pages.length === n, `${id} ${lang} shape proof has one PDF page for each slide`, `${pages.length} vs ${n}`);
        for (let i = 0; i < Math.min(n, pages.length); i++) {
          await page.evaluate((k) => window.deck.show(k, false), i);
          await page.waitForTimeout(70);
          const shot = decodePng(await page.screenshot({ type: 'png' }));
          const pdfImg = decodePng(fs.readFileSync(path.join(tmp, pages[i])));
          const info = await page.evaluate(() => {
            const s = document.querySelector('.slide.active'), sr = s.getBoundingClientRect(), k = sr.width / 1440, out = [];
            const w = document.createTreeWalker(s, NodeFilter.SHOW_TEXT); let node;
            while ((node = w.nextNode())) {
              if (!node.textContent.trim()) continue;
              const pe = node.parentElement; if (!pe || pe.closest('script,style,.notes')) continue;
              const cs = getComputedStyle(pe); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
              const r = document.createRange(); r.selectNodeContents(node);
              for (const q of r.getClientRects()) if (q.width && q.height) out.push([(q.left - sr.left) / k, (q.top - sr.top) / k, q.width / k, q.height / k]);
            }
            const gradients = [...s.querySelectorAll('.tpl-shape')].filter((e) => (getComputedStyle(e).backgroundImage || '').includes('linear-gradient'))
              .map((e) => { const b = e.getBoundingClientRect(); return [(b.left - sr.left) / k, (b.top - sr.top) / k, b.width / k, b.height / k]; });
            const pictures = [...s.querySelectorAll('img')].filter((e) => !e.closest('.tpl-logo'))
              .map((e) => { const b = e.getBoundingClientRect(); return [(b.left - sr.left) / k, (b.top - sr.top) / k, b.width / k, b.height / k]; }).filter((b) => b[2] > 0 && b[3] > 0);
            return { rects: out, gradients, pictures };
          });
          const d = maskedDiff(shot, pdfImg, info.rects, info.gradients, info.pictures);
          // A translucent gradient rasterised by pdftoppm differs from screen by a unit or two over textured photographs;
          // only edges inside the gradient's own box get the 1% bound, while the rest of the page keeps the strict 0.5%.
          ok(d.outRate <= 0.005 && d.inRate <= 0.01, `${id} ${lang} page ${i + 1} printed as on screen beyond the edges of letters`, `${(d.rate * 100).toFixed(2)}% of edges differ (${d.mis} of ${d.edges}); outside gradient ${(d.outRate * 100).toFixed(2)}%), inside ${(d.inRate * 100).toFixed(2)}%`);
        }
      }
    }
  } finally { await browser.close(); }
  console.log('\nShape print proof: the printed page is the screen page beyond the edges of letters');
  console.log(`shape print proof: ${checks - fail.length} of ${checks} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}`);
  if (fail.length) failures.push('shape print proof');
}
// A cover's chapter row uses the section pages' line to letters: the same gap and line height on both, screen and print,
// in both languages; its names keep away from the footer words (Lumaquill at least Tarvenby's cover), Wrenholt keeps 24 px
// under its block and 24 px above the footer words, every cover and section page keeps the row at least 24 px under its
// title block and above the footer words, logo and page number lying below it, and our own look keeps its 14 px gap.
async function coverRowProof() {
  if (!lookInfos.length) return;
  const tmp = path.join(OUT, 'cover-row'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  const browser = await pw.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 });
  const fail = [];
  let checks = 0;
  const ok = (cond, label, extra) => { checks++; if (!cond) fail.push(label + (extra !== undefined ? ` (${extra})` : '')); };
  const namesOf = { 'en-US': ['The problem', 'The proposal', 'The pilot', 'The decision'], 'zh-CN': ['问题', '方案', '试点', '决定'] };
  const slidesFor = (lang) => {
    const n = namesOf[lang];
    return `<section class="slide" data-slide-id="cover" data-chapter="${n[0]}" data-ground="paper" aria-label="A short cover"><div class="stage"><div class="cover"><h1>A short cover</h1><p class="lede">One line.</p><p class="meta"><span>Support team</span><span>Decision proposal</span><span>Fictional sample</span></p></div></div></section>\n`
      + `<section class="slide" data-slide-id="part" data-chapter="${n[0]}" data-ground="mist" aria-label="A section page"><div class="stage"><div class="section"><span class="no">01</span><h1>A section page</h1></div></div></section>\n`
      + n.map((name, i) => `<section class="slide" data-slide-id="c${i + 1}" data-chapter="${name}" aria-label="Page ${i + 1}"><header class="head"><h2>Page ${i + 1}</h2></header><div class="stage"><div class="copy"><p>Words.</p></div></div></section>`).join('\n') + '\n';
  };
  for (const lang of ['en-US', 'zh-CN']) fs.writeFileSync(path.join(tmp, `row-${lang}.html`), slidesFor(lang), 'utf8');
  const inkOf = (im, box) => {
    const x0 = Math.max(0, Math.floor(box.x)), x1 = Math.min(im.w, Math.ceil(box.x + box.w));
    const y0 = Math.max(0, Math.floor(box.y)), y1 = Math.min(im.h, Math.ceil(box.y + box.h));
    const counts = new Map();
    for (let y = Math.max(0, y0 - 3); y < Math.min(im.h, y1 + 3); y++) for (let x = Math.max(0, x0 - 3); x < Math.min(im.w, x1 + 3); x++) { const i = (y * im.w + x) * im.bpp; const k = `${im.data[i]},${im.data[i + 1]},${im.data[i + 2]}`; counts.set(k, (counts.get(k) || 0) + 1); }
    let bgKey = '', n = -1; for (const [k, v] of counts) if (v > n) { n = v; bgKey = k; }
    const bg = bgKey.split(',').map(Number);
    let top = null, bot = null;
    for (let y = y0; y < y1; y++) {
      let hit = 0;
      for (let x = x0; x < x1; x++) { const i = (y * im.w + x) * im.bpp; if (Math.abs(im.data[i] - bg[0]) + Math.abs(im.data[i + 1] - bg[1]) + Math.abs(im.data[i + 2] - bg[2]) > 60) hit++; }
      if (hit >= 2) { if (top === null) top = y; bot = y; }
    }
    return { top, bot };
  };
  const measure = async (deck, shot, media) => {
    await page.emulateMedia({ media });
    await page.goto('file://' + path.resolve(deck) + '?shot=' + shot);
    await page.evaluate(() => window.deck?.ready);
    await page.evaluate(() => document.fonts.ready);
    if (media === 'print') await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    await page.waitForTimeout(120);
    const dom = await page.evaluate(() => {
      const s = [...document.querySelectorAll('.slide')].find((x) => getComputedStyle(x).visibility !== 'hidden' && x.getBoundingClientRect().width > 0);
      if (!s) return null;
      const kind = s.getAttribute('data-zz-kind');
      const R = (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, top: b.top, bottom: b.bottom }; };
      const talk = s.querySelector(':scope>.talk');
      if (!talk || getComputedStyle(talk).display === 'none' || !talk.querySelector('b')?.getBoundingClientRect().width) return { kind, talk: false };
      const spans = [...talk.querySelectorAll(':scope>span')].map((sp) => {
        const i = sp.querySelector('i'), b = sp.querySelector('b');
        const ir = R(i), br = R(b), cs = getComputedStyle(b), spcs = getComputedStyle(sp);
        return { gap: +(br.top - ir.bottom).toFixed(3), lh: parseFloat(cs.lineHeight), fs: parseFloat(cs.fontSize), ff: cs.fontFamily, spanGap: parseFloat(spcs.gap), lineBox: ir, bBox: br };
      });
      const meta = s.querySelector('.cover>.meta');
      const lbl = [...s.querySelectorAll('.tpl-label')].find((e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0);
      const vis = (e) => { if (!e) return false; const cs = getComputedStyle(e), b = e.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
      const blockEls = s.querySelector('.cover') ? [...s.querySelectorAll('.cover>h1,.cover>.lede,.cover>.meta')] : [...s.querySelectorAll('.section>h1,.section>.no')];
      const blockRect = blockEls.filter(vis).map(R);
      const titleTop = blockRect.length ? Math.min(...blockRect.map((b) => b.top)) : 0;
      const titleBottom = blockRect.length ? Math.max(...blockRect.map((b) => b.bottom)) : null;
      const obs = [];
      for (const e of s.querySelectorAll(':scope>.tpl-label')) if (vis(e) && e.textContent.trim()) obs.push({ name: 'footer words', box: R(e) });
      for (const e of s.querySelectorAll(':scope>.tpl-logo')) if (vis(e)) obs.push({ name: 'logo', box: R(e) });
      for (const e of s.querySelectorAll(':scope>.foot .no')) if (vis(e)) obs.push({ name: 'page number', box: R(e) });
      return { kind, talk: true, spans, talkBox: R(talk), metaBox: meta && getComputedStyle(meta).display !== 'none' && meta.getBoundingClientRect().height ? R(meta) : null, lblBox: lbl ? R(lbl) : null, titleTop, titleBottom, obs };
    });
    if (!dom || !dom.talk) return dom;
    const im = decodePng(await page.screenshot({ type: 'png' }));
    const line = inkOf(im, dom.spans[0].lineBox);
    dom.lineInk = line;
    dom.spans = dom.spans.map((sp) => ({ ...sp, ink: inkOf(im, sp.bBox) }));
    dom.lblInk = dom.lblBox ? inkOf(im, dom.lblBox) : null;
    const worst = Math.max(...dom.spans.map((sp) => sp.ink.bot));
    dom.nameBottom = worst;
    dom.footDist = dom.lblInk ? dom.lblInk.top - worst : null;
    return dom;
  };
  try {
    const per = {};
    for (const info of [...lookInfos, { id: 'ours', template: null }]) {
      for (const lang of ['en-US', 'zh-CN']) {
        const deck = path.join(tmp, `row-${info.id}-${lang}.html`);
        const args = ['deck', 'build', path.join(tmp, `row-${lang}.html`), '--lang', lang, '--out', deck];
        if (info.template) args.push('--template', info.template);
        must(args);
        for (const media of ['screen', 'print']) {
          const cov = await measure(deck, 1, media);
          const sec = await measure(deck, 2, media);
          if (info.id === 'ours') {
            ok(cov?.talk && cov.spans.every((sp) => Math.abs(sp.spanGap - 14) < 0.01 && Math.abs(sp.lh - 23.4) < 0.05), `ours ${lang} ${media} cover chapter row keeps its own gap and line height`, cov?.talk ? JSON.stringify(cov.spans.map((sp) => [sp.spanGap, sp.lh])) : 'no talk');
            continue;
          }
          if (!cov?.talk) continue;
          ok(cov.spans.every((sp) => Math.abs(sp.spanGap - 6) < 0.01 && Math.abs(sp.gap - 6) < 0.05 && Math.abs(sp.lh - sp.fs * 1.2) < 0.05), `${info.id} ${lang} ${media} cover chapter row has the section gap and line height`, JSON.stringify(cov.spans.map((sp) => [sp.spanGap, sp.gap, sp.lh, sp.fs])));
          if (sec?.talk) {
            ok(cov.spans.length === sec.spans.length && cov.spans.every((sp, i) => {
              const q = sec.spans[i];
              return Math.abs(sp.gap - q.gap) < 0.05 && Math.abs(sp.lh - q.lh) < 0.05 && Math.abs(sp.fs - q.fs) < 0.05 && sp.ff === q.ff && Math.abs((sp.ink.top - cov.lineInk.bot) - (q.ink.top - sec.lineInk.bot)) <= 1;
            }), `${info.id} ${lang} ${media} cover line to letters matches the section page`, JSON.stringify({ cover: cov.spans.map((sp) => [sp.gap, sp.lh, sp.ink.top - cov.lineInk.bot]), section: sec.spans.map((sp) => [sp.gap, sp.lh, sp.ink.top - sec.lineInk.bot]) }));
          }
          if (info.id === 'wrenholt') {
            ok(cov.metaBox && Math.abs(cov.talkBox.top - (cov.metaBox.y + cov.metaBox.h) - 24) <= 0.5, `wrenholt ${lang} ${media} cover chapter row stands 24 px under the block`, cov.metaBox ? `${(cov.talkBox.top - (cov.metaBox.y + cov.metaBox.h)).toFixed(2)} px` : 'no block');
            ok(cov.lblBox && cov.lblBox.top - cov.talkBox.bottom >= 23.5, `wrenholt ${lang} ${media} cover chapter row keeps 24 px above the footer words`, cov.lblBox ? `${(cov.lblBox.top - cov.talkBox.bottom).toFixed(2)} px` : 'no footer');
          }
          if (cov.footDist !== null) ok(cov.footDist >= 21, `${info.id} ${lang} ${media} cover names keep clear of the footer words`, String(cov.footDist));
          // The chapter row stands at least 24 px under the title block, and its letters end at least 24 px above
          // the footer words, the logo and the page number where one of these lies below the row and under its width.
          const rowRoom = (dom, which) => {
            if (!dom?.talk) return;
            if (dom.titleBottom !== null) {
              const under = dom.talkBox.top - dom.titleBottom;
              ok(under >= 24 - 0.5, `${info.id} ${lang} ${media} ${which} chapter row stands 24 px under the title block`, under.toFixed(2));
            }
            for (const ob of dom.obs) {
              const below = ob.name === 'logo' ? ob.box.y + ob.box.h > dom.talkBox.top + 0.5 : ob.box.y + ob.box.h > dom.titleTop + 0.5;
              if (below && ob.box.x + ob.box.w > dom.talkBox.x + 0.5 && ob.box.x < dom.talkBox.x + dom.talkBox.w - 0.5) {
                const gap = ob.box.top - dom.nameBottom;
                ok(gap >= 24 - 0.5, `${info.id} ${lang} ${media} ${which} chapter names end 24 px above their ${ob.name}`, gap.toFixed(2));
              }
            }
          };
          rowRoom(cov, 'cover');
          if (!sec?.talk) ok(false, `${info.id} ${lang} ${media} section chapter row is drawn`, JSON.stringify(sec));
          rowRoom(sec, 'section');
          per[`${info.id}-${lang}-${media}`] = cov;
        }
      }
    }
    for (const lang of ['en-US', 'zh-CN']) for (const media of ['screen', 'print']) {
      const tar = per[`tarvenby-${lang}-${media}`], lum = per[`lumaquill-${lang}-${media}`];
      const boxFoot = (d) => d?.lblBox && d?.talkBox ? d.lblBox.top - d.talkBox.bottom : null;
      const lg = boxFoot(lum), tg = boxFoot(tar);
      ok(lg != null && tg != null && lg >= tg - 0.5 && lg >= 23.5 && tg >= 23.5, `lumaquill ${lang} ${media} cover names stand at least as far from the footer words as Tarvenby's`, JSON.stringify({ lumaquill: lg, tarvenby: tg }));
    }
  } finally { await browser.close(); }
  console.log('\nCover chapter row proof: the section pages\' gap and line height, room from above, clear of the footer words');
  console.log(`cover row proof: ${checks - fail.length} of ${checks} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}`);
  if (fail.length) failures.push('cover row proof');
}
// Closing pages flow: title, lede, then the source or chapter line under it. Ledes of 60, 180 and 300 characters
// keep the line under the lede on screen and in print in both languages; the chapter line is left out first when
// no room, a source line stays, and the check flags a slide where the text cannot fit. A section page's chapter
// line keeps 12 px below the rule under the title when its chapter row is absent.
async function closingProof() {
  if (!lookInfos.length) return;
  const tmp = path.join(OUT, 'closing-flow'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  const browser = await pw.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  const fail = [];
  let checks = 0;
  const ok = (cond, label, extra) => { checks++; if (!cond) fail.push(label + (extra !== undefined ? ` (${extra})` : '')); };
  const baseEn = 'Six weeks, three ticket types, from 11 January 2027. The agent answers first on one ticket type a week, always drafts before it sends, and stops at once if a wrong answer appears in the daily sample of twenty. We ask for staffed hours for four evenings and a report to the trustees in October. ';
  const baseZh = '六周试点，三类工单，从 2027 年 1 月 11 日开始。客服智能体每周接手一类工单，先起草再由人工发送，如果每日抽样的二十个回答里出现错误，就立即停止。我们申请四个晚间的人工值班时长，并在十月向董事会报告。请各位在十月给出决定，延长试点或恢复人工坐席。';
  const ledeOf = (lang, n) => {
    const base = lang === 'en-US' ? baseEn : baseZh;
    let t = ''; while (t.length < n + base.length) t += base;
    t = t.slice(0, n);
    if (t.endsWith(' ')) t = t.slice(0, n - 1) + '.';
    return t;
  };
  const slideFor = (text, src) => `<section class="slide" data-slide-id="cover" data-chapter="The decision" data-ground="paper" aria-label="A short cover"><div class="stage"><div class="cover"><h1>A short cover</h1><p class="lede">One line.</p></div></div></section>\n`
    + `<section class="slide" data-slide-id="close" data-chapter="The decision" aria-label="We report to the trustees in October"><div class="stage"><div class="statement"><h1>We report to the trustees in October</h1><p class="lede">${text}</p></div></div>${src ? '<p class="source">Source: proposal</p>' : ''}</section>\n`;
  const measure = async (deck, media) => {
    await page.emulateMedia({ media });
    await page.goto('file://' + path.resolve(deck) + '?shot=2');
    await page.evaluate(() => window.deck?.ready);
    await page.evaluate(() => document.fonts.ready);
    if (media === 'print') await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    await page.waitForTimeout(80);
    return await page.evaluate(() => {
      const s = document.querySelector('.slide[data-zz-kind="closing"]');
      const sr = s.getBoundingClientRect(), k = sr.width / 1440;
      const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: (b.left - sr.left) / k, top: (b.top - sr.top) / k, right: (b.right - sr.left) / k, bottom: (b.bottom - sr.top) / k, width: b.width / k, height: b.height / k, display: getComputedStyle(e).display, text: e.textContent.trim() }; };
      const linesOf = (el) => {
        if (!el || getComputedStyle(el).display === 'none' || getComputedStyle(el).visibility === 'hidden') return [];
        const out = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
        while ((n = w.nextNode())) {
          if (!n.textContent.trim()) continue;
          const p = n.parentElement; if (!p || getComputedStyle(p).visibility === 'hidden') continue;
          const r = document.createRange(); r.selectNodeContents(n);
          for (const b of r.getClientRects()) if (b.width && b.height) out.push({ left: (b.left - sr.left) / k, top: (b.top - sr.top) / k, right: (b.right - sr.left) / k, bottom: (b.bottom - sr.top) / k, text: n.textContent.trim() });
        }
        return out;
      };
      // The look's closing card: the frame shape of the closing page whose box holds the closing body box.
      const slots = JSON.parse(document.querySelector('#zz-template-slots')?.textContent || 'null');
      const body = slots?.kinds?.closing?.body; let card = null;
      if (body) {
        const [bx, by, bw, bh] = body, tol = 2; let area = Infinity;
        for (const sh of s.querySelectorAll(':scope>.tpl-shape')) {
          const cs = getComputedStyle(sh), m = cs.backgroundColor.match(/[\d.]+/g) || [];
          if (cs.display === 'none' || cs.opacity === '0' || !(Number(m[3] ?? 1) > 0)) continue;
          const b = R(sh); if (!b.width || !b.height) continue;
          if (b.left <= bx + tol && b.top <= by + tol && b.right >= bx + bw - tol && b.bottom >= by + bh - tol && b.width * b.height < area) { card = b; area = b.width * b.height; }
        }
      }
      const logos = [...s.querySelectorAll(':scope>.tpl-logo')].map((lg) => {
        const cs = getComputedStyle(lg); if (cs.display === 'none' || cs.position !== 'absolute') return null;
        const inner = lg.querySelector(':scope>img,:scope>svg,:scope>span') || lg, b = R(inner);
        return b.width && b.height ? b : null;
      }).filter(Boolean);
      const fw = [...s.querySelectorAll(':scope>.tpl-label,:scope>.tpl-fixed')].flatMap((el) => linesOf(el));
      const h1Lines = linesOf(s.querySelector('.statement h1')), ledeLines = linesOf(s.querySelector('.statement .lede'));
      const h1 = R(s.querySelector('.statement h1')), lede = R(s.querySelector('.statement .lede')), srcEl = s.querySelector(':scope>.foot .source'), src = R(srcEl);
      const srcLines = srcEl && src && src.display !== 'none' ? linesOf(srcEl) : [];
      return { h1, lede, src, srcChapter: Boolean(srcEl?.hasAttribute('data-foot-chapter')), h1Lines, ledeLines, srcLines, fw, logos, card, slideH: sr.height / k };
    });
  };
  const overlap = (a, b) => a && b && a.display !== 'none' && b.display !== 'none' ? Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) : 0;
  const rectOver = (a, b) => { const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); return { w, h }; };
  const distOf = (a, b) => Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom));
  // What a person sees, measured by the look's own boxes: the closing words against the card (24 px), the logo
  // (12 px from the lede), the footer words and the slide itself (12 px at the bottom).
  const fitOf = (d) => {
    const bad = [], cardWords = [], logoWords = [];
    const srcOn = !!(d.src && d.src.display !== 'none' && d.src.height > 0);
    if (!(d.h1 && d.h1.display !== 'none' && d.h1.height > 0)) bad.push('title not drawn');
    if (!(d.lede && d.lede.display !== 'none' && d.lede.height > 0)) bad.push('lede not drawn');
    for (const w of d.h1Lines) for (const l of d.logos) { const o = rectOver(w, l); if (o.w > 2.5 && o.h > 2.5) bad.push('title overlaps logo'); }
    for (const w of d.ledeLines) for (const l of d.logos) {
      const o = rectOver(w, l);
      if (o.w > 2.5 && o.h > 2.5) { bad.push('lede overlaps logo'); logoWords.push(w.text.slice(0, 20)); }
      if (distOf(w, l) < 11.5) { bad.push('lede near logo'); logoWords.push(w.text.slice(0, 20)); }
    }
    if (srcOn) for (const l of d.logos) { const o = rectOver(d.src, l); if (o.w > 3 && o.h > 3 && o.w * o.h > 0.05 * Math.min(d.src.width * d.src.height, l.width * l.height)) bad.push('line overlaps logo'); }
    for (const w of [...d.h1Lines, ...d.ledeLines]) for (const f of d.fw) { const o = rectOver(w, f); if (o.w > 2.5 && o.h > 2.5) bad.push('text overlaps footer words'); }
    if (srcOn) for (const sl of d.srcLines) for (const f of d.fw) { const o = rectOver(sl, f); if (o.w > 3 && o.h > 3 && o.w * o.h > 0.1 * Math.min((sl.right - sl.left) * (sl.bottom - sl.top), (f.right - f.left) * (f.bottom - f.top))) bad.push('line overlaps footer words'); }
    const words = [...d.h1Lines, ...d.ledeLines, ...(srcOn ? d.srcLines : [])];
    if (words.some((w) => w.bottom > d.slideH - 12 + 0.5)) bad.push('words past slide bottom');
    const baseLim = d.card ? d.card.bottom - 24 + 0.5 : d.slideH - 12 + 0.5;
    const footerTop = d.fw.length ? Math.min(...d.fw.map((f) => f.top)) : null;
    // A chapter line stands above the frame's footer words (8 px clear); a source line may stand lower but never over them.
    const lineLim = footerTop !== null ? Math.min(baseLim, footerTop - 2 + 0.5) : baseLim;
    if (d.card) {
      for (const w of [...d.h1Lines, ...d.ledeLines]) if (w.bottom > baseLim) { bad.push('words past card'); cardWords.push(w.text.slice(0, 20)); }
      if (srcOn && !d.srcChapter && d.src.bottom > baseLim) { bad.push('line past card'); cardWords.push(d.src.text.slice(0, 20)); }
    }
    if (d.srcChapter) {
      if (srcOn) { if (d.src.bottom > lineLim) bad.push('chapter line near footer words'); }
      else if (d.src && d.src.display === 'none' && d.ledeLines.length && Math.max(...d.ledeLines.map((w) => w.bottom)) + 40 <= lineLim) bad.push('chapter line left out with room');
    }
    return { bad, cardWords, logoWords };
  };
  const moved = {};
  const records = [];
  try {
    for (const info of lookInfos) {
      for (const lang of ['en-US', 'zh-CN']) {
        for (const n of [60, 180, 300]) {
          for (const src of [true, false]) {
            const text = ledeOf(lang, n);
            const slides = path.join(tmp, `close-${info.id}-${lang}-${n}-${src}.html`);
            fs.writeFileSync(slides, slideFor(text, src), 'utf8');
            const deck = path.join(tmp, `close-${info.id}-${lang}-${n}-${src}-deck.html`);
            must(['deck', 'build', slides, '--lang', lang, '--template', info.template, '--out', deck]);
            const rec = { deck, name: path.basename(deck), bad: [], cardWords: [], logoWords: [] };
            for (const media of ['screen', 'print']) {
              const d = await measure(deck, media);
              const tag = `${info.id} ${lang} ${n}${src ? ' with source' : ' chapter line'} ${media}`;
              ok(d.h1?.display !== 'none' && d.h1?.height > 0 && d.lede?.display !== 'none' && d.lede?.height > 0, `${tag} title and lede are drawn`, JSON.stringify({ h1: d.h1, lede: d.lede }));
              ok(overlap(d.h1, d.lede) === 0, `${tag} title and lede do not overlap`, String(overlap(d.h1, d.lede)));
              const srcOn = d.src && d.src.display !== 'none' && d.src.height > 0;
              const limit = d.card ? d.card.bottom - 24 : d.slideH - 12;
              const fwTop = d.fw.length ? Math.min(...d.fw.map((f) => f.top)) : null;
              const chapLimit = fwTop !== null ? Math.min(limit, fwTop - 2) : limit;
              if (src) ok(srcOn, `${tag} source line stays in the stack`);
              if (srcOn) {
                ok(overlap(d.lede, d.src) === 0, `${tag} lede and line under it do not overlap`, String(overlap(d.lede, d.src)));
                ok(d.src.top - d.lede.bottom >= 15.5, `${tag} line under the lede keeps its space`, `${(d.src.top - d.lede.bottom).toFixed(1)} px`);
              }
              if (!src && d.srcChapter) {
                // A chapter line is left out first; when it stays it keeps the room (24 px above the card, 12 px on the slide, clear of the footer words).
                if (srcOn) ok(d.src.bottom <= chapLimit + 0.5, `${tag} chapter line that stays keeps its room`, JSON.stringify({ bottom: d.src.bottom, limit: chapLimit, card: !!d.card }));
                else ok(d.lede.bottom + 40 > chapLimit - 0.5, `${tag} chapter line is left out only when it has no room`, JSON.stringify({ ledeBottom: d.lede.bottom, limit: chapLimit, card: !!d.card }));
              }
              if (info.id === 'eskerlune' && src && (lang === 'en-US' || lang === 'zh-CN')) {
                moved[`${lang}-${media}-${n}`] = d.src.top;
              }
              const fit = fitOf(d);
              rec.bad.push(...fit.bad); rec.cardWords.push(...fit.cardWords); rec.logoWords.push(...fit.logoWords);
            }
            records.push(rec);
          }
        }
      }
    }
    // The line under a long lede moves down with it (Eskerlune's 180-character lede pushes the source line down).
    for (const lang of ['en-US', 'zh-CN']) for (const media of ['screen', 'print']) {
      ok(moved[`${lang}-${media}-180`] > moved[`${lang}-${media}-60`] + 10, `eskerlune ${lang} ${media} the line under a long lede moves down with the text`, JSON.stringify({ short: moved[`${lang}-${media}-60`], long: moved[`${lang}-${media}-180`] }));
    }
    // The picture and the check agree: a page that does not fit is flagged (Fit naming the words, or Overlap for the logo),
    // and a page that fits passes. A page measured by the look's own boxes is never passed when it does not fit.
    for (const rec of records) {
      const r = cli(['deck', 'check', rec.deck]);
      const c = countOf(r.out);
      const flagged = !!c && c.flagged > 0;
      const should = rec.bad.length > 0;
      ok(c !== null && !/^Not run:/m.test(r.out), `closing page check ran: ${rec.name}`, r.out.trim().slice(0, 160));
      ok(flagged === should, `closing page check agrees with the page: ${rec.name}`, `check ${flagged ? 'flagged' : 'passed'}, page ${should ? 'does not fit (' + [...new Set(rec.bad)].join(', ') + ')' : 'fits'}`);
      if (rec.cardWords.length) {
        ok(/Fit:.*closing words end less than 24 px/.test(r.out), `closing page past its card is flagged Fit by name: ${rec.name}`, r.out.trim().slice(0, 220));
        ok(rec.cardWords.some((w) => r.out.includes(w)), `closing page flag names the words: ${rec.name}`, JSON.stringify(rec.cardWords));
      }
      if (rec.logoWords.length) {
        ok(/Overlap:.*closer than 12 px/.test(r.out), `closing lede near their logo is flagged Overlap: ${rec.name}`, r.out.trim().slice(0, 220));
        ok(rec.logoWords.some((w) => r.out.includes(w)), `closing logo flag names the words: ${rec.name}`, JSON.stringify(rec.logoWords));
      }
    }
    // A section page without its chapter row: the chapter line keeps 12 px below a rule under the title.
    const longNames = ['A first chapter name that is far too long to share the chapter line at all', 'A second chapter name that is far too long to share the chapter line', 'A third chapter name that is far too long to share the chapter line too', 'A fourth chapter name that is far too long to share the chapter line here'];
    for (const info of lookInfos) {
      for (const lang of ['en-US', 'zh-CN']) {
        const slides = path.join(tmp, `rule-${info.id}-${lang}.html`);
        fs.writeFileSync(slides, `<section class="slide" data-slide-id="cover" data-chapter="${longNames[0]}" data-ground="paper" aria-label="A short cover"><div class="stage"><div class="cover"><h1>A short cover</h1><p class="lede">One line.</p></div></div></section>\n`
          + longNames.map((name, i) => `<section class="slide" data-slide-id="s${i}" data-chapter="${name}" data-ground="paper" aria-label="Section heading ${i + 1}"><div class="stage"><div class="section"><span class="no">0${i + 1}</span><h1>Section heading ${i + 1}</h1></div></div></section>`).join('\n') + '\n', 'utf8');
        const deck = path.join(tmp, `rule-${info.id}-${lang}-deck.html`);
        must(['deck', 'build', slides, '--lang', lang, '--template', info.template, '--out', deck]);
        for (const [vw, vh, media] of [[1440, 810, 'screen'], [1024, 576, 'screen'], [1440, 810, 'print']]) {
          await page.setViewportSize({ width: vw, height: vh });
          await page.emulateMedia({ media });
          await page.goto('file://' + path.resolve(deck) + '?shot=2');
          await page.evaluate(() => window.deck?.ready);
          await page.evaluate(() => document.fonts.ready);
          if (media === 'print') await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
          await page.waitForTimeout(80);
          const d = await page.evaluate(() => {
            const s = document.querySelector('.slide[data-slide-id="s0"]');
            const sr = s.getBoundingClientRect(), k = sr.width / 1440;
            const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { top: (b.top - sr.top) / k, bottom: (b.bottom - sr.top) / k, width: b.width / k, height: b.height / k, display: getComputedStyle(e).display }; };
            const h1 = R(s.querySelector('.section h1'));
            const line = s.querySelector(':scope>.foot .source.only-chapter');
            const lineR = R(line);
            const talk = s.querySelector(':scope>.talk');
            const rules = [...s.querySelectorAll('.tpl-shape')].map((e) => R(e)).filter((b) => b && b.display !== 'none' && b.height > 0 && b.height <= 12 && b.width >= 8 && b.top >= h1.bottom - 2);
            return { h1, line: lineR, talk: talk ? getComputedStyle(talk).display !== 'none' && talk.getBoundingClientRect().width > 0 : false, rules };
          });
          if (d.talk) continue;
          const where = `${vw}x${vh} ${media}`;
          ok(d.line && d.line.display !== 'none', `${info.id} ${lang} ${where} section chapter line is drawn without its row`);
          if (d.rules.length && d.line) {
            const gap = d.line.top - Math.max(...d.rules.map((r) => r.bottom));
            ok(gap >= 11.5, `${info.id} ${lang} ${where} section rule keeps 12 px above the chapter line`, `${gap.toFixed(1)} px`);
          }
          if (info.id === 'eskerlune' || info.id === 'hadrevin') {
            ok(d.rules.length > 0 && d.line && d.line.top - Math.max(...d.rules.map((r) => r.bottom)) >= 11.5, `${info.id} ${lang} ${where} section page has a rule 12 px above its chapter line`, JSON.stringify({ rules: d.rules, line: d.line }));
          }
        }
        await page.setViewportSize({ width: 1440, height: 810 });
      }
    }
  } finally { await browser.close(); }
  console.log('\nClosing flow proof: long ledes push the line under them down, screen and print, and the section rule keeps 12 px');
  console.log(`closing flow proof: ${checks - fail.length} of ${checks} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}`);
  if (fail.length) failures.push('closing flow proof');
}
// The look draws what their file states: title weight, square corners, table form and header, label face/colour/capitals,
// page number face, the chosen figure mark at least 3:1 from its ground, no blended hue, an emphasis on a dark ground
// in the title's own colour, Brimmel's centred tagline, free cover facts and card inset, and the cover page number.
async function faithProof() {
  if (!lookInfos.length) return;
  const tmp = path.join(OUT, 'faith'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  const noteSlides = path.join(tmp, 'note-slides.html');
  fs.writeFileSync(noteSlides, '<section class="slide" data-slide-id="cover" data-chapter="Open" aria-label="A cover"><div class="stage"><div class="cover"><h1>A cover</h1></div></div></section>\n'
    + '<section class="slide" data-slide-id="section" data-chapter="Open" aria-label="A section page"><div class="stage"><div class="section"><span class="no">1</span><h1>A section page</h1></div></div></section>\n'
    + '<section class="slide" data-slide-id="page" data-chapter="Open" aria-label="A page"><header class="head"><h2>A page</h2></header><div class="stage"><div class="copy"><p>Words.</p></div></div></section>\n', 'utf8');
  const browser = await pw.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  const fail = [];
  let checks = 0;
  const ok = (cond, label, extra) => { checks++; if (!cond) fail.push(label + (extra !== undefined ? ` (${extra})` : '')); };
  const hexOf = (h) => { const m = /^#([0-9a-fA-F]{6})/.exec(String(h || '')); return m ? '#' + m[1].toUpperCase() : null; };
  const lumOf = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const conOf = (a, b) => { const x = lumOf(a), y = lumOf(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const firstFam = (stack) => String(stack ?? '').split(',')[0].replace(/^["']|["']$/g, '').trim().toLowerCase();
  const resolveHex = (look, v) => { const s = String(v ?? ''); if (s.startsWith('#')) return hexOf(s); const c = look.material.colors?.[s]?.value; return hexOf(c); };
  try {
    for (const info of lookInfos) {
      const look = JSON.parse(fs.readFileSync(path.join(info.template, 'look.json'), 'utf8'));
      const m = look.material, f = look.frame.kinds;
      const sample = path.join(info.template, 'sample.html');
      if (!fs.existsSync(sample)) { ok(false, `${info.id} sealed sample deck exists`); continue; }
      await page.goto('file://' + path.resolve(sample));
      await page.evaluate(() => window.deck?.ready);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(120);
      const d = await page.evaluate(() => {
        const hex = (s) => { const m = String(s || '').match(/[\d.]+/g); if (!m) return null; const a = m[3] === undefined ? 1 : Number(m[3]); if (a === 0) return null; return '#' + [0, 1, 2].map((i) => Math.round(Number(m[i])).toString(16).padStart(2, '0')).join('').toUpperCase(); };
        const slides = [...document.querySelectorAll('.slide')];
        const kindOf = (s) => { const k = s.getAttribute('data-zz-kind'); if (k === 'statement-section') return 'section'; if (k === 'verdict') return 'content'; if (['closing', 'cover', 'section', 'dark', 'content'].includes(k)) return k; return s.querySelector('.cover') ? 'cover' : s.querySelector('.section') ? 'section' : s.getAttribute('data-ground') === 'night' ? 'dark' : 'content'; };
        const titleSel = '.head h2,.cover>h1,.section h1,.statement h1';
        const weights = [...new Set(slides.flatMap((s) => [...s.querySelectorAll(titleSel)].map((e) => getComputedStyle(e).fontWeight)))];
        const radii = [...slides.flatMap((s) => [...s.querySelectorAll('.panel,.option,.quad>.cell,.layer,.ring,.app,.tag,.chips span,.step,.swatches>div,.table thead .on,.table tfoot .on,.app .line,.app .go,.choices button')])].map((e) => getComputedStyle(e).borderRadius);
        const circles = [...slides.flatMap((s) => [...s.querySelectorAll('.pin')].map((e) => getComputedStyle(e).borderRadius).concat([...s.querySelectorAll('.timeline>div')].map((e) => getComputedStyle(e, '::after').borderRadius).filter((r) => r && r !== 'auto')))].filter(Boolean);
        const barBtn = document.querySelector('.bar button');
        const t = slides.map((s) => s.querySelector('table')).find(Boolean);
        let table = null;
        if (t) {
          const th = t.querySelector('thead th'), td = t.querySelector('tbody td');
          const cs = th ? getComputedStyle(th) : null, ds = td ? getComputedStyle(td) : null;
          table = {
            thBg: cs ? hex(cs.backgroundColor) : null, thColor: cs ? hex(cs.color) : null,
            thBorderBottom: cs ? parseFloat(cs.borderBottomWidth) : 0, thBorderColor: cs ? hex(cs.borderBottomColor) : null,
            tdL: ds ? parseFloat(ds.borderLeftWidth) : 0, tdR: ds ? parseFloat(ds.borderRightWidth) : 0, tdB: ds ? parseFloat(ds.borderBottomWidth) : 0,
            tL: parseFloat(getComputedStyle(t).borderLeftWidth), tR: parseFloat(getComputedStyle(t).borderRightWidth), tT: parseFloat(getComputedStyle(t).borderTopWidth),
            zebra: t.querySelectorAll('tbody tr:nth-child(odd)>:not(.on)').length ? hex(getComputedStyle(t.querySelector('tbody tr:nth-child(odd)>:not(.on)')).backgroundColor) : null,
            even: t.querySelectorAll('tbody tr:nth-child(even)>:not(.on)').length ? hex(getComputedStyle(t.querySelector('tbody tr:nth-child(even)>:not(.on)')).backgroundColor) : null,
          };
        }
        const probe = document.createElement('span'); probe.style.color = 'var(--fig-main)'; slides[0].append(probe); const figMain = hex(getComputedStyle(probe).color); probe.remove();
        const figW = slides.map((s) => s.querySelector('.fig text.w')).find(Boolean);
        const kicker = slides.map((s) => s.querySelector('.head .kicker')).find(Boolean);
        const labAbove = slides.map((s) => s.querySelector('.tpl-label-above')).find(Boolean);
        const styleOf = (e) => e ? { ff: getComputedStyle(e).fontFamily, color: hex(getComputedStyle(e).color), tt: getComputedStyle(e).textTransform, ls: parseFloat(getComputedStyle(e).letterSpacing), fs: parseFloat(getComputedStyle(e).fontSize), text: e.textContent.trim() } : null;
        const pnos = slides.map((s) => { const no = s.querySelector(':scope>.foot .no'); if (!no || getComputedStyle(no).display === 'none' || getComputedStyle(no).visibility === 'hidden') return null; return { kind: kindOf(s), ff: getComputedStyle(no).fontFamily }; }).filter(Boolean);
        const secEl = slides.map((s) => s.querySelector('.section')).find(Boolean);
        const secNo = secEl ? (() => {
          const no = secEl.querySelector('.no');
          if (!no) return null;
          const sl = secEl.closest('.slide'), sr = sl.getBoundingClientRect(), k = (sr.width || 1440) / 1440, b = no.getBoundingClientRect(), cs = getComputedStyle(no);
          return { text: no.textContent.trim(), display: cs.display, vis: cs.visibility, color: hex(cs.color), x: (b.left - sr.left) / k, y: (b.top - sr.top) / k, w: b.width / k, h: b.height / k };
        })() : null;
        const talks = slides.map((s) => s.querySelector('.talk')).filter((t) => t && getComputedStyle(t).display !== 'none').map((talk) => ({
          colour: hex(getComputedStyle(talk).color),
          spans: [...talk.querySelectorAll('span>i')].map((i) => ({ shown: i.parentElement.matches('.read,.now'), bg: hex(getComputedStyle(i).backgroundColor), op: getComputedStyle(i).opacity })),
        }));
        const vars = {};
        for (const s of slides) {
          const kind = kindOf(s); if (vars[kind]) continue;
          const test = (name) => { const e = document.createElement('span'); e.style.color = `var(${name})`; s.append(e); const c = hex(getComputedStyle(e).color); e.remove(); return c; };
          vars[kind] = { em: test('--em'), fg: test('--fg'), bg: hex(getComputedStyle(s).backgroundColor) };
        }
        const drawn = new Map();
        const add = (c) => { if (c) drawn.set(c, (drawn.get(c) ?? 0) + 1); };
        for (const s of slides) {
          for (const e of [s, ...s.querySelectorAll('*')]) {
            if (e.closest('.visual,.shot .panel--fit,.tpl-logo,.tpl-picture,img,script,style')) continue;
            const cs = getComputedStyle(e);
            if (cs.display === 'none' || cs.visibility === 'hidden') continue;
            add(hex(cs.color)); add(hex(cs.backgroundColor));
            for (const side of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(cs[`border${side}Width`]) > 0) add(hex(cs[`border${side}Color`]));
            if (e.closest('.fig') && (e.tagName === 'path' || e.tagName === 'rect' || e.tagName === 'circle' || e.tagName === 'line' || e.tagName === 'polygon' || e.tagName === 'text')) { add(hex(cs.fill)); add(hex(cs.stroke)); }
          }
        }
        return { weights, radii: [...new Set(radii)], circles: [...new Set(circles)], barBtn: barBtn ? getComputedStyle(barBtn).borderRadius : null, table, figMain, figWColor: figW ? hex(getComputedStyle(figW).fill) : null, kicker: styleOf(kicker), labAbove: styleOf(labAbove), pnos, secNo, talks, vars, drawn: [...drawn.keys()] };
      });
      const wExp = String(m.parts.title.weight.value);
      ok(d.weights.length > 0 && d.weights.every((w) => w === wExp), `${info.id} built deck draws every title at the file's weight ${wExp}`, JSON.stringify(d.weights));
      const cf = Number(m.parts.cornerFactor.value);
      if (cf === 0) {
        ok(d.radii.length > 0 && d.radii.every((r) => r === '0px'), `${info.id} cards, panels, marks, code blocks and pictures have square corners`, JSON.stringify(d.radii.slice(0, 6)));
        ok(d.circles.length > 0 && d.circles.every((r) => r !== '0px'), `${info.id} a circle stays a circle`, JSON.stringify(d.circles));
        if (d.barBtn !== null) ok(d.barBtn !== '0px', `${info.id} the viewer bar and buttons keep their corners`, d.barBtn);
      } else {
        ok(d.radii.some((r) => r !== '0px'), `${info.id} the look's rounded corners are drawn`, JSON.stringify(d.radii.slice(0, 4)));
      }
      const tb = d.table, form = m.forms.table.value, head = m.parts.tableHead;
      ok(Boolean(tb), `${info.id} sample deck has a table`);
      if (tb) {
        if (form === 'rules') {
          ok(!tb.thBg, `${info.id} table rules form has no header fill`, String(tb.thBg));
          ok(tb.tdB > 0, `${info.id} table rules form draws lines between rows`, String(tb.tdB));
        } else if (form === 'fill') {
          ok(tb.thBg === resolveHex(look, head.ground.value), `${info.id} table header ground matches the file's`, `${tb.thBg} vs ${resolveHex(look, head.ground.value)}`);
          ok(tb.tdB > 0 && tb.thBorderBottom === 0, `${info.id} table fill form draws header fill and row lines`, JSON.stringify([tb.tdB, tb.thBorderBottom]));
        } else if (form === 'zebra') {
          ok(tb.thBg === resolveHex(look, head.ground.value), `${info.id} table header ground matches the file's`, `${tb.thBg} vs ${resolveHex(look, head.ground.value)}`);
          ok(Boolean(tb.zebra) && tb.zebra !== tb.even, `${info.id} table zebra form bands the rows`, JSON.stringify([tb.zebra, tb.even]));
        } else if (form === 'grid') {
          ok(tb.tL > 0 && tb.tR >= 0 && tb.tT > 0 && tb.tdR > 0 && tb.tdB > 0, `${info.id} table grid form draws vertical and horizontal lines`, JSON.stringify([tb.tL, tb.tR, tb.tT, tb.tdR, tb.tdB]));
        }
        if (['fill', 'zebra', 'grid'].includes(form)) {
          ok(tb.thColor === resolveHex(look, head.color.value), `${info.id} table header words colour matches the file's`, `${tb.thColor} vs ${resolveHex(look, head.color.value)}`);
          if (form !== 'grid') ok(tb.tdL === 0 && tb.tdR === 0 && tb.tL === 0 && tb.tR === 0, `${info.id} table has no vertical line where the file draws none`, JSON.stringify([tb.tL, tb.tR, tb.tdL, tb.tdR]));
        }
      }
      const groundC = resolveHex(look, f.content.ground.value);
      const mainC = resolveHex(look, m.parts.figureMain.color.value);
      ok(mainC && groundC && conOf(mainC, groundC) >= 3 - 1e-9, `${info.id} the chosen figure mark stands at least 3:1 from its ground`, `${mainC} on ${groundC} = ${mainC && groundC ? conOf(mainC, groundC).toFixed(2) : '?'}:1`);
      if (m.parts.figureMain.color.from === 'measured' || look.source.learnedFrom?.name?.includes('lumaquill')) ok(m.parts.figureMain.color.from === 'measured' && mainC === '#FFB020', `${info.id} chart chosen mark is the colour their chart draws`, JSON.stringify(m.parts.figureMain.color));
      if (d.figWColor) {
        const wordChoices = [resolveHex(look, 'ink'), resolveHex(look, 'paper'), '#000000', '#FFFFFF'];
        const markFill = d.figMain || mainC;
        ok(wordChoices.includes(d.figWColor) && Boolean(markFill) && conOf(d.figWColor, markFill) >= 4.5 - 1e-9, `${info.id} words on the chosen mark take a colour that holds there`, `${d.figWColor} on ${markFill}`);
      }
      const secK = f.section;
      const ownSec = secK?.title?.from === 'read' || (look.frame.slides?.panels ?? []).some((p) => p.kind === 'section');
      const drawNum = Boolean(secK?.number) || !ownSec;
      if (drawNum) {
        ok(d.secNo && d.secNo.display !== 'none' && d.secNo.w > 0 && d.secNo.h > 0 && d.secNo.text, `${info.id} section page draws our chapter number`, JSON.stringify(d.secNo));
        if (secK?.number) {
          ok(d.secNo.color === resolveHex(look, secK.number.color.value), `${info.id} section chapter number takes their read colour`, `${d.secNo?.color} vs ${resolveHex(look, secK.number.color.value)}`);
          const [bx, by, bw, bh] = secK.number.box.box;
          ok(d.secNo && Math.abs(d.secNo.x - bx) <= 2 && Math.abs(d.secNo.y - by) <= 2 && Math.abs(d.secNo.w - bw) <= 2 && Math.abs(d.secNo.h - bh) <= 2, `${info.id} section chapter number stands in their box`, JSON.stringify(d.secNo));
        }
      } else {
        ok(d.secNo && d.secNo.display === 'none', `${info.id} section page of theirs with no number draws no chapter number`, JSON.stringify(d.secNo));
      }
      const noteDeck = path.join(tmp, `${info.id}-note.html`);
      const br = cli(['deck', 'build', noteSlides, '--lang', 'en-US', '--template', info.template, '--out', noteDeck]);
      const expectedNote = 'Not drawn in this look: "1" (this look does not draw the section number).';
      const countOcc = (s) => String(s || '').split(expectedNote).length - 1;
      ok(br.status === 0, `${info.id} builds a deck with a section page`, br.out.split('\n').slice(0, 2).join(' | '));
      if (drawNum) ok(countOcc(br.out) === 0 && countOcc(info.sampleCheck) === 0, `${info.id} drawn section number leaves no not-drawn note in build or check`, JSON.stringify([countOcc(br.out), countOcc(info.sampleCheck)]));
      else ok(countOcc(br.out) === 1 && countOcc(info.sampleCheck) === 1, `${info.id} hidden section number is noted once for the deck in build and check`, JSON.stringify([br.out.split('\n').filter((l) => l.includes('Not drawn')).slice(0, 2), info.sampleCheck.split('\n').filter((l) => l.includes('Not drawn')).slice(0, 2)]));
      const faceFirst = (role) => firstFam(m.stacks[role]?.value ?? '');
      const lab = f.cover.labelAbove;
      if (lab) {
        const exp = faceFirst(lab.face?.value ?? m.parts.label.face.value);
        ok(d.labAbove && firstFam(d.labAbove.ff) === exp && d.labAbove.color === resolveHex(look, lab.color.value) && (lab.caps.value ? d.labAbove.tt === 'uppercase' : d.labAbove.tt !== 'uppercase' && d.labAbove.tt !== 'capitalize'), `${info.id} cover label above the title takes the measured face, colour and capitals`, JSON.stringify(d.labAbove));
        const em = parseFloat(String(lab.tracking.value)); if (Number.isFinite(em) && d.labAbove) ok(Math.abs(d.labAbove.ls - em * d.labAbove.fs) <= 0.6, `${info.id} cover label above the title takes the measured spacing`, `${d.labAbove.ls} px vs ${em}em`);
      }
      const clab = f.content.labelAbove;
      if (clab) {
        const exp = faceFirst(clab.face?.value ?? m.parts.label.face.value);
        ok(d.kicker && firstFam(d.kicker.ff) === exp && d.kicker.color === resolveHex(look, clab.color.value) && (clab.caps.value ? d.kicker.tt === 'uppercase' : d.kicker.tt !== 'uppercase'), `${info.id} content label above the title takes the measured face, colour and capitals`, JSON.stringify(d.kicker));
        const em = parseFloat(String(clab.tracking.value)); if (Number.isFinite(em) && d.kicker) ok(Math.abs(d.kicker.ls - em * d.kicker.fs) <= 0.6, `${info.id} content label above the title takes the measured spacing`, `${d.kicker.ls} px vs ${em}em`);
      }
      for (const kind of ['cover', 'content', 'section', 'dark', 'closing']) {
        const ps = f[kind]?.pageStyle;
        const got = d.pnos.filter((x) => x.kind === kind).map((x) => x.ff);
        if (!got.length) continue;
        const role = ps?.face?.value ?? 'sans';
        const exp = faceFirst(role);
        if (ps?.face) ok(got.some((ff) => firstFam(ff) === exp), `${info.id} ${kind} page number takes the face their file has (${role})`, JSON.stringify(got));
      }
      ok(d.talks.length > 0, `${info.id} sample deck has a chapter line`);
      for (const t of d.talks) {
        ok(t.spans.every((sp) => sp.bg === t.colour && (sp.shown ? parseFloat(sp.op) === 1 : Math.abs(parseFloat(sp.op) - 0.3) < 0.02)), `${info.id} chapter line bars take the words' colour, unshown more transparent, shown in full`, JSON.stringify(t));
      }
      ok(d.talks.some((t) => t.spans.some((sp) => sp.shown)), `${info.id} sample deck shows a chapter line with its shown part`);
      const emRead = m.parts.emphasis?.color && ['read', 'measured'].includes(m.parts.emphasis.color.from) ? resolveHex(look, m.parts.emphasis.color.value) : null;
      for (const [kind, v] of Object.entries(d.vars)) {
        if (f[kind]?.dark?.value) {
          const exp = emRead && v.bg && conOf(emRead, v.bg) >= 4.5 - 1e-9 ? emRead : v.fg;
          ok(v.em === exp, `${info.id} ${kind} emphasis on the dark ground takes the title's colour there`, JSON.stringify({ em: v.em, fg: v.fg, expected: exp }));
        }
      }
      const allowed = new Set();
      for (const v of Object.values(m.colors ?? {})) { const h = hexOf(v?.value); if (h) allowed.add(h); }
      for (const v of Object.values(m.theme?.slots ?? {})) { const h = hexOf(v?.value); if (h) allowed.add(h); }
      for (const c of m.theme?.custom ?? []) { const h = hexOf(c?.value?.value); if (h) allowed.add(h); }
      const mixHex = (toward, ground, share) => '#' + [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(toward.slice(i, i + 2), 16) * share + parseInt(ground.slice(i, i + 2), 16) * (1 - share)))).toString(16).padStart(2, '0').toUpperCase()).join('');
      const baseAllowed = [...allowed];
      for (const h of baseAllowed) for (let k = 1; k < 20; k++) { allowed.add(mixHex('#FFFFFF', h, k / 20)); allowed.add(mixHex('#000000', h, k / 20)); }
      const outside = d.drawn.filter((c) => !allowed.has(c));
      ok(outside.length === 0, `${info.id} no drawn slide colour outside their colours, tints and named neutrals`, JSON.stringify(outside.slice(0, 8)));
      if (info.id === 'lumaquill') {
        const slides = path.join(tmp, 'lum-closing-slides.html');
        fs.writeFileSync(slides, '<section class="slide" data-slide-id="cover" data-chapter="The decision" data-ground="paper" aria-label="A short cover"><div class="stage"><div class="cover"><h1>A short cover</h1><p class="lede">One line.</p></div></div></section>\n'
          + '<section class="slide" data-slide-id="close" data-chapter="The decision" aria-label="We report in October"><div class="stage"><div class="statement"><h1>We report to the <em>trustees</em> in October</h1><p class="lede">Two people at the desk.</p></div></div></section>\n', 'utf8');
        const deck = path.join(tmp, 'lum-closing-deck.html');
        must(['deck', 'build', slides, '--lang', 'en-US', '--template', info.template, '--out', deck]);
        await page.goto('file://' + path.resolve(deck) + '?shot=2');
        await page.evaluate(() => window.deck?.ready); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(120);
        const em = await page.evaluate(() => {
          const s = document.querySelector('.slide.active'), h1 = s.querySelector('.statement h1'), e = h1?.querySelector('em');
          const hx = (c) => { const m = String(c || '').match(/[\d.]+/g); return m ? '#' + [0, 1, 2].map((i) => Math.round(Number(m[i])).toString(16).padStart(2, '0')).join('').toUpperCase() : null; };
          return { h1: h1 ? hx(getComputedStyle(h1).color) : null, em: e ? hx(getComputedStyle(e).color) : null, bg: hx(getComputedStyle(s).backgroundColor) };
        });
        ok(em.h1 && em.em && em.h1 === em.em, 'lumaquill closing title and its emphasis words are one colour (the title Bone, not a second white)', JSON.stringify(em));
      }
      // Lumaquill's closing title and emphasis words are one colour; Brimmel's tagline is centred, its facts and card inset hold.
      if (info.id === 'brimmel') {
        const talk = path.join(OUT, 'brimmel', 'decks', 'brimmel-en-US-talk.html');
        await page.goto('file://' + path.resolve(talk) + '?shot=1');
        await page.evaluate(() => window.deck?.ready); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(120);
        const cov = await page.evaluate(() => {
          const s = document.querySelector('.slide.active');
          const fixed = s.querySelector('.tpl-fixed-cover-0'), meta = s.querySelector('.cover>.meta');
          let tag = null;
          if (fixed && fixed.textContent.trim()) {
            const b = fixed.getBoundingClientRect(), cs = getComputedStyle(fixed);
            const r = document.createRange(); r.selectNodeContents(fixed); const t = r.getBoundingClientRect();
            tag = { just: cs.justifyContent, textAlign: cs.textAlign, cx: t.left + t.width / 2, mid: b.left + b.width / 2, text: fixed.textContent.trim() };
          }
          const mR = meta && getComputedStyle(meta).display !== 'none' ? (() => { const b = meta.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; })() : null;
          return { tag, meta: mR };
        });
        ok(cov.tag && cov.tag.just === 'center' && cov.tag.textAlign === 'center' && Math.abs(cov.tag.cx - cov.tag.mid) <= 1.5, 'Brimmel tagline keeps the centre their file gives it', JSON.stringify(cov.tag));
        ok(cov.meta && cov.meta.x >= 80 && cov.meta.y >= 55 && cov.meta.x + cov.meta.w <= 675 && cov.meta.y + cov.meta.h <= 200 && cov.meta.w >= 280, 'Brimmel cover facts stand in the free orange area above the title', JSON.stringify(cov.meta));
        const tc = cli(['template', 'check', info.template]);
        ok(!/no free place/.test(tc.out), 'Brimmel template check finds a free place for the cover facts', tc.out.split('\n').slice(0, 2).join(' | '));
        await page.goto('file://' + path.resolve(talk) + '?shot=2');
        await page.evaluate(() => window.deck?.ready); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(120);
        const card = await page.evaluate(() => {
          const s = document.querySelector('.slide.active'), sr = s.getBoundingClientRect(), k = sr.width / 1440;
          const st = s.querySelector('.stage').getBoundingClientRect();
          const cx = (st.left + st.right) / 2, cy = (st.top + st.bottom) / 2;
          let hit = null;
          for (const sh of s.querySelectorAll(':scope>.tpl-shape')) { const b = sh.getBoundingClientRect(); if (cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom) hit = b; }
          if (!hit) return null;
          return { left: (st.left - hit.left) / k, right: (hit.right - st.right) / k };
        });
        const cardBox = (f.content.shapes ?? []).map((sh) => sh.rect.box).find((b) => b[0] <= f.content.body.box[0] && b[1] <= f.content.body.box[1] && b[0] + b[2] >= f.content.body.box[0] + f.content.body.box[2] && b[1] + b[3] >= f.content.body.box[1] + f.content.body.box[3]);
        const ownL = cardBox ? f.content.body.box[0] - cardBox[0] : 40, ownR = cardBox ? cardBox[0] + cardBox[2] - (f.content.body.box[0] + f.content.body.box[2]) : 40;
        ok(card && card.left >= 40 - 0.5 && card.right >= 40 - 0.5 && Math.abs(card.left - Math.max(40, ownL)) <= 1.5 && Math.abs(card.right - Math.max(40, ownR)) <= 1.5, 'Brimmel content keeps the company inset to the card edges (at least 40 px)', JSON.stringify({ card, own: [ownL, ownR] }));
      }
    }
  } finally { await browser.close(); }
  console.log('\nFaith proof: title weight, corners, table, label face, page face, chosen mark, colours, tagline and card inset');
  console.log(`faith proof: ${checks - fail.length} of ${checks} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}`);
  if (fail.length) failures.push('faith proof');
}
// Lumaquill's slides shown on page 6 of its guide: every slide kind dark, the document page light, the footer words
// and logo place of the slides, the title weight of the slides, and no word under our contrast standard on the dark slides.
async function lumaquillSlidesProof() {
  const info = lookInfos.find((i) => i.id === 'lumaquill');
  if (!info) return;
  const tmp = path.join(OUT, 'lumaquill-slides'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  const browser = await pw.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  const fail = [];
  let checks = 0;
  const ok = (cond, label, extra) => { checks++; if (!cond) fail.push(label + (extra !== undefined ? ` (${extra})` : '')); };
  try {
    for (const lang of ['en-US', 'zh-CN']) {
      const ex = path.join(tmp, `ex-${lang}`);
      must(['example', 'talk', '--lang', lang, '--out', ex]);
      const secTitle = lang === 'zh-CN' ? '今天发生了什么' : 'What happens today';
      const secHtml = `<section class="slide" data-slide-id="part" data-chapter="The problem" data-ground="mist" aria-label="${secTitle}">\n<div class="stage"><div class="section"><span class="no">01</span><h1>${secTitle}</h1></div></div>\n</section>\n\n`;
      const srcSlides = fs.readFileSync(path.join(ex, 'slides.html'), 'utf8');
      const withSec = srcSlides.replace(/(<section class="slide" data-slide-id="reason")/, (m) => `${secHtml}${m}`);
      const slidesPath = path.join(tmp, `lum-${lang}-slides.html`);
      fs.writeFileSync(slidesPath, withSec, 'utf8');
      const deck = path.join(tmp, `lum-${lang}-deck.html`);
      must(['deck', 'build', slidesPath, '--doc', path.join(ex, 'article.md'), '--lang', lang, '--template', info.template, '--out', deck]);
      const r = cli(['deck', 'check', deck]);
      const c = countOf(r.out);
      ok(r.status === 0 && c && c.flagged === 0 && c.pass > 0, `lumaquill ${lang} deck passes deck check`, r.out.trim().split('\n').filter((l) => /flagged|All \d+ pass|^\s+\d+/.test(l)).slice(0, 4).join(' | '));
      ok(!/^\s+\d+\s+\S+\s+Contrast:/m.test(r.out), `lumaquill ${lang} has no Contrast flag on the dark slides, figures included`, r.out.split('\n').filter((l) => /Contrast:/.test(l)).slice(0, 3).join(' | '));
      await page.goto('file://' + path.resolve(deck) + '?shot=1');
      await page.evaluate(() => window.deck?.ready);
      const total = await page.evaluate(() => document.querySelectorAll('#stage .slide').length);
      const d = { grounds: [], docGround: '', docInk: '', labelText: '', labelColour: '', coverLabelColour: '', contentLogo: null, coverLogo: null, edge: null, weights: [] };
      const kindOf = (s) => s.getAttribute('data-zz-kind') === 'closing' ? 'closing' : s.querySelector('.cover') ? 'cover' : s.querySelector('.section') ? 'section' : s.getAttribute('data-ground') === 'night' ? 'dark' : s.querySelector('.statement') && !s.querySelector('.head') ? 'dark' : 'content';
      const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, bg: getComputedStyle(e).backgroundColor }; };
      for (let i = 1; i <= total; i++) {
        await page.goto('file://' + path.resolve(deck) + '?shot=' + i);
        await page.evaluate(() => window.deck?.ready);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(60);
        const step = await page.evaluate(() => {
          const s = document.querySelector('#stage .slide.active'); if (!s) return null;
          const kindOf = (x) => x.getAttribute('data-zz-kind') === 'closing' ? 'closing' : x.querySelector('.cover') ? 'cover' : x.querySelector('.section') ? 'section' : x.getAttribute('data-ground') === 'night' ? 'dark' : x.querySelector('.statement') && !x.querySelector('.head') ? 'dark' : 'content';
          const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, bg: getComputedStyle(e).backgroundColor }; };
          const root = getComputedStyle(document.documentElement);
          const lbl = s.querySelector('.tpl-label');
          const head = s.querySelector('.head h2'), cov = s.querySelector('.cover>h1'), sec = s.querySelector('.section h1');
          return {
            kind: kindOf(s), bg: getComputedStyle(s).backgroundColor, docGround: root.getPropertyValue('--doc-ground').trim(), docInk: root.getPropertyValue('--doc-ink').trim(),
            labelText: lbl?.textContent.trim() ?? '', labelColour: lbl ? getComputedStyle(lbl).color : '',
            contentLogo: R(s.querySelector('.tpl-logo')), coverLogo: R(s.querySelector('.tpl-logo')), edge: R(s.querySelector('.tpl-shape')),
            weights: [head, cov, sec].filter(Boolean).map((e) => getComputedStyle(e).fontWeight),
          };
        });
        if (!step) continue;
        d.grounds.push([step.kind, step.bg]);
        if (step.docGround) d.docGround = step.docGround;
        if (step.docInk) d.docInk = step.docInk;
        if (step.kind === 'cover' && step.labelText) { d.labelText = step.labelText; d.coverLabelColour = step.labelColour; d.coverLogo = step.coverLogo; d.edge = step.edge; }
        if (step.kind === 'cover') {
          const pn = await page.evaluate(() => { const s = document.querySelector('#stage .slide.active'); const no = s?.querySelector(':scope>.foot .no'); if (!no) return null; const cs = getComputedStyle(no), b = no.getBoundingClientRect(); return { text: no.textContent.trim(), vis: cs.visibility, disp: cs.display, w: b.width, h: b.height, x: b.x, y: b.y }; });
          d.coverNo = pn;
        }
        if (step.kind === 'content') { d.contentLogo = step.contentLogo; if (!d.labelColour && step.labelColour) d.labelColour = step.labelColour; if (!d.labelText && step.labelText) d.labelText = step.labelText; }
        d.weights.push(...step.weights);
      }
      ok(d.grounds.length > 0 && d.grounds.every(([k, bg]) => bg === 'rgb(11, 31, 30)'), `lumaquill ${lang} every slide kind is dark (Deep Ink)`, JSON.stringify([...new Set(d.grounds.map((x) => x.join('=')))]));
      ok(d.grounds.some(([k]) => k === 'content') && d.grounds.some(([k]) => k === 'section'), `lumaquill ${lang} content and section slides are present`, JSON.stringify(d.grounds.map((x) => x[0])));
      ok(d.docGround.toUpperCase() === '#F3EEE3' && d.docInk.toUpperCase() === '#0B1F1E', `lumaquill ${lang} document page keeps the guide's light ground and dark ink`, JSON.stringify([d.docGround, d.docInk]));
      ok(d.labelText === 'LUMAQUILL · INTERNAL · lumaquill.example.com', `lumaquill ${lang} footer words are the slides' words`, d.labelText);
      ok(d.labelColour === 'rgb(94, 114, 112)' && d.coverLabelColour === 'rgb(94, 114, 112)', `lumaquill ${lang} footer words take the slides' Slate`, JSON.stringify([d.labelColour, d.coverLabelColour]));
      ok(d.contentLogo && d.contentLogo.x > 1150 && d.contentLogo.y > 700 && d.contentLogo.w > 60 && d.contentLogo.h > 20 && d.contentLogo.h < 60, `lumaquill ${lang} content logo stands bottom right on the slides`, JSON.stringify(d.contentLogo));
      ok(d.coverLogo && d.coverLogo.x < 120 && d.coverLogo.y < 120 && d.coverLogo.h > 50, `lumaquill ${lang} cover logo stands top left on the slides`, JSON.stringify(d.coverLogo));
      ok(d.edge && d.edge.x === 0 && d.edge.w < 20 && d.edge.h > 700 && d.edge.bg === 'rgb(255, 176, 32)', `lumaquill ${lang} cover keeps the amber edge bar`, JSON.stringify(d.edge));
      ok(d.weights.every((w) => w === '500'), `lumaquill ${lang} slide titles take the file's weight 500`, JSON.stringify(d.weights));
      ok(d.coverNo && d.coverNo.text === '01' && d.coverNo.vis === 'visible' && d.coverNo.disp !== 'none' && d.coverNo.w > 8 && d.coverNo.h > 8 && d.coverNo.x > 1200 && d.coverNo.y > 700, `lumaquill ${lang} cover draws its page number bottom right`, JSON.stringify(d.coverNo));
      const coverNo = await page.evaluate(() => { const s = document.querySelector('#stage .slide.active'); const no = s?.querySelector(':scope>.foot .no'); if (!no) return null; const cs = getComputedStyle(no), b = no.getBoundingClientRect(); return { text: no.textContent.trim(), vis: cs.visibility, disp: cs.display, op: cs.opacity, w: b.width, h: b.height, x: b.x, y: b.y, ff: cs.fontFamily }; });
      // The last shot of the loop is a content page; read the cover page number separately below.
      void coverNo;
    }
  } finally { await browser.close(); }
  console.log('\nLumaquill slides: dark slide kinds, a light document page, the slides\' footer, logo and title weight');
  console.log(`lumaquill slides proof: ${checks - fail.length} of ${checks} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}`);
  if (fail.length) failures.push('lumaquill slides proof');
}
// A cover with eyebrow words, a two-line title, a two-line lede and the chapter row passes deck check in every look:
// its title and lede are drawn with a box, a display and a colour, its label is drawn where the look draws it or named
// by the check where their logo replaces it, and its lede keeps clear of the chapter row, footer words and logo.
// A cover whose label is pushed onto the logo or off the slide is still flagged by name.
async function eyebrowCoverProof() {
  if (!lookInfos.length) return;
  const tmp = path.join(OUT, 'eyebrow'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  const shotsDir = path.join(OUT, 'shots'); fs.mkdirSync(shotsDir, { recursive: true });
  const fail = [];
  let checks = 0;
  const ok = (cond, label, extra) => { checks++; if (!cond) fail.push(label + (extra !== undefined ? ` (${extra})` : '')); };
  const decks = {}, checkOut = {};
  for (const info of lookInfos) {
    for (const lang of ['en-US', 'zh-CN']) {
      const slides = path.join(tmp, `eyebrow-${info.id}-${lang}.html`);
      fs.writeFileSync(slides, eyebrowCoverSlides(lang), 'utf8');
      const deck = path.join(tmp, `eyebrow-${info.id}-${lang}-deck.html`);
      must(['deck', 'build', slides, '--lang', lang, '--template', info.template, '--out', deck]);
      decks[`${info.id}|${lang}`] = deck;
      const r = cli(['deck', 'check', deck]);
      checkOut[`${info.id}|${lang}`] = r.out;
      const c = countOf(r.out);
      ok(r.status === 0 && c && c.flagged === 0 && c.pass > 0, `${info.id} ${lang} eyebrow cover with two-line title, two-line lede and chapter row passes deck check`,
        r.out.trim().split('\n').filter((l) => /flagged|All \d+ pass|^\s+\d+/.test(l)).slice(0, 4).join(' | '));
      if (info.id === 'lumaquill') {
        ok(!/^\s+\d+\s+\S+\s+Fit:\s*Text leaves its box:/m.test(r.out), 'lumaquill cover label above the stage is not flagged as leaving its box', r.out.split('\n').filter((l) => /Fit:|Overlap:/.test(l)).slice(0, 3).join(' | '));
      }
    }
  }
  // The same cover with a title of four lines and its label pushed onto the logo or off the slide stays flagged by name.
  for (const lang of ['en-US', 'zh-CN']) {
    const info = lookInfos.find((i) => i.id === 'lumaquill');
    if (!info) break;
    const slides = path.join(tmp, `eyebrow-long-${lang}.html`);
    fs.writeFileSync(slides, eyebrowCoverSlides(lang, { longTitle: true }), 'utf8');
    const deck = path.join(tmp, `eyebrow-long-${lang}-deck.html`);
    must(['deck', 'build', slides, '--lang', lang, '--template', info.template, '--out', deck]);
    fs.writeFileSync(deck, fs.readFileSync(deck, 'utf8').replace('</head>', '<style>.cover>.tpl-label-above{margin-bottom:330px!important}</style></head>'), 'utf8');
    const r = cli(['deck', 'check', deck]);
    const c = countOf(r.out);
    const word = lang === 'zh-CN' ? '客户服务' : 'Customer Support';
    const labelLine = `Fit: The cover label does not fit its box: "${word}". Cut words.`;
    ok(c && c.flagged > 0 && r.out.includes(labelLine), `lumaquill ${lang} cover with a four-line title and its label pushed onto the logo is still flagged by name`,
      r.out.split('\n').filter((l) => /Fit:|Title:|Overlap:/.test(l)).slice(0, 4).join(' | '));
  }
  const browser = await pw.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
    for (const info of lookInfos) {
      for (const lang of ['en-US', 'zh-CN']) {
        const key = `${info.id}|${lang}`, deck = decks[key];
        await page.goto('file://' + path.resolve(deck) + '?shot=1');
        await page.evaluate(() => window.deck?.ready);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(lang === 'en-US' ? 140 : 80);
        const v = await page.evaluate(() => {
          const s = document.querySelector('#stage .slide.active') || document.querySelector('.slide');
          const info = (sel) => { const el = s.querySelector(sel); if (!el) return null; const cs = getComputedStyle(el), b = el.getBoundingClientRect(); return { display: cs.display, visibility: cs.visibility, opacity: +cs.opacity, color: cs.color, fontSize: parseFloat(cs.fontSize), x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom, text: (el.innerText || el.textContent).replace(/\s+/g, ' ').trim() }; };
          return { title: info('.cover>h1'), lede: info('.cover>.lede'), labelAbove: info('.cover>.tpl-label-above'), eyebrow: info('.cover>.eyebrow'), footLabel: info(':scope>.tpl-label'), talk: info(':scope>.talk'), logo: info(':scope>.tpl-logo-cover-0') };
        });
        const vis = (r) => !!r && r.display !== 'none' && r.visibility === 'visible' && r.opacity > 0.9 && r.w > 10 && r.h > 8 && r.x >= -0.5 && r.y >= -0.5 && r.right <= 1440.5 && r.bottom <= 810.5;
        const opaque = (c) => /^rgb\(/.test(c);
        const ex = lang === 'zh-CN'
          ? { label: '客户服务', title: ['让一位 AI agent', '先接一线工单'], lede: ['六周试点', '由一支团队在前线接单'] }
          : { label: 'Customer Support', title: ['Let an AI agent', 'answer first'], lede: ['A six-week pilot', 'on the front line'] };
        ok(vis(v.title) && ex.title.every((t) => v.title.text.includes(t)) && opaque(v.title.color), `${info.id} ${lang} eyebrow cover draws its title visibly with its colour`, JSON.stringify(v.title));
        ok(vis(v.lede) && ex.lede.every((t) => v.lede.text.includes(t)) && opaque(v.lede.color), `${info.id} ${lang} eyebrow cover draws its lede visibly with its colour`, JSON.stringify(v.lede));
        ok([28, 24, 18].includes(Math.round(v.lede.fontSize)), `${info.id} ${lang} eyebrow cover lede stands at a step of the list`, v.lede.fontSize);
        ok(v.title && v.lede && v.lede.y + 0.5 >= v.title.y + v.title.h, `${info.id} ${lang} eyebrow cover lede stands under the title`, v.title && v.lede ? `${(v.lede.y - (v.title.y + v.title.h)).toFixed(1)}` : '');
        const shown = vis(v.labelAbove) ? v.labelAbove : vis(v.eyebrow) ? v.eyebrow : null;
        if (shown) ok(shown.text.toLowerCase().includes(ex.label.toLowerCase()) && opaque(shown.color), `${info.id} ${lang} eyebrow cover draws its label visibly in its colour`, JSON.stringify(shown));
        else ok(new RegExp(`Not drawn in this look: "${ex.label}" \\(the logo stands in its place\\)`).test(checkOut[key] || ''), `${info.id} ${lang} eyebrow cover label hidden by their logo is named by deck check`, (checkOut[key] || '').split('\n').filter((l) => l.includes('Not drawn')).join(' | '));
        if (v.labelAbove && vis(v.labelAbove)) ok(v.labelAbove.bottom <= v.title.y + 2, `${info.id} ${lang} eyebrow cover label above the title stands above it`, `${(v.labelAbove.bottom - v.title.y).toFixed(1)}`);
        if (v.footLabel) ok(vis(v.footLabel) && opaque(v.footLabel.color), `${info.id} ${lang} eyebrow cover footer words are drawn with their colour`, JSON.stringify(v.footLabel));
        if (v.talk && vis(v.talk)) ok(v.talk.y - v.lede.bottom >= 23.5, `${info.id} ${lang} eyebrow cover lede keeps 24 px clear of the chapter row`, `${(v.talk.y - v.lede.bottom).toFixed(1)} px`);
        if (v.footLabel && vis(v.footLabel)) ok(v.footLabel.y - v.lede.bottom >= 23.5, `${info.id} ${lang} eyebrow cover lede keeps 24 px clear of the footer words`, `${(v.footLabel.y - v.lede.bottom).toFixed(1)} px`);
        if (v.logo && vis(v.logo)) {
          const d = Math.hypot(Math.max(0, v.lede.x - v.logo.right, v.logo.x - v.lede.right), Math.max(0, v.lede.y - v.logo.bottom, v.logo.y - v.lede.bottom));
          ok(d >= 11.5, `${info.id} ${lang} eyebrow cover lede keeps 12 px clear of their logo`, `${d.toFixed(1)} px`);
        }
        ok(!/^\s+01\s+cover\s+Contrast:/m.test(checkOut[key] || ''), `${info.id} ${lang} eyebrow cover words hold contrast against the ground`, (checkOut[key] || '').split('\n').filter((l) => /Contrast:/.test(l)).slice(0, 2).join(' | '));
        if (lang === 'en-US') await page.screenshot({ path: path.join(shotsDir, `eyebrow-${info.id}.png`) });
      }
    }
    const sheet = await browser.newPage({ viewport: { width: 1900, height: 1000 } });
    const img = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
    const cells = lookInfos.map((info) => `<figure><img src="${img(path.join(shotsDir, `eyebrow-${info.id}.png`))}"><figcaption>${esc(info.id)} · cover with eyebrow words</figcaption></figure>`).join('');
    await sheet.setContent(`<style>body{margin:0;background:#6f7177;color:#fff;font:500 20px/1.3 system-ui,sans-serif;padding:16px}.row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}figure{margin:0}img{width:100%;display:block;border-radius:10px}figcaption{padding:7px 2px 14px}</style><section class="row">${cells}</section>`, { waitUntil: 'load' });
    await sheet.screenshot({ path: path.join(shotsDir, 'eyebrow-covers.png'), fullPage: true });
  } finally { await browser.close(); }
  console.log('\nEyebrow covers: title, lede and label drawn or named, clear of the chapter row, footer words and logo; a pushed label is still flagged');
  console.log(`eyebrow cover proof: ${checks - fail.length} of ${checks} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}; sheet ${path.join(shotsDir, 'eyebrow-covers.png')}`);
  if (fail.length) failures.push('eyebrow cover proof');
}

// A quoted word in any finding keeps the words a person can search for: a line break counts as one space, or none
// between two Chinese characters, on a cover and on a content slide alike.
async function quoteProof() {
  if (!lookInfos.length) return;
  const info = lookInfos.find((i) => i.id === 'lumaquill');
  if (!info) return;
  const tmp = path.join(OUT, 'quote'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  const fail = [];
  let checks = 0;
  const ok = (cond, label, extra) => { checks++; if (!cond) fail.push(label + (extra !== undefined ? ` (${extra})` : '')); };
  for (const lang of ['en-US', 'zh-CN']) {
    const en = lang === 'en-US';
    const coverJoined = en ? 'Let an AI agent answer first' : '让一位 AI agent 先接一线工单';
    const coverOld = en ? 'Let anAI agentanswerfirst' : '让一位AI agent先接一线工单';
    const content = en ? 'First line<br>second line' : '第一行<br>第二行';
    const contentJoined = en ? 'First line second line' : '第一行第二行';
    const contentOld = en ? 'First linesecond line' : '第一行第二行';
    const inlineWords = en ? 'Alpha<em>Beta</em>' : '第一行<br>第二行';
    const inlineShownAsOne = en ? 'AlphaBeta' : '第一行第二行';
    const spacedInline = '<p><em>Alpha</em> <em>Beta</em></p><p style="display:none">Alpha Beta</p><p><strong>Gamma</strong>\n<strong>Delta</strong></p><p style="display:none">Gamma Delta</p>';
    const src = eyebrowCoverSlides(lang, { longTitle: true }) + `\n<section class="slide" data-slide-id="s3" data-chapter="${en ? 'The trial' : '方案'}" data-ground="paper" aria-label="Content quote"><header class="head"><h2>${en ? 'A content title' : '一个内容标题'}</h2></header><div class="stage"><div class="copy"><p>${inlineWords}</p><p style="display:none">${inlineWords}</p>${spacedInline}<p style="font-size:12px;color:#888888;position:absolute;left:1450px;top:120px">${content}</p><p>${en ? 'One.' : '一张图说明一件事。'}</p></div></div></section>\n`;
    const slides = path.join(tmp, `quote-${lang}.html`);
    fs.writeFileSync(slides, src, 'utf8');
    const deck = path.join(tmp, `quote-${lang}-deck.html`);
    must(['deck', 'build', slides, '--lang', lang, '--template', info.template, '--out', deck]);
    fs.writeFileSync(deck, fs.readFileSync(deck, 'utf8').replace('</head>', '<style>.cover>.tpl-label-above{margin-bottom:330px!important}</style></head>'), 'utf8');
    const r = cli(['deck', 'check', deck]);
    const lines = r.out.split('\n').filter((l) => /Fit:|Size:/.test(l)).slice(0, 8).join(' | ');
    ok(r.out.includes(`Fit: The cover title does not fit its box: "${coverJoined}". Cut words.`), `${lang} quoted cover title joins its line breaks`, lines);
    ok(r.out.includes(`Fit: Text leaves its box: "${coverJoined}".`), `${lang} quoted cover title stays joined in the generic finding`, lines);
    ok(r.out.includes(`Fit: Text leaves its box: "${contentJoined}".`), `${lang} quoted content words join their line breaks`, lines);
    ok(r.out.includes(`Size: Text is under 18: "${contentJoined}".`), `${lang} quoted small words join their line breaks`, lines);
    ok(!r.out.includes(coverOld) && (!en || !r.out.includes(contentOld)), `${lang} quoted words have no run-together form`, lines);
    ok(!r.out.includes(`Not drawn in this look: "${inlineShownAsOne}"`), `${lang} hidden words also shown with inline markup are not reported as not drawn`, r.out.split('\n').filter((l) => l.includes('Not drawn')).slice(0, 4).join(' | '));
    ok(!r.out.includes('Not drawn in this look: "Alpha Beta"'), `${lang} whitespace between italic inline words keeps them drawn`, r.out.split('\n').filter((l) => l.includes('Not drawn')).slice(0, 4).join(' | '));
    ok(!r.out.includes('Not drawn in this look: "Gamma Delta"'), `${lang} a newline between bold inline words keeps them drawn`, r.out.split('\n').filter((l) => l.includes('Not drawn')).slice(0, 4).join(' | '));
  }
  console.log('\nQuoted words: a line break in a finding is one space, or none between two Chinese characters');
  console.log(`quoted words proof: ${checks - fail.length} of ${checks} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}`);
  if (fail.length) failures.push('quoted words proof');
}

// With a title of 200 characters and a lede of 300, every look draws the words at the smallest step and `deck check`
// flags each slide by name with the first words and what to do; a sheet shows the overfull slides of the six looks.
async function overfullProof() {
  if (!lookInfos.length) return;
  const tmp = path.join(OUT, 'overfull'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  const shotsDir = path.join(OUT, 'shots'); fs.mkdirSync(shotsDir, { recursive: true });
  const fail = [];
  let checks = 0;
  const ok = (cond, label, extra) => { checks++; if (!cond) fail.push(label + (extra !== undefined ? ` (${extra})` : '')); };
  const decks = {}, numberNamed = {};
  const want = [
    ['cover', /Fit: The cover title does not fit its box: "M{6} M{6}/, 'cover title'],
    ['cover', /Fit: The cover subtitle does not fit its box: "N{6} N{6}/, 'cover subtitle'],
    ['content', /Fit: The slide title does not fit its box: "M{6} M{6}/, 'slide title'],
    ['statement', /Fit: The statement title does not fit its box: "M{6} M{6}/, 'statement title'],
    ['statement', /Fit: The statement subtitle does not fit its box: "N{6} N{6}/, 'statement subtitle'],
    ['section', /Fit: The section opener does not fit its box: "M{6} M{6}/, 'section number and title'],
    ['close', /Fit: The closing title does not fit its box: "M{6} M{6}/, 'closing title'],
    ['close', /Fit: The closing subtitle does not fit its box: "N{6} N{6}/, 'closing subtitle'],
  ];
  for (const info of lookInfos) {
    for (const lang of ['en-US', 'zh-CN']) {
      const slides = path.join(tmp, `overfull-${info.id}-${lang}.html`);
      fs.writeFileSync(slides, overfullSlides(lang), 'utf8');
      const deck = path.join(tmp, `overfull-${info.id}-${lang}-deck.html`);
      must(['deck', 'build', slides, '--lang', lang, '--template', info.template, '--out', deck]);
      decks[`${info.id}|${lang}`] = deck;
      const r = cli(['deck', 'check', deck]);
      const c = countOf(r.out);
      ok(c && c.flagged === 5 && c.pass === 0, `${info.id} ${lang} overfull title and lede flags all five slides`,
        r.out.trim().split('\n').filter((l) => /flagged|All \d+ pass|does not fit its box/.test(l)).slice(0, 8).join(' | '));
      const lines = r.out.split('\n');
      numberNamed[`${info.id}|${lang}`] = /Not drawn in this look: "02" \(this look does not draw the section number\)/.test(r.out);
      for (const [id, re, what] of want) {
        const line = lines.find((l) => new RegExp(`^\\s+\\d+\\s+${id}\\s+`).test(l) && re.test(l));
        ok(!!line && /Cut words\./.test(line), `${info.id} ${lang} ${what} does not fit its box is flagged by name with what to do`, lines.filter((l) => /does not fit its box/.test(l)).slice(0, 8).join(' | '));
      }
      // The same kinds with only the subtitle long and only the title long: each Fit line names its own part with its own words.
      for (const [tag, build, wantPart] of [
        ['subtitle-only', overfullSubtitleSlides, { flagged: 3, lines: [
          ['cover', /Fit: The cover subtitle does not fit its box: "N{6} N{6}/, 'cover subtitle'],
          ['statement', /Fit: The statement subtitle does not fit its box: "N{6} N{6}/, 'statement subtitle'],
          ['close', /Fit: The closing subtitle does not fit its box: "N{6} N{6}/, 'closing subtitle'],
        ] }],
        ['title-only', overfullTitleSlides, { flagged: 5, lines: [
          ['cover', /Fit: The cover title does not fit its box: "M{6} M{6}/, 'cover title'],
          ['content', /Fit: The slide title does not fit its box: "M{6} M{6}/, 'slide title'],
          ['statement', /Fit: The statement title does not fit its box: "M{6} M{6}/, 'statement title'],
          ['section', /Fit: The section opener does not fit its box: "M{6} M{6}/, 'section opener'],
          ['close', /Fit: The closing title does not fit its box: "M{6} M{6}/, 'closing title'],
        ] }],
      ]) {
        const src = path.join(tmp, `overfull-${tag}-${info.id}-${lang}.html`);
        fs.writeFileSync(src, build(lang), 'utf8');
        const dk = path.join(tmp, `overfull-${tag}-${info.id}-${lang}-deck.html`);
        must(['deck', 'build', src, '--lang', lang, '--template', info.template, '--out', dk]);
        const r = cli(['deck', 'check', dk]);
        const c = countOf(r.out);
        ok(c && c.flagged === wantPart.flagged && c.pass === 0, `${info.id} ${lang} overfull ${tag} flags its ${wantPart.flagged} slides`,
          r.out.trim().split('\n').filter((l) => /flagged|All \d+ pass|does not fit its box/.test(l)).slice(0, 8).join(' | '));
        const lines = r.out.split('\n');
        for (const [id, re, what] of wantPart.lines) {
          const line = lines.find((l) => new RegExp(`^\\s+\\d+\\s+${id}\\s+`).test(l) && re.test(l));
          ok(!!line && /Cut words\./.test(line), `${info.id} ${lang} ${what} alone does not fit its box is flagged by name with its own words`, lines.filter((l) => /does not fit its box/.test(l)).slice(0, 8).join(' | '));
        }
        if (tag === 'subtitle-only') ok(!/does not fit its box: "Short /.test(r.out), `${info.id} ${lang} subtitle-only names no short title as what does not fit`, lines.filter((l) => /does not fit its box/.test(l)).slice(0, 6).join(' | '));
      }
      // Near the limit: a section opener about 15 lines names its title, never its number; a statement-section whose
      // short title and long subtitle only fail together names the subtitle only, never the short title.
      for (const [tag, build] of [
        ['near-section', overfullNearSectionSlides],
        ['near-statement', overfullNearStatementSlides],
      ]) {
        const src = path.join(tmp, `overfull-${tag}-${info.id}-${lang}.html`);
        fs.writeFileSync(src, build(lang), 'utf8');
        const dk = path.join(tmp, `overfull-${tag}-${info.id}-${lang}-deck.html`);
        must(['deck', 'build', src, '--lang', lang, '--template', info.template, '--out', dk]);
        const r = cli(['deck', 'check', dk]);
        const c = countOf(r.out);
        ok(c && c.flagged >= 1, `${info.id} ${lang} overfull ${tag} flags its overflowing slides`,
          r.out.trim().split('\n').filter((l) => /flagged|All \d+ pass|does not fit its box/.test(l)).slice(0, 8).join(' | '));
        const fit = new Map();
        for (const l of r.out.split('\n')) {
          const m = /^\s+\d+\s+(\S+)\s+Fit: (.*)$/.exec(l);
          if (m) fit.set(m[1], [...(fit.get(m[1]) || []), m[2]]);
        }
        if (tag === 'near-section') {
          ok(!/The section number does not fit its box/.test(r.out), `${info.id} ${lang} near-section never names the section number`,
            r.out.split('\n').filter((l) => /does not fit its box/.test(l)).slice(0, 6).join(' | '));
          let named = 0;
          for (const [id, arr] of fit) {
            const box = arr.filter((t) => /does not fit its box/.test(t));
            if (!box.length) continue;
            const opener = box.some((t) => /^The section opener does not fit its box: "title title.*Cut words\.$/.test(t));
            ok(opener && box.every((t) => /^The section opener does not fit its box: /.test(t)), `${info.id} ${lang} near-section ${id} names the section opener with its title words`, box.join(' | '));
            if (opener) named++;
          }
          ok(named >= 1, `${info.id} ${lang} near-section names the opener on its overflowing slides`, r.out.split('\n').filter((l) => /flagged|does not fit its box/.test(l)).slice(0, 8).join(' | '));
        } else {
          ok(!/does not fit its box: "Short statement"/.test(r.out) && !/The statement title does not fit its box/.test(r.out), `${info.id} ${lang} near-statement never names the short title`,
            r.out.split('\n').filter((l) => /does not fit its box/.test(l)).slice(0, 6).join(' | '));
          let named = 0;
          for (const [id, arr] of fit) {
            const box = arr.filter((t) => /does not fit its box/.test(t));
            if (!box.length) continue;
            const sub = box.some((t) => /^The statement subtitle does not fit its box: "line line line.*Cut words\.$/.test(t));
            ok(sub && box.every((t) => /^The statement subtitle does not fit its box: /.test(t)), `${info.id} ${lang} near-statement ${id} names the subtitle with its own words`, box.join(' | '));
            if (sub) named++;
          }
          ok(named >= 1, `${info.id} ${lang} near-statement names the subtitle on its overflowing slides`, r.out.split('\n').filter((l) => /flagged|does not fit its box/.test(l)).slice(0, 8).join(' | '));
        }
      }
    }
  }
  // The cover at its limit, in the six company looks and our own look: a short title with a 60-word subtitle
  // (flagged in Lumaquill and the tighter looks; a look whose cover holds it stays passing), and a long title with
  // a short subtitle (flagged in every look). The part to cut is named with its own words; the other is quoted in no Fit line.
  for (const info of [...lookInfos, { id: 'ours', template: null }]) {
    for (const lang of ['en-US', 'zh-CN']) {
      const zh = lang === 'zh-CN';
      const shortTitle = zh ? '短封面标题' : 'Short cover title';
      const shortSub = zh ? '短副标题。' : 'Short subtitle.';
      for (const [tag, build] of [['near-subtitle', coverNearSubtitleSlides], ['long-title', coverLongTitleSlides]]) {
        const src = path.join(tmp, `overfull-cover-${tag}-${info.id}-${lang}.html`);
        fs.writeFileSync(src, build(lang), 'utf8');
        const dk = path.join(tmp, `overfull-cover-${tag}-${info.id}-${lang}-deck.html`);
        const args = ['deck', 'build', src, '--lang', lang];
        if (info.template) args.push('--template', info.template);
        args.push('--out', dk);
        must(args);
        const r = cli(['deck', 'check', dk]);
        const c = countOf(r.out);
        const lines = r.out.split('\n');
        const fit = lines.filter((l) => /^\s+\d+\s+\S+\s+Fit: /.test(l));
        if (tag === 'near-subtitle') {
          const subtitleRe = zh ? /Fit: The cover subtitle does not fit its box: "示例词 示例词/ : /Fit: The cover subtitle does not fit its box: "word word word/;
          const named = fit.find((l) => subtitleRe.test(l) && /Cut words\./.test(l));
          const quotesTitle = fit.some((l) => l.includes(`"${shortTitle}"`));
          if (c && c.flagged > 0) {
            ok(c.flagged === 1 && !!named, `${info.id} ${lang} cover near subtitle names the subtitle with its own words`, fit.slice(0, 8).join(' | '));
            ok(!quotesTitle, `${info.id} ${lang} cover near subtitle quotes the short title in no Fit line`, fit.slice(0, 8).join(' | '));
          } else {
            ok(c && c.flagged === 0 && c.pass === 2, `${info.id} ${lang} cover near subtitle passes as it does today`, lines.filter((l) => /flagged|All |does not fit|leaves its box/.test(l)).slice(0, 6).join(' | '));
            ok(!quotesTitle, `${info.id} ${lang} passing cover near subtitle quotes the short title in no Fit line`, fit.slice(0, 8).join(' | '));
          }
          if (info.id === 'lumaquill') ok(c && c.flagged === 1 && !!named && !quotesTitle, `${info.id} ${lang} cover near subtitle is flagged and names the subtitle`, fit.slice(0, 8).join(' | '));
        } else {
          ok(c && c.flagged === 1 && c.pass === 1, `${info.id} ${lang} cover long title flags the cover and leaves the content page passing`, lines.filter((l) => /flagged|All |does not fit|leaves its box/.test(l)).slice(0, 6).join(' | '));
          const named = fit.find((l) => /Fit: The cover title does not fit its box: "M{6} M{6}/.test(l) && /Cut words\./.test(l));
          ok(!!named, `${info.id} ${lang} cover long title names the title with its own words`, fit.slice(0, 8).join(' | '));
          ok(!fit.some((l) => l.includes(shortSub)), `${info.id} ${lang} cover long title quotes the short subtitle in no Fit line`, fit.slice(0, 8).join(' | '));
        }
      }
    }
  }
  const browser = await pw.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
    for (const info of lookInfos) {
      for (const lang of ['en-US', 'zh-CN']) {
        const key = `${info.id}|${lang}`, deck = decks[key], isNumberNamed = numberNamed[key];
        for (const n of [1, 2, 3, 4, 5]) {
          await page.goto('file://' + path.resolve(deck) + '?shot=' + n);
          await page.evaluate(() => window.deck?.ready);
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(60);
          const v = await page.evaluate((which) => {
            const s = document.querySelector('#stage .slide.active') || document.querySelector('.slide');
            const info = (el) => { if (!el) return null; const cs = getComputedStyle(el), b = el.getBoundingClientRect(); return { display: cs.display, visibility: cs.visibility, opacity: +cs.opacity, w: b.width, h: b.height, text: (el.textContent || '').replace(/\s+/g, '') }; };
            const mS = (el) => info(el);
            if (which === 1) return { title: mS(s.querySelector('.cover>h1')), lede: mS(s.querySelector('.cover>.lede')) };
            if (which === 2) return { title: mS(s.querySelector('.head h2')) };
            if (which === 3 || which === 5) return { title: mS(s.querySelector('.statement h1')), lede: mS(s.querySelector('.statement .lede')) };
            return { title: mS(s.querySelector('.section h1')), number: mS(s.querySelector('.section .no')) };
          }, n);
          const vis = (r) => !!r && r.display !== 'none' && r.visibility === 'visible' && r.opacity > 0.9 && r.w > 5 && r.h > 5;
          const len = (r) => (r?.text || '').length;
          if (n === 1) ok(vis(v.title) && vis(v.lede) && len(v.title) === 200 && len(v.lede) === 300, `${info.id} ${lang} overfull cover draws its 200-character title and 300-character lede`, JSON.stringify([v.title, v.lede]));
          if (n === 2) ok(vis(v.title) && len(v.title) === 200, `${info.id} ${lang} overfull content draws its 200-character title`, JSON.stringify(v.title));
          if (n === 3) ok(vis(v.title) && vis(v.lede) && len(v.title) === 200 && len(v.lede) === 300, `${info.id} ${lang} overfull night statement draws its 200-character title and 300-character lede`, JSON.stringify([v.title, v.lede]));
          if (n === 4) {
            const numberOk = isNumberNamed ? (!vis(v.number) && /^02$/.test(v.number?.text || '')) : (vis(v.number) && /^02$/.test(v.number?.text || ''));
            ok(vis(v.title) && numberOk && len(v.title) === 200, `${info.id} ${lang} overfull section draws its 200-character title and its number or the check names it not drawn`, JSON.stringify([v.title, v.number]));
          }
          if (n === 5) ok(vis(v.title) && vis(v.lede) && len(v.title) === 200 && len(v.lede) === 300, `${info.id} ${lang} overfull closing draws its 200-character title and 300-character lede`, JSON.stringify([v.title, v.lede]));
          if (lang === 'en-US') await page.screenshot({ path: path.join(shotsDir, `overfull-${info.id}-${n}.png`) });
        }
      }
    }
    const sheet = await browser.newPage({ viewport: { width: 2000, height: 1200 } });
    const img = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
    const kinds = ['cover', 'content', 'night statement', 'section', 'closing'];
    const cells = kinds.map((kind, i) => `<div class="row">${lookInfos.map((info) => `<figure><img src="${img(path.join(shotsDir, `overfull-${info.id}-${i + 1}.png`))}"><figcaption>${esc(info.id)} · ${esc(kind)}</figcaption></figure>`).join('')}</div>`).join('');
    await sheet.setContent(`<style>body{margin:0;background:#6f7177;color:#fff;font:500 18px/1.3 system-ui,sans-serif;padding:16px}.row{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px;margin-bottom:12px}figure{margin:0}img{width:100%;display:block;border-radius:8px}figcaption{padding:5px 2px 0}</style>${cells}`, { waitUntil: 'load' });
    await sheet.screenshot({ path: path.join(shotsDir, 'overfull-cases.png'), fullPage: true });
  } finally { await browser.close(); }
  console.log('\nOverfull: a 200-character title and a 300-character lede stay drawn at the smallest step, flagged by name with what to do');
  console.log(`overfull proof: ${checks - fail.length} of ${checks} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}; sheet ${path.join(shotsDir, 'overfull-cases.png')}`);
  if (fail.length) failures.push('overfull proof');
}
// The tab icon: every HTML file a person gets names its own icon as a data URI, adds at most 20 KB, asks nothing
// of the network: Deck's own for our looks, the symbol cut from the logo for a learned look, a small slide without one.
async function tabIconProof() {
  if (!lookInfos.length) return;
  const tmp = path.join(OUT, 'tab-icon'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  const shotsDir = path.join(OUT, 'shots'); fs.mkdirSync(shotsDir, { recursive: true });
  const fail = [];
  let checks = 0;
  const ok = (cond, label, extra) => { checks++; if (!cond) fail.push(label + (extra !== undefined ? ` (${extra})` : '')); };
  const slides = path.join(tmp, 'slides.html');
  fs.writeFileSync(slides, `<section class="slide" data-slide-id="cover" data-chapter="Open" data-ground="paper" aria-label="cover"><div class="stage"><div class="cover"><h1>AI support proposal</h1><p class="lede">One sentence.</p></div></div></section>
<section class="slide" data-slide-id="content" data-chapter="Open" data-ground="paper" aria-label="content"><header class="head"><h2>A content title</h2></header><div class="stage"><div class="copy"><p>One sentence.</p></div></div></section>`, 'utf8');
  const iconLinks = (html) => [...html.matchAll(/<link rel="icon" href="([^"]*)">/g)].map((m) => ({ tag: m[0], href: m[1] }));
  const decodeHref = (href) => {
    const m = /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)$/.exec(href);
    return m ? { mime: m[1], bytes: Buffer.from(m[2], 'base64') } : null;
  };
  const noNetwork = (html) => !/\b(?:src|href)\s*=\s*["'](?:https?:)?\/\//i.test(html) && !/url\(\s*["']?(?:https?:)?\/\//i.test(html);
  const pngPaint = (bytes) => {
    const img = pngRgba(bytes);
    if (!img) return null;
    let x0 = img.w, x1 = -1, y0 = img.h, y1 = -1;
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (img.rgba[(y * img.w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return { img, x0, y0, x1, y1 };
  };
  const hasColour = (img, rgb, tol = 60) => {
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
      const o = (y * img.w + x) * 4;
      if (img.rgba[o + 3] < 180) continue;
      if (Math.abs(img.rgba[o] - rgb[0]) <= tol && Math.abs(img.rgba[o + 1] - rgb[1]) <= tol && Math.abs(img.rgba[o + 2] - rgb[2]) <= tol) return true;
    }
    return false;
  };
  const cornersIn = (img, x0, y0, x1, y1) => {
    const dx = Math.max(1, Math.round((x1 - x0 + 1) * 0.05)), dy = Math.max(1, Math.round((y1 - y0 + 1) * 0.05));
    const pts = [[x0 + dx, y0 + dy], [x1 - dx, y0 + dy], [x0 + dx, y1 - dy], [x1 - dx, y1 - dy]];
    return pts.every(([x, y]) => img.rgba[(y * img.w + x) * 4 + 3] > 0);
  };
  const buildDeck = (name, template, extra = []) => {
    const deck = path.join(tmp, `${name}.html`);
    const args = ['deck', 'build', slides, '--lang', 'en-US', '--out', deck, ...extra];
    if (template) args.push('--template', template);
    must(args);
    return deck;
  };
  const deckIconBytes = fs.readFileSync(path.join(ROOT, 'packages/deck/assets/deck-icon.svg'));
  const shown = [];
  // Rule 1: our own look and a pigment look we ship carry Deck's own icon, unchanged.
  for (const [name, template] of [['ours', null], ['cinnabar', path.join(ROOT, 'packages/deck/payload/templates/cinnabar')]]) {
    const deck = buildDeck(`icon-${name}`, template, name === 'ours' ? ['--audience-out', path.join(tmp, 'icon-ours-audience.html')] : []);
    for (const [label, file] of name === 'ours' ? [['talk', deck], ['audience', path.join(tmp, 'icon-ours-audience.html')]] : [['talk', deck]]) {
      const html = fs.readFileSync(file, 'utf8');
      const links = iconLinks(html);
      const got = links.length === 1 ? decodeHref(links[0].href) : null;
      ok(links.length === 1 && !!got && got.mime === 'image/svg+xml' && got.bytes.equals(deckIconBytes), `${label === 'talk' ? name : name + ' audience'} carries Deck's own tab icon`, links.length);
      ok(links.length === 1 && links[0].tag.length <= 20 * 1024, `${name} ${label} icon adds at most 20 KB`, links[0]?.tag.length);
      ok(noNetwork(html), `${name} ${label} deck asks nothing of the network`, (html.match(/(?:src|href)\s*=\s*["'](?:https?:)?\/\/[^"']*/i) || [''])[0]);
    }
    if (name === 'ours') shown.push({ id: 'ours', href: iconLinks(fs.readFileSync(deck, 'utf8'))[0].href });
  }
  // Rule 2: a learned look whose logo has a symbol cuts the symbol; a tile where its corners are not painted.
  const expected = {
    brimmel: { tile: true, rgb: [233, 95, 28] },
    eskerlune: { tile: true, rgb: [33, 47, 42] },
    hadrevin: { tile: false, rgb: [11, 78, 162] },
    lumaquill: { tile: false, rgb: [11, 31, 30] },
    tarvenby: { tile: false, rgb: [14, 31, 51] },
    wrenholt: { tile: false, rgb: [23, 56, 47] },
  };
  const unchangedIconHashes = {
    brimmel: 'ff6e9c03defd3b04a99152aeb55dbd1da2a49e5d8179881d0817aabe203c6669',
    eskerlune: '6443dcf9c5ebf33d2eb048f641fb444d5585ef94f2c2a6a43226f0a6a90c658e',
    hadrevin: 'ed06fda3785f82df50ff0a89a5bd18d2acdb8d90e4430ef6fc6c3dfdd6dd03e9',
    lumaquill: '8f0511288ce36ee650b09178571724df0d80a96dadfb5c9f18ce7950c43fc713',
    tarvenby: '32d6d9eedab5e21aeb9af471c6d3fb2df6e52131009fc27cd47d22f1bf8af09c',
    wrenholt: '5c3ceadd3d9883e3464b840b56e93c092ae3fbfd5c569dfa44102cc09b519843',
  };
  for (const info of lookInfos) {
    const exp = expected[info.id];
    const deck = buildDeck(`icon-${info.id}`, info.template);
    const html = fs.readFileSync(deck, 'utf8');
    const links = iconLinks(html);
    const got = links.length === 1 ? decodeHref(links[0].href) : null;
    ok(links.length === 1 && !!got, `${info.id} deck carries one tab icon`, links.length);
    if (links.length === 1 && unchangedIconHashes[info.id]) {
      const hash = crypto.createHash('sha256').update(links[0].href).digest('hex');
      ok(hash === unchangedIconHashes[info.id], `${info.id} icon is unchanged byte for byte`, hash);
    }
    ok(links.length === 1 && links[0].tag.length <= 20 * 1024, `${info.id} icon adds at most 20 KB`, links[0]?.tag.length);
    ok(noNetwork(html), `${info.id} deck asks nothing of the network`, (html.match(/(?:src|href)\s*=\s*["'](?:https?:)?\/\/[^"']*/i) || [''])[0]);
    if (got && exp) {
      shown.push({ id: info.id, href: links[0].href });
      if (exp.tile) {
        const svg = got.mime === 'image/svg+xml' ? got.bytes.toString('utf8') : '';
        ok(svg.includes('rx="14.08"') && svg.includes('fill="#ffffff"') && svg.includes('width="51.2"') && svg.includes('x="6.4"'), `${info.id} symbol stands on a white rounded tile with 10 % air`, svg.slice(0, 120));
        const pm = /href="data:image\/png;base64,([A-Za-z0-9+/=]+)"/.exec(svg);
        if (pm) {
          const bytes = Buffer.from(pm[1], 'base64');
          const p = pngPaint(bytes);
          ok(!!p && p.img.w <= 128 && p.img.h <= 128, `${info.id} embedded PNG symbol is at most 128 px`, p ? `${p.img.w}x${p.img.h}` : 'undecodable');
          ok(!!p && hasColour(p.img, exp.rgb), `${info.id} tile draws the symbol's own colour`, exp.rgb.join(','));
        } else ok(svg.includes('<svg x="6.4"'), `${info.id} tile draws the symbol as a nested SVG`, svg.slice(0, 120));
      } else if (got.mime === 'image/png') {
        const p = pngPaint(got.bytes);
        ok(!!p && p.img.w <= 128 && p.img.h <= 128 && p.img.w === p.img.h, `${info.id} symbol is a square PNG at most 128 px`, p ? `${p.img.w}x${p.img.h}` : 'undecodable');
        ok(!!p && p.x1 >= 0 && cornersIn(p.img, p.x0, p.y0, p.x1, p.y1), `${info.id} symbol fills its own box and stands alone`, p ? `${p.x0},${p.y0}-${p.x1},${p.y1}` : '');
        ok(!!p && hasColour(p.img, exp.rgb), `${info.id} standalone symbol keeps its own colour`, exp.rgb.join(','));
      } else {
        const svg = got.bytes.toString('utf8');
        ok(!svg.includes('rx="14.08"') && /viewBox="0 0 ([0-9.]+) \1"/.test(svg), `${info.id} symbol fills its own box and stands alone`, svg.slice(0, 120));
        ok(svg.includes('#0B1F1E') && !svg.includes('M149.28') && !svg.includes('<text'), `${info.id} SVG icon holds only the symbol, not the wordmark`, svg.slice(0, 120));
      }
      const lookJson = JSON.parse(fs.readFileSync(path.join(info.template, 'look.json'), 'utf8'));
      const lv = lookJson.material.logos?.light?.value;
      const logoBytes = lv?.kind === 'img' ? fs.statSync(path.join(info.template, lv.file)).size : 0;
      let symbolBytes = got.bytes.length;
      const pm2 = got.mime === 'image/svg+xml' ? /href="data:image\/png;base64,([A-Za-z0-9+/=]+)"/.exec(got.bytes.toString('utf8')) : null;
      if (pm2) symbolBytes = Buffer.from(pm2[1], 'base64').length;
      ok(logoBytes > 0 && got.bytes.length < logoBytes && symbolBytes < logoBytes, `${info.id} icon holds only the symbol, not the whole logo`, `${got.bytes.length}/${symbolBytes} vs ${logoBytes}`);
    }
  }
  // Rule 3: a learned look without a logo gets a small slide in its main colour: emphasis when read from their file,
  // else accent; the bars white, or ink when white does not reach 3:1 on it.
  const sampleLook = lookInfos.find((i) => i.id === 'tarvenby');
  const makeNoLogo = (name, mutate) => {
    const dir = path.join(tmp, name, 'template');
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    fs.cpSync(sampleLook.template, dir, { recursive: true });
    const lookFile = path.join(dir, 'look.json');
    const look = JSON.parse(fs.readFileSync(lookFile, 'utf8'));
    look.source.fingerprint = {};
    look.source.sealed = { by: '', at: '' };
    look.material.logos = { light: { value: { kind: 'none' }, from: 'ours' }, dark: { value: { kind: 'none' }, from: 'ours' } };
    mutate(look.material);
    fs.writeFileSync(lookFile, JSON.stringify(look, null, 2) + '\n');
    must(['template', 'seal', dir, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
    must(['template', 'check', dir]);
    const deck = path.join(tmp, name, 'deck.html');
    must(['deck', 'build', slides, '--lang', 'en-US', '--template', dir, '--out', deck]);
    return { dir, deck, look };
  };
  const six = (h) => (h.length === 4 ? '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3] : h);
  const noLogoCase = (name, mutate, wantMain, why) => {
    const { dir, deck, look } = makeNoLogo(name, mutate);
    const html = fs.readFileSync(deck, 'utf8');
    const links = iconLinks(html);
    const got = links.length === 1 ? decodeHref(links[0].href) : null;
    const svg = got && got.mime === 'image/svg+xml' ? got.bytes.toString('utf8') : '';
    const ink = look.material.colors.ink.value;
    const bar = contrast('#ffffff', six(wantMain)) >= 3 ? '#ffffff' : ink;
    ok(!!got && got.mime === 'image/svg+xml' && svg.includes('viewBox="0 0 32 32"'), `${name} icon is a small slide in their main colour`, svg.slice(0, 100));
    ok(svg.includes(`<rect x="0" y="4" width="32" height="24" rx="5" fill="${wantMain}"/>`), `${name} slide takes ${why}`, svg.slice(0, 220));
    ok(svg.includes(`<rect x="5" y="10" width="17" height="5" rx="1.5" fill="${bar}"/>`) && svg.includes(`<rect x="5" y="18" width="9" height="5" rx="1.5" fill="${bar}"/>`), `${name} bars take ${bar === '#ffffff' ? 'white' : 'their ink'}`, svg.slice(0, 240));
    ok(links.length === 1 && links[0].tag.length <= 20 * 1024, `${name} icon adds at most 20 KB`, links[0]?.tag.length);
    ok(noNetwork(html), `${name} deck asks nothing of the network`);
    const sampleIcon = iconLinks(fs.readFileSync(path.join(dir, 'sample.html'), 'utf8'))[0];
    ok(!!sampleIcon && sampleIcon.href === links[0]?.href, `${name} seal sample carries the same tab icon`);
    return svg;
  };
  const sampleAccent = JSON.parse(fs.readFileSync(path.join(sampleLook.template, 'look.json'), 'utf8')).material.colors.accent.value;
  // emphasis read from their file wins over the accent role, and white holds on #123456.
  noLogoCase('no-logo-emphasis', (m) => { m.colors.emphasis = { value: '#123456', from: 'read' }; }, '#123456', 'their read emphasis');
  // emphasis not read from their file falls to accent (their accent1) and its bars take their ink.
  noLogoCase('no-logo-accent', (m) => { m.colors.emphasis = { value: sampleAccent.toLowerCase(), from: 'ours' }; }, sampleAccent, 'their accent');
  const lookMain = (dir) => {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'look.json'), 'utf8')).material;
    const isHex = (v) => typeof v === 'string' && /^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$/.test(v);
    const role = (v) => { const c = typeof v === 'string' ? m.colors?.[v] : undefined; return c && isHex(c.value) ? c.value : null; };
    const em = m.parts?.emphasis?.color;
    if (em && (em.from === 'read' || em.from === 'measured')) { const h = isHex(em.value) ? em.value : role(em.value); if (h) return h; }
    const ec = m.colors?.emphasis;
    if (ec && (ec.from === 'read' || ec.from === 'measured') && isHex(ec.value)) return ec.value;
    return role(m.colors?.accent?.value ?? 'accent') ?? m.colors?.accent?.value ?? '#22242a';
  };
  // Deck's icon belongs only to the ten looks that ship in the package's own templates folder: a copy of general in
  // another folder does not wear it, and the product example's look (Tessimer, words only) takes the small slide.
  const genCopy = path.join(tmp, 'general-copy');
  fs.cpSync(path.join(ROOT, 'packages/deck/payload/templates/general'), genCopy, { recursive: true });
  must(['template', 'check', genCopy]);
  const genCopyDeck = path.join(tmp, 'general-copy.html');
  must(['deck', 'build', slides, '--lang', 'en-US', '--template', genCopy, '--out', genCopyDeck]);
  const genCopyHtml = fs.readFileSync(genCopyDeck, 'utf8');
  const genCopyLinks = iconLinks(genCopyHtml);
  const genCopyGot = genCopyLinks.length === 1 ? decodeHref(genCopyLinks[0].href) : null;
  const genCopySvg = genCopyGot && genCopyGot.mime === 'image/svg+xml' ? genCopyGot.bytes.toString('utf8') : '';
  const genCopyMain = lookMain(genCopy);
  ok(genCopyLinks.length === 1 && !!genCopyGot && !genCopyGot.bytes.equals(deckIconBytes), "a copy of general in another folder does not wear Deck's icon", genCopySvg.slice(0, 120));
  ok(genCopySvg.includes('viewBox="0 0 32 32"') && genCopySvg.includes(`fill="${genCopyMain}"`), 'a copy of general takes the small slide in its main colour', genCopySvg.slice(0, 160));
  ok(genCopyLinks.length === 1 && genCopyLinks[0].tag.length <= 20 * 1024 && noNetwork(genCopyHtml), 'a copy of general still adds at most 20 KB and asks nothing of the network');
  const prodDir = path.join(tmp, 'product-example');
  must(['example', 'product', '--lang', 'en-US', '--out', prodDir]);
  const prodDeck = path.join(tmp, 'product-talk.html');
  must(['deck', 'build', path.join(prodDir, 'slides.html'), '--doc', path.join(prodDir, 'article.md'), '--lang', 'en-US', '--template', path.join(prodDir, 'template'), '--out', prodDeck]);
  const prodHtml = fs.readFileSync(prodDeck, 'utf8');
  const prodLinks = iconLinks(prodHtml);
  const prodGot = prodLinks.length === 1 ? decodeHref(prodLinks[0].href) : null;
  const prodSvg = prodGot && prodGot.mime === 'image/svg+xml' ? prodGot.bytes.toString('utf8') : '';
  const prodMain = lookMain(path.join(prodDir, 'template'));
  ok(prodLinks.length === 1 && !!prodGot && !prodGot.bytes.equals(deckIconBytes), "the product example does not wear Deck's icon", prodSvg.slice(0, 120));
  ok(prodSvg.includes('viewBox="0 0 32 32"') && prodSvg.includes(`fill="${prodMain}"`), 'the product example takes the small slide in its main colour', prodSvg.slice(0, 160));
  ok(prodLinks.length === 1 && prodLinks[0].tag.length <= 20 * 1024 && noNetwork(prodHtml), 'the product example icon adds at most 20 KB and asks nothing of the network');
  // Five probe logos given through template read --logo, sealed and built: root fill, namespaced names, gradient
  // mark, tall canvas and a logo at the bounds. The marks hold two colours so rule 2 is what the icon proves.
  const brimmelInfo = lookInfos.find((i) => i.id === 'brimmel') ?? null;
  const brimmelSample = brimmelInfo ? sampleOf(brimmelInfo.dir, 'brimmel') : null;
  const probeTpl = (name, svg) => {
    const base = path.join(tmp, `probe-${name}`);
    fs.rmSync(base, { recursive: true, force: true }); fs.mkdirSync(base, { recursive: true });
    const probe = path.join(base, 'probe.svg'); fs.writeFileSync(probe, svg, 'utf8');
    const tpl = path.join(base, 'template');
    must(['template', 'read', path.join(brimmelInfo.dir, brimmelSample.file), '--logo', probe, '--out', tpl]);
    must(['template', 'seal', tpl, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
    if (!/passes check/.test(must(['template', 'check', tpl]))) throw new Error(`${name} probe template did not pass check`);
    const deck = path.join(base, 'deck.html');
    const t0 = Date.now();
    must(['deck', 'build', slides, '--lang', 'en-US', '--template', tpl, '--out', deck]);
    const ms = Date.now() - t0;
    const html = fs.readFileSync(deck, 'utf8');
    const links = iconLinks(html);
    const got = links.length === 1 ? decodeHref(links[0].href) : null;
    return { name, tpl, deck, html, links, got, svg: got && got.mime === 'image/svg+xml' ? got.bytes.toString('utf8') : '', ms };
  };
  const probeDraws = [];
  const probeCommon = (r) => {
    ok(r.links.length === 1 && !!r.got, `${r.name} probe carries one tab icon`, r.links.length);
    ok(r.links.length === 1 && r.links[0].tag.length <= 20 * 1024, `${r.name} probe icon adds at most 20 KB`, r.links[0]?.tag.length);
    ok(noNetwork(r.html), `${r.name} probe deck asks nothing of the network`);
  };
  const rootFillProbe = probeTpl('root-fill', '<svg width="300" height="100" viewBox="0 0 300 100" fill="#1d6f42"><rect width="100" height="100"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/><rect x="130" y="35" width="170" height="30"/></svg>');
  probeCommon(rootFillProbe);
  ok(rootFillProbe.svg.includes('fill="#1d6f42"') && rootFillProbe.svg.includes('<rect width="100" height="100"/>') && !rootFillProbe.svg.includes('viewBox="0 0 32 32"'), 'root fill probe keeps the root fill and cuts the mark, not a black square', rootFillProbe.svg.slice(0, 180));
  probeDraws.push({ name: 'root fill', href: rootFillProbe.links[0]?.href, mode: 'green' });
  const nsProbe = probeTpl('namespaced', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:svg="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100" height="100" viewBox="0 0 100 100"><g inkscape:label="mark"><svg:path xlink:href="#mark" d="M10 10H90V90H10Z" fill="#1d6f42"/><svg:rect x="40" y="40" width="20" height="20" fill="#ffffff"/></g></svg>');
  probeCommon(nsProbe);
  ok(nsProbe.svg.includes('xmlns:inkscape=') && nsProbe.svg.includes('xmlns:svg=') && nsProbe.svg.includes('xmlns:xlink='), 'namespaced probe declares every prefix its markup uses', nsProbe.svg.slice(0, 180));
  ok(nsProbe.svg.includes('inkscape:label="mark"') && nsProbe.svg.includes('<svg:path '), 'namespaced probe keeps the prefixed group and path', nsProbe.svg.slice(0, 220));
  ok(!nsProbe.svg.includes('viewBox="0 0 32 32"'), 'namespaced probe is a symbol, not the small slide', nsProbe.svg.slice(0, 120));
  probeDraws.push({ name: 'namespaced file', href: nsProbe.links[0]?.href, mode: 'green' });
  const gradProbe = probeTpl('gradient', '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1d6f42"/><stop offset="1" stop-color="#f5a800"/></linearGradient></defs><circle cx="50" cy="50" r="50" fill="url(#g)"/><rect x="130" y="20" width="55" height="60" fill="#0e1f33"/><rect x="200" y="20" width="55" height="60" fill="#0e1f33"/><rect x="270" y="20" width="55" height="60" fill="#0e1f33"/></svg>');
  probeCommon(gradProbe);
  const gradMain = lookMain(gradProbe.tpl);
  ok(gradProbe.svg.includes('viewBox="0 0 32 32"') && gradProbe.svg.includes(`fill="${gradMain}"`), 'gradient mark takes the small slide in their main colour', gradProbe.svg.slice(0, 160));
  ok(!gradProbe.svg.includes('#0e1f33') && !gradProbe.svg.includes('width="55"'), 'gradient mark does not cut a letter of the wordmark', gradProbe.svg.slice(0, 160));
  const tallProbe = probeTpl('tall', '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300"><rect x="20" y="100" width="100" height="100" fill="#1d6f42"/><rect x="60" y="140" width="20" height="20" fill="#ffffff"/><rect x="160" y="0" width="40" height="300" fill="#0e1f33"/></svg>');
  probeCommon(tallProbe);
  ok(!tallProbe.svg.includes('viewBox="0 0 32 32"') && tallProbe.svg.includes('#1d6f42') && !tallProbe.svg.includes('#0e1f33'), 'tall canvas probe cuts the mark, not the bar', tallProbe.svg.slice(0, 220));
  probeDraws.push({ name: 'tall canvas', href: tallProbe.links[0]?.href, mode: 'tall' });
  const inkProbe = probeTpl('inkscape', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:cc="http://creativecommons.org/ns#" xmlns:dc="http://purl.org/dc/elements/1.1/" width="100" height="100" viewBox="0 0 100 100" version="1.1" inkscape:version="1.3"><sodipodi:namedview id="base" pagecolor="#ffffff" inkscape:document-units="px"/><metadata><rdf:RDF><cc:Work rdf:about=""><dc:format>image/svg+xml</dc:format></cc:Work></rdf:RDF></metadata><rect x="0" y="0" width="100" height="100" fill="#1d6f42"/><g inkscape:label="mark"><path d="M40 40H60V60H40Z" style="fill:#ffffff;fill-opacity:1;stroke:none"/></g></svg>');
  probeCommon(inkProbe);
  ok(!inkProbe.svg.includes('viewBox="0 0 32 32"') && inkProbe.svg.includes('#1d6f42') && inkProbe.svg.includes('#ffffff'), 'an Inkscape save with metadata and namedview gives its symbol', inkProbe.svg.slice(0, 220));
  ok(!/namedview|rdf|metadata/i.test(inkProbe.svg), 'an Inkscape save drops namedview and metadata from the icon', inkProbe.svg.slice(0, 220));
  probeDraws.push({ name: 'Inkscape save', href: inkProbe.links[0]?.href, mode: 'green' });
  const unit = 'c1 1 1 1 1 1 ';
  const boundPath = 'M0 0' + unit.repeat(Math.floor((19895 - 4) / unit.length));
  const boundSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="3000" viewBox="0 0 3000 3000">' + Array.from({ length: 25 }, () => `<path d="${boundPath}" fill="none" stroke="#1d6f42" stroke-width="10"/>`).join('') + '</svg>';
  const boundProbe = probeTpl('bounds', boundSvg);
  probeCommon(boundProbe);
  ok(boundProbe.svg.includes('viewBox="0 0 32 32"') && boundProbe.svg.includes(`fill="${lookMain(boundProbe.tpl)}"`), 'a logo at the bounds takes the small slide, not a wrong icon', boundProbe.svg.slice(0, 160));
  ok(boundProbe.ms < 5000, 'a logo at the bounds builds in seconds', `${boundProbe.ms} ms`);
  // One small SVG for each form the measuring reads, and some it does not: the icon is the symbol for the listed
  // forms (two colours, filling its box) or the small slide for every other form. Each listed drawing is compared
  // with Chromium's own drawing of the same file.
  const S = (inner, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"${extra}>${inner}</svg>`;
  const greenSquare = '<rect width="100" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>';
  const svgForms = [
    { name: 'root percent size with viewBox', expect: 'symbol', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 100 100"><rect width="100" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/></svg>' },
    { name: 'path exponent numbers', expect: 'symbol', svg: S('<path d="M1e1 1e1 H9e1 V9e1 H10 Z" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'plain fill', expect: 'symbol', svg: S(greenSquare) },
    { name: 'px lengths', expect: 'symbol', svg: S('<rect x="0px" y="0px" width="100px" height="100px" fill="#1d6f42"/><circle cx="50px" cy="50px" r="12px" fill="#ffffff"/>') },
    { name: 'style over attribute', expect: 'symbol', svg: S('<rect width="100" height="100" fill="#000000" style="fill:#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="none" style="fill:#ffffff"/>') },
    { name: 'style important', expect: 'symbol', svg: S('<rect width="100" height="100" fill="#000000" style="fill:#1d6f42 !important"/><rect x="40" y="40" width="20" height="20" fill="none" style="fill:#ffffff"/>') },
    { name: 'inherited root fill', expect: 'symbol', svg: S('<rect width="100" height="100"/><circle cx="50" cy="50" r="12" fill="#ffffff"/>', ' fill="#1d6f42"') },
    { name: 'inherited root style', expect: 'symbol', svg: S('<rect width="100" height="100"/><circle cx="50" cy="50" r="12" fill="#ffffff"/>', ' style="fill:#1d6f42"') },
    { name: 'inherited fill-opacity', expect: 'symbol', svg: S('<g fill="#1d6f42" fill-opacity="0.8"><rect width="100" height="100"/></g><circle cx="50" cy="50" r="12" fill="#ffffff"/>') },
    { name: 'fill-opacity zero ignored', expect: 'symbol', svg: S('<g fill-opacity="0"><rect width="100" height="100"/></g><rect width="100" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'stroke-opacity zero ignored', expect: 'symbol', svg: S('<rect width="100" height="100" fill="none" stroke="#000000" stroke-opacity="0"/><rect width="100" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'display none ignored', expect: 'symbol', svg: S('<rect width="100" height="100" fill="#000000" display="none"/>' + greenSquare) },
    { name: 'visibility hidden ignored', expect: 'symbol', svg: S('<rect width="100" height="100" fill="#000000" visibility="hidden"/>' + greenSquare) },
    { name: 'transparent paints ignored', expect: 'symbol', svg: S('<rect width="100" height="100" fill="#00000000"/><rect width="100" height="100" fill="rgba(0,0,0,0)"/><rect width="100" height="100" fill="none"/>' + greenSquare) },
    { name: 'rgba and named colours', expect: 'symbol', svg: S('<rect width="100" height="100" fill="rgba(29, 111, 66, 1)"/><circle cx="50" cy="50" r="12" fill="white"/>') },
    { name: 'currentColor and color', expect: 'symbol', svg: S('<g color="#1d6f42"><rect width="100" height="100" fill="currentColor"/></g><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'fill-rule evenodd', expect: 'symbol', svg: S('<path fill="#1d6f42" fill-rule="evenodd" d="M0 0H100V100H0Z M35 35H65V65H35Z"/><circle cx="50" cy="50" r="10" fill="#ffffff"/>') },
    { name: 'nonzero hole', expect: 'symbol', svg: S('<path fill="#1d6f42" d="M0 0H100V100H0Z M35 35H65V65H35Z"/><circle cx="50" cy="50" r="10" fill="#ffffff"/>') },
    { name: 'transform rotate scale', expect: 'symbol', svg: S('<g transform="translate(50 50) rotate(15) scale(1.1)"><rect x="-35" y="-35" width="70" height="70" fill="#1d6f42"/><circle r="12" fill="#ffffff"/></g>') },
    { name: 'path curves', expect: 'symbol', svg: S('<path d="M50 10 C75 10 90 30 90 50 S75 90 50 90 S25 90 10 50 S25 10 50 10 Z" fill="#1d6f42"/><circle cx="50" cy="50" r="10" fill="#ffffff"/>') },
    { name: 'arc and ellipse', expect: 'symbol', svg: S('<ellipse cx="50" cy="50" rx="45" ry="45" fill="#1d6f42"/><path d="M20 50 A30 30 0 1 1 80 50 A30 30 0 1 1 20 50 Z" fill="#ffffff"/>') },
    { name: 'polygon and polyline', expect: 'symbol', svg: S('<polygon points="0,0 100,0 100,100 0,100" fill="#1d6f42"/><polyline points="20,75 40,30 60,55 80,30" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>') },
    { name: 'rounded rect', expect: 'symbol', svg: S('<rect x="0" y="0" width="100" height="100" rx="18" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'line round stroke', expect: 'symbol', svg: S('<rect width="100" height="100" fill="#1d6f42"/><line x1="20" y1="50" x2="80" y2="50" stroke="#ffffff" stroke-width="12" stroke-linecap="round"/>') },
    { name: 'rect round stroke', expect: 'symbol', svg: S('<rect x="10" y="10" width="80" height="80" fill="none" stroke="#1d6f42" stroke-width="10" stroke-linejoin="round"/><circle cx="50" cy="50" r="10" fill="#ffffff"/>') },
    { name: 'fill inherit', expect: 'symbol', svg: S('<g fill="#1d6f42"><rect width="100" height="100" fill="inherit"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/></g>') },
    { name: 'namespaced svg elements', expect: 'symbol', svg: S('<svg:rect width="100" height="100" fill="#1d6f42"/><svg:rect x="40" y="40" width="20" height="20" fill="#ffffff"/>', ' xmlns:svg="http://www.w3.org/2000/svg"') },
    { name: 'fault c style none wins', expect: 'symbol', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" viewBox="0 0 300 100"><rect width="100" height="100" fill="#000000" style="fill:none"/><circle cx="180" cy="50" r="40" fill="#1d6f42"/><rect x="240" y="35" width="60" height="30" fill="#0e1f33"/></svg>' },
    { name: 'Inkscape save with namedview', expect: 'symbol', svg: '<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:cc="http://creativecommons.org/ns#" xmlns:dc="http://purl.org/dc/elements/1.1/" width="100" height="100" viewBox="0 0 100 100" version="1.1" inkscape:version="1.3"><sodipodi:namedview id="base" pagecolor="#ffffff" inkscape:document-units="px"/><metadata><rdf:RDF><cc:Work rdf:about=""><dc:format>image/svg+xml</dc:format></cc:Work></rdf:RDF></metadata><rect x="0" y="0" width="100" height="100" fill="#1d6f42"/><g inkscape:label="mark"><path d="M40 40H60V60H40Z" style="fill:#ffffff;fill-opacity:1;stroke:none"/></g></svg>' },
    { name: 'px lengths with second colour', expect: 'symbol', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" viewBox="0 0 300 100"><rect width="100px" height="100px" fill="#1d6f42"/><rect x="40px" y="40px" width="20px" height="20px" fill="#ffffff"/><rect x="130" y="20" width="60" height="60" fill="#0e1f33"/></svg>' },
    { name: 'invisible decoy opacity zero', expect: 'symbol', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" viewBox="0 0 300 100"><g fill-opacity="0"><rect width="100" height="100"/></g><rect x="130" y="0" width="100" height="100" fill="#1d6f42"/><rect x="160" y="30" width="20" height="20" fill="#ffffff"/><rect x="240" y="35" width="60" height="30" fill="#0e1f33"/></svg>' },
    { name: 'invisible decoy hex alpha', expect: 'symbol', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" viewBox="0 0 300 100"><rect width="100" height="100" fill="#00000000"/><rect x="130" y="0" width="100" height="100" fill="#1d6f42"/><rect x="160" y="30" width="20" height="20" fill="#ffffff"/><rect x="240" y="35" width="60" height="30" fill="#0e1f33"/></svg>' },
    { name: 'invisible decoy rgba zero', expect: 'symbol', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" viewBox="0 0 300 100"><rect width="100" height="100" fill="rgba(0,0,0,0)"/><rect x="130" y="0" width="100" height="100" fill="#1d6f42"/><rect x="160" y="30" width="20" height="20" fill="#ffffff"/><rect x="240" y="35" width="60" height="30" fill="#0e1f33"/></svg>' },
    { name: 'single colour standalone', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42"/>') },
    { name: 'fault a percent size', expect: 'slide', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><rect width="100%" height="100%" fill="#1d6f42"/><path d="M20 20H80V35H58V80H42V35H20Z" fill="#fff"/></svg>' },
    { name: 'fault b px size single colour', expect: 'slide', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" viewBox="0 0 300 100"><rect width="100px" height="100px" fill="#1d6f42"/><rect x="130" y="20" width="60" height="60" fill="#0e1f33"/></svg>' },
    { name: 'fault d group opacity zero', expect: 'slide', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" viewBox="0 0 300 100"><g fill-opacity="0"><rect width="100" height="100"/></g><rect x="130" y="0" width="100" height="100" fill="#1d6f42"/><rect x="240" y="35" width="60" height="30" fill="#0e1f33"/></svg>' },
    { name: 'fault d hex alpha zero', expect: 'slide', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" viewBox="0 0 300 100"><rect width="100" height="100" fill="#00000000"/><rect x="130" y="0" width="100" height="100" fill="#1d6f42"/><rect x="240" y="35" width="60" height="30" fill="#0e1f33"/></svg>' },
    { name: 'fault d rgba zero', expect: 'slide', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" viewBox="0 0 300 100"><rect width="100" height="100" fill="rgba(0,0,0,0)"/><rect x="130" y="0" width="100" height="100" fill="#1d6f42"/><rect x="240" y="35" width="60" height="30" fill="#0e1f33"/></svg>' },
    { name: 'em length', expect: 'slide', svg: S('<rect x="0" y="0" width="10em" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'percent stroke width', expect: 'slide', svg: S('<rect x="10" y="10" width="80" height="80" fill="none" stroke="#1d6f42" stroke-width="10%"/><circle cx="50" cy="50" r="10" fill="#ffffff"/>') },
    { name: 'gradient mark', expect: 'slide', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1d6f42"/><stop offset="1" stop-color="#f5a800"/></linearGradient></defs><circle cx="50" cy="50" r="50" fill="url(#g)"/><rect x="130" y="20" width="55" height="60" fill="#0e1f33"/><rect x="200" y="20" width="55" height="60" fill="#0e1f33"/><rect x="270" y="20" width="55" height="60" fill="#0e1f33"/></svg>' },
    { name: 'pattern element', expect: 'slide', svg: S('<defs><pattern id="p" width="10" height="10"><rect width="5" height="5" fill="#1d6f42"/></pattern></defs><rect width="100" height="100" fill="url(#p)"/>') },
    { name: 'mask attribute', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" mask="url(#m)"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'filter attribute', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" filter="url(#f)"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'use element', expect: 'slide', svg: S('<defs><rect id="a" width="100" height="100" fill="#1d6f42"/></defs><use href="#a"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'image element', expect: 'slide', svg: S('<image width="100" height="100" href="data:image/png;base64,AAAA"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'text element', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42"/><text x="40" y="60" fill="#ffffff">A</text>') },
    { name: 'style element', expect: 'slide', svg: S('<style>.a{fill:#1d6f42}</style><rect class="a" width="100" height="100"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'unknown paint word', expect: 'slide', svg: S('<rect width="100" height="100" fill="banana"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'hsl colour', expect: 'slide', svg: S('<rect width="100" height="100" fill="hsl(150 60% 30%)"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'transform-origin attribute', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" transform-origin="50% 50%"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'geometry through style', expect: 'slide', svg: S('<rect width="100" height="100" style="x:10px;fill:#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'transform through style', expect: 'slide', svg: S('<rect width="100" height="100" style="transform:translate(5px);fill:#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'dashed stroke', expect: 'slide', svg: S('<rect x="10" y="10" width="80" height="80" fill="none" stroke="#1d6f42" stroke-width="6" stroke-dasharray="8 4"/><circle cx="50" cy="50" r="10" fill="#ffffff"/>') },
    { name: 'nested svg', expect: 'slide', svg: S('<svg x="10" y="10" width="80" height="80" viewBox="0 0 10 10"><rect width="10" height="10" fill="#1d6f42"/><rect x="4" y="4" width="2" height="2" fill="#ffffff"/></svg>') },
    { name: 'unknown element', expect: 'slide', svg: S('<blob width="100" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'unknown attribute', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" spreadMethod="pad"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'fractional opacity', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" opacity="0.5"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'unknown path command', expect: 'slide', svg: S('<path d="M0 0 R 10 10 Z" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'incomplete path', expect: 'slide', svg: S('<path d="M0 0 L" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'preserveAspectRatio none', expect: 'slide', svg: S(greenSquare, ' preserveAspectRatio="none"') },
    { name: 'negative width', expect: 'slide', svg: S('<rect x="0" y="0" width="-20" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'unknown style property', expect: 'slide', svg: S('<rect width="100" height="100" style="fill:#1d6f42;mix-blend-mode:multiply"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'non-scaling stroke', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" vector-effect="non-scaling-stroke"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'xml-stylesheet instruction', expect: 'slide', svg: '<?xml-stylesheet type="text/css" href="x.css"?>' + S(greenSquare) },
    { name: 'processing instruction containing comment open', expect: 'slide', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><rect width="100" height="100" fill="#1d6f42"/><rect x="30" y="30" width="40" height="40" fill="#f2c200"/><?x ><!-- ?><rect width="100" height="100" fill="#ff0000"/><!-- --></svg>' },
    { name: 'xml declaration before root', expect: 'symbol', svg: '<?xml version="1.0" encoding="UTF-8"?>' + S(greenSquare) },
    { name: 'comment containing processing instruction open', expect: 'symbol', svg: S('<!-- <? -->' + greenSquare) },
    { name: 'CDATA containing comment open', expect: 'symbol', svg: S('<![CDATA[ <!-- ]]>' + greenSquare) },
    { name: 'viewBox with units', expect: 'slide', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100px 100"><rect width="100" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/></svg>' },
    { name: 'transform with units', expect: 'slide', svg: S('<g transform="translate(10px)"><rect width="100" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/></g>') },
    { name: 'second attribute with the same local name', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" svg:fill="#ffffff"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>', ' xmlns:svg="http://www.w3.org/2000/svg"') },
    { name: 'character reference in href', expect: 'slide', svg: S('<a href="&#104;ttps://example.com"><rect width="100" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/></a>') },
    { name: 'character reference in path data', expect: 'slide', svg: S('<path d="M&#48; 0H100V100H0Z" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'XML declaration with another encoding', expect: 'slide', svg: '<?xml version="1.0" encoding="ISO-8859-1"?>' + S(greenSquare) },
    { name: 'XML declaration with US-ASCII', expect: 'slide', svg: '<?xml version="1.0" encoding="US-ASCII"?>' + S(greenSquare) },
    { name: 'declared foreign namespace ignored', expect: 'symbol', svg: S(greenSquare + '<z:rect width="100" height="100" fill="#000000"/>', ' xmlns:z="urn:z"') },
    { name: 'undeclared namespace prefix', expect: 'slide', svg: S('<z:rect width="100" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'Affinity save with serif namespace', expect: 'symbol', svg: '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:serif="http://www.serif.com/" width="100" height="100" viewBox="0 0 100 100" version="1.1" serif:id="logo"><g serif:id="mark"><rect width="100" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/></g></svg>' },
    { name: 'Sketch save with sketch namespace', expect: 'symbol', svg: '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:sketch="http://www.bohemiancoding.com/sketch/ns" width="100" height="100" viewBox="0 0 100 100" version="1.1"><g id="Page-1" sketch:type="MSPage"><g id="Artboard" sketch:type="MSArtboardGroup"><rect sketch:type="MSShapeGroup" x="0" y="0" width="100" height="100" fill="#1d6f42"/><rect sketch:type="MSShapeGroup" x="40" y="40" width="20" height="20" fill="#ffffff"/></g></g></svg>' },
    { name: 'bad rgb colour', expect: 'slide', svg: S('<rect width="100" height="100" fill="rgb(10,20)"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
  ];
  const formsDir = path.join(tmp, 'svg-forms'); fs.mkdirSync(formsDir, { recursive: true });
  const formMaterial = { colors: { accent: { value: '#1d6f42', from: 'ours' }, ink: { value: '#123456', from: 'ours' } }, logos: { light: { value: { kind: 'img', file: 'logo.svg' } } } };
  const directForms = [];
  for (const c of svgForms) {
    const dir = path.join(formsDir, c.name.replace(/[^a-z0-9]+/gi, '-'));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'logo.svg'), c.svg, 'utf8');
    const uri = tabIcon({ dir: path.resolve(dir), baseDir: path.resolve(dir), source: {}, material: JSON.parse(JSON.stringify(formMaterial)) });
    const got = decodeHref(uri);
    const svg = got && got.mime === 'image/svg+xml' ? got.bytes.toString('utf8') : '';
    if (c.expect === 'slide') {
      ok(!!got && got.mime === 'image/svg+xml' && svg.includes('viewBox="0 0 32 32"') && svg.includes('fill="#1d6f42"'), `${c.name} takes the small slide`, svg.slice(0, 120));
    } else {
      ok(!!got && got.mime === 'image/svg+xml' && !svg.includes('viewBox="0 0 32 32"') && svg.includes('<svg'), `${c.name} cuts its symbol`, svg.slice(0, 120));
      if (svg && !svg.includes('viewBox="0 0 32 32"')) {
        const own = svgRaster(Buffer.from(c.svg), 64);
        ok(!!own && !!own.raster.rgba, `${c.name} measurer draws the file`, own?.raster.w);
        if (own?.raster.rgba) directForms.push({ name: c.name, href: 'data:image/svg+xml;base64,' + Buffer.from(c.svg, 'utf8').toString('base64'), ownB64: Buffer.from(own.raster.rgba).toString('base64'), W: own.raster.w, H: own.raster.h });
      }
    }
  }
  // Hostile logo text must end quickly: no pattern or loop backtracks over the file. Each case runs through the
  // icon function in its own child process with a kill time, so a regression fails the check instead of hanging it.
  const longSpaces = ' '.repeat(100000);
  const longDigits = '1'.repeat(100000);
  const longZeroList = Array(25000).fill('0').join('   ');
  const hostileSvg = [
    { name: 'gate dash array 30 zeros and x', expect: 'slide', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><rect width="100" height="100" fill="#1d6f42" stroke-dasharray="' + Array(30).fill('0').join('   ') + ' x"/></svg>' },
    { name: 'gate width 200000 digits and x', expect: 'slide', svg: S('<rect width="' + '1'.repeat(200000) + 'x" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'gate style 200000 spaces and x', expect: 'slide', svg: S('<rect width="100" height="100" style="fill:red' + ' '.repeat(200000) + 'x"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'gate tag 200000 spaces before width', expect: 'slide', svg: S('<rect' + ' '.repeat(200000) + ' width="50" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'gate rgb 200000 spaces and x', expect: 'slide', svg: S('<rect width="100" height="100" fill="rgb(0,0,0' + ' '.repeat(200000) + 'x)"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long length digits and x', expect: 'slide', svg: S('<rect width="' + longDigits + 'x" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long percent length', expect: 'slide', svg: S('<rect width="' + longDigits + '%" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long number list', expect: 'slide', svg: S('<polygon points="' + longDigits + 'x" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long path data', expect: 'slide', svg: S('<path d="M0 0' + longSpaces + 'x" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long transform spaces', expect: 'slide', svg: S('<g transform="' + longSpaces + 'x"><rect width="100" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/></g>') },
    { name: 'long transform function', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" transform="translate(' + longSpaces + '1)"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long dash list', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" stroke-dasharray="' + longZeroList + ' x"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long dash list in style', expect: 'slide', svg: S('<rect width="100" height="100" style="fill:#1d6f42;stroke-dasharray:' + longZeroList + ' x"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long style value', expect: 'slide', svg: S('<rect width="100" height="100" style="fill:red' + longSpaces + 'x"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long style important', expect: 'slide', svg: S('<rect width="100" height="100" style="fill:red' + longSpaces + '!important"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long rgb value', expect: 'slide', svg: S('<rect width="100" height="100" fill="rgb(0,0,0' + longSpaces + 'x)"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long rgb channels', expect: 'any', svg: S('<rect width="100" height="100" fill="rgb(' + longSpaces + '29 111 66)"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long named colour', expect: 'slide', svg: S('<rect width="100" height="100" fill="blue' + longSpaces + 'x"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long hex colour', expect: 'slide', svg: S('<rect width="100" height="100" fill="#' + 'a'.repeat(100000) + '"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long opacity', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" fill-opacity="' + longSpaces + 'x"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long url paint', expect: 'slide', svg: S('<rect width="100" height="100" fill="url' + longSpaces + 'x"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long inherit', expect: 'any', svg: S('<g fill="#1d6f42"><rect width="100" height="100" fill="' + longSpaces + 'inherit"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/></g>') },
    { name: 'long attribute name', expect: 'slide', svg: S('<rect ' + 'a'.repeat(100000) + '="x" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long viewBox tail', expect: 'slide', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100' + longSpaces + 'x">' + greenSquare + '</svg>' },
    { name: 'long tag valid spacing', expect: 'any', svg: S('<rect' + longSpaces + 'width="100" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long attribute spacing', expect: 'any', svg: S('<rect width="100"' + longSpaces + 'height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long stroke width', expect: 'slide', svg: S('<rect x="10" y="10" width="80" height="80" fill="none" stroke="#1d6f42" stroke-width="' + longDigits + 'x"/><circle cx="50" cy="50" r="10" fill="#ffffff"/>') },
    { name: 'long fill rule', expect: 'any', svg: S('<path fill="#1d6f42" fill-rule="' + longSpaces + 'evenodd" d="M0 0H100V100H0Z M35 35H65V65H35Z"/><circle cx="50" cy="50" r="10" fill="#ffffff"/>') },
    { name: 'long preserveAspectRatio', expect: 'any', svg: S(greenSquare, ' preserveAspectRatio="' + longSpaces + 'xMidYMid meet"') },
    { name: 'long display', expect: 'any', svg: S('<rect width="100" height="100" fill="#000000" display="' + longSpaces + 'none"/>' + greenSquare) },
    { name: 'long clip path', expect: 'any', svg: S('<rect width="100" height="100" fill="#1d6f42" clip-path="' + longSpaces + 'none"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long px suffix spacing', expect: 'slide', svg: S('<rect width="100' + longSpaces + 'px" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long percent spacing', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" fill-opacity="50' + longSpaces + '%"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long xmlns value', expect: 'slide', svg: '<svg xmlns="http://www.w3.org/2000/svg' + longSpaces + 'x" width="100" height="100" viewBox="0 0 100 100">' + greenSquare + '</svg>' },
    { name: 'long quoted value with tag end', expect: 'slide', svg: S('<rect width="100" height="100" style="fill:red' + longSpaces + '>x"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long points list', expect: 'slide', svg: S('<polygon points="' + Array(50000).fill('1,').join('') + 'x" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long transform list', expect: 'slide', svg: S('<g transform="translate(' + longDigits + 'x)"><rect width="100" height="100" fill="#1d6f42"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/></g>') },
    { name: 'long stroke linecap', expect: 'slide', svg: S('<rect width="100" height="100" fill="none" stroke="#1d6f42" stroke-width="10" stroke-linecap="' + longSpaces + 'round"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long stroke linejoin', expect: 'slide', svg: S('<rect width="100" height="100" fill="none" stroke="#1d6f42" stroke-width="10" stroke-linejoin="' + longSpaces + 'round"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long miterlimit', expect: 'slide', svg: S('<rect width="100" height="100" fill="none" stroke="#1d6f42" stroke-width="10" stroke-miterlimit="' + longDigits + 'x"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long vector effect', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" vector-effect="' + longSpaces + 'none"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long paint order', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" paint-order="' + longSpaces + 'normal"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long mask', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" mask="' + longSpaces + 'none"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long filter', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" filter="' + longSpaces + 'none"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long marker start', expect: 'slide', svg: S('<rect width="100" height="100" fill="none" stroke="#1d6f42" stroke-width="10" marker-start="' + longSpaces + 'none"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long mix blend mode', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" mix-blend-mode="' + longSpaces + 'normal"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long visibility', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" visibility="' + longSpaces + 'visible"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long color', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" color="' + longSpaces + 'red"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long stroke opacity', expect: 'slide', svg: S('<rect width="100" height="100" fill="#1d6f42" stroke-opacity="' + longSpaces + 'x"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long style comment', expect: 'slide', svg: S('<rect width="100" height="100" style="fill:#1d6f42;/*' + longSpaces + 'x"/><rect x="40" y="40" width="20" height="20" fill="#ffffff"/>') },
    { name: 'long deep nesting', expect: 'slide', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">' + '<g>'.repeat(20000) + '</g>'.repeat(20000) + greenSquare + '</svg>' }
  ];
  const hostileDir = path.join(tmp, 'svg-hostile'); fs.mkdirSync(hostileDir, { recursive: true });
  const iconModule = path.join(ROOT, 'packages/deck/dist/template/icon.js');
  const childSrc = `
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const svgPath = process.argv[1], material = JSON.parse(process.argv[2]), mod = process.argv[3];
const { tabIcon } = await import(pathToFileURL(mod).href);
const dir = path.dirname(svgPath);
const uri = tabIcon({ dir, baseDir: dir, source: {}, material });
const raw = typeof uri === 'string' && uri.startsWith('data:image/') ? Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64').toString('utf8') : '';
const kind = raw.includes('viewBox="0 0 32 32"') ? 'slide' : raw.startsWith('<svg') ? 'symbol' : 'none';
process.stdout.write(JSON.stringify({ kind, bytes: raw.length }));
`;
  for (const c of hostileSvg) {
    const dir = path.join(hostileDir, c.name.replace(/[^a-z0-9]+/gi, '-'));
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'logo.svg');
    fs.writeFileSync(file, c.svg, 'utf8');
    const t0 = Date.now();
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', childSrc, file, JSON.stringify(formMaterial), iconModule], { encoding: 'utf8', timeout: 2000, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 });
    const ms = Date.now() - t0;
    let parsed = null;
    try { parsed = r.status === 0 ? JSON.parse((r.stdout || '').trim()) : null; } catch { parsed = null; }
    const detail = `${ms} ms, status ${r.status}, signal ${r.signal || 'none'}, ${(r.error && r.error.code) || ''} ${(r.stdout || '').trim()} ${(r.stderr || '').trim()}`.trim().slice(0, 200);
    ok(r.status === 0 && !!parsed && (parsed.kind === 'symbol' || parsed.kind === 'slide') && parsed.bytes > 0 && ms < 2000, `${c.name} ends under 2 s with a symbol or the small slide`, detail);
    if (c.expect !== 'any') ok(!!parsed && parsed.kind === c.expect, `${c.name} gives the ${c.expect === 'slide' ? 'small slide' : 'symbol'}`, detail);
  }
  // One reader: every SVG refusal sample we hold, plain, with a namespace prefix on its elements and attributes,
  // and behind a processing instruction or a comment that looks like an open tag, gives the same refusal. A
  // processing instruction ends at ?>, so it cannot hide an element from the check.
  const prefixSvg = (svg) => {
    let out = '', i = 0, firstOpen = true;
    while (i < svg.length) {
      const lt = svg.indexOf('<', i);
      if (lt < 0) { out += svg.slice(i); break; }
      out += svg.slice(i, lt);
      if (svg.startsWith('<!--', lt)) { const e = svg.indexOf('-->', lt + 4); const end = e < 0 ? svg.length : e + 3; out += svg.slice(lt, end); i = end; continue; }
      if (svg.startsWith('<![CDATA[', lt)) { const e = svg.indexOf(']]>', lt + 9); const end = e < 0 ? svg.length : e + 3; out += svg.slice(lt, end); i = end; continue; }
      if (svg.startsWith('<?', lt)) { const e = svg.indexOf('?>', lt + 2); const end = e < 0 ? svg.length : e + 2; out += svg.slice(lt, end); i = end; continue; }
      let j = lt + 1, q = '';
      while (j < svg.length) { const c = svg[j]; if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '>') break; j++; }
      const end = j >= svg.length ? svg.length : j + 1;
      const tag = svg.slice(lt, end);
      const inner = tag.slice(1, -1);
      let k = 0, closing = false;
      if (inner[k] === '/') { closing = true; k++; }
      const ns = k;
      while (k < inner.length && /[A-Za-z0-9_.:-]/.test(inner[k])) k++;
      const name = inner.slice(ns, k);
      const rest = inner.slice(k);
      let tail = '', p = 0;
      while (p < rest.length) {
        const c = rest[p];
        if (c === '"' || c === "'") { const e = rest.indexOf(c, p + 1); const endq = e < 0 ? rest.length : e + 1; tail += rest.slice(p, endq); p = endq; continue; }
        if (/[A-Za-z_]/.test(c)) {
          let e = p + 1; while (e < rest.length && /[A-Za-z0-9_.:-]/.test(rest[e])) e++;
          const an = rest.slice(p, e);
          let z = e; while (z < rest.length && /\s/.test(rest[z])) z++;
          if (rest[z] === '=' && !an.toLowerCase().startsWith('xmlns') && !an.includes(':') && an.toLowerCase() !== 'id') tail += 's:' + an;
          else tail += an;
          p = e; continue;
        }
        tail += c; p++;
      }
      const qname = name.includes(':') ? name : `s:${name}`;
      if (closing) out += `</${qname}${tail}>`;
      else {
        const addS = firstOpen && !/\bxmlns:s\s*=/.test(tag);
        out += `<${qname}${addS ? ' xmlns:s="http://www.w3.org/2000/svg"' : ''}${tail}>`;
        firstOpen = false;
      }
      i = end;
    }
    return out;
  };
  const injectInsideRoot = (svg, before, after = '') => {
    let i = 0, openStart = -1, openEnd = -1;
    while (i < svg.length) {
      const lt = svg.indexOf('<', i);
      if (lt < 0) break;
      if (svg.startsWith('<!--', lt)) { const e = svg.indexOf('-->', lt + 4); if (e < 0) break; i = e + 3; continue; }
      if (svg.startsWith('<![CDATA[', lt)) { const e = svg.indexOf(']]>', lt + 9); if (e < 0) break; i = e + 3; continue; }
      if (svg.startsWith('<?', lt)) { const e = svg.indexOf('?>', lt + 2); if (e < 0) break; i = e + 2; continue; }
      if (svg.startsWith('<!', lt)) { const e = svg.indexOf('>', lt + 2); if (e < 0) break; i = e + 1; continue; }
      let j = lt + 1, q = '';
      while (j < svg.length) { const c = svg[j]; if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '>') break; j++; }
      if (j >= svg.length) break;
      if (svg[lt + 1] !== '/') { openStart = lt; openEnd = j + 1; break; }
      i = j + 1;
    }
    if (openStart < 0) return svg;
    const closeAt = svg.lastIndexOf('</');
    return svg.slice(0, openEnd) + before + svg.slice(openEnd, closeAt) + after + svg.slice(closeAt);
  };
  const useChain12 = '<svg xmlns="http://www.w3.org/2000/svg">' + Array.from({ length: 12 }, (_, i) => `<g id="g${i}"><use href="#g${i + 1}"/></g>`).join('') + '<g id="g12"/></svg>';
  const useCycleSvg = '<svg xmlns="http://www.w3.org/2000/svg"><use href="#top"/><defs><g id="s"><use href="#s"/></g><g id="l0"><rect/></g>' + Array.from({ length: 10 }, (_, i) => `<g id="l${i + 1}">` + `<use href="#l${i}"/>`.repeat(12) + '</g>').join('') + '<g id="top"><use href="#s"/><use href="#l10"/></g></defs></svg>';
  const useSplitChainSvg = '<svg xmlns="http://www.w3.org/2000/svg"><defs><g id="leaf"><rect width="2" height="2"/></g>' + Array.from({ length: 20 }, (_, i) => `<g id="g${i}"><use href="#leaf"/><use href="#g${i + 1}"/></g>`).join('') + '<g id="g20"><use href="#leaf"/></g></defs><use href="#g0"/></svg>';
  const useTreeSvg = '<svg xmlns="http://www.w3.org/2000/svg"><defs><g id="l0"><rect width="2" height="2"/></g>' + Array.from({ length: 7 }, (_, i) => `<g id="l${i + 1}">` + Array.from({ length: 12 }, () => `<use href="#l${i}"/>`).join('') + '</g>').join('') + '</defs><use href="#l7"/></svg>';
  const decoyUseChain = (nsDecl, attr) => '<svg xmlns="http://www.w3.org/2000/svg" ' + nsDecl + '>' + Array.from({ length: 12 }, (_, i) => `<g id="g${i}"><use ${attr}="#nothing" href="#g${i + 1}"/></g>`).join('') + '<g id="g12"/></svg>';
  const decoyIdChain = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:z="urn:z">' + Array.from({ length: 12 }, (_, i) => `<g z:id="q${i}" id="g${i}"><use href="#g${i + 1}"/></g>`).join('') + '<g id="g12"/></svg>';
  const decoyIdChainBefore = (nsDecl, attr) => '<svg xmlns="http://www.w3.org/2000/svg"' + (nsDecl ? ' ' + nsDecl : '') + '>' + Array.from({ length: 13 }, (_, i) => `<g ${attr}="g${i}"/>`).join('') + Array.from({ length: 12 }, (_, i) => `<g id="g${i}"><use href="#g${i + 1}"/></g>`).join('') + '<g id="g12"/></svg>';
  const decoyIdTreeBefore = (nsDecl, attr) => {
    const head = '<svg xmlns="http://www.w3.org/2000/svg"' + (nsDecl ? ' ' + nsDecl : '') + '>';
    const body = useTreeSvg.slice(useTreeSvg.indexOf('>') + 1);
    return head + Array.from({ length: 8 }, (_, i) => `<g ${attr}="l${i}"/>`).join('') + body;
  };
  const hrefRuleMessage = 'the logo SVG has an href that is not a plain fragment or an embedded raster';
  const pathRefMessage = 'the logo SVG has a character reference in path data, points or transform';
  const refusalSamples = [
    { name: 'text element', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"><text x="4" y="28">Logo</text></svg>', want: 'the logo SVG contains text' },
    { name: 'script element', svg: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', want: 'the given logo SVG contains a script' },
    { name: 'event attribute', svg: '<svg xmlns="http://www.w3.org/2000/svg" onload="window.x=1"><rect width="10" height="10"/></svg>', want: 'the given logo SVG contains a script' },
    { name: 'javascript href', svg: '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect width="10" height="10"/></a></svg>', want: 'the given logo SVG contains a script' },
    { name: 'malformed tag', svg: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"></svg>', want: 'the logo is not a well-formed SVG' },
    { name: 'quoted attribute followed by onload', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="56"a=">"onload="window.x=1"><rect width="40" height="40" fill="#e0a84a"/></svg>', want: 'the logo is not a well-formed SVG' },
    { name: 'size bound', svg: '<svg xmlns="http://www.w3.org/2000/svg"><!--' + 'a'.repeat(600000) + '--><rect width="10" height="10"/></svg>', want: 'the logo SVG is larger than 524288 bytes' },
    { name: 'nesting bound', svg: '<svg xmlns="http://www.w3.org/2000/svg">' + '<g>'.repeat(70) + '<rect width="1" height="1"/>' + '</g>'.repeat(70) + '</svg>', want: 'the logo SVG nests deeper than 64 levels' },
    { name: 'path bound', svg: '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0 ' + 'L1 1 '.repeat(6000) + '"/></svg>', want: 'the logo SVG has a path longer than 20000 characters' },
    { name: 'use chain bound', svg: useChain12, want: 'the logo SVG has a use chain longer than 8' },
    { name: 'use split chain bound', svg: useSplitChainSvg, want: 'the logo SVG has a use chain longer than 8' },
    { name: 'use chain cycle', svg: useCycleSvg, want: 'the logo SVG has a use chain that refers to itself' },
    { name: 'expanded use tree', svg: useTreeSvg, want: 'the logo SVG expands to more than 2000 elements' },
    { name: 'element count bound', svg: '<svg xmlns="http://www.w3.org/2000/svg">' + '<rect width="1" height="1"/>'.repeat(2100) + '</svg>', want: 'the logo SVG has more than 2000 elements' },
    { name: 'underscore element count bound', svg: '<svg xmlns="http://www.w3.org/2000/svg">' + '<_x width="1" height="1"/>'.repeat(2100) + '</svg>', want: 'the logo SVG has more than 2000 elements' },
    { name: 'decoy xlink:href before href in a use chain', svg: decoyUseChain('xmlns:xlink="http://www.w3.org/1999/xlink"', 'xlink:href'), want: 'the logo SVG has a use chain longer than 8' },
    { name: 'decoy z:href before href in a use chain', svg: decoyUseChain('xmlns:z="urn:z"', 'z:href'), want: 'the logo SVG has a use chain longer than 8' },
    { name: 'decoy z:id before id on a use chain', svg: decoyIdChain, want: 'the logo SVG has a use chain longer than 8' },
    { name: 'decoy z:id elements before a use chain', svg: decoyIdChainBefore('xmlns:z="urn:z"', 'z:id'), want: 'the logo SVG has a use chain longer than 8' },
    { name: 'decoy xml:id elements before a use chain', svg: decoyIdChainBefore('', 'xml:id'), want: 'the logo SVG has a use chain longer than 8' },
    { name: 'decoy s:id bound to the SVG namespace before a use chain', svg: decoyIdChainBefore('xmlns:s="http://www.w3.org/2000/svg"', 's:id'), want: 'the logo SVG has a use chain longer than 8' },
    { name: 'decoy z:id elements before the expanded use tree', svg: decoyIdTreeBefore('xmlns:z="urn:z"', 'z:id'), want: 'the logo SVG expands to more than 2000 elements' },
    { name: 'javascript in style text', svg: '<svg xmlns="http://www.w3.org/2000/svg"><style>a{fill:url(javascript:a())}</style></svg>', want: 'the given logo SVG contains a script' },
    { name: 'javascript in style text before a child element', svg: '<svg xmlns="http://www.w3.org/2000/svg"><style>a{fill:url(javascript:a())}<g/></style></svg>', want: 'the given logo SVG contains a script' },
    { name: 'javascript in nested style text', svg: '<svg xmlns="http://www.w3.org/2000/svg"><style><style>a{fill:url(javascript:a())}</style></style></svg>', want: 'the given logo SVG contains a script' },
    { name: 'javascript in style CDATA', svg: '<svg xmlns="http://www.w3.org/2000/svg"><style><![CDATA[a{fill:url(javascript:a())}]]></style></svg>', want: 'the given logo SVG contains a script' },
    { name: 'javascript in CDATA', svg: '<svg xmlns="http://www.w3.org/2000/svg"><![CDATA[javascript:a()]]></svg>', want: 'the given logo SVG contains a script' },
    { name: 'javascript in processing instruction content', svg: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/><?xml-stylesheet href="javascript:a()"?></svg>', want: 'the given logo SVG contains a script' },
    { name: 'decoy z:d before a long d', svg: '<svg xmlns="http://www.w3.org/2000/svg" xmlns:z="urn:z"><path z:d="M0 0" d="M0 0 ' + 'L1 1 '.repeat(6000) + '"/></svg>', want: 'the logo SVG has a path longer than 20000 characters' },
    { name: 'XML declaration with another encoding', svg: '<?xml version="1.0" encoding="ISO-2022-JP"?><svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>', want: 'the logo SVG has an XML declaration with an encoding other than UTF-8 or US-ASCII' },
    { name: 'XML declaration after a comment', svg: '<!-- lead --><?xml version="1.0" encoding="ISO-2022-JP"?><svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>', want: 'the logo is not a well-formed SVG' },
    { name: 'href percent sign', svg: '<svg xmlns="http://www.w3.org/2000/svg"><use href="#%61N"/><g id="aN"/></svg>', want: hrefRuleMessage },
    { name: 'href character reference', svg: '<svg xmlns="http://www.w3.org/2000/svg"><use href="&#35;aN"/><g id="aN"/></svg>', want: hrefRuleMessage },
    { name: 'href line end', svg: '<svg xmlns="http://www.w3.org/2000/svg"><use href="#aN\n"/><g id="aN"/></svg>', want: hrefRuleMessage },
    { name: 'href leading space', svg: '<svg xmlns="http://www.w3.org/2000/svg"><use href=" #aN"/><g id="aN"/></svg>', want: hrefRuleMessage },
    { name: 'javascript href with character reference', svg: '<svg xmlns="http://www.w3.org/2000/svg"><a href="&#106;avascript:alert(1)"><rect width="10" height="10"/></a></svg>', want: 'the given logo SVG contains a script' },
    { name: 'javascript href with tab reference', svg: '<svg xmlns="http://www.w3.org/2000/svg"><a href="java&#9;script:alert(1)"><rect width="10" height="10"/></a></svg>', want: 'the given logo SVG contains a script' },
    { name: 'path character reference', svg: '<svg xmlns="http://www.w3.org/2000/svg"><path d="M&#48; 0"/></svg>', want: pathRefMessage },
    { name: 'points character reference', svg: '<svg xmlns="http://www.w3.org/2000/svg"><polygon points="0,&#48; 1,1"/></svg>', want: pathRefMessage },
    { name: 'transform character reference', svg: '<svg xmlns="http://www.w3.org/2000/svg"><g transform="translate(&#49;)"><rect width="1" height="1"/></g></svg>', want: pathRefMessage },
  ];
  for (const s of refusalSamples) {
    const plain = logoFileIssue('logo.svg', Buffer.from(s.svg, 'utf8'), { given: true });
    ok(!!plain && plain.includes(s.want), `${s.name} gives its refusal`, plain);
    const variants = [
      ['prefixed', prefixSvg(s.svg)],
      ['behind a processing instruction', injectInsideRoot(s.svg, '<?x ><!-- ?>', '<!-- -->')],
      ['behind a comment that looks like an open tag', injectInsideRoot(s.svg, '<!-- <g> -->')],
    ];
    for (const [label, svg] of variants) {
      const got = logoFileIssue('logo.svg', Buffer.from(svg, 'utf8'), { given: true });
      ok(got === plain, `${s.name} ${label} gives the same refusal`, `${got} vs ${plain}`);
    }
  }
  const invalidUtf8 = Buffer.concat([
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" fill="#', 'utf8'),
    Buffer.from([0xff, 0xfe]),
    Buffer.from('"/></svg>', 'utf8'),
  ]);
  const badUtf8 = logoFileIssue('logo.svg', invalidUtf8, { given: true });
  ok(!!badUtf8 && badUtf8.includes('not valid UTF-8'), 'bytes that are not valid UTF-8 are refused', badUtf8);
  const acceptedSamples = [
    { name: 'href with xlink:href', svg: '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><defs><rect id="a" width="10" height="10"/></defs><use xlink:href="#a" href="#a"/></svg>' },
    { name: 'sodipodi:type attribute', svg: '<svg xmlns="http://www.w3.org/2000/svg" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"><rect sodipodi:type="arc" width="10" height="10" fill="#1d6f42"/></svg>' },
    { name: '&quot; in a style', svg: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" style="fill:#1d6f42;font-family:&quot;Foo&quot;"/></svg>' },
    { name: 'XML declaration with UTF-8', svg: '<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>' },
    { name: 'XML declaration with US-ASCII', svg: '<?xml version="1.0" encoding="US-ASCII"?><svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>' },
    { name: 'XML declaration with no encoding', svg: '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>' },
    { name: 'leading comment before the root', svg: '<!-- lead --><svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>' },
    { name: 'prefixed root', svg: '<s:svg xmlns:s="http://www.w3.org/2000/svg"><s:rect width="10" height="10"/></s:svg>' },
    { name: 'valid UTF-8 comment', svg: '<svg xmlns="http://www.w3.org/2000/svg"><!-- café --><rect width="10" height="10"/></svg>' },
    { name: 'id character reference decoded', svg: '<svg xmlns="http://www.w3.org/2000/svg"><use href="#aN"/><g id="&#97;N"/></svg>' },
    { name: 'embedded raster href', svg: '<svg xmlns="http://www.w3.org/2000/svg"><image width="10" height="10" href="data:image/png;base64,AAAA"/></svg>' },
    { name: 'xmlns:one declaration', svg: '<svg xmlns="http://www.w3.org/2000/svg" xmlns:one="urn:one"><rect width="10" height="10"/></svg>' },
    { name: 'embedded raster href with literal line breaks', svg: '<svg xmlns="http://www.w3.org/2000/svg"><image width="10" height="10" href="data:image/png;base64,AAAA\nBBBB"/></svg>' },
    { name: 'embedded raster href with whitespace references', svg: '<svg xmlns="http://www.w3.org/2000/svg"><image width="10" height="10" href="data:image/png;base64,AA&#9;AA&#10;BB&#13;CC&#32;DD"/></svg>' },
    { name: 'path data whitespace references', svg: '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0&#10;L10 10&#9;Z" fill="#1d6f42"/></svg>' },
    { name: 'points whitespace reference', svg: '<svg xmlns="http://www.w3.org/2000/svg"><polygon points="0,0&#10;10,10 0,10" fill="#1d6f42"/></svg>' },
    { name: 'transform whitespace reference', svg: '<svg xmlns="http://www.w3.org/2000/svg"><g transform="translate(&#32;5 5)"><rect width="10" height="10"/></g></svg>' },
    { name: 'Unicode id referenced by href', svg: '<svg xmlns="http://www.w3.org/2000/svg"><use href="#图层"/><g id="图层"/></svg>' },
    { name: 'accented id referenced by href', svg: '<svg xmlns="http://www.w3.org/2000/svg"><use href="#café"/><g id="café"/></svg>' },
    { name: 'link around the mark with an external href', svg: '<svg xmlns="http://www.w3.org/2000/svg"><a href="https://example.com"><rect width="10" height="10" fill="#1d6f42"/></a></svg>' },
  ];
  for (const s of acceptedSamples) {
    const plain = logoFileIssue('logo.svg', Buffer.from(s.svg, 'utf8'), { given: true });
    ok(plain === null, `${s.name} is accepted`, plain);
    const variants = [
      ['prefixed', prefixSvg(s.svg)],
      ['behind a processing instruction', injectInsideRoot(s.svg, '<?x ><!-- ?>', '<!-- -->')],
      ['behind a comment that looks like an open tag', injectInsideRoot(s.svg, '<!-- <g> -->')],
    ];
    for (const [label, svg] of variants) {
      const got = logoFileIssue('logo.svg', Buffer.from(svg, 'utf8'), { given: true });
      ok(got === null, `${s.name} ${label} is accepted`, got);
    }
  }
  const nsHeavy = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g' + Array.from({ length: 10500 }, (_, i) => ` xmlns:a${i}="u${i}"`).join('') + '>' + Array.from({ length: 1900 }, (_, i) => `<g xmlns:b${i}="v${i}"/>`).join('') + '<path d="M0 0h10v10z"/></g></svg>';
  const nsStart = Date.now();
  const nsIssue = logoFileIssue('logo.svg', Buffer.from(nsHeavy, 'utf8'), { given: true });
  const nsMs = Date.now() - nsStart;
  ok(nsIssue === null && nsMs < 500, 'a logo with 10,500 namespace declarations on one element reads in under 0.5 s', `${nsMs} ms, ${nsIssue}`);
  for (const [label, count, limit] of [['8,000', 8000, 500], ['34,000', 34000, 1000]]) {
    const nestedStyle = '<svg xmlns="http://www.w3.org/2000/svg">' + '<style>'.repeat(count) + '</style>'.repeat(count) + '</svg>';
    const styleStart = Date.now();
    const styleIssue = logoFileIssue('logo.svg', Buffer.from(nestedStyle, 'utf8'), { given: true });
    const styleMs = Date.now() - styleStart;
    ok(styleIssue === 'the logo SVG nests deeper than 64 levels' && styleMs < limit, `nested style elements (${label}) answer in under ${limit / 1000} s with the depth refusal`, `${styleMs} ms, ${styleIssue}`);
  }
  const pictureWithRef = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><path d="M0 0&#10;L1 1"/></svg>', 'utf8');
  ok(svgWellFormed(pictureWithRef), 'a picture SVG with a whitespace character reference is well formed');
  ok(imageAspect(pictureWithRef, '.svg') === 2, 'a picture SVG with a whitespace character reference keeps its aspect', String(imageAspect(pictureWithRef, '.svg')));
  const pictureWithDigitRef = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><path d="M&#48; 0"/></svg>', 'utf8');
  ok(svgWellFormed(pictureWithDigitRef), 'a picture SVG with a character reference in path data is well formed');
  ok(imageAspect(pictureWithDigitRef, '.svg') === 2, 'a picture SVG with a character reference in path data keeps its aspect', String(imageAspect(pictureWithDigitRef, '.svg')));
  const sizedSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 200 50"><rect width="100" height="100"/></svg>', 'utf8');
  ok(imageAspect(sizedSvg, '.svg') === 1, 'imageAspect takes width and height before viewBox', String(imageAspect(sizedSvg, '.svg')));
  const relativeSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 200 50"><rect width="100" height="100"/></svg>', 'utf8');
  ok(imageAspect(relativeSvg, '.svg') === 4, 'imageAspect falls back to viewBox when width and height are relative', String(imageAspect(relativeSvg, '.svg')));
  const renderDir = path.join(tmp, 'render-leading-comment'); fs.mkdirSync(renderDir, { recursive: true });
  fs.writeFileSync(path.join(renderDir, 'logo.svg'), '<!-- <svg> --><svg width="10" height="10"><rect width="10" height="10" fill="#1d6f42"/></svg>', 'utf8');
  const renderRt = { dir: renderDir, baseDir: renderDir, source: { name: 'Probe' }, material: { colors: { emphasis: { value: '#1d6f42' } }, parts: { emphasis: { color: { value: 'emphasis' } } } } };
  const renderMarkup = logoMarkup(renderRt, { kind: 'img', file: 'logo.svg' });
  const renderData = /src="data:image\/svg\+xml;base64,([^"]+)"/.exec(renderMarkup);
  const renderText = renderData ? Buffer.from(renderData[1], 'base64').toString('utf8') : '';
  ok(renderText.startsWith('<!-- <svg> --><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">'), 'render adds the namespace to the real root, not to a "<svg" in a leading comment', renderText.slice(0, 140));

  const browser = await pw.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 860, height: 695 } });
    const rowHtml = (r) => `<div class="row"><div class="name">${esc(r.id)}</div><img class="i80" src="${r.href}"><img class="i32" src="${r.href}"><img class="i16" src="${r.href}"><div class="tab light"><img class="i16" src="${r.href}"><span>AI support proposal</span></div><div class="tab dark"><img class="i16" src="${r.href}"><span>AI support proposal</span></div></div>`;
    const sheet = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#fcfcfc;color:#222;font:600 13px/1 system-ui,sans-serif}.sheet{padding:9px 8px}.row{display:grid;grid-template-columns:86px 92px 44px 28px 1fr 1fr;align-items:center;gap:10px;height:97px;background:#eef0f3;border-radius:10px;margin-bottom:2px;padding:0 16px;box-sizing:border-box}.name{font-size:12px}.i80{width:80px;height:80px;display:block}.i32{width:32px;height:32px;display:block}.i16{width:16px;height:16px;display:block}.tab{display:flex;align-items:center;gap:8px;height:30px;border-radius:6px;padding:0 12px;box-sizing:border-box;font-weight:500;font-size:12px}.tab.light{background:#fff;color:#222}.tab.dark{background:#2b2b2b;color:#f2f2f2}</style><div class="sheet">${shown.map(rowHtml).join('')}</div>`;
    fs.writeFileSync(path.join(tmp, 'contact-sheet.html'), sheet, 'utf8');
    await page.setContent(sheet, { waitUntil: 'load' });
    await page.screenshot({ path: path.join(shotsDir, 'tab-icons.png'), fullPage: true });
    for (const c of probeDraws) {
      if (!c.href) { ok(false, `${c.name} probe icon could not be drawn`, 'no icon link'); continue; }
      const d = await page.evaluate(async (href) => {
        const img = new Image(); img.src = href;
        try { await img.decode(); } catch { return { ok: false }; }
        const size = 64, cv = document.createElement('canvas'); cv.width = size; cv.height = size;
        const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0, size, size);
        const px = ctx.getImageData(0, 0, size, size).data;
        let painted = 0, green = 0, gx0 = size, gx1 = -1, gy0 = size, gy1 = -1;
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
          const o = (y * size + x) * 4;
          if (px[o + 3] <= 40) continue;
          painted++;
          if (Math.abs(px[o] - 29) <= 24 && Math.abs(px[o + 1] - 111) <= 24 && Math.abs(px[o + 2] - 66) <= 24) {
            green++;
            if (x < gx0) gx0 = x; if (x > gx1) gx1 = x; if (y < gy0) gy0 = y; if (y > gy1) gy1 = y;
          }
        }
        return { ok: true, painted, green, gw: gx1 - gx0 + 1, gh: gy1 - gy0 + 1 };
      }, c.href);
      ok(d.ok, `${c.name} probe icon draws in Chromium`, JSON.stringify(d));
      ok(d.ok && d.green > 0 && d.green >= d.painted * 0.8, `${c.name} probe icon draws in the logo's own colour`, JSON.stringify(d));
      if (c.mode === 'tall') ok(d.ok && d.gw >= 48 && d.gh >= 48, 'tall canvas probe mark fills its square instead of a third of it', JSON.stringify(d));
    }
    for (const c of directForms) {
      const r = await page.evaluate(async ({ href, ownB64, W, H }) => {
        const img = new Image(); img.src = href;
        try { await img.decode(); } catch { return { ok: false }; }
        const bin = atob(ownB64); const o = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i);
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, W, H); ctx.drawImage(img, 0, 0, W, H);
        const b = ctx.getImageData(0, 0, W, H).data;
        let both = 0, uni = 0, csum = 0, cn = 0, bad = 0;
        for (let i = 0; i < W * H; i++) {
          const oo = o[i * 4 + 3] > 20, ba = b[i * 4 + 3] > 20;
          if (oo || ba) uni++;
          if (oo && ba) both++;
          if (oo && ba && b[i * 4 + 3] >= 200 && o[i * 4 + 3] >= 128) {
            const diff = Math.abs(o[i * 4] - b[i * 4]) + Math.abs(o[i * 4 + 1] - b[i * 4 + 1]) + Math.abs(o[i * 4 + 2] - b[i * 4 + 2]);
            csum += diff; cn++; if (diff > 160) bad++;
          }
        }
        return { ok: true, iou: uni ? both / uni : 0, colorMean: cn ? csum / cn : 0, badFrac: cn ? bad / cn : 0, cn };
      }, { href: c.href, ownB64: c.ownB64, W: c.W, H: c.H });
      ok(r.ok && r.iou >= 0.8 && r.colorMean <= 45 && r.badFrac <= 0.12, `${c.name} drawing matches Chromium within tolerance`, JSON.stringify(r));
    }
    const piForm = svgForms.find((c) => c.name === 'processing instruction containing comment open');
    if (piForm) {
      const b64 = Buffer.from(piForm.svg, 'utf8').toString('base64');
      const px = await page.evaluate(async (b64) => {
        const img = new Image(); img.src = 'data:image/svg+xml;base64,' + b64;
        try { await img.decode(); } catch { return null; }
        const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
        const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0, 64, 64);
        const d = ctx.getImageData(32, 32, 1, 1).data;
        return [d[0], d[1], d[2], d[3]];
      }, b64);
      ok(!!px && px[0] > 200 && px[1] < 60 && px[2] < 60 && px[3] > 200, 'Chromium draws the processing instruction form as solid red, so its icon takes the small slide', JSON.stringify(px));
    }
  } finally { await browser.close(); }
  console.log('\nTab icon: Deck\'s own, the symbol cut from their logo, or a small slide in their main colour');
  console.log(`tab icon proof: ${checks - fail.length} of ${checks} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}; sheet ${path.join(shotsDir, 'tab-icons.png')}`);
  if (fail.length) failures.push('tab icon proof');
}
await lumaquillSlidesProof();
await eyebrowCoverProof();
await quoteProof();
await overfullProof();
await tabIconProof();
await faithProof();
await closingProof();
await coverRowProof();
await coverFactsProof();
await figurePrintProof();
await shapePrintProof();
await chapterRowProof();
console.log(`total: ${looks} looks, ${totalDecks} decks, ${totalPass} pass, ${totalFlagged} flagged, ${totalNotRun} not run`);
process.exitCode = looks && failures.length === 0 ? 0 : 1;
