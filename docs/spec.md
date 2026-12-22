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

`look.json` has four sections: `source`, `frame`, `material` and `house`. Every design value in `frame` and `material` is an object with `value` (or `box` for `[x, y, w, h]`) and `from`: one of `read`, `measured`, `chosen` or `ours`. A `chosen` value also names a `page` file in `theirs/`. A value made by a measured rule carries `measure`, an object of numbers or words recording the measurement it came from (for example `{"margin_left": 0.118, "inset_left_px": 144}`); every position or value the rule makes has `from: "measured"` and a `measure`. Every value is validated for its format and every file reference stays inside the look folder (symbolic links are refused). Every logo, picture and font enters the deck only as a data URL in an `img` attribute or a CSS `url()`, never as markup; a logo SVG is checked to be well formed and refused when it is not, and a browser runs no script and loads nothing from an SVG drawn as an image. No type size is stored: the engine's type scale draws every word, and the face, weight, capitals and tracking stay the look's. Every string of a look that reaches the deck goes through one named writer for its context: an HTML text writer, an HTML attribute writer, a CSS string writer, or a CSS keyword/number writer. Family names take only letters, digits, spaces and hyphens up to 64 characters; face weights take 100 to 900 in steps of 100; face styles take `normal` or `italic`; licence text is never raw in the document but base64 inside a JSON script and decoded where shown. `template check` refuses a value a writer cannot take. `verify.mjs` fuzzes every string of a sealed look against three script payloads and the licence file, and fails on any script that runs.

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
- **`parts`**: which named value each part takes: `title` (colour, face, weight, and optionally `align` left or center, `caps` true or false, and `tracking` a CSS length), `label` (colour, face, weight), `keyCard` (ground, ink, rule, em), `tableHead` (colour, ground, rule), `figureMain` (colour), `cornerFactor` (number: 1 round, 0 square, scaling every corner a figure draws), `figureFace` (a stack name), `emphasis` (colour), `mark` (colour).
- **`forms`**: closed lists: `numbers` is `rules`, `tiles`, `ledger` or `strip`; `table` is `rules`, `fill`, `grid` or `zebra`; `sectionMark` is `bar` or `rule`.
- **`textPairs`**: for each kind (`content`, `cover`, `dark`, `section`), the words' colour and their ground for `title`, `body` (subtitle or body) and `footer`, each pair with its own `from` (and `page` when `chosen`). Our contrast standard binds only `ours` and `chosen` pairs and our own pairings; a `read` or `measured` pair whose colour and ground are both `read` or `measured` and which is under the standard is printed as a note with its ratio, never refused.
- **`corners`**: the fixed corner names (`card`, `r2`, `r3`, `control`, `tile`, `box`, `chip`, `tiny`, `panel`, `code`, `small`, `sheet`, `pill`, `circle`, `reading`, `node-end`, `sheet-top`, `small-top`, `r2-top`, `r2-bottom`, `ctl`), each a CSS length or corner shorthand.
- **`shell`**: the viewer's own names so a dark look never makes its bar unreadable: `bar` (ground, ink, quiet, disabled, line, press, activeGround, activeInk, activeShadow, activeShadow2, primaryGround, primaryInk, primaryHover, primaryBorder, focus, fieldLine, presenting, backdrop, frameGround, frameShadow1, frameShadow2, pale, mid, mist), `door` (the opening page: ground, ink, muted, lede, piece, border, hover, plateGround, plateInk, wayGround, wayInk, wayHover, focus, lit), `doc` (the document view: ground, ink, quiet, rule, accent, deep, mid, pale, mist, whisper, shell, press, focus, tileGround, tileInk, tileMuted, tileLede, tileHover, tileHit, tileBorder, figureGround, shadow1, shadow2, keysShadowEdge, keysShadow, remarkShadow, popShadow, fieldLine, backdrop).
- **`logos`**: two logos, `light` (for a light ground) and `dark` (for a dark ground), each `{ kind: none | img | text, file?, text?, alt? }`. An `img` logo is drawn as `<img src="data:...">` in the slides, opening page, document view and audience copy, including an SVG file; there is no inline SVG logo kind.

### `house`

An array of at most ten lines. Each line is `<page> | <layout> | <rule>`: the page of theirs it comes from (a file in `theirs/`; `ours` when learned from none), the engine layout it applies to (an id from `zz-deck layouts`, `*` for every layout, or `replaced <thing>` for a line replacing a habit of theirs), and the rule.

### `fonts/`, `pictures/`, `theirs/`

`fonts/` holds each face file with its licence. `pictures/` holds logos and frame pictures. `theirs/` holds pictures of their pages; a look learned from a file with no pictures in `theirs/` cannot be sealed. Ours, learned from none, is exempt.

### The rule (stage 3)

A Word file or a PDF has no slide positions. Stage 3 measures what it can and turns the page into slide positions by one fixed rule: canvas 1440 x 810. Every value the rule makes has `from: "measured"` and a `measure` object next to it; everything else is `ours` and is listed on the proof.

| What is measured | How | What it becomes on the slide |
|---|---|---|
| Margins | Word: the four page-setup margins. PDF: the outer box of all text on each page, median over pages. Each divided by the page width | The body box's left and right inset: that ratio x 1440, rounded to a multiple of 8, at least 56, at most 144. Top and bottom: ours |
| Title alignment | Word: the title style's alignment. PDF: whether the lines in the largest size all start at the left margin | Slide titles left or centred |
| Logo corner | A picture in the header, the footer or on page 1: left or right, top or bottom | The logo in the same corner of the slide, at our size |
| Header and footer words | Word: their words. PDF: words that repeat in the same place on more than half the pages | One footer line, at 18 px or more. The page number on the side where they put it |
| The rule under titles | The title style's bottom border: colour and weight | A line under the slide title, same colour, 1 to 4 px |
| The cover's ground | The largest non-white fill on page 1, counted only when it covers at least 60% of the page | The cover's ground. Under 60%: our cover with their accent |
| The character of the type | The title style's weight, capitals and tracking; PDF: weight from the face name of the largest size tier and capitals from its letters | The slide title's weight, capitals and tracking. The size stays ours: a slide is read across a room |

A gradient or a picture that covers page 1 is not a cover ground: the cover takes our ground with their accent, and one `not_drawn` line says so. A scanned PDF holds only pictures: almost every item is `ours`, which `read` and the proof say plainly; this is not a refusal.

**PDF margins, rule version 2.** Measure the body text only. Header and footer runs are the runs that repeat in the same place on more than half the pages, where runs that differ only in digits count as the same for the page number; they are left out. For each page take the leftmost and rightmost edge of the body runs, take the median over pages, and use the smaller of the left and right gap for both sides of the slide's body box (rounded as above, 56 to 144).

**Garbled PDF text, rule version 3.** Per run (one text item as pdf.js gives it), in this order: (a) a run of only private-use characters (at most 3, spaces allowed) is a mark, such as a list bullet: it gives no words, is not garbled, and `read` prints no line for it; (b) a run is garbled when it holds any control character (Unicode category Cc) other than tab, line feed or carriage return, or when more than half of its characters are private-use or U+FFFD; (c) when more than half of the runs in one font (pdf.js's font id) are garbled, every run in that font is garbled, and other fonts are not affected; (d) inside a good run a private-use or control character is dropped and the rest of the words are used. A garbled run's words are not used (not for header and footer, not for capitals); its colour, size and place are. `read` prints one line naming the pages and the font. Words are never guessed.

A pair is theirs only when the words and the ground come from the same place in their file; their colour on a ground the engine chose is our pairing and our standard binds it. An embedded subset font is not a usable font: a PDF look names a stand-in face (ours is Sora) with `standsFor` naming the embedded face, or `--font` supplies a file. A Word face with no file is named with its weights and styles, and a stand-in is supplied later, as for PowerPoint.

### Commands

- `zz-deck deck build ... --template <folder>` draws a deck in a look; with no `--template` it uses our own look in `packages/deck/assets/templates/general/`. It runs the same check as `template check` first and refuses a look that fails it. The built file records the look's `id` and seal in its `<meta name="zz-template">` and `<meta name="zz-template-seal">` tags.
- `zz-deck template check <folder>` checks a look and refuses, naming the file and the item: a missing or changed file against the fingerprint; a frame changed since written; a box outside the canvas; a content body box smaller than 720 x 360; a name not in the schema; a value that is not its format (hex colour or `transparent`, plain font stack, CSS length corner, numeric weight and corner factor); a file reference outside the look folder or any symbolic link; a logo that is not a known image type or is a well-formed SVG check that fails (every logo enters the deck only as an `img` data URL, never as markup); low contrast for our or chosen pairs and our own pairings; a face with no file; a chosen item with no page of theirs; `house` over ten lines or naming a layout the engine does not have; a stand-in face with no face it stands in for; a font file with no licence; a look learned from a file with no pictures in `theirs/`. A read or measured pair under our standard (4.5:1 for text, 3:1 for a title of 60 px or more) is printed as a note giving its ratio, never refused or changed. More than 8 layouts left out for the body box is a note too.
- `zz-deck template read <their.pptx|their.docx|their.pdf> [--pages <their.pdf>] [--font "<their face>=<file>@<weight>"]... --out <folder>` learns a look into a new or empty folder: `look.json`, `fonts/`, `pictures/` and `theirs/page-N.png`. The `--pages` PDF exported by their own software must have one page per slide and is drawn with pdf.js in the browser `deck check` finds (`DECK_BROWSER` included), copied into the payload at build time from the pinned dev dependency `pdfjs-dist`. Without `--pages` no page pictures are written; a `.pdf` is its own pages. A `.docx` is read for its theme's 12 colours, each style's face, size, colour, weight, capitals and tracking, the page margins, the border under the title style, the header and footer words and the logo. A `.pdf` is measured for each fill colour and its area inside the page with its page transforms, the type sizes in use, the embedded face names and the page size. A file that cannot be opened, a master with no title or body placeholder, several masters and a slide size that is not 16:9 are refused. Hostile files are refused: zip entry names that could become paths, caps on entries, entry size, total size and compression ratio, XML with a DTD or entity declarations, and macros or executables; a PDF that cannot be opened is refused, not guessed. Every string read is written as data through the same named writers as the rest of a look, and a theme typeface whose name a writer cannot carry is left out with a `not drawn` line. Values `read` stay theirs; design choices are left `chosen` for the agent, which names the page of `theirs/` each came from, and the agent writes the `house` lines.
- `zz-deck template proof <folder> --lang <zh-CN|en-US> --out <file.html>` builds one page: their page beside ours for cover, section, content and dark; the document page and phone page; the source of every item; and every note with its ratio. Without `theirs/` pictures it still builds and says what is missing.
- `zz-deck template seal <folder>` writes the fingerprints, the frame hash and the sealing line into `look.json`, writes beside it `sample.html`, one generated sample deck showing every layout that fits this look, and refuses a look `check` refuses.
- `zz-deck layouts --template <folder>` leaves out a layout that does not fit the look's body box and prints one line naming each one and why; `deck build --template` refuses a slide that uses one, naming the slide and the layout. A layout is never shrunk.
- `zz-deck template` alone is reserved and comes in a later version.

The brief has a `Template:` line naming the template folder to build with; empty means our own look (`general`). `deck start` writes that line. The family presets from `family.json` and the sample brands are material-only looks in the same format: the presets under `packages/deck/assets/templates/`, the product example's under its `template/` folder, and Tessimer's under `checks/samples/tessimer/`.
