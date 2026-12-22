# AGENTS

## Folder map

- `packages/deck/`: the `zz-deck` npm package.
  - `src/`: the TypeScript sources: the command line, the build, the document, draft, assemble, check and agree engines, the guide pages, the sample scene and Python-compatible helpers.
  - `assets/`: the viewer files in JavaScript (`deck.js`, `door.js`, `figures.js`, `remarks.js`, `forms.js`, the CSS, `fonts.html`), `family.json`, `SKILL.md`, `article.md`, `figures.md`, `openai.yaml`, and `locales/`.
  - `payload/`: the built payload (chassis, guidebook, presets, metadata, the skill's files, examples, agents settings), written by the package build and never committed.
  - `dist/`: the compiled bin, written by `tsc` and never committed.
  - `package.json`, `tsconfig.json`, `README.md`, `LICENSE`.
- `checks/`: the check scripts and their samples in `checks/samples/`.
- `scripts/`: `gen.sh`, and `family-snapshot.mjs`.
- `out/`: everything a build or check writes. Never committed: the samples, verification folders and their work folders.

## Commands

From the repository root:

- `npm install` installs the workspace dependencies and `@playwright/test` for the checks.
- `npm run build` compiles `packages/deck` and builds its payload.
- `npm run typecheck` runs `tsc --noEmit` in strict mode on `packages/deck`.
- `sh scripts/gen.sh` builds the package and every sample into `out/`.
- `node checks/parity.mjs` builds the 2.5.1 reference from commit `a369df4` and compares the commands and files of the new `zz-deck` against it.
- `node scripts/family-snapshot.mjs <brand checkout>` rewrites `packages/deck/assets/family.json` from a brand checkout; the path is required and has no default.

The packaged commands (`node packages/deck/dist/cli.js <command>` or `npx zz-deck <command>` once installed):

- `zz-deck deck start --out $W` writes `$W/brief.md`, five lines to fill first.
- `zz-deck deck outline $W/article.md` prints the document's headings with their addresses and shapes, and whether it can be included.
- `zz-deck deck draft $W/article.md --brief $W/brief.md --out $W/slides.html` writes one slide for each section.
- `zz-deck deck build $W/slides.html --doc $W/article.md --lang en-US --out $W/talk.html` builds the file, with the whole document behind the slides.
- `zz-deck deck check $W/talk.html --shots $W/shots` prints what the file's own checks found on each slide.
- `zz-deck layouts` prints every layout with its use and limits.
- `zz-deck layouts <layout or figure type>` prints the markup of a layout, or of the layout that draws a figure type.
- `zz-deck example <talk|product> --lang <zh-CN|en-US> --out $W/example` writes a finished example.
- `zz-deck skill [--global]` installs the agent skill in this project, or with `--global` in the home folder.
- `zz-deck template` is reserved and prints that it comes in a later version, then exits non-zero.
- `zz-deck --help`, `zz-deck deck --help` and `zz-deck --version`.

## Checks

- `sh checks/verify.sh`: runs the commands of the built package as a person runs them: each example through `example`, `deck outline`, `deck draft`, `deck build` and `deck check`, then what `deck build` refuses and what it says when the document's numbers change. It calls `deck check`, which opens a browser.
- `node checks/verify.mjs out <chromium|webkit>`: what a release must do, in one browser engine: every sample opens offline with no script error, every slide passes the file's own checks in that engine, every figure is drawn by every way in, the opening page, the slides and the document lead to each other, a remark is kept, the audience copy holds no notes, a phone gets its column, and paper gets its pages.
- `node checks/parity.mjs`: builds the 2.5.1 reference from commit `a369df4` and runs the same sequence with the new `zz-deck`, comparing messages, exit codes and every file written; prints `same` or `DIFF <file or command>` per comparison and a total.
- `sh checks/install.sh`: packs `packages/deck` with `npm pack`, installs the tarball into an empty temp project, and runs `example`, `deck build`, `deck check` and `skill` from the installed package.
- `node checks/stress.mjs <out.html> <en|zh> <zh source file>`: writes slides that hold every figure and list at the largest size its layout's limits allow. The Chinese words are read from the skill's own zh-CN example, so this file holds none.
- `node checks/census.mjs <deck.html>`: every distinct type size, corner and line weight drawn on the slides, with where each is used.
- `node checks/phonecensus.mjs <deck.html> <width> [engine]`: every figure in a phone's column: the corners, line weights, key marks and type sizes it draws, with the slides that use each.
- `node checks/phonefigs.mjs <deck.html> <out dir> <width> [ids]`: every slide with a figure, as it stands in a phone's column at that width: a picture of each card, sheets of them, and for each figure whether it was drawn, the sizes its words reach, and any label that leaves or touches.
- `node checks/flowpics.mjs <deck-with-document.html> <out dir> [chromium|webkit]`: one talk on a phone held upright, in the order a person meets it, one picture a step, then the phone on its side.
- `node checks/flags.mjs <engine> <deck.html>...`: each deck's own findings in one engine, as the check command reads them: the slides it flags, notes left out.
- `node checks/captioned.mjs <out.png> <picture>=<caption>...`: pictures side by side, each with one line under it saying what the person is doing.
- `node checks/uprightways.mjs <deck-with-document.html> [chromium|webkit]`: every way to a slide on a phone held upright, and whether the column stays the one view after each.

A browser check needs a local Chrome-family browser or Playwright's browsers. `check` uses a Chrome, Chromium, Edge or Brave already on the machine (or the path in `DECK_BROWSER`); the `.mjs` checks use Playwright's browsers through the root `package.json` dev dependency.

How a release is made and where it goes is not decided yet.
