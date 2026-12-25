import { useEmptyDeckHome } from './deck-home.mjs';
useEmptyDeckHome();
// node checks/appendix.mjs [chromium|webkit]
// The appendix, in one browser engine. The sample of checks/samples/sample-set/ takes the appendix of checks/samples/appendix/
// (three sections of the document, three backup slides), in both languages and in our look and two learned ones, and proves:
// the reading time, the section count and the share read count the text before the appendix; the appendix has its own time;
// the talk's count, line, chapters and closing page leave the backup slides out; the backup slides read A1 to A3 in every place
// a slide's number is shown; and the same deck without the appendix shows none of it.
// Pictures of each surface go to out/appendix/shots/.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import * as pw from '@playwright/test';

const ROOT = path.resolve(import.meta.dirname, '..');
const CLI = path.join(ROOT, 'packages/deck/dist/cli.js');
const engine = process.argv[2] ?? 'chromium';
const OUT = path.join(ROOT, 'out/appendix', engine), SHOTS = path.join(ROOT, 'out/appendix/shots');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });
let ran = 0, bad = 0;
const ok = (name, pass, detail = '') => { ran++; if (!pass) { bad++; console.log(`FAIL ${engine} ${name}: ${String(detail).slice(0, 400)}`); } };
const cli = (...args) => {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};
const must = (...args) => { const r = cli(...args); if (r.status !== 0) throw new Error(`${args.slice(0, 2).join(' ')}: ${r.out.slice(0, 600)}`); return r.out; };
const read = (...p) => fs.readFileSync(path.join(ROOT, 'checks/samples', ...p), 'utf8');

const WORDS = {
  'en-US': { chapter: 'Appendix', time: (n) => `about ${n} min`, done: 'read to the end' },
  'zh-CN': { chapter: '附录', time: (n) => `约 ${n} 分钟`, done: '已读完' },
};
const looks = { ours: 'ours' };
for (const [id, file] of [['brimmel', 'brimmel-template.pptx'], ['wrenholt', 'wrenholt-report.docx']]) {
  const dir = path.join(OUT, `look-${id}`);
  must('template', 'read', path.join(ROOT, 'checks/samples/companies', id, file), '--out', dir);
  looks[id] = dir;
}
const decks = [];
for (const [look, template] of Object.entries(looks)) for (const lang of Object.keys(WORDS)) {
  if (look !== 'ours' && lang === 'zh-CN') continue;
  const base = path.join(OUT, `${look}-${lang}`);
  fs.writeFileSync(`${base}.md`, read('sample-set', lang, 'article.md') + read('appendix', lang, 'article-tail.md'));
  fs.writeFileSync(`${base}.slides.html`, read('sample-set', lang, 'slides.html') + read('appendix', lang, 'slides-tail.html'));
  const said = must('deck', 'build', `${base}.slides.html`, '--doc', `${base}.md`, '--lang', lang, '--template', template, '--out', `${base}.html`);
  ok(`${look} ${lang}: build counts the talk and its backup slides`, /14 slides and 3 backup slides \(A1 to A3\)/.test(said), said.split('\n')[0]);
  fs.writeFileSync(`${base}.plain.md`, read('sample-set', lang, 'article.md'));
  fs.writeFileSync(`${base}.plain.slides.html`, read('sample-set', lang, 'slides.html'));
  must('deck', 'build', `${base}.plain.slides.html`, '--doc', `${base}.plain.md`, '--lang', lang, '--template', template, '--out', `${base}.plain.html`);
  decks.push({ look, lang, base });
}

// The rule on its own: where the appendix begins, and what is not one.
{
  const doc = (name, text) => { const f = path.join(OUT, `${name}.md`); fs.writeFileSync(f, text); return f; };
  const slides = (name, ...chapters) => {
    const f = path.join(OUT, `${name}.html`);
    fs.writeFileSync(f, chapters.map((c, i) => `<section class="slide" data-slide-id="s${i}" data-chapter="${c}" aria-label="Slide ${i}"><div class="stage"><div class="statement"><h1>Words</h1></div></div></section>`).join('\n'));
    return f;
  };
  const mark = (text) => {
    const out = path.join(OUT, 'rule.out.html');
    must('deck', 'build', slides('rule', 'One', 'Two'), '--doc', doc('rule', text), '--lang', 'en-US', '--template', 'ours', '--out', out);
    return /<article id="doc"[^>]*\bdata-appendix="([^"]*)"/.exec(fs.readFileSync(out, 'utf8'))?.[1] ?? '';
  };
  ok('a numbered appendix is found', mark('# T\n\n## 1. One\n\na\n\n## 2. Appendix\n\nb\n') === '2-appendix');
  ok('Appendices is the same word', mark('# T\n\n## One\n\na\n\n## Appendices\n\nb\n') === 'appendices');
  ok('八、附录 is found', mark('# T\n\n## 一、背景\n\na\n\n## 八、附录\n\nb\n') === '八附录');
  ok('Sources and Annex are the text', mark('# T\n\n## One\n\na\n\n## Annex\n\nb\n\n## Sources\n\nc\n\n## 附件\n\nd\n') === '');
  ok('a deeper heading does not open it', mark('# T\n\n## One\n\n### Appendix\n\na\n\n## Two\n\nb\n') === '');
  ok('a heading that only speaks of it does not open it', mark('# T\n\n## One\n\na\n\n## Appendix-free reports\n\nb\n\n## See the appendix\n\nc\n') === '');
  const refuse = (...chapters) => cli('deck', 'build', slides('order', ...chapters), '--lang', 'en-US', '--template', 'ours', '--out', path.join(OUT, 'order.out.html'));
  const mid = refuse('One', 'Appendix', 'Two');
  ok('a slide after the backup slides is refused by number', mid.status !== 0 && /Slide 3 is in the chapter "Two", after the backup slides that begin at slide 2/.test(mid.out), mid.out);
  const first = refuse('Appendix', 'Appendix');
  ok('a deck of backup slides alone is refused', first.status !== 0 && /Slide 1 is in the chapter "Appendix"/.test(first.out), first.out);
}

const browser = await pw[engine].launch();
try {
  await Promise.all(decks.map(async ({ look, lang, base }) => {
    const W = WORDS[lang], tag = `${look} ${lang}`;
    const desk = await browser.newContext({ viewport: { width: 1440, height: 810 }, offline: true, reducedMotion: 'reduce' });
    const p = await desk.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    p.setDefaultTimeout(15000);
    const go = async (f, tail = '') => { await p.goto('about:blank'); await p.goto(pathToFileURL(f).href + tail); await p.evaluate(() => deck.ready); await p.waitForTimeout(120); };
    const shot = async (name) => { if (engine === 'chromium') await p.screenshot({ path: path.join(SHOTS, `${look}-${lang}-${name}.png`) }); };
    const facts = (sel) => p.evaluate((sel) => Object.fromEntries([...document.querySelectorAll(`${sel} .facts div`)].map((d) => [d.querySelector('dt').textContent, d.querySelector('dd').textContent])), sel);
    const count = () => p.locator('#count').textContent();

    await go(`${base}.plain.html`);
    const plain = await facts('#door');
    ok(`${tag}: a deck without an appendix names none`, !(W.chapter in plain) && !(await p.locator('.apart').count()), JSON.stringify(plain));

    await go(`${base}.html`);
    const door = await facts('#door');
    await shot('opening');
    const same = Object.keys(plain).every((k) => plain[k] === door[k]);
    ok(`${tag}: the opening page counts the talk and the text alone`, same, `${JSON.stringify(plain)} ${JSON.stringify(door)}`);
    ok(`${tag}: the opening page gives the appendix its own time`, /\d/.test(door[W.chapter] ?? ''), JSON.stringify(door));
    ok(`${tag}: the opening line has no piece for the appendix`, !(await p.locator('#door .path').innerText()).includes(W.chapter));

    // The slides.
    await p.keyboard.press('Enter');
    ok(`${tag}: the count is the talk's`, /^1 \/ 14$/.test(await count()), await count());
    ok(`${tag}: the line has one piece a slide of the talk`, (await p.locator('#trail i').count()) === 14);
    ok(`${tag}: the cover's chapters leave the appendix out`, !(await p.evaluate(() => [...document.querySelectorAll('.talk b')].map((x) => x.textContent))).includes(W.chapter));
    await p.keyboard.press('End');
    ok(`${tag}: End goes to the closing slide`, /^14 \/ 14$/.test(await count()), await count());
    const kinds = await p.evaluate(() => deck.slides.map((s) => s.dataset.zzKind ?? ''));
    if (look !== 'ours') ok(`${tag}: the closing page is the talk's last slide, and no backup slide takes it`, kinds[13] === 'closing' && !kinds.slice(14).includes('closing') && kinds[16] === 'statement-section', kinds.join(','));
    await shot('closing');
    await p.keyboard.press('ArrowRight');
    ok(`${tag}: the next slide is A1`, /^A1 \/ A3$/.test(await count()), await count());
    ok(`${tag}: the line stays full in the backup slides`, await p.evaluate(() => [...document.querySelectorAll('#trail i')].every((i) => i.style.getPropertyValue('--f') === '1')));
    const foot = await p.evaluate(() => deck.slides.slice(12).map((s) => s.querySelector('.foot .no').textContent));
    ok(`${tag}: the slides carry 13, 14, A1, A2, A3`, foot.join() === '13,14,A1,A2,A3', foot.join());
    await shot('a1');
    await p.keyboard.press('End');
    ok(`${tag}: End again goes to the last backup slide`, /^A3 \/ A3$/.test(await count()), await count());
    await p.keyboard.press('m');
    const tree = await p.evaluate(() => [...document.querySelectorAll('#side .node')].map((n) => n.textContent + (n.matches('.apart') ? ' <apart>' : '')));
    ok(`${tag}: the contents set the appendix apart`, tree.filter((x) => x.endsWith('<apart>')).join() === `${W.chapter} <apart>` && tree.at(-1).startsWith('A3'), tree.slice(-4).join(' | '));
    await shot('contents');
    await p.locator('#side input').fill('a2');
    await p.keyboard.press('Enter');
    ok(`${tag}: a search for A2 finds it`, /^A2 \/ A3$/.test(await count()), await count());
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
    await go(`${base}.html`, '#close');
    await p.keyboard.press('o'); await p.waitForTimeout(200);
    const over = await p.evaluate(() => { const l = document.querySelector('#stage>.apart'), a = deck.slides[13].getBoundingClientRect(), b = deck.slides[14].getBoundingClientRect(), r = l.getBoundingClientRect(); return { text: l.textContent, between: a.top < r.top && r.bottom <= b.top + 1, captions: [...document.querySelectorAll('.caption span')].slice(13).map((x) => x.textContent) }; });
    ok(`${tag}: the overview sets the backup slides under their own line`, over.text === W.chapter && over.between && over.captions.join() === '14,A1,A2,A3', JSON.stringify(over));
    await shot('overview');

    // The document.
    await go(`${base}.html`, '#/doc'); await p.evaluate(() => { try { localStorage.clear(); } catch { /* none */ } });
    await go(`${base}.html`, '#/doc');
    const tile = await facts('.doc-tile');
    ok(`${tag}: the document's tile says the same`, Object.keys(door).every((k) => door[k] === tile[k]), `${JSON.stringify(door)} ${JSON.stringify(tile)}`);
    const sections = Number(Object.values(plain)[1]);
    const jump = (n) => p.evaluate((n) => { const s = [...document.querySelectorAll('#doc .sec')].filter((x) => !x.matches('.intro')); scrollTo(0, n < 0 ? 0 : s[n].getBoundingClientRect().top + scrollY - 40); }, n).then(() => p.waitForTimeout(200));
    await jump(sections);
    const inside = { count: await count(), read: await p.locator('#bar .read').innerText() };
    ok(`${tag}: inside the appendix the bar names it and counts nothing down`, /^A1 \/ A3$/.test(inside.count) && inside.read.includes(W.chapter) && !inside.read.includes('%'), JSON.stringify(inside));
    ok(`${tag}: inside the appendix the line is full`, await p.evaluate(() => [...document.querySelectorAll('#trail i')].every((i) => Number(i.style.getPropertyValue('--f')) === 1)));
    await shot('document-appendix');
    const end = await p.evaluate(() => { const r = document.querySelector('#doc .sec.apart').getBoundingClientRect(); scrollTo(0, r.top + scrollY - innerHeight + document.querySelector('#bar').offsetHeight - 2); return true; }) && (await p.waitForTimeout(200), await p.locator('#bar .read').innerText());
    ok(`${tag}: the text is read to its end where the appendix begins`, end.includes('100%') && end.includes(W.done), end);
    await jump(-1);
    const total = Number(/\d+/.exec(Object.values(door)[2])[0]);
    const left = Number(/(\d+)\s*(?:min|分钟)/.exec(await p.locator('#bar .read').innerText())?.[1] ?? 0);
    ok(`${tag}: the time left at the top is no more than the text's time`, left > 0 && left <= total, `${left} of ${total}`);
    const chips = await p.evaluate(() => [...document.querySelectorAll('#doc .sec.apart .cite a')].map((a) => a.textContent));
    ok(`${tag}: a section cited by backup slides names A1 and A3`, chips.join() === 'A1,A3', chips.join());

    // The number of a step, the Remark button and its Save button stand on the look's deep colour: their words hold on it.
    const pairs = await p.evaluate(() => {
      const lum = (c) => { const a = c.match(/[\d.]+/g).slice(0, 3).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
      const list = document.createElement('ol'); list.className = 'form form-steps'; list.innerHTML = '<li>One</li>'; document.querySelector('#doc .sec-body').append(list);
      const out = [getComputedStyle(list.firstChild, '::before'), getComputedStyle(document.querySelector('#remark-chip')), getComputedStyle(document.querySelector('#remark-card [type=submit]'))].map((c) => { const x = lum(c.color), y = lum(c.backgroundColor); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); });
      list.remove(); return out;
    });
    ok(`${tag}: step numbers and the remark buttons can be read`, pairs.every((x) => x >= 4.5), pairs.map((x) => x.toFixed(2)).join());

    // A phone held upright, and paper.
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: engine === 'chromium', hasTouch: true, offline: true, reducedMotion: 'reduce' });
    const q = await phone.newPage();
    q.on('pageerror', (e) => errs.push(e.message));
    await q.goto(pathToFileURL(`${base}.html`).href); await q.evaluate(() => deck.ready); await q.waitForTimeout(150);
    const wide = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(`${tag}: the phone's opening page keeps its width`, wide <= 0, wide);
    if (engine === 'chromium') await q.screenshot({ path: path.join(SHOTS, `${look}-${lang}-phone-opening.png`) });
    await q.goto('about:blank'); await q.goto(`${pathToFileURL(`${base}.html`).href}#backup-replay`); await q.evaluate(() => deck.ready); await q.waitForTimeout(250);
    ok(`${tag}: the phone's column parts the backup slides`, await q.evaluate(() => { const l = document.querySelector('#stage>.apart'); return getComputedStyle(l).display !== 'none' && l.nextElementSibling.contains(deck.slides[14]); }));
    if (engine === 'chromium') { await q.evaluate(() => scrollBy(0, -160)); await q.waitForTimeout(150); await q.screenshot({ path: path.join(SHOTS, `${look}-${lang}-phone-backup.png`) }); }
    await phone.close();
    if (engine === 'chromium') {
      const pages = async (f, hash) => { await go(f, hash); return ((await p.pdf({ preferCSSPageSize: true, printBackground: true, path: `${f}${hash ? '.handout' : '.slides'}.pdf` })).toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length; };
      const printed = await pages(`${base}.html`, '#cover');
      ok(`${tag}: paper gives one page a slide, backup slides included`, printed === 17, printed);
    }
    ok(`${tag}: no script error`, !errs.length, errs.join(' | '));
    await desk.close();
  }));
} finally { await browser.close(); }
console.log(`${engine}: ${ran - bad} of ${ran} hold`);
process.exitCode = bad ? 1 : 0;
