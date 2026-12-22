// node checks/parity.mjs  The parity oracle: builds the 2.5.1 reference from commit a369df4 and runs the same commands
// with the new zz-deck, comparing every message, exit code and file written. Prints one line per comparison, same or
// DIFF <file or command>, and a total.
//
// Normalisations (each is only the listed difference, never a behaviour change):
// 1. Temp paths: each run's own absolute work root is replaced by <ROOT> in stdout and stderr, because the two runs
//    sit in different temp directories.
// 2. Docs wording and command spelling: SKILL.md, article.md and figures.md are compared after the required wording
//    updates: `python3 assemble.py` -> `npx zz-deck` everywhere; the new command vocabulary is canonicalised on both
//    sides (npx zz-deck deck start/old npx zz-deck start -> npx zz-deck <start>, and likewise outline, draft, build,
//    check; npx zz-deck layouts, list and show -> npx zz-deck <layouts>; bare `deck draft`/`draft` -> `<draft>` and
//    likewise; bare `layouts`, `layouts <name>`, `list` and `show` -> `<layouts>`); the old list filter clause
//    `, and `list measure` the ones that match a word.` is removed, since layouts has no filter; and in SKILL.md's
//    opening paragraph the now-false Python, folder and Node wording (`Run Python 3 from this folder.`, `outside it,`
//    and `, Node or external Python modules`) is replaced by the Node 22.18 and npx wording, because the package no
//    longer runs with Python or from a folder.
// 3. Next-step hints: in stdout and stderr of both runs, `python3 assemble.py` is replaced by `npx zz-deck`, and
//    `Use deck-chassis.html from the same package as assemble.py.` by `Use deck-chassis.html from the same package as
//    this command.`, because the package must name the new command. These exact strings only.
// 4. Command names in output: the new command names in stdout and stderr are mapped to the 2.5.1 ones: exactly
//    `npx zz-deck deck start` -> `npx zz-deck start`, and likewise outline, draft, build and check;
//    `npx zz-deck layouts` -> `npx zz-deck list` (the old show's failure hint names list), except the draft hint
//    `with npx zz-deck layouts.` -> `with show.`, because that old hint pointed at show. Nothing wider is replaced.
// 5. Version stamps: the reference (2.5.1) and the new package (3.0.0-dev, read from packages/deck/package.json) each
//    stamp their own version in three places parity compares: the chassis comment
//    `<!-- Offline presentation <version> · 1440 x 810 -->` (deck-chassis.html, deck-guidebook.html, every built deck),
//    the deck manifest `"version": "<version>"` (deck-guidebook.html, every built deck), and SKILL.md's
//    `Version <version>.`. Only those exact stamped strings are replaced, each with <VERSION>, never any other text.
// 6. Viewer files for WORDS: the viewer's own files that a build copies into the HTML (deck.js, door.js, remarks.js,
//    forms.js, figures.js and the CSS: deck.css, viewer.css, doc.css) are left out of the comparison, because the
//    WORDS task changes their words by design. In every built HTML file the one plain <style> block and the two plain
//    <script> blocks that hold those files become fixed placeholders in both runs; everything else in the file is
//    still compared, including the fonts style, the deck manifest and the slides.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const REF_COMMIT = 'a369df4';
const REF_VERSION = '2.5.1';
const NEW_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/deck/package.json'), 'utf8')).version;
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

// Normalisation 4, in output only: new command names -> the 2.5.1 ones. Exact strings only.
function outputCommandNames(text) {
  let out = text;
  for (const step of ['start', 'outline', 'draft', 'build', 'check']) {
    out = out.split(`npx zz-deck deck ${step}`).join(`npx zz-deck ${step}`);
  }
  return out.split('with npx zz-deck layouts.').join('with show.')
    .split('npx zz-deck layouts').join('npx zz-deck list');
}

function normalize(text) {
  let out = outputCommandNames(text
    .split('python3 assemble.py').join('npx zz-deck')
    .split('Use deck-chassis.html from the same package as assemble.py.').join('Use deck-chassis.html from the same package as this command.'));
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

function compareFile(name, a, b, transform) {
  const ok = fs.existsSync(a) && fs.existsSync(b)
    && (transform ? transform(fs.readFileSync(a, 'utf8')) === transform(fs.readFileSync(b, 'utf8'))
      : fs.readFileSync(a).equals(fs.readFileSync(b)));
  same(name, ok);
}

// Normalisation 5, only at the three exact stamped sites named in the header comment.
function versionStamps(text) {
  let out = text;
  for (const v of [REF_VERSION, NEW_VERSION]) {
    out = out.split(`<!-- Offline presentation ${v} · 1440 x 810 -->`).join('<!-- Offline presentation <VERSION> · 1440 x 810 -->')
      .split(`"version": "${v}"`).join('"version": "<VERSION>"')
      .split(`Version ${v}.`).join('Version <VERSION>.');
  }
  return out;
}

// Normalisation 6 (WORDS): leave the viewer's copied-in CSS and scripts out of the HTML comparison.
function withoutViewerFiles(text) {
  return text
    .replace(/<style>[\s\S]*?<\/style>/g, '<style><VIEWER-CSS></style>')
    .replace(/<script>[\s\S]*?<\/script>/g, '<script><VIEWER-JS></script>');
}

function builtPage(text) {
  return versionStamps(withoutViewerFiles(text));
}

function compareBuiltPage(name, a, b) {
  compareFile(name, a, b, builtPage);
}

// Normalisation 2, docs part: canonical command tokens for comparing old and new docs.
function docCommands(text) {
  let out = text;
  for (const step of ['start', 'outline', 'draft', 'build', 'check']) {
    out = out.split(`npx zz-deck deck ${step}`).join(`npx zz-deck <${step}>`)
      .split(`npx zz-deck ${step}`).join(`npx zz-deck <${step}>`)
      .split(`\`deck ${step}\``).join(`\`<${step}>\``)
      .split(`\`${step}\``).join(`\`<${step}>\``);
  }
  out = out.split('npx zz-deck layouts').join('npx zz-deck <layouts>')
    .split('npx zz-deck list').join('npx zz-deck <layouts>')
    .split('npx zz-deck show').join('npx zz-deck <layouts>')
    .split('`layouts <name>`').join('`<layouts>`')
    .split('`layouts`').join('`<layouts>`')
    .split('`list`').join('`<layouts>`')
    .split('`show`').join('`<layouts>`');
  return out;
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
    const [a, b] = [path.join(REF_PKG, f), path.join(NEW_PKG, 'payload', f)];
    if (f === 'deck-chassis.html' || f === 'deck-guidebook.html') compareBuiltPage(`package ${f}`, a, b);
    else compareFile(`package ${f}`, a, b);
  }
  for (const f of ['SKILL.md', 'article.md', 'figures.md']) {
    const fix = (p) => docCommands(versionStamps(fs.readFileSync(p, 'utf8'))
      .replaceAll('python3 assemble.py', 'npx zz-deck')
      .replaceAll(', and `list measure` the ones that match a word.', '.')
      .replaceAll('Run Python 3 from this folder.', 'Run Node 22.18 or newer with `npx zz-deck`.')
      .replaceAll('Keep each talk in a new work folder outside it,', 'Keep each talk in a new work folder,')
      .replaceAll('The package needs no repository, network, Node or external Python modules.', 'The package needs no repository, network or external modules.'));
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
    cmd(`${id} outline`, ['outline', path.join(wr, 'article.md')], ['deck', 'outline', path.join(wn, 'article.md')]);
    cmd(`${id} draft`, ['draft', path.join(wr, 'article.md'), '--brief', path.join(wr, 'brief.md'), '--out', path.join(wr, 'drafted.html')],
      ['deck', 'draft', path.join(wn, 'article.md'), '--brief', path.join(wn, 'brief.md'), '--out', path.join(wn, 'drafted.html')]);
    compareFile(`${id} drafted.html`, path.join(wr, 'drafted.html'), path.join(wn, 'drafted.html'));
    // A drafted slide still marked TO DO is refused.
    cmd(`${id} build refuses TO DO`, ['build', path.join(wr, 'drafted.html'), '--doc', path.join(wr, 'article.md'), '--lang', lang, '--out', path.join(wr, 'drafted-talk.html')],
      ['deck', 'build', path.join(wn, 'drafted.html'), '--doc', path.join(wn, 'article.md'), '--lang', lang, '--out', path.join(wn, 'drafted-talk.html')]);
    // Build without, then with, the audience copy.
    cmd(`${id} build`, ['build', path.join(wr, 'slides.html'), '--doc', path.join(wr, 'article.md'), '--lang', lang, ...brandArgs(wr), '--out', path.join(wr, 'talk.html')],
      ['deck', 'build', path.join(wn, 'slides.html'), '--doc', path.join(wn, 'article.md'), '--lang', lang, ...brandArgs(wn), '--out', path.join(wn, 'talk.html')]);
    compareBuiltPage(`${id} talk.html`, path.join(wr, 'talk.html'), path.join(wn, 'talk.html'));
    cmd(`${id} build with audience`, ['build', path.join(wr, 'slides.html'), '--doc', path.join(wr, 'article.md'), '--lang', lang, ...brandArgs(wr), '--out', path.join(wr, 'talk-audience.html'), '--audience-out', path.join(wr, 'share.html')],
      ['deck', 'build', path.join(wn, 'slides.html'), '--doc', path.join(wn, 'article.md'), '--lang', lang, ...brandArgs(wn), '--out', path.join(wn, 'talk-audience.html'), '--audience-out', path.join(wn, 'share.html')]);
    compareBuiltPage(`${id} talk-audience.html`, path.join(wr, 'talk-audience.html'), path.join(wn, 'talk-audience.html'));
    compareBuiltPage(`${id} share.html`, path.join(wr, 'share.html'), path.join(wn, 'share.html'));
    cmd(`${id} check`, ['check', path.join(wr, 'talk.html')], ['deck', 'check', path.join(wn, 'talk.html')]);
    cmd(`${id} check audience`, ['check', path.join(wr, 'share.html')], ['deck', 'check', path.join(wn, 'share.html')]);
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
      ['deck', 'build', path.join(wn, 'slides.html'), '--doc', path.join(wn, 'article.md'), '--lang', 'en-US', '--out', path.join(wn, 'changed.html')]);
    compareBuiltPage('changed number changed.html', path.join(wr, 'changed.html'), path.join(wn, 'changed.html'));
    cmd('changed number check', ['check', path.join(wr, 'changed.html')], ['deck', 'check', path.join(wn, 'changed.html')]);
  }

  // Build refuses a link to a heading that does not exist.
  {
    const link = '<section class="slide" data-slide-id="a" data-chapter="A" aria-label="A"><header class="head"><h2>A</h2></header><div class="stage"><div class="copy"><p>One.</p></div></div><p class="source">Source: <a href="#/doc/no-such-heading">Nowhere</a></p></section>\n';
    const lr = path.join(ROOT_REF, 'link.html'), ln = path.join(ROOT_NEW, 'link.html');
    fs.writeFileSync(lr, link); fs.writeFileSync(ln, link);
    cmd('refusal missing heading', ['build', lr, '--doc', path.join(refWork, 'talk.en-US/article.md'), '--lang', 'en-US', '--out', path.join(ROOT_REF, 'link-out.html')],
      ['deck', 'build', ln, '--doc', path.join(newWork, 'talk.en-US/article.md'), '--lang', 'en-US', '--out', path.join(ROOT_NEW, 'link-out.html')]);
  }

  // start, then draft refuses an empty brief.
  {
    const sr = path.join(ROOT_REF, 'new'), sn = path.join(ROOT_NEW, 'new');
    cmd('start', ['start', '--out', sr], ['deck', 'start', '--out', sn]);
    compareFile('start brief.md', path.join(sr, 'brief.md'), path.join(sn, 'brief.md'));
    cmd('refusal empty brief', ['draft', path.join(refWork, 'talk.en-US/article.md'), '--brief', path.join(sr, 'brief.md'), '--out', path.join(sr, 'slides.html')],
      ['deck', 'draft', path.join(newWork, 'talk.en-US/article.md'), '--brief', path.join(sn, 'brief.md'), '--out', path.join(sn, 'slides.html')]);
  }

  // layouts: list all, show a layout or figure type, refuse an unknown name.
  cmd('layouts', ['list'], ['layouts']);
  cmd('layouts unknown', ['show', 'no-such-layout'], ['layouts', 'no-such-layout']);
  cmd('layouts layout', ['show', 'finding'], ['layouts', 'finding']);
  cmd('layouts figure type', ['show', 'bars'], ['layouts', 'bars']);

  // gen.sh samples: Dockline (zh-CN), Dockline-EN, Memo, Big, SlidesOnly, Guidebook.
  {
    for (const lang of ['zh-CN', 'en-US']) for (const f of ['brand.json', 'dockline.svg']) {
      fs.copyFileSync(path.join(samples, 'dock', f), path.join(refWork, `product.${lang}`, f));
      fs.copyFileSync(path.join(samples, 'dock', f), path.join(newWork, `product.${lang}`, f));
    }
    const build = (lang, name) => {
      const rw = path.join(refWork, `product.${lang}`), nw = path.join(newWork, `product.${lang}`);
      cmd(`sample ${name}`, ['build', path.join(rw, 'slides.html'), '--doc', path.join(rw, 'article.md'), '--lang', lang, '--brand', path.join(rw, 'brand.json'), '--out', path.join(ROOT_REF, 'out', `${name}.html`)],
        ['deck', 'build', path.join(nw, 'slides.html'), '--doc', path.join(nw, 'article.md'), '--lang', lang, '--brand', path.join(nw, 'brand.json'), '--out', path.join(ROOT_NEW, 'out', `${name}.html`)]);
      compareBuiltPage(`sample ${name}.html`, path.join(ROOT_REF, 'out', `${name}.html`), path.join(ROOT_NEW, 'out', `${name}.html`));
    };
    fs.mkdirSync(path.join(ROOT_REF, 'out'), { recursive: true }); fs.mkdirSync(path.join(ROOT_NEW, 'out'), { recursive: true });
    build('zh-CN', 'Dockline'); build('en-US', 'Dockline-EN');
    const plain = path.join(samples, 'plain.html');
    cmd('sample Memo', ['build', plain, '--lang', 'en-US', '--doc', path.join(samples, 'memo.md'), '--out', path.join(ROOT_REF, 'out', 'Memo.html')],
      ['deck', 'build', plain, '--lang', 'en-US', '--doc', path.join(samples, 'memo.md'), '--out', path.join(ROOT_NEW, 'out', 'Memo.html')]);
    compareBuiltPage('sample Memo.html', path.join(ROOT_REF, 'out', 'Memo.html'), path.join(ROOT_NEW, 'out', 'Memo.html'));
    cmd('sample Big', ['build', plain, '--title', 'Handbook', '--lang', 'en-US', '--doc', path.join(samples, 'big.md'), '--out', path.join(ROOT_REF, 'out', 'Big.html')],
      ['deck', 'build', plain, '--title', 'Handbook', '--lang', 'en-US', '--doc', path.join(samples, 'big.md'), '--out', path.join(ROOT_NEW, 'out', 'Big.html')]);
    compareBuiltPage('sample Big.html', path.join(ROOT_REF, 'out', 'Big.html'), path.join(ROOT_NEW, 'out', 'Big.html'));
    cmd('sample SlidesOnly', ['build', plain, '--lang', 'en-US', '--out', path.join(ROOT_REF, 'out', 'SlidesOnly.html')],
      ['deck', 'build', plain, '--lang', 'en-US', '--out', path.join(ROOT_NEW, 'out', 'SlidesOnly.html')]);
    compareBuiltPage('sample SlidesOnly.html', path.join(ROOT_REF, 'out', 'SlidesOnly.html'), path.join(ROOT_NEW, 'out', 'SlidesOnly.html'));
    compareBuiltPage('sample Guidebook.html', path.join(REF_PKG, 'deck-guidebook.html'), path.join(NEW_PKG, 'payload', 'deck-guidebook.html'));
  }
  console.log(`total: ${total} comparisons, ${total - diffs} same, ${diffs} DIFF`);
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}
process.exit(diffs ? 1 : 0);
