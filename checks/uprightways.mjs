// node uprightways.mjs <deck-with-document.html> [chromium|webkit]
// Every way to a slide on a phone held upright, and whether the column stays the one view after each.
import * as pw from '@playwright/test';
const [, , file, engine = 'chromium'] = process.argv;
const b = await pw[engine].launch();
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true, ...(engine === 'chromium' ? { isMobile: true } : {}) });
  const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.setDefaultTimeout(6000);
  const fresh = async () => { await p.goto('about:blank'); await p.goto('file://' + file); await p.evaluate(() => deck.ready); await p.waitForTimeout(250); await p.locator('#door .way--deck').tap(); await p.waitForTimeout(450); };
  const state = () => p.evaluate(() => (document.documentElement.classList.contains('reading') ? 'column' : document.documentElement.classList.contains('overview') ? 'overview' : 'ONE SLIDE') + ', count ' + document.querySelector('#count').textContent.trim() + ', panel ' + (document.querySelector('#side').hidden ? 'closed' : 'open'));
  const say = async (name) => console.log(name.padEnd(46), await state());
  const step = async (name, run) => { try { await fresh(); await run(); await p.waitForTimeout(350); await say(name); } catch (e) { console.log(name.padEnd(46), 'COULD NOT RUN', e.message.split('\n')[0]); } };
  await step('opens', async () => {});
  await step('Contents button', async () => { await p.locator('#bar [data-do=contents]').tap(); });
  await step('Contents, then the fourth slide', async () => { await p.locator('#bar [data-do=contents]').tap(); await p.waitForTimeout(300); await p.locator('#side [data-to="3"]').first().tap(); });
  await step('Remarks button', async () => { await p.locator('#bar [data-do=remarks]').tap(); });
  await step('Remarks, then closed', async () => { await p.locator('#bar [data-do=remarks]').tap(); await p.waitForTimeout(300); await p.keyboard.press('Escape'); });
  await step('Next, twice', async () => { await p.locator('#bar [data-do=next]').tap(); await p.waitForTimeout(250); await p.locator('#bar [data-do=next]').tap(); });
  await step('More, Notes', async () => { await p.locator('#bar [data-do=menu]').tap(); await p.waitForTimeout(250); await p.locator('#keys button', { hasText: 'Notes' }).tap(); });
  await step('More, Search the slides', async () => { await p.locator('#bar [data-do=menu]').tap(); await p.waitForTimeout(250); await p.locator('#keys button', { hasText: 'Search the slides' }).tap(); });
  await step('More, Overview, then the third slide', async () => { await p.locator('#bar [data-do=menu]').tap(); await p.waitForTimeout(250); await p.locator('#keys button', { hasText: 'Overview' }).tap(); await p.waitForTimeout(350); await p.locator('.frame').nth(2).tap(); });
  await step('More, Present, then out of it', async () => { await p.locator('#bar [data-do=menu]').tap(); await p.waitForTimeout(250); await p.locator('#keys button', { hasText: 'Present' }).tap(); await p.waitForTimeout(350); await p.evaluate(() => deck.present(false)); });
  await step('the document and back', async () => { await p.locator('#bar [data-do=doc]').tap(); await p.waitForTimeout(450); await p.locator('#bar [data-do=doc]').tap(); });
  await step('on its side, one slide, then upright', async () => { await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(350); await p.evaluate(() => deck.setMode('slide')); await p.waitForTimeout(200); await p.setViewportSize({ width: 390, height: 844 }); });
  console.log(engine, errors.length ? 'errors: ' + errors.join(' | ') : 'no script errors');
} finally { await b.close(); }
