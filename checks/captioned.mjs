// captioned.mjs <out.png> <picture>=<caption>...  Pictures side by side, each with one line under it saying what the person is doing.
import fs from 'node:fs';
import * as pw from '@playwright/test';
const [, , out, ...items] = process.argv;
const b = await pw.chromium.launch();
try {
  const p = await b.newPage({ viewport: { width: 2100, height: 100 } });
  await p.setContent('<body style="margin:0;background:#6f7177;font:500 26px/1.3 system-ui,sans-serif;color:#fff;display:grid;grid-template-columns:repeat(' + items.length + ',1fr);gap:16px;padding:16px;align-items:start">' + items.map((x) => { const k = x.indexOf('='); return `<figure style="margin:0"><img style="width:100%;display:block;border-radius:14px" src="data:image/png;base64,${fs.readFileSync(x.slice(0, k)).toString('base64')}"><figcaption style="padding:14px 4px 4px">${x.slice(k + 1)}</figcaption></figure>`; }).join('') + '</body>', { waitUntil: 'load' });
  await p.screenshot({ path: out, fullPage: true });
} finally { await b.close(); }
