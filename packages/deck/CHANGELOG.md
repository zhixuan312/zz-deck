# Changelog

## [Unreleased]

- **A tab icon in every file.** The HTML files zz-deck writes for a person (`deck build` and its `--audience-out` copy, `template proof` and the sample deck `template seal` writes) name their own tab icon inside the file as a data URI: Deck's own for our looks, the symbol cut from the company's logo for a learned look, and a small slide in their main colour when there is no symbol.
- **Stricter SVG logo checks.** A logo's safety check and its tab icon now read one XML tree of elements and attributes, with or without a namespace prefix, so every `id`, `href`, path data and event attribute counts (a long use chain or path hidden behind a processing instruction or a decoy attribute is still refused); XML declarations, leading comments and a prefixed root are accepted, a declaration must name UTF-8 or US-ASCII and bytes must be valid UTF-8, an `href` must be a plain fragment or an embedded raster (no percent sign, reference or whitespace), path data, points and transform refuse character references, other attributes decode them once, a namespace declaration whose prefix starts with `on` is not a script, and a non-declaration processing instruction takes the small slide.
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
