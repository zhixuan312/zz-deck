#!/usr/bin/env node
// zz-deck: make an offline presentation with its whole document behind it, and install the agent skill.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build, guide } from './assemble.ts';
import { check } from './check.ts';
import { draft, BRIEF_FILE } from './draft.ts';
import { CliExit, fail } from './fail.ts';
import { Document } from './markdown.ts';
import { pyResolve } from './py.ts';
import { meta, PACKAGE_ROOT, PAYLOAD } from './config.ts';

const PACKAGE_VERSION: string = JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')).version as string;

const HELP = `zz-deck ${PACKAGE_VERSION}

  npx zz-deck start --out <dir>
      Begin a talk: a work folder with brief.md, five lines to fill first.
  npx zz-deck outline <doc>
      The document's headings, each with its address, and its shapes.
  npx zz-deck draft <doc> --brief <file> --out <file>
      A first set of slides from the document, one for each section.
  npx zz-deck build <slides.html> --doc <article.md> --lang <tag> --out <file> [--audience-out <file>]
      One offline file from the slides and the document.
  npx zz-deck check <file> [--shots <dir>]
      Measure every slide of a built file in a browser on this machine.
  npx zz-deck list [word]
      Every layout: id, name, when to use it, its limits.
  npx zz-deck show <id>...
      The markup of a layout, or of the layout that draws a figure type.
  npx zz-deck example <talk|product> --lang <zh-CN|en-US> --out <dir>
      A finished example to read: brief, article, slides.
  npx zz-deck skill [--global]
      Install the agent skill in this project, or with --global in your home folder.

  zz-deck --version`;

function argFail(message: string): never {
  console.error(message);
  throw new CliExit('', 2);
}

type Spec = Record<string, 'value' | 'bool'>;
interface Parsed { values: Record<string, string | boolean>; pos: string[]; help: boolean }

function parseArgs(argv: string[], specs: Spec): Parsed {
  const values: Record<string, string | boolean> = {};
  const pos: string[] = [];
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--') { pos.push(...argv.slice(i + 1)); break; }
    if (a === '--help' || a === '-h') { help = true; continue; }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const name = eq >= 0 ? a.slice(0, eq) : a;
      let val = eq >= 0 ? a.slice(eq + 1) : undefined;
      const kind = specs[name];
      if (!kind) argFail(`error: unrecognized arguments: ${a}`);
      if (kind === 'bool') {
        if (val !== undefined) argFail(`error: argument ${name}: ignored explicit argument '${val}'`);
        values[name] = true;
      } else {
        if (val === undefined) {
          if (i + 1 >= argv.length) argFail(`error: argument ${name}: expected one argument`);
          val = argv[++i]!;
        }
        values[name] = val;
      }
    } else if (a.startsWith('-') && a.length > 1) {
      argFail(`error: unrecognized arguments: ${a}`);
    } else pos.push(a);
  }
  return { values, pos, help };
}

function requirePos(pos: string[], count: number, what: string): void {
  if (pos.length < count) argFail(`error: the following arguments are required: ${what}`);
  if (pos.length > count) argFail(`error: unrecognized arguments: ${pos.slice(count).join(' ')}`);
}

function required(values: Record<string, string | boolean>, flags: string[]): void {
  const missing = flags.filter((f) => typeof values[f] !== 'string');
  if (missing.length) argFail(`error: the following arguments are required: ${missing.join(', ')}`);
}

const BUILD_HELP = `usage: zz-deck build [-h] [--title TITLE] --out OUT [--audience-out AUDIENCE_OUT]
                    [--lang LANG] [--product {${meta().products.join(',')}} | --brand FILE]
                    [--doc FILE] [--doc-lang DOC_LANG] slides

One offline file from the slides and the document

positional arguments:
  slides

options:
  -h, --help            show this help message and exit
  --title TITLE         The name on the browser tab and the opening page. Left out, it is the first slide's title.
  --out OUT
  --audience-out AUDIENCE_OUT
                        Second HTML file without speaker notes
  --lang LANG           The slides' language as a tag, such as zh-CN or en-US
  --product {${meta().products.join(',')}}
                        Optional built-in family identity
  --brand FILE          Any product. JSON with name and optional accent (#RRGGBB) and local logo
  --doc FILE            A Markdown document to carry whole beside the slides. The file then opens on a choice of the two
  --doc-lang DOC_LANG   The document's language when it differs from --lang`;

function inside(root: string, rel: string): string {
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error(`refusing to touch ${rel}: it is outside ${root}`);
  for (let p = abs; p !== root && p.startsWith(root + path.sep); p = path.dirname(p)) {
    const st = fs.lstatSync(p, { throwIfNoEntry: false });
    if (st?.isSymbolicLink()) throw new Error(`refusing to touch ${rel}: ${path.relative(root, p)} is a symbolic link`);
  }
  return abs;
}

function installSkill(root: string): void {
  const files = ['SKILL.md', 'article.md', 'figures.md'];
  for (const f of files) {
    if (!fs.existsSync(path.join(PAYLOAD, f))) throw new Error(`${f} is not in the packaged payload.`);
  }
  const plan: { rel: string; abs: string; content: Buffer; exists: boolean }[] = [];
  for (const base of ['.agents/skills/zz-deck', '.claude/skills/zz-deck']) {
    for (const f of files) {
      const rel = `${base}/${f}`;
      const abs = inside(root, rel);
      const content = fs.readFileSync(path.join(PAYLOAD, f));
      const existing = fs.lstatSync(abs, { throwIfNoEntry: false });
      if (existing && (!existing.isFile() || !fs.readFileSync(abs).equals(content))) {
        throw new Error(`refusing to overwrite ${rel}: it differs from the packaged skill. Move your copy aside before installing again; no skill files were written.`);
      }
      plan.push({ rel, abs, content, exists: Boolean(existing) });
    }
  }
  for (const { abs, content, exists } of plan) {
    if (exists) continue;
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
}

function commandOutline(docPath: string): void {
  const document = new Document(docPath);
  for (const [level, text, anchor] of document.headings) console.log(`${'  '.repeat(level - 1)}${text}   #/doc/${anchor}`);
  console.log(document.report().join('\n'));
  if (document.errors.length) fail(`Cannot be included yet.\n- ${document.errors.join('\n- ')}`);
  console.log('It can be included as it is.' + (document.plain.length || document.lost.length || document.long.length
    ? ' Look at each plain list, long paragraph and link named above: fix the ones that are a mistake, and leave the rest.'
    : ' Nothing to fix.'));
}

function commandStart(out: string): void {
  const p = path.normalize(out);
  if (fs.existsSync(p)) {
    const st = fs.statSync(p);
    if (!st.isDirectory() || fs.readdirSync(p).length) fail(`${p} is not empty. Choose a new folder.`);
  }
  fs.mkdirSync(p, { recursive: true });
  const brief = path.join(p, 'brief.md'), article = path.join(p, 'article.md'), slides = path.join(p, 'slides.html');
  fs.writeFileSync(brief, BRIEF_FILE, 'utf8');
  console.log(`${pyResolve(brief)}\nFill its five lines from the material, and ask the user for a line the material does not give.\n`
    + `Then write ${article}, or take the document the user supplied as it is, and run these two in order:\n`
    + `  python3 assemble.py outline ${article}\n`
    + `  python3 assemble.py draft ${article} --brief ${brief} --out ${slides}`);
}

function commandExample(story: string, lang: string, out: string): void {
  const p = path.normalize(out);
  if (fs.existsSync(p)) {
    const st = fs.statSync(p);
    if (!st.isDirectory() || fs.readdirSync(p).length) fail(`${p} is not empty. Choose a new folder.`);
  }
  fs.mkdirSync(p, { recursive: true });
  const key = `${story}.${lang}`;
  const files = meta().stories[key] ?? [];
  for (const name of files) fs.copyFileSync(path.join(PAYLOAD, 'examples', key, name), path.join(p, name));
  const brand = files.includes('brand.json') ? ` --brand ${path.join(p, 'brand.json')}` : '';
  const slides = path.join(p, 'slides.html'), article = path.join(p, 'article.md'), talk = path.join(p, 'talk.html');
  console.log(`A finished example in ${pyResolve(p)}: ${files.join(', ')}. It is fictional. Read it for the standard, and copy none of its facts.\n`
    + `  python3 assemble.py build ${slides} --doc ${article} --lang ${lang}${brand} --out ${talk}`);
}

function commandList(filter: string): void {
  const { slides } = guide();
  let chapter: string | null = null;
  const order = [...new Set(slides.map((s) => s.chapter))];
  const sorted = [...slides].sort((a, b) => order.indexOf(a.chapter) - order.indexOf(b.chapter));
  for (const s of sorted) {
    const hay = [s.id, s.chapter, s.layout, s.use].join(' ').toLowerCase();
    if (!hay.includes(filter.toLowerCase())) continue;
    if (s.chapter !== chapter) {
      chapter = s.chapter;
      console.log(`\n${chapter}`);
    }
    const draws = meta().layoutFigure[s.id];
    console.log(`  ${s.id.padEnd(15)} ${s.layout}. ${s.use} Limits: ${s.limits}` + (draws ? ` Figure type: ${draws}.` : ''));
  }
}

function commandShow(ids: string[]): void {
  const { slides, sections } = guide();
  const byId = new Map<string, [typeof slides[number], string]>();
  slides.forEach((s, k) => byId.set(s.id, [s, sections[k] ?? '']));
  for (const raw of ids) {
    const id = byId.has(raw) ? raw : (meta().figureLayout[raw] ?? raw);
    if (!byId.has(id)) fail(`No layout or figure type "${id}". Run: python3 assemble.py list`);
    const [s, sec] = byId.get(id)!;
    const x = sec.replace(/<svg viewBox=.*?<\/svg>/gs, '<img src="picture.jpg" alt="What the picture shows">');
    console.log(`<!-- Layout ${s.id}: ${s.layout}. Use it when: ${s.use} Choose another when: ${s.avoid} Limits: ${s.limits} -->\n${x}\n`);
  }
  console.log('<!-- Every word and number above is about a fictional library: replace all of it.\n'
    + '     After the stage of each slide come its source line and its notes:\n'
    + '     <p class="source">Source: <a href="#/doc/ADDRESS">The heading as the reader sees it</a>, what the numbers are</p>\n'
    + '     <aside class="notes" hidden><p>What the speaker says here.</p></aside> -->');
}

function commandSkill(global: boolean): void {
  const root = path.resolve(global ? os.homedir() : process.cwd());
  try { installSkill(root); }
  catch (e) { console.error(`zz-deck skill: ${e instanceof Error ? e.message : String(e)}`); throw new CliExit('', 1); }
  const skill = path.join(root, '.claude/skills/zz-deck/SKILL.md');
  console.log(`The zz-deck skill is in ${global ? path.join(os.homedir(), '.agents/skills') + ' and ' + path.join(os.homedir(), '.claude/skills') : '.agents/skills and .claude/skills'}. Codex may need a restart to list it.`);
  console.log(`To follow it now, read ${skill} and the references beside it: it says how to build what was asked and when it is done.`);
}

function main(argv: string[]): void {
  if (!argv.length) { console.log(HELP); throw new CliExit('', 1); }
  if (argv[0] === '--version' || argv[0] === '-v') { console.log(PACKAGE_VERSION); return; }
  if (argv[0] === '--help' || argv[0] === '-h') { console.log(HELP); return; }
  if (argv[0] === '--') argv = argv.slice(1);
  const command = argv[0]!;
  const rest = argv.slice(1);
  if (command === 'start') {
    const a = parseArgs(rest, { '--out': 'value' });
    if (a.help) { console.log('usage: zz-deck start [-h] --out DIR'); return; }
    requirePos(a.pos, 0, ''); required(a.values, ['--out']);
    commandStart(a.values['--out'] as string);
    return;
  }
  if (command === 'outline') {
    const a = parseArgs(rest, {});
    if (a.help) { console.log('usage: zz-deck outline [-h] doc'); return; }
    requirePos(a.pos, 1, 'doc');
    commandOutline(a.pos[0]!);
    return;
  }
  if (command === 'draft') {
    const a = parseArgs(rest, { '--brief': 'value', '--out': 'value' });
    if (a.help) { console.log('usage: zz-deck draft [-h] doc --brief FILE --out FILE'); return; }
    requirePos(a.pos, 1, 'doc'); required(a.values, ['--brief', '--out']);
    draft({ doc: a.pos[0]!, brief: a.values['--brief'] as string, out: a.values['--out'] as string });
    return;
  }
  if (command === 'build') {
    const a = parseArgs(rest, { '--title': 'value', '--out': 'value', '--audience-out': 'value', '--lang': 'value', '--product': 'value', '--brand': 'value', '--doc': 'value', '--doc-lang': 'value' });
    if (a.help) { console.log(BUILD_HELP); return; }
    requirePos(a.pos, 1, 'slides');
    if (a.values['--product'] !== undefined && a.values['--brand'] !== undefined) argFail('error: argument --brand: not allowed with argument --product');
    const product = (a.values['--product'] as string | undefined) ?? 'general';
    if (!meta().products.includes(product)) argFail(`error: argument --product: invalid choice: '${product}' (choose from ${meta().products.map((p) => `'${p}'`).join(', ')})`);
    required(a.values, ['--out']);
    build({
      slides: a.pos[0]!, title: a.values['--title'] as string | undefined, out: a.values['--out'] as string,
      audienceOut: a.values['--audience-out'] as string | undefined, lang: (a.values['--lang'] as string | undefined) ?? 'en',
      product, brand: a.values['--brand'] as string | undefined, doc: a.values['--doc'] as string | undefined,
      docLang: a.values['--doc-lang'] as string | undefined,
    });
    return;
  }
  if (command === 'check') {
    const a = parseArgs(rest, { '--shots': 'value' });
    if (a.help) { console.log('usage: zz-deck check [-h] [--shots DIR] file'); return; }
    requirePos(a.pos, 1, 'file');
    check({ file: a.pos[0]!, shots: a.values['--shots'] as string | undefined });
    return;
  }
  if (command === 'list') {
    const a = parseArgs(rest, {});
    if (a.help) { console.log('usage: zz-deck list [-h] [filter]'); return; }
    if (a.pos.length > 1) argFail(`error: unrecognized arguments: ${a.pos.slice(1).join(' ')}`);
    commandList(a.pos[0] ?? '');
    return;
  }
  if (command === 'show') {
    const a = parseArgs(rest, {});
    if (a.help) { console.log('usage: zz-deck show [-h] ids [ids ...]'); return; }
    if (!a.pos.length) argFail('error: the following arguments are required: ids');
    commandShow(a.pos);
    return;
  }
  if (command === 'example') {
    const a = parseArgs(rest, { '--lang': 'value', '--out': 'value' });
    if (a.help) { console.log('usage: zz-deck example [-h] [--lang {zh-CN,en-US}] --out DIR story'); return; }
    requirePos(a.pos, 1, 'story');
    const story = a.pos[0]!;
    const stories = [...new Set(Object.keys(meta().stories).map((k) => k.split('.')[0]!))].sort();
    if (!stories.includes(story)) argFail(`error: argument story: invalid choice: '${story}' (choose from ${stories.map((s) => `'${s}'`).join(', ')})`);
    const lang = (a.values['--lang'] as string | undefined) ?? 'en-US';
    if (!['zh-CN', 'en-US'].includes(lang)) argFail(`error: argument --lang: invalid choice: '${lang}' (choose from 'zh-CN', 'en-US')`);
    required(a.values, ['--out']);
    commandExample(story, lang, a.values['--out'] as string);
    return;
  }
  if (command === 'skill') {
    const a = parseArgs(rest, { '--global': 'bool' });
    if (a.help) { console.log('usage: zz-deck skill [-h] [--global]'); return; }
    requirePos(a.pos, 0, '');
    commandSkill(Boolean(a.values['--global']));
    return;
  }
  console.error(`zz-deck: unknown command "${command}"\n\n${HELP}`);
  throw new CliExit('', 1);
}

try {
  main(process.argv.slice(2));
} catch (e) {
  if (e instanceof CliExit) {
    if (e.message) console.error(e.message);
    process.exitCode = e.code;
  } else {
    throw e;
  }
}
