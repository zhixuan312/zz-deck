import { useEmptyDeckHome } from './deck-home.mjs';
useEmptyDeckHome();
// Every leaf of a look.json, one at a time, takes a hostile string: template check refuses it, or the built deck
// holds no part of the string outside a text node. Proves the one-writer rule for every value that can reach output.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { templateReport } from '../packages/deck/dist/template/check.js';
import { frameHash } from '../packages/deck/dist/template/load.js';

const ROOT = process.cwd();
const CLI = path.join(ROOT, 'packages/deck/dist/cli.js');
const [src, slides, doc] = process.argv.slice(2);
if (!src || !slides) { console.error('usage: node checks/hostile-look.mjs <template> <slides.html> [article.md]'); process.exit(2); }
const HOSTILE = 'ZZHOSTILE1px),red 0)}</style><script>window.ZZPROBE=1</script><style>a{b:calc(1px';
const TOKEN = 'ZZHOSTILE';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-hostile-look-'));
const dir = path.join(tmp, 'look');
fs.cpSync(src, dir, { recursive: true });
const lookPath = path.join(dir, 'look.json');
const untouched = templateReport(dir);
if (untouched.issues.length) {
  console.error(`the untouched look fails template check: ${untouched.issues.length} issue(s), first ${untouched.issues[0].item}: ${untouched.issues[0].message}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(1);
}
const base = JSON.parse(fs.readFileSync(lookPath, 'utf8'));
const leaves = [];
function walk(v, p) {
  if (Array.isArray(v)) { v.forEach((x, i) => walk(x, [...p, i])); return; }
  if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(x, [...p, k]); return; }
  leaves.push(p);
}
walk(base, []);
function setPath(obj, p, val) { let o = obj; for (let i = 0; i < p.length - 1; i++) o = o[p[i]]; o[p[p.length - 1]] = val; }
function leaks(html) {
  const bad = [];
  for (const m of html.matchAll(/<(style|script)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    if (m[2].includes(TOKEN) || m[2].includes('ZZPROBE')) bad.push(`inside <${m[1]}>`);
  }
  const rest = html.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  for (const m of rest.matchAll(/<[^>]*>/g)) if (m[0].includes(TOKEN) || m[0].includes('ZZPROBE')) bad.push(`inside a tag: ${m[0].slice(0, 70)}`);
  return bad;
}
let refused = 0, built = 0;
const leaked = [];
for (const p of leaves) {
  const cur = JSON.parse(JSON.stringify(base));
  setPath(cur, p, HOSTILE);
  if (p[0] !== 'source') cur.source = { ...cur.source, frameHash: cur.frame ? frameHash(cur.frame) : null, fingerprint: {}, sealed: { by: '', at: '' } };
  fs.writeFileSync(lookPath, JSON.stringify(cur, null, 2) + '\n');
  const { issues } = templateReport(dir);
  if (issues.length) { refused++; continue; }
  const out = path.join(tmp, 'out.html');
  const args = [CLI, 'deck', 'build', slides, '--lang', 'en-US', '--template', dir, '--out', out];
  if (doc) args.push('--doc', doc);
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 || !fs.existsSync(out)) { refused++; continue; }
  const bad = leaks(fs.readFileSync(out, 'utf8'));
  if (bad.length) leaked.push({ path: p.join('.'), bad });
  else built++;
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`hostile look: ${leaves.length} leaves, ${refused} refused, ${built} built with no hostile part outside a text node, ${leaked.length} leaked`);
for (const l of leaked.slice(0, 20)) console.log(`  LEAK ${l.path}: ${l.bad.slice(0, 2).join('; ')}`);
process.exitCode = leaked.length ? 1 : 0;
