// template read: each company's PPTX is read twice; every file except theirs/*.png is byte-identical,
// and the read values match facts.md: every theme colour and slot, every face, and the title and body boxes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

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

function boxMatches(box, boxes) {
  for (const b of boxes) if (box.every((v, i) => Math.abs(v - b[i]) <= 1.0001)) return true;
  return false;
}

const dirs = fs.existsSync(SAMPLES)
  ? fs.readdirSync(SAMPLES, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(SAMPLES, e.name)).sort()
  : [];
let totalSame = 0, totalDiff = 0, totalMatch = 0, totalMismatch = 0, samples = 0;
for (const dir of dirs) {
  const id = path.basename(dir);
  const pptx = fs.readdirSync(dir).filter((f) => /\.pptx?$/i.test(f) || /\.potx$/i.test(f)).sort()[0];
  if (!pptx) continue;
  samples++;
  const pages = fs.existsSync(path.join(dir, 'pages.pdf')) ? path.join(dir, 'pages.pdf') : undefined;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-read-check-'));
  const a = path.join(tmp, 'a'), b = path.join(tmp, 'b');
  try {
    const run = (out) => {
      const args = [CLI, 'template', 'read', path.join(dir, pptx), '--out', out];
      if (pages) args.push('--pages', pages);
      return spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    };
    const ra = run(a), rb = run(b);
    console.log(`${id}: ${pptx}${pages ? ' + pages.pdf' : ''}`);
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
    const facts = factsOf(fs.existsSync(factsPath) ? fs.readFileSync(factsPath, 'utf8') : '');
    const check = (ok, item, detail = '') => {
      if (ok) { console.log(`  match ${item}`); totalMatch++; }
      else { console.log(`  MISMATCH ${item}${detail ? ` (${detail})` : ''}`); totalMismatch++; }
    };
    for (const slot of SLOTS) {
      const expected = facts.slots[slot];
      const got = look.material?.theme?.slots?.[slot]?.value?.toUpperCase();
      if (expected) check(got === expected, `colour ${slot}`, `got ${got ?? 'none'}, facts ${expected}`);
    }
    if (id === 'brimmel') {
      const out = `${ra.stdout || ''}${ra.stderr || ''}`;
      check(/note textPairs\.cover\.body:/.test(out) && /note textPairs\.cover\.footer:/.test(out) && /note textPairs\.dark\.body:/.test(out) && /note textPairs\.dark\.footer:/.test(out) && !/note textPairs\.(cover|dark)\.title:/.test(out), 'read notes: a 60 px title at 3.43:1 is not noted, its body and footer are');
    }
    const factsText = fs.existsSync(factsPath) ? fs.readFileSync(factsPath, 'utf8') : '';
    for (const face of look.material?.faces ?? []) {
      const name = face.family.value;
      check(factsText.toLowerCase().includes(name.toLowerCase()), `face ${name}`, 'name not in facts.md');
    }
    for (const kind of KINDS) {
      const k = look.frame?.kinds?.[kind];
      if (!k) continue;
      if (facts.boxes.length) {
        check(boxMatches(k.title.box, facts.boxes), `${kind} title box`, `got [${k.title.box.join(', ')}]`);
        check(boxMatches(k.body.box, facts.boxes), `${kind} body box`, `got [${k.body.box.join(', ')}]`);
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
console.log(`total: ${samples} samples, ${totalSame} same, ${totalDiff} DIFF, ${totalMatch} match, ${totalMismatch} MISMATCH`);
process.exitCode = totalDiff || totalMismatch || !samples ? 1 : 0;
