# Changelog

## [Unreleased]

- zz-deck is now a TypeScript npm package, `zz-deck`, run with `npx zz-deck` (or installed from a packed tarball). Python is no longer needed.
- The command surface is grouped: the five deck steps are `zz-deck deck start`, `zz-deck deck outline`, `zz-deck deck draft`, `zz-deck deck build` and `zz-deck deck check`; `zz-deck layouts [name]` lists every layout or prints one layout's markup; `zz-deck example` and `zz-deck skill [--global]` are unchanged; `zz-deck template` is reserved and comes in a later version.
  Breaking: `zz-deck start` -> `zz-deck deck start`; `zz-deck outline` -> `zz-deck deck outline`; `zz-deck draft` -> `zz-deck deck draft`; `zz-deck build` -> `zz-deck deck build`; `zz-deck check` -> `zz-deck deck check`; `zz-deck list` -> `zz-deck layouts`; `zz-deck show <name>` -> `zz-deck layouts <name>`.
- The 2.5.1 skill's sources are in the repository, unchanged in behaviour.
- A deck whose slides are in Chinese (`--lang zh-CN`) now speaks Chinese throughout: the opening page, the bar, the Contents, Notes and Remarks panels, the document, the phone's reading column, the `?` list and the printed paper. Every other deck keeps English.
