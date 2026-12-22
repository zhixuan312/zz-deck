# zz-deck

Create a standalone offline HTML presentation for any product, company or topic, with the full document behind it in the same file. Use it for product demos, launches, proposals, reviews, spec walkthroughs, pitches and talks, with optional brand assets, speaker notes, reader remarks, a separate audience copy and print-to-PDF support. It includes ZZ Family presets.

An agent makes a deck through the skill's commands, one step feeding the next: brief, document, draft, edit, build, check and hand over. The built deck needs no repository or network.

Requires Node 22.18 or newer.

## Commands

```sh
npx zz-deck start --out $W
npx zz-deck outline $W/article.md
npx zz-deck draft $W/article.md --brief $W/brief.md --out $W/slides.html
npx zz-deck list
npx zz-deck show finding
npx zz-deck build $W/slides.html --doc $W/article.md --lang en-US --out $W/talk.html
npx zz-deck check $W/talk.html --shots $W/shots
npx zz-deck example product --lang en-US --out $W/example
npx zz-deck skill [--global]
```

`start` writes `$W/brief.md`, five lines to fill first. `outline` prints every heading with its address and says whether the document can be included. `draft` writes one slide for each section. `list` and `show` give every layout and its markup. `build` puts the document whole into the file, and with `--doc` checks that every number on a slide is found in the sections its source line cites. `check` opens the built file without a window in a Chrome, Chromium, Edge or Brave already on the machine (`DECK_BROWSER` names one), and prints what the file's own checks found. `example` writes a finished example of all of it: two stories, `talk` and `product`, each in `zh-CN` and `en-US`. They are fictional; read one for the standard and copy none of its names, facts or figures.

`skill` installs the agent skill into `.agents/skills/zz-deck` and `.claude/skills/zz-deck` in the current folder, or with `--global` in the home folder.

`npx zz-deck --help` lists the commands and `npx zz-deck --version` prints the version.

## License

MIT.
