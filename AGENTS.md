# AGENTS

## Folder map

- `packages/deck/`: the `zz-deck` npm package.
  - `src/`: the TypeScript sources: the command line, the build, the document, draft, assemble, check and agree engines, the guide pages, the sample scene, the template schema, loader, renderer, checker, the learned-look font subsetter (`subset.ts`), and Python-compatible helpers.
  - `assets/`: the viewer files in JavaScript (`deck.js`, `door.js`, `figures.js`, `remarks.js`, `forms.js`, the CSS), `templates/` (our look `general` and the pigment looks), `standins/` (the package stand-in serif and mono fonts with their licences), `template/schema/`, `family.json`, `SKILL.md`, `article.md`, `figures.md`, `openai.yaml`, and `locales/`.
  - `payload/`: the built payload (templates, chassis, guidebook, metadata, pdf.js, the HarfBuzz subsetter with the harfbuzzjs licence and HarfBuzz's COPYING, the skill's files, examples, agents settings), written by the package build and never committed.
  - `dist/`: the compiled bin, written by `tsc` and never committed.
  - `package.json`, `tsconfig.json`, `README.md`, `LICENSE`, `NOTICE`, `CHANGELOG.md`.
- `checks/`: the check scripts and their samples in `checks/samples/`.
- `scripts/`: `gen.sh`, `release.mjs`, and `family-snapshot.mjs`.
- `out/`: everything a build or check writes. Never committed: the samples, verification folders and their work folders.

## Commands

From the repository root:

- `npm install` installs the workspace dependencies and `@playwright/test` for the checks.
- `npm run build` compiles `packages/deck` and builds its payload.
- `npm run typecheck` runs `tsc --noEmit` in strict mode on `packages/deck`.
- `sh scripts/gen.sh` builds the package and every sample into `out/`.
- `node checks/parity.mjs` builds the 2.5.1 reference from commit `a369df4` and compares the commands and files of the new `zz-deck` against it.
- `node scripts/family-snapshot.mjs <brand checkout>` rewrites `packages/deck/assets/family.json` from a brand checkout, colours keyed by pigment with `icons`, `light` and `base`; the path is required and has no default.
- `node scripts/sample-set.mjs --out <dir> [--pack <zz-deck tarball>]` installs zz-deck from the packed tarball (or builds and packs this tree), then builds, checks with shots and proves the agreed sample in `checks/samples/sample-set/` in our look and the six company looks in zh-CN and en-US (14 decks), writes `<dir>/manifest.json` with relative paths, origins and check results (plus `looks[].given` and six `looks[].facts` rows for each company look, each language's `phone.png` of the opening page at 390 x 844 at 2x, and top-level `article` counts of the text the package's own document reader renders, with `article.md` copied to `article/<lang>.md`), and exits non-zero unless every deck passes; run it through `browser-slot.mjs`.

The packaged commands (`node packages/deck/dist/cli.js <command>` or `npx zz-deck <command>` once installed):

- `zz-deck deck start --out $W` writes `$W/brief.md`, its lines to fill first, including which template to build with (empty means ours).
- `zz-deck deck outline $W/article.md` prints the document's headings with their addresses and shapes, and whether it can be included.
- `zz-deck deck draft $W/article.md --brief $W/brief.md --out $W/slides.html` writes one slide for each section.
- `zz-deck deck build $W/slides.html --doc $W/article.md --lang en-US --out $W/talk.html` builds the file, with the whole document behind the slides; `--template <folder>` draws it in a template's look (left out: ours). For a learned look it cuts the look's fonts to the characters the built file draws (slides, document, notes, the viewer's words in that language, printable ASCII and common Chinese punctuation), leaves out a face that draws nothing and cuts a variable face to the weights used, embedding WOFF cut with the bundled HarfBuzz subsetter; a font it cannot cut (for example WOFF2 input) is embedded whole with one line naming the file and its size. It prints the size of each file it wrote, and over 8 MB adds one line naming the largest part.
- `zz-deck deck check $W/talk.html --shots $W/shots` prints what the file's own checks found on each slide.
- `zz-deck layouts` prints every layout with its use and limits.
- `zz-deck layouts <layout or figure type>` prints the markup of a layout, or of the layout that draws a figure type.
- `zz-deck example <talk|product> --lang <zh-CN|en-US> --out $W/example` writes a finished example.
- `zz-deck skill [--global]` installs the agent skill in this project, or with `--global` in the home folder.
- `zz-deck template read <their.pptx|their.docx|their.pdf> [--pages <their.pdf>] [--font "<face>=<file>@<weight>"]... [--logo <their.svg|their.png>] --out <folder>` learns a look from a PowerPoint (`.pptx`, `.potx`), Word (`.docx`, `.dotx`) or PDF (`.pdf`) file into a new folder. PowerPoint reads theme colours and slots, faces and weights, title, body and footer boxes, logos, pictures, text pairs and table form; Word reads theme colours, styles, page margins, title border, header and footer words, logo and table style; a PDF measures fill colours, their areas and the pages they appear on with transforms, type sizes, embedded face names and page size, leaving out a colour seen once in a small area with a note. Each face's class (sans, serif or mono) is read from the file (PDF descriptor flags, Word `fontTable.xml`, PowerPoint `pitchFamily`/`panose`), and a face with no usable file takes the package stand-in of that class (Sora, Source Serif 4 or JetBrains Mono), with a `--font` line printed for each stand-in. Word and PDF turn the page into slide positions by one fixed rule and record each measurement. `--pages <their.pdf>` is a PDF exported from the same PowerPoint or Word file (one page per slide for PowerPoint) drawn into `theirs/` with pdf.js in the browser found for `deck check`; without it no page pictures are written, and a PDF is its own pages and needs no `--pages`. `--logo <file>` takes a logo as an SVG or PNG for any input, checks it like any other logo in a look, copies it into `pictures/`, records it `from: given`, and uses it wherever the look places a logo (the read logo is then left out with a note). Embedded font files are not extracted, and a PDF does not extract logos (give one with `--logo`) or guess garbled words.
- `zz-deck template check <folder>` checks a template folder and refuses each fault by file and item, including unsafe values, paths, symlinks and bad image or SVG files; `deck build` runs it first.
- `zz-deck template proof <folder> --lang <zh-CN|en-US> --out <file>` builds a proof page: their pages beside ours for each kind, the document page and the phone page, every source and note.
- `zz-deck template seal <folder>` writes the fingerprints, frame hash, sealing line and a sample deck showing every layout into the look folder.
- `zz-deck layouts --template <folder>` lists the layouts that fit that look's body box, and names each one left out and why.
- `zz-deck template` alone is reserved and prints that it comes in a later version, then exits non-zero.
- `zz-deck --help`, `zz-deck deck --help` and `zz-deck --version`.

## Look and feel, and capabilities

- **R1.** A template folder holds look and feel only. Nothing in it names, switches, configures or styles a feature. There is no free CSS in a template.
- **R2.** A capability reads the look only through the fixed list of names: the named colours and faces, the frame positions and the shell names. A new capability may use only names already on that list.
- **R3.** A capability never changes a look value. A check measures and says. A value `read` or `measured` from a company's file stays theirs and is a note with its measurement, never a refusal; the standard binds only `ours` and `chosen` values and pairings we make ourselves.

The full statement, with R4 and the one list of capabilities, is in `docs/spec.md`.

## Checks

- `sh checks/verify.sh`: runs the commands of the built package as a person runs them: each example through `example`, `deck outline`, `deck draft`, `deck build` and `deck check`, then `template check` and `template seal` with every refusal sample and the dark test template, learned-look font cutting (WOFF from TrueType, whole WOFF2 with its named line, deterministic bytes, the size report and the line naming the largest part over 8 MB), the colour-literal grep over the engine files, what `deck build` refuses and what it says when the document's numbers change, draft tables drawn as bars or columns, repetition flags, hidden source lines, article table and figure notes, and every id in the skill's claim table. It calls `deck check`, which opens a browser.
- `node checks/verify.mjs out <chromium|webkit>`: what a release must do, in one browser engine: every sample opens offline with no script error, every slide passes the file's own checks in that engine, every figure is drawn by every way in, the opening page, the slides and the document lead to each other, a remark is kept, the audience copy holds no notes, a phone gets its column, and paper gets its pages.
- `node checks/parity.mjs`: builds the 2.5.1 reference from commit `a369df4` and runs the same sequence with the new `zz-deck`, comparing messages, exit codes and every file written; prints `same` or `DIFF <file or command>` per comparison and a total.
- `node checks/baseline.mjs`: builds every sample at `28103d9` and with this tree (ours and each pigment look as templates) and compares in Chromium a picture of every slide, the opening page and the document page, pixel for pixel; prints `same` or `DIFF <deck> <view>` and a total. Run it through `browser-slot.mjs`.
- `node checks/template-read.mjs`: reads each company sample (PowerPoint, Word or PDF) twice, compares every file except `theirs/*.png` byte for byte, and matches the read values against each sample's `facts.md`.
- `node checks/template-proof.mjs`: reads each company sample, runs the stand-in agent pass, seals and checks it, and writes `out/proofs/<id>/proof-en-US.html` and `proof-zh-CN.html` (opens the browser for screenshots; run through `browser-slot.mjs`).
- `node checks/samples/inputs/make.mjs`: writes the fictional input fixtures under `checks/samples/inputs/` for the six companies in `zh-CN` and `en-US`: `brief.md`, `plain.pptx`, `long.docx`, `long.pdf`, `notes.txt`, and `empty.md` per language; two runs write the same bytes.
- `node checks/trials.mjs --agent <claude|codex> --company <id|all> --lang <zh-CN|en-US|all> --input <kind|all> --runs <n> --out <dir>`: runs headless agents on each input in a fresh project with the packed skill, keeps the transcript, deck, article (only the file named by `--doc` in the last `deck build` that wrote the deck, read from the transcript, or none), check and slide pictures, writes `summary.json` and `summary.txt` (with slides, composition counts and figures per deck); `node checks/trials.mjs read <dir>` has one reader answer the four questions from the pictures.
- `node checks/template-decks.mjs`: reads every company sample into a look, runs the stand-in agent pass and seals it, builds the talk, the product and a cover-only deck with the literal cover titles in `zh-CN` and `en-US` through that look and runs `deck check` on each, and runs `deck check` on the look's sealed every-layout sample deck, printing pass or each flag per deck and a total (run through `browser-slot.mjs`).
- `sh checks/install.sh`: packs `packages/deck` with `npm pack`, installs the tarball into an empty temp project, and runs `example` (talk and product, the product one with its template), `template read`/`proof`/`check`/`seal`, `deck build`, `deck check` and `skill` from the installed package.
- `node checks/stress.mjs <out.html> <en|zh> <zh source file>`: writes slides that hold every figure and list at the largest size its layout's limits allow. The Chinese words are read from the skill's own zh-CN example, so this file holds none.
- `node checks/census.mjs <deck.html>`: every distinct type size, corner and line weight drawn on the slides, with where each is used.
- `node checks/phonecensus.mjs <deck.html> <width> [engine]`: every figure in a phone's column: the corners, line weights, key marks and type sizes it draws, with the slides that use each.
- `node checks/phonefigs.mjs <deck.html> <out dir> <width> [ids]`: every slide with a figure, as it stands in a phone's column at that width: a picture of each card, sheets of them, and for each figure whether it was drawn, the sizes its words reach, and any label that leaves or touches.
- `node checks/flowpics.mjs <deck-with-document.html> <out dir> [chromium|webkit]`: one talk on a phone held upright, in the order a person meets it, one picture a step, then the phone on its side.
- `node checks/flags.mjs <engine> <deck.html>...`: each deck's own findings in one engine, as the check command reads them: the slides it flags, notes left out.
- `node checks/captioned.mjs <out.png> <picture>=<caption>...`: pictures side by side, each with one line under it saying what the person is doing.
- `node checks/uprightways.mjs <deck-with-document.html> [chromium|webkit]`: every way to a slide on a phone held upright, and whether the column stays the one view after each.
- `sh checks/release.sh`: in a throwaway clone with a local bare remote, runs `scripts/release.mjs --dry-run` through every refusal (dirty tree, branch other than master, bad version form, lower version, existing tag, empty `## [Unreleased]`, non-fast-forward `release-deck`) and a good case, then a real release with `ZZ_RELEASE_SKIP_WAIT=1` and checks the commit, tag, `release-deck` and changelog. `ZZ_RELEASE_SKIP_WAIT=1` is used only by this check to skip the registry and GitHub Release wait.

A browser check needs a local Chrome-family browser or Playwright's browsers. `check` uses a Chrome, Chromium, Edge or Brave already on the machine (or the path in `DECK_BROWSER`); each launch has an upper bound of 180 seconds (`DECK_CHECK_LIMIT_MS` overrides it for a test), and when a launch passes the limit it ends as Not run rather than waiting on. The `.mjs` checks use Playwright's browsers through the root `package.json` dev dependency.

## Release

- `node scripts/release.mjs <x.y.z>` rehearses and refuses a dirty tree, a current branch other than `master`, a bad or lower version, an existing tag, an empty `## [Unreleased]` in `packages/deck/CHANGELOG.md`, or a `release-deck` branch that would not move by fast-forward; `--dry-run` prints the plan and changes nothing. A real run writes the version into the changelog with a new empty `## [Unreleased]` above it, `packages/deck/package.json` and `package-lock.json`; commits `release: deck <x.y.z>`; pushes `master`; tags `v<x.y.z>` and pushes the tag; moves and pushes `release-deck`; then waits at most 20 minutes for `zz-deck@<x.y.z>` under dist-tag `next` and GitHub Release `v<x.y.z>`. `ZZ_RELEASE_SKIP_WAIT=1` skips that wait and is used only by `checks/release.sh`.
- `.github/workflows/release.yml` runs on a push to `release-deck` and by hand on `workflow_dispatch`. Its `checks` job runs `verify.sh`, the browser checks, `install.sh` and `parity.mjs` for both triggers. The `release` job runs only on a push: it refuses unless the pushed commit carries tag `v<x.y.z>` matching `packages/deck/package.json`, packs once, publishes that tarball to npm under dist-tag `next` using the repository secret `NPM_TOKEN` in the `npm` environment that only the `release-deck` branch may use, and creates GitHub Release `v<x.y.z>` from that version's changelog section. A manual run runs the check job only, with no tag check, publish or GitHub Release. Provenance is off while the repository is private and is added when it goes public. Its actions are pinned to full commit SHAs; a re-run skips the npm publish step when that version is already on the registry.
- `.github/workflows/promote.yml` is run by hand with `version`: it refuses unless `zz-deck@<version>` exists, runs `npm dist-tag add zz-deck@<version> latest` with the same secret and environment, and prints the dist-tags after. `next` is published first; `latest` moves only after the demo names that version.
