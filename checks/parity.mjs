// node checks/parity.mjs  The parity oracle: builds the 2.5.1 reference from commit a369df4 and runs the same commands
// with the new zz-deck, comparing every message, exit code and file written. Prints one line per comparison, same or
// DIFF <file or command>, and a total.
//
// Normalisations (each is only the listed difference, never a behaviour change):
// 1. Temp paths: each run's own absolute work root is replaced by <ROOT> in stdout and stderr, because the two runs
//    sit in different temp directories.
// 2. Docs: SKILL.md, article.md and figures.md are compared after the required command-name replacement
//    `python3 assemble.py` -> `npx zz-deck`, because the skill documents must name the new commands.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const REF_COMMIT = 'a369df4';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-parity-'));
const REF_TREE = path.join(TMP, 'ref');
const NEW_TREE = path.join(TMP, 'new');
let total = 0, diffs = 0;

function same(name, ok) {
  total++;
  if (!ok) diffs++;
  console.log(`${ok ? 'same' : 'DIFF'} ${name}`);
}

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' } });
  return { status: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function normalize(text) {
  let out = text;
  for (const root of new Set([ROOT_REF, ROOT_NEW, fs.realpathSync(ROOT_REF), fs.realpathSync(ROOT_NEW)])) out = out.split(root).join('<ROOT>');
  return out;
}

function compareResult(name, ref, now) {
  const a = `${ref.status}\n${normalize(ref.stdout)}\n${normalize(ref.stderr)}`;
  const b = `${now.status}\n${normalize(now.stdout)}\n${normalize(now.stderr)}`;
  same(name, a === b);
}

function filesIn(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? filesIn(p).map((f) => path.join(e.name, f)) : [e.name];
  }).sort();
}

function compareFile(name, a, b) {
  const ok = fs.existsSync(a) && fs.existsSync(b) && fs.readFileSync(a).equals(fs.readFileSync(b));
  same(name, ok);
}

function compareTree(label, refDir, newDir, skip = new Set()) {
  const a = filesIn(refDir).filter((f) => !skip.has(f)), b = filesIn(newDir).filter((f) => !skip.has(f));
  same(`${label} file list`, JSON.stringify(a) === JSON.stringify(b));
  for (const f of a) if (b.includes(f)) compareFile(`${label} ${f}`, path.join(refDir, f), path.join(newDir, f));
}

function extract(commit, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const tar = path.join(TMP, 'ref.tar');
  fs.writeFileSync(tar, execFileSync('git', ['archive', '--format=tar', commit], { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 }));
  execFileSync('tar', ['-xf', tar, '-C', dest]);
}

let ROOT_REF, ROOT_NEW, REF_PKG, NEW_PKG, NEW_BUILD;
try {
  ROOT_REF = path.join(TMP, 'ref');
  ROOT_NEW = path.join(TMP, 'new');
  extract(REF_COMMIT, REF_TREE);
  fs.mkdirSync(NEW_TREE, { recursive: true });
  // The reference builds with 2.5.1's own build and Python; the new package is built by its own workspace command.
  const rb = run(process.execPath, ['src/build.mjs'], REF_TREE);
  if (rb.status !== 0) throw new Error(`reference build failed: ${rb.stderr}`);
  const nb = run('npm', ['run', 'build', '--workspace', 'packages/deck'], ROOT);
  if (nb.status !== 0) throw new Error(`new package build failed: ${nb.stdout}\n${nb.stderr}`);
  REF_PKG = path.join(REF_TREE, 'out/zz-deck');
  NEW_PKG = path.join(ROOT, 'packages/deck');
  NEW_BUILD = [process.execPath, path.join(NEW_PKG, 'dist/cli.js')];
  const REF_CMD = ['python3', path.join(REF_PKG, 'assemble.py')];
  const samples = path.join(ROOT, 'checks/samples');

  // Package build: the assets the commands read, file for file.
  for (const f of ['deck-chassis.html', 'presets.json', 'deck-guidebook.html', 'agents/openai.yaml']) {
    compareFile(`package ${f}`, path.join(REF_PKG, f), path.join(NEW_PKG, 'payload', f));
  }
  for (const f of ['SKILL.md', 'article.md', 'figures.md']) {
    const fix = (p) => fs.readFileSync(p, 'utf8').replaceAll('python3 assemble.py', 'npx zz-deck');
    same(`package ${f}`, fix(path.join(REF_PKG, f)) === fix(path.join(NEW_PKG, 'payload', f)));
  }

  const refWork = path.join(ROOT_REF, 'work'), newWork = path.join(ROOT_NEW, 'work');
  fs.mkdirSync(refWork, { recursive: true }); fs.mkdirSync(newWork, { recursive: true });
  const pair = (rel) => [path.join(refWork, rel), path.join(newWork, rel)];
  function cmd(name, refArgs, newArgs, { refCwd = ROOT_REF, newCwd = ROOT_NEW } = {}) {
    const r = run(REF_CMD[0], [REF_CMD[1], ...refArgs], refCwd);
    const n = run(NEW_BUILD[0], [NEW_BUILD[1], ...newArgs], newCwd);
    compareResult(name, r, n);
  }

  const stories = ['talk', 'product'], langs = ['zh-CN', 'en-US'];
  for (const lang of langs) for (const story of stories) {
    const id = `${story}.${lang}`;
    const [wr, wn] = pair(id);
    const brandArgs = (W) => (story === 'product' ? ['--brand', path.join(W, 'brand.json')] : []);
    cmd(`${id} example`, ['example', story, '--lang', lang, '--out', wr], ['example', story, '--lang', lang, '--out', wn]);
    compareTree(`${id} example`, wr, wn);
    cmd(`${id} outline`, ['outline', path.join(wr, 'article.md')], ['outline', path.join(wn, 'article.md')]);
    cmd(`${id} draft`, ['draft', path.join(wr, 'article.md'), '--brief', path.join(wr, 'brief.md'), '--out', path.join(wr, 'drafted.html')],
      ['draft', path.join(wn, 'article.md'), '--brief', path.join(wn, 'brief.md'), '--out', path.join(wn, 'drafted.html')]);
    compareFile(`${id} drafted.html`, path.join(wr, 'drafted.html'), path.join(wn, 'drafted.html'));
    // A drafted slide still marked TO DO is refused.
    cmd(`${id} build refuses TO DO`, ['build', path.join(wr, 'drafted.html'), '--doc', path.join(wr, 'article.md'), '--lang', lang, '--out', path.join(wr, 'drafted-talk.html')],
      ['build', path.join(wn, 'drafted.html'), '--doc', path.join(wn, 'article.md'), '--lang', lang, '--out', path.join(wn, 'drafted-talk.html')]);
    // Build without, then with, the audience copy.
    cmd(`${id} build`, ['build', path.join(wr, 'slides.html'), '--doc', path.join(wr, 'article.md'), '--lang', lang, ...brandArgs(wr), '--out', path.join(wr, 'talk.html')],
      ['build', path.join(wn, 'slides.html'), '--doc', path.join(wn, 'article.md'), '--lang', lang, ...brandArgs(wn), '--out', path.join(wn, 'talk.html')]);
    compareFile(`${id} talk.html`, path.join(wr, 'talk.html'), path.join(wn, 'talk.html'));
    cmd(`${id} build with audience`, ['build', path.join(wr, 'slides.html'), '--doc', path.join(wr, 'article.md'), '--lang', lang, ...brandArgs(wr), '--out', path.join(wr, 'talk-audience.html'), '--audience-out', path.join(wr, 'share.html')],
      ['build', path.join(wn, 'slides.html'), '--doc', path.join(wn, 'article.md'), '--lang', lang, ...brandArgs(wn), '--out', path.join(wn, 'talk-audience.html'), '--audience-out', path.join(wn, 'share.html')]);
    compareFile(`${id} talk-audience.html`, path.join(wr, 'talk-audience.html'), path.join(wn, 'talk-audience.html'));
    compareFile(`${id} share.html`, path.join(wr, 'share.html'), path.join(wn, 'share.html'));
    cmd(`${id} check`, ['check', path.join(wr, 'talk.html')], ['check', path.join(wn, 'talk.html')]);
    cmd(`${id} check audience`, ['check', path.join(wr, 'share.html')], ['check', path.join(wn, 'share.html')]);
  }

  // A number changed in the document alone: build names it, check repeats it as a note.
  {
    const [wr, wn] = pair('changed');
    fs.cpSync(path.join(refWork, 'product.en-US'), wr, { recursive: true });
    fs.cpSync(path.join(newWork, 'product.en-US'), wn, { recursive: true });
    for (const w of [wr, wn]) {
      const f = path.join(w, 'article.md');
      fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/\b42\b/g, '37').replace(/\b26\b/g, '21'));
    }
    cmd('changed number build', ['build', path.join(wr, 'slides.html'), '--doc', path.join(wr, 'article.md'), '--lang', 'en-US', '--out', path.join(wr, 'changed.html')],
      ['build', path.join(wn, 'slides.html'), '--doc', path.join(wn, 'article.md'), '--lang', 'en-US', '--out', path.join(wn, 'changed.html')]);
    compareFile('changed number changed.html', path.join(wr, 'changed.html'), path.join(wn, 'changed.html'));
    cmd('changed number check', ['check', path.join(wr, 'changed.html')], ['check', path.join(wn, 'changed.html')]);
  }

  // Build refuses a link to a heading that does not exist.
  {
    const link = '<section class="slide" data-slide-id="a" data-chapter="A" aria-label="A"><header class="head"><h2>A</h2></header><div class="stage"><div class="copy"><p>One.</p></div></div><p class="source">Source: <a href="#/doc/no-such-heading">Nowhere</a></p></section>\n';
    const lr = path.join(ROOT_REF, 'link.html'), ln = path.join(ROOT_NEW, 'link.html');
    fs.writeFileSync(lr, link); fs.writeFileSync(ln, link);
    cmd('refusal missing heading', ['build', lr, '--doc', path.join(refWork, 'talk.en-US/article.md'), '--lang', 'en-US', '--out', path.join(ROOT_REF, 'link-out.html')],
      ['build', ln, '--doc', path.join(newWork, 'talk.en-US/article.md'), '--lang', 'en-US', '--out', path.join(ROOT_NEW, 'link-out.html')]);
  }

  // start, then draft refuses an empty brief.
  {
    const sr = path.join(ROOT_REF, 'new'), sn = path.join(ROOT_NEW, 'new');
    cmd('start', ['start', '--out', sr], ['start', '--out', sn]);
    compareFile('start brief.md', path.join(sr, 'brief.md'), path.join(sn, 'brief.md'));
    cmd('refusal empty brief', ['draft', path.join(refWork, 'talk.en-US/article.md'), '--brief', path.join(sr, 'brief.md'), '--out', path.join(sr, 'slides.html')],
      ['draft', path.join(newWork, 'talk.en-US/article.md'), '--brief', path.join(sn, 'brief.md'), '--out', path.join(sn, 'slides.html')]);
  }

  // list and show.
  cmd('list', ['list'], ['list']);
  cmd('list filter', ['list', 'measure'], ['list', 'measure']);
  cmd('show layout', ['show', 'finding'], ['show', 'finding']);
  cmd('show figure type', ['show', 'bars'], ['show', 'bars']);

  // gen.sh samples: Dockline (zh-CN), Dockline-EN, Memo, Big, SlidesOnly, Guidebook.
  {
    for (const lang of ['zh-CN', 'en-US']) for (const f of ['brand.json', 'dockline.svg']) {
      fs.copyFileSync(path.join(samples, 'dock', f), path.join(refWork, `product.${lang}`, f));
      fs.copyFileSync(path.join(samples, 'dock', f), path.join(newWork, `product.${lang}`, f));
    }
    const build = (lang, name) => {
      const rw = path.join(refWork, `product.${lang}`), nw = path.join(newWork, `product.${lang}`);
      cmd(`sample ${name}`, ['build', path.join(rw, 'slides.html'), '--doc', path.join(rw, 'article.md'), '--lang', lang, '--brand', path.join(rw, 'brand.json'), '--out', path.join(ROOT_REF, 'out', `${name}.html`)],
        ['build', path.join(nw, 'slides.html'), '--doc', path.join(nw, 'article.md'), '--lang', lang, '--brand', path.join(nw, 'brand.json'), '--out', path.join(ROOT_NEW, 'out', `${name}.html`)]);
      compareFile(`sample ${name}.html`, path.join(ROOT_REF, 'out', `${name}.html`), path.join(ROOT_NEW, 'out', `${name}.html`));
    };
    fs.mkdirSync(path.join(ROOT_REF, 'out'), { recursive: true }); fs.mkdirSync(path.join(ROOT_NEW, 'out'), { recursive: true });
    build('zh-CN', 'Dockline'); build('en-US', 'Dockline-EN');
    const plain = path.join(samples, 'plain.html');
    cmd('sample Memo', ['build', plain, '--lang', 'en-US', '--doc', path.join(samples, 'memo.md'), '--out', path.join(ROOT_REF, 'out', 'Memo.html')],
      ['build', plain, '--lang', 'en-US', '--doc', path.join(samples, 'memo.md'), '--out', path.join(ROOT_NEW, 'out', 'Memo.html')]);
    compareFile('sample Memo.html', path.join(ROOT_REF, 'out', 'Memo.html'), path.join(ROOT_NEW, 'out', 'Memo.html'));
    cmd('sample Big', ['build', plain, '--title', 'Handbook', '--lang', 'en-US', '--doc', path.join(samples, 'big.md'), '--out', path.join(ROOT_REF, 'out', 'Big.html')],
      ['build', plain, '--title', 'Handbook', '--lang', 'en-US', '--doc', path.join(samples, 'big.md'), '--out', path.join(ROOT_NEW, 'out', 'Big.html')]);
    compareFile('sample Big.html', path.join(ROOT_REF, 'out', 'Big.html'), path.join(ROOT_NEW, 'out', 'Big.html'));
    cmd('sample SlidesOnly', ['build', plain, '--lang', 'en-US', '--out', path.join(ROOT_REF, 'out', 'SlidesOnly.html')],
      ['build', plain, '--lang', 'en-US', '--out', path.join(ROOT_NEW, 'out', 'SlidesOnly.html')]);
    compareFile('sample SlidesOnly.html', path.join(ROOT_REF, 'out', 'SlidesOnly.html'), path.join(ROOT_NEW, 'out', 'SlidesOnly.html'));
    compareFile('sample Guidebook.html', path.join(REF_PKG, 'deck-guidebook.html'), path.join(NEW_PKG, 'payload', 'deck-guidebook.html'));
  }
  console.log(`total: ${total} comparisons, ${total - diffs} same, ${diffs} DIFF`);
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}
process.exit(diffs ? 1 : 0);
