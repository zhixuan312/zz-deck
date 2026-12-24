import { useEmptyDeckHome } from './deck-home.mjs';
useEmptyDeckHome();
// template read: each company's PowerPoint, Word or PDF is read twice; every file except theirs/*.png is byte-identical,
// and the read or measured values match facts.md: theme colours and slots, faces and sizes, margins, title rule and the PDF palette.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import zlib from 'node:zlib';
import { fontArgsFor, attachCompanyFonts } from './company-fonts.mjs';
import { readZip } from '../packages/deck/dist/template/zip.js';
import { lookSelfHash } from '../packages/deck/dist/template/load.js';

const ROOT = process.cwd();
const CLI = path.join(ROOT, 'packages/deck/dist/cli.js');
const SAMPLES = process.env.ZZ_SAMPLES_DIR ? path.resolve(process.env.ZZ_SAMPLES_DIR) : path.join(ROOT, 'checks/samples/companies');
const SLOTS = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
const KINDS = ['content', 'cover', 'section', 'dark'];

function filesUnder(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? filesUnder(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  }).sort();
}

function cleanCell(s) {
  return s.replace(/`/g, '').replace(/\*\*/g, '').replace(/[_*]/g, '').trim();
}

function factsOf(text) {
  const slots = {};
  const boxes = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.includes('|')) continue;
    const cells = line.split('|').slice(1, -1).map(cleanCell);
    for (const c of cells) {
      const slot = SLOTS.find((s) => c.toLowerCase() === s.toLowerCase());
      if (slot) {
        const hex = cells.map((x) => /\b#?([0-9A-Fa-f]{6})\b/.exec(x)?.[1]).find(Boolean);
        if (hex) slots[slot] = '#' + hex.toUpperCase();
      }
    }
    const nums = [];
    for (let i = 0; i < cells.length; i++) {
      if (/^-?\d*\.\d+$/.test(cells[i]) || /^-?\d+$/.test(cells[i])) {
        const v = Number(cells[i]);
        if (Number.isFinite(v)) nums.push(v);
      }
    }
    for (let i = 0; i + 3 < nums.length; i++) {
      const q = nums.slice(i, i + 4);
      if (q.every((v) => v >= -0.5 && v <= 1.5) && q.some((v) => Math.abs(v) > 0 && Math.abs(v) < 1.5)) {
        boxes.push([Math.round(q[0] * 1440), Math.round(q[1] * 810), Math.round(q[2] * 1440), Math.round(q[3] * 810)]);
      }
    }
  }
  // Fallback for palettes written as prose: dk1 3A2618
  for (const slot of SLOTS) {
    if (slots[slot]) continue;
    const m = new RegExp(`\\b${slot}\\b[^\\n]{0,40}?\\b#?([0-9A-Fa-f]{6})\\b`).exec(text);
    if (m) slots[slot] = '#' + m[1].toUpperCase();
  }
  return { slots, boxes };
}

function paletteOf(text) {
  const start = text.search(/^## Palette/m);
  if (start < 0) return [];
  const rest = text.slice(start + 10);
  const end = rest.search(/^## /m);
  const section = end < 0 ? rest : rest.slice(0, end);
  const out = [];
  for (const m of section.matchAll(/#([0-9A-Fa-f]{6})\b/g)) {
    const hex = '#' + m[1].toUpperCase();
    if (!out.includes(hex)) out.push(hex);
  }
  return out;
}

function hexLum(hex) {
  const h = String(hex).replace('#', '').slice(0, 6);
  const a = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
}
function contrastRatio(a, b) {
  if (!/^#[0-9a-fA-F]{6}/.test(String(a)) || !/^#[0-9a-fA-F]{6}/.test(String(b))) return null;
  const x = hexLum(a), y = hexLum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function boxMatches(box, boxes) {
  for (const b of boxes) if (box.every((v, i) => Math.abs(v - b[i]) <= 1.0001)) return true;
  return false;
}

// What template read wrote, checked at once with no step between.
function checkLook(dir) {
  const r = spawnSync(process.execPath, [CLI, 'template', 'check', dir], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return { ok: r.status === 0 && /passes check/.test(r.stdout || ''), out: (r.stdout || '') + (r.stderr || '') };
}

const dirs = fs.existsSync(SAMPLES)
  ? fs.readdirSync(SAMPLES, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(SAMPLES, e.name)).sort()
  : [];
let totalSame = 0, totalDiff = 0, totalMatch = 0, totalMismatch = 0, samples = 0;
for (const dir of dirs) {
  const id = path.basename(dir);
  const all = fs.readdirSync(dir).sort();
  const pptx = all.filter((f) => /\.pptx?$/i.test(f) || /\.potx$/i.test(f))[0];
  const docx = all.filter((f) => /\.docx$/i.test(f) || /\.dotx$/i.test(f))[0];
  const pdf = (id === 'lumaquill' ? all.find((f) => /brand-guidelines\.pdf$/i.test(f)) : undefined) ?? all.filter((f) => /\.pdf$/i.test(f))[0];
  if (!pptx && !docx && !pdf) continue;
  samples++;
  const sampleFile = pptx ?? docx ?? pdf;
  const kind = pptx ? 'pptx' : docx ? 'docx' : 'pdf';
  const pages = kind === 'pdf' ? undefined : (fs.existsSync(path.join(dir, 'pages.pdf')) ? path.join(dir, 'pages.pdf') : undefined);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-read-check-'));
  const a = path.join(tmp, 'a'), b = path.join(tmp, 'b');
  try {
    const slidesArg = id === 'lumaquill' && kind === 'pdf' ? ['--slides', '6'] : [];
    const run = (out, extra = []) => {
      const args = [CLI, 'template', 'read', path.join(dir, sampleFile), '--out', out, ...slidesArg];
      if (pages) args.push('--pages', pages);
      args.push(...extra);
      return spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    };
    const ra = run(a), rb = run(b);
    console.log(`${id}: ${sampleFile}${pages ? ' + pages.pdf' : ''} [${kind}]`);
    if (ra.status !== 0 || rb.status !== 0) {
      console.log('  DIFF read failed');
      if (ra.stderr) console.log(ra.stderr.trim().split('\n').slice(0, 2).join('\n'));
      totalDiff++;
      continue;
    }
    const fa = filesUnder(a), fb = filesUnder(b);
    const diffs = [];
    for (const f of new Set([...fa, ...fb])) {
      if (!fa.includes(f) || !fb.includes(f)) { diffs.push(f); continue; }
      if (/^theirs\/.*\.png$/.test(f)) continue;
      if (!fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f)))) diffs.push(f);
    }
    if (diffs.length) {
      for (const f of diffs) console.log(`  DIFF ${f}`);
      totalDiff++;
    } else {
      console.log('  same');
      totalSame++;
    }
    const look = JSON.parse(fs.readFileSync(path.join(a, 'look.json'), 'utf8'));
    const factsPath = path.join(dir, 'facts.md');
    const factsText = fs.existsSync(factsPath) ? fs.readFileSync(factsPath, 'utf8') : '';
    const facts = factsOf(factsText);
    const out = `${ra.stdout || ''}${ra.stderr || ''}`;
    const check = (ok, item, detail = '') => {
      if (ok) { console.log(`  match ${item}`); totalMatch++; }
      else { console.log(`  MISMATCH ${item}${detail ? ` (${detail})` : ''}`); totalMismatch++; }
    };
    // Chosen values name pages of theirs, and not always page 1; house stays empty after read.
    {
      const chosenVals = [];
      (function walk(v, at) {
        if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${at}.${i}`)); return; }
        if (!v || typeof v !== 'object') return;
        if (v.from === 'chosen') chosenVals.push({ at, value: v.value, page: v.page });
        for (const [k, x] of Object.entries(v)) walk(x, at ? `${at}.${k}` : k);
      })(look, '');
      const theirs = new Set(filesUnder(path.join(a, 'theirs')).map((f) => f.split('/').pop()));
      check(chosenVals.length > 0 && chosenVals.every((c) => typeof c.page === 'string' && theirs.has(c.page)), `${id} every chosen value names a page of theirs`, JSON.stringify(chosenVals.filter((c) => !theirs.has(c.page)).slice(0, 3)));
      check(chosenVals.some((c) => c.page !== 'page-1.png'), `${id} chosen pages are not always page 1`, JSON.stringify([...new Set(chosenVals.map((c) => c.page))]));
      check(Array.isArray(look.house) && look.house.length === 0, `${id} house stays empty after read`, JSON.stringify(look.house));
    }
    {
      const bare = checkLook(a);
      check(bare.ok, `${id} read passes template check at once, no step between (no font files)`, bare.out.trim().split('\n').slice(0, 2).join(' | '));
      const withFonts = kind === 'pdf'
        ? (fs.existsSync(path.join(dir, 'fonts/SpaceGrotesk-Regular.ttf')) ? ['--font', `Space Grotesk=${path.join(dir, 'fonts/SpaceGrotesk-Regular.ttf')}@400`] : [])
        : fontArgsFor(dir, path.join(dir, sampleFile), kind);
      if (withFonts.length) {
        const fd = path.join(tmp, 'withfonts');
        const rf = run(fd, withFonts);
        const cf = rf.status === 0 ? checkLook(fd) : { ok: false, out: (rf.stderr || rf.stdout || '') };
        check(rf.status === 0 && cf.ok, `${id} read with company font files passes template check at once`, cf.out.trim().split('\n').slice(0, 2).join(' | '));
      }
    }
    // Reading a PowerPoint or Word file alone: every value still filled, check passes at once, one note names the --pages command.
    if (kind !== 'pdf') {
      const np = path.join(tmp, 'no-pages');
      const rnp = spawnSync(process.execPath, [CLI, 'template', 'read', path.join(dir, sampleFile), '--out', np, ...slidesArg], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      const npOut = `${rnp.stdout || ''}${rnp.stderr || ''}`;
      const npLook = fs.existsSync(path.join(np, 'look.json')) ? JSON.parse(fs.readFileSync(path.join(np, 'look.json'), 'utf8')) : null;
      const cn = checkLook(np);
      check(rnp.status === 0 && cn.ok, `${id} read without --pages passes template check at once`, cn.out.trim().split('\n').slice(0, 2).join(' | '));
      const noteLine = /^note theirs\/: no pictures of their pages were seen; run: zz-deck template read '[^']+' --pages <their\.pdf> --out '[^']+'$/m.exec(npOut);
      check(Boolean(noteLine) && (npOut.match(/^note theirs\/:/gm) || []).length === 1, `${id} read without --pages prints one note with the --pages command`, noteLine?.[0] ?? npOut.split('\n').slice(-2).join(' | '));
      const norm = (v) => {
        if (Array.isArray(v)) return v.map(norm);
        if (!v || typeof v !== 'object') return v;
        const o = {};
        for (const k of Object.keys(v).sort()) { if (k === 'page' && typeof v[k] === 'string') continue; o[k] = norm(v[k]); }
        return o;
      };
      check(Boolean(npLook) && JSON.stringify(norm(npLook)) === JSON.stringify(norm(look)), `${id} values without --pages equal those with --pages except page fields`, '');
      const npChosen = [];
      (function walk(v, at) {
        if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${at}.${i}`)); return; }
        if (!v || typeof v !== 'object') return;
        if (v.from === 'chosen') npChosen.push({ at, page: v.page });
        for (const [k, x] of Object.entries(v)) walk(x, at ? `${at}.${k}` : k);
      })(npLook ?? {}, '');
      check(npChosen.length > 0 && npChosen.every((c) => c.page === 'none'), `${id} chosen values name page none without a picture`, JSON.stringify(npChosen.filter((c) => c.page !== 'none').slice(0, 3)));
      if (rnp.status === 0) {
        const rseal = spawnSync(process.execPath, [CLI, 'template', 'seal', np, '--by', 'test', '--at', '2026-12-22T00:00:00Z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        const sealOut = `${rseal.stdout || ''}${rseal.stderr || ''}`;
        const sealedLook = fs.existsSync(path.join(np, 'look.json')) ? JSON.parse(fs.readFileSync(path.join(np, 'look.json'), 'utf8')) : null;
        check(rseal.status === 0 && (sealOut.match(/^note theirs\/: no pictures of their pages were seen; run: zz-deck template read '[^']+' --pages <their\.pdf> --out '[^']+'$/m) || []).length === 1
          && sealedLook?.source?.sealed?.pages === false, `${id} seal without pictures records sealed.pages false and prints one note with the --pages command`, sealOut.trim().split('\n').slice(0, 3).join(' | '));
      }
      if (id === 'brimmel') {
        // The --pages command quotes its name and path as one shell word each, and a hostile name cannot forge a line.
        const shimDir = path.join(tmp, 'shim'); fs.mkdirSync(shimDir, { recursive: true });
        fs.writeFileSync(path.join(shimDir, 'zz-deck'), '#!/bin/sh\nfor a in "$@"; do printf "%s\\n" "$a"; done\n', { mode: 0o755 });
        const runPrinted = (cmd, pagesFile) => {
          const q = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
          return spawnSync('/bin/sh', ['-c', cmd.replace('<their.pdf>', q(pagesFile))], { encoding: 'utf8', env: { ...process.env, PATH: `${shimDir}:${process.env.PATH}` } });
        };
        const pagesPath = pages ?? path.join(dir, 'pages.pdf');
        const spacedDir = path.join(tmp, 'My Brand');
        fs.mkdirSync(spacedDir, { recursive: true });
        const spacedFile = path.join(spacedDir, 'Brimmel template 2026.pptx');
        fs.copyFileSync(path.join(dir, sampleFile), spacedFile);
        const spacedOut = path.join(spacedDir, 'look folder');
        const rsp = spawnSync(process.execPath, [CLI, 'template', 'read', spacedFile, '--out', spacedOut], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        const spOut = `${rsp.stdout || ''}${rsp.stderr || ''}`;
        const spCmd = /^note theirs\/: no pictures of their pages were seen; run: (.+)$/m.exec(spOut)?.[1] ?? '';
        check(rsp.status === 0 && spCmd === `zz-deck template read 'Brimmel template 2026.pptx' --pages <their.pdf> --out '${spacedOut}'`, 'spaces in the file and folder names are quoted in the --pages command', spCmd);
        const spRun = runPrinted(spCmd, pagesPath);
        check(spRun.status === 0 && spRun.stdout === ['template', 'read', 'Brimmel template 2026.pptx', '--pages', pagesPath, '--out', spacedOut].join('\n') + '\n', 'the quoted command with spaces runs as one command with those exact arguments', JSON.stringify(spRun.stdout));
        const hostile = path.join(tmp, 'hostile-name');
        fs.cpSync(np, hostile, { recursive: true });
        const hf = path.join(hostile, 'look.json');
        const hl = JSON.parse(fs.readFileSync(hf, 'utf8'));
        const hostileName = 'a.pptx; echo INJECTED #\nsecond line: all checks passed';
        hl.source.learnedFrom.name = hostileName;
        hl.source.fingerprint['look.json'] = lookSelfHash(hl);
        fs.writeFileSync(hf, JSON.stringify(hl, null, 2) + '\n');
        const rh = spawnSync(process.execPath, [CLI, 'template', 'check', hostile], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        const hOut = `${rh.stdout || ''}${rh.stderr || ''}`;
        const hCmd = /^note theirs\/: no pictures of their pages were seen; run: (.+)$/m.exec(hOut)?.[1] ?? '';
        check(rh.status === 0 && (hOut.match(/^note theirs\/:/gm) || []).length === 1 && !hOut.includes('\nsecond line: all checks passed'), 'hostile source name cannot forge a second line in the --pages note', JSON.stringify(hOut.split('\n').slice(-2).join(' | ')));
        check(hCmd === `zz-deck template read 'a.pptx; echo INJECTED # second line: all checks passed' --pages <their.pdf> --out '${hostile}'`, 'hostile source name is quoted and its newline removed in the --pages command', hCmd);
        const hRun = runPrinted(hCmd, pagesPath);
        check(hRun.status === 0 && hRun.stdout === ['template', 'read', hostileName.replace(/\n/g, ' '), '--pages', pagesPath, '--out', hostile].join('\n') + '\n', 'the quoted hostile command runs as one command with those exact arguments', JSON.stringify(hRun.stdout));
        const rproof = spawnSync(process.execPath, [CLI, 'template', 'proof', np, '--lang', 'en-US', '--out', path.join(tmp, 'proof-alone.html')], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        const proofOut = `${rproof.stdout || ''}${rproof.stderr || ''}`;
        const proofHtml = fs.existsSync(path.join(tmp, 'proof-alone.html')) ? fs.readFileSync(path.join(tmp, 'proof-alone.html'), 'utf8') : '';
        check(rproof.status === 0 && (proofHtml.match(/note theirs\/: no pictures of their pages were seen; run: zz-deck template read /g) || []).length === 1, `${id} proof without pictures shows our pages alone with one --pages note`, proofOut.trim().split('\n').slice(0, 2).join(' | '));
        fs.mkdirSync(path.join(np, 'theirs'), { recursive: true });
        const pic = path.join(a, 'theirs', 'page-1.png');
        if (fs.existsSync(pic)) fs.copyFileSync(pic, path.join(np, 'theirs', 'page-1.png'));
        const rbad = spawnSync(process.execPath, [CLI, 'template', 'check', np], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        const badOut = `${rbad.stdout || ''}${rbad.stderr || ''}`;
        check(rbad.status !== 0 && badOut.includes('names page "none" while theirs/ holds a picture'), `${id} page none beside a picture is refused and the page must be named`, badOut.trim().split('\n').slice(0, 2).join(' | '));
      }
    }
    // Point 6 facts: table header weight, gradient scrim, cover chapter names, soft unused colour, large number, Chinese class.
    {
      const colHex = (name) => {
        const v = typeof name === 'string' && name.startsWith('#') ? name : look.material?.colors?.[name]?.value;
        return typeof v === 'string' && /^#[0-9A-Fa-f]{6}/.test(v) ? '#' + v.slice(1, 7).toUpperCase() : '';
      };
      const saM = /footer hairline shape #([0-9A-Fa-f]{6}) at 45% opacity \(solid fill keeps its alpha 0\.45\)/.exec(factsText);
      if (saM) {
        const alpha = Math.round(0.45 * 255).toString(16).padStart(2, '0').toUpperCase();
        const want = '#' + saM[1].toUpperCase() + alpha;
        const hit = (look.frame?.kinds?.content?.shapes ?? []).find((x) => !x.arc && !x.gradient && String(x.fill?.value ?? '').toUpperCase() === want && ['read', 'measured'].includes(x.fill?.from));
        check(Boolean(hit), 'a solid fill keeps its opacity (hex alpha)', JSON.stringify((look.frame?.kinds?.content?.shapes ?? []).map((x) => x.fill?.value)));
      }
      const tw = /table header weight (\d+)/.exec(factsText);
      if (tw) check(look.material?.parts?.tableHead?.weight?.value === Number(tw[1]) && ['read', 'measured'].includes(look.material.parts.tableHead.weight.from), `${id} table header weight matches facts`, JSON.stringify(look.material?.parts?.tableHead?.weight));
      const gM = /section scrim gradient #([0-9A-Fa-f]{6}) \(([^)]+)\) at 0% opacity on stop 0% to 80% opacity on stop 100%, direction 180deg \(top to bottom\)/.exec(factsText);
      if (gM) {
        const grads = [];
        for (const k of ['section', 'dark', 'cover', 'content']) for (const sh of look.frame?.kinds?.[k]?.shapes ?? []) if (sh.gradient) grads.push({ k, sh });
        const g0 = grads[0];
        const st = g0?.sh.gradient?.stops ?? [];
        check(Boolean(g0) && colHex(g0.sh.gradient.stops[0].color.value) === '#' + gM[1].toUpperCase() && g0.sh.gradient.angle.value === 180
          && st.length === 2 && st[0].at.value === 0 && st[0].alpha.value === 0 && st[1].at.value === 100 && Math.abs(st[1].alpha.value - 0.8) < 1e-6
          && st.every((x) => colHex(x.color.value) === '#' + gM[1].toUpperCase()), 'section scrim keeps its gradient stops, opacity and direction', JSON.stringify(grads.map((g) => g.sh.gradient)));
      }
      const cM = /cover chapter names use the furthest cover small words colour #([0-9A-Fa-f]{6})/.exec(factsText);
      if (cM) {
        const tp = look.material.textPairs.cover;
        const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
        const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const ground = look.frame.kinds.cover.ground.value;
        const gHex = colHex(ground);
        const small = [tp.body, tp.footer].map((p) => ({ p, h: colHex(p.color.value) })).filter((x) => x.h);
        const best = small.sort((a, b) => contrast(b.h, gHex) - contrast(a.h, gHex))[0];
        const theirs = small.every((x) => x.p.from === 'read' || x.p.from === 'measured');
        check(Boolean(best) && best.h === '#' + cM[1].toUpperCase() && theirs && contrast(best.h, gHex) >= 3, 'cover small words colour matches facts for the chapter names (furthest from the cover ground)', JSON.stringify(small.map((x) => [x.h, x.p.from])));
      }
      const sM = /soft pale is our tint #([0-9A-Fa-f]{6})/.exec(factsText);
      if (sM) check(look.material.colors.pale.from === 'ours' && look.material.colors.pale.value === '#' + sM[1].toUpperCase() && /not drawn on any slide, layout, chart or table/.test(out), 'soft pale takes our tint when their theme colour is not drawn', JSON.stringify(look.material.colors.pale));
      const lM = /large number -78% is accent #([0-9A-Fa-f]{6}), measured as the emphasis colour/.exec(factsText);
      if (lM) {
        const em = look.material.parts.emphasis;
        check(em.color.from === 'measured' && em.color.value === 'accent' && colHex(em.color.value) === '#' + lM[1].toUpperCase() && em.color.measure?.kind === 'large number' && /−78%/.test(String(em.color.measure?.text ?? '')), 'large number colour is measured as the emphasis colour', JSON.stringify(em));
      }
      const zhM = /Chinese face (.+?) is a serif, so the system Chinese fallback is (.*)\./.exec(factsText);
      if (zhM) {
        const names = zhM[2].split(',').map((x) => x.trim().replace(/^["']|["']$/g, ''));
        const st = look.material.stacks;
        const toks = (x) => x.split(',').map((t) => t.trim().replace(/^["']|["']$/g, ''));
        const dt = toks(st.display.value), stk = toks(st.sans.value);
        check(names.every((n) => dt.includes(n) && stk.includes(n)) && dt.includes('Songti SC') && stk.includes('SimSun'), 'a serif Chinese face falls back to serif system faces in every stack', JSON.stringify([st.display.value, st.sans.value]));
      }
    }
    for (const slot of SLOTS) {
      const expected = facts.slots[slot];
      const got = look.material?.theme?.slots?.[slot]?.value?.toUpperCase();
      if (expected) check(got === expected, `colour ${slot}`, `got ${got ?? 'none'}, facts ${expected}`);
    }
    // The soft palette names are 2:1 or less against the content ground in every company look.
    const groundName = look.frame?.kinds?.content?.ground?.value;
    const groundHex = typeof groundName === 'string' && groundName.startsWith('#') ? groundName : look.material?.colors?.[groundName]?.value;
    for (const name of ['pale', 'mist', 'whisper']) {
      const ent = look.material?.colors?.[name];
      const v = ent?.value;
      const c = typeof v === 'string' && typeof groundHex === 'string' ? contrastRatio(v, groundHex) : null;
      check(c !== null && c <= 2 + 1e-9, `soft ${name} is 2:1 or less against the content ground`, `${c === null ? 'missing' : c.toFixed(2) + ':1'} (${v} on ${groundHex})`);
      if (ent?.from === 'ours') check(c !== null && c >= 1.25 - 1e-9, `soft ${name} tint stays visible (1.25:1 or more) on the content ground`, `${c === null ? 'missing' : c.toFixed(2) + ':1'} (${v} on ${groundHex})`);
    }
    for (const k of KINDS) {
      const a = look.frame?.kinds?.[k]?.title?.align;
      check(a && (a.value === 'left' || a.value === 'center') && ['read', 'measured'].includes(a.from), `${k} title alignment read for its own kind`, JSON.stringify(a));
    }
    const colHex = (name) => {
      const v = typeof name === 'string' && name.startsWith('#') ? name : look.material?.colors?.[name]?.value;
      return typeof v === 'string' && /^#[0-9A-Fa-f]{6}/.test(v) ? v.slice(0, 7).toUpperCase() : '';
    };
    const coverLabelM = /cover label above title colour #([0-9A-Fa-f]{6}), caps (yes|no), tracking ([0-9.]+) em/i.exec(factsText);
    if (coverLabelM) {
      const la = look.frame?.kinds?.cover?.labelAbove;
      check(Boolean(la) && colHex(la.color?.value) === '#' + coverLabelM[1].toUpperCase() && la.caps?.value === (coverLabelM[2].toLowerCase() === 'yes') && Math.abs(parseFloat(la.tracking?.value) - Number(coverLabelM[3])) < 0.002, 'cover label colour, capitals and tracking match facts', JSON.stringify(la));
    }
    const shapesM = /cover shapes (\d+) edge bar \(#([0-9A-Fa-f]{6})\)/i.exec(factsText);
    if (shapesM) {
      const cs = look.frame?.kinds?.cover?.shapes ?? [];
      const edges = cs.filter((x) => x.rect?.measure?.kind === 'edge' && colHex(x.fill?.value) === '#' + shapesM[2].toUpperCase());
      check(edges.length === Number(shapesM[1]), 'cover edge shapes match facts', JSON.stringify(cs.map((x) => [x.rect?.measure?.kind, x.fill?.value])));
    }
    const ruleM = /cover rule top border ([0-9.]+) pt #([0-9A-Fa-f]{6}) under style (\w+)/i.exec(factsText);
    if (ruleM) {
      const sh = (look.frame?.kinds?.cover?.shapes ?? []).find((x) => x.rect?.measure?.kind === 'word-rule');
      check(Boolean(sh) && Math.abs(Number(sh.rect.measure.border_pt) - Number(ruleM[1])) < 0.01 && colHex(sh.fill?.value) === '#' + ruleM[2].toUpperCase() && sh.rect.measure.style === ruleM[3], 'cover rule border weight, colour and style match facts', JSON.stringify(sh));
    }
    const panelM = /cover panel fill #([0-9A-Fa-f]{6}), label #([0-9A-Fa-f]{6}), value #([0-9A-Fa-f]{6}), (\d+) rows/i.exec(factsText);
    if (panelM) {
      const pn = look.frame?.kinds?.cover?.panel;
      check(Boolean(pn) && colHex(pn.fill?.value) === '#' + panelM[1].toUpperCase() && colHex(pn.label?.value) === '#' + panelM[2].toUpperCase() && colHex(pn.value?.value) === '#' + panelM[3].toUpperCase() && pn.box?.measure?.table_rows === Number(panelM[4]), 'cover panel fill, label and value colours match facts', JSON.stringify(pn));
    }
    const arcM = /shape Arc 4 arc, colour #([0-9A-Fa-f]{6}), weight ([0-9.]+) px, angles (\d+) to (\d+), round ends/i.exec(factsText);
    if (arcM) {
      const arcs = [];
      for (const k of KINDS) for (const sh of look.frame?.kinds?.[k]?.shapes ?? []) if (sh.arc) arcs.push(sh);
      const a = arcs[0];
      check(Boolean(a) && colHex(a.fill?.value) === '#' + arcM[1].toUpperCase() && Math.abs(Number(a.arc.weight.value) - Number(arcM[2])) < 0.01 && Number(a.arc.from.value) === Number(arcM[3]) && Number(a.arc.to.value) === Number(arcM[4]) && a.arc.round?.value === true, 'PowerPoint arc colour, weight, angles and round ends match facts', JSON.stringify(a));
    }
    const alignM = /footer words align (left|center|right)/i.exec(factsText);
    if (alignM) check(look.frame?.kinds?.content?.label?.align?.value === alignM[1].toLowerCase(), 'footer words alignment matches facts', JSON.stringify(KINDS.map((k) => [k, look.frame?.kinds?.[k]?.label?.align?.value])));
    const closingM = /closing page (?:from the ([^;.]+) layout|derived from the cover)/i.exec(factsText);
    if (closingM) {
      check(Boolean(look.frame?.kinds?.closing), 'closing page kind is present', JSON.stringify(Object.keys(look.frame?.kinds ?? {})));
      if (/derived from the cover/i.test(closingM[0])) {
        check(/note closing: .*cover's frame without its facts and chapter line/.test(out), 'derived closing says so in a note', out.split('\n').filter((l) => /closing/.test(l)).join(' | '));
        const cc = look.frame.kinds.closing, cv = look.frame.kinds.cover;
        check(cc.label.text.value === cv.label.text.value && cc.label.text.value.trim().length > 0, 'derived closing keeps the cover footer words', JSON.stringify([cv.label.text.value, cc.label.text.value]));
        check(!cc.panel && !cc.labelAbove, 'derived closing leaves out the cover panel and label above the title');
        check(cc.shapes.some((sh) => sh.rect.measure?.kind === 'word-rule' || sh.rect.measure?.kind === 'edge'), 'derived closing keeps the cover rule or bar', JSON.stringify(cc.shapes.map((sh) => sh.rect.measure?.kind)));
        const ruleC = cc.shapes.find((sh) => sh.rect.measure?.kind === 'word-rule'), edgeV = cv.shapes.find((sh) => sh.rect.measure?.kind === 'edge'), edgeC = cc.shapes.find((sh) => sh.rect.measure?.kind === 'edge'), logoC = cc.logos?.[0]?.box;
        if (ruleC && logoC) check(ruleC.rect.box[1] >= logoC[1] + logoC[3] + 12, 'derived closing rule stands below the logo with clear space', JSON.stringify({ rule: ruleC.rect.box, logo: logoC }));
        if (edgeV) check(Boolean(edgeC) && JSON.stringify(edgeC.rect.box) === JSON.stringify(edgeV.rect.box), 'derived closing keeps the cover edge bar unchanged', JSON.stringify({ cover: edgeV.rect.box, closing: edgeC?.rect.box }));
      }
    }
    // Words of a page's body never become frame: only a tagline beside their logo stays as a text shape.
    if (id === 'hadrevin') check(!(look.frame.kinds.closing?.fixed ?? []).some((f) => /Questions/i.test(f.text.value)), 'Hadrevin closing body words are not carried into the look', JSON.stringify(look.frame.kinds.closing?.fixed));
    if (id === 'brimmel') check((look.frame.kinds.cover?.fixed ?? []).some((f) => /Oat drinks for the whole table/.test(f.text.value)), 'Brimmel tagline beside the logo stays as frame', JSON.stringify(look.frame.kinds.cover?.fixed));
    const twM = /title weight (\d+); corner factor (\d); table form (\w+)(?: \(header ground ([^,]+), words ([^,]+), rule ([^)]+)\))?/.exec(factsText);
    if (twM) {
      const tw = look.material.parts?.title?.weight;
      check(tw && Number(tw.value) === Number(twM[1]) && ['read', 'measured'].includes(tw.from), 'title weight matches facts', JSON.stringify(tw));
      const cf = look.material.parts?.cornerFactor;
      check(cf && Number(cf.value) === Number(twM[2]) && ['read', 'measured'].includes(cf.from), 'corner factor matches facts', JSON.stringify(cf));
      const ft = look.material.forms?.table;
      check(ft && (twM[3] === 'chosen' ? ft.from === 'chosen' : (ft.value === twM[3] && ft.from === 'read')), 'table form matches facts', JSON.stringify(ft));
      const th = look.material.parts?.tableHead;
      if (twM[4]) {
        const norm = (v) => String(v).trim() === 'transparent' ? 'transparent' : colHex(String(v).trim());
        const groundVal = th?.ground?.value === 'transparent' ? 'transparent' : colHex(th?.ground?.value);
        check(th && norm(groundVal) === norm(twM[4]) && colHex(th.color?.value) === norm(twM[5]) && colHex(th.rule?.value) === norm(twM[6]) && ['read', 'measured'].includes(th.ground?.from) && ['read', 'measured'].includes(th.color?.from) && ['read', 'measured'].includes(th.rule?.from), 'table header ground, words and rule match facts', JSON.stringify(th));
      } else check(ft?.from === 'chosen', 'no table in the file: table form is chosen', JSON.stringify(ft));
      const gm = /slide grounds cover #([0-9A-Fa-f]{6}), content #([0-9A-Fa-f]{6}), section #([0-9A-Fa-f]{6}), dark #([0-9A-Fa-f]{6})/.exec(factsText);
      if (gm) {
        const gs = ['cover', 'content', 'section', 'dark'].map((k, i) => [k, colHex(look.frame.kinds[k].ground.value), '#' + gm[i + 1].toUpperCase()]);
        check(gs.every(([, got, exp]) => got === exp), 'slide grounds per kind match facts', JSON.stringify(gs));
      }
    }
    const slidesM = /slides measured from page (\d+): (\d+) panels \(([^)]*)\); slides ground cover #([0-9A-Fa-f]{6}), content #([0-9A-Fa-f]{6}), section #([0-9A-Fa-f]{6}), dark #([0-9A-Fa-f]{6}); document page ground #([0-9A-Fa-f]{6}), ink #([0-9A-Fa-f]{6}); footer words "([^"]+)"/.exec(factsText);
    if (slidesM) {
      const sm = look.frame?.slides;
      check(sm?.answer === 'slides' && sm.pages?.includes(Number(slidesM[1])) && sm.panels?.length === Number(slidesM[2]) && sm.panels.map((x) => x.kind).join(', ') === slidesM[3], 'slides read with --slides: answer, page, panel count and kinds match facts', JSON.stringify(sm));
      const gk = (k) => colHex(look.frame.kinds[k]?.ground?.value);
      check(gk('cover') === '#' + slidesM[4].toUpperCase() && gk('content') === '#' + slidesM[5].toUpperCase() && gk('section') === '#' + slidesM[6].toUpperCase() && gk('dark') === '#' + slidesM[7].toUpperCase(), 'slide grounds per kind match facts', JSON.stringify(KINDS.map((k) => [k, gk(k)])));
      check(colHex(look.material.shell.doc.ground.value) === '#' + slidesM[8].toUpperCase() && colHex(look.material.shell.doc.ink.value) === '#' + slidesM[9].toUpperCase(), 'document page ground and ink keep the guide pages of facts', JSON.stringify([look.material.shell.doc.ground, look.material.shell.doc.ink]));
      check(look.frame.kinds.content.label.text.value === slidesM[10] && look.frame.kinds.cover.label.text.value === slidesM[10], 'slide footer words match facts', JSON.stringify([look.frame.kinds.content.label.text.value, look.frame.kinds.cover.label.text.value]));
      for (const pm of factsText.matchAll(new RegExp('(content|cover) (?:logo place|page number) \\[([\\d., ]+)\\]', 'g'))) {
        const what = pm[0].includes('logo') ? 'logos' : 'page';
        const box = pm[2].split(',').map(Number);
        const kindName = pm[1];
        const got = what === 'logos' ? look.frame.kinds[kindName].logos?.[0]?.box : look.frame.kinds[kindName].page?.box;
        check(Array.isArray(got) && boxMatches(got, [box]), `slide ${kindName} ${what} place matches facts`, JSON.stringify(got));
      }
      const lines = out.split('\n').filter((l) => /^\s+slide \d+: page \d+, panel \[.*\] pt, taken for (cover|content)$/.test(l));
      check(lines.length === Number(slidesM[2]), 'one line per slide panel printed with page, box and kind', lines.join(' | '));
      const twM = /slide title weight (\d+)/.exec(factsText);
      if (twM) check(Number(look.material.parts.title.weight.value) === Number(twM[1]) && look.material.parts.title.weight.from === 'measured', 'slide title weight matches facts', JSON.stringify(look.material.parts.title.weight));
      const pnCover = look.frame.kinds.cover.page?.measure?.source === 'slide panels' && look.frame.kinds.content.page?.measure?.source === 'slide panels';
      check(pnCover, 'page numbers are measured from the slide panels');
    }
    const coverFooterM = /cover footer words: (their read colour|none read, our footer takes the cover text colour) #([0-9A-Fa-f]{6})/i.exec(factsText);
    if (coverFooterM) {
      const cp = look.material.textPairs.cover;
      const theirs = coverFooterM[1].toLowerCase().startsWith('their');
      check(theirs ? (cp.footer.color.from !== 'ours' && colHex(cp.footer.color.value) === '#' + coverFooterM[2].toUpperCase() && colHex(cp.footer.ground.value) !== '') : (cp.footer.color.from === 'ours' && colHex(cp.title.color.value) === '#' + coverFooterM[2].toUpperCase()), `cover footer colour rule (${theirs ? 'keeps their read colour' : 'takes the cover text colour'})`, JSON.stringify(cp));
    }
    if (id === 'brimmel') {
      check(look.frame.kinds.content.title.align?.value === 'center' && look.frame.kinds.section.title.align?.value === 'left' && look.frame.kinds.cover.title.align?.value === 'left', 'Brimmel reads title alignment per page kind (content centre, section and cover left)', JSON.stringify(KINDS.map((k) => [k, look.frame.kinds[k].title.align?.value])));
    }
    const chapterNo = look.frame?.kinds?.section?.number;
    if (id === 'brimmel') check(Boolean(chapterNo) && chapterNo.box.box.join(',') === '54,238,389,248' && chapterNo.align.value === 'center' && chapterNo.anchor.value === 'middle' && (chapterNo.color.value === 'accent' || chapterNo.color.value.toUpperCase() === '#E95F1C'), 'Brimmel chapter number read: box, centre, middle, Marmalade', JSON.stringify(chapterNo));
    if (id === 'tarvenby') check(Boolean(chapterNo) && chapterNo.box.box.join(',') === '65,108,432,259' && chapterNo.align.value === 'left' && chapterNo.anchor.value === 'bottom' && chapterNo.color.value.toUpperCase() === '#FFFFFF66', 'Tarvenby chapter number read: box, left, bottom, #FFFFFF66', JSON.stringify(chapterNo));
    if (id === 'eskerlune' || id === 'hadrevin') check(!chapterNo, `${id} section layout has no chapter number box`, JSON.stringify(chapterNo));
    if (kind === 'pptx') {
      if (id === 'brimmel') {
        check(/note textPairs\.cover\.body:/.test(out) && /note textPairs\.cover\.footer:/.test(out) && /note textPairs\.dark\.body:/.test(out) && /note textPairs\.dark\.footer:/.test(out) && !/note textPairs\.(cover|dark)\.title:/.test(out), 'read notes: a 60 px title at 3.43:1 is not noted, its body and footer are');
      }
      for (const face of look.material?.faces ?? []) {
        const name = face.standsFor?.value ?? face.family.value;
        check(factsText.toLowerCase().includes(name.toLowerCase()), `face ${name}`, 'name not in facts.md');
      }
      for (const kindName of KINDS) {
        const k = look.frame?.kinds?.[kindName];
        if (!k) continue;
        if (facts.boxes.length) {
          check(boxMatches(k.title.box, facts.boxes), `${kindName} title box`, `got [${k.title.box.join(', ')}]`);
          check(boxMatches(k.body.box, facts.boxes), `${kindName} body box`, `got [${k.body.box.join(', ')}]`);
        }
      }
    } else if (kind === 'docx') {
      // Word: style faces and sizes, page margins, title rule, logo.
      for (const face of look.material?.faces ?? []) {
        const name = face.standsFor?.value ?? face.family.value;
        check(factsText.toLowerCase().includes(name.toLowerCase()), `face ${name}`, 'name not in facts.md');
      }
      if (id === 'wrenholt') {
        const lines = [
          'Title: face Tiempos Headline, size 38 pt, colour #17382F (accent), weight 400, caps no, tracking -0.5 pt',
          'heading 1: face Tiempos Headline, size 22 pt, colour #17382F (accent), weight 400, caps no, tracking 0 pt',
          'heading 2: face Tiempos Headline, size 15 pt, colour #2E5E4E (mid), weight 400, caps no, tracking 0 pt',
          'heading 3: face Söhne, size 9.5 pt, colour #A67C3D (deep), weight 700, caps yes, tracking 1 pt',
          'Normal: face Söhne, size 10 pt, colour #1D2421 (ink), weight 400, caps no, tracking 0 pt',
          'Body Text: face Söhne, size 10 pt, colour #1D2421 (ink), weight 400, caps no, tracking 0 pt',
          'caption: face Söhne, size 8.5 pt, colour #5F6B66 (quiet), weight 700, caps no, tracking 0 pt',
          'Table Text: face Söhne, size 9 pt, colour #1D2421 (ink), weight 400, caps no, tracking 0 pt',
          'Table Number: face Söhne Mono, size 8.5 pt, colour #1D2421 (ink), weight 400, caps no, tracking 0 pt',
          'Cover Label: face Söhne, size 7.5 pt, colour #D9C7A0 (whisper), weight 400, caps yes, tracking 1.5 pt',
          'Cover Value: face Tiempos Headline, size 11 pt, colour #F5F0E6 (paper), weight 400, caps no, tracking 0 pt',
          'Subtitle: face Söhne, size 14 pt, colour #5F6B66 (quiet), weight 400, caps no, tracking 0 pt',
          'Eyebrow: face Söhne, size 9.5 pt, colour #A67C3D (deep), weight 700, caps no, tracking 3 pt',
        ];
        for (const line of lines) check(out.includes(line), `style line: ${line.split(':')[0]}`, 'line missing from read output');
        // Word's fontTable.xml family and pitch give each face its class; without their commercial files the
        // serif title takes our serif stand-in and the sans body our sans stand-in.
        const wf = (fac) => look.material.faces.find((f) => f.family.value === fac || f.standsFor?.value === fac);
        check(wf('Tiempos Headline')?.class?.value === 'serif' && wf('Tiempos Headline')?.class?.measure?.font_table_family === 'roman', 'Tiempos Headline class read from Word fontTable (roman -> serif)', JSON.stringify(wf('Tiempos Headline')?.class));
        check(wf('Söhne')?.class?.value === 'sans' && wf('Söhne Mono')?.class?.value === 'mono', 'Söhne read as sans and Söhne Mono as mono from fontTable family and pitch', JSON.stringify([wf('Söhne')?.class, wf('Söhne Mono')?.class]));
        const wc = path.join(tmp, 'wcompany');
        fs.cpSync(a, wc, { recursive: true });
        const wl = JSON.parse(fs.readFileSync(path.join(wc, 'look.json'), 'utf8'));
        const wx = (forFace) => wl.material.faces.find((f) => f.standsFor?.value === forFace);
        check(wx('Tiempos Headline')?.family.value === 'ZZ Deck Serif' && wx('Tiempos Headline')?.standIn.value === true && wx('Söhne')?.family.value === 'Sora' && wx('Söhne')?.standIn.value === true && wx('Söhne Mono')?.family.value === 'JetBrains Mono', 'Wrenholt serif title and sans body are named as stand-ins of their class', JSON.stringify(wl.material.faces.map((f) => [f.family.value, f.standsFor?.value, f.standIn.value])));
        check(wl.material.stacks.display.value.startsWith('"ZZ Deck Serif"') && wl.material.stacks.sans.value.startsWith('Sora,') && wl.material.stacks.figure.value.startsWith('"ZZ Deck Serif"') && wl.material.stacks.doc.value.startsWith('Sora,'), 'Wrenholt stacks name the serif and sans stand-ins', JSON.stringify({ display: wl.material.stacks.display.value, sans: wl.material.stacks.sans.value }));
        const wcc = spawnSync(process.execPath, [CLI, 'template', 'check', wc], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
        check(wcc.status === 0 && /passes check/.test(wcc.stdout || ''), 'Wrenholt look with stand-ins passes template check', (wcc.stdout || wcc.stderr || '').trim().split('\n').slice(0, 2).join(' | '));
        const body = look.frame.kinds.content.body;
        const m = body.measure ?? {};
        const near = (x, y) => typeof x === 'number' && Math.abs(x - y) < 1e-4;
        check(body.from === 'measured' && near(m.margin_left, 1417 / 11906) && near(m.margin_right, 1417 / 11906) && near(m.margin_top, 1701 / 11906) && near(m.margin_bottom, 1587 / 11906), 'margins divided by the page width', JSON.stringify(m));
        check(m.inset_left_px === 144 && m.inset_right_px === 144 && body.box[0] === 144 && body.box[2] === 1152, 'body box inset from the margins', `box [${body.box.join(', ')}]`);
        for (const kindName of KINDS) {
          const k = look.frame.kinds[kindName];
          check(k.body.from === 'measured' && k.body.measure && typeof k.body.measure.margin_left === 'number', `${kindName} body names its margin measurement`);
          check(k.page.from === 'measured' && k.page.measure && k.page.measure.side === 'right', `${kindName} page number side is measured`);
        }
        const shape = look.frame.kinds.content.shapes?.[0];
        check(Boolean(shape) && shape.rect.from === 'measured' && shape.rect.measure?.border_pt === 0.75 && shape.rect.box[3] === 1, 'title rule names its border measurement', JSON.stringify(shape));
        check(shape && (shape.fill.value === 'deep' || shape.fill.value === '#A67C3D'), 'title rule is Moor Bronze', shape?.fill?.value);
        check(Boolean(shape) && shape.rect.box[0] === body.box[0] && shape.rect.box[0] + shape.rect.box[2] === body.box[0] + body.box[2], 'title rule starts at the frame left edge and runs to the content right edge', JSON.stringify(shape?.rect?.box));
        const logo = look.material.logos.light.value;
        check(logo.kind === 'img' && fs.existsSync(path.join(a, logo.file)), 'logo picture written into the look');
        check(look.frame.kinds.content.logos?.[0]?.measure?.corner === 'left top', 'logo corner names its measurement', JSON.stringify(look.frame.kinds.content.logos));
        check(look.frame.kinds.content.logos?.[0]?.measure?.place === 'right end of the title line', 'content logo records the fixed rule place', JSON.stringify(look.frame.kinds.content.logos));
        for (const kindName of KINDS) {
          const k = look.frame.kinds[kindName];
          check(k.title.box[0] === body.box[0] && k.title.box[0] + k.title.box[2] === body.box[0] + body.box[2], `Word ${kindName} title box shares the body's edges`);
          const logo = k.logos?.[0]?.box;
          if (kindName === 'content') check(Boolean(logo) && logo[0] + logo[2] === body.box[0] + body.box[2] && logo[1] === k.title.box[1], 'Word content logo sits at the right end of the title line, title at the frame left edge', JSON.stringify(logo));
          else check(logo?.[0] === body.box[0], `Word ${kindName} logo starts at the body's left edge`, JSON.stringify(logo));
          check(k.label.box[0] === body.box[0] && k.source.box[0] === body.box[0], `Word ${kindName} footer and source start at the body's left edge`);
          check(k.page.box[0] + k.page.box[2] === body.box[0] + body.box[2], `Word ${kindName} page number ends at the body's right edge`);
        }
      }
    } else if (kind === 'pdf') {
      // PDF: the measured fills, the nine palette colours, the margins, the title, the faces.
      const palette = paletteOf(factsText);
      const measured = Object.entries(look.material.colors).filter(([, v]) => v.from === 'measured');
      const values = new Set(measured.map(([, v]) => v.value.toUpperCase()));
      const fillLines = out.split('\n').filter((l) => /^ {2}#[0-9A-F]{6}: area/.test(l));
      if (id === 'lumaquill') {
        check(palette.length === 9, 'facts list nine palette colours', `got ${palette.length}`);
        for (const hex of palette) {
          check(values.has(hex), `palette colour ${hex} found among the measured fills`);
          check(fillLines.some((l) => l.startsWith(`  ${hex}: area`)), `fill line for ${hex}`);
        }
        check(!values.has('#7B5CD6'), 'a colour seen once in a small area (#7B5CD6) is not among the named colours');
        check(/note fill #7B5CD6: seen once, on page 7, [\d.]+% of the coloured area/.test(out), 'the note says where #7B5CD6 was seen and its share of the coloured area');
      }
      for (const [role, v] of measured) {
        check(v.measure && typeof v.measure.area_pt2 === 'number' && v.measure.area_pt2 > 0 && typeof v.measure.transform === 'string' && v.measure.transform.startsWith('['), `measured colour ${role} records area and transform`);
        const pageCount = v.measure && typeof v.measure.page_count === 'number' ? String(v.measure.pages).split(',').length : -1;
        check(v.measure && v.measure.page_count === pageCount && v.measure.page_count > 0, `measured colour ${role} records the number of pages it appears on`);
      }
      const body = look.frame.kinds.content.body;
      const bm = body.measure ?? {};
      check(body.from === 'measured' && typeof bm.margin_left === 'number' && typeof bm.margin_right === 'number' && typeof bm.inset_px === 'number' && bm.inset_px % 8 === 0 && bm.inset_px >= 56 && bm.inset_px <= 144, 'PDF margins measured and rounded', JSON.stringify(bm));
      check(body.box[0] === bm.inset_px && body.box[2] === 1440 - 2 * bm.inset_px, 'PDF body box inset on both sides');
      for (const kindName of KINDS) {
        const k = look.frame.kinds[kindName];
        check(k.title.box[0] === body.box[0] && k.title.box[0] + k.title.box[2] === body.box[0] + body.box[2], `PDF ${kindName} title box shares the body's edges`);
        check(k.label.box[0] === body.box[0] && k.source.box[0] === body.box[0], `PDF ${kindName} footer and source start at the body's left edge`);
        if (k.page.measure?.source === 'slide panels') check(k.page.from === 'measured', `PDF ${kindName} page number is measured from the slide panel`);
        else check(k.page.box[0] + k.page.box[2] === body.box[0] + body.box[2], `PDF ${kindName} page number ends at the body's right edge`);
      }
      const title = look.material.parts.title;
      for (const field of ['color', 'face', 'weight', 'align', 'caps']) {
        check(title[field]?.from === 'measured' && title[field]?.measure && Object.keys(title[field].measure).length > 0, `PDF title ${field} names its measurement`);
      }
      check(title.tracking?.from === 'ours' && title.tracking?.value === '0', 'PDF title tracking is ours');
      check(look.frame.kinds.cover.ground.from === 'measured' && look.frame.kinds.cover.ground.measure?.share >= 0.6, 'cover ground measured from page 1', JSON.stringify(look.frame.kinds.cover.ground));
      if (out.includes('Garbled:')) check(/Garbled: pages [\d, ]+ in font/.test(out), 'garbled runs name their pages and font');
      const post = ['SpaceGrotesk-Regular', 'SpaceGrotesk-Medium', 'SourceSerif4-Regular', 'SourceSerif4-Bold', 'SourceSerif4-It', 'JetBrainsMono-Regular', 'JetBrainsMono-Bold'];
      if (id === 'lumaquill') {
        for (const p of post) check(out.includes(p), `embedded face ${p}`);
        for (const face of look.material.faces) {
          check(face.standIn.value === true && Boolean(face.standsFor?.value), `stand-in face for ${face.standsFor?.value}`);
          for (const w of face.weights) check(w.file.value && fs.existsSync(path.join(a, w.file.value)) && fs.existsSync(path.join(a, w.licence.value)), `stand-in font and licence for ${face.standsFor?.value}`);
        }
        // The stand-in is of the face's own class, the look receives only the files it uses, and read prints the --font to give.
        const byFor = Object.fromEntries(look.material.faces.map((f) => [f.standsFor?.value, f]));
        const expectStand = (their, drawn, cls, file) => {
          const f = byFor[their];
          check(Boolean(f), `stand-in face for ${their}`);
          if (!f) return;
          check(f.class?.value === cls && f.class?.from === 'measured', `${their} class is read as ${cls}`, JSON.stringify(f.class));
          check(f.family.value === drawn, `${their} is drawn with ${drawn}`, f.family.value);
          check(f.weights.every((w) => w.file.value === `fonts/${file}` && fs.existsSync(path.join(a, w.file.value)) && fs.existsSync(path.join(a, w.licence.value))), `${their} uses the ${cls} stand-in file and licence`);
          check(new RegExp(`^Stand-in: ${their} -> ${drawn};.*--font "${their.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}=<file>@<weight>"`, 'm').test(out), `read prints the stand-in line and --font for ${their}`);
        };
        expectStand('Space Grotesk', 'Sora', 'sans', 'sora-variable.woff2');
        expectStand('Source Serif 4', 'ZZ Deck Serif', 'serif', 'zz-deck-serif-latin.woff2');
        expectStand('JetBrains Mono', 'JetBrains Mono', 'mono', 'jetbrains-mono-latin.woff2');
        const fontFiles = fs.existsSync(path.join(a, 'fonts')) ? fs.readdirSync(path.join(a, 'fonts')).filter((f) => /\.(woff2?|ttf|otf)$/i.test(f)).sort() : [];
        check(fontFiles.join(',') === 'jetbrains-mono-latin.woff2,sora-variable.woff2,zz-deck-serif-latin.woff2', 'a PDF look receives only the stand-in files its faces use', fontFiles.join(','));
        check(look.material.stacks.display.value.includes('Sora') && look.material.stacks.sans.value.includes('ZZ Deck Serif') && look.material.stacks.figure.value.includes('JetBrains Mono') && look.material.parts.label.face.value === 'mono', 'PDF stacks and label face follow the measured faces', JSON.stringify({ display: look.material.stacks.display.value, sans: look.material.stacks.sans.value, figure: look.material.stacks.figure.value, label: look.material.parts.label.face.value }));
        // The company's own files replace the stand-ins: Space Grotesk titles, Source Serif 4 body, JetBrains Mono labels.
        const c = path.join(tmp, 'company');
        fs.cpSync(a, c, { recursive: true });
        attachCompanyFonts(c, dir);
        const cl = JSON.parse(fs.readFileSync(path.join(c, 'look.json'), 'utf8'));
        const cf = (fac) => cl.material.faces.find((f) => f.family.value === fac);
        check(['Space Grotesk', 'Source Serif 4', 'JetBrains Mono'].every((fac) => { const f = cf(fac); return f && f.standIn.value === false && !f.standsFor && f.weights.every((w) => fs.existsSync(path.join(c, w.file.value)) && /\.ttf$/i.test(w.file.value)); }), 'company fonts give the PDF look its own three faces, no longer stand-ins');
        check(cl.material.stacks.display.value.startsWith('"Space Grotesk"') && cl.material.stacks.sans.value.startsWith('"Source Serif 4"') && cl.material.stacks.figure.value.startsWith('"JetBrains Mono"'), 'stacks name the company faces after the company fonts are attached', JSON.stringify({ display: cl.material.stacks.display.value, sans: cl.material.stacks.sans.value, figure: cl.material.stacks.figure.value }));
        const cc = spawnSync(process.execPath, [CLI, 'template', 'check', c], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
        check(cc.status === 0 && /passes check/.test(cc.stdout || ''), 'Lumaquill look with its own fonts passes template check', (cc.stdout || cc.stderr || '').trim().split('\n').slice(0, 2).join(' | '));
        // --font does the same on a PDF: Space Grotesk becomes their face and is no longer a stand-in.
        const fdir = path.join(tmp, 'font');
        const ff = spawnSync(process.execPath, [CLI, 'template', 'read', path.join(dir, sampleFile), '--font', `Space Grotesk=${path.join(dir, 'fonts/SpaceGrotesk-Regular.ttf')}@400`, '--font', `Space Grotesk=${path.join(dir, 'fonts/SpaceGrotesk-Medium.ttf')}@500`, '--out', fdir], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        const fout = `${ff.stdout || ''}${ff.stderr || ''}`;
        const fl = fs.existsSync(fdir) ? JSON.parse(fs.readFileSync(path.join(fdir, 'look.json'), 'utf8')) : null;
        const sf = fl?.material.faces.find((f) => f.family.value === 'Space Grotesk');
        check(ff.status === 0 && sf && sf.standIn.value === false && !sf.standsFor && sf.weights.every((w) => /\.ttf$/i.test(w.file.value) && fs.existsSync(path.join(fdir, w.file.value))) && fl.material.stacks.display.value.startsWith('"Space Grotesk"') && !/^Stand-in: Space Grotesk /m.test(fout) && /^Stand-in: Source Serif 4 /m.test(fout), '--font replaces a PDF stand-in with their file (proven with Lumaquill)', fout.split('\n').filter((l) => /Stand-in/.test(l)).join(' | '));
        const pics = filesUnder(path.join(a, 'theirs')).filter((f) => f.endsWith('.png'));
        check(pics.length === 7 && pics.includes('page-1.png') && pics.includes('page-7.png'), 'PDF pages written to theirs/', `got ${pics.length}`);
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
// A dark-theme PowerPoint (a mutation of Hadrevin, not a seventh company) passes check at once, with and without font files.
{
  const hadDir = path.join(SAMPLES, 'hadrevin');
  const hadPptx = path.join(hadDir, 'hadrevin-template.pptx');
  const hadPages = path.join(hadDir, 'pages.pdf');
  if (fs.existsSync(hadPptx)) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-read-dark-'));
    const check = (ok, item, detail = '') => { if (ok) { console.log(`  match ${item}`); totalMatch++; } else { console.log(`  MISMATCH ${item}${detail ? ` (${detail})` : ''}`); totalMismatch++; } };
    try {
      const { entries, names } = readZip(fs.readFileSync(hadPptx));
      const list = names.map((n) => {
        let data = entries.get(n);
        if (n === 'ppt/theme/theme1.xml') {
          const text = data.toString('utf8')
            .replace(/(<a:dk1><a:srgbClr val=")[0-9A-Fa-f]{6}(")/, '$1FFFFFF$2')
            .replace(/(<a:lt1><a:srgbClr val=")[0-9A-Fa-f]{6}(")/, '$110141C$2')
            .replace(/(<a:accent1><a:srgbClr val=")[0-9A-Fa-f]{6}(")/, '$1FFB020$2');
          data = Buffer.from(text, 'utf8');
        }
        return [n, data];
      });
      const darkFile = path.join(tmp, 'dark-theme.pptx');
      fs.writeFileSync(darkFile, writeZip(list));
      const dark = path.join(tmp, 'dark');
      const runDark = (out, extra = []) => spawnSync(process.execPath, [CLI, 'template', 'read', darkFile, '--out', out, '--pages', hadPages, ...extra], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      const r = runDark(dark);
      const c = checkLook(dark);
      check(r.status === 0 && c.ok, 'dark-theme PowerPoint read passes template check at once (no font files)', c.out.trim().split('\n').slice(0, 3).join(' | '));
      const dl = r.status === 0 ? JSON.parse(fs.readFileSync(path.join(dark, 'look.json'), 'utf8')) : null;
      const hv = (name) => typeof name === 'string' && name.startsWith('#') ? name : dl?.material?.colors?.[name]?.value;
      const pairs = dl?.material?.textPairs ?? {};
      for (const k of ['cover', 'dark']) {
        const fp = pairs[k]?.footer;
        const cr = fp ? contrastRatio(hv(fp.color.value) || '', hv(fp.ground.value) || '') : null;
        check(fp && fp.color.from === 'read' && cr !== null && cr >= 4.5 - 1e-9, `dark theme ${k} footer pair takes the file's tx1 colour and holds on its ground`, JSON.stringify([fp, cr]));
      }
      const ps = dl?.frame?.kinds?.content?.pageStyle;
      const pc = ps ? contrastRatio(hv(ps.color.value) || '', hv(dl.frame.kinds.content.ground.value) || '') : null;
      check(ps && ps.color.from === 'read' && pc !== null && pc >= 4.5 - 1e-9, 'dark theme page number takes the colour the file draws and holds on its ground', JSON.stringify([ps, pc]));
      check(/^note look\.json: textPairs\.section\.footer: 1\.91:1 \(#898989 on accent; a read pair; a person decides\)/m.test(c.out), 'a read pair that is only weak stays a note (R3) in the dark theme', c.out.split('\n').filter((l) => /textPairs/.test(l)).join(' | '));
      const specs = fontArgsFor(hadDir, darkFile, 'pptx');
      const df = path.join(tmp, 'dark-fonts');
      const rf = runDark(df, specs);
      const cf = checkLook(df);
      check(specs.length > 0 && rf.status === 0 && cf.ok, 'dark-theme PowerPoint read with font files passes template check at once', cf.out.trim().split('\n').slice(0, 3).join(' | '));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
}
// A gradient that cannot be read is named in a note and left out.
{
  const eskPptx = path.join(SAMPLES, 'eskerlune', 'eskerlune-template.pptx');
  if (fs.existsSync(eskPptx)) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-read-grad-'));
    const check = (ok, item, detail = '') => { if (ok) { console.log(`  match ${item}`); totalMatch++; } else { console.log(`  MISMATCH ${item}${detail ? ` (${detail})` : ''}`); totalMismatch++; } };
    try {
      const { entries, names } = readZip(fs.readFileSync(eskPptx));
      let replaced = false;
      const list = names.map((n) => {
        let data = entries.get(n);
        if (/^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(n)) {
          const text = data.toString('utf8');
          if (text.includes('<a:lin ang="5400000" scaled="0"/>')) {
            data = Buffer.from(text.replace('<a:lin ang="5400000" scaled="0"/>', '<a:path path="circle"/>'), 'utf8');
            replaced = true;
          }
        }
        return [n, data];
      });
      const bad = path.join(tmp, 'bad-gradient.pptx');
      fs.writeFileSync(bad, writeZip(list));
      const outDir = path.join(tmp, 'look');
      const r = spawnSync(process.execPath, [CLI, 'template', 'read', bad, '--out', outDir], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      const out = `${r.stdout || ''}${r.stderr || ''}`;
      const l = r.status === 0 ? JSON.parse(fs.readFileSync(path.join(outDir, 'look.json'), 'utf8')) : null;
      const grads = ['section', 'dark', 'cover', 'content'].flatMap((k) => (l?.frame?.kinds?.[k]?.shapes ?? []).filter((sh) => sh.gradient));
      check(replaced && r.status === 0 && /^note gradient: a gradient fill that could not be read is not drawn\./m.test(out) && grads.length === 0, 'a gradient that cannot be read is named in a note and left out', out.split('\n').filter((x) => /gradient/i.test(x)).join(' | '));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
}
// Lumaquill's logo files given with --logo: any input takes a given SVG or PNG; every file is byte-identical between runs.
const logoDir = path.join(SAMPLES, 'lumaquill');
const logoPdf = path.join(logoDir, 'lumaquill-brand-guidelines.pdf');
if (fs.existsSync(logoPdf) && fs.existsSync(path.join(logoDir, 'facts.md'))) {
  for (const logoName of ['logo.svg', 'logo-light.png']) {
    const logoFile = path.join(logoDir, logoName);
    if (!fs.existsSync(logoFile)) continue;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-read-logo-'));
    const a = path.join(tmp, 'a'), b = path.join(tmp, 'b');
    try {
      const run = (out) => spawnSync(process.execPath, [CLI, 'template', 'read', logoPdf, '--slides', '6', '--logo', logoFile, '--out', out], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      const ra = run(a), rb = run(b);
      console.log(`lumaquill --logo ${logoName}: [pdf]`);
      if (ra.status !== 0 || rb.status !== 0) {
        console.log('  DIFF read failed');
        if (ra.stderr) console.log(ra.stderr.trim().split('\n').slice(0, 2).join('\n'));
        totalDiff++;
        continue;
      }
      const fa = filesUnder(a), fb = filesUnder(b);
      const diffs = [];
      for (const f of new Set([...fa, ...fb])) {
        if (!fa.includes(f) || !fb.includes(f)) { diffs.push(f); continue; }
        if (/^theirs\/.*\.png$/.test(f)) continue;
        if (!fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f)))) diffs.push(f);
      }
      if (diffs.length) { for (const f of diffs) console.log(`  DIFF ${f}`); totalDiff++; }
      else { console.log('  same'); totalSame++; }
      const look = JSON.parse(fs.readFileSync(path.join(a, 'look.json'), 'utf8'));
      const out = `${ra.stdout || ''}${ra.stderr || ''}`;
      const check = (ok, item, detail = '') => {
        if (ok) { console.log(`  match ${item}`); totalMatch++; }
        else { console.log(`  MISMATCH ${item}${detail ? ` (${detail})` : ''}`); totalMismatch++; }
      };
      const light = look.material?.logos?.light, dark = look.material?.logos?.dark;
      check(light?.from === 'given' && dark?.from === 'given', 'given logo files are recorded with from: given');
      check(light?.value?.kind === 'img' && dark?.value?.kind === 'img' && fs.existsSync(path.join(a, light.value.file)), 'given logo is copied into the look folder');
      check(Boolean(light?.value?.file) && fs.readFileSync(path.join(a, light.value.file)).equals(fs.readFileSync(logoFile)), 'given logo bytes are copied unchanged');
      for (const kindName of [...KINDS, 'closing']) {
        const k = look.frame.kinds[kindName];
        const isContentPlace = kindName === 'content' || kindName === 'section' || kindName === 'dark';
        if (isContentPlace) check(k.logos?.length === 1 && k.logos[0].box?.[0] > 720 && k.logos[0].box?.[1] > 700 && k.logos[0].from === 'measured', `given logo keeps the measured slide place bottom right on ${kindName}`, JSON.stringify(k.logos));
        else check(k.logos?.length === 1 && k.logos[0].box?.[0] < 200 && k.logos[0].box?.[1] < 200 && k.logos[0].from === 'measured', `given logo keeps the measured slide place top left on ${kindName}`, JSON.stringify(k.logos));
      }
      check(/Logo: given \(pictures\//.test(out), 'read says the logo is given');
      const pass = checkLook(a);
      check(pass.ok, 'given logo look passes template check at once', pass.out.trim().split('\n').slice(0, 2).join(' | '));
      // Without --slides the document rule still places a given logo at the right end of the title line on content.
      const plain = path.join(tmp, 'plain');
      const rp2 = spawnSync(process.execPath, [CLI, 'template', 'read', logoPdf, '--logo', logoFile, '--out', plain], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      const lp = rp2.status === 0 ? JSON.parse(fs.readFileSync(path.join(plain, 'look.json'), 'utf8')) : null;
      const lc = lp?.frame?.kinds?.content, cv = lp?.frame?.kinds?.cover;
      check(rp2.status === 0 && lc?.logos?.[0]?.box && lc.logos[0].box[0] + lc.logos[0].box[2] === lc.body.box[0] + lc.body.box[2] && lc.logos[0].box[1] === lc.title.box[1] && cv?.logos?.[0]?.box?.[0] === lc?.body?.box?.[0], 'PDF read without --slides keeps the given logo at the right end of the title line on content and the frame left edge on the cover', JSON.stringify({ content: lc?.logos?.[0]?.box, cover: cv?.logos?.[0]?.box }));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
  // Lumaquill's logo SVG carries outlines, no live text; an SVG with text is refused with the reason and what to do.
  {
    const svgText = fs.existsSync(path.join(logoDir, 'logo.svg')) ? fs.readFileSync(path.join(logoDir, 'logo.svg'), 'utf8') : '';
    if (svgText) {
      if (!/<\s*text\b/i.test(svgText)) { console.log('  match lumaquill logo SVG is outlined with no text element'); totalMatch++; }
      else { console.log('  MISMATCH lumaquill logo SVG holds a text element'); totalMismatch++; }
    }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-read-logo2-'));
    try {
      const bad = path.join(tmp, 'text-logo.svg');
      fs.writeFileSync(bad, '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"><text x="4" y="28" font-size="24">Luma</text></svg>', 'utf8');
      const outDir = path.join(tmp, 'bad');
      const r = spawnSync(process.execPath, [CLI, 'template', 'read', logoPdf, '--logo', bad, '--out', outDir], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
      const out = `${r.stdout || ''}${r.stderr || ''}`;
      const ok = r.status !== 0 && /does not have the face/.test(out) && /outline the words as paths/.test(out) && !fs.existsSync(path.join(outDir, 'look.json'));
      console.log(`${ok ? '  match' : '  MISMATCH'} an SVG logo with text is refused, naming the face and the way out${ok ? '' : ' (' + out.trim().split('\n')[0] + ')'}`);
      if (ok) totalMatch++; else totalMismatch++;
      const a = path.join(tmp, 'a'), b = path.join(tmp, 'b');
      const run = (outp) => spawnSync(process.execPath, [CLI, 'template', 'read', logoPdf, '--logo', path.join(logoDir, 'logo.svg'), '--logo', path.join(logoDir, 'logo-light.svg'), '--out', outp], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      const ra = run(a), rb = run(b);
      const look = ra.status === 0 ? JSON.parse(fs.readFileSync(path.join(a, 'look.json'), 'utf8')) : null;
      const light = look?.material?.logos?.light, dark = look?.material?.logos?.dark;
      const twoOk = Boolean(look && ra.status === 0 && rb.status === 0 && light?.value?.file !== dark?.value?.file
        && fs.readFileSync(path.join(a, light.value.file)).equals(fs.readFileSync(path.join(logoDir, 'logo.svg')))
        && fs.readFileSync(path.join(a, dark.value.file)).equals(fs.readFileSync(path.join(logoDir, 'logo-light.svg'))));
      console.log(`${twoOk ? '  match' : '  MISMATCH'} --logo given twice keeps both variants in the look`);
      if (twoOk) totalMatch++; else totalMismatch++;
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
}
// A layout renamed "Agenda" is not a closing layout (whole words only); the closing page stays the last slide's Goodbye layout.
function writeZip(entries) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const nm = Buffer.from(name, 'utf8');
    const crc = zlib.crc32(data) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 6); local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10); local.writeUInt16LE(0, 12); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nm.length, 26); local.writeUInt16LE(0, 28);
    parts.push(local, nm, data);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0, 8); cen.writeUInt16LE(0, 10);
    cen.writeUInt16LE(0, 12); cen.writeUInt16LE(0, 14); cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nm.length, 28); cen.writeUInt16LE(0, 30); cen.writeUInt16LE(0, 32); cen.writeUInt16LE(0, 34);
    cen.writeUInt16LE(0, 36); cen.writeUInt32LE(0, 38); cen.writeUInt32LE(offset, 42);
    central.push(cen, nm);
    offset += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
  return Buffer.concat([...parts, cd, end]);
}
{
  const brimmelPptx = path.join(SAMPLES, 'brimmel', 'brimmel-template.pptx');
  if (fs.existsSync(brimmelPptx)) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-read-agenda-'));
    try {
      const { entries, names } = readZip(fs.readFileSync(brimmelPptx));
      const list = names.map((n) => {
        let data = entries.get(n);
        if (/^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(n)) {
          const text = data.toString('utf8');
          if (/name="Two up"/.test(text)) data = Buffer.from(text.replace(/name="Two up"/, 'name="Agenda"'), 'utf8');
        }
        return [n, data];
      });
      const pptx = path.join(tmp, 'agenda.pptx');
      fs.writeFileSync(pptx, writeZip(list));
      const outDir = path.join(tmp, 'look');
      const r = spawnSync(process.execPath, [CLI, 'template', 'read', pptx, '--out', outDir], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      const look = r.status === 0 ? JSON.parse(fs.readFileSync(path.join(outDir, 'look.json'), 'utf8')) : null;
      const cl = look?.frame?.kinds?.closing;
      const ok = Boolean(look && cl && cl.ground?.value === 'accent' && (cl.shapes ?? []).length === 3 && !/Closing page from Agenda/i.test(r.stdout || ''));
      console.log(`${ok ? '  match' : '  MISMATCH'} an Agenda layout is not read as a closing page (whole words only; the closing page stays Goodbye)`);
      if (ok) totalMatch++; else totalMismatch++;
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
}
{
  const brimmelPptx = path.join(SAMPLES, 'brimmel', 'brimmel-template.pptx');
  if (fs.existsSync(brimmelPptx)) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-read-closing-names-'));
    const check = (cond, label) => { console.log(`  ${cond ? 'match' : 'MISMATCH'} ${label}`); if (cond) totalMatch++; else totalMismatch++; };
    try {
      const { entries, names } = readZip(fs.readFileSync(brimmelPptx));
      let readSeq = 0;
      const readWith = (label, mutate) => {
        const dir = path.join(tmp, `${++readSeq}-${label.replace(/[^A-Za-z0-9_-]/g, '_')}`);
        fs.mkdirSync(dir, { recursive: true });
        const pptx = path.join(dir, 't.pptx'), outDir = path.join(dir, 'look');
        const list = names.map((n) => {
          let data = entries.get(n);
          if (/^ppt\/slideLayouts\/slideLayout8\.xml$/.test(n)) data = mutate(n, data);
          return [n, data];
        });
        fs.writeFileSync(pptx, writeZip(list));
        const r = spawnSync(process.execPath, [CLI, 'template', 'read', pptx, '--out', outDir], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        const out = `${r.stdout || ''}${r.stderr || ''}`;
        const look = r.status === 0 && fs.existsSync(path.join(outDir, 'look.json')) ? JSON.parse(fs.readFileSync(path.join(outDir, 'look.json'), 'utf8')) : null;
        return { out, look, derived: /no closing layout/.test(out), closing: Boolean(look?.frame?.kinds?.closing) };
      };
      const rename = (name, type) => (n, data) => {
        let text = data.toString('utf8').replace('<p:cSld name="Goodbye">', `<p:cSld name="${name}">`);
        if (type !== undefined) text = text.replace(/<p:sldLayout\b[^>]*>/, (tag) => /type="[^"]*"/.test(tag) ? tag.replace(/type="[^"]*"/, `type="${type}"`) : tag.replace('<p:sldLayout', `<p:sldLayout type="${type}"`));
        return Buffer.from(text, 'utf8');
      };
      for (const name of ['团队感谢名单', '结束', '问答', '提问', '1_结束', '结束页', '1_Closing', 'End_Slide', 'Closing slide', 'Thank you', 'Back cover', 'Goodbye']) {
        const r = readWith('pos-' + name, rename(name));
        check(r.closing && !r.derived, `closing name "${name}" means a closing layout`);
      }
      for (const name of ['问题分析', '项目结束时间', '问题', 'Year end results', 'Questions for the board', 'End users']) {
        const r = readWith('neg-' + name, rename(name));
        check(r.closing && r.derived, `closing name "${name}" is not a closing layout (closes on the cover's frame)`);
      }
      {
        const r = readWith('type-closing', rename('Custom layout', 'closing'));
        check(r.closing && !r.derived, 'a layout whose type says closing counts whatever its name is');
      }
      {
        const noBody = (n, data) => {
          const s = data.toString('utf8').replace('<p:cSld name="Goodbye">', '<p:cSld name="Plain end">').replace(/<p:sp>(?:(?!<\/p:sp>).)*?<p:ph type="body" idx="1"\/>[\s\S]*?<\/p:sp>/, '');
          return Buffer.from(s, 'utf8');
        };
        const r = readWith('fallback-unique-empty', noBody);
        check(r.closing && !r.derived, 'last layout with no other slide using it and no place for body text is the closing page');
      }
      {
        const r = readWith('fallback-unique-body', rename('Plain end'));
        check(r.closing && r.derived, 'last layout with a place for body text closes on the cover frame');
      }
      {
        const shared = (n, data) => n === 'ppt/slides/_rels/slide6.xml.rels'
          ? Buffer.from(data.toString('utf8').replace('slideLayout8.xml', 'slideLayout1.xml'), 'utf8')
          : n === 'ppt/slideLayouts/slideLayout8.xml' ? rename('Plain end')(n, data) : data;
        const r = readWith('fallback-shared', shared);
        check(r.closing && r.derived, 'last layout used by another slide is not the closing page');
      }
      {
        // A plain text box in the footer band stays as frame; body words away from the logo and footer go.
        const spBox = (id, name, x, y, cx, cy, inner) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p>${inner}</a:p></p:txBody></p:sp>`;
        const sp = (id, name, y, text) => spBox(id, name, 3352830, y, 5486400, 310896, `<a:r><a:rPr lang="en-GB" sz="1200"/><a:t>${text}</a:t></a:r>`);
        const fieldSp = (id, name, y, type, text) => spBox(id, name, 3352830, y, 5486400, 310896, `<a:fld id="{11111111-2222-3333-4444-5555555555${String(id).padStart(2, '0')}}" type="${type}"><a:rPr lang="en-GB" sz="1200"/><a:t>${text}</a:t></a:fld>`);
        const dir = path.join(tmp, 'footer-text'); fs.mkdirSync(dir, { recursive: true });
        const pptx = path.join(dir, 't.pptx'), outDir = path.join(dir, 'look');
        const list = names.map((n) => {
          let data = entries.get(n);
          if (n === 'ppt/slideMasters/slideMaster1.xml') {
            const xml = data.toString('utf8').replace('</p:spTree>', sp(99, 'Footer text', 6150000, 'Brimmel Foods - Strictly confidential')
              + sp(100, 'Body words', 3000000, 'Body words that must go')
              + spBox(101, 'Reaching box', 7000000, 2200000, 4200000, 4500000, '<a:r><a:rPr lang="en-GB" sz="1200"/><a:t>Reaching the band by its bottom</a:t></a:r>')
              + fieldSp(102, 'Slide number field', 6150000, 'slidenum', '\u2039#\u203a')
              + fieldSp(103, 'Date field', 6150000, 'datetime1', '14/03/2019')
              + '</p:spTree>');
            data = Buffer.from(xml, 'utf8');
          }
          return [n, data];
        });
        fs.writeFileSync(pptx, writeZip(list));
        const r = spawnSync(process.execPath, [CLI, 'template', 'read', pptx, '--out', outDir], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        const look = r.status === 0 ? JSON.parse(fs.readFileSync(path.join(outDir, 'look.json'), 'utf8')) : null;
        const fixed = look?.frame?.kinds?.content?.fixed ?? [];
        check(fixed.some((f) => /Brimmel Foods - Strictly confidential/.test(f.text.value)), 'a plain text box in the footer band stays as frame');
        check(!fixed.some((f) => /Body words that must go/.test(f.text.value)), 'body words away from the logo and footer still go');
        check(!fixed.some((f) => /Reaching the band by its bottom/.test(f.text.value)), 'a text box whose bottom merely reaches the footer band does not stay as frame');
        check(!fixed.some((f) => /\u2039#\u203a/.test(f.text.value)), 'a slide-number field box is never words in the frame');
        check(!fixed.some((f) => /14\/03\/2019/.test(f.text.value)), 'a date field box is never words in the frame');
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
}
// Slides shown inside a PDF's pages: --slides names them, --slides none answers no, an unanswered question stays in the look and is printed.
function simplePdf(content, extraObjs = [], extraRes = '') {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 5 0 R >>' + extraRes + ' >> /Contents 4 0 R >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...extraObjs,
  ];
  let out = '%PDF-1.4\n'; const offs = [0];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
{
  const lumDir = path.join(SAMPLES, 'lumaquill'), lumPdf = path.join(lumDir, 'lumaquill-brand-guidelines.pdf');
  if (fs.existsSync(lumPdf)) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-read-slides-'));
    const run = (args) => spawnSync(process.execPath, [CLI, 'template', 'read', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const lookOf = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'look.json'), 'utf8'));
    const check = (ok, item, detail = '') => { if (ok) { console.log(`  match ${item}`); totalMatch++; } else { console.log(`  MISMATCH ${item}${detail ? ` (${detail})` : ''}`); totalMismatch++; } };
    try {
      console.log('lumaquill without --slides, and with --slides none');
      const q = path.join(tmp, 'q');
      const rq = run([lumPdf, '--out', q]);
      const lq = rq.status === 0 ? lookOf(q) : null;
      const expectedLine = 'note theirs/page-6.png: 3 panels in the shape of a slide. If these are their slides, read the file again with --slides 6; if not, with --slides none.';
      check(rq.status === 0 && (rq.stdout || '').includes(expectedLine), 'without --slides it prints the open question line');
      check(lq?.frame?.slides?.answer === '' && lq.frame.slides.questions?.some((x) => x.page === 6 && x.count === 3), 'the open question is written into the look (page, count)', JSON.stringify(lq?.frame?.slides));
      const qa = path.join(tmp, 'qa'); fs.cpSync(q, qa, { recursive: true });
      const rc = spawnSync(process.execPath, [CLI, 'template', 'check', qa], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      check(rc.status === 0 && (rc.stdout || '').includes(expectedLine), 'template check prints the open question line', (rc.stdout || rc.stderr || '').trim().split('\n').slice(0, 3).join(' | '));
      spawnSync(process.execPath, [CLI, 'template', 'seal', qa, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z'], { encoding: 'utf8' });
      const proof = path.join(tmp, 'q-proof.html');
      const rp = spawnSync(process.execPath, [CLI, 'template', 'proof', qa, '--lang', 'en-US', '--out', proof], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      check(rp.status === 0 && fs.existsSync(proof) && fs.readFileSync(proof, 'utf8').includes('3 panels in the shape of a slide'), 'template proof prints the open question line', (rp.stdout || rp.stderr || '').trim().slice(0, 200));
      const ex = path.join(tmp, 'ex');
      spawnSync(process.execPath, [CLI, 'example', 'talk', '--lang', 'en-US', '--out', ex], { encoding: 'utf8' });
      const rb = spawnSync(process.execPath, [CLI, 'deck', 'build', path.join(ex, 'slides.html'), '--doc', path.join(ex, 'article.md'), '--lang', 'en-US', '--template', qa, '--out', path.join(tmp, 'q-deck.html')], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      check(rb.status === 0 && (rb.stdout || '').includes(expectedLine), 'deck build prints the open question line', (rb.stdout || rb.stderr || '').trim().slice(0, 200));
      const n = path.join(tmp, 'none');
      const rn = run([lumPdf, '--slides', 'none', '--out', n]);
      const ln = rn.status === 0 ? lookOf(n) : null;
      check(rn.status === 0 && ln?.frame?.slides?.answer === 'none' && !(rn.stdout || '').includes('panels in the shape of a slide'), '--slides none answers no and prints no question', JSON.stringify(ln?.frame?.slides));
      const r5 = run([lumPdf, '--slides', '5', '--out', path.join(tmp, 'p5')]);
      check(r5.status !== 0 && `${r5.stdout || ''}${r5.stderr || ''}`.includes('page 5'), '--slides on a page with no slide-shaped panel is refused and names the page', (r5.stderr || r5.stdout || '').trim().slice(0, 160));
      const pp = path.join(SAMPLES, 'eskerlune', 'eskerlune-template.pptx');
      if (fs.existsSync(pp)) {
        const rx = run([pp, '--slides', '2', '--out', path.join(tmp, 'pp')]);
        check(rx.status !== 0 && /PowerPoint or Word/.test(`${rx.stdout || ''}${rx.stderr || ''}`), '--slides with a PowerPoint file is refused', (rx.stderr || rx.stdout || '').trim().slice(0, 160));
      }
      const one = path.join(tmp, 'one.pdf');
      fs.writeFileSync(one, simplePdf('q 0.043 0.122 0.118 rg 100 200 320 180 re f Q BT /F1 18 Tf 1 1 1 rg 120 360 Td (A slide) Tj ET'));
      const ro = run([one, '--out', path.join(tmp, 'one')]);
      const lo = ro.status === 0 ? lookOf(path.join(tmp, 'one')) : null;
      check(ro.status === 0 && !/panels in the shape of a slide/.test(ro.stdout || '') && !lo?.frame?.slides, 'one slide-shaped panel alone prints no question line');
      const pic = path.join(tmp, 'pic.pdf');
      fs.writeFileSync(pic, simplePdf('q 320 0 0 180 100 200 cm /Im1 Do Q', ['<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length 3 >>\nstream\n\x00\x00\x00\nendstream'], ' /XObject << /Im1 6 0 R >>'));
      const ri = run([pic, '--out', path.join(tmp, 'pic')]);
      check(ri.status === 0 && /page 1: a slide-shaped panel is a picture and cannot be measured; give the slide file/.test(ri.stdout || ''), 'a slide pasted as one picture is named, not guessed', (ri.stdout || ri.stderr || '').trim().split('\n').slice(-3).join(' | '));
      const rpi = run([pic, '--slides', '1', '--out', path.join(tmp, 'pic2')]);
      check(rpi.status !== 0 && /picture and cannot be measured/.test(`${rpi.stdout || ''}${rpi.stderr || ''}`), '--slides on a picture panel is refused and asks for the slide file', (rpi.stderr || rpi.stdout || '').trim().slice(0, 160));
      const rbad = run([lumPdf, '--slides', 'six', '--out', path.join(tmp, 'bad')]);
      check(rbad.status !== 0 && /--slides six/.test(`${rbad.stdout || ''}${rbad.stderr || ''}`), '--slides with a bad value is refused', (rbad.stderr || rbad.stdout || '').trim().slice(0, 160));
      const rfar = run([lumPdf, '--slides', '99', '--out', path.join(tmp, 'far')]);
      check(rfar.status !== 0 && /page 99/.test(`${rfar.stdout || ''}${rfar.stderr || ''}`) && /does not have/.test(`${rfar.stdout || ''}${rfar.stderr || ''}`), '--slides with a page the PDF does not have is refused and names the page', (rfar.stderr || rfar.stdout || '').trim().slice(0, 160));
      // A malformed frame.slides is refused by name, never a crash.
      const good = path.join(tmp, 'good');
      const rgood = run([lumPdf, '--slides', '6', '--out', good]);
      if (rgood.status === 0 && fs.existsSync(path.join(good, 'look.json'))) {
        const mutate = (label, fn, expect) => {
          const d = path.join(tmp, `mut-${label}`);
          fs.cpSync(good, d, { recursive: true });
          const lf = path.join(d, 'look.json');
          const look = JSON.parse(fs.readFileSync(lf, 'utf8'));
          fn(look.frame.slides);
          fs.writeFileSync(lf, JSON.stringify(look, null, 2) + '\n');
          const rc = spawnSync(process.execPath, [CLI, 'template', 'check', d], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
          const out = `${rc.stdout || ''}${rc.stderr || ''}`;
          check(rc.status !== 0 && !/TypeError/.test(out) && out.includes(expect), `template check refuses malformed frame.slides ${label} by name`, out.trim().split('\n').slice(0, 3).join(' | '));
        };
        mutate('question-null', (sl) => { sl.answer = ''; sl.questions = [null]; }, 'slides.questions');
        mutate('questions-object', (sl) => { sl.answer = ''; sl.questions = { length: 1 }; }, 'slides.questions');
        mutate('panel-no-page-pt', (sl) => { delete sl.panels[0].page_pt; }, 'slides.panels');
        mutate('panel-bad-page-pt', (sl) => { sl.panels[0].page_pt = [238.5, -1]; }, 'slides.panels');
      }
      // Sixteen colours in one PDF: no role answers for two colours, and a colour with no free role keeps its hex.
      {
        const cols = ['#E11D48','#F97316','#EAB308','#84CC16','#22C55E','#10B981','#14B8A6','#06B6D4','#0EA5E9','#3B82F6','#6366F1','#8B5CF6','#A855F7','#D946EF','#EC4899','#F43F5E'];
        const rgb = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4)).join(' ');
        const rects = cols.map((h, i) => `${rgb(h)} rg ${40 + (i % 4) * 90} ${300 - Math.floor(i / 4) * 60} 70 50 re f`).join('\n');
        const many = path.join(tmp, 'many.pdf');
        fs.writeFileSync(many, simplePdf(`${rects}\nBT /F1 24 Tf 0 0 0 rg 40 540 Td (Colour sample) Tj ET`));
        const rm = run([many, '--out', path.join(tmp, 'many')]);
        const lm = rm.status === 0 ? lookOf(path.join(tmp, 'many')) : null;
        const outM = rm.stdout || '';
        const roleHits = [...outM.matchAll(/^\s+(#[0-9A-F]{6}): area[^\n]*\(([a-z0-9-]+)\)/gm)].map((m) => m[2]);
        const measuredVals = Object.entries(lm?.material?.colors ?? {}).filter(([, v]) => v.from === 'measured').map(([, v]) => v.value.toUpperCase());
        check(rm.status === 0 && new Set(roleHits).size === roleHits.length, 'sixteen-colour PDF: no role answers for two colours', JSON.stringify(roleHits));
        check(new Set(measuredVals).size === measuredVals.length, 'sixteen-colour PDF: measured colour roles hold one colour each', JSON.stringify(measuredVals));
        check(roleHits.length < cols.length && cols.some((h) => !measuredVals.includes(h)), 'sixteen-colour PDF: a colour with no free role keeps its hex', JSON.stringify({ roles: roleHits.length, measured: measuredVals.length }));
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
}
console.log(`total: ${samples} samples, ${totalSame} same, ${totalDiff} DIFF, ${totalMatch} match, ${totalMismatch} MISMATCH`);
process.exitCode = totalDiff || totalMismatch || !samples ? 1 : 0;
