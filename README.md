# zz-deck

zz-deck is the zz-deck skill: it creates or revises a standalone offline HTML presentation for any product, company or topic, with the full document behind it in the same file. Use it for product demos, launches, proposals, reviews, spec walkthroughs, pitches and talks, with optional brand assets, speaker notes, reader remarks, a separate audience copy and print-to-PDF support. It includes ZZ Family presets. An agent makes a deck through the skill's commands, one step feeding the next: brief, document, draft, edit, build, check and hand over.

The built package needs no repository, network, Node or external Python modules. Run Python 3 from the package folder, and keep each talk in a new work folder outside it.

## Build the package

From the repository root:

```sh
node src/build.mjs
```

It writes the package to `out/zz-deck/`, its zip to `out/zz-deck.zip`, and a guidebook copy to `out/ZZ-Deck-Guidebook.html`. `sh scripts/gen.sh` builds the package and every sample into `out/`.

## Run the commands

From the built package folder (`out/zz-deck`), with `W` set to a work folder outside it:

```sh
python3 assemble.py start --out $W
python3 assemble.py outline $W/article.md
python3 assemble.py draft $W/article.md --brief $W/brief.md --out $W/slides.html
python3 assemble.py list
python3 assemble.py show finding
python3 assemble.py build $W/slides.html --doc $W/article.md --lang en-US --out $W/talk.html
python3 assemble.py check $W/talk.html --shots $W/shots
python3 assemble.py example product --lang en-US --out $W/example
```

`start` writes `$W/brief.md`, five lines to fill first. `outline` prints every heading with its address and says whether the document can be included. `draft` writes one slide for each section. `list` and `show` give every layout and its markup. `build` puts the document whole into the file, and with `--doc` checks that every number on a slide is found in the sections its source line cites. `check` opens the built file in a Chrome-family browser already on the machine and prints what the file's own checks found. `example` writes a finished example of all of it: two stories, `talk` and `product`, each in `zh-CN` and `en-US`. They are fictional; read one for the standard and copy none of its names, facts or figures.

See `src/SKILL.md` for the skill's full guide, `src/article.md` for the shape of a document and `src/figures.md` for figure data and limits.
