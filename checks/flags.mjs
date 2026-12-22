// node flags.mjs <engine> <deck.html>...  Each deck's own findings in one engine, as the check command reads them: the slides it flags, notes left out.
import { pathToFileURL } from 'node:url';
import * as pw from '@playwright/test';
const [, , engine, ...files] = process.argv; const NOTES = ['Fill', 'Mark', 'Number', 'Label', 'Contrast note', 'Fit note'];
const b = await pw[engine].launch();
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 810 }, reducedMotion: 'reduce' });
  for (const f of files) {
    await p.goto(pathToFileURL(f).href + '?report'); await p.evaluate(() => deck.ready);
    const r = JSON.parse(await p.evaluate(() => document.querySelector('#deck-report').textContent));
    const flagged = r.slides.filter((s) => s.bad.some(([n]) => !NOTES.includes(n)));
    console.log(engine, f.split('/').pop(), flagged.length ? flagged.length + ' flagged' : 'all ' + r.slides.length + ' pass', r.errors.length ? 'errors: ' + r.errors.join(' | ') : '');
    for (const s of flagged) console.log('  ' + s.id + ': ' + s.bad.filter(([n]) => !NOTES.includes(n)).map((x) => x.join(' ')).join(' / '));
  }
} finally { await b.close(); }
