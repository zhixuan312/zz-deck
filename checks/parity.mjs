// node checks/parity.mjs  The parity oracle: builds the 2.5.1 reference from commit a369df4 and runs the same commands
// with the new zz-deck, comparing every message, exit code and file written. Prints one line per comparison, same or
// DIFF <file or command>, and a total.
//
// Normalisations (each is only the listed difference, never a behaviour change):
// 1. Temp paths: each run's own absolute work root is replaced by <ROOT> in stdout and stderr, because the two runs
//    sit in different temp directories.
// 2. Docs wording and command spelling: SKILL.md, article.md and figures.md are compared after the required wording
//    updates: `python3 assemble.py` -> `npx zz-deck` everywhere; the new command vocabulary is canonicalised on both
//    sides; the old list filter clause `, and `list measure` the ones that match a word.` is removed, since layouts
//    has no filter; in SKILL.md's opening the Python, folder and Node wording is replaced by the Node 22.18 and npx
//    wording; and the template wording (the description, `templates/` for `presets.json`, the brief's Template line
//    and table row, the product example's template, the old brand/preset section and sentence replaced by the
//    template section and sentence, the build command's removed `--brand`, and the template contrast note added to the check's notes sentence) is canonicalised on both sides.
// 3. Next-step hints: in stdout and stderr of both runs, `python3 assemble.py` is replaced by `npx zz-deck`, and
//    `Use deck-chassis.html from the same package as assemble.py.` by `Use deck-chassis.html from the same package as
//    this command.`, because the package must name the new command. These exact strings only.
// 4. Command names in output: the new command names in stdout and stderr are mapped to the 2.5.1 ones: exactly
//    `npx zz-deck deck start` -> `npx zz-deck start`, and likewise outline, draft, build and check;
//    `npx zz-deck layouts` -> `npx zz-deck list` (the old show's failure hint names list), except the draft hint
//    `with npx zz-deck layouts.` -> `with show.`, because that old hint pointed at show. Nothing wider is replaced.
// 5. Version stamps: the reference (2.5.1) and the new package (3.0.0-dev, read from packages/deck/package.json) each
//    stamp their own version in three places parity compares: the chassis comment, the deck manifest `"version"` and
//    SKILL.md's `Version <version>.`. Only those exact stamped strings become <VERSION>.
// 6. Viewer files for WORDS: the viewer's copied-in CSS and scripts (deck.js, door.js, remarks.js, forms.js,
//    figures.js, deck.css, viewer.css, doc.css) are left out of the HTML comparison: the one plain <style> and the
//    plain <script> blocks become fixed placeholders in both runs.
// 7. Template markup: a built file's `<meta name="zz-template">`, `<meta name="zz-template-seal">` and `zz-template-pairs` lines are
//    removed, and the `<html data-product="...">` value is canonicalised to <TEMPLATE>, because a template replaces
//    the old product and brand flags; the template CSS now inside the plain <style> is already covered by 6.
// 8. Template guide wording: the Kit's colour page limit sentence changed from the old brand flags to `--template`,
//    in layout output and in the guidebook; both wordings become one placeholder.
// 9. Example command and files for a template: the product example's old `--brand <dir>/brand.json` hint becomes
//    `--template <dir>/template`; the ref's `brand.json` and the new example's `template/...` files are left out of
//    the example tree comparison because they are the same identity in the two formats. The old presets.json is no
//    longer written by the package build (the presets are template folders checked by template check instead), so
//    parity compares the payload files that remain: deck-chassis.html, deck-guidebook.html and agents/openai.yaml.
// 10. Brief template line: the new brief has one extra line, `Template:`; it is removed from brief.md comparisons,
//    and the start message's `Fill its lines` and `Fill its five lines` are one string in stdout/stderr.
// 11. Payload chassis placeholders: the new package's deck-chassis.html is the template skeleton (its template CSS,
//    fonts and meta are added by each build), so the old fonts block and the new <!--TEMPLATE_FONTS--> and
//    <!--TEMPLATE_META--> comments are removed in the chassis file comparison only. Built pages still compare their
//    fonts block.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';

// 12. Offline font block: the `<style id="zz-offline-fonts">` and its licence script are removed from both builds,
//    because font faces and licence text now go through the named writers (quoted family, base64 licences).
// 13. Product example rename: the 2.5.1 reference's sample product name and id are mapped to this tree's name and id
//    as one placeholder on both sides; nothing else in the text changes.
const ROOT = path.resolve(import.meta.dirname, '..');
const REF_COMMIT = 'a369df4';
const REF_VERSION = '2.5.1';
const NEW_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/deck/package.json'), 'utf8')).version;
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-parity-')));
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

const OLD_LIMITS = 'Indigo by default. Use --brand with a JSON profile for any product. Use --product only for a family preset.';
const NEW_LIMITS = 'Azurite by default. Pass a template folder with --template for any other look; left out, it uses ours.';
const guideWording = (text) => text.split(OLD_LIMITS).join('<TEMPLATE-LIMITS>').split(NEW_LIMITS).join('<TEMPLATE-LIMITS>');

// Normalisation 4, in output only: new command names -> the 2.5.1 ones. Exact strings only.
function outputCommandNames(text) {
  let out = text;
  for (const step of ['start', 'outline', 'draft', 'build', 'check']) {
    out = out.split(`npx zz-deck deck ${step}`).join(`npx zz-deck ${step}`);
  }
  return out.split('with npx zz-deck layouts.').join('with show.')
    .split('npx zz-deck layouts').join('npx zz-deck list');
}

// Normalisation 13, both directions: the old and new sample product names become placeholders.
function productRename(text) {
  return text.split('Dockline').join('<PRODUCT>').split('Tessimer').join('<PRODUCT>')
    .split('dockline').join('<PRODUCT-ID>').split('tessimer').join('<PRODUCT-ID>');
}

function normalize(text) {
  let out = outputCommandNames(text
    .split('python3 assemble.py').join('npx zz-deck')
    .split('Use deck-chassis.html from the same package as assemble.py.').join('Use deck-chassis.html from the same package as this command.'));
  out = out.replace(/ --brand (\S*?)brand\.json/g, ' --template $1template');
  out = out.split('Fill its lines from the material').join('Fill its five lines from the material');
  out = out.split('article.md, brand.json, brief.md, slides.html').join('<EXAMPLE-FILES>')
    .split('article.md, brief.md, slides.html, template/look.json').join('<EXAMPLE-FILES>');
  out = guideWording(out);
  for (const root of new Set([ROOT_REF, ROOT_NEW, fs.realpathSync(ROOT_REF), fs.realpathSync(ROOT_NEW)])) out = out.split(root).join('<ROOT>');
  return productRename(out);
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

const withoutTemplateLine = (text) => text.replace(/^Template:[^\n]*\n?/m, '');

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

// Normalisation 7: template markup replaced product flags.
function withoutTemplateMarkup(text) {
  return text
    .replace(/<meta name="zz-template"[^>]*>\n?/g, '')
    .replace(/<meta name="zz-template-seal"[^>]*>\n?/g, '')
    .replace(/<script type="application\/json" id="zz-template-pairs">[^<]*<\/script>\n?/g, '')
    .replace(/data-product="[^"]*"/g, 'data-product="<TEMPLATE>"');
}

function withoutOfflineFonts(text) {
  return text.replace(/<style id="zz-offline-fonts">[\s\S]*?<\/style>\n?/g, '')
    .replace(/<script[^>]*id="zz-font-licenses"[^>]*>[\s\S]*?<\/script>\n?/g, '');
}

function builtPage(text) {
  return productRename(guideWording(withoutTemplateMarkup(versionStamps(withoutViewerFiles(withoutOfflineFonts(text))))));
}

function compareBuiltPage(name, a, b) {
  compareFile(name, a, b, builtPage);
}

// Normalisation 11, for the package deck-chassis.html skeleton only.
function chassisPage(text) {
  return withoutTemplateMarkup(versionStamps(withoutViewerFiles(withoutOfflineFonts(text)
    .replace(/<!--TEMPLATE_FONTS-->\n?/g, '')
    .replace(/<!--TEMPLATE_META-->\n?/g, '').replace(/\n+<\/head>/g, '\n</head>'))));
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

const OLD_DESC = 'Create or revise a standalone offline HTML presentation for any product, company or topic, with the full document behind it in the same file. Use for product demos, launches, proposals, reviews, spec walkthroughs, pitches and talks, with optional brand assets, speaker notes, reader remarks, a separate audience copy and print-to-PDF support. Includes ZZ Family presets.';
const NEW_DESC = 'Create or revise a standalone offline HTML presentation for any product, company or topic, with the full document behind it in the same file. Use for product demos, launches, proposals, reviews, spec walkthroughs, pitches and talks, with a look set by a template folder, speaker notes, reader remarks, a separate audience copy and print-to-PDF support.';
const OLD_EXAMPLE = 'writes a finished example of all of it: the brief, the article and the slides that cite it.';
const NEW_EXAMPLE = 'writes a finished example of all of it: the brief, the article, the slides that cite it and the material-only template it uses.';

function skillTemplate(text) {
  let out = text.split(NEW_DESC).join(OLD_DESC)
    .replace('`deck-guidebook.html`, `templates/` and `examples/`', '`deck-guidebook.html`, `presets.json` and `examples/`')
    .replace('Fill the lines of `$W/brief.md`', 'Fill the five lines of `$W/brief.md`')
    .replace(/\| Template \| The template folder to build with, or empty for our own look \|\n/, '')
    .split(NEW_EXAMPLE).join(OLD_EXAMPLE)
    .replace(/## (?:Match the identity to the brief|Choose the template)\n[\s\S]*?(?=## 5\. Build)/, '## TEMPLATE-SECTION\n\n')
    .split(' --brand $W/brand.json').join('')
    .split('Omit `--brand` for a general deck or replace it with the chosen family preset.').join('<TEMPLATE-BUILD-RULE>')
    .split('Add `--template <folder>` when the brief names a template; left out, it is our own look.').join('<TEMPLATE-BUILD-RULE>')
    .split(', and each read pair from the template that is under our contrast standard, with its ratio (never change their value to make a check pass; a note is for the person)').join('');
  return out;
}

function fixedDoc(p, f) {
  let text = fs.readFileSync(p, 'utf8');
  text = versionStamps(text)
    .replaceAll('python3 assemble.py', 'npx zz-deck')
    .replaceAll(', and `list measure` the ones that match a word.', '.')
    .replaceAll('Run Python 3 from this folder.', 'Run Node 22.18 or newer with `npx zz-deck`.')
    .replaceAll('Keep each talk in a new work folder outside it,', 'Keep each talk in a new work folder,')
    .replaceAll('The package needs no repository, network, Node or external Python modules.', 'The package needs no repository, network or external modules.');
  if (f === 'SKILL.md') text = skillTemplate(text);
  return productRename(docCommands(text));
}

function compareTree(label, refDir, newDir, skipRef = new Set(), skipNew = new Set()) {
  const a = filesIn(refDir).filter((f) => !skipRef.has(f) && ![...skipRef].some((s) => s.endsWith('/') && f.startsWith(s)));
  const b = filesIn(newDir).filter((f) => !skipNew.has(f) && ![...skipNew].some((s) => s.endsWith('/') && f.startsWith(s)));
  same(`${label} file list`, JSON.stringify(a) === JSON.stringify(b));
  for (const f of a) if (b.includes(f)) {
    if (f.endsWith('brief.md')) compareFile(`${label} ${f}`, path.join(refDir, f), path.join(newDir, f), withoutTemplateLine);
    else if (f.endsWith('article.md')) compareFile(`${label} ${f}`, path.join(refDir, f), path.join(newDir, f), productRename);
    else compareFile(`${label} ${f}`, path.join(refDir, f), path.join(newDir, f));
  }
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
  const rb = run(process.execPath, ['src/build.mjs'], REF_TREE);
  if (rb.status !== 0) throw new Error(`reference build failed: ${rb.stderr}`);
  const nb = run('npm', ['run', 'build', '--workspace', 'packages/deck'], ROOT);
  if (nb.status !== 0) throw new Error(`new package build failed: ${nb.stdout}\n${nb.stderr}`);
  REF_PKG = path.join(REF_TREE, 'out/zz-deck');
  NEW_PKG = path.join(ROOT, 'packages/deck');
  NEW_BUILD = [process.execPath, path.join(NEW_PKG, 'dist/cli.js')];
  const REF_CMD = ['python3', path.join(REF_PKG, 'assemble.py')];
  const samples = path.join(ROOT, 'checks/samples');

  // Package build: the files the commands read that still have an old counterpart, file for file.
  for (const f of ['deck-chassis.html', 'presets.json', 'deck-guidebook.html', 'agents/openai.yaml']) {
    if (f === 'presets.json') continue; // Normalisation 9: presets are template folders now, checked by template check.
    const [a, b] = [path.join(REF_PKG, f), path.join(NEW_PKG, 'payload', f)];
    if (f === 'deck-chassis.html') compareFile(`package ${f}`, a, b, chassisPage);
    else if (f === 'deck-guidebook.html') compareBuiltPage(`package ${f}`, a, b);
    else compareFile(`package ${f}`, a, b);
  }
  for (const f of ['SKILL.md', 'article.md', 'figures.md']) {
    same(`package ${f}`, fixedDoc(path.join(REF_PKG, f), f) === fixedDoc(path.join(NEW_PKG, 'payload', f), f));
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
    const refBrand = (W) => (story === 'product' ? ['--brand', path.join(W, 'brand.json')] : []);
    const newTpl = (W) => (story === 'product' ? ['--template', path.join(W, 'template')] : []);
    cmd(`${id} example`, ['example', story, '--lang', lang, '--out', wr], ['example', story, '--lang', lang, '--out', wn]);
    compareTree(`${id} example`, wr, wn, story === 'product' ? new Set(['brand.json']) : new Set(), story === 'product' ? new Set(['template/']) : new Set());
    cmd(`${id} outline`, ['outline', path.join(wr, 'article.md')], ['deck', 'outline', path.join(wn, 'article.md')]);
    cmd(`${id} draft`, ['draft', path.join(wr, 'article.md'), '--brief', path.join(wr, 'brief.md'), '--out', path.join(wr, 'drafted.html')],
      ['deck', 'draft', path.join(wn, 'article.md'), '--brief', path.join(wn, 'brief.md'), '--out', path.join(wn, 'drafted.html')]);
    compareFile(`${id} drafted.html`, path.join(wr, 'drafted.html'), path.join(wn, 'drafted.html'), productRename);
    // A drafted slide still marked TO DO is refused.
    cmd(`${id} build refuses TO DO`, ['build', path.join(wr, 'drafted.html'), '--doc', path.join(wr, 'article.md'), '--lang', lang, '--out', path.join(wr, 'drafted-talk.html')],
      ['deck', 'build', path.join(wn, 'drafted.html'), '--doc', path.join(wn, 'article.md'), '--lang', lang, '--out', path.join(wn, 'drafted-talk.html')]);
    // Build without, then with, the audience copy.
    cmd(`${id} build`, ['build', path.join(wr, 'slides.html'), '--doc', path.join(wr, 'article.md'), '--lang', lang, ...refBrand(wr), '--out', path.join(wr, 'talk.html')],
      ['deck', 'build', path.join(wn, 'slides.html'), '--doc', path.join(wn, 'article.md'), '--lang', lang, ...newTpl(wn), '--out', path.join(wn, 'talk.html')]);
    compareBuiltPage(`${id} talk.html`, path.join(wr, 'talk.html'), path.join(wn, 'talk.html'));
    cmd(`${id} build with audience`, ['build', path.join(wr, 'slides.html'), '--doc', path.join(wr, 'article.md'), '--lang', lang, ...refBrand(wr), '--out', path.join(wr, 'talk-audience.html'), '--audience-out', path.join(wr, 'share.html')],
      ['deck', 'build', path.join(wn, 'slides.html'), '--doc', path.join(wn, 'article.md'), '--lang', lang, ...newTpl(wn), '--out', path.join(wn, 'talk-audience.html'), '--audience-out', path.join(wn, 'share.html')]);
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
    cmd('changed number build', ['build', path.join(wr, 'slides.html'), '--doc', path.join(wr, 'article.md'), '--lang', 'en-US', '--brand', path.join(wr, 'brand.json'), '--out', path.join(wr, 'changed.html')],
      ['deck', 'build', path.join(wn, 'slides.html'), '--doc', path.join(wn, 'article.md'), '--lang', 'en-US', '--template', path.join(wn, 'template'), '--out', path.join(wn, 'changed.html')]);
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
    compareFile('start brief.md', path.join(sr, 'brief.md'), path.join(sn, 'brief.md'), withoutTemplateLine);
    // check the new brief differs only by its Template line
    same('start brief.md holds the Template line', withoutTemplateLine(fs.readFileSync(path.join(sr, 'brief.md'), 'utf8')) === withoutTemplateLine(fs.readFileSync(path.join(sn, 'brief.md'), 'utf8')) && /^Template:/m.test(fs.readFileSync(path.join(sn, 'brief.md'), 'utf8')));
    cmd('refusal empty brief', ['draft', path.join(refWork, 'talk.en-US/article.md'), '--brief', path.join(sr, 'brief.md'), '--out', path.join(sr, 'slides.html')],
      ['deck', 'draft', path.join(newWork, 'talk.en-US/article.md'), '--brief', path.join(sn, 'brief.md'), '--out', path.join(sn, 'slides.html')]);
  }

  // layouts: list all, show a layout or figure type, refuse an unknown name.
  cmd('layouts', ['list'], ['layouts']);
  cmd('layouts unknown', ['show', 'no-such-layout'], ['layouts', 'no-such-layout']);
  cmd('layouts layout', ['show', 'finding'], ['layouts', 'finding']);
  cmd('layouts figure type', ['show', 'bars'], ['layouts', 'bars']);

  // gen.sh samples: Tessimer (zh-CN), Tessimer-EN, Memo, Big, SlidesOnly, Guidebook.
  {
    const oldSample = path.join(REF_TREE, 'checks/samples/dock');
    const oldBrand = JSON.parse(fs.readFileSync(path.join(oldSample, 'brand.json'), 'utf8'));
    const build = (lang, name) => {
      const rw = path.join(refWork, `product.${lang}`), nw = path.join(newWork, `product.${lang}`);
      fs.copyFileSync(path.join(oldSample, 'brand.json'), path.join(rw, 'brand.json'));
      fs.copyFileSync(path.join(oldSample, oldBrand.logo), path.join(rw, oldBrand.logo));
      cmd(`sample ${name}`, ['build', path.join(rw, 'slides.html'), '--doc', path.join(rw, 'article.md'), '--lang', lang, '--brand', path.join(rw, 'brand.json'), '--out', path.join(ROOT_REF, 'out', `${name}.html`)],
        ['deck', 'build', path.join(nw, 'slides.html'), '--doc', path.join(nw, 'article.md'), '--lang', lang, '--template', path.join(samples, 'tessimer'), '--out', path.join(ROOT_NEW, 'out', `${name}.html`)]);
      compareBuiltPage(`sample ${name}.html`, path.join(ROOT_REF, 'out', `${name}.html`), path.join(ROOT_NEW, 'out', `${name}.html`));
    };
    fs.mkdirSync(path.join(ROOT_REF, 'out'), { recursive: true }); fs.mkdirSync(path.join(ROOT_NEW, 'out'), { recursive: true });
    build('zh-CN', 'Tessimer'); build('en-US', 'Tessimer-EN');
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

  // The old brand and product flags are refused by the new command.
  {
    const slides = path.join(newWork, 'talk.en-US', 'slides.html');
    for (const flag of ['--brand', '--product']) {
      const arg = flag === '--brand' ? path.join(ROOT_NEW, 'brand.json') : 'wish';
      const r = run(NEW_BUILD[0], [NEW_BUILD[1], 'deck', 'build', slides, flag, arg, '--out', path.join(ROOT_NEW, 'refused.html')], ROOT_NEW);
      same(`new: ${flag} is refused`, r.status !== 0 && (`${r.stdout}\n${r.stderr}`).includes(`unrecognized arguments: ${flag}`));
    }
  }
  console.log(`total: ${total} comparisons, ${total - diffs} same, ${diffs} DIFF`);
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}
process.exit(diffs ? 1 : 0);
