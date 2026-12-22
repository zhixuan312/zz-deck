# Changelog

## [Unreleased]

- zz-deck is now a TypeScript npm package, `zz-deck`, run with `npx zz-deck` (or installed from a packed tarball). Python is no longer needed.
- The command surface is grouped: the five deck steps are `zz-deck deck start`, `zz-deck deck outline`, `zz-deck deck draft`, `zz-deck deck build` and `zz-deck deck check`; `zz-deck layouts [name]` lists every layout or prints one layout's markup; `zz-deck example` and `zz-deck skill [--global]` are unchanged; `zz-deck template` is reserved and comes in a later version.
  Breaking: `zz-deck start` -> `zz-deck deck start`; `zz-deck outline` -> `zz-deck deck outline`; `zz-deck draft` -> `zz-deck deck draft`; `zz-deck build` -> `zz-deck deck build`; `zz-deck check` -> `zz-deck deck check`; `zz-deck list` -> `zz-deck layouts`; `zz-deck show <name>` -> `zz-deck layouts <name>`.
- The 2.5.1 skill's sources are in the repository, unchanged in behaviour.
- A deck whose slides are in Chinese (`--lang zh-CN`) now speaks Chinese throughout: the opening page, the bar, the Contents, Notes and Remarks panels, the document, the phone's reading column, the `?` list and the printed paper. Every other deck keeps English.
- `deck check` waits for every face before measuring and now sees the phone's reading column, the document view at 1180 and 820 wide, the print handout and slides alone as well as the 1440 x 810 canvas, flagging marks or labels over a title, low-contrast figure words (3:1 at 60 px or more on the canvas), CSS content labels, italic Chinese, and anything that leaves its box or overlaps on those surfaces; `deck draft` keeps section numbering such as 2.1, names the file and what to do when the output path exists, and marks a slide TO DO when it leaves out a second list or a table beside a figure; `deck build` warns when a figure's label differs from the document.
- Six invented sample companies (Brimmel Oat Co., Eskerlune, Tarvenby Logistics, Hadrevin, Wrenholt Private Bank and Lumaquill) now have source templates, exported pages, facts, open-licence fonts, logos and CC0 photographs under `checks/samples/companies/`, written by `make.mjs` with byte-identical output on each run.
