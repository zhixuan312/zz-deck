// Builds the skill package: deck-chassis.html (no slides), deck-guidebook.html (every layout, full size), assemble.py, SKILL.md, agents.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const here = import.meta.dirname, out = path.join(here, '..', 'out'), pkg = path.join(out, 'zz-deck'), read = (f) => fs.readFileSync(path.join(here, f), 'utf8');
export const VERSION = '2.5.1';
const {family, signs, icons, base, light} = JSON.parse(read('family.json'));
const PIG=Object.fromEntries(Object.entries(family).map(([key,v])=>[key,v.pigment]));
// OKLCH steps: the same lightness in every hue, so contrast is the same in every theme.
const lin = (v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), gam = (v) => (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055);
const hue = (h) => { const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255)); const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b); const a = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, c = .0259040371 * l + .7827717662 * m - .808675766 * s; return [Math.hypot(a, c), Math.atan2(c, a)]; };
const hex = (L, C, H) => { const a = C * Math.cos(H), b = C * Math.sin(H), l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3; return '#' + [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s].map((v) => Math.round(Math.max(0, Math.min(1, gam(v))) * 255).toString(16).padStart(2, '0')).join(''); };
const theme = (key) => {
  const p=family[key],h=p.pigment;
  const {whisper,'part-line':line,'part-1':one,'part-2':two,'part-3':three,'part-4':four}=p;
  const shared={whisper,'part-line':line,'part-1':one,'part-2':two,'part-3':three,'part-4':four,'focus':p['pigment-text']};
   const [C, H] = hue(h), k = Math.min(1, C / .085), t = (L, c) => hex(L, c * k, H); return { ...shared, accent: h, deep: t(.43, .078), mid: t(.655, .06), pale: t(.855, .03), mist: p['pigment-soft'] }; };
const css = (o) => Object.entries(o).map(([k, v]) => `--${k}:${v}`).join(';');
const themes = css({...base,...theme('general')});
const presets = Object.fromEntries(Object.keys(PIG).filter(k=>k!=='general').map(k=>[k,{css:css(theme(k)),sign:signs[k]}]));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
export const section = (p) => `<section class="slide${p.cls ? ' ' + p.cls : ''}" data-slide-id="${p.id}" data-chapter="${esc(p.chapter)}"${p.ground ? ` data-ground="${p.ground}"` : ''} aria-label="${esc(p.title)}">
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
${read('deck.js').replace('/*DOOR*/',()=>read('door.js').replace('/*FORMS*/',()=>read('forms.js'))).replace('/*REMARKS*/',()=>read('remarks.js')).replace('/*ICONS*/{}',JSON.stringify(icons)).replace('/*LIGHT*/""',JSON.stringify(light))}</script>
</body>
</html>
`;
const figureTypes = new Function('document', read('figures.js') + ';return Fig.types')({ documentElement: { lang: 'en' }, createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 0 }) }) }) });
fs.mkdirSync(path.join(pkg, 'agents'), { recursive: true });
fs.writeFileSync(path.join(pkg, 'deck-chassis.html'), chassis);
fs.writeFileSync(path.join(pkg, 'presets.json'), JSON.stringify(presets));
fs.copyFileSync(path.join(here,'openai.yaml'),path.join(pkg,'agents','openai.yaml'));
// A finished example for each story and language: its brief, its article and its slides, which cite the article.
const stories={},draftWords={};
fs.rmSync(path.join(pkg,'examples'),{recursive:true,force:true});
for(const f of ['example.zh-CN.html','product.zh-CN.html','product.en-US.html'])fs.rmSync(path.join(pkg,f),{force:true});
for(const lang of ['zh-CN','en-US']){
  draftWords[lang]=JSON.parse(read('locales/'+lang+'/draft.json'));
  for(const story of ['talk','product']){
    const from=path.join(here,'locales',lang,story),to=path.join(pkg,'examples',story+'.'+lang);
    fs.mkdirSync(to,{recursive:true});stories[story+'.'+lang]=fs.readdirSync(from).sort();
    for(const f of stories[story+'.'+lang])fs.copyFileSync(path.join(from,f),path.join(to,f));
  }
}
// The layout that draws each figure type: the one with the type's own name, or the first that gives the figure the whole stage.
const guidePages=(await import('./guide.mjs')).default,layoutFigure={},figureLayout={};
for(const p of guidePages){const t=String(p.stage).match(/data-fig="([a-z]+)"/)?.[1];if(t)layoutFigure[p.id]=t}
for(const t of new Set(Object.values(layoutFigure))){const ids=Object.keys(layoutFigure).filter(id=>layoutFigure[id]===t);
  figureLayout[t]=ids.includes(t)?t:ids.find(id=>/^<figure/.test(String(guidePages.find(p=>p.id===id).stage).trim()))||ids[0]}
for (const f of ['SKILL.md', 'assemble.py', 'figures.md', 'article.md']) if (fs.existsSync(path.join(here, f))) fs.writeFileSync(path.join(pkg, f), read(f).replaceAll('{{VERSION}}', VERSION).replace('{{PRODUCTS}}',JSON.stringify(Object.keys(PIG))).replace('{{FIGURES}}',JSON.stringify(figureTypes)).replace('{{FIGURE_LAYOUT}}',JSON.stringify(figureLayout)).replace('{{LAYOUT_FIGURE}}',JSON.stringify(layoutFigure)).replace('{{DRAFT_WORDS}}',JSON.stringify(draftWords)).replace('{{STORIES}}',JSON.stringify(stories))
  .replace('# {{MARKDOWN}}',()=>read('markdown.py').trimEnd()).replace('# {{DRAFT}}',()=>read('draft.py').trimEnd()).replace('# {{CHECK}}',()=>read('check.py').trimEnd()).replace('# {{AGREE}}',()=>read('agree.py').trimEnd()));
export function assemble(pages, { name, lang = 'en', guide = false, summary = '' }) {
  const man = { name, version: VERSION, summary, guide, slides: pages.map(({ id, chapter, title, layout, job, use, avoid, limits }, i) => ({ number: i + 1, id, chapter, title, layout, job, use, avoid, limits })) };
  const body = pages.map(section).join('\n\n') + `\n<script id="deck-manifest" type="application/json">${JSON.stringify(man, null, 1).replace(/</g, '\\u003c')}</script>`;
  return chassis.replace('<!-- ZZ:DOC -->\n','').replace('<!-- ZZ:CONTENT -->', () => body).replace('<html lang="en" data-product="general">', `<html lang="${lang}" data-product="general">`).replace('<title>ZZ Deck</title>', `<title>${esc(name)}</title>`);
}
if (process.argv[1] === import.meta.filename) {
  const guide = guidePages;
  if (new Set(guide.map((g) => g.id)).size !== guide.length) throw new Error('duplicate id');
  const html = assemble(guide, { name: 'ZZ Deck', guide: true, summary: 'Every layout at full size.' });
  fs.writeFileSync(path.join(pkg, 'deck-guidebook.html'), html);
  fs.writeFileSync(path.join(out, 'ZZ-Deck-Guidebook.html'), html);
  const zip = path.join(out, 'zz-deck.zip'); fs.rmSync(zip, { force: true });
  execFileSync('zip', ['-qrX', zip, 'zz-deck'], { cwd: out });
  console.log(guide.length, 'pages', VERSION);
}
