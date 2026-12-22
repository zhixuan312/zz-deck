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
const keys = { general: 'azurite', zz: brand.family.pigment, ...Object.fromEntries(Object.entries(brand.apps).map(([id, a]) => [id, a.pigment])) };
export const family = Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, pigments[v]]));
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
