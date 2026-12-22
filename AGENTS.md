# AGENTS

## Folder map

- `src/`: the engine and the package's own files: `assemble.py`, `markdown.py`, `draft.py`, `check.py`, `agree.py`, the viewer scripts and styles, `fonts.html`, `build.mjs`, `guide.mjs`, `scene.mjs`, `family.json`, `SKILL.md`, `article.md`, `figures.md`, `openai.yaml`, and `locales/` (the example stories and draft words).
- `checks/`: the check scripts and their samples in `checks/samples/`.
- `scripts/`: `gen.sh`, and `family-snapshot.mjs`.
- `out/`: everything a build or check writes. Never committed: `out/zz-deck/` (the package), `out/zz-deck.zip`, `out/ZZ-Deck-Guidebook.html`, the samples and verification folders.

## Commands

From the repository root:

- `node src/build.mjs` builds the package from `src/` into `out/zz-deck/`, `out/zz-deck.zip` and `out/ZZ-Deck-Guidebook.html`.
- `sh scripts/gen.sh` builds the package and then every sample into `out/`.
- `node scripts/family-snapshot.mjs <brand checkout>` rewrites `src/family.json` from a brand checkout; the path is required and has no default.

The skill's commands run from the built package folder (`out/zz-deck`), with Python 3:

- `python3 assemble.py start --out $W` writes `$W/brief.md`, five lines to fill first.
- `python3 assemble.py outline $W/article.md` prints the document's headings with their addresses and shapes, and whether it can be included.
- `python3 assemble.py draft $W/article.md --brief $W/brief.md --out $W/slides.html` writes one slide for each section.
- `python3 assemble.py build $W/slides.html --doc $W/article.md --lang en-US --out $W/talk.html` builds the file, with the whole document behind the slides.
- `python3 assemble.py check $W/talk.html --shots $W/shots` prints what the file's own checks found on each slide.
- `python3 assemble.py list` prints every layout with its use and limits.
- `python3 assemble.py show <layout or figure type>` prints the markup of a layout, or of the layout that draws a figure type.
- `python3 assemble.py example <talk|product> --lang <zh-CN|en-US> --out $W/example` writes a finished example.

## Checks

- `sh checks/verify.sh`: runs the commands of the package `gen.sh` built in `out/zz-deck` as a person runs them: each example through example, outline, draft, build and check, then what build refuses and what it says when the document's numbers change. It calls `check`, which opens a browser.
- `node checks/verify.mjs out <chromium|webkit>`: what a release must do, in one browser engine: every sample opens offline with no script error, every slide passes the file's own checks in that engine, every figure is drawn by every way in, the opening page, the slides and the document lead to each other, a remark is kept, the audience copy holds no notes, a phone gets its column, and paper gets its pages.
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
