#!/usr/bin/env node
// zz-deck: make an offline presentation with its whole document behind it, and install the agent skill.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build, guide } from './assemble.ts';
import { check, hiddenInTemplate } from './check.ts';
import { draft, briefLook, briefStructure, BRIEF_FILE } from './draft.ts';
import { CliExit, fail, pyOsError } from './fail.ts';
import { figuresIn } from './agree.ts';
import { mainLevel } from './appendix.ts';
import { Document } from './markdown.ts';
import { pyResolve } from './py.ts';
import { meta, PAYLOAD, VERSION } from './config.ts';
import { checkTemplate, sealTemplate } from './template/check.ts';
import { readTemplate } from './template/read.ts';
import { writeProof } from './template/proof.ts';
import { readLook, resolveTemplate } from './template/load.ts';
import { compareOutline, hasStructure, structureFile, structureLine } from './template/structure.ts';
import { excludedLayouts, layoutNeed } from './template/fit.ts';
import { chooseLook, listTemplates, lookLine, useTemplate } from './template/store.ts';
import { terminalText } from './template/writers.ts';

// Every string the command prints passes the terminal-text writer at the process boundary.
const rawLog = console.log.bind(console), rawError = console.error.bind(console);
function cliLog(...args: unknown[]): void {
  rawLog(...args.map((a) => (typeof a === 'string' ? terminalText(a) : a)));
}
function cliError(...args: unknown[]): void {
  rawError(...args.map((a) => (typeof a === 'string' ? terminalText(a) : a)));
}

const DECK_STEP_LINES = `  npx zz-deck deck start --out <dir> [--template <folder|name|ours>]
      Begin a talk: a work folder with brief.md, five lines to fill first, and structure.md when the look has a structure.
  npx zz-deck deck outline <doc> [--brief <file>] [--source <file>]...
      The document's headings, each with its address, and its shapes. --brief compares them with the structure
      the brief takes; --source names a text file it was written from, and looks for each of its numbers.
  npx zz-deck deck draft <doc> --brief <file> --out <file>
      A first set of slides from the document, one for each section.
  npx zz-deck deck build <slides.html> --doc <article.md> --lang <tag> --out <file> [--audience-out <file>]
      One offline file from the slides and the document.
  npx zz-deck deck check <file> [--shots <dir>]
      Measure every slide of a built file in a browser on this machine.`;

const DECK_HELP = `zz-deck deck ${VERSION}

${DECK_STEP_LINES}`;

const HELP = `zz-deck ${VERSION}

${DECK_STEP_LINES}
  npx zz-deck layouts [name]
      Every layout with its use and limits; with a name, the markup of that layout, or of the layout that draws a figure type.
  npx zz-deck example <talk|product> --lang <zh-CN|en-US> --out <dir>
      A finished example to read: brief, article, slides.
  npx zz-deck skill [--global]
      Install the agent skill in this project, or with --global in your home folder.
  npx zz-deck template read <their.pptx|their.docx|their.pdf> [--pages <their.pdf>] [--slides <page>[,<page>...]|none] [--font "<face>=<file>@<weight>"]... [--logo <their.svg|their.png>] --out <folder>
      Learn a look from a company's PowerPoint (.pptx, .potx), Word (.docx, .dotx) or PDF (.pdf) file into a new folder:
      PowerPoint gives theme colours and slots, faces and weights, title/body/footer boxes, logos, pictures, text pairs and table form;
      Word gives theme colours, styles, margins, title border, header and footer words, logo and table style;
      PDF gives measured fills, type sizes, embedded face names and page size. --pages <their.pdf>, exported
      from the same PowerPoint or Word file, gives their page pictures; a PDF draws its own pages and needs
      no --pages. --slides names the pages of a PDF that show their slides (panels in the shape of a slide); --slides none says the panels are not their slides. Embedded font files are not extracted from any file, and a PDF does not extract logos or guess garbled words.
      --logo <file> gives their logo as an SVG or PNG; it is used wherever the look places a logo and replaces any logo read from the file.
  npx zz-deck template check <folder>
      Check a template folder: schema, frame, contrast, fonts and house rules.
  npx zz-deck template seal <folder>
      Write the fingerprints, the frame hash and the sealing line into look.json.
  npx zz-deck template proof <folder> --lang <zh-CN|en-US> --out <file>
      Build a proof page: their pages beside ours, the document page and the phone page.
  npx zz-deck template use <folder|name|ours> [--name <name>]
      Keep a sealed template on this computer and make it the default every deck wears; a kept name makes
      that one the default; ours clears the default and deletes nothing.
  npx zz-deck template
      List the kept templates with their folders and mark the default (the files are in ~/.zz-deck;
      DECK_HOME replaces that folder).

  zz-deck --version`;

function argFail(message: string): never {
  cliError(message);
  throw new CliExit('', 2);
}

type Spec = Record<string, 'value' | 'bool' | 'list'>;
interface Parsed { values: Record<string, string | boolean>; lists: Record<string, string[]>; pos: string[]; help: boolean }

function parseArgs(argv: string[], specs: Spec): Parsed {
  const values: Record<string, string | boolean> = {};
  const lists: Record<string, string[]> = {};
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
        if (kind === 'list') (lists[name] ??= []).push(val);
        else values[name] = val;
      }
    } else if (a.startsWith('-') && a.length > 1) {
      argFail(`error: unrecognized arguments: ${a}`);
    } else pos.push(a);
  }
  return { values, lists, pos, help };
}

function requirePos(pos: string[], count: number, what: string): void {
  if (pos.length < count) argFail(`error: the following arguments are required: ${what}`);
  if (pos.length > count) argFail(`error: unrecognized arguments: ${pos.slice(count).join(' ')}`);
}

function required(values: Record<string, string | boolean>, flags: string[]): void {
  const missing = flags.filter((f) => typeof values[f] !== 'string');
  if (missing.length) argFail(`error: the following arguments are required: ${missing.join(', ')}`);
}

const BUILD_HELP = `usage: zz-deck deck build [-h] [--title TITLE] --out OUT [--audience-out AUDIENCE_OUT]
                         [--lang LANG] [--template DIR]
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
  --template DIR        A template folder or a kept template's name. Left out, it is the default of this computer, or our own look when there is none. "ours" always means our own look.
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

/** Every number of the text files a document was written from, looked for in the document. A note: a number can be left out on purpose. */
function sourceNumbers(docPath: string, sources: string[]): void {
  const there = new Set(figuresIn(fs.readFileSync(docPath, 'utf8')));
  for (const source of sources) {
    let text: string;
    try { text = fs.readFileSync(source, 'utf8'); } catch (e) { fail(`Cannot read ${source}. ${pyOsError(e, source)}`); }
    if (text.includes('\u0000')) fail(`${source} is not a text file. --source reads text such as Markdown or notes; compare another kind of file by eye.`);
    const gone = new Map<string, number>();
    let looked = 0;
    text.split(/\r?\n/).forEach((row, i) => {
      // The number of a heading or of a list item counts the text; it is not a fact in it.
      const words = row.replace(/^\s*(?:#{1,6}\s+\d+(?:\.\d+)*[.)\u3001]?\s|\d+[.)\u3001]\s)/, ' ').replace(/https?:\/\/\S+/g, ' ');
      for (const n of figuresIn(words)) { looked += 1; if (!there.has(n) && !gone.has(n)) gone.set(n, i + 1); }
    });
    cliLog(gone.size
      ? `Numbers of ${path.basename(source)}: ${looked} were looked for, and ${gone.size} ${gone.size === 1 ? 'is' : 'are'} not in the document: ${[...gone].map(([n, line]) => `${n} (line ${line})`).join(', ')}. Put each back, or leave it out on purpose and say so in the hand-over.`
      : `Numbers of ${path.basename(source)}: ${looked} were looked for, and each is in the document.`);
  }
}

function commandOutline(docPath: string, brief?: string, sources: string[] = []): void {
  const document = new Document(docPath);
  for (const [level, text, anchor] of document.headings) cliLog(`${'  '.repeat(level - 1)}${text}   #/doc/${anchor}`);
  cliLog(document.report().join('\n'));
  if (document.appendix) cliLog(`Appendix: from "${document.headings.find((h) => h[2] === document.appendix)![1]}" to the end. Its time is not counted in the reading time.`);
  if (sources.length) sourceNumbers(docPath, sources);
  const taken = brief ? briefStructure(briefLook(brief)) : null;
  if (taken) {
    const heads = document.parts.filter((p) => p[0] === 'h') as ['h', number, string, string][];
    const main = mainLevel(heads.map((h) => h[1]).filter((n) => n <= 4));
    let appendix = false;
    const mains = heads.flatMap(([, level, text, anchor]) => { if (anchor === document.appendix) appendix = true; return level === main ? [{ text, appendix }] : []; });
    for (const line of compareOutline(taken.structure, mains)) cliLog(line);
  }
  if (document.errors.length) fail(`Cannot be included yet.\n- ${document.errors.join('\n- ')}`);
  cliLog('It can be included as it is.' + (document.plain.length || document.lost.length || document.long.length
    ? ' Look at each plain list, long paragraph and link named above: fix the ones that are a mistake, and leave the rest.'
    : ' Nothing to fix.'));
}

function commandStart(out: string, template?: string): void {
  const choice = chooseLook(template);
  if (choice.origin === 'given' && choice.label !== 'ours') {
    try { readLook(choice.dir); } catch (e) { fail(`Cannot read the template ${template}. ${e instanceof Error ? e.message : String(e)}`); }
  }
  const p = path.normalize(out);
  if (fs.existsSync(p)) {
    const st = fs.statSync(p);
    if (!st.isDirectory() || fs.readdirSync(p).length) fail(`${p} is not empty. Choose a new folder.`);
  }
  fs.mkdirSync(p, { recursive: true });
  const brief = path.join(p, 'brief.md'), article = path.join(p, 'article.md'), slides = path.join(p, 'slides.html');
  const look = choice.origin === 'default' ? ` ${choice.dir}` : choice.origin === 'given' ? ` ${choice.label === 'ours' ? 'ours' : path.resolve(choice.dir)}` : '';
  // A look with a structure offers it, and leaves it unused until the brief says yes.
  const learned = readLook(choice.dir), structure = hasStructure(learned.structure) ? learned.structure : null;
  const briefText = BRIEF_FILE.replace('Language:\n', `Language:\nTemplate:${look}\n${structure ? 'Structure: no\n' : ''}`)
    .replace('such as zh-CN or en-US.\n-->', `such as zh-CN or en-US.\n${structure ? 'Structure  yes only when this deck is plainly a new edition of the file the look was learned from; otherwise no.\n' : ''}-->`);
  fs.writeFileSync(brief, briefText, 'utf8');
  if (structure) fs.writeFileSync(path.join(p, 'structure.md'), structureFile(structure, learned.source.learnedFrom?.name ?? learned.source.name), 'utf8');
  const offer = structure ? `\nStructure: this look also carries the order of ${terminalText(learned.source.learnedFrom?.name ?? learned.source.name)} (${structureLine(structure)}), written in ${path.join(p, 'structure.md')}. The brief says "Structure: no". Change it to yes only when this deck is plainly a new edition of that file, and then write the article on its skeleton.` : '';
  cliLog(`${pyResolve(brief)}\n${lookLine(choice)}${offer}\nWrite ${article} first from whatever the user gave, or take their Markdown document as it is when deck outline accepts it. Then fill the brief's lines from the article, best effort, and run these two in order:\n`
    + `  npx zz-deck deck outline ${article}${structure ? ` --brief ${brief}` : ''}\n`
    + `  npx zz-deck deck draft ${article} --brief ${brief} --out ${slides}`);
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
  for (const name of files) {
    fs.mkdirSync(path.dirname(path.join(p, name)), { recursive: true });
    fs.copyFileSync(path.join(PAYLOAD, 'examples', key, name), path.join(p, name));
  }
  const template = files.some((f) => f.startsWith('template/')) ? ` --template ${path.join(p, 'template')}` : ' --template ours';
  const slides = path.join(p, 'slides.html'), article = path.join(p, 'article.md'), talk = path.join(p, 'talk.html');
  cliLog(`A finished example in ${pyResolve(p)}: ${files.join(', ')}. It is fictional. Read it for the standard, and copy none of its facts.\n`
    + `  npx zz-deck deck build ${slides} --doc ${article} --lang ${lang}${template} --out ${talk}`);
}

function templateFit(template?: string): { excluded: Set<string>; body: [number, number, number, number] } | null {
  if (!template) return null;
  let rt;
  try { rt = resolveTemplate(template); } catch (e) { fail(`Cannot read the template ${template}. ${e instanceof Error ? e.message : String(e)}`); }
  const body = rt.frame.kinds.content.body.box;
  const excluded = excludedLayouts(guide().slides.map((s) => s.id), body);
  return { excluded: new Set(excluded.map((x) => x.id)), body };
}

function commandList(template?: string): void {
  const { slides } = guide();
  const fit = templateFit(template);
  let chapter: string | null = null;
  const order = [...new Set(slides.map((s) => s.chapter))];
  const sorted = [...slides].sort((a, b) => order.indexOf(a.chapter) - order.indexOf(b.chapter));
  for (const s of sorted) {
    if (fit?.excluded.has(s.id)) continue;
    if (s.chapter !== chapter) {
      chapter = s.chapter;
      cliLog(`\n${chapter}`);
    }
    const draws = meta().layoutFigure[s.id];
    cliLog(`  ${s.id.padEnd(15)} ${s.layout}. ${s.use} Limits: ${s.limits}` + (draws ? ` Figure type: ${draws}.` : ''));
  }
  if (fit) {
    for (const s of sorted) {
      if (!fit.excluded.has(s.id)) continue;
      const need = layoutNeed(s.id);
      cliLog(`Left out for this look: ${s.id} — it needs a body box of at least ${need.w} x ${need.h}, and this look's body box is ${fit.body[2]} x ${fit.body[3]}.`);
    }
  }
}

function commandShow(ids: string[], template?: string): void {
  const { slides, sections } = guide();
  const fit = templateFit(template);
  const byId = new Map<string, [typeof slides[number], string]>();
  slides.forEach((s, k) => byId.set(s.id, [s, sections[k] ?? '']));
  for (const raw of ids) {
    const id = byId.has(raw) ? raw : (meta().figureLayout[raw] ?? raw);
    if (!byId.has(id)) fail(`No layout or figure type "${id}". Run: npx zz-deck layouts`);
    if (fit?.excluded.has(id)) {
      const need = layoutNeed(id);
      fail(`The layout "${id}" is left out for this look: it needs a body box of at least ${need.w} x ${need.h}, and this look's body box is ${fit.body[2]} x ${fit.body[3]}.`);
    }
    const [s, sec] = byId.get(id)!;
    const x = sec.replace(/<svg viewBox=.*?<\/svg>/gs, '<img src="picture.jpg" alt="What the picture shows">');
    cliLog(`<!-- Layout ${s.id}: ${s.layout}. Use it when: ${s.use} Choose another when: ${s.avoid} Limits: ${s.limits} -->\n${x}\n`);
  }
  cliLog('<!-- Every word and number above is about a fictional library: replace all of it.\n'
    + '     After the stage of each slide come its source line and its notes:\n'
    + '     <p class="source">Source: <a href="#/doc/ADDRESS">The heading as the reader sees it</a>, what the numbers are</p>\n'
    + '     <aside class="notes" hidden><p>What the speaker says here.</p></aside> -->');
}

function commandSkill(global: boolean): void {
  const root = path.resolve(global ? os.homedir() : process.cwd());
  try { installSkill(root); }
  catch (e) { cliError(`zz-deck skill: ${e instanceof Error ? e.message : String(e)}`); throw new CliExit('', 1); }
  const skill = path.join(root, '.claude/skills/zz-deck/SKILL.md');
  cliLog(`The zz-deck skill is in ${global ? path.join(os.homedir(), '.agents/skills') + ' and ' + path.join(os.homedir(), '.claude/skills') : '.agents/skills and .claude/skills'}. Codex may need a restart to list it.`);
  cliLog(`To follow it now, read ${skill} and the references beside it: it says how to build what was asked and when it is done.`);
}

async function deckCommand(rest: string[]): Promise<void> {
  if (rest[0] === '--') rest = rest.slice(1);
  if (!rest.length) { cliLog(DECK_HELP); throw new CliExit('', 1); }
  if (rest[0] === '--help' || rest[0] === '-h') { cliLog(DECK_HELP); return; }
  const step = rest[0]!;
  const args = rest.slice(1);
  if (step === 'start') {
    const a = parseArgs(args, { '--out': 'value', '--template': 'value' });
    if (a.help) { cliLog('usage: zz-deck deck start [-h] [--template DIR|NAME|ours] --out DIR'); return; }
    requirePos(a.pos, 0, ''); required(a.values, ['--out']);
    commandStart(a.values['--out'] as string, a.values['--template'] as string | undefined);
    return;
  }
  if (step === 'outline') {
    const a = parseArgs(args, { '--brief': 'value', '--source': 'list' });
    if (a.help) { cliLog('usage: zz-deck deck outline [-h] [--brief FILE] [--source FILE]... doc\n  --brief FILE: compare the headings with the structure of the look, when the brief says "Structure: yes"\n  --source FILE: a text file the document was written from; each of its numbers is looked for in the document'); return; }
    requirePos(a.pos, 1, 'doc');
    commandOutline(a.pos[0]!, a.values['--brief'] as string | undefined, a.lists['--source'] ?? []);
    return;
  }
  if (step === 'draft') {
    const a = parseArgs(args, { '--brief': 'value', '--out': 'value' });
    if (a.help) { cliLog('usage: zz-deck deck draft [-h] doc --brief FILE --out FILE'); return; }
    requirePos(a.pos, 1, 'doc'); required(a.values, ['--brief', '--out']);
    draft({ doc: a.pos[0]!, brief: a.values['--brief'] as string, out: a.values['--out'] as string });
    return;
  }
  if (step === 'build') {
    const a = parseArgs(args, { '--title': 'value', '--out': 'value', '--audience-out': 'value', '--lang': 'value', '--template': 'value', '--doc': 'value', '--doc-lang': 'value' });
    if (a.help) { cliLog(BUILD_HELP); return; }
    requirePos(a.pos, 1, 'slides');
    required(a.values, ['--out']);
    const choice = chooseLook(a.values['--template'] as string | undefined);
    build({
      slides: a.pos[0]!, title: a.values['--title'] as string | undefined, out: a.values['--out'] as string,
      audienceOut: a.values['--audience-out'] as string | undefined, lang: (a.values['--lang'] as string | undefined) ?? 'en',
      template: choice.dir, doc: a.values['--doc'] as string | undefined,
      docLang: a.values['--doc-lang'] as string | undefined,
    });
    cliLog(lookLine(choice));
    for (const h of hiddenInTemplate(a.values['--out'] as string, choice.dir)) cliLog(`${String(h.n).padStart(2, '0')}  ${h.id}  ${h.message}`);
    return;
  }
  if (step === 'check') {
    const a = parseArgs(args, { '--shots': 'value' });
    if (a.help) { cliLog('usage: zz-deck deck check [-h] [--shots DIR] file'); return; }
    requirePos(a.pos, 1, 'file');
    await check({ file: a.pos[0]!, shots: a.values['--shots'] as string | undefined });
    return;
  }
  cliError(`zz-deck: unknown command "deck ${step}"\n\n${DECK_HELP}`);
  throw new CliExit('', 1);
}

async function main(argv: string[]): Promise<void> {
  if (!argv.length) { cliLog(HELP); throw new CliExit('', 1); }
  if (argv[0] === '--version' || argv[0] === '-v') { cliLog(VERSION); return; }
  if (argv[0] === '--help' || argv[0] === '-h') { cliLog(HELP); return; }
  if (argv[0] === '--') argv = argv.slice(1);
  const command = argv[0]!;
  const rest = argv.slice(1);
  if (command === 'deck') {
    await deckCommand(rest);
    return;
  }
  if (command === 'layouts') {
    const a = parseArgs(rest, { '--template': 'value' });
    if (a.help) { cliLog('usage: zz-deck layouts [-h] [--template DIR] [name ...]'); return; }
    const choice = chooseLook(a.values['--template'] as string | undefined);
    const template = choice.origin === 'ours' || (choice.origin === 'given' && choice.label === 'ours') ? undefined : choice.dir;
    if (!a.pos.length) commandList(template);
    else commandShow(a.pos, template);
    return;
  }
  if (command === 'example') {
    const a = parseArgs(rest, { '--lang': 'value', '--out': 'value' });
    if (a.help) { cliLog('usage: zz-deck example [-h] [--lang {zh-CN,en-US}] --out DIR story'); return; }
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
    if (a.help) { cliLog('usage: zz-deck skill [-h] [--global]'); return; }
    requirePos(a.pos, 0, '');
    commandSkill(Boolean(a.values['--global']));
    return;
  }
  if (command === 'template') {
    const sub = rest[0];
    if (sub === 'read') {
      const a = parseArgs(rest.slice(1), { '--out': 'value', '--pages': 'value', '--slides': 'value', '--font': 'list', '--logo': 'list' });
      if (a.help) { cliLog('usage: zz-deck template read [-h] [--pages PDF] [--slides PAGE[,PAGE]|none] [--font "FACE=FILE@WEIGHT"]... [--logo FILE] --out DIR their.pptx|their.docx|their.pdf\n  Reads PowerPoint (.pptx, .potx), Word (.docx, .dotx) or PDF (.pdf) files.\n  --slides PAGES: pages of a PDF that show their slides (slide-shaped panels); \'none\' says the panels are not slides.\n  --pages PDF: a PDF exported from the same PowerPoint or Word file (one page per slide for PowerPoint); a PDF is its own pages and needs none.\n  --logo FILE: their logo as an SVG or PNG; it may be given twice (two variants chosen by the ground of each page) and replaces any logo read from the file.'); return; }
      requirePos(a.pos, 1, 'their.pptx|their.docx|their.pdf'); required(a.values, ['--out']);
      await readTemplate(a.pos[0]!, a.values['--out'] as string, a.values['--pages'] as string | undefined, a.lists['--font'] ?? [], a.lists['--logo'] ?? [], a.values['--slides'] as string | undefined);
      return;
    }
    if (sub === 'proof') {
      const a = parseArgs(rest.slice(1), { '--lang': 'value', '--out': 'value' });
      if (a.help) { cliLog('usage: zz-deck template proof [-h] [--lang zh-CN|en-US] --out FILE folder'); return; }
      requirePos(a.pos, 1, 'folder'); required(a.values, ['--out', '--lang']);
      const lang = a.values['--lang'] as string;
      if (!['zh-CN', 'en-US'].includes(lang)) argFail(`error: argument --lang: invalid choice: '${lang}' (choose from 'zh-CN', 'en-US')`);
      const out = a.values['--out'] as string;
      const folder = a.pos[0]!;
      await writeProof(folder, lang as 'zh-CN' | 'en-US', out);
      return;
    }
    if (sub === 'check' || sub === 'seal') {
      const a = parseArgs(rest.slice(1), sub === 'seal' ? { '--by': 'value', '--at': 'value' } : {});
      if (a.help) { cliLog(`usage: zz-deck template ${sub} [-h]${sub === 'seal' ? ' [--by NAME] [--at ISO]' : ''} folder`); return; }
      requirePos(a.pos, 1, 'folder');
      if (sub === 'check') checkTemplate(a.pos[0]!);
      else sealTemplate(a.pos[0]!, { by: a.values['--by'] as string | undefined, at: a.values['--at'] as string | undefined });
      return;
    }
    if (sub === 'use') {
      const a = parseArgs(rest.slice(1), { '--name': 'value' });
      if (a.help) { cliLog('usage: zz-deck template use [-h] [--name NAME] folder|name|ours\n  Keep a sealed template on this computer and make it the default; a kept name makes that one the default;\n  ours clears the default and deletes nothing.'); return; }
      requirePos(a.pos, 1, 'folder|name|ours');
      useTemplate(a.pos[0]!, a.values['--name'] as string | undefined);
      return;
    }
    if (sub === undefined) {
      listTemplates();
      return;
    }
    if (sub === '--help' || sub === '-h') { cliLog(HELP); return; }
    cliError(`zz-deck: unknown command "template ${sub}"\n\n${HELP}`);
    throw new CliExit('', 1);
  }
  cliError(`zz-deck: unknown command "${command}"\n\n${HELP}`);
  throw new CliExit('', 1);
}

main(process.argv.slice(2)).catch((e: unknown) => {
  if (e instanceof CliExit) {
    if (e.message) cliError(e.message);
    process.exitCode = e.code;
  } else {
    throw e;
  }
});
