// phonefigs.mjs <deck.html> <out dir> <width> [ids]  Every slide with a figure, as it stands in a phone's column at that width:
// a picture of each card, sheets of them, and for each figure whether it was drawn, the sizes its words reach, and any label that leaves or touches.
import fs from 'node:fs';
import * as pw from '@playwright/test';
const [, , file, out, width, only] = process.argv; fs.mkdirSync(out, { recursive: true });
const engine = process.env.ENGINE || "chromium"; const b = await pw[engine].launch(); const errors = [];
try {
  const p = await b.newPage({ viewport: { width: +width, height: 844 }, reducedMotion: 'reduce', hasTouch: true, ...(engine === "chromium" ? { isMobile: true } : {}) });
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('file://' + file); await p.evaluate(() => deck.ready); await p.waitForTimeout(300);
  if (await p.evaluate(() => deck.view() === 'door')) { await p.locator('#door .way--deck').tap(); await p.waitForTimeout(600); }
  const rows = await p.evaluate(() => [...document.querySelectorAll('.slide')].filter((s) => s.querySelector('.fig')).map((s) => { const g = s.querySelector('.fig'), pic = g.querySelector('svg'); let sizes = '', faults = '';
    if (pic) { const gb = pic.getBoundingClientRect(), k = gb.width / pic.viewBox.baseVal.width, t = [...pic.querySelectorAll('text')].filter((x) => x.textContent).map((x) => [x, x.getBoundingClientRect()]);
      sizes = [...new Set(t.map(([x]) => Math.round(parseFloat(getComputedStyle(x).fontSize) * k * 10) / 10))].sort((a, c) => a - c).join('/');
      const o = t.find(([, r]) => r.left < gb.left - 2 || r.right > gb.right + 2); if (o) faults += ' LEAVES "' + o[0].textContent + '"';
      for (let i = 0; i < t.length && !/TOUCH/.test(faults); i++) for (let j = i + 1; j < t.length; j++) { const a = t[i][1], c = t[j][1]; if (Math.min(a.right, c.right) - Math.max(a.left, c.left) > 2 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > a.height * .32) { faults += ' TOUCH "' + t[i][0].textContent + '"/"' + t[j][0].textContent + '"'; break; } }
      if (gb.right > innerWidth + 1) faults += ' WIDER than the screen'; }
    return { id: s.dataset.slideId, type: g.dataset.fig, drawn: !!pic, says: g.hasAttribute('data-says'), bad: g._bad || '', sizes, faults, high: pic ? Math.round(pic.getBoundingClientRect().height) : 0 }; }));
  for (const r of rows) console.log(`${r.id.padEnd(18)} ${r.type.padEnd(10)} ${r.drawn ? 'drawn ' + String(r.high).padStart(4) + ' high' : 'NOT DRAWN      '} ${r.says ? 'sentence' : '        '} words ${r.sizes.padEnd(14)}${r.faults}${r.bad ? ' BAD: ' + r.bad : ''}`);
  await p.addStyleTag({ content: '#bar,#progress,.progress{visibility:hidden!important}' });
  const shots = [];
  for (const r of rows) { if (only && !only.split(',').includes(r.id)) continue; const f = p.locator(`.frame:has(.slide[data-slide-id="${r.id}"])`); await f.scrollIntoViewIfNeeded(); await p.waitForTimeout(120); const path = `${out}/${r.id}.png`; await f.screenshot({ path }); shots.push(path); }
  const g = await b.newPage({ viewport: { width: 2100, height: 100 } });
  for (let k = 0, n = 1; k < shots.length; k += 5, n++) { await g.setContent('<body style="margin:0;background:#6f7177;display:grid;grid-template-columns:repeat(5,1fr);gap:14px;padding:14px;align-items:start">' + shots.slice(k, k + 5).map((f) => `<img style="width:100%;display:block;border-radius:12px" src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}">`).join('') + '</body>', { waitUntil: 'load' }); await g.screenshot({ path: `${out}/sheet-${n}.png`, fullPage: true }); }
  console.log(errors.length ? 'errors: ' + errors.join(' | ') : 'no script errors', '·', shots.length, 'cards');
} finally { await b.close(); }
