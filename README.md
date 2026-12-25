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

The package is in [`packages/deck/`](packages/deck/), with its [README](packages/deck/README.md).

## Layout

- `packages/deck/`: the `zz-deck` npm package. Its TypeScript sources are in `packages/deck/src/`; `packages/deck/assets/` holds the viewer scripts and styles, templates (our look `general`, the pigment looks and their fonts), template schemas, family snapshot, skill documents and example stories; its build writes `packages/deck/payload/` and `packages/deck/dist/`.
- `docs/`: the specification, including the template schema and the rules separating look and feel from capabilities.
- `checks/`: the check scripts and their samples.
- `scripts/`: `gen.sh` and the family snapshot script.
- `out/`: everything a build or check writes. Never committed.

## Build

Requires Node 22.18 or newer. From the repository root:

```sh
npm install
npm run build
npm run typecheck
```

`npm run build` compiles the package into `packages/deck/dist/` and builds its payload in `packages/deck/payload/`.

See `packages/deck/README.md`, `packages/deck/assets/SKILL.md`, `packages/deck/assets/article.md` and `packages/deck/assets/figures.md` for the full guide.

## License

MIT. The bundled parts keep their own licences: each font's stands beside it, HarfBuzz's in `packages/deck/NOTICE`, and PDF.js's comes with the `pdfjs-dist` package.
