// template proof: one self-contained page showing their pages beside ours, the document and phone pages, every source and note.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CliExit } from '../fail.ts';
import { PAYLOAD } from '../config.ts';
import { build } from '../assemble.ts';
import { templateReport, hasTheirsPictures, missingPagesCommand, missingPagesNote } from './check.ts';
import { readLook, resolveTemplate } from './load.ts';
import { screenshot } from './pages.ts';
import { trackDir, untrackDir } from '../cleanup.ts';
import { htmlEsc } from './render.ts';
import { tabIcon } from './icon.ts';
import { cssColor } from './writers.ts';
import { hasStructure } from './structure.ts';
import type { From, LookJson } from './types.ts';

const TEXT = {
  'en-US': {
    title: 'Proof for',
    their: 'Theirs', ours: 'Ours', doc: 'The document page', phone: 'The phone page',
    structure: 'The structure learned', structureUse: 'A deck takes this order only when it is a new edition of this file. Otherwise it takes the look alone.', noStructure: 'No order of sections or slides was found in the file.',
    source: 'Source of every item', notes: 'Notes', none: 'No note: every value meets our standard, or is ours.',
    missing: 'No page picture in theirs/.',
    kinds: { cover: 'Cover', section: 'Section', content: 'Content', dark: 'Dark' } as Record<string, string>,
    sampleTitle: 'A fixed sample', sampleLede: 'Type, colour and the frame on four pages',
    sampleSection: 'What the sample shows', sampleClaim: 'One number carries the sample',
    sampleBody: 'The page shows how this look sets a claim, its evidence and its source.',
    sampleDark: 'The room reads the sentence.', sampleDarkLede: 'The look carries a dark statement, a section and a cover.',
    article: '# A fixed sample for this look\n\nThis sample is fictional. It exists so that a look can be seen on a cover, a section opener, a content slide and a dark statement.\n\n## What the sample shows\n\nThe sample shows how type, colour and the frame carry a deck.\n\n## The decision\n\nApprove four evenings for the fixed sample.\n',
  },
  'zh-CN': {
    title: '外观样张',
    their: '他们的页面', ours: '我们的页面', doc: '文档页', phone: '手机页',
    structure: '学到的结构', structureUse: '只有当新的演示是这份文件的新一期时，才按这个顺序做；其他时候只用外观。', noStructure: '文件里没有找到章节或页面的顺序。',
    source: '每一项的来源', notes: '备注', none: '没有备注：每个数值都符合我们的标准，或者是我们自己的。',
    missing: 'theirs/ 里没有页面图片。',
    kinds: { cover: '封面', section: '章节页', content: '内容页', dark: '深色页' } as Record<string, string>,
    sampleTitle: '固定样例', sampleLede: '四个页面上的字体、颜色与边框',
    sampleSection: '样例展示了什么', sampleClaim: '一个数字说明这个样例',
    sampleBody: '这一页展示这个外观如何排出主张、证据和出处。',
    sampleDark: '全场只读这一句。', sampleDarkLede: '这个外观还有深色陈述页、章节页和封面。',
    article: '# 这一外观的固定样例\n\n这是虚构的样例，用来在一个封面、一个章节页、一个内容页和一个深色陈述页上看这一外观。\n\n## 样例展示了什么\n\n样例展示了字体、颜色和边框怎样承载一份演示。\n\n## 决定\n\n批准四个晚上的固定样例。\n',
  },
};

function sampleSlides(lang: 'en-US' | 'zh-CN'): string {
  const t = TEXT[lang];
  return `<section class="slide" data-slide-id="sample-cover" data-chapter="${htmlEsc(t.sampleTitle)}" data-ground="paper" aria-label="${htmlEsc(t.sampleTitle)}">
<div class="stage"><div class="cover"><p class="eyebrow" data-sign></p><h1>${htmlEsc(t.sampleTitle)}</h1><p class="lede">${htmlEsc(t.sampleLede)}</p><p class="meta"><span>${htmlEsc(t.ours)}</span><span>template proof</span></p></div></div>
</section>

<section class="slide" data-slide-id="sample-section" data-chapter="${htmlEsc(t.sampleSection)}" data-ground="mist" aria-label="${htmlEsc(t.sampleSection)}">
<div class="stage"><div class="section"><span class="no">01</span><h1>${htmlEsc(t.sampleSection)}</h1></div></div>
</section>

<section class="slide" data-slide-id="sample-content" data-chapter="${htmlEsc(t.sampleSection)}" aria-label="${htmlEsc(t.sampleClaim)}">
<header class="head"><h2>${htmlEsc(t.sampleClaim)}</h2></header>
<div class="stage"><div class="split"><div class="copy"><p class="figure-no">42</p><p class="lede">${htmlEsc(t.sampleBody)}</p></div><div class="rows"><div class="row row--pair"><h3 class="em">23</h3><p class="lede">${htmlEsc(t.sampleBody)}</p></div><div class="row row--pair"><h3 class="em">9</h3><p class="lede">${htmlEsc(t.sampleBody)}</p></div></div></div></div>
<p class="source">Source: template proof</p>
</section>

<section class="slide" data-slide-id="sample-dark" data-chapter="${htmlEsc(t.sampleSection)}" data-ground="night" aria-label="${htmlEsc(t.sampleDark)}">
<div class="stage"><div class="statement"><h1>${htmlEsc(t.sampleDark)}</h1><p class="lede">${htmlEsc(t.sampleDarkLede)}</p></div></div>
</section>
`;
}

function provenance(v: unknown, into: Record<From, number>): void {
  if (Array.isArray(v)) { for (const x of v) provenance(x, into); return; }
  if (!v || typeof v !== 'object') return;
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o);
  const isValue = 'from' in o && (keys.every((k) => ['value', 'from', 'page'].includes(k)) || keys.every((k) => ['box', 'from', 'page'].includes(k)));
  if (isValue) { const f = o.from as From; if (f in into) into[f] += 1; return; }
  for (const x of Object.values(o)) provenance(x, into);
}
function froms(v: unknown): string {
  const c: Record<From, number> = { read: 0, measured: 0, chosen: 0, ours: 0, given: 0 };
  provenance(v, c);
  const parts: string[] = [];
  for (const f of ['read', 'measured', 'chosen', 'ours', 'given'] as From[]) if (c[f]) parts.push(`${f} (${c[f]})`);
  return parts.join(', ') || 'none';
}
function sourceLines(look: LookJson): string[] {
  const m = look.material, f = look.frame;
  const lines: string[] = [];
  lines.push(`Colours: ${froms(m.colors)}. Faces: ${froms(m.faces)}. Stacks: ${froms(m.stacks)}.`);
  lines.push(`Parts: ${froms(m.parts)}. Forms: table ${m.forms.table.from}; numbers ${m.forms.numbers.from}; section mark ${m.forms.sectionMark.from}.`);
  lines.push(`Text pairs: ${froms(m.textPairs)}. Corners: ${froms(m.corners)}. Shell: ${froms(m.shell)}. Logos: ${froms(m.logos)}.`);
  if (f) lines.push(`Frame: ${froms(f)}. Not drawn: ${f.not_drawn.length} line${f.not_drawn.length === 1 ? '' : 's'}.`);
  lines.push(`House lines: ${look.house.length}.`);
  if (look.source.learnedFrom) lines.push(`Learned from ${look.source.learnedFrom.name} (${look.source.learnedFrom.sha256.slice(0, 12)}…).`);
  return lines;
}

function structureHtml(look: LookJson, t: { structureUse: string; noStructure: string }): string {
  const s = look.structure;
  if (!hasStructure(s)) return `<div class="order"><p>${htmlEsc(t.noStructure)}</p></div>`;
  const holds = (h: string[]): string => (h.length ? ` <small>${htmlEsc(h.join(', '))}</small>` : '');
  const out = [`<p class="use">${htmlEsc(t.structureUse)}</p>`];
  if (s.document) {
    if (s.document.fields.length) out.push(`<p><small>${htmlEsc(s.document.fields.join(' · '))}</small></p>`);
    let no = 0;
    for (const x of s.document.sections) {
      if (x.level === 1 && !x.appendix) no += 1;
      out.push(`<p class="l${x.level}">${x.level === 1 && s.document.numbered && !x.appendix ? `${no}. ` : ''}${htmlEsc(x.heading)}${holds(x.holds)}</p>`);
    }
  }
  s.deck?.pages.forEach((p, i) => out.push(`<p><b class="role">${i + 1} ${htmlEsc(p.role)}</b>${htmlEsc(p.title)}${holds(p.holds)}</p>`));
  return `<div class="order">${out.join('')}</div>`;
}

function dataUri(file: string): string {
  const ext = path.extname(file).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.svg' ? 'image/svg+xml' : 'image/png';
  return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
}

export async function writeProof(folder: string, lang: 'zh-CN' | 'en-US', outFile: string): Promise<void> {
  const abs = path.resolve(folder);
  const t = TEXT[lang];
  if (!fs.existsSync(path.join(abs, 'look.json'))) throw new CliExit(`template proof: ${folder} has no look.json.`, 1);
  const report = templateReport(abs);
  const blocking = report.issues.filter((x) => x.file !== 'theirs/');
  const noPages = !hasTheirsPictures(abs);
  const proofMissingNote = lang === 'zh-CN' ? `theirs/ 里没有他们页面的图片；请运行：${missingPagesCommand(abs)}` : missingPagesNote(abs);
  if (blocking.length) {
    const lines = [`template proof: refused ${abs}`];
    if (noPages) lines.push(proofMissingNote);
    lines.push(...blocking.map((x) => `- ${x.file}: ${x.item}: ${x.message}`));
    throw new CliExit(lines.join('\n'), 1);
  }
  const rt = resolveTemplate(abs);
  const look = readLook(abs);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-proof-'));
  trackDir(tmp);
  try {
    const article = path.join(tmp, 'article.md'), slides = path.join(tmp, 'slides.html'), deck = path.join(tmp, 'proof-deck.html');
    fs.writeFileSync(article, t.article, 'utf8');
    fs.writeFileSync(slides, sampleSlides(lang), 'utf8');
    build({ slides, doc: article, lang, template: abs, out: deck, quiet: true, ignoreMissingPages: true });
    const base = pathToFileURL(deck).href;
    const ours: Record<string, string> = {};
    const ids = ['cover', 'section', 'content', 'dark'];
    for (let i = 0; i < ids.length; i++) {
      const kind = ids[i]!;
      const shot = path.join(tmp, `ours-${kind}.png`);
      if (await screenshot(base + `?shot=${i + 1}`, [1440, 810], shot)) ours[kind] = dataUri(shot);
    }
    const docShot = path.join(tmp, 'ours-doc.png');
    if (await screenshot(base + '?shot=doc', [1440, 1600], docShot)) ours.doc = dataUri(docShot);
    const phoneShot = path.join(tmp, 'ours-phone.png');
    if (await screenshot(base + '#sample-content', [390, 844], phoneShot)) ours.phone = dataUri(phoneShot);

    const theirPage = (name: string): string | null => {
      const file = path.join(abs, 'theirs', name);
      return fs.existsSync(file) ? dataUri(file) : null;
    };
    const k = rt.frame.kinds;
    const darkPage = k.section.dark.value && k.dark.ground.value === k.section.ground.value ? 2 : 1;
    const pageOf: Record<string, number> = { cover: 1, section: 2, content: 3, dark: darkPage };
    const slidePanels = look.frame?.slides?.answer === 'slides' ? look.frame.slides!.panels ?? [] : [];
    const panelOf = (kind: string): { page: number; box: [number, number, number, number]; page_pt: [number, number] } | null => {
      if (kind === 'cover') return slidePanels.find((x) => x.kind === 'cover') ?? null;
      if (kind === 'content') return slidePanels.find((x) => x.kind === 'content') ?? null;
      return null;
    };
    const rows = ids.map((kind) => {
      const panel = panelOf(kind);
      let left: string;
      if (panel) {
        const their = theirPage(`page-${panel.page}.png`);
        const [x0, y0, x1, y1] = panel.box, [pw, ph] = panel.page_pt;
        const pwPx = x1 - x0, phPx = y1 - y0;
        left = their
          ? `<div class="panel" style="aspect-ratio:${pwPx}/${phPx}"><img alt="${t.kinds[kind]} — ${t.their}" src="${their}" style="position:absolute;left:-${(x0 / pwPx * 100).toFixed(3)}%;width:${(pw / pwPx * 100).toFixed(3)}%;transform:translateY(-${((ph - y1) / ph * 100).toFixed(3)}%)"></div>`
          : `<p class="missing">${htmlEsc(t.missing)}</p>`;
      } else {
        const their = theirPage(`page-${pageOf[kind]}.png`);
        left = their ? `<img alt="${t.kinds[kind]} — ${t.their}" src="${their}">` : `<p class="missing">${htmlEsc(t.missing)}</p>`;
      }
      const right = ours[kind] ? `<img alt="${t.kinds[kind]} — ${t.ours}" src="${ours[kind]}">` : `<p class="missing">${htmlEsc(t.missing)}</p>`;
      return `<section class="pair"><h2>${htmlEsc(t.kinds[kind] ?? kind)}</h2><div class="two"><figure><figcaption>${htmlEsc(t.their)} · ${panel ? `page ${panel.page}, panel` : `page ${pageOf[kind]}`}</figcaption>${left}</figure><figure><figcaption>${htmlEsc(t.ours)}</figcaption>${right}</figure></div></section>`;
    }).join('\n');
    const docHtml = `<section class="pair"><h2>${htmlEsc(t.doc)}</h2>${ours.doc ? `<img alt="${htmlEsc(t.doc)}" src="${ours.doc}">` : `<p class="missing">${htmlEsc(t.missing)}</p>`}</section>
<section class="pair"><h2>${htmlEsc(t.phone)}</h2><div class="phone">${ours.phone ? `<img alt="${htmlEsc(t.phone)}" src="${ours.phone}">` : `<p class="missing">${htmlEsc(t.missing)}</p>`}</div></section>`;
    const notes = noPages ? [proofMissingNote, ...report.notes.filter((n) => n !== proofMissingNote && n !== missingPagesNote(abs))] : report.notes;
    const noteHtml = notes.length ? `<ul>${notes.map((n) => `<li>${htmlEsc(n)}</li>`).join('')}</ul>` : `<p>${htmlEsc(t.none)}</p>`;
    const family = JSON.parse(fs.readFileSync(path.join(PAYLOAD, 'family.json'), 'utf8')) as {
      family: { azurite: Record<string, string> };
      base: Record<string, string>;
    };
    const g = family.family.azurite;
    const vars = {
      ink: cssColor(family.base.ink), card: cssColor(g.whisper),
      quiet: cssColor(g['pigment-text']), paper: cssColor(g['pigment-soft']), line: cssColor(g['part-line']), accent: cssColor(g.pigment),
    };
    const html = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${htmlEsc(t.title)} ${htmlEsc(rt.source.name)}</title>
<link rel="icon" href="${tabIcon(rt)}">
<style>
:root{--ink:${vars.ink};--quiet:${vars.quiet};--paper:${vars.paper};--line:${vars.line};--accent:${vars.accent};--card:${vars.card}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"PingFang SC","Noto Sans SC",sans-serif;padding:32px}
main{max-width:1440px;margin:0 auto}
h1{font-size:34px;margin:0 0 6px}h2{font-size:20px;margin:34px 0 12px}
.meta{color:var(--quiet);margin:0 0 24px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:20px}
figure{margin:0;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:12px}
figcaption{font-weight:600;margin-bottom:8px}
img{display:block;width:100%;height:auto;border-radius:4px}
.panel{position:relative;overflow:hidden;border-radius:4px}.panel img{position:absolute;border-radius:0}
.phone{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:12px;width:min(390px,100%)}
.source,.notes{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:16px 20px}
.source p,.notes p,.notes li{margin:0 0 6px}
.order{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:16px 20px;columns:2;column-gap:40px}.order p{margin:0 0 6px;break-inside:avoid}.order p.use{column-span:all;margin-bottom:12px}
.order .l2{padding-left:20px}.order .l3{padding-left:40px}.order .l2,.order .l3,.order small{color:var(--quiet)}.order b.role{display:inline-block;min-width:88px;font-weight:600}
.missing{padding:24px;color:var(--quiet)}
@media(max-width:760px){.two{grid-template-columns:1fr}.order{columns:1}}
</style>
</head>
<body><main>
<h1>${htmlEsc(t.title)} ${htmlEsc(rt.source.name)}</h1>
<p class="meta">${htmlEsc(rt.source.learnedFrom ? rt.source.learnedFrom.name : '—')} · ${htmlEsc(lang)}</p>
${rows}
${docHtml}
${look.source.learnedFrom ? `<h2>${htmlEsc(t.structure)}</h2>
${structureHtml(look, t)}
` : ''}<h2>${htmlEsc(t.source)}</h2>
<div class="source">${sourceLines(look).map((l) => `<p>${htmlEsc(l)}</p>`).join('')}</div>
<h2>${htmlEsc(t.notes)}</h2>
<div class="notes">${noteHtml}</div>
</main></body>
</html>
`;
    fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
    fs.writeFileSync(outFile, html, 'utf8');
    console.log(`${outFile}  proof for ${rt.source.id} (${lang})${notes.length ? `, ${notes.length} note${notes.length === 1 ? '' : 's'}` : ''}.`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
    untrackDir(tmp);
  }
}
