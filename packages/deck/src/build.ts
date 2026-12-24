// Builds the package payload: the template folders, deck-chassis.html (no slides), deck-guidebook.html
// (every layout, full size), meta.json, the skill's files, examples and agents/openai.yaml.
import fs from 'node:fs';
import path from 'node:path';
import { PACKAGE_ROOT, PAYLOAD, VERSION } from './config.ts';
import guidePages, { type GuidePage } from './guide.ts';
import { resolveTemplate } from './template/load.ts';
import { renderCss, renderFonts, templateMetaTags } from './template/render.ts';
import { tabIcon } from './template/icon.ts';
import { htmlAttr } from './template/writers.ts';

const assets = path.join(PACKAGE_ROOT, 'assets');
const read = (f: string): string => fs.readFileSync(path.join(assets, f), 'utf8');

interface FamilySnapshot { icons: Record<string, string>; light: string }
const { icons, light } = JSON.parse(read('family.json')) as FamilySnapshot;
const esc = (s: unknown): string => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export const section = (p: GuidePage): string => `<section class="slide${p.cls ? ' ' + p.cls : ''}" data-slide-id="${p.id}" data-chapter="${esc(p.chapter)}"${p.ground ? ` data-ground="${p.ground}"` : ''} aria-label="${esc(p.title)}">
${p.before ? p.before + '\n' : ''}${p.head === false ? '' : `<header class="head"><h2>${esc(p.title)}</h2></header>\n`}<div class="stage">${p.under ? `<div class="under">${p.stage}<ol>${p.under.map((u) => `<li>${u}</li>`).join('')}</ol></div>` : p.stage}</div>${p.source ? `\n<p class="source">${p.source}</p>` : ''}${p.notes ? `\n<aside class="notes" hidden>${p.notes}</aside>` : ''}
</section>`;

const chassisTemplate = `<!doctype html>
<!-- Offline presentation ${VERSION} · 1440 x 810 -->
<html lang="en" data-product="general">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>zz-deck</title>
<!--TEMPLATE_ICON-->
<style>
${read('deck.css').replace('/*THEME*/', '')}
${read('viewer.css')}
${read('doc.css')}
/*TEMPLATE*/
</style>
<!--TEMPLATE_FONTS-->
<!--TEMPLATE_META-->
</head>
<body>
<main id="stage">
<!-- deck:content -->
</main>
<!-- deck:doc -->
<script>
${read('figures.js')}</script>
<script>
${read('deck.js').replace('/*DOOR*/', () => read('door.js').replace('/*FORMS*/', () => read('forms.js'))).replace('/*REMARKS*/', () => read('remarks.js')).replace('/*ICONS*/{}', JSON.stringify(icons)).replace('/*LIGHT*/""', JSON.stringify(light))}</script>
</body>
</html>
`;

export const figureTypes: string[] = new Function('document', read('figures.js') + ';return Fig.types')(
  { documentElement: { lang: 'en' }, createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 0 }) }) }) }) as string[];

function filesUnder(dir: string, base = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? filesUnder(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  }).sort();
}

export function writePayload(): void {
  fs.rmSync(PAYLOAD, { recursive: true, force: true });
  fs.mkdirSync(path.join(PAYLOAD, 'agents'), { recursive: true });
  fs.cpSync(path.join(assets, 'templates'), path.join(PAYLOAD, 'templates'), { recursive: true });
  fs.cpSync(path.join(assets, 'standins'), path.join(PAYLOAD, 'standins'), { recursive: true });
  fs.copyFileSync(path.join(assets, 'family.json'), path.join(PAYLOAD, 'family.json'));
  fs.copyFileSync(path.join(assets, 'deck-icon.svg'), path.join(PAYLOAD, 'deck-icon.svg'));
  // pdf.js: its two built files and licence, copied from the pinned dev dependency into the payload.
  const pdfjs = path.resolve(PACKAGE_ROOT, '../../node_modules/pdfjs-dist');
  const pdfOut = path.join(PAYLOAD, 'pdfjs');
  fs.mkdirSync(pdfOut, { recursive: true });
  for (const [from, to] of [['build/pdf.min.mjs', 'pdf.min.mjs'], ['build/pdf.worker.min.mjs', 'pdf.worker.min.mjs'], ['legacy/build/pdf.mjs', 'pdf-legacy.mjs'], ['LICENSE', 'LICENSE']] as const) {
    const src = path.join(pdfjs, from);
    if (!fs.existsSync(src)) throw new Error(`pdfjs-dist is not installed at ${pdfjs}`);
    fs.copyFileSync(src, path.join(pdfOut, to));
  }
  // HarfBuzz's subsetter, the harfbuzzjs licence and HarfBuzz's own COPYING, bundled for cutting learned look fonts.
  const harfbuzz = path.resolve(PACKAGE_ROOT, '../../node_modules/harfbuzzjs');
  const hbOut = path.join(PAYLOAD, 'harfbuzz');
  fs.mkdirSync(hbOut, { recursive: true });
  for (const [from, to] of [['dist/harfbuzz-subset.wasm', 'harfbuzz-subset.wasm'], ['LICENSE', 'LICENSE']] as const) {
    const src = path.join(harfbuzz, from);
    if (!fs.existsSync(src)) throw new Error(`harfbuzzjs is not installed at ${harfbuzz}`);
    fs.copyFileSync(src, path.join(hbOut, to));
  }
  fs.copyFileSync(path.join(assets, 'harfbuzz', 'COPYING'), path.join(hbOut, 'COPYING'));
  fs.writeFileSync(path.join(PAYLOAD, 'deck-chassis.html'), chassisTemplate);
  fs.copyFileSync(path.join(assets, 'openai.yaml'), path.join(PAYLOAD, 'agents', 'openai.yaml'));
  // A finished example for each story and language: its brief, its article, its slides, and the template it uses.
  const stories: Record<string, string[]> = {}, draftWords: Record<string, unknown> = {};
  for (const lang of ['zh-CN', 'en-US']) {
    draftWords[lang] = JSON.parse(read(`locales/${lang}/draft.json`));
    for (const story of ['talk', 'product']) {
      const from = path.join(assets, 'locales', lang, story), to = path.join(PAYLOAD, 'examples', story + '.' + lang);
      stories[story + '.' + lang] = filesUnder(from);
      for (const f of stories[story + '.' + lang]!) {
        fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true });
        fs.copyFileSync(path.join(from, f), path.join(to, f));
      }
    }
  }
  // The layout that draws each figure type: the one with the type's own name, or the first that gives the figure the whole stage.
  const layoutFigure: Record<string, string> = {}, figureLayout: Record<string, string> = {};
  for (const p of guidePages) {
    const t = String(p.stage).match(/data-fig="([a-z]+)"/)?.[1];
    if (t) layoutFigure[p.id] = t;
  }
  for (const t of new Set(Object.values(layoutFigure))) {
    const ids = Object.keys(layoutFigure).filter((id) => layoutFigure[id] === t);
    figureLayout[t] = ids.includes(t) ? t : ids.find((id) => /^<figure/.test(String(guidePages.find((p) => p.id === id)!.stage).trim())) || ids[0]!;
  }
  for (const f of ['SKILL.md', 'figures.md', 'article.md']) {
    const text = read(f).replaceAll('{{VERSION}}', VERSION);
    fs.writeFileSync(path.join(PAYLOAD, f), text);
  }
  fs.writeFileSync(path.join(PAYLOAD, 'meta.json'), JSON.stringify({ version: VERSION, figures: figureTypes, figureLayout, layoutFigure, draftWords, stories }, null, 2) + '\n');
  const guide = guidePages;
  if (new Set(guide.map((g) => g.id)).size !== guide.length) throw new Error('duplicate id');
  const html = assemble(guide, { name: 'zz-deck', guide: true, summary: 'Every layout at full size.' });
  fs.writeFileSync(path.join(PAYLOAD, 'deck-guidebook.html'), html);
}

export function assemble(pages: (GuidePage & { layout?: string; use?: string; avoid?: string; limits?: string })[], { name, lang = 'en', guide = false, summary = '' }: { name: string; lang?: string; guide?: boolean; summary?: string }): string {
  const rt = resolveTemplate(path.join(PAYLOAD, 'templates', 'general'));
  const man = { name, version: VERSION, summary, guide, slides: pages.map(({ id, chapter, title, layout, job, use, avoid, limits }, i) => ({ number: i + 1, id, chapter, title, layout, job, use, avoid, limits })) };
  const body = pages.map(section).join('\n\n') + `\n<script id="deck-manifest" type="application/json">${JSON.stringify(man, null, 1).replace(/</g, '\\u003c')}</script>`;
  return chassisTemplate
    .replace('/*TEMPLATE*/', () => renderCss(rt))
    .replace('<!--TEMPLATE_FONTS-->', () => renderFonts(rt))
    .replace('<!--TEMPLATE_META-->', () => templateMetaTags(rt))
    .replace('<!--TEMPLATE_ICON-->', () => `<link rel="icon" href="${tabIcon(rt)}">`)
    .replace('<!-- deck:doc -->\n', '')
    .replace('<!-- deck:content -->', () => body)
    .replace('<html lang="en" data-product="general">', `<html lang="${lang}" data-product="${htmlAttr(rt.source.id)}">`)
    .replace('<title>zz-deck</title>', `<title>${esc(name)}</title>`);
}

if (process.argv[1] === import.meta.filename) {
  writePayload();
  console.log(`${guidePages.length} pages ${VERSION}`);
}
