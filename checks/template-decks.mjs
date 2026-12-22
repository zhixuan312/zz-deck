// template decks: every company sample is read into a look, sealed, and drawn through real decks (the talk, the
// product and a cover-only deck with each literal cover title), in both languages; every deck runs deck check.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { applyAgentPass } from './agent-pass.mjs';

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
console.log(`total: ${looks} looks, ${totalDecks} decks, ${totalPass} pass, ${totalFlagged} flagged, ${totalNotRun} not run`);
process.exitCode = looks && failures.length === 0 ? 0 : 1;
