# zz-deck

Create a standalone offline HTML presentation for any product, company or topic, with the full document behind it in the same file. Use it for product demos, launches, proposals, reviews, spec walkthroughs, pitches and talks, with a template that sets its look, speaker notes, reader remarks, a separate audience copy and print-to-PDF support.

An agent makes a deck through the skill's commands, one step feeding the next: brief, document, draft, edit, build, check and hand over. The built deck needs no repository or network.

Run directly, without an agent, the commands give you a first draft: fill the brief's lines yourself; `deck draft` leaves a TO DO slide for each section no layout fits, and `deck build` refuses those until they are settled in the HTML. Turning each slide into one claim is the agent's work.

Requires Node 22.18 or newer.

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
npx zz-deck skill [--global]
npx zz-deck template read $W/their.pptx --pages $W/their.pdf --out $W/look
npx zz-deck template check $W/template
npx zz-deck template seal $W/template
npx zz-deck template proof $W/look --lang en-US --out $W/proof.html
npx zz-deck template
```

`deck start` writes `$W/brief.md`, its lines to fill first (including which template to build with; empty means ours). `deck outline` prints every heading with its address and says whether the document can be included. `deck draft` writes one slide for each section. `layouts` gives every layout and its markup. `deck build` puts the document whole into the file, and with `--doc` checks that every number on a slide is found in the sections its source line cites. `deck check` opens the built file without a window in a Chrome, Chromium, Edge or Brave already on the machine (`DECK_BROWSER` names one), and prints what the file's own checks found. `example` writes a finished example of all of it: two stories, `talk` and `product`, each in `zh-CN` and `en-US`. They are fictional; read one for the standard and copy none of its names, facts or figures.

`skill` installs the agent skill into `.agents/skills/zz-deck` and `.claude/skills/zz-deck` in the current folder, or with `--global` in the home folder. `template read` learns a look from a company's PowerPoint file (with its `--pages` PDF exported by their software, drawn in the browser the package already finds for `deck check`), `template check` checks a template folder, `template proof` writes their pages beside ours in one HTML file in either language, and `template seal` writes the fingerprints, frame hash, seal and a sample deck showing every layout. `template` alone is reserved and comes in a later version. `layouts --template <folder>` leaves out a layout that does not fit the look's body box and names it. `deck build --template <folder>` draws the deck in a template's look; left out, it uses our own.

`npx zz-deck --help` lists the commands, `npx zz-deck deck --help` the five deck steps, and `npx zz-deck --version` prints the version.

## License

MIT.
