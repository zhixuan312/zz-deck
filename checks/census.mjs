// census.mjs <deck.html>  Every distinct type size, corner and line weight drawn on the slides, with where each is used.
import * as pw from '@playwright/test';
const [, , file] = process.argv;
const b = await pw.chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 810 } });
await p.goto('file://' + file); await p.evaluate(() => deck.ready);
const out = await p.evaluate(() => {
  document.documentElement.requestFullscreen = null; deck.present(true);
  const sizes = {}, radii = {}, strokes = {}, borders = {};
  const add = (m, k, id) => { (m[k] ||= new Set()).add(id); };
  deck.slides.forEach((s, i) => {
    deck.show(i); const id = s.dataset.slideId;
    const w = document.createTreeWalker(s, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { if (!n.textContent.trim() || n.parentElement.closest('script,style,.notes,title')) continue; const e = n.parentElement; if (!e.getClientRects().length) continue; add(sizes, Math.round(parseFloat(getComputedStyle(e).fontSize) * 10) / 10, id + (e.closest('svg') ? '*' : '')); }
    for (const e of s.querySelectorAll('svg rect')) add(radii, 'svg ' + (e.getAttribute('rx') || 0), id);
    for (const e of s.querySelectorAll('.fig svg *')) { const c = getComputedStyle(e); if (c.stroke !== 'none' && !['text', 'tspan', 'title'].includes(e.tagName) && e.tagName !== 'svg' && e.tagName !== 'g') add(strokes, c.strokeWidth + (c.strokeDasharray !== 'none' ? ' dash ' + c.strokeDasharray : ''), id); }
    for (const e of s.querySelectorAll('.stage *:not(svg *)')) { const c = getComputedStyle(e); if (!e.getClientRects().length) continue; const r = c.borderTopLeftRadius; if (r !== '0px' && (c.backgroundColor !== 'rgba(0, 0, 0, 0)' || c.boxShadow !== 'none' || c.borderTopWidth !== '0px')) add(radii, 'css ' + r, id); for (const side of ['Top', 'Bottom', 'Left', 'Right']) { const bw = c['border' + side + 'Width']; if (bw !== '0px' && c['border' + side + 'Style'] !== 'none') add(borders, bw, id); } }
  });
  const flat = (m) => Object.fromEntries(Object.entries(m).sort((a, b) => parseFloat(a[0].replace(/^\D+/, '')) - parseFloat(b[0].replace(/^\D+/, ''))).map(([k, v]) => [k, v.size > 6 ? v.size + ' slides' : [...v].join(' ')]));
  return { sizes: flat(sizes), radii: flat(radii), strokes: flat(strokes), borders: flat(borders) };
});
for (const [k, v] of Object.entries(out)) { console.log('\n' + k); for (const [a, c] of Object.entries(v)) console.log('  ' + a.padEnd(22) + c); }
await b.close();
