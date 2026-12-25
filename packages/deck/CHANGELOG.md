# Changelog

## [Unreleased]

## [3.2.0] · 2026-12-25

- **The structure of your template.** `template read` also learns the order of a file's sections or slides: a Word file's headings, a PowerPoint's slides as they are shown, a PDF's bookmarks, larger lines or slide-shaped pages. It keeps headings, page titles, roles and what stands under them, never the words of the text; the proof page and `zz-deck template` show it. A deck takes this order only when it is a new edition of the same document, which the brief says in a line `Structure: yes`; it is `no` by default. `deck start` writes the order and a skeleton of the article into `structure.md`, `deck outline --brief` names what is missing, out of order or without a place, and `deck draft` follows their contents page and section openers.
- **The appendix is counted apart.** From the first main heading that begins with "Appendix" (`附录` in Chinese) a document is looked up, not read through: the reading time, the section count and the share read stop before it, and it has a time of its own.
- **Backup slides.** Slides in the chapter `Appendix` or `附录` stand after the closing slide, read A1, A2, A3 and are left out of the talk's count, line and chapters. `deck draft` writes one for each section of the appendix that holds a table, a figure or a list. `deck build` now refuses a slide of another chapter after them: a deck that used `Appendix` for a chapter in the middle needs another name for it.
- **`deck start` comes first.** It is the first step of the skill, before the article is written, and takes `--template` to begin with another look than the default.
- **Numbers that did not arrive.** `deck outline --source <text file>` looks for every number of an original in the document written from it and names the ones that are missing, with their line.
- **Slides in their own order.** `template read` follows the order a PowerPoint file shows its slides in. It used the order they were made in, which could give a page picture to the wrong slide.
- **Page pictures of a file with photographs.** `template read` with `--pages`, or with a PDF, no longer stops with "the browser closed the page" on a file with many photographs: the pictures of its pages are read from the browser in parts.
- **Step numbers in the document.** In a learned look the numbers of a list of steps, and the words of the Remark and Save buttons, take the colour that holds on their ground; in some looks they were dark on dark.
- **Front matter in any language.** A line above the title such as `编制单位：` is shown like an English one.
- **Hidden words that are also shown.** `deck check` no longer reports a slide's hidden words as not drawn when the same words are shown with bold, italic or a line break inside them.

## [3.1.1] · 2026-12-24

- **Stricter SVG logo checks.** The safety check of an SVG logo and its tab icon now read the file the same way, however it is written: with or without a namespace prefix, and with every element counted. A script address, an `href` that is not a plain fragment or an embedded picture (a link wrapping the mark is not followed), or an encoding other than UTF-8 or US-ASCII is refused, and the message names the fault; a prefix that is not declared makes the tab icon take the small slide. A logo saved by a drawing program that adds its own namespace keeps its symbol as the tab icon.
- **Quoted words keep their line breaks readable.** Where `deck build` or `deck check` quotes words from a slide, a line break counts as one space (none between two Chinese characters), so a broken title reads as the words a person can search for.

## [3.1.0] · 2026-12-24

- **A tab icon in every file.** The HTML files zz-deck writes for a person (`deck build` and its `--audience-out` copy, `template proof` and the sample deck `template seal` writes) name their own tab icon inside the file as a data URI: Deck's own for our looks, the symbol cut from the company's logo for a learned look, and a small slide in their main colour when there is no symbol.
- **A cover names the words to cut.** When a cover's subtitle makes the stack too tall, `deck check` names the subtitle with its first words and never blames a short title; when the title alone is too long it names the title, and when both are too long it names each.
- **The default template.** `zz-deck template use` keeps a sealed template on the computer under `~/.zz-deck/templates/<name>/` and makes it the default in `~/.zz-deck/default` (`DECK_HOME` replaces `~/.zz-deck`); `deck start`, `deck draft`, `deck build` and `layouts` wear it without being given it, `--template ours` gives our own look, `zz-deck template` lists what is kept, and a damaged default stops a command with one line saying how to learn it again or clear it.
- **A missing slide picture is retried and named.** When `deck check --shots` cannot write a picture it takes it once more, and a picture still missing is named — a slide by number and id, a sheet, `opening.png` or `document.png` by file name — while the findings and exit code do not change. `scripts/sample-set.mjs` fails the set and names the deck and the picture when a slide picture or `opening.png` is missing.

## [3.0.1] · 2026-12-24

- **Fit findings name the part.** When words on a section page, night statement or closing page do not fit their box in a company's look, `deck check` names the part that does not fit (title, subtitle, label or source) with its first words, and names each when two parts do not fit, so you cut the right words.

## [3.0.0] · 2026-12-24

- **The skill.** `npx zz-deck@latest skill --global` installs the zz-deck skill for coding agents such as Claude Code and Codex. It tells the agent how to learn a company's look and take a document, brief, notes or plain deck through the deck commands from first outline to final check.
- **The inputs.** Start from a Markdown document, a short brief, notes or an existing deck; `deck draft` writes one slide for each section and leaves a TO DO slide where no layout fits, which `deck build` refuses until it is settled.
- **Learning a look.** `template read` learns the colours, typefaces, logo and page frames from a PowerPoint, Word or PDF file into a reusable template folder. `--pages`, `--slides`, `--font` and `--logo` refine the read, `template check`, `template proof` and `template seal` validate, compare and seal the result, and a built deck embeds only the font characters it draws.
- **Our looks.** The package ships our own look, General (Azurite), and nine pigment looks: Cinnabar, Malachite, Viridian, Verdigris, Green Earth, Indigo, Cobalt Violet, Tyrian Purple and Ink.
- **Layouts and figures.** Every deck draws from one set of layouts and figures — columns, bars, lines, shares, tables, timelines, diagrams and more — that fit the body box of its look; `layouts` lists each with its markup, use and limits.
- **The document behind the slides.** The whole Markdown document sits inside the same HTML file, with its headings, tables, code, pictures and figures, searchable from the viewer and linked from each slide's source line.
- **Opening page, phone and print.** The file opens on a title page with a path to the slides or the document, reads down one column on a phone with every figure redrawn, and prints as a paged handout on A4.
- **Remarks and the audience copy.** A reader selects words on a slide or in the document, writes a remark and hands all remarks back to the presenter in one press; `--audience-out` writes a second file without speaker notes.
- **Build and check.** `deck build` writes one self-contained offline HTML file, checks that every number on a slide stands in the section its source line cites, and can draw it in a learned look; `deck check` measures type size, contrast, fit, overlap, figures and sources in a local browser and reads the printed handout with pdf.js.
- **Two languages.** `--lang en-US` and `--lang zh-CN` give the viewer, the document, the phone column, the printed pages and the notes one language throughout.
- **Private by design.** Everything runs on the person's computer; zz-deck sends no files anywhere, and the built deck needs no network or server.
