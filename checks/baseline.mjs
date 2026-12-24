import { useEmptyDeckHome } from './deck-home.mjs';
useEmptyDeckHome();
// node checks/baseline.mjs [--ref <commit>]  Builds every sample at <commit> (git archive, as parity does; default the
// merge base of HEAD with origin/master) and with this tree (ours, the product template and every pigment look in the
// package's own templates folder), and compares in Chromium a picture of every slide, the opening page and the document
// page, pixel for pixel. Prints `same`, `DIFF <deck> <view>` or `not compared: <look>, the reference has no such look`
// for each comparison and a total line.
//
// The reference is the commit given with --ref, or by default the merge base of HEAD with origin/master, so a run says
// what this change does to pixels against master; a handoff lists each DIFF it causes. Each pigment look is compared
// with the look of the same name in the reference; one the reference does not have is printed as not compared and
// counted apart. A reference before the template folder is built is built with its old --brand command for the product
// sample; a later reference uses its own templates. A requested view must open as asked or the run fails; an unknown
// view never falls back to slide 1.
//
// Named normalisation — logo boxes: the pixels inside each drawn logo's own box (its element's bounding rectangle
// in the page, measured in each build) are left out of the comparison. Every other pixel of every slide and view
// stays identical. No threshold, no tolerance and no other exclusion.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import * as pw from '@playwright/test';

const ROOT = path.resolve(import.meta.dirname, '..');

function fail(message) {
  console.error(`baseline: ${message}`);
  process.exit(2);
}

function gitOut(args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  return r.status === 0 ? r.stdout.trim() : null;
}

let refArg = null;
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === '--help' || a === '-h') {
    console.log('usage: node checks/baseline.mjs [--ref <commit>]');
    process.exit(0);
  } else if (a === '--ref') {
    if (i + 1 >= process.argv.length) fail('--ref needs a commit');
    refArg = process.argv[++i];
  } else if (a.startsWith('--ref=')) {
    refArg = a.slice(6);
  } else {
    fail(`unknown argument: ${a}`);
  }
}
if (refArg === '') fail('--ref needs a commit');
const REF_COMMIT = refArg
  ? gitOut(['rev-parse', '--verify', `${refArg}^{commit}`])
  : gitOut(['merge-base', 'HEAD', 'origin/master']);
if (!REF_COMMIT) fail(refArg ? `not a commit: ${refArg}` : 'no merge base of HEAD with origin/master; pass --ref <commit>');
console.log(`reference ${REF_COMMIT}`);

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-baseline-')));
const REF = path.join(TMP, 'ref');
const NEW = path.join(TMP, 'new');
let total = 0, diffs = 0, missing = 0;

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

function viewOf(label) {
  const m = /^slide (\d+)$/.exec(label);
  if (m) return { shot: m[1], kind: 'slide', index: Number(m[1]) - 1 };
  if (label === 'opening page') return { shot: 'door', kind: 'door' };
  if (label === 'document page') return { shot: 'doc', kind: 'doc' };
  throw new Error(`unknown view "${label}"`);
}

let browser, shotPage, comparePage;
const logoOnly = [];
async function screenshot(file, view, size) {
  const asked = viewOf(view);
  await shotPage.setViewportSize({ width: size[0], height: size[1] });
  await shotPage.goto('about:blank');
  await shotPage.goto(pathToFileURL(file).href + '?shot=' + asked.shot);
  await shotPage.evaluate(() => window.deck?.ready);
  await shotPage.waitForTimeout(80);
  const opened = await shotPage.evaluate(() => {
    if (!window.deck) return { view: null, active: -1, slides: 0 };
    const active = document.querySelector('#stage .slide.active');
    return { view: window.deck.view(), active: active ? window.deck.slides.indexOf(active) : -1, slides: window.deck.slides.length };
  });
  const ok = asked.kind === 'slide'
    ? opened.view === 'deck' && opened.active === asked.index
    : opened.view === asked.kind;
  if (!ok) {
    throw new Error(`view did not open: wanted ${view} in ${file} (?shot=${asked.shot}); page reports view "${opened.view}", active slide ${opened.active < 0 ? 'none' : opened.active + 1} of ${opened.slides}`);
  }
  const boxes = await shotPage.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('.tpl-logo > *, [data-sign] > *, .product-sign > *')) {
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth) out.push([r.left, r.top, r.right, r.bottom]);
    }
    return out;
  });
  return { png: await shotPage.screenshot({ type: 'png' }), boxes };
}

async function samePixels(a, b, boxesA, boxesB) {
  if (a.png.equals(b.png)) return { same: true, diff: 0, logo: false };
  return comparePage.evaluate(async ([x, y, ba, bb]) => {
    const load = (s) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'data:image/png;base64,' + s; });
    const [ia, ib] = await Promise.all([load(x), load(y)]);
    if (ia.width !== ib.width || ia.height !== ib.height) return { same: false, diff: -1, logo: false };
    const cv = document.createElement('canvas'); cv.width = ia.width; cv.height = ia.height;
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.drawImage(ia, 0, 0); const da = c.getImageData(0, 0, cv.width, cv.height).data;
    c.clearRect(0, 0, cv.width, cv.height); c.drawImage(ib, 0, 0); const db = c.getImageData(0, 0, cv.width, cv.height).data;
    const boxes = [...ba, ...bb];
    let n = 0, inLogo = 0;
    for (let i = 0; i < da.length; i += 4) if (da[i] !== db[i] || da[i + 1] !== db[i + 1] || da[i + 2] !== db[i + 2] || da[i + 3] !== db[i + 3]) {
      const p = i / 4, px = p % cv.width, py = (p - px) / cv.width;
      let inside = false;
      for (const bx of boxes) if (px + 0.5 >= bx[0] && px + 0.5 <= bx[2] && py + 0.5 >= bx[1] && py + 0.5 <= bx[3]) { inside = true; break; }
      if (inside) inLogo++; else n++;
    }
    return { same: n === 0, diff: n, logo: n === 0 && inLogo > 0 };
  }, [a.png.toString('base64'), b.png.toString('base64'), boxesA, boxesB]);
}

async function compare(deck, view, oldFile, newFile, size) {
  total++;
  const [a, b] = [await screenshot(oldFile, view, size), await screenshot(newFile, view, size)];
  const r = await samePixels(a, b, a.boxes, b.boxes);
  if (!r.same) diffs++;
  if (r.same && r.logo) logoOnly.push(`${deck} ${view}`);
  console.log(`${r.same ? 'same' : 'DIFF'} ${deck} ${view}${r.same ? '' : ` (${r.diff < 0 ? 'size differs' : r.diff + ' pixels differ'})`}`);
}

function slideCount(file) {
  return (fs.readFileSync(file, 'utf8').match(/<section class="slide\b/g) ?? []).length;
}

try {
  // Reference package from the chosen commit.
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
  const refTemplated = fs.existsSync(path.join(REF, 'packages/deck/payload/templates'));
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
  // The product story: old brand.json, new template folder converted from it; or both templates on a later reference.
  for (const lang of ['zh-CN', 'en-US']) {
    const [or, nw] = makeExample('product', lang);
    const oh = path.join(REF, 'out', `product.${lang}.html`), nh = path.join(NEW, 'out', `product.${lang}.html`);
    if (refTemplated) oldBuild(['deck', 'build', path.join(or, 'slides.html'), '--doc', path.join(or, 'article.md'), '--lang', lang, '--template', path.join(or, 'template'), '--out', oh]);
    else oldBuild(['deck', 'build', path.join(or, 'slides.html'), '--doc', path.join(or, 'article.md'), '--lang', lang, '--brand', path.join(or, 'brand.json'), '--out', oh]);
    newBuild(['deck', 'build', path.join(nw, 'slides.html'), '--doc', path.join(nw, 'article.md'), '--lang', lang, '--template', path.join(nw, 'template'), '--out', nh]);
    decks.push({ name: `product.${lang}`, old: oh, new: nh, doc: true });
  }
  // Tessimer with its logo: old brand profile, new material-only template; or both templates on a later reference.
  for (const lang of ['zh-CN', 'en-US']) {
    const [or, nw] = [path.join(REF, 'work', `product.${lang}`), path.join(NEW, 'work', `product.${lang}`)];
    const oh = path.join(REF, 'out', `Tessimer.${lang}.html`), nh = path.join(NEW, 'out', `Tessimer.${lang}.html`);
    if (refTemplated) {
      const refSample = fs.existsSync(path.join(REF, 'checks/samples/tessimer')) ? 'tessimer' : 'dock';
      oldBuild(['deck', 'build', path.join(or, 'slides.html'), '--doc', path.join(or, 'article.md'), '--lang', lang, '--template', path.join(REF, 'checks/samples', refSample), '--out', oh]);
    } else {
      const oldSample = path.join(REF, 'checks/samples/dock');
      const oldBrand = path.join(oldSample, 'brand.json');
      const brand = JSON.parse(fs.readFileSync(oldBrand, 'utf8'));
      fs.copyFileSync(oldBrand, path.join(or, 'brand.json'));
      fs.copyFileSync(path.join(oldSample, brand.logo), path.join(or, brand.logo));
      oldBuild(['deck', 'build', path.join(or, 'slides.html'), '--doc', path.join(or, 'article.md'), '--lang', lang, '--brand', path.join(or, 'brand.json'), '--out', oh]);
    }
    newBuild(['deck', 'build', path.join(nw, 'slides.html'), '--doc', path.join(nw, 'article.md'), '--lang', lang, '--template', path.join(ROOT, 'checks/samples/tessimer'), '--out', nh]);
    decks.push({ name: `Tessimer.${lang}`, old: oh, new: nh, doc: true });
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
  // Each pigment look our package ships, compared with the look of the same name in the reference tree.
  const productWorkOld = path.join(REF, 'work', 'product.en-US'), productWorkNew = path.join(NEW, 'work', 'product.en-US');
  const templatesDir = path.join(ROOT, 'packages/deck/payload/templates');
  const pigmentLooks = fs.readdirSync(templatesDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name !== 'general').map((e) => e.name).sort();
  for (const key of pigmentLooks) {
    const refTemplate = path.join(REF, 'packages/deck/payload/templates', key);
    if (!fs.existsSync(refTemplate)) {
      missing++;
      console.log(`not compared: ${key}, the reference has no such look`);
      continue;
    }
    const oh = path.join(REF, 'out', `preset-${key}.html`), nh = path.join(NEW, 'out', `preset-${key}.html`);
    oldBuild(['deck', 'build', path.join(productWorkOld, 'slides.html'), '--doc', path.join(productWorkOld, 'article.md'), '--lang', 'en-US', '--template', refTemplate, '--out', oh]);
    newBuild(['deck', 'build', path.join(productWorkNew, 'slides.html'), '--doc', path.join(productWorkNew, 'article.md'), '--lang', 'en-US', '--template', path.join(templatesDir, key), '--out', nh]);
    decks.push({ name: `preset-${key}`, old: oh, new: nh, doc: true });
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
  if (process.env.ZZ_BASELINE_LIST) for (const x of logoOnly) console.log(`logo-box only: ${x}`);
  console.log(`total: ${total} comparisons, ${total - diffs} same, ${diffs} DIFF${missing ? `, ${missing} not compared` : ''}`);
} finally {
  await browser?.close().catch(() => {});
  fs.rmSync(TMP, { recursive: true, force: true });
}
process.exit(diffs ? 1 : 0);
