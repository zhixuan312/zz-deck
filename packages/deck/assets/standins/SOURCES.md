# Package stand-in fonts

One Latin, regular-to-bold, SIL Open Font License 1.1 stand-in for each face class a learned look can need. A look receives only the stand-in files its faces use; Sora is also the general look's text face at `templates/general/fonts/sora-variable.woff2`.

| Class | Face drawn | File | Cut from | Version | How | Licence and reserved name |
|---|---|---|---|---|---|---|
| sans | Sora | `templates/general/fonts/sora-variable.woff2` | <https://github.com/sora-xor/sora-font> | 2.000 | the official variable TTF converted to WOFF2, uncut | `templates/general/fonts/OFL.txt`; no reserved name |
| serif | ZZ Deck Serif | `zz-deck-serif-latin.woff2` | Source Serif 4, <https://fonts.google.com/specimen/Source+Serif+4> (Adobe's variable font at <https://github.com/adobe-fonts/source-serif>, version 4.004) | 4.004 | the Latin-subset WOFF2 cut by Google Fonts from the variable font; its name table was rewritten to the family name `ZZ Deck Serif` and PostScript names `ZZDeckSerif-...` (records 1, 3, 4, 6 and the variation PostScript names), keeping the copyright notice and licence | `OFL-SourceSerif4.md` (Copyright 2014–2023 Adobe, with Reserved Font Name `Source`; the cut file is a Modified Version, so it no longer carries `Source` as its name) |
| mono | JetBrains Mono | `jetbrains-mono-latin.woff2` | <https://github.com/JetBrains/JetBrainsMono> | 2.211 | the Latin subset WOFF2, weights 400 to 700, cut by Google Fonts | `OFL-JetBrainsMono.txt`; no reserved name |

The two stand-in files beside this note add 152 KB to the package. The complete list of every font file in the repository — with its version, whether it is cut or converted, and the names its licence reserves — is in `docs/fonts.md`.
