import { useEmptyDeckHome } from './deck-home.mjs';
useEmptyDeckHome();
// node verify.mjs <dir of built samples> [chromium|webkit]
// What a release must do, in one browser engine: every sample opens offline with no script error, every slide passes the file's own
// checks in this engine, every figure is drawn by every way in, the opening page, the slides and the document lead to each other,
// a remark is kept, the audience copy holds no notes, a phone gets its column, and paper gets its pages.
// The samples are gen.sh's: sample.html and share.html (the zh-CN talk and its audience copy), en.html, Tessimer.html,
// Tessimer-EN.html, Memo.html, Big.html, SlidesOnly.html, Guidebook.html.
import { pathToFileURL } from 'node:url';
import * as pw from '@playwright/test';
const [, , dir, engine = 'chromium'] = process.argv; let bad = 0, ran = 0;
const ok = (name, pass, detail = '') => { ran++; if (!pass) bad++; if (!pass) console.log('FAIL', engine, name, String(detail).slice(0, 400)); };
const url = (f, tail = '') => pathToFileURL(dir + '/' + f).href + tail;
const ALL = ['sample.html', 'share.html', 'en.html', 'Tessimer.html', 'Tessimer-EN.html', 'Memo.html', 'Big.html', 'SlidesOnly.html', 'Guidebook.html'];
const NOTES = ['Fill', 'Mark', 'Number', 'Fit note'];
const b = await pw[engine].launch();
const step = async (name, run) => { try { await run(); } catch (e) { ok(name + ' (could not run)', false, e.message.split('\n')[0]); } };
try {
  const desk = await b.newContext({ viewport: { width: 1440, height: 810 }, offline: true, reducedMotion: 'reduce' });
  const p = await desk.newPage(); let errs = [], net = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('request', (r) => { if (/^https?:/.test(r.url())) net.push(r.url()); }); p.setDefaultTimeout(8000);
  const go = async (f, tail = '') => { await p.goto('about:blank'); await p.goto(url(f, tail)); await p.evaluate(() => deck.ready); await p.waitForTimeout(150); };
  const view = () => p.evaluate(() => deck.view());
  // A figure counts as drawn when its picture has a size, or when it says in words what it could not draw.
  const undrawn = (root) => p.evaluate((root) => [...document.querySelectorAll(root + ' .fig,' + root + ' .doc-fig')].filter((g) => g.getClientRects().length).filter((g) => { const s = g.querySelector('svg'), r = s && s.getBoundingClientRect(); return !(r && r.width > 40 && r.height > 20); }).map((g) => (g.closest('.slide')?.dataset.slideId || 'document') + ' ' + (g.dataset.fig || '')), root);

  for (const f of ALL) {
    await step(f + ' report', async () => {
      errs = []; net = []; await go(f, '?report');
      const r = JSON.parse(await p.evaluate(() => document.querySelector('#deck-report').textContent));
      const flagged = r.slides.filter((s) => s.bad.some(([n]) => !NOTES.includes(n))).map((s) => s.id + ': ' + s.bad.filter(([n]) => !NOTES.includes(n)).map((x) => x.join(' ')).join(' / '));
      ok(f + ': every slide passes the file\'s own checks', !flagged.length, flagged.join(' | '));
      ok(f + ': every figure in the document is drawn', !r.figures.length, JSON.stringify(r.figures));
      ok(f + ': no script error, no network request', !errs.length && !r.errors.length && !net.length, [...errs, ...r.errors, ...net].join(' | '));
    });
    await step(f + ' figures', async () => {
      await go(f); const has = (await view()) === 'door';
      if (has) await p.keyboard.press('Enter');
      const n = await p.evaluate(() => deck.slides.length), missed = [];
      for (let i = 0; i < n; i++) { await p.evaluate((i) => deck.show(i), i); missed.push(...await undrawn('.slide[data-slide-id="' + await p.evaluate((i) => deck.slides[i].dataset.slideId, i) + '"]')); }
      ok(f + ': each slide\'s figure is drawn when its slide is shown', !missed.length, missed.join(' | '));
      if (has) {
        await p.keyboard.press('d'); await p.waitForTimeout(250); ok(f + ': D opens the document', (await view()) === 'doc');
        ok(f + ': the document\'s figures are drawn in its view', !(await undrawn('#doc')).length, (await undrawn('#doc')).join(' | '));
        await p.keyboard.press('d'); await p.waitForTimeout(250); ok(f + ': D returns to the slides', (await view()) === 'deck');
        const id = await p.evaluate(() => deck.slides.find((s) => s.querySelector('.fig'))?.dataset.slideId);
        if (id) { await go(f, '#' + encodeURIComponent(id)); ok(f + ': a link to a slide skips the opening page and draws its figure', (await view()) === 'deck' && !(await undrawn('.slide[data-slide-id="' + id + '"]')).length); }
      }
    });
  }

  await step('ways', async () => {
    await go('sample.html'); await p.evaluate(() => localStorage.clear()); await go('sample.html');
    ok('a deck with a document opens on the opening page, with both ways', (await view()) === 'door' && (await p.locator('#door .way').count()) === 2);
    await p.keyboard.press('Enter'); ok('Enter opens the slides at the cover', (await view()) === 'deck' && /^1\s*\/\s*6/.test(await p.locator('#count').textContent()));
    await p.keyboard.press('ArrowLeft'); ok('Left on the cover goes back to the opening page', (await view()) === 'door');
    await p.keyboard.press('Enter'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('d'); await p.waitForTimeout(250); await p.keyboard.press('d'); await p.waitForTimeout(250);
    ok('the document returns to the slide it was opened from', /^2\s*\/\s*6/.test(await p.locator('#count').textContent()));
    await p.locator('#bar [data-do=home]').click(); ok('the title returns to the opening page', (await view()) === 'door');
    const cite = await p.evaluate(() => document.querySelector('.slide .source a[href^="#/doc/"]')?.getAttribute('href'));
    await go('sample.html', cite); ok('a link to a section opens the document there', (await view()) === 'doc' && await p.evaluate((h) => { const t = document.getElementById('doc-' + decodeURIComponent(h.slice(6))); const r = t && t.getBoundingClientRect(); return !!r && r.top > -40 && r.top < innerHeight; }, cite), cite);
    await go('SlidesOnly.html'); ok('a deck without a document has no opening page and no way to one', (await view()) === 'deck' && !(await p.locator('#door,#doc,[data-do=doc]').count()));
    ok('the viewer speaks Chinese on a Chinese deck', await (async () => { await go('sample.html'); await p.keyboard.press('Enter'); const tools = await p.locator('#bar .tools').innerText(); return /全文/.test(tools) && /放映/.test(tools) && !/Document|Present/.test(tools); })());
  });

  await step('words', async () => {
    const held = (sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].map((el) => [el.textContent, el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('placeholder')].filter(Boolean).join(' ')).join(' '), sel);
    // The English words of the agreed word table: none may show on a zh-CN deck's opening page, bar or ? list.
    const EN = ['Slides', 'Sections', 'Reading', 'Contents', 'Notes', 'Remarks', 'Previous', 'Next', 'Find a slide', 'Document', 'Present', 'Exit', 'More', 'Close', 'Controls', 'Open slide', 'Slide number or keyword', 'No matching slides', 'Full document', 'Search the document', 'Nothing found', 'Copy', 'Code', 'read to the end', 'Remark', 'What would you say to the presenter', 'Done', 'Delete', 'Cancel', 'Copied', 'Share remarks', 'Copy remarks', 'Watch the slides', 'Read the document', 'Open the slides', 'Back to the start', 'hr left', 'min left', 'parts', 'No data', 'Note', 'Tip', 'Important', 'Warning', 'Caution', 'Scroll', 'Step through the text', 'First or last slide', 'Overview of every slide', 'View the slides as one column', 'Print the slides', 'Print the handout'];
    const hits = (text) => EN.filter((w) => text.includes(w));
    await go('sample.html');
    const seen = { door: await held('#door') };
    await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    seen.bar = await held('#bar');
    await p.keyboard.press('?'); await p.waitForTimeout(150); seen.list = await held('#keys'); await p.keyboard.press('?'); await p.waitForTimeout(100);
    await p.keyboard.press('d'); await p.waitForTimeout(250);
    seen.docBar = await held('#bar');
    await p.keyboard.press('?'); await p.waitForTimeout(150); seen.docList = await held('#keys'); await p.keyboard.press('?'); await p.waitForTimeout(100);
    const found = Object.fromEntries(Object.entries(seen).map(([k, text]) => [k, hits(text)]).filter(([, v]) => v.length));
    ok('on a zh-CN deck the opening page, the bar and the ? list hold no English words of the table', !Object.keys(found).length, JSON.stringify(found));
    // Previous and Next name the step for the view they are in, and return to the slide words after the document.
    const arrows = () => p.evaluate(() => ['prev', 'next'].map((a) => { const b = document.querySelector(`#bar [data-do="${a}"]`); return [b.getAttribute('aria-label'), b.title]; }));
    const slidesWords = [['上一页', '上一页 (←)'], ['下一页', '下一页 (→)']], docWords = [['上一节', '上一节 (←)'], ['下一节', '下一节 (→)']];
    await go('sample.html'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    const round = [await arrows()];
    for (let i = 0; i < 3; i++) { await p.keyboard.press('d'); await p.waitForTimeout(250); round.push(await arrows()); }
    ok('on a zh-CN deck Previous and Next are the slide words again after the document', JSON.stringify(round) === JSON.stringify([slidesWords, docWords, slidesWords, docWords]), JSON.stringify(round));
  });

  await step('remarks', async () => {
    await go('en.html'); await p.evaluate(() => localStorage.clear()); await go('en.html', '#/doc'); await p.waitForTimeout(250);
    const select = () => p.evaluate(() => { const t = [...document.querySelectorAll('#doc .sec p')].find((x) => x.textContent.length > 60), n = t.firstChild, r = document.createRange(); r.setStart(n, 0); r.setEnd(n, Math.min(24, n.length)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange')); return r.toString(); });
    const words = await select(); await p.waitForTimeout(250); await p.keyboard.press('c'); await p.waitForTimeout(200);
    ok('selected words and C open the remark box', await p.locator('#remark-card').isVisible());
    await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok('a remark with no words is not kept', (await p.locator('#doc .note').count()) === 0 && (await view()) === 'doc');
    await select(); await p.waitForTimeout(250); await p.keyboard.press('c'); await p.waitForTimeout(200); await p.locator('#remark-card textarea').fill('Where is this measured?'); await p.keyboard.press('Control+Enter'); await p.waitForTimeout(250);
    ok('a written remark marks its passage, word for word', (await p.locator('#doc .note').first().textContent().catch(() => '')) === words.trim(), words);
    await go('en.html', '#/doc'); await p.waitForTimeout(250); ok('a reload keeps the remark', (await p.locator('#doc .note').count()) === 1);
    await p.evaluate(() => localStorage.clear());
  });

  await step('copies', async () => {
    await go('sample.html'); const kept = await p.evaluate(() => document.querySelectorAll('.slide .notes').length);
    await go('share.html'); ok('the audience copy holds no notes, and the speaker\'s file does', kept > 0 && (await p.evaluate(() => document.querySelectorAll('.notes').length + (document.documentElement.outerHTML.match(/class="notes"/g) || []).length)) === 0 && (await view()) === 'door', kept);
    await go('Tessimer.html'); ok('a product keeps its logo on the opening page', (await p.locator('#door img').count()) > 0 && await p.evaluate(() => { const i = document.querySelector('#door img'); return i.complete && i.naturalWidth > 0; }));
  });

  await step('keys', async () => {
    for (const f of ['sample.html', 'Guidebook.html', 'SlidesOnly.html']) {
      errs = []; await go(f); if ((await view()) === 'door') await p.keyboard.press('Enter');
      for (const k of ['ArrowRight', 'm', 'ArrowRight', 'n', 'r', 'g', 'c', 'Escape', 'o', 'Escape', 'v', 'Escape', '?', 'Escape', '/', 'Escape', 'Escape', 'd', 'j', 'c', 'Escape', 'r', 'm', '?', 'Escape', 'ArrowRight', 'd', 'p', 'ArrowRight', 'Escape']) { await p.keyboard.press(k); await p.waitForTimeout(50); }
      ok(f + ': every key pressed once leaves no script error', !errs.length, errs.join(' | '));
    }
  });

  await step('paper', async () => {
    if (engine !== 'chromium') { console.log('NOT RUN', engine, 'paper: only Chromium writes a PDF without a person'); return; }
    const pages = (buf) => (buf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
    await go('sample.html'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    ok('printing the slides gives one page a slide', pages(await p.pdf({ preferCSSPageSize: true, printBackground: true })) === 6);
    await p.keyboard.press('d'); await p.waitForTimeout(250); const handout = await p.pdf({ preferCSSPageSize: true, printBackground: true }), n = pages(handout);
    ok('printing the document gives the handout on A4: slides two to a page, then the document', n >= 4 && /MediaBox\s*\[\s*0\s+0\s+59\d/.test(handout.toString('latin1')), n);
    await p.waitForTimeout(500); ok('after printing, the document\'s figures are drawn again', !(await undrawn('#doc')).length);
  });
  // --- TEMPLATE-1: dark test template readability ---
  await step('dark template', async () => {
    await go('Dark.html');
    const ratio = async (sel) => p.evaluate((sel) => {
      const el = document.querySelector(sel); if (!el) return 0;
      const cs = getComputedStyle(el), rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
      const lum = (c) => { const a = rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
      const a = lum(cs.color), b = lum(cs.backgroundColor);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    }, sel);
    const door = await ratio('#door');
    ok('dark template: the opening page is readable', door >= 4.5, door.toFixed(2));
    await p.keyboard.press('Enter'); await p.waitForTimeout(180);
    const bar = await ratio('#bar');
    ok('dark template: the viewer bar is readable', bar >= 4.5, bar.toFixed(2));
    await p.keyboard.press('d'); await p.waitForTimeout(280);
    const doc = await ratio('#doc');
    ok('dark template: the document view is readable', doc >= 4.5, doc.toFixed(2));
  });
  for (const [idx, f] of ['HostileSvgA.html', 'HostileSvgB.html', 'HostileSvgC.html', 'HostileSvgE.html'].entries()) {
    await step('hostile SVG logo ' + f, async () => {
      errs = []; net = []; await go(f);
      if ((await view()) === 'door') { await p.keyboard.press('Enter'); await p.waitForTimeout(180); }
      const info = await p.evaluate(() => {
        const imgs = [...document.querySelectorAll('.slide.active [data-sign] img, .slide.active .tpl-logo img, #door .product-sign img')].filter((i) => i.getClientRects().length);
        return { pwned: window.PWNED, n: imgs.length, drawn: imgs.filter((i) => i.complete && i.naturalWidth > 0 && i.getBoundingClientRect().width > 0).length };
      });
      ok('hostile SVG ' + (idx + 1) + ': window.PWNED stays undefined, no script error, no network', info.pwned === undefined && !errs.length && !net.length, [info.pwned, ...errs, ...net].join(' | '));
      ok('hostile SVG ' + (idx + 1) + ': the logo is still drawn as an image', info.n > 0 && info.drawn > 0, JSON.stringify(info));
    });
  }
  // --- TEMPLATE-1: CHANGE 6 writers fuzz ---
  await step('template writers fuzz', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { fileURLToPath, pathToFileURL } = await import('node:url');
    const R = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const { templateIssues } = await import(pathToFileURL(path.join(R, 'packages/deck/dist/template/check.js')).href);
    const { frameHash } = await import(pathToFileURL(path.join(R, 'packages/deck/dist/template/load.js')).href);
    const { build } = await import(pathToFileURL(path.join(R, 'packages/deck/dist/assemble.js')).href);
    const { readTemplate } = await import(pathToFileURL(path.join(R, 'packages/deck/dist/template/read.js')).href);
    const SRC = path.join(R, 'checks/samples/templates/dark');
    const base = JSON.parse(fs.readFileSync(path.join(SRC, 'look.json'), 'utf8'));
    const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-fuzz-')));
    const slides = path.join(tmp, 'slides.html');
    fs.writeFileSync(slides, '<section class="slide" data-slide-id="cover" data-chapter="C" data-ground="paper" aria-label="Cover"><div class="stage"><div class="cover"><p class="eyebrow" data-sign></p><h1>Cover</h1></div></div></section>\n<section class="slide" data-slide-id="c" data-chapter="C" aria-label="Content"><header class="head"><h2>Content</h2></header><div class="stage"><div class="copy"><p>One.</p></div></div><p class="source">Source: test</p></section>\n');
    const rawPayloads = ['</style><script>window.PWNED=1</script>', '</script><script>window.PWNED=1</script>', '"><img src=x onerror=window.PWNED=1>'];
    const payloads = rawPayloads.flatMap((x) => [x, '#' + x]);
    const apply = (src, o, payload) => {
      const look = JSON.parse(JSON.stringify(src));
      let parent = look;
      for (let i = 0; i < o.path.length - 1; i++) parent = parent[o.path[i]];
      const last = o.path[o.path.length - 1];
      if (o.key) { const val = parent[last]; delete parent[last]; parent[payload] = val; }
      else parent[last] = payload;
      if (look.source && typeof look.source === 'object') {
        look.source.fingerprint = {}; look.source.sealed = { by: '', at: '' };
        look.source.frameHash = look.frame && typeof look.frame === 'object' ? frameHash(look.frame) : null;
      }
      return look;
    };
    const out = path.join(tmp, 'deck.html');
    const oldLog = console.log;
    const runFuzz = async (label, baseLook, prepare) => {
      const lookDir = path.join(tmp, 'look-' + label);
      const entries = [];
      (function walk(v, p) {
        if (typeof v === 'string') { entries.push({ path: p, key: false }); return; }
        if (Array.isArray(v)) { v.forEach((x, i) => walk(x, [...p, i])); return; }
        if (v && typeof v === 'object') for (const k of Object.keys(v)) { entries.push({ path: [...p, k], key: true }); walk(v[k], [...p, k]); }
      })(baseLook, []);
      prepare(lookDir);
      let total = 0, refused = 0, safe = 0, pwned = 0, fileRefused = 0, fileSafe = 0;
      const failures = [];
      for (const o of entries) for (const payload of payloads) {
        total++;
        fs.writeFileSync(path.join(lookDir, 'look.json'), JSON.stringify(apply(baseLook, o, payload), null, 2) + '\n');
        if (templateIssues(lookDir).length) { refused++; continue; }
        try { console.log = () => {}; build({ slides, lang: 'en', template: lookDir, out }); }
        catch (e) { failures.push(label + ' build: ' + String(e).slice(0, 120)); continue; }
        finally { console.log = oldLog; }
        const html = fs.readFileSync(out, 'utf8');
        if (html.includes(payload)) failures.push(label + ' raw payload in built deck');
        await p.goto('about:blank'); await p.goto(pathToFileURL(out).href);
        const hit = await p.evaluate(() => window.PWNED !== undefined);
        if (hit) { pwned++; failures.push(label + ' PWNED at ' + o.path.join('.')); } else safe++;
      }
      // File case: the same payloads in fonts/OFL.txt.
      for (const payload of payloads) {
        const look = JSON.parse(JSON.stringify(baseLook));
        look.source.fingerprint = {}; look.source.sealed = { by: '', at: '' }; look.source.frameHash = frameHash(look.frame);
        fs.writeFileSync(path.join(lookDir, 'look.json'), JSON.stringify(look, null, 2) + '\n');
        fs.writeFileSync(path.join(lookDir, 'fonts/OFL.txt'), payload);
        if (templateIssues(lookDir).length) { fileRefused++; continue; }
        try { console.log = () => {}; build({ slides, lang: 'en', template: lookDir, out }); }
        catch (e) { failures.push(label + ' licence build: ' + String(e).slice(0, 120)); continue; }
        finally { console.log = oldLog; }
        const html = fs.readFileSync(out, 'utf8');
        if (html.includes(payload)) failures.push(label + ' raw licence payload in built deck');
        await p.goto('about:blank'); await p.goto(pathToFileURL(out).href);
        const hit = await p.evaluate(() => window.PWNED !== undefined);
        if (hit) { pwned++; failures.push(label + ' PWNED in licence file'); } else fileSafe++;
      }
      return { entries: entries.length, total, refused, safe, pwned, fileRefused, fileSafe, failures };
    };
    const darkRes = await runFuzz('dark', base, (dir) => fs.cpSync(SRC, dir, { recursive: true }));
    // A look that template read wrote: read now produces # hex values.
    const readSrc = path.join(tmp, 'read-src');
    const gen = path.join(R, 'packages/deck/assets/templates/general/fonts');
    try { console.log = () => {}; await readTemplate(path.join(R, 'checks/samples/templates/hostile-read.pptx'), readSrc, undefined, ['Sora=' + path.join(gen, 'sora-variable.woff2') + '@400']); }
    finally { console.log = oldLog; }
    const readLook = JSON.parse(fs.readFileSync(path.join(readSrc, 'look.json'), 'utf8'));
    const page = 'page-1.png', c = (v) => ({ value: v, from: 'chosen', page });
    const m = readLook.material;
    m.parts.keyCard = { ground: c('ink'), ink: c('white'), rule: c('hair'), em: c('on-deep') };
    m.parts.tableHead = { color: c('ink'), ground: c('white'), rule: c('ink') };
    m.parts.figureMain = { color: c('accent') };
    m.parts.cornerFactor = c(1); m.parts.figureFace = c('figure'); m.parts.emphasis = { color: c('focus') }; m.parts.mark = { color: c('focus') };
    m.forms.numbers = c('rules'); m.forms.sectionMark = c('rule'); if (m.forms.table.from === 'chosen') m.forms.table = c('rules');
    m.faces[0].weights[0].licence = c('fonts/OFL.txt');
    fs.mkdirSync(path.join(readSrc, 'theirs'), { recursive: true });
    fs.writeFileSync(path.join(readSrc, 'theirs', page), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAAxB5AAAAAElFTkSuQmCC', 'base64'));
    fs.copyFileSync(path.join(gen, 'OFL.txt'), path.join(readSrc, 'fonts', 'OFL.txt'));
    readLook.house = [`${page} | * | Keep the look at its own size and keep its required label readable.`];
    readLook.source.fingerprint = {}; readLook.source.sealed = { by: '', at: '' };
    fs.writeFileSync(path.join(readSrc, 'look.json'), JSON.stringify(readLook, null, 2) + '\n');
    const readSrcOk = templateIssues(readSrc).length === 0;
    const readRes = await runFuzz('read', readLook, (dir) => fs.cpSync(readSrc, dir, { recursive: true }));
    fs.rmSync(tmp, { recursive: true, force: true });
    for (const [label, r] of [['dark', darkRes], ['read', readRes]]) console.log(`template writers fuzz (${label}): ${r.entries} strings x ${payloads.length} payloads = ${r.total} cases: ${r.refused} refused by check, ${r.safe} built and drawn-safe; licence file: ${r.fileRefused} refused, ${r.fileSafe} built and drawn-safe; PWNED ${r.pwned}`);
    ok('template writers fuzz writes every look string safely', readSrcOk && darkRes.pwned === 0 && readRes.pwned === 0 && !darkRes.failures.length && !readRes.failures.length, [...darkRes.failures, ...readRes.failures].slice(0, 3).join(' | '));
  });
  // --- TEMPLATE-2: hostile strings in a PowerPoint file are read as data, never as markup ---
  await step('hostile read template', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const R = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const { readTemplate } = await import(pathToFileURL(path.join(R, 'packages/deck/dist/template/read.js')).href);
    const { templateIssues } = await import(pathToFileURL(path.join(R, 'packages/deck/dist/template/check.js')).href);
    const { build } = await import(pathToFileURL(path.join(R, 'packages/deck/dist/assemble.js')).href);
    const payloads = ['</style><script>window.PWNED=1</script>', '</script><script>window.PWNED=1</script>', '"><img src=x onerror=window.PWNED=1>'];
    const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-hread-')));
    const dir = path.join(tmp, 'look');
    const gen = path.join(R, 'packages/deck/assets/templates/general/fonts');
    const oldLog = console.log;
    try { console.log = () => {}; await readTemplate(path.join(R, 'checks/samples/templates/hostile-read.pptx'), dir, undefined, ['Sora=' + path.join(gen, 'sora-variable.woff2') + '@400']); }
    finally { console.log = oldLog; }
    const lf = path.join(dir, 'look.json');
    const look = JSON.parse(fs.readFileSync(lf, 'utf8'));
    const page = 'page-1.png', c = (v) => ({ value: v, from: 'chosen', page });
    const m = look.material;
    m.parts.keyCard = { ground: c('ink'), ink: c('white'), rule: c('hair'), em: c('on-deep') };
    m.parts.tableHead = { color: c('ink'), ground: c('white'), rule: c('ink') };
    m.parts.figureMain = { color: c('accent') };
    m.parts.cornerFactor = c(1); m.parts.figureFace = c('figure'); m.parts.emphasis = { color: c('focus') }; m.parts.mark = { color: c('focus') };
    m.forms.numbers = c('rules'); m.forms.sectionMark = c('rule'); if (m.forms.table.from === 'chosen') m.forms.table = c('rules');
    m.faces[0].weights[0].licence = c('fonts/OFL.txt');
    fs.mkdirSync(path.join(dir, 'theirs'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'theirs', page), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAAxB5AAAAAElFTkSuQmCC', 'base64'));
    fs.copyFileSync(path.join(gen, 'OFL.txt'), path.join(dir, 'fonts', 'OFL.txt'));
    look.house = [`${page} | * | Keep the look at its own size and keep its required label readable.`];
    look.source.fingerprint = {}; look.source.sealed = { by: '', at: '' };
    fs.writeFileSync(lf, JSON.stringify(look, null, 2) + '\n');
    const facesOk = (m.faces ?? []).every((f) => !payloads.some((x) => f.family.value.includes(x) || (f.weights ?? []).some((w) => w.weight.value.includes(x) || w.style.value.includes(x))));
    const issues = templateIssues(dir);
    ok('hostile PowerPoint typefaces are left out and the look passes check', facesOk && issues.length === 0, JSON.stringify(issues));
    const slides = path.join(tmp, 'slides.html'), out = path.join(tmp, 'deck.html');
    fs.writeFileSync(slides, '<section class="slide" data-slide-id="cover" data-chapter="C" data-ground="paper" aria-label="Cover"><div class="stage"><div class="cover"><p class="eyebrow" data-sign></p><h1>Cover</h1></div></div></section>\n<section class="slide" data-slide-id="c" data-chapter="C" aria-label="Content"><header class="head"><h2>Content</h2></header><div class="stage"><div class="copy"><p>One.</p></div></div><p class="source">Source: test</p></section>\n');
    try { console.log = () => {}; build({ slides, lang: 'en', template: dir, out }); } finally { console.log = oldLog; }
    const html = fs.readFileSync(out, 'utf8');
    const raw = payloads.filter((x) => html.includes(x));
    errs = []; net = [];
    await p.goto('about:blank'); await p.goto(pathToFileURL(out).href); await p.waitForTimeout(250);
    const info = await p.evaluate(() => ({ pwned: window.PWNED, label: [...document.querySelectorAll('.slide .tpl-label, .slide .tpl-fixed')].map((e) => e.textContent).join(' ') }));
    ok('hostile PowerPoint strings stay escaped and inert in Chromium', raw.length === 0 && info.pwned === undefined && !errs.length && !net.length, JSON.stringify({ raw, pwned: info.pwned, errs, net }));
    ok('hostile PowerPoint label text is drawn as words', payloads.some((x) => info.label.includes(x)), info.label.slice(0, 120));
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  // --- end TEMPLATE-2 ---
  // --- end TEMPLATE-1 ---
  await desk.close();

  const phone = await b.newContext({ viewport: { width: 390, height: 844 }, offline: true, reducedMotion: 'reduce', hasTouch: true, ...(engine === 'chromium' ? { isMobile: true } : {}) });
  const q = await phone.newPage(); const perrs = []; q.on('pageerror', (e) => perrs.push(e.message)); q.setDefaultTimeout(8000);
  const wide = () => q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const f of ['sample.html', 'Tessimer-EN.html', 'Guidebook.html']) {
    await step('phone ' + f, async () => {
      await q.goto('about:blank'); await q.goto(url(f)); await q.evaluate(() => deck.ready); await q.waitForTimeout(250);
      if (await q.evaluate(() => deck.view()) === 'door') { ok(f + ': phone: the opening page fits the width', (await wide()) <= 1); await q.locator('#door .way--deck').tap(); await q.waitForTimeout(500); }
      ok(f + ': phone: the slides open as one column', await q.evaluate(() => document.documentElement.classList.contains('reading')));
      ok(f + ': phone: the column fits the width', (await wide()) <= 1, await wide());
      ok(f + ': phone: upright, no control opens a slide a third of its size', (await q.evaluate(() => [...document.querySelectorAll('.readhead button')].filter((x) => x.offsetWidth).length)) === 0);
      const figs = await q.evaluate(() => [...document.querySelectorAll('.slide .fig')].map((g) => { const s = g.querySelector('svg'), id = g.closest('.slide').dataset.slideId; if (!s) return { id, says: g.hasAttribute('data-says') }; const r = s.getBoundingClientRect(), k = r.width / s.viewBox.baseVal.width; return { id, w: r.width, sizes: [...new Set([...s.querySelectorAll('text')].filter((t) => t.textContent).map((t) => Math.round(parseFloat(getComputedStyle(t).fontSize) * k)))] }; }));
      ok(f + ': phone: each figure is drawn for the column, or says its numbers in a sentence', figs.every((g) => g.w > 200 || g.says), figs.filter((g) => !(g.w > 200 || g.says)).map((g) => g.id).join(' '));
      ok(f + ': phone: a figure\'s words stand at 12, 15, 19 or 23', figs.every((g) => !g.sizes || g.sizes.every((s) => [12, 15, 19, 23].includes(s))), figs.filter((g) => g.sizes && !g.sizes.every((s) => [12, 15, 19, 23].includes(s))).map((g) => g.id + ' ' + g.sizes).join(' | '));
      // Every way to a slide keeps the column: the panel, a pick in the contents, the overview and the end of a show.
      const column = () => q.evaluate(() => document.documentElement.classList.contains('reading'));
      await q.locator('#bar [data-do=contents]').tap(); await q.waitForTimeout(300); const withPanel = await column();
      await q.locator('#side [data-to="2"]').first().tap(); await q.waitForTimeout(400);
      ok(f + ': phone: Contents and a pick in it keep the column, at the slide picked', withPanel && (await column()) && /^3\s*\//.test(await q.locator('#count').textContent()), await q.locator('#count').textContent());
      await q.evaluate(() => deck.setMode('overview')); await q.waitForTimeout(300); await q.locator('.frame').nth(1).tap(); await q.waitForTimeout(400);
      ok(f + ': phone: a pick in the overview returns to the column', await column());
      await q.evaluate(() => { document.documentElement.requestFullscreen = null; deck.present(true); }); await q.waitForTimeout(250); await q.evaluate(() => deck.present(false)); await q.waitForTimeout(300);
      ok(f + ': phone: the end of a show returns to the column', await column());
      if (await q.locator('#bar [data-do=doc]').count()) { await q.locator('#bar [data-do=doc]').tap(); await q.waitForTimeout(500); ok(f + ': phone: the document fits the width', (await q.evaluate(() => deck.view())) === 'doc' && (await wide()) <= 1, await wide()); await q.locator('#bar [data-do=doc]').tap(); await q.waitForTimeout(400); ok(f + ': phone: the slides come back as the column', await q.evaluate(() => document.documentElement.classList.contains('reading'))); }
      await q.setViewportSize({ width: 844, height: 390 }); await q.waitForTimeout(450);
      ok(f + ': phone on its side: the slides stand as slides', await q.evaluate(() => { const s = document.querySelector('.slide'), r = s.getBoundingClientRect(); return Math.abs(r.width / r.height - 16 / 9) < .02; }));
      await q.evaluate(() => deck.setMode('slide')); await q.waitForTimeout(200);
      await q.setViewportSize({ width: 390, height: 844 }); await q.waitForTimeout(400);
      ok(f + ': phone: turned upright from one slide, it shows the column', await q.evaluate(() => document.documentElement.classList.contains('reading')));
    });
  }
  // A template that is not learned (no reading twin markup) still draws its logos on the phone cards, as before the learned reading column.
  await step('phone non-learned template logos', async () => {
    await q.goto('about:blank'); await q.goto(url('Dark.html')); await q.evaluate(() => deck.ready); await q.waitForTimeout(250);
    if (await q.evaluate(() => deck.view()) === 'door') { await q.locator('#door .way--deck').tap(); await q.waitForTimeout(500); }
    const info = await q.evaluate(() => ({
      reading: document.documentElement.classList.contains('reading'),
      slides: [...document.querySelectorAll('#stage .slide')].map((s) => ({
        id: s.dataset.slideId || '',
        logos: [...s.querySelectorAll('.tpl-logo')].filter((el) => { const c = getComputedStyle(el), r = el.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0 && r.height > 0; })
          .map((el) => { const i = el.querySelector('img'), r = i && i.getBoundingClientRect(); return Boolean(r && r.width > 0 && r.height > 0); }),
      })),
    }));
    ok(info.reading, 'Dark.html: a template that is not learned opens the phone column');
    const withLogo = info.slides.filter((s) => s.logos.length > 0);
    ok(withLogo.length === 4 && withLogo.every((s) => s.logos.every(Boolean)),
      'Dark.html: a template that is not learned keeps its image logos on the phone cards', JSON.stringify(info.slides));
  });
  ok('phone: no script error', !perrs.length, perrs.join(' | '));

  // ==== Checks on every surface, draft and build messages ====
  await step('engine debts', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const os = await import('node:os');
    const { spawnSync } = await import('node:child_process');
    const root = path.resolve(import.meta.dirname, '..');
    const cli = path.join(root, 'packages/deck/dist/cli.js');
    const src = path.join(root, 'checks/samples');
    const outDir = path.resolve(dir, 'debts');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-verify-'));
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    const run = (args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
    const build = (name, extra = []) => {
      const r = run(['deck', 'build', path.join(src, 'check', name + '.html'), ...extra, '--out', path.join(outDir, name + '.html')]);
      if (r.status !== 0) throw new Error(r.stdout + r.stderr);
      return path.join(outDir, name + '.html');
    };
    try {
      build('over-title', ['--lang', 'en-US']); build('fig-contrast', ['--lang', 'en-US']); build('fig-contrast-large', ['--lang', 'en-US']); build('fig-line-cross', ['--lang', 'en-US']);
      build('read-pair-cover', ['--lang', 'en-US', '--template', path.join(src, 'templates/contrast-read')]);
      build('css-content', ['--lang', 'en-US']); build('italic-han', ['--lang', 'zh-CN']); build('phone-overflow', ['--lang', 'en-US']);
      build('phone-overlap', ['--lang', 'en-US']); build('cover-long', ['--lang', 'en-US']); build('print-slides', ['--lang', 'en-US']);
      build('doc-wide', ['--doc', path.join(src, 'check/doc-wide.md'), '--lang', 'en-US']);
      const drift = run(['deck', 'build', path.join(src, 'check/label-drift.html'), '--doc', path.join(src, 'check/label-drift.md'), '--lang', 'en-US', '--out', path.join(outDir, 'label-drift.html')]);
      ok('deck build warns when a figure label differs from the document', drift.status === 0 && /Labels:/.test(drift.stdout) && /"Mon" \(columns figure\)/.test(drift.stdout), drift.stdout);
      const dayHtml = path.join(outDir, 'unit-day.html');
      fs.writeFileSync(dayHtml, '<section class="slide" data-slide-id="rates" data-chapter="Rates" aria-label="Days per repair">\n<header class="head"><h2>Days per repair</h2></header>\n<div class="stage"><figure class="fig" data-fig="bars" aria-label="Days per repair."><script type="application/json">{"unit":"/day","items":[["A",42],["B",30]]}</script></figure></div>\n</section>\n');
      const dayDeck = path.join(outDir, 'unit-day-deck.html');
      const dayBuild = run(['deck', 'build', dayHtml, '--lang', 'en-US', '--out', dayDeck]);
      const dctx = await b.newContext({ viewport: { width: 1440, height: 810 }, offline: true, reducedMotion: 'reduce' });
      const dp = await dctx.newPage(); dp.setDefaultTimeout(15000); const derr = []; dp.on('pageerror', (e) => derr.push(e.message));
      const report = async (file) => {
        await dp.goto('about:blank'); await dp.goto(pathToFileURL(file).href + '?report'); await dp.evaluate(() => deck.ready);
        return JSON.parse(await dp.evaluate(() => document.querySelector('#deck-report').textContent));
      };
      const slideBad = (r, name) => r.slides.flatMap((s) => s.bad.filter((x) => x[0] === name).map((x) => x[1]));
      const secBad = (r, name) => (r.sections || []).flatMap((s) => s.bad.filter((x) => x[0] === name).map((x) => s.name + ' ' + x[1]));
      const one = async (name) => report(path.join(outDir, name + '.html'));
      let r = await one('over-title'); ok('check: a mark or label over a title is flagged', slideBad(r, 'Overlap').some((w) => /A mark or label sits over the title/.test(w)), JSON.stringify(slideBad(r, 'Overlap')));
      r = await one('fig-contrast'); ok('check: figure words under 4.5:1 are flagged with both colours and the ratio', slideBad(r, 'Contrast').some((w) => /Words in the figure are #8c8c8c on #ffffff, 3\.4:1, under 4\.5:1/.test(w)), JSON.stringify(slideBad(r, 'Contrast')));
      r = await one('fig-contrast-large'); ok('check: figure words at 60 px or more need only 3:1', !slideBad(r, 'Contrast').length, JSON.stringify(slideBad(r, 'Contrast')));
      r = await one('fig-line-cross'); ok('check: a line crossing a figure label is flagged', slideBad(r, 'Figure').some((w) => /A line crosses the label: "Count only, reject nothing"/.test(w)), JSON.stringify(slideBad(r, 'Figure')));
      r = await one('read-pair-cover'); { const cn = slideBad(r, 'Contrast note'); ok('check: a read cover title at 60 px or more needs only 3:1, while its subtitle and footer are noted', cn.some((w) => /"Subtitle words"/.test(w)) && cn.some((w) => /"Footer words"/.test(w)) && !cn.some((w) => /"Cover title"/.test(w)) && !slideBad(r, 'Contrast').length, JSON.stringify(cn)); }
      r = await one('css-content'); ok('check: a label written by CSS content is flagged', slideBad(r, 'Content').some((w) => /A label is written by CSS content, which the check cannot read/.test(w)), JSON.stringify(slideBad(r, 'Content')));
      r = await one('italic-han'); ok('check: italic Chinese is flagged', slideBad(r, 'Italic').some((w) => /Chinese text is set in italic/.test(w)), JSON.stringify(slideBad(r, 'Italic')));
      r = await one('phone-overflow'); ok('check: text leaving its box in the phone column is flagged', slideBad(r, 'Fit').some((w) => /In the phone column, text leaves its box/.test(w)), JSON.stringify(slideBad(r, 'Fit')));
      r = await one('phone-overlap'); ok('check: text overlapping in the phone column is flagged', slideBad(r, 'Overlap').some((w) => /In the phone column, two pieces of text overlap/.test(w)), JSON.stringify(slideBad(r, 'Overlap')));
      r = await one('cover-long'); ok('check: a cover title too long for the cover is refused', slideBad(r, 'Title').some((w) => /The cover title runs to 10 words/.test(w)), JSON.stringify(slideBad(r, 'Title')));
      r = await one('print-slides'); ok('check: text leaving its box in the printed slides is flagged', slideBad(r, 'Fit').some((w) => /In the printed slides, text leaves its box/.test(w)), JSON.stringify(slideBad(r, 'Fit')));
      r = await one('doc-wide');
      ok('check: text leaving its box at 1180 wide in the document is flagged', secBad(r, 'Fit').some((w) => /In the document at 1180 wide, text leaves its box/.test(w)), JSON.stringify(secBad(r, 'Fit')));
      ok('check: text leaving its box at 820 wide in the document is flagged', secBad(r, 'Fit').some((w) => /In the document at 820 wide, text leaves its box/.test(w)), JSON.stringify(secBad(r, 'Fit')));
      ok('check: text leaving its box in the print handout is flagged', secBad(r, 'Fit').some((w) => /In the print handout, text leaves its box/.test(w)), JSON.stringify(secBad(r, 'Fit')));
      r = await one('label-drift'); ok('check: a drifted figure label is kept as a note', slideBad(r, 'Label').some((w) => /"Mon" \(columns figure\)/.test(w)), JSON.stringify(slideBad(r, 'Label')));
      await dp.goto('about:blank'); await dp.goto(pathToFileURL(dayDeck).href + '?shot=1'); await dp.evaluate(() => deck.ready);
      const dayText = await dp.locator('figure.fig svg').textContent().catch(() => '');
      ok('a figure unit that starts with a slash stays against the number', dayBuild.status === 0 && /42\/day/.test(dayText) && !/42 \/day/.test(dayText), dayText);
      // Every existing sample still passes with no finding on the document or paper surfaces.
      const extra = [];
      for (const f of ALL) { const q = await report(path.resolve(dir, f)); if ((q.sections || []).length || q.slides.some((s) => s.bad.some(([n]) => !['Fill', 'Mark', 'Number', 'Label', 'Fit note'].includes(n)))) extra.push(f); }
      ok('every existing sample still passes the checks on every surface', !extra.length, extra.join(' '));
      // The ?qa Check tab shows the same findings, on slides and in the document.
      await dp.goto(pathToFileURL(path.join(outDir, 'over-title.html')).href + '?qa'); await dp.evaluate(() => deck.ready);
      await dp.waitForFunction(() => /A mark or label sits over the title/.test(document.querySelector('#side')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
      ok('the ?qa Check tab shows a finding on a slide', /A mark or label sits over the title/.test(await dp.locator('#side').textContent()), (await dp.locator('#side').textContent()).slice(0, 120));
      await dp.goto(pathToFileURL(path.join(outDir, 'doc-wide.html')).href + '?qa'); await dp.evaluate(() => deck.ready);
      await dp.waitForFunction(() => /In the document at 1180 wide/.test(document.querySelector('#side')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
      ok('the ?qa Check tab shows a finding in the document', /In the document at 1180 wide/.test(await dp.locator('#side').textContent()), (await dp.locator('#side').textContent()).slice(0, 120));
      // The terminal check prints the same finding.
      const term = run(['deck', 'check', path.join(outDir, 'over-title.html')]);
      ok('deck check prints a new finding in the terminal', term.status !== 0 && /Overlap: A mark or label sits over the title/.test(term.stdout), term.stdout + term.stderr);
      // Draft: numbering, the two lists and the table with a figure keep a TO DO line, and an existing path is named with what to do.
      const draft = (name, out) => run(['deck', 'draft', path.join(src, 'draft', name + '.md'), '--brief', path.join(src, 'draft/brief.md'), '--out', out]);
      const numbered = path.join(outDir, 'numbered.html'); let d = draft('numbered', numbered);
      ok('deck draft keeps the document numbering 2.1', d.status === 0 && /<h2>2\.1 First point<\/h2>/.test(fs.readFileSync(numbered, 'utf8')), d.stdout + d.stderr);
      const lists = path.join(outDir, 'two-lists.html'); d = draft('two-lists', lists);
      ok('deck draft marks a slide with a second list TO DO, naming the list left out', d.status === 0 && /data-todo="its second list \(3 items\) is left out/.test(fs.readFileSync(lists, 'utf8')), d.stdout + d.stderr);
      const refuse1 = run(['deck', 'build', lists, '--doc', path.join(src, 'draft/two-lists.md'), '--lang', 'en-US', '--out', path.join(outDir, 'two-lists-talk.html')]);
      ok('deck build refuses the slide when draft left out a second list', refuse1.status !== 0 && /TO DO/.test(refuse1.stdout + refuse1.stderr) && /second list/.test(refuse1.stdout + refuse1.stderr), refuse1.stdout + refuse1.stderr);
      const tf = path.join(outDir, 'table-figure.html'); d = draft('table-figure', tf);
      ok('deck draft marks a slide with a table and a figure TO DO, naming the table left out', d.status === 0 && /data-todo="its table \(2 rows and 2 columns\) is left out/.test(fs.readFileSync(tf, 'utf8')), d.stdout + d.stderr);
      const refuse2 = run(['deck', 'build', tf, '--doc', path.join(src, 'draft/table-figure.md'), '--lang', 'en-US', '--out', path.join(outDir, 'table-figure-talk.html')]);
      ok('deck build refuses the slide when draft left out a table', refuse2.status !== 0 && /TO DO/.test(refuse2.stdout + refuse2.stderr) && /table \(2 rows and 2 columns\)/.test(refuse2.stdout + refuse2.stderr), refuse2.stdout + refuse2.stderr);
      d = draft('numbered', numbered);
      ok('deck draft on an existing path names the file and says what to do', d.status !== 0 && /numbered\.html/.test(d.stdout + d.stderr) && /Delete or move|choose a new path/.test(d.stdout + d.stderr), d.stdout + d.stderr);
      ok('engine debts samples raised no script error', !derr.length, derr.join(' | '));
      await dctx.close();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
  // ==== End checks on every surface, draft and build messages ====
} finally { await b.close(); }
console.log(bad ? `${engine}: ${bad} of ${ran} FAILED` : `${engine}: all ${ran} pass`);
process.exit(bad ? 1 : 0);
