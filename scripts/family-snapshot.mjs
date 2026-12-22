// node family-snapshot.mjs <brand checkout>  Rewrites packages/deck/assets/family.json from a brand checkout's built client package.
// The snapshot holds exactly what build.mjs takes from the family: pigments, signs, icons, light and base.
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';

const arg = process.argv[2];
if (!arg) {
  console.error('Usage: node family-snapshot.mjs <brand checkout>');
  process.exit(1);
}
const client = join(resolve(arg), 'packages/client');
const require = createRequire(join(client, 'package.json'));
const { brand, pigments, Lockup, FamilyMark, Icon, Light } = require('@zz-system/client/brand');
for (const [file, object] of [['brand', brand], ['data/pigments', pigments]]) {
  const source = JSON.parse(readFileSync(join(client, 'src/brand', file + '.json'), 'utf8'));
  if (!isDeepStrictEqual(source, object)) throw Error('The built brand is stale. Refresh the client before packaging.');
}
const { createElement } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const render = (component, props) => renderToStaticMarkup(createElement(component, props));
// The family's OKLCH steps: deep, mid and pale at the same lightness in every hue.
const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gamma = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const chromaAndHue = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const c = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [Math.hypot(a, c), Math.atan2(c, a)];
};
const oklchHex = (L, C, H) => {
  const a = C * Math.cos(H), b = C * Math.sin(H);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return '#' + [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((v) => Math.round(Math.max(0, Math.min(1, gamma(v))) * 255).toString(16).padStart(2, '0')).join('');
};
const steps = (pigment) => {
  const [C, H] = chromaAndHue(pigment), k = Math.min(1, C / 0.085), step = (L, c) => oklchHex(L, c * k, H);
  return { deep: step(0.43, 0.078), mid: step(0.655, 0.06), pale: step(0.855, 0.03) };
};
const keys = { general: 'azurite', zz: brand.family.pigment, ...Object.fromEntries(Object.entries(brand.apps).map(([id, a]) => [id, a.pigment])) };
export const family = Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, { ...pigments[v], ...steps(pigments[v].pigment) }]));
export const signs = { zz: render(FamilyMark, { size: 56, label: 'ZZ' }) };
for (const [app, a] of Object.entries(brand.apps)) signs[app] = render(Lockup, { app, size: 56, word: app === 'id' ? 'ID' : a.name, label: a.name });
const back = render(Icon, { name: 'Back', size: 15 });
// Every icon of the viewer is the family's own, or drawn as the family draws one: five pen widths tall, so a 15 px icon takes a 3 px pen.
const own = (name) => render(Icon, { name, size: 15 });
const drawn = (d) => `<svg viewBox="0 0 5 5" width="15" height="15" overflow="visible" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">${d.split('|').map((p) => `<path d="${p}"></path>`).join('')}</g></svg>`;
const sheet = drawn('M0.5 1H4.5V4H0.5Z');
export const icons = { prev: back, next: back.replace('<svg ', '<svg style="transform:rotate(180deg)" '), close: own('Close'), guide: own('Info'),
  contents: own('Tasks'), doc: own('Results'), notes: own('Edit'), read: own('Ledgers'),
  remarks: drawn('M0.5 0.5H4.5V3.5H2.5L1 4.5V3.5H0.5Z'), deck: sheet, single: sheet,
  menu: drawn('M0.5 2.5h0.01|M2.5 2.5h0.01|M4.5 2.5h0.01'), present: drawn('M1.25 0.5L4.5 2.5L1.25 4.5Z'), exit: drawn('M1 1H4V4H1Z'),
  overview: drawn('M0.75 0.75h0.5v0.5h-0.5Z|M3.75 0.75h0.5v0.5h-0.5Z|M0.75 3.75h0.5v0.5h-0.5Z|M3.75 3.75h0.5v0.5h-0.5Z') };
// The light that marks now: the family's own drawing, at its one size.
export const light = render(Light, { now: true });
export const base = { ink: brand.paper.ink.value, white: brand.paper.card.value, shell: brand.paper.ground.value,
  'card-radius': brand.shape['corner-card'].value + 'px', 'view-time': brand.motion.view.value + 'ms', ease: brand.motion.ease.value };

const here = fileURLToPath(new URL('.', import.meta.url));
const out = join(here, '..', 'packages', 'deck', 'assets', 'family.json');
writeFileSync(out, JSON.stringify({ family, signs, icons, light, base }, null, 2) + '\n');
console.log('wrote', out);
