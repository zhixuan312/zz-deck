// template proof: for each company sample, read its file, make the stand-in agent pass (font files or stand-ins,
// chosen items to colours of theirs that hold the standard, house line), seal and check it, then write a proof in both languages.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { applyAgentPass } from './agent-pass.mjs';

const ROOT = process.cwd();
const CLI = path.join(ROOT, 'packages/deck/dist/cli.js');
const SAMPLES = process.env.ZZ_SAMPLES_DIR ? path.resolve(process.env.ZZ_SAMPLES_DIR) : path.join(ROOT, 'checks/samples/companies');
const OUT = path.join(ROOT, 'out/proofs');

function cli(args, opts = {}) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.status !== 0) throw new Error(`zz-deck ${args.join(' ')} failed (${r.status}):\n${(r.stderr || r.stdout || '').trim()}`);
  return r.stdout ?? '';
}

function standIn(dir, companyDir) {
  applyAgentPass(dir, { companyDir, actualFonts: true });
}

const dirs = fs.existsSync(SAMPLES)
  ? fs.readdirSync(SAMPLES, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(SAMPLES, e.name)).sort()
  : [];
fs.mkdirSync(OUT, { recursive: true });
let n = 0;
for (const dir of dirs) {
  const id = path.basename(dir);
  const pptx = fs.readdirSync(dir).filter((f) => /\.pptx?$/i.test(f) || /\.potx$/i.test(f)).sort()[0];
  if (!pptx) continue;
  const pages = fs.existsSync(path.join(dir, 'pages.pdf')) ? path.join(dir, 'pages.pdf') : undefined;
  const dest = path.join(OUT, id), template = path.join(dest, 'template');
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  const args = ['template', 'read', path.join(dir, pptx), '--out', template];
  if (pages) args.push('--pages', pages);
  cli(args);
  standIn(template, dir);
  cli(['template', 'seal', template, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
  const checked = cli(['template', 'check', template]);
  if (!/passes check/.test(checked)) throw new Error(`${id}: template check did not pass`);
  for (const lang of ['en-US', 'zh-CN']) {
    const out = path.join(dest, `proof-${lang}.html`);
    cli(['template', 'proof', template, '--lang', lang, '--out', out]);
  }
  console.log(`${id}: proof-en-US.html proof-zh-CN.html in ${path.relative(ROOT, dest)}`);
  n++;
}
console.log(`total: ${n} proofs made`);
process.exitCode = n ? 0 : 1;
