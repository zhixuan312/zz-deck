// phonecensus.mjs <deck.html> <width> [engine]  Every figure in a phone's column: the corners, line weights, key marks and type sizes it draws, with the slides that use each.
import * as pw from '@playwright/test';
const [, , file, width = '390', engine = 'chromium'] = process.argv;
const b = await pw[engine].launch();
try {
  const p = await b.newPage({ viewport: { width: +width, height: 844 }, reducedMotion: 'reduce', hasTouch: true, ...(engine === 'chromium' ? { isMobile: true } : {}) });
  await p.goto('file://' + file); await p.evaluate(() => deck.ready); await p.waitForTimeout(300);
  if (await p.evaluate(() => deck.view() === 'door')) { await p.locator('#door .way--deck').tap(); await p.waitForTimeout(600); }
  const out = await p.evaluate(() => {
    const m = { corners: {}, lines: {}, circles: {}, type: {} }, add = (k, v, id) => ((m[k][v] ||= new Set()).add(id));
    for (const g of document.querySelectorAll('.slide .fig')) {
      const id = g.closest('.slide').dataset.slideId, pic = g.querySelector('svg'); if (!pic) { add('type', 'not drawn', id); continue; }
      const k = pic.getBoundingClientRect().width / pic.viewBox.baseVal.width;
      for (const e of pic.querySelectorAll('rect')) add('corners', e.getAttribute('rx') || '0', id);
      for (const e of pic.querySelectorAll('circle')) add('circles', 'r ' + e.getAttribute('r') + (getComputedStyle(e).stroke !== 'none' ? ' outlined' : ''), id);
      for (const e of pic.querySelectorAll('*')) { const c = getComputedStyle(e); if (c.stroke !== 'none' && !['text', 'tspan', 'title', 'svg', 'g'].includes(e.tagName)) add('lines', c.strokeWidth + (c.strokeDasharray !== 'none' ? ' dash' : ''), id); }
      for (const e of pic.querySelectorAll('text')) if (e.textContent) add('type', (Math.round(parseFloat(getComputedStyle(e).fontSize) * k * 10) / 10) + ' px', id);
    }
    return Object.fromEntries(Object.entries(m).map(([n, o]) => [n, Object.fromEntries(Object.entries(o).sort((a, b) => parseFloat(a[0].replace(/^\D+/, '')) - parseFloat(b[0].replace(/^\D+/, ''))).map(([v, s]) => [v, s.size > 5 ? s.size + ' figures' : [...s].join(' ')]))]));
  });
  for (const [n, o] of Object.entries(out)) { console.log('\n' + n); for (const [v, s] of Object.entries(o)) console.log('  ' + v.padEnd(18) + s); }
} finally { await b.close(); }
