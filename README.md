# zz-deck

zz-deck is a TypeScript npm package and agent skill: it creates or revises a standalone offline HTML presentation for any product, company or topic, with the full document behind it in the same file. Use it for product demos, launches, proposals, reviews, spec walkthroughs, pitches and talks, with a template that sets its look, speaker notes, reader remarks, a separate audience copy and print-to-PDF support. An agent makes a deck through the skill's commands, one step feeding the next: article, brief, draft, edit, build, check and hand over.

The built deck needs no repository or network. Python is no longer needed.

Run directly, without an agent, the commands give you a first draft: fill the brief's lines yourself; `deck draft` leaves a TO DO slide for each section no layout fits, and `deck build` refuses those until they are settled in the HTML. Turning each slide into one claim is the agent's work.

## Layout

- `packages/deck/`: the `zz-deck` npm package. Its TypeScript sources are in `packages/deck/src/`; `packages/deck/assets/` holds the viewer scripts and styles, templates (our look `general`, the pigment looks and their fonts), template schemas, family snapshot, skill documents and example stories; its build writes `packages/deck/payload/` and `packages/deck/dist/`. The package contains no family app name or mark.
- `docs/`: the specification, including the template schema and the rules separating look and feel from capabilities.
- `checks/`: the check scripts and their samples.
- `scripts/`: `gen.sh` and the family snapshot script.
- `out/`: everything a build or check writes. Never committed.

## Build

Requires Node 22.18 or newer. From the repository root:

```sh
npm install
npm run build
npm run typecheck
```

`npm run build` compiles the package into `packages/deck/dist/` and builds its payload in `packages/deck/payload/`.

## Commands

```sh
npx zz-deck deck outline $W/article.md
npx zz-deck deck start --out $W
npx zz-deck deck draft $W/article.md --brief $W/brief.md --out $W/slides.html
npx zz-deck layouts
npx zz-deck layouts finding
npx zz-deck deck build $W/slides.html --doc $W/article.md --lang en-US --out $W/talk.html
npx zz-deck deck check $W/talk.html --shots $W/shots
npx zz-deck example product --lang en-US --out $W/example
npx zz-deck skill
npx zz-deck template read $W/their.pptx --pages $W/their.pdf --out $W/look
npx zz-deck template read $W/their.docx --pages $W/their.pdf --out $W/look
npx zz-deck template read $W/their.pdf --out $W/look
npx zz-deck template read $W/their.pdf --logo $W/their-logo.svg --out $W/look
npx zz-deck template check $W/template
npx zz-deck template seal $W/template
npx zz-deck template proof $W/look --lang en-US --out $W/proof.html
npx zz-deck template
```

`deck outline` prints every heading with its address and says whether the document can be included. `deck start` writes `$W/brief.md`, its lines to fill (including which template to build with; empty means ours). `deck draft` writes one slide for each section. `layouts` gives every layout and its markup. `deck build` puts the document whole into the file, and with `--doc` checks that every number on a slide is found in the sections its source line cites. `deck check` opens the built file in a Chrome-family browser already on the machine and prints what the file's own checks found. `example` writes a finished example of all of it: two stories, `talk` and `product`, each in `zh-CN` and `en-US`. They are fictional; read one for the standard and copy none of its names, facts or figures. `skill` installs the skill into `.agents/skills/zz-deck` and `.claude/skills/zz-deck`, or with `--global` in the home folder. `template read` learns a look from a company's PowerPoint (`.pptx`, `.potx`), Word (`.docx`, `.dotx`) or PDF (`.pdf`) file into a new folder. A PowerPoint or Word file takes `--pages <their.pdf>`, a PDF exported from the same file by their software (one page per slide for PowerPoint), for their page pictures in `theirs/`; without it no page pictures are written. A PDF is its own pages and needs no `--pages`. PowerPoint gives theme colours and slots, faces and weights, title, body and footer boxes, logos, pictures, text pairs and table form; Word gives the theme's 12 colours, styles (face, size, colour, weight, capitals, tracking), page margins, title border, header and footer words, logo and table style; a PDF gives measured fill colours, their areas and the pages they appear on, with transforms, type sizes, embedded face names and page size (a colour seen once in a small area is left out of the named colours with a note). `--logo <file>` gives a logo as an SVG or PNG for any input; it is checked like any other logo in a look, copied into the look folder, recorded `from: given`, replaces a logo read from the file, and is used wherever the look places a logo. Word and PDF turn the page into slide positions by one fixed rule and record each measurement. Embedded font files are not extracted from any file (a PDF names a stand-in face unless `--font` supplies one), and a PDF does not extract logos (pass one with `--logo`) or guess garbled words; a scanned PDF leaves almost every value ours. Pages are drawn with pdf.js in the browser the package already finds for `deck check`. `template check` checks a template folder, `template proof` writes their pages beside ours in one HTML file in either language, and `template seal` writes the fingerprints, frame hash, seal and a sample deck showing every layout. `template` alone is reserved and comes in a later version. `layouts --template <folder>` leaves out a layout that does not fit the look's body box and names it. `deck build --template <folder>` draws the deck in a template's look; left out, it uses our own. The package ships our look `general` (Azurite) and nine pigment looks, `cinnabar`, `malachite`, `viridian`, `verdigris`, `green-earth`, `indigo`, `cobalt-violet`, `tyrian-purple` and `ink`; other looks are learned from a company's file with `template read`.

From this repository, `npm exec --workspace packages/deck -- zz-deck --version` runs the built bin, or `node packages/deck/dist/cli.js --version`; add the command and its arguments after `zz-deck` or the script path.

See `packages/deck/README.md`, `packages/deck/assets/SKILL.md`, `packages/deck/assets/article.md` and `packages/deck/assets/figures.md` for the full guide.
