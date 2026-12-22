# zz-deck specification

zz-deck builds one offline HTML file from slides and a Markdown document, and installs the skill that tells an agent how to make them. This document holds what it does: its functions, data, interfaces, limits, and who may do what.

## Look and feel, and capabilities

The owner's rule (2026-12-22): keep look and feel apart from capabilities and features.

- **R1. A template folder holds look and feel only.** Nothing in a template names, switches, configures or styles a feature. Its fixed files are `look.json`, `fonts/`, `pictures/` and `theirs/`; material-only looks carry `look.json` and pictures, and take our frame and fonts. There is no free CSS in a template: placement cannot be written at all.
- **R2. A capability reads the look only through the fixed list of names.** A capability uses the named colours and faces of `look.json`'s `material`, the positions of its `frame` and its shell names. A new capability may use only names already on that list, so a template sealed today works with every later version.
- **R3. A capability never changes a look value.** `deck check` measures and says. A value `read` or `measured` from a company's file stays theirs even where it is under our standard; it is reported as a note with its measurement, never as a finding or a refusal, and a person decides. Our standard (4.5:1 for text, 3:1 for words at 60 px or more on the canvas, and the 18 px floor for type) binds only `ours` and `chosen` values and pairings we make ourselves (one of their colours on a ground they never put it on). A pair counts as theirs only when the words and the ground come from the same place in their file: its `textPairs` entry and both values are `read` or `measured`.
- **R4. Capabilities are listed in one place and are the same for every template.** The list: keyboard and shortcuts; navigation and the Contents panel; the document behind the slides; search; remarks; the phone's reading column; print; the audience copy without notes; the viewer's language; every check. No template can add, remove, rename or configure one.

## Template

A look is a folder with a fixed schema. The folder holds one `look.json` and the folders `fonts/`, `pictures/` and `theirs/`. The schema is written here, as one JSON Schema file `packages/deck/assets/template/schema/look.schema.json`, and as TypeScript types in `packages/deck/src/template/types.ts`.

`look.json` has four sections: `source`, `frame`, `material` and `house`. Every design value in `frame` and `material` is an object with `value` (or `box` for `[x, y, w, h]`) and `from`: one of `read`, `measured`, `chosen` or `ours`. A `chosen` value also names a `page` file in `theirs/`. Every value is validated for its format and every file reference stays inside the look folder (symbolic links are refused). Every logo, picture and font enters the deck only as a data URL in an `img` attribute or a CSS `url()`, never as markup; a logo SVG is checked to be well formed and refused when it is not, and a browser runs no script and loads nothing from an SVG drawn as an image. No type size is stored: the engine's type scale draws every word, and the face, weight, capitals and tracking stay the look's. Every string of a look that reaches the deck goes through one named writer for its context: an HTML text writer, an HTML attribute writer, a CSS string writer, or a CSS keyword/number writer. Family names take only letters, digits, spaces and hyphens up to 64 characters; face weights take 100 to 900 in steps of 100; face styles take `normal` or `italic`; licence text is never raw in the document but base64 inside a JSON script and decoded where shown. `template check` refuses a value a writer cannot take. `verify.mjs` fuzzes every string of a sealed look against three script payloads and the licence file, and fails on any script that runs.

### `source`

| Field | Meaning |
|---|---|
| `id` | Lower-case letters, digits and hyphens. Our own look is `general`. |
| `name` | The look's name. |
| `learnedFrom` | `{ name, sha256 }` of the company's file, or `null` when learned from none. |
| `materialOnly` | `true` for a material-only look (material, house and pictures only; our frame and fonts; `frame` is `null`). |
| `frameHash` | sha256 of the canonical `frame` section, so a frame changed after it was written is refused; `null` for a material-only look. |
| `fingerprint` | sha256 of every file in the folder keyed by relative path, written by `template seal`. `look.json`'s own entry is computed over `look.json` with its fingerprint and sealed fields empty. |
| `sealed` | `{ by, at }`, who sealed the look and when; empty strings until sealed. |

### `frame`

`canvas` is `[1440, 810]`. `kinds` has four kinds: `content`, `cover`, `dark` (a dark slide) and `section` (a chapter opener). Each kind carries, every value with `from`:

- `ground`: a colour name from `material`; `dark`: whether the ground is dark.
- `title`: `box [x, y, w, h]`, the title's place; its size comes from the engine's type scale.
- `body`: `box [x, y, w, h]`, where the slide's layout draws. The body box must be at least 720 x 360 canvas pixels, the smallest box the engine's layouts need.
- `logos`: zero or more logo slot boxes.
- `label`: `box` and `text`: the required label, copied word for word; empty when none is required.
- `titleMark`: a box for the accent mark by the title, or `null`.
- `page`: the page number box; `source`: the source line box.
- `shapes`: rect or ellipse shapes `{ rect, fill, radius?, ellipse? }`; `pictures`: `{ file, box, fit? }`; `fixed`: fixed words a layout writes itself, each `{ box, text }`.

The frame does not hold layouts of the look's own: inside the body area the arrangement is always the engine's, drawn in this look. `not_drawn` lists in words what was met in their file and not drawn, one line each (including a layout of theirs met in the file: `their layout <name>: arranged by our layouts`).

Every box must lie inside the canvas. The engine draws the frame as real elements, never a background picture or CSS `content`: the logo, the required label, the title mark, the page number and the source line are slots placed on the slide, in the phone's reading column, in the document view and in print; the document view draws the light logo, title mark and label as real elements when the look has them.

### `material`

All top-level names are fixed: `colors`, `faces`, `stacks`, `parts`, `forms`, `textPairs`, `corners`, `shell`, `logos`, and `theme` for the colour slots and names a learned look read from their file. Any other name is not in the schema.

- **`colors`**: the fixed colour names, each a `{ value, from }`: `ink`, `white`, `shell`, `paper`, `quiet`, `hair`, `accent`, `deep`, `mid`, `pale`, `mist`, `whisper`, `part-line`, `part-1` to `part-4`, `focus`, `press`, `emphasis`, `on-deep` and its variants (`on-deep-rule`, `on-deep-way`, `on-deep-axis`, `on-deep-muted`, `on-deep-lede`, `on-deep-border`, `on-deep-hover`, `on-deep-piece`, `on-deep-hit`), `shadow-slide-1`, `shadow-slide-2`, `shadow-button`, `shadow-frame-1`, `shadow-frame-2`, `shadow-app`, `shadow-pop`, `shadow-keys`, `shadow-doc`, `shadow-keys-edge`, `shadow-chip`, `field-line`, `presenting`, `backdrop`, `disabled`, `transparent`.
- **`faces`**: the font families. Each has `family`, `standIn`, `standsFor` (required when `standIn` is true: the face it stands in for) and `weights`; each weight has `weight`, `style`, `file` (a file in `fonts/`) and `licence` (a licence file in `fonts/`). Every font file must have a licence, either by its weight's `licence` or a sibling `<file>.license`.
- **`stacks`**: the five CSS face stacks: `sans`, `display`, `figure`, `doc`, `mono` (code).
- **`parts`**: which named value each part takes: `title` (colour, face, weight), `label` (colour, face, weight), `keyCard` (ground, ink, rule, em), `tableHead` (colour, ground, rule), `figureMain` (colour), `cornerFactor` (number: 1 round, 0 square, scaling every corner a figure draws), `figureFace` (a stack name), `emphasis` (colour), `mark` (colour).
- **`forms`**: closed lists: `numbers` is `rules`, `tiles`, `ledger` or `strip`; `table` is `rules`, `fill`, `grid` or `zebra`; `sectionMark` is `bar` or `rule`.
- **`textPairs`**: for each kind (`content`, `cover`, `dark`, `section`), the words' colour and their ground for `title`, `body` (subtitle or body) and `footer`, each pair with its own `from` (and `page` when `chosen`). Our contrast standard binds only `ours` and `chosen` pairs and our own pairings; a `read` or `measured` pair whose colour and ground are both `read` or `measured` and which is under the standard is printed as a note with its ratio, never refused.
- **`corners`**: the fixed corner names (`card`, `r2`, `r3`, `control`, `tile`, `box`, `chip`, `tiny`, `panel`, `code`, `small`, `sheet`, `pill`, `circle`, `reading`, `node-end`, `sheet-top`, `small-top`, `r2-top`, `r2-bottom`, `ctl`), each a CSS length or corner shorthand.
- **`shell`**: the viewer's own names so a dark look never makes its bar unreadable: `bar` (ground, ink, quiet, disabled, line, press, activeGround, activeInk, activeShadow, activeShadow2, primaryGround, primaryInk, primaryHover, primaryBorder, focus, fieldLine, presenting, backdrop, frameGround, frameShadow1, frameShadow2, pale, mid, mist), `door` (the opening page: ground, ink, muted, lede, piece, border, hover, plateGround, plateInk, wayGround, wayInk, wayHover, focus, lit), `doc` (the document view: ground, ink, quiet, rule, accent, deep, mid, pale, mist, whisper, shell, press, focus, tileGround, tileInk, tileMuted, tileLede, tileHover, tileHit, tileBorder, figureGround, shadow1, shadow2, keysShadowEdge, keysShadow, remarkShadow, popShadow, fieldLine, backdrop).
- **`logos`**: two logos, `light` (for a light ground) and `dark` (for a dark ground), each `{ kind: none | img | text, file?, text?, alt? }`. An `img` logo is drawn as `<img src="data:...">` in the slides, opening page, document view and audience copy, including an SVG file; there is no inline SVG logo kind.

### `house`

An array of at most ten lines. Each line is `<page> | <layout> | <rule>`: the page of theirs it comes from (a file in `theirs/`; `ours` when learned from none), the engine layout it applies to (an id from `zz-deck layouts`, `*` for every layout, or `replaced <thing>` for a line replacing a habit of theirs), and the rule.

### `fonts/`, `pictures/`, `theirs/`

`fonts/` holds each face file with its licence. `pictures/` holds logos and frame pictures. `theirs/` holds pictures of their pages; a look learned from a file with no pictures in `theirs/` cannot be sealed. Ours, learned from none, is exempt.

### Commands

- `zz-deck deck build ... --template <folder>` draws a deck in a look; with no `--template` it uses our own look in `packages/deck/assets/templates/general/`. It runs the same check as `template check` first and refuses a look that fails it. The built file records the look's `id` and seal in its `<meta name="zz-template">` and `<meta name="zz-template-seal">` tags.
- `zz-deck template check <folder>` checks a look and refuses, naming the file and the item: a missing or changed file against the fingerprint; a frame changed since written; a box outside the canvas; a content body box smaller than 720 x 360; a name not in the schema; a value that is not its format (hex colour or `transparent`, plain font stack, CSS length corner, numeric weight and corner factor); a file reference outside the look folder or any symbolic link; a logo that is not a known image type or is a well-formed SVG check that fails (every logo enters the deck only as an `img` data URL, never as markup); low contrast for our or chosen pairs and our own pairings; a face with no file; a chosen item with no page of theirs; `house` over ten lines or naming a layout the engine does not have; a stand-in face with no face it stands in for; a font file with no licence; a look learned from a file with no pictures in `theirs/`. A read or measured pair under our standard (4.5:1 for text, 3:1 for a title of 60 px or more) is printed as a note giving its ratio, never refused or changed. More than 8 layouts left out for the body box is a note too.
- `zz-deck template read <their.pptx> [--pages <their.pdf>] [--font "<their face>=<file>@<weight>"]... --out <folder>` learns a look into a new or empty folder: `look.json` (frame boxes scaled to 1440 x 810, theme colours and slots, faces and weights, text pairs read only where words and ground come from the same place, the table form, logos, pictures), `fonts/`, `pictures/` and `theirs/page-N.png`. The `--pages` PDF exported by their own software must have one page per slide and is drawn with pdf.js in the browser `deck check` finds (`DECK_BROWSER` included), copied into the payload at build time from the pinned dev dependency `pdfjs-dist`. Without `--pages` no page pictures are written. A `.docx` or `.pdf` is refused as coming in a later version. A file that cannot be opened, a master with no title or body placeholder, several masters and a slide size that is not 16:9 are refused. Hostile files are refused: zip entry names that could become paths, caps on entries, entry size, total size and compression ratio, XML with a DTD or entity declarations, and macros or executables. Every string read is written as data through the same named writers as the rest of a look, and a theme typeface whose name a writer cannot carry is left out with a `not drawn` line. Values `read` stay theirs; design choices are left `chosen` for the agent, which names the page of `theirs/` each came from, and the agent writes the `house` lines.
- `zz-deck template proof <folder> --lang <zh-CN|en-US> --out <file.html>` builds one page: their page beside ours for cover, section, content and dark; the document page and phone page; the source of every item; and every note with its ratio. Without `theirs/` pictures it still builds and says what is missing.
- `zz-deck template seal <folder>` writes the fingerprints, the frame hash and the sealing line into `look.json`, writes beside it `sample.html`, one generated sample deck showing every layout that fits this look, and refuses a look `check` refuses.
- `zz-deck layouts --template <folder>` leaves out a layout that does not fit the look's body box and prints one line naming each one and why; `deck build --template` refuses a slide that uses one, naming the slide and the layout. A layout is never shrunk.
- `zz-deck template` alone is reserved and comes in a later version.

The brief has a `Template:` line naming the template folder to build with; empty means our own look (`general`). `deck start` writes that line. The family presets from `family.json` and the sample brands are material-only looks in the same format: the presets under `packages/deck/assets/templates/`, the product example's under its `template/` folder, and Tessimer's under `checks/samples/tessimer/`.
