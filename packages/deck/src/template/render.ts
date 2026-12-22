// Drawing from a template: its material as CSS names, its frame as CSS boxes and real elements.
import fs from 'node:fs';
import path from 'node:path';
import { fontPath, templateLogoPath } from './load.ts';
import type { FrameJson, FrameKind, KindName, LogoValue, MaterialJson, ResolvedTemplate } from './types.ts';
import { KIND_NAMES } from './types.ts';

export const htmlEsc = (s: unknown): string => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const kebab = (s: string): string => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());

export function stackValue(m: MaterialJson, id: string): string {
  const s = m.stacks[id];
  if (!s) throw new Error(`The template names no stack "${id}".`);
  return s.value;
}

export function logoMarkup(rt: ResolvedTemplate, logo: LogoValue): string {
  if (logo.kind === 'none') return '';
  if (logo.kind === 'text') return `<span>${htmlEsc(logo.text)}</span>`;
  const file = templateLogoPath(rt, logo.file);
  const ext = path.extname(file).toLowerCase();
  const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  const alt = htmlEsc(logo.alt ?? rt.source.name);
  let data = fs.readFileSync(file);
  // Every picture enters the deck as an img data URL, never as markup. An SVG needs its namespace to load as an image.
  if (mime === 'image/svg+xml') {
    let text = data.toString('utf8');
    const rootTag = /<svg\b[^>]*>/i.exec(text)?.[0] ?? '';
    if (!/\sxmlns\s*=/.test(rootTag)) text = text.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    // An SVG drawn as an image does not inherit CSS colour: give currentColor the look's emphasis colour.
    const emphasis = rt.material.colors[rt.material.parts.emphasis.color.value]?.value;
    if (emphasis && text.includes('currentColor')) text = text.replaceAll('currentColor', emphasis);
    data = Buffer.from(text, 'utf8');
  }
  return `<img alt="${alt}" src="data:${mime};base64,${data.toString('base64')}">`;
}

export function signMarkup(rt: ResolvedTemplate): string {
  const light = rt.material.logos.light.value, dark = rt.material.logos.dark.value;
  if (light.kind === 'none' && dark.kind === 'none') return '';
  if (JSON.stringify(light) === JSON.stringify(dark)) return logoMarkup(rt, light);
  return `<span class="tpl-sign-light">${logoMarkup(rt, light)}</span><span class="tpl-sign-dark">${logoMarkup(rt, dark)}</span>`;
}

function kindSelector(kind: KindName): string {
  if (kind === 'cover') return '.slide:has(.cover)';
  if (kind === 'section') return '.slide:has(.section)';
  if (kind === 'dark') return '.slide[data-ground=night]';
  return '.slide';
}

function boxCss(b: [number, number, number, number]): string {
  return `left:${b[0]}px;top:${b[1]}px;width:${b[2]}px;height:${b[3]}px`;
}

export function renderFonts(rt: ResolvedTemplate): string {
  const faces: string[] = [], licences: string[] = [];
  for (const face of rt.material.faces) {
    for (const w of face.weights) {
      const file = fontPath(rt, w.file.value);
      const ext = path.extname(file).toLowerCase();
      const mime = ext === '.woff2' ? 'font/woff2' : ext === '.woff' ? 'font/woff' : ext === '.otf' ? 'font/otf' : 'font/ttf';
      const data = fs.readFileSync(file).toString('base64');
      const style = w.style.value && w.style.value !== 'normal' ? `;font-style:${w.style.value}` : '';
      faces.push(`@font-face{font-family:${face.family.value};src:url(data:${mime};base64,${data});font-weight:${w.weight.value}${style};font-display:swap}`);
      if (w.licence && w.licence.value) {
        const lic = fs.readFileSync(fontPath(rt, w.licence.value), 'utf8');
        if (!licences.includes(lic)) licences.push(lic);
      }
    }
  }
  return `<style id="zz-offline-fonts">${faces.join('')}</style>\n<script type="text/plain" id="zz-font-licenses">${licences.join('\n')}</script>`;
}

function variables(m: MaterialJson, f: FrameJson): string {
  const rules: string[] = [];
  const colorDecl = Object.entries(m.colors).map(([k, v]) => `--${k}:${v.value}`).join(';');
  const color = (name: string): string => {
    if (!(name in m.colors)) throw new Error(`A template names colour "${name}", which it does not set.`);
    return `var(--${name})`;
  };
  const cornerDecl = Object.entries(m.corners).map(([k, v]) => `--corner-${k}:${v.value}`).join(';');
  const stackDecl = Object.entries(m.stacks).map(([k, v]) => `--stack-${k}:${v.value}`).join(';');
  const p = m.parts;
  const figFace = stackValue(m, p.figureFace.value);
  const titleFace = stackValue(m, p.title.face.value);
  const labelFace = stackValue(m, p.label.face.value);
  const parts = [
    `--title-color:${color(p.title.color.value)}`, `--title-face:${titleFace}`, `--title-weight:${p.title.weight.value}`,
    `--label-color:${color(p.label.color.value)}`, `--label-face:${labelFace}`, `--label-weight:${p.label.weight.value}`,
    `--key-ground:${color(p.keyCard.ground.value)}`, `--key-ink:${color(p.keyCard.ink.value)}`, `--key-rule:${color(p.keyCard.rule.value)}`, `--key-em:${color(p.keyCard.em.value)}`,
    `--table-head-color:${color(p.tableHead.color.value)}`, `--table-head-ground:${color(p.tableHead.ground.value)}`, `--table-head-rule:${color(p.tableHead.rule.value)}`,
    `--fig-main:${color(p.figureMain.color.value)}`, `--fig-corner:${p.cornerFactor.value}`,
    `--emphasis:${color(p.emphasis.color.value)}`, `--mark:${color(p.mark.color.value)}`,
  ].join(';');
  const shell: string[] = [];
  for (const part of ['bar', 'door', 'doc'] as const) {
    for (const [k, v] of Object.entries(m.shell[part])) shell.push(`--${part}-${kebab(k)}:${v.value}`);
  }
  rules.push(`:root{${colorDecl};${stackDecl};--sans:${stackValue(m, 'sans')};--display:${stackValue(m, 'display')};--doc-sans:${stackValue(m, 'doc')};--mono:${stackValue(m, 'mono')};--fig-font:${figFace};${cornerDecl};--card-radius:var(--corner-card);--r1:var(--card-radius);--r2:var(--corner-r2);--r3:var(--corner-r3);${parts};${shell.join(';')}}`);
  rules.push(`.tpl-label{position:absolute;margin:0;display:flex;align-items:center;font:var(--label-weight) 18px/1.3 var(--label-face);color:var(--label-color);z-index:1;pointer-events:none;white-space:nowrap;overflow:hidden}`);
  rules.push(`.tpl-title-mark{position:absolute;display:block;background:var(--mark);z-index:1;pointer-events:none}`);
  rules.push(`.tpl-logo{position:absolute;display:flex;align-items:center;z-index:1;pointer-events:none}`);
  rules.push(`.tpl-logo>img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;object-position:left center}`);
  rules.push(`.tpl-logo>svg{display:block;max-width:100%;max-height:100%;width:auto;height:auto}`);
  rules.push(`.tpl-shape{position:absolute;display:block;z-index:-1;pointer-events:none}`);
  rules.push(`.tpl-picture{position:absolute;display:block;z-index:-1;object-fit:cover}`);
  rules.push(`html.reading .slide .tpl-label{position:static;order:9;align-self:flex-start;white-space:normal;height:auto;overflow:visible;margin-top:4px}`);
  rules.push(`html.reading .slide .tpl-title-mark{position:static;order:-1;width:44px;height:6px;margin:0 0 4px}`);
  rules.push(`html.reading .slide .tpl-logo{position:static;order:-1;width:auto;height:calc(var(--logo-h,40px) * .8);max-width:60%;margin:0 0 4px}`);
  rules.push(`html.reading .slide .tpl-shape,html.reading .slide .tpl-picture{display:none}`);
  rules.push(`html.reading .slide>.foot .no{display:block;margin-top:6px}`);
  rules.push(`.tpl-doc-frame{display:flex;align-items:center;gap:12px;margin-top:24px;font:var(--label-weight) 12px/16px var(--label-face);color:var(--doc-quiet)}`);
  rules.push(`.tpl-doc-frame .tpl-doc-logo img,.tpl-doc-frame .tpl-doc-logo svg{display:block;max-height:24px;width:auto}`);
  rules.push(`.tpl-doc-frame .tpl-doc-title-mark{display:block;width:44px;height:6px;background:var(--mark)}`);
  rules.push(`.tpl-doc-frame .tpl-doc-label{position:static;display:inline;font:inherit;color:inherit;white-space:normal;overflow:visible;pointer-events:auto}`);
  const light = m.logos.light.value, dark = m.logos.dark.value;
  if (JSON.stringify(light) !== JSON.stringify(dark)) {
    rules.push(`#door .tpl-sign-light{display:contents!important}#door .tpl-sign-dark{display:none!important}`);
    rules.push(`.slide .tpl-sign-dark{display:none}.slide .tpl-sign-light{display:contents}`);
    for (const kindName of KIND_NAMES) {
      if (!f.kinds[kindName].dark.value) continue;
      const sel = kindName === 'content' ? '.slide:not(:has(.cover)):not(:has(.section)):not([data-ground=night])' : kindSelector(kindName);
      rules.push(`${sel} .tpl-sign-light{display:none!important}${sel} .tpl-sign-dark{display:contents!important}`);
    }
  }

  // Material names that drive figure drawing.
  rules.push(`.fig text{font-family:var(--fig-font)}`);

  // Frame boxes, one kind at a time.
  for (const kindName of KIND_NAMES) {
    const k = f.kinds[kindName];
    const sel = kindSelector(kindName);
    const titleY = k.title.box[1];
    const pageBottom = 810 - (k.page.box[1] + k.page.box[3]);
    const gap = Math.max(0, k.page.box[1] - (k.body.box[1] + k.body.box[3]));
    rules.push(`${sel}{padding:${titleY}px ${1440 - (k.body.box[0] + k.body.box[2])}px ${pageBottom}px ${k.body.box[0]}px;grid-template-rows:auto minmax(0,1fr) ${k.page.box[3]}px;row-gap:${gap}px;--foot-gap:${Math.max(0, k.page.box[0] - (k.source.box[0] + k.source.box[2]))}px;--page-w:${k.page.box[2]}px;--source-w:${k.source.box[2]}px}`);
    if (kindName === 'content') {
      rules.push(`${sel} .head h2{max-width:${k.title.box[2]}px}`);
    } else if (kindName === 'cover') {
      rules.push(`${sel} .cover>h1{max-width:${k.title.box[2]}px}`);
    } else if (kindName === 'section') {
      rules.push(`${sel} .section{max-width:${k.title.box[2]}px}`);
    } else {
      rules.push(`${sel} .statement{max-width:${k.title.box[2]}px}`);
    }
    if (k.label.text.value) {
      rules.push(`${sel} .tpl-label{${boxCss(k.label.box)}}`);
    }
    if (k.titleMark) rules.push(`${sel} .tpl-title-mark{${boxCss(k.titleMark.box)}}`);
    k.logos.forEach((slot, i) => {
      rules.push(`${sel} .tpl-logo-${kindName}-${i}{${boxCss(slot.box)}}`);
    });
    k.shapes.forEach((shape, i) => {
      const r = shape.radius ? `border-radius:var(--corner-${shape.radius.value});` : '';
      rules.push(`${sel} .tpl-shape-${kindName}-${i}{${boxCss(shape.rect.box)};background:var(--${shape.fill.value});${r}}`);
    });
    k.pictures.forEach((pic, i) => {
      rules.push(`${sel} .tpl-picture-${kindName}-${i}{${boxCss(pic.box.box)};object-fit:${pic.fit?.value ?? 'cover'}}`);
    });
  }
  // The cover logo slot sizes the product sign.
  const coverLogo = f.kinds.cover.logos[0];
  if (coverLogo) rules.push(`:root{--logo-w:${coverLogo.box[2]}px;--logo-h:${coverLogo.box[3]}px}`);

  // The parts forms (numbers, table, section mark).
  const forms = m.forms;
  if (forms.table.value !== 'rules') {
    const t = forms.table.value;
    if (t === 'fill') {
      rules.push(`html:not(.reading) .table thead th{background:var(--table-head-ground);color:var(--table-head-color);border-bottom:0}`);
      rules.push(`html:not(.reading) .table :is(th,td):first-child{padding-left:24px}`);
    } else if (t === 'grid') {
      rules.push(`html:not(.reading) .table{border-top:1px solid var(--rule);border-left:1px solid var(--rule)}`);
      rules.push(`html:not(.reading) .table :is(th,td){border-right:1px solid var(--rule);border-bottom:1px solid var(--rule)}`);
      rules.push(`html:not(.reading) .table thead th{background:var(--table-head-ground);color:var(--table-head-color);border-bottom:1px solid var(--rule)}`);
      rules.push(`html:not(.reading) .table :is(th,td):first-child{padding-left:24px}`);
    } else if (t === 'zebra') {
      rules.push(`html:not(.reading) .table :is(th,td){border-bottom:0}`);
      rules.push(`html:not(.reading) .table thead th{border-bottom:1.5px solid var(--rule)}`);
      rules.push(`html:not(.reading) .table tbody tr:nth-child(odd)>:not(.on){background:var(--mist)}`);
      rules.push(`html:not(.reading) .table :is(th,td):first-child{padding-left:24px}`);
    }
  }
  if (forms.numbers.value !== 'rules') {
    const n = forms.numbers.value;
    if (n === 'tiles') {
      rules.push(`html:not(.reading) .metrics{column-gap:var(--gap);row-gap:var(--gap)}`);
      rules.push(`html:not(.reading) .metric{border-top:0;background:var(--key-ground);color:var(--key-ink);border-radius:var(--r1);padding:30px 36px;align-content:center}`);
      rules.push(`html.reading .slide .stage .metric{border-top:0;background:var(--key-ground);color:var(--key-ink);border-radius:var(--r2);padding:16px 18px}`);
    } else if (n === 'ledger') {
      rules.push(`html:not(.reading) .metrics:not([data-rows="1"]){grid-template-columns:minmax(0,1fr);height:100%;border-bottom:1.5px solid var(--rule)}`);
      rules.push(`html:not(.reading) .metrics:not([data-rows="1"]) .metric{grid-template-columns:minmax(0,1fr) auto;align-items:center;align-content:center;padding-top:0;column-gap:48px}`);
      rules.push(`html:not(.reading) .metrics:not([data-rows="1"]) .metric .figure-no{grid-area:1/2;font-size:var(--t6);--unit:var(--t4);text-align:right}`);
      rules.push(`html:not(.reading) .metrics:not([data-rows="1"]) .metric>:not(.figure-no){grid-column:1}`);
    } else if (n === 'strip') {
      rules.push(`html:not(.reading) .metrics{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);column-gap:0;align-self:center;height:auto}`);
      rules.push(`html:not(.reading) .metric{border-top:0;border-left:1.5px solid var(--rule);padding:8px 28px 8px 32px;gap:18px}`);
      rules.push(`html:not(.reading) .metric:first-child{border-left:0;padding-left:0}`);
      rules.push(`html:not(.reading) .metrics:not([data-rows="1"]) .metric .figure-no{font-size:var(--t8);--unit:var(--t5)}`);
    }
  }
  if (forms.sectionMark.value === 'bar') {
    rules.push(`#doc .sec{border-top:0}`);
    rules.push(`#doc .sec-head{border-left:3px solid var(--mark);padding-left:16px}`);
  }
  return rules.join('\n');
}

export function renderCss(rt: ResolvedTemplate): string {
  return variables(rt.material, rt.frame);
}

export function kindOfSlide(openTag: string, inner: string): KindName {
  if (/class="[^"]*\bcover\b/.test(inner)) return 'cover';
  if (/class="[^"]*\bsection\b/.test(inner)) return 'section';
  if (/data-ground="night"/.test(openTag)) return 'dark';
  return 'content';
}

function frameElements(kind: KindName, k: FrameKind, rt: ResolvedTemplate, hasSign: boolean, openTag: string, inner: string): string {
  const out: string[] = [];
  if (k.label.text.value) out.push(`<p class="tpl-label">${htmlEsc(k.label.text.value)}</p>`);
  if (k.titleMark) out.push('<span class="tpl-title-mark" aria-hidden="true"></span>');
  const logos = rt.material.logos;
  if (logos.light.value.kind !== 'none' || logos.dark.value.kind !== 'none') {
    const markup = logos[k.dark.value ? 'dark' : 'light'].value;
    if (!(kind === 'cover' && hasSign)) {
      k.logos.forEach((_slot, i) => out.push(`<span class="tpl-logo tpl-logo-${kind}-${i}" aria-hidden="true">${logoMarkup(rt, markup)}</span>`));
    }
  }
  k.shapes.forEach((_s, i) => out.push(`<span class="tpl-shape tpl-shape-${kind}-${i}" aria-hidden="true"></span>`));
  k.pictures.forEach((pic, i) => {
    const file = templateLogoPath(rt, pic.file.value);
    const ext = path.extname(file).toLowerCase();
    const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    out.push(`<img class="tpl-picture tpl-picture-${kind}-${i}" alt="" src="data:${mime};base64,${fs.readFileSync(file).toString('base64')}">`);
  });
  void openTag; void inner;
  return out.join('');
}

export function injectFrame(pages: string, rt: ResolvedTemplate): string {
  const hasFrame = KIND_NAMES.some((k) => {
    const kind = rt.frame.kinds[k];
    return kind.label.text.value || kind.titleMark || kind.shapes.length || kind.pictures.length || kind.logos.length;
  });
  if (!hasFrame) return pages;
  return pages.replace(/<section\b([^>]*)>([\s\S]*?)<\/section>/g, (whole, attrs: string, inner: string) => {
    const open = `<section${attrs}>`;
    if (!/class="[^"]*\bslide\b/.test(open)) return whole;
    const kind = kindOfSlide(open, inner);
    const hasSign = /\bdata-sign\b/.test(inner);
    const extra = frameElements(kind, rt.frame.kinds[kind], rt, hasSign, open, inner);
    return extra ? `${whole.replace(/<\/section>$/, '')}${extra}</section>` : whole;
  });
}

export function injectDocument(html: string, rt: ResolvedTemplate): string {
  const k = rt.frame.kinds.cover;
  if (!k.titleMark && !k.label.text.value) return html;
  const parts: string[] = [];
  const logos = rt.material.logos;
  if (k.logos.length && (logos.light.value.kind !== 'none' || logos.dark.value.kind !== 'none')) {
    parts.push(`<span class="tpl-doc-logo" aria-hidden="true">${logoMarkup(rt, logos.light.value)}</span>`);
  }
  if (k.titleMark) parts.push('<span class="tpl-doc-title-mark" aria-hidden="true"></span>');
  if (k.label.text.value) parts.push(`<span class="tpl-doc-label">${htmlEsc(k.label.text.value)}</span>`);
  if (!parts.length) return html;
  return html.replace(/<\/article>$/, `<div class="tpl-doc-frame">${parts.join('')}</div>\n</article>`);
}

export function templateMetaTags(rt: ResolvedTemplate): string {
  const seal = rt.source.sealed.by && rt.source.sealed.at ? `${rt.source.sealed.by} ${rt.source.sealed.at}` : '';
  return `<meta name="zz-template" content="${htmlEsc(rt.source.id)}">\n<meta name="zz-template-seal" content="${htmlEsc(seal)}">`;
}

