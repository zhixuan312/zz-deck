// node verify.mjs <dir of built samples> [chromium|webkit]
// What a release must do, in one browser engine: every sample opens offline with no script error, every slide passes the file's own
// checks in this engine, every figure is drawn by every way in, the opening page, the slides and the document lead to each other,
// a remark is kept, the audience copy holds no notes, a phone gets its column, and paper gets its pages.
// The samples are gen.sh's: sample.html and share.html (the zh-CN talk and its audience copy), en.html, Dockline.html,
// Dockline-EN.html, Memo.html, Big.html, SlidesOnly.html, Guidebook.html.
import { pathToFileURL } from 'node:url';
import * as pw from '@playwright/test';
const [, , dir, engine = 'chromium'] = process.argv; let bad = 0, ran = 0;
const ok = (name, pass, detail = '') => { ran++; if (!pass) bad++; if (!pass) console.log('FAIL', engine, name, String(detail).slice(0, 400)); };
const url = (f, tail = '') => pathToFileURL(dir + '/' + f).href + tail;
const ALL = ['sample.html', 'share.html', 'en.html', 'Dockline.html', 'Dockline-EN.html', 'Memo.html', 'Big.html', 'SlidesOnly.html', 'Guidebook.html'];
const NOTES = ['Fill', 'Mark', 'Number'];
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
    await go('Dockline.html'); ok('a product keeps its logo on the opening page', (await p.locator('#door img').count()) > 0 && await p.evaluate(() => { const i = document.querySelector('#door img'); return i.complete && i.naturalWidth > 0; }));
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
  await desk.close();

  const phone = await b.newContext({ viewport: { width: 390, height: 844 }, offline: true, reducedMotion: 'reduce', hasTouch: true, ...(engine === 'chromium' ? { isMobile: true } : {}) });
  const q = await phone.newPage(); const perrs = []; q.on('pageerror', (e) => perrs.push(e.message)); q.setDefaultTimeout(8000);
  const wide = () => q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const f of ['sample.html', 'Dockline-EN.html', 'Guidebook.html']) {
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
  ok('phone: no script error', !perrs.length, perrs.join(' | '));
} finally { await b.close(); }
console.log(bad ? `${engine}: ${bad} of ${ran} FAILED` : `${engine}: all ${ran} pass`);
process.exit(bad ? 1 : 0);
