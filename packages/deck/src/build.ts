// Builds the package payload: deck-chassis.html (no slides), deck-guidebook.html (every layout, full size),
// presets.json, meta.json, the skill's files, examples and agents/openai.yaml.
import fs from 'node:fs';
import path from 'node:path';
import { PACKAGE_ROOT, PAYLOAD } from './config.ts';
import guidePages, { type GuidePage } from './guide.ts';

const assets = path.join(PACKAGE_ROOT, 'assets');
const read = (f: string): string => fs.readFileSync(path.join(assets, f), 'utf8');
export const VERSION = '2.5.1';

interface Pigment {
  pigment: string;
  'pigment-text': string;
  'pigment-soft': string;
  whisper: string;
  'part-line': string;
  'part-1': string;
  'part-2': string;
  'part-3': string;
  'part-4': string;
}
interface FamilySnapshot {
  family: Record<string, Pigment>;
  signs: Record<string, string>;
  icons: Record<string, string>;
  light: string;
  base: Record<string, string>;
}

const { family, signs, icons, base, light } = JSON.parse(read('family.json')) as FamilySnapshot;
const PIG = Object.fromEntries(Object.entries(family).map(([key, v]) => [key, v.pigment]));

// OKLCH steps: the same lightness in every hue, so contrast is the same in every theme.
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const hue = (h: string): [number, number] => {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const c = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [Math.hypot(a, c), Math.atan2(c, a)];
};
const hex = (L: number, C: number, H: number): string => {
  const a = C * Math.cos(H), b = C * Math.sin(H);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return '#' + [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((v) => Math.round(Math.max(0, Math.min(1, gam(v))) * 255).toString(16).padStart(2, '0')).join('');
};
const theme = (key: string): Record<string, string> => {
  const p = family[key]!;
  const h = p.pigment;
  const { whisper, 'part-line': line, 'part-1': one, 'part-2': two, 'part-3': three, 'part-4': four } = p;
  const shared = { whisper, 'part-line': line, 'part-1': one, 'part-2': two, 'part-3': three, 'part-4': four, focus: p['pigment-text'] };
  const [C, H] = hue(h), k = Math.min(1, C / 0.085), t = (L: number, c: number) => hex(L, c * k, H);
  return { ...shared, accent: h, deep: t(0.43, 0.078), mid: t(0.655, 0.06), pale: t(0.855, 0.03), mist: p['pigment-soft'] };
};
const css = (o: Record<string, string>): string => Object.entries(o).map(([k, v]) => `--${k}:${v}`).join(';');
const themes = css({ ...base, ...theme('general') });
const presets = Object.fromEntries(Object.keys(PIG).filter((k) => k !== 'general').map((k) => [k, { css: css(theme(k)), sign: signs[k] }]));
const esc = (s: unknown): string => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export const section = (p: GuidePage): string => `<section class="slide${p.cls ? ' ' + p.cls : ''}" data-slide-id="${p.id}" data-chapter="${esc(p.chapter)}"${p.ground ? ` data-ground="${p.ground}"` : ''} aria-label="${esc(p.title)}">
${p.before ? p.before + '\n' : ''}${p.head === false ? '' : `<header class="head"><h2>${esc(p.title)}</h2></header>\n`}<div class="stage">${p.under ? `<div class="under">${p.stage}<ol>${p.under.map((u) => `<li>${u}</li>`).join('')}</ol></div>` : p.stage}</div>${p.source ? `\n<p class="source">${p.source}</p>` : ''}${p.notes ? `\n<aside class="notes" hidden>${p.notes}</aside>` : ''}
</section>`;

const chassis = `<!doctype html>
<!-- Offline presentation ${VERSION} · 1440 x 810 -->
<html lang="en" data-product="general">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ZZ Deck</title>
<style>
${read('deck.css').replace('/*THEME*/', themes + ';')}
${read('viewer.css')}
${read('doc.css')}
/*PROFILE*/
</style>
${read('fonts.html')}
</head>
<body>
<main id="stage">
<!-- ZZ:CONTENT -->
</main>
<!-- ZZ:DOC -->
<script>
${read('figures.js')}</script>
<script>
${read('deck.js').replace('/*DOOR*/', () => read('door.js').replace('/*FORMS*/', () => read('forms.js'))).replace('/*REMARKS*/', () => read('remarks.js')).replace('/*ICONS*/{}', JSON.stringify(icons)).replace('/*LIGHT*/""', JSON.stringify(light))}</script>
</body>
</html>
`;

export const figureTypes: string[] = new Function('document', read('figures.js') + ';return Fig.types')(
  { documentElement: { lang: 'en' }, createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 0 }) }) }) }) as string[];

export function writePayload(): void {
  fs.rmSync(PAYLOAD, { recursive: true, force: true });
  fs.mkdirSync(path.join(PAYLOAD, 'agents'), { recursive: true });
  fs.writeFileSync(path.join(PAYLOAD, 'deck-chassis.html'), chassis);
  fs.writeFileSync(path.join(PAYLOAD, 'presets.json'), JSON.stringify(presets));
  fs.copyFileSync(path.join(assets, 'openai.yaml'), path.join(PAYLOAD, 'agents', 'openai.yaml'));
  // A finished example for each story and language: its brief, its article and its slides, which cite the article.
  const stories: Record<string, string[]> = {}, draftWords: Record<string, unknown> = {};
  for (const lang of ['zh-CN', 'en-US']) {
    draftWords[lang] = JSON.parse(read(`locales/${lang}/draft.json`));
    for (const story of ['talk', 'product']) {
      const from = path.join(assets, 'locales', lang, story), to = path.join(PAYLOAD, 'examples', story + '.' + lang);
      fs.mkdirSync(to, { recursive: true });
      stories[story + '.' + lang] = fs.readdirSync(from).sort();
      for (const f of stories[story + '.' + lang]!) fs.copyFileSync(path.join(from, f), path.join(to, f));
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
    const text = read(f).replaceAll('{{VERSION}}', VERSION).replace('{{PRODUCTS}}', JSON.stringify(Object.keys(PIG)))
      .replace('{{FIGURES}}', JSON.stringify(figureTypes)).replace('{{FIGURE_LAYOUT}}', JSON.stringify(figureLayout))
      .replace('{{LAYOUT_FIGURE}}', JSON.stringify(layoutFigure)).replace('{{DRAFT_WORDS}}', JSON.stringify(draftWords))
      .replace('{{STORIES}}', JSON.stringify(stories));
    fs.writeFileSync(path.join(PAYLOAD, f), text);
  }
  fs.writeFileSync(path.join(PAYLOAD, 'meta.json'), JSON.stringify({ version: VERSION, products: Object.keys(PIG), figures: figureTypes, figureLayout, layoutFigure, draftWords, stories }, null, 2) + '\n');
  const guide = guidePages;
  if (new Set(guide.map((g) => g.id)).size !== guide.length) throw new Error('duplicate id');
  const html = assemble(guide, { name: 'ZZ Deck', guide: true, summary: 'Every layout at full size.' });
  fs.writeFileSync(path.join(PAYLOAD, 'deck-guidebook.html'), html);
}

export function assemble(pages: (GuidePage & { layout?: string; use?: string; avoid?: string; limits?: string })[], { name, lang = 'en', guide = false, summary = '' }: { name: string; lang?: string; guide?: boolean; summary?: string }): string {
  const man = { name, version: VERSION, summary, guide, slides: pages.map(({ id, chapter, title, layout, job, use, avoid, limits }, i) => ({ number: i + 1, id, chapter, title, layout, job, use, avoid, limits })) };
  const body = pages.map(section).join('\n\n') + `\n<script id="deck-manifest" type="application/json">${JSON.stringify(man, null, 1).replace(/</g, '\\u003c')}</script>`;
  return chassis.replace('<!-- ZZ:DOC -->\n', '').replace('<!-- ZZ:CONTENT -->', () => body).replace('<html lang="en" data-product="general">', `<html lang="${lang}" data-product="general">`).replace('<title>ZZ Deck</title>', `<title>${esc(name)}</title>`);
}

if (process.argv[1] === import.meta.filename) {
  writePayload();
  console.log(`${guidePages.length} pages ${VERSION}`);
}
