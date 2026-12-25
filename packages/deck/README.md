# zz-deck

Hand over your content. Get back a professional deck. Teach Deck your look once: every deck wears it.

zz-deck is a skill for coding agents such as Claude Code and Codex. It makes a presentation from your document, in its own look or in the look it learned from your PowerPoint, Word or PDF template (the colours, the typefaces, the logo, the frame of each page, and the order of its sections or slides). The result is one HTML file that works offline.

See it: [deck.zz.place](https://deck.zz.place)

## Start

Give your agent one of these two lines, and replace the words in brackets with your file's name.

**Make a deck.** Each time. Only your document.

```text
Run npx zz-deck@latest skill --global, then follow the zz-deck skill it installs to make [my document] into a deck.
```

**Learn your template.** Optional, and only once. From then on this computer uses it by default.

```text
Run npx zz-deck@latest skill --global, then follow the zz-deck skill it installs to learn the look of [our template].
```

You need Node 22.18 or newer. `deck check` also needs a Chrome, Chromium, Edge or Brave on your computer. Everything runs on your computer: zz-deck sends your files nowhere.

## What you get

- **Your look.** Colours, typefaces, logo and page frames read from your own file. Once you keep a learned template with `template use`, every deck on this computer wears it; without one, the deck wears our own look.
- **Your structure, when it is the same report again.** The order of your template's sections or slides is learned too. A new edition of that document follows it; any other deck keeps the order of its own content.
- **An appendix that stays out of the way.** Its reading time is counted apart, and backup slides stand after the closing slide as A1, A2, A3.
- **A tab icon.** Every file zz-deck writes names its own tab icon inside it: Deck's own, the symbol cut from your logo, or a small slide in your main colour.
- **The whole document behind the slides.** Content slides link to the section they came from.
- **Measured slides.** `deck check` measures type size, contrast, overflow and overlap, and `deck build` checks that each number on a slide stands in the document.
- **One file.** It presents offline, prints as a handout, and is laid out again for a phone.
- **Remarks.** A reader selects words, writes a line and hands all remarks over to the presenter in one press.

zz-deck can start from anything your agent can read: a document, a short brief, notes, or a plain deck to make presentable.

## Without an agent

The commands also run by themselves and give a first draft: fill the brief's lines yourself; `deck draft` leaves a TO DO slide for each section that no layout fits, and `deck build` refuses the file until each one is settled in the HTML. In the commands below, `$W` is your working folder.

## Commands

```sh
npx zz-deck deck start --out $W
npx zz-deck deck outline $W/article.md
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
npx zz-deck template use $W/look
npx zz-deck template
```

`deck outline` prints every heading with its address, where the appendix begins, and whether the document can be included; `--source <text file>` looks for each number of the original in it, and `--brief $W/brief.md` compares its sections with the structure of the look when the brief says `Structure: yes`. `deck start` writes `$W/brief.md`, its lines to fill, with the default template's folder in its Template line (empty means our own look), and prints which look the deck will wear (`--template` names another); when that look carries a structure it also writes `$W/structure.md` and the line `Structure: no`. `deck draft` writes one slide for each section and carries the brief's template into the build command it prints. `layouts` gives every layout and its markup. `deck build` puts the document whole into the file, draws it in the look named by `--template`, the default of this computer, or our own look in that order (`--template ours` always means ours), prints one line naming the look it used and where it came from, and with `--doc` checks that every number on a slide is found in the sections its source line cites. `deck check` opens the built file without a window in a Chrome, Chromium, Edge or Brave already on the machine (`DECK_BROWSER` names one), and prints what the file's own checks found. `example` writes a finished example of all of it: two stories, `talk` and `product`, each in `zh-CN` and `en-US`; the build command it prints always names `--template` (`ours` for `talk`). They are fictional; read one for the standard and copy none of its names, facts or figures.

`skill` installs the agent skill into `.agents/skills/zz-deck` and `.claude/skills/zz-deck` in the current folder, or with `--global` in the home folder. `template read` learns a look, and the order of its sections or slides, from a company's PowerPoint (`.pptx`, `.potx`), Word (`.docx`, `.dotx`) or PDF (`.pdf`) file into a new folder. A PowerPoint or Word file takes `--pages <their.pdf>`, a PDF exported from the same file by their software (one page per slide for PowerPoint), for their page pictures in `theirs/`; without it no page pictures are written. A PDF is its own pages and needs no `--pages`. PowerPoint gives theme colours and slots, faces and weights, title, body and footer boxes, logos, pictures, text pairs and table form; Word gives the theme's 12 colours, styles (face, size, colour, weight, capitals, tracking), page margins, title border, header and footer words, logo and table style; a PDF gives measured fill colours, their areas and the pages they appear on, with transforms, type sizes, embedded face names and page size (a colour seen once in a small area is left out of the named colours with a note). `--logo <file>` gives a logo as an SVG or PNG for any input; it is checked like any other logo in a look, copied into the look folder, recorded `from: given`, replaces a logo read from the file, and is used wherever the look places a logo. Word and PDF turn the page into slide positions by one fixed rule and record each measurement. Embedded font files are not extracted from any file (a PDF names a stand-in face unless `--font` supplies one; a Chinese theme face with no file stays in the stacks as the system's Chinese face, is left out of `material.faces` and is named in a note with its `--font` line; given that file with `--font`, the face joins the faces line and the note is not printed), and a PDF does not extract logos (pass one with `--logo`) or guess garbled words; a scanned PDF leaves almost every value ours. Pages are drawn with pdf.js in the browser the package already finds for `deck check`. `template check` checks a template folder, `template proof` writes their pages beside ours in one HTML file in either language, and `template seal` writes the fingerprints, frame hash, seal and a sample deck showing every layout. `template use <folder|name|ours>` checks a sealed folder, keeps it whole in `~/.zz-deck/templates/<name>/` and makes it the default every deck on this computer wears; the name comes from the look's own name made safe (lower-case letters, digits and hyphens, at most 40, never `ours`), or `--name <name>`. The same name again replaces that template whole, another name adds it, a kept name makes that one the default, and `ours` clears the default and deletes nothing; an unsealed folder, one changed after its seal or one that fails the check is refused with the command that puts it right. `template` alone lists the kept templates with their folders, marks the default and says when it is our own look. `~/.zz-deck/default` holds the default's name; the environment variable `DECK_HOME` replaces `~/.zz-deck`. A default that is missing, broken or refused by `template check` stops a command with one line naming it, the reason and the two ways on. `layouts --template <folder>` leaves out a layout that does not fit the look's body box and names it; without `--template` it follows the default like `deck build`. The package ships our look `general` (Azurite) and nine pigment looks, `cinnabar`, `malachite`, `viridian`, `verdigris`, `green-earth`, `indigo`, `cobalt-violet`, `tyrian-purple` and `ink`; other looks are learned from a company's file with `template read`.

`npx zz-deck --help` lists the commands, `npx zz-deck deck --help` the five deck steps, and `npx zz-deck --version` prints the version.

## License

MIT. The bundled parts keep their own licences: each font's stands beside it, PDF.js's in `payload/pdfjs/LICENSE` and HarfBuzz's in `NOTICE`.
