// node flowpics.mjs <deck-with-document.html> <out dir> [chromium|webkit]
// One talk on a phone held upright, in the order a person meets it, one picture a step, then the phone on its side.
import fs from 'node:fs';
import * as pw from '@playwright/test';
const [, , file, out, engine = 'chromium'] = process.argv; fs.mkdirSync(out, { recursive: true });
const b = await pw[engine].launch(); const errors = [];
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce', hasTouch: true, ...(engine === 'chromium' ? { isMobile: true } : {}) });
  p.on('pageerror', (e) => errors.push(e.message));
  const shot = (n) => p.screenshot({ path: `${out}/${n}.png`, timeout: 180000 }), rest = (ms = 450) => p.waitForTimeout(ms);
  const to = async (q, block = 'start') => { await p.evaluate(([q, block]) => document.querySelector(q).scrollIntoView({ block }), [q, block]); await rest(300); };
  await p.goto('file://' + file); await p.evaluate(() => deck.ready); await rest(); await shot('1-opening');
  await p.locator('#door .way--deck').tap(); await rest(600); await shot('2-column');
  await to('.frame:has(.fig)'); await shot('3-figure');
  await p.locator('#bar [data-do=menu]').tap(); await rest(); await shot('4-menu'); await p.keyboard.press('Escape'); await rest(250);
  await p.locator('#bar [data-do=doc]').tap(); await rest(700); await shot('5-document');
  if (await p.locator('#doc .doc-fig').count()) { await to('#doc .doc-fig', 'center'); await shot('6-document-figure'); }
  if (await p.locator('#doc table').count()) { await to('#doc table', 'center'); await shot('7-document-table'); }
  await p.locator('#bar [data-do=doc]').tap(); await rest(600);
  await p.setViewportSize({ width: 844, height: 390 }); await rest(600); await to('.frame:has(.fig)', 'center'); await shot('8-on-its-side');
  console.log(engine, errors.length ? 'errors: ' + errors.join(' | ') : 'no script errors');
} finally { await b.close(); }
