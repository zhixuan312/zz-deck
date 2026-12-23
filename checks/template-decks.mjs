// template decks: every company sample is read into a look, sealed, and drawn through real decks (the talk, the
// product and a cover-only deck with each literal cover title), in both languages; every deck runs deck check.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { applyAgentPass } from './agent-pass.mjs';
import * as pw from '@playwright/test';

const ROOT = process.cwd();
const CLI = path.join(ROOT, 'packages/deck/dist/cli.js');
const SAMPLES = process.env.ZZ_SAMPLES_DIR ? path.resolve(process.env.ZZ_SAMPLES_DIR) : path.join(ROOT, 'checks/samples/companies');
const OUT = path.join(ROOT, 'out/template-decks');

function cli(args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, out: (r.stdout || '') + (r.stderr || '') };
}
function must(args) {
  const r = cli(args);
  if (r.status !== 0) throw new Error(`zz-deck ${args.join(' ')} failed (${r.status}):\n${r.out.trim()}`);
  return r.out;
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const COVERS = {
  'en-US': { title: 'Give every customer its own rate limit', lede: "One customer's burst should cost only that customer." },
  'zh-CN': { title: '让每个客户有自己的限流额度', lede: '一个客户的突发流量，只应该影响这一个客户。' },
};

function sampleOf(dir, id) {
  const all = fs.readdirSync(dir).sort();
  const pptx = all.find((f) => /\.pptx?$/i.test(f) || /\.potx$/i.test(f));
  const docx = all.find((f) => /\.docx$/i.test(f) || /\.dotx$/i.test(f));
  const pdf = (id === 'lumaquill' ? all.find((f) => /brand-guidelines\.pdf$/i.test(f)) : undefined) ?? all.find((f) => /\.pdf$/i.test(f) && f !== 'pages.pdf');
  if (pptx) return { file: pptx, kind: 'pptx' };
  if (docx) return { file: docx, kind: 'docx' };
  if (pdf) return { file: pdf, kind: 'pdf' };
  return null;
}

function coverHtml(lang) {
  const c = COVERS[lang];
  return `<section class="slide" data-slide-id="cover" data-ground="paper" aria-label="${esc(c.title)}">
<div class="stage"><div class="cover"><h1>${esc(c.title)}</h1><p class="lede">${esc(c.lede)}</p></div></div>
</section>
`;
}

function flagsOf(out) {
  const lines = out.split('\n');
  const flagLines = [];
  let rest = false;
  for (const line of lines) {
    if (/^Notes\. They do not fail the check/.test(line) || /^The check measures/.test(line)) rest = true;
    if (rest) continue;
    if (/^\s+\d+\s+\S+\s+(Fill|Mark|Number|Label|Contrast note|Fit note):/.test(line)) continue;
    if (/^\s+\d+\s+\S+\s+\w/.test(line) && !/Their pair:/.test(line)) flagLines.push(line.trim());
    else if (/^The file raised a script error/.test(line)) flagLines.push(line.trim());
    else if (/^\s+§\s/.test(line)) flagLines.push(line.trim());
  }
  return flagLines;
}
function countOf(out) {
  const m = /(\d+) flagged, (\d+) pass\./.exec(out) || /All (\d+) pass\./.exec(out);
  if (!m) return null;
  return { flagged: m.length === 3 ? Number(m[1]) : 0, pass: Number(m[m.length - 1]) };
}

fs.mkdirSync(OUT, { recursive: true });
const companyDirs = fs.existsSync(SAMPLES)
  ? fs.readdirSync(SAMPLES, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(SAMPLES, e.name, 'facts.md'))).map((e) => path.join(SAMPLES, e.name)).sort()
  : [];
let totalDecks = 0, totalPass = 0, totalFlagged = 0, totalNotRun = 0, looks = 0;
const failures = [];
const lookInfos = [];
for (const dir of companyDirs) {
  const id = path.basename(dir);
  const sample = sampleOf(dir, id);
  if (!sample) continue;
  const dest = path.join(OUT, id);
  fs.rmSync(dest, { recursive: true, force: true });
  const template = path.join(dest, 'template');
  fs.mkdirSync(dest, { recursive: true });
  const args = ['template', 'read', path.join(dir, sample.file), '--out', template];
  const pages = path.join(dir, 'pages.pdf');
  if (sample.kind !== 'pdf' && fs.existsSync(pages)) args.push('--pages', pages);
  must(args);
  applyAgentPass(template, { companyDir: dir, actualFonts: true });
  must(['template', 'seal', template, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
  const checked = must(['template', 'check', template]);
  if (!/passes check/.test(checked)) throw new Error(`${id}: template check did not pass`);
  looks++;
  lookInfos.push({ id, dir, template, dest });
  const sampleDeck = path.join(template, 'sample.html');
  if (fs.existsSync(sampleDeck)) {
    const r = cli(['deck', 'check', sampleDeck]);
    const c = countOf(r.out);
    totalDecks++;
    if (r.status === 0 && c && c.flagged === 0) { totalPass++; console.log(`${id} sample: pass`); }
    else {
      const flags = flagsOf(r.out);
      if (!c || /^Not run:/m.test(r.out)) {
        totalNotRun++;
        console.log(`${id} sample: check did not run`);
      } else {
        totalFlagged += c.flagged;
        console.log(`${id} sample: ${c.flagged} flagged, ${c.pass} pass`);
      }
      for (const f of flags) console.log(`    ${f}`);
      if (!flags.length) console.log(`    ${r.out.trim().split('\n').slice(0, 4).join('\n    ')}`);
      failures.push(`${id} sample`);
    }
  }
  for (const lang of ['en-US', 'zh-CN']) {
    const exDir = path.join(dest, 'examples', lang);
    for (const kind of ['talk', 'product']) {
      must(['example', kind, '--lang', lang, '--out', path.join(exDir, kind)]);
      const slides = path.join(exDir, kind, 'slides.html');
      const doc = path.join(exDir, kind, 'article.md');
      const deck = path.join(dest, 'decks', `${id}-${lang}-${kind}.html`);
      must(['deck', 'build', slides, '--doc', doc, '--lang', lang, '--template', template, '--out', deck]);
      const r = cli(['deck', 'check', deck]);
      const c = countOf(r.out);
      totalDecks++;
      if (r.status === 0 && c && c.flagged === 0) { totalPass++; console.log(`${id} ${lang} ${kind}: pass`); }
      else {
        const flags = flagsOf(r.out);
        if (!c || /^Not run:/m.test(r.out)) {
          totalNotRun++;
          console.log(`${id} ${lang} ${kind}: check did not run`);
        } else {
          totalFlagged += c.flagged;
          console.log(`${id} ${lang} ${kind}: ${c.flagged} flagged, ${c.pass} pass`);
        }
        for (const f of flags) console.log(`    ${f}`);
        if (!flags.length) console.log(`    ${r.out.trim().split('\n').slice(0, 4).join('\n    ')}`);
        failures.push(`${id} ${lang} ${kind}`);
      }
    }
    const coverSlides = path.join(dest, 'examples', lang, 'cover-only.html');
    fs.mkdirSync(path.dirname(coverSlides), { recursive: true });
    fs.writeFileSync(coverSlides, coverHtml(lang), 'utf8');
    const cover = path.join(dest, 'decks', `${id}-${lang}-cover.html`);
    must(['deck', 'build', coverSlides, '--lang', lang, '--template', template, '--out', cover]);
    const r = cli(['deck', 'check', cover]);
    const c = countOf(r.out);
    totalDecks++;
    if (r.status === 0 && c && c.flagged === 0) { totalPass++; console.log(`${id} ${lang} cover: pass`); }
    else {
      const flags = flagsOf(r.out);
      if (!c || /^Not run:/m.test(r.out)) {
        totalNotRun++;
        console.log(`${id} ${lang} cover: check did not run`);
      } else {
        totalFlagged += c.flagged;
        console.log(`${id} ${lang} cover: ${c.flagged} flagged, ${c.pass} pass`);
      }
      for (const f of flags) console.log(`    ${f}`);
      if (!flags.length) console.log(`    ${r.out.trim().split('\n').slice(0, 4).join('\n    ')}`);
      failures.push(`${id} ${lang} cover`);
    }
  }
}
// Their typefaces in the browser: the computed family of one title, one body line, one big number and a zh-CN title,
// printed as a table beside what facts.md says, so a title drawn in the text face cannot come back.
function firstFamily(stack) {
  return String(stack || '').split(',')[0].replace(/^["']|["']$/g, '').trim();
}
function stackFamilies(stack) {
  return String(stack || '').split(',').map((x) => x.trim().replace(/^["']|["']$/g, ''));
}
function weightCovered(declared, weight) {
  const w = Number(weight) || 400;
  const parts = String(declared || '').trim().split(/\s+/).map(Number).filter((v) => Number.isFinite(v));
  if (!parts.length) return false;
  if (parts.length > 1) return w >= parts[0] - 0.01 && w <= parts[1] + 0.01;
  return Math.abs(w - parts[0]) <= 0.01;
}
function factsLine(factsText, patterns) {
  for (const line of factsText.split(/\r?\n/)) if (patterns.every((re) => re.test(line))) return line.replace(/\s+/g, ' ').replace(/[*`]/g, '').trim();
  return '';
}
async function fontProof() {
  if (!lookInfos.length) return;
  const rows = [];
  const fail = [];
  const browser = await pw.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
    const readDeck = async (file) => {
      await page.goto('file://' + path.resolve(file) + '?shot=1');
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      return page.evaluate(() => {
        const clean = (s) => String(s || '').split(',')[0].replace(/^["']|["']$/g, '').trim();
        const all = [...document.querySelectorAll('.slide')];
        const pick = (sel, skip) => {
          for (const s of all) {
            for (const e of s.querySelectorAll(sel)) {
              if (!e.textContent.trim() || (skip && (e.matches(skip) || e.closest(skip)))) continue;
              const cs = getComputedStyle(e);
              return { family: cs.fontFamily, first: clean(cs.fontFamily), weight: cs.fontWeight, size: cs.fontSize, text: e.textContent.trim().slice(0, 28) };
            }
          }
          return null;
        };
        const title = pick('.head h2');
        const body = pick('.stage p', '.figure-no,.label');
        const big = pick('.figure-no');
        const label = pick('.tpl-label');
        const faces = [...document.fonts].map((f) => ({ family: f.family.replace(/^["']|["']$/g, ''), weight: f.weight, status: f.status }));
        return { title, body, big, label, faces };
      });
    };
    for (const info of lookInfos) {
      const { id, dir, template, dest } = info;
      const look = JSON.parse(fs.readFileSync(path.join(template, 'look.json'), 'utf8'));
      const m = look.material;
      const stacks = m.stacks || {};
      const titleStack = stacks[m.parts.title.face.value]?.value ?? stacks.display?.value ?? '';
      const figureStack = stacks[m.parts.figureFace.value]?.value ?? stacks.figure?.value ?? '';
      const en = await readDeck(path.join(dest, 'decks', `${id}-en-US-talk.html`));
      const zh = await readDeck(path.join(dest, 'decks', `${id}-zh-CN-talk.html`));
      const factsText = fs.readFileSync(path.join(dir, 'facts.md'), 'utf8');
      const typeStart = factsText.search(/^## (?:Typefaces|Faces and sizes)/m);
      let typeText = factsText;
      if (typeStart >= 0) {
        const rest = factsText.slice(typeStart);
        const next = rest.slice(4).search(/^## /m);
        typeText = next < 0 ? rest : rest.slice(0, 4 + next);
      }
      const zhFace = /Chinese face \*\*([^*]+)\*\*/.exec(factsText)?.[1]?.trim() ?? '';
      const standIn = (face) => m.faces?.some((f) => f.standIn?.value === true && (f.family.value === face || f.standsFor?.value === face));
      const standsForOf = (face) => m.faces?.find((f) => f.family.value.toLowerCase() === face.toLowerCase() && f.standIn?.value === true)?.standsFor?.value ?? face;
      const faceFacts = (face) => {
        const names = [face, standsForOf(face)].filter(Boolean).map((s) => s.toLowerCase());
        const hit = typeText.split(/\r?\n/).find((line) => names.some((n) => line.toLowerCase().includes(n)));
        return hit ? hit.replace(/\s+/g, ' ').replace(/[*`]/g, '').trim() : '';
      };
      const labelStack = stacks[m.parts.label.face.value]?.value ?? stacks.sans?.value ?? '';
      const checks = [
        { element: 'title', expected: firstFamily(titleStack), got: en.title, facts: faceFacts(firstFamily(titleStack)) || factsLine(typeText, [/heading|title|one face/i, /font|face|\|/i]) || (en.title ? en.title.text : '') },
        { element: 'body line', expected: firstFamily(stacks.sans?.value ?? ''), got: en.body, facts: faceFacts(firstFamily(stacks.sans?.value ?? '')) || factsLine(typeText, [/body|text|minor|one face/i, /font|face|\|/i]) || (en.body ? en.body.text : '') },
        { element: 'big number', expected: firstFamily(figureStack), got: en.big, facts: faceFacts(firstFamily(figureStack)) || factsLine(typeText, [/number|figure|heading|title|one face/i, /font|face|\||\*\*/i]) || (en.big ? en.big.text : '') },
        { element: 'label', expected: firstFamily(labelStack), got: en.label, facts: faceFacts(firstFamily(labelStack)) || factsLine(typeText, [/label|footer|kicker|mono/i, /font|face|\|/i]) || (en.label ? en.label.text : '') },
        { element: 'zh-CN title', expected: zhFace || firstFamily(zh.title?.family || ''), got: zh.title, facts: (/The [^.]*Chinese face[^.]*\.[^.]*\./.exec(factsText)?.[0] ?? factsLine(factsText, [/Chinese face/i]) ?? zhFace).replace(/\s+/g, ' ').replace(/[*`]/g, '').trim(), zh: true },
      ];
      for (const c of checks) {
        const got = c.got;
        let ok = Boolean(got) && Boolean(c.expected);
        if (ok) {
          if (c.zh) {
            const fams = stackFamilies(got.family);
            ok = fams.some((f) => f.toLowerCase() === c.expected.toLowerCase());
          } else {
            ok = got.first.toLowerCase() === c.expected.toLowerCase();
          }
          const famFaces = en.faces.concat(zh.faces).filter((f) => f.family.toLowerCase() === c.expected.toLowerCase() && f.status === 'loaded');
          // A variable font declares the range it holds and must cover the weight drawn; a static face is picked by nearest weight.
          ok = ok && famFaces.length > 0 && (!got || famFaces.some((f) => !f.weight.includes(' ') || weightCovered(f.weight, got.weight)));
        }
        if (!ok) fail.push(`${id} ${c.element}`);
        const computed = c.element === 'zh-CN title' && c.expected ? `${got ? got.first : '(none)'} + ${c.expected}` : (got ? got.first : '(none)');
        rows.push(`${id.padEnd(10)} ${c.element.padEnd(11)} ${(c.facts || '(facts line not found)').slice(0, 66).padEnd(66)} ${(c.expected + (standIn(c.expected) ? ' (stand-in)' : '')).padEnd(21)} ${computed.padEnd(22)} ${ok ? 'ok' : 'MISMATCH'}`);
      }
    }
  } finally { await browser.close(); }
  console.log('\nFont proof: computed family beside what facts.md says');
  console.log(`${'look'.padEnd(10)} ${'element'.padEnd(11)} ${'facts.md'.padEnd(66)} ${'expected'.padEnd(21)} ${'computed'.padEnd(22)} result`);
  for (const r of rows) console.log(r);
  console.log(`font proof: ${rows.length - fail.length} of ${rows.length} match${fail.length ? ', MISMATCH: ' + fail.join(', ') : ''}`);
  if (fail.length) failures.push('font proof');
}
await fontProof();
console.log(`total: ${looks} looks, ${totalDecks} decks, ${totalPass} pass, ${totalFlagged} flagged, ${totalNotRun} not run`);
process.exitCode = looks && failures.length === 0 ? 0 : 1;
