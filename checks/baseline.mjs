// node checks/baseline.mjs  Builds every sample at 28103d9 (git archive, as parity does) and with this tree
// (ours, the product template and every preset as a template), and compares in Chromium a picture of every slide,
// the opening page and the document page, pixel for pixel. Prints `same` or `DIFF <deck> <view>` for each comparison
// and a total line.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import * as pw from '@playwright/test';

const ROOT = path.resolve(import.meta.dirname, '..');
const REF_COMMIT = '28103d9';
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-baseline-')));
const REF = path.join(TMP, 'ref');
const NEW = path.join(TMP, 'new');
let total = 0, diffs = 0;

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed: ${(r.stderr || r.stdout || '').slice(-2000)}`);
  return r.stdout;
}

function extract(commit, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const tar = path.join(TMP, 'ref.tar');
  fs.writeFileSync(tar, execFileSync('git', ['archive', '--format=tar', commit], { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 }));
  execFileSync('tar', ['-xf', tar, '-C', dest]);
}

let browser, shotPage, comparePage;
async function screenshot(file, view, size) {
  await shotPage.setViewportSize({ width: size[0], height: size[1] });
  await shotPage.goto('about:blank');
  await shotPage.goto(pathToFileURL(file).href + '?shot=' + view);
  await shotPage.evaluate(() => window.deck?.ready);
  await shotPage.waitForTimeout(80);
  return shotPage.screenshot({ type: 'png' });
}

async function samePixels(a, b) {
  if (a.equals(b)) return { same: true, diff: 0 };
  return comparePage.evaluate(async ([x, y]) => {
    const load = (s) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'data:image/png;base64,' + s; });
    const [ia, ib] = await Promise.all([load(x), load(y)]);
    if (ia.width !== ib.width || ia.height !== ib.height) return { same: false, diff: -1 };
    const cv = document.createElement('canvas'); cv.width = ia.width; cv.height = ia.height;
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.drawImage(ia, 0, 0); const da = c.getImageData(0, 0, cv.width, cv.height).data;
    c.clearRect(0, 0, cv.width, cv.height); c.drawImage(ib, 0, 0); const db = c.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0;
    for (let i = 0; i < da.length; i += 4) if (da[i] !== db[i] || da[i + 1] !== db[i + 1] || da[i + 2] !== db[i + 2] || da[i + 3] !== db[i + 3]) n++;
    return { same: n === 0, diff: n };
  }, [a.toString('base64'), b.toString('base64')]);
}

async function compare(deck, view, oldFile, newFile, size) {
  total++;
  const [a, b] = [await screenshot(oldFile, view, size), await screenshot(newFile, view, size)];
  const r = await samePixels(a, b);
  if (!r.same) diffs++;
  console.log(`${r.same ? 'same' : 'DIFF'} ${deck} ${view}${r.same ? '' : ` (${r.diff < 0 ? 'size differs' : r.diff + ' pixels differ'})`}`);
}

function slideCount(file) {
  return (fs.readFileSync(file, 'utf8').match(/<section class="slide\b/g) ?? []).length;
}

try {
  // Old package from 28103d9.
  extract(REF_COMMIT, REF);
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(REF, 'node_modules'), 'dir');
  run(process.execPath, [path.join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', path.join(REF, 'packages/deck/tsconfig.json')], REF);
  run(process.execPath, [path.join(REF, 'packages/deck/dist/build.js')], REF);
  // New package from this tree.
  run('npm', ['run', 'build', '--workspace', 'packages/deck'], ROOT);
  const oldCli = path.join(REF, 'packages/deck/dist/cli.js');
  const newCli = path.join(ROOT, 'packages/deck/dist/cli.js');
  const oldBuild = (args) => run(process.execPath, [oldCli, ...args], REF);
  const newBuild = (args) => run(process.execPath, [newCli, ...args], ROOT);
  fs.mkdirSync(path.join(NEW, 'work'), { recursive: true });

  const decks = [];
  const makeExample = (story, lang) => {
    const id = `${story}.${lang}`;
    const or = path.join(REF, 'work', id), nw = path.join(NEW, 'work', id);
    oldBuild(['example', story, '--lang', lang, '--out', or]);
    newBuild(['example', story, '--lang', lang, '--out', nw]);
    return [or, nw];
  };

  // The talk story, ours by default.
  for (const lang of ['zh-CN', 'en-US']) {
    const [or, nw] = makeExample('talk', lang);
    const oh = path.join(REF, 'out', `talk.${lang}.html`), nh = path.join(NEW, 'out', `talk.${lang}.html`);
    fs.mkdirSync(path.dirname(oh), { recursive: true }); fs.mkdirSync(path.dirname(nh), { recursive: true });
    oldBuild(['deck', 'build', path.join(or, 'slides.html'), '--doc', path.join(or, 'article.md'), '--lang', lang, '--out', oh]);
    newBuild(['deck', 'build', path.join(nw, 'slides.html'), '--doc', path.join(nw, 'article.md'), '--lang', lang, '--out', nh]);
    decks.push({ name: `talk.${lang}`, old: oh, new: nh, doc: true });
  }
  // The product story: old brand.json, new template folder converted from it.
  for (const lang of ['zh-CN', 'en-US']) {
    const [or, nw] = makeExample('product', lang);
    const oh = path.join(REF, 'out', `product.${lang}.html`), nh = path.join(NEW, 'out', `product.${lang}.html`);
    oldBuild(['deck', 'build', path.join(or, 'slides.html'), '--doc', path.join(or, 'article.md'), '--lang', lang, '--brand', path.join(or, 'brand.json'), '--out', oh]);
    newBuild(['deck', 'build', path.join(nw, 'slides.html'), '--doc', path.join(nw, 'article.md'), '--lang', lang, '--template', path.join(nw, 'template'), '--out', nh]);
    decks.push({ name: `product.${lang}`, old: oh, new: nh, doc: true });
  }
  // Dockline with its logo: old brand profile, new material-only template.
  for (const lang of ['zh-CN', 'en-US']) {
    const [or, nw] = [path.join(REF, 'work', `product.${lang}`), path.join(NEW, 'work', `product.${lang}`)];
    const oldBrand = path.join(REF, 'checks/samples/dock/brand.json');
    fs.copyFileSync(oldBrand, path.join(or, 'brand.json'));
    fs.copyFileSync(path.join(REF, 'checks/samples/dock/dockline.svg'), path.join(or, 'dockline.svg'));
    const oh = path.join(REF, 'out', `Dockline.${lang}.html`), nh = path.join(NEW, 'out', `Dockline.${lang}.html`);
    oldBuild(['deck', 'build', path.join(or, 'slides.html'), '--doc', path.join(or, 'article.md'), '--lang', lang, '--brand', path.join(or, 'brand.json'), '--out', oh]);
    newBuild(['deck', 'build', path.join(nw, 'slides.html'), '--doc', path.join(nw, 'article.md'), '--lang', lang, '--template', path.join(ROOT, 'checks/samples/dock'), '--out', nh]);
    decks.push({ name: `Dockline.${lang}`, old: oh, new: nh, doc: true });
  }
  // Plain slides with memo, big document and alone.
  {
    const [or, nw] = [path.join(REF, 'checks/samples'), path.join(ROOT, 'checks/samples')];
    const build = (name, extra) => {
      const oh = path.join(REF, 'out', `${name}.html`), nh = path.join(NEW, 'out', `${name}.html`);
      oldBuild(['deck', 'build', path.join(or, 'plain.html'), ...extra(or), '--out', oh]);
      newBuild(['deck', 'build', path.join(nw, 'plain.html'), ...extra(nw), '--out', nh]);
      decks.push({ name, old: oh, new: nh, doc: extra(or).includes('--doc') });
    };
    build('Memo', (w) => ['--lang', 'en-US', '--doc', path.join(w, 'memo.md')]);
    build('Big', (w) => ['--title', 'Handbook', '--lang', 'en-US', '--doc', path.join(w, 'big.md')]);
    build('SlidesOnly', () => ['--lang', 'en-US']);
  }
  // Each family preset, old --product and new material-only template.
  const productWorkOld = path.join(REF, 'work', 'product.en-US'), productWorkNew = path.join(NEW, 'work', 'product.en-US');
  const presets = fs.readdirSync(path.join(ROOT, 'packages/deck/assets/templates')).filter((d) => d !== 'general').sort();
  for (const key of presets) {
    const oh = path.join(REF, 'out', `preset-${key}.html`), nh = path.join(NEW, 'out', `preset-${key}.html`);
    oldBuild(['deck', 'build', path.join(productWorkOld, 'slides.html'), '--doc', path.join(productWorkOld, 'article.md'), '--lang', 'en-US', '--product', key, '--out', oh]);
    newBuild(['deck', 'build', path.join(productWorkNew, 'slides.html'), '--doc', path.join(productWorkNew, 'article.md'), '--lang', 'en-US', '--template', path.join(ROOT, 'packages/deck/payload/templates', key), '--out', nh]);
    decks.push({ name: `preset-${key}`, old: oh, new: nh, doc: true, noDoc: false, preset: true });
  }
  // The guidebook: every layout at full size.
  decks.push({ name: 'Guidebook', old: path.join(REF, 'packages/deck/payload/deck-guidebook.html'), new: path.join(ROOT, 'packages/deck/payload/deck-guidebook.html'), doc: false });

  browser = await pw.chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 810 }, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  shotPage = await context.newPage();
  comparePage = await context.newPage();
  await comparePage.setContent('<body></body>');

  for (const d of decks) {
    if (slideCount(d.old) !== slideCount(d.new)) throw new Error(`${d.name}: slide count differs ${slideCount(d.old)} vs ${slideCount(d.new)}`);
    const n = slideCount(d.old);
    for (let i = 1; i <= n; i++) await compare(d.name, `slide ${i}`, d.old, d.new, [1440, 810]);
    if (d.doc) {
      await compare(d.name, 'opening page', d.old, d.new, [1440, 810]);
      await compare(d.name, 'document page', d.old, d.new, [1440, 2600]);
    }
  }
  console.log(`total: ${total} comparisons, ${total - diffs} same, ${diffs} DIFF`);
} finally {
  await browser?.close().catch(() => {});
  fs.rmSync(TMP, { recursive: true, force: true });
}
process.exit(diffs ? 1 : 0);
