# Lumaquill brand: ground truth

Company (fictional): Lumaquill, a managed database platform for production Lumastor. Contact addresses are at example.com.

## Palette (nine colours)

| Name | Hex | Role |
|---|---|---|
| Deep Ink | #0B1F1E | Slide ground; heading and text colour on light grounds |
| Bone | #F3EEE3 | Document ground; text colour on dark grounds |
| Nib Amber | #FFB020 | The single highlight: kicker labels, key figure, the logo's nib, cover edge bar, the one highlighted chart bar |
| Lagoon | #1F8A7A | Primary data series, links, section numbers in documents, callout rule |
| Tide | #8FD0C3 | Secondary data; subtitles and strings in code on dark |
| Slate | #5E7270 | Secondary text, axes, hairline rules, code comments |
| Fog | #D9DFD6 | Rules, table lines and panels on light grounds |
| Ink Raised | #143533 | Code and callout panels on Deep Ink |
| Signal Red | #D8472B | Errors and negative deltas only |

## Typefaces

Three open-licence faces, shipped in `fonts/` with their licences and embedded in the PDF.

| Role | Typeface |
|---|---|
| Headings, labels | Space Grotesk (Medium in tight spaces); sentence case |
| Body text; italic for subtitles and pull quotes | Source Serif 4 (Regular, Italic, Bold) |
| Code, numbers in charts, kickers (uppercase, letter-spaced), footers | JetBrains Mono (Regular, Bold) |

The logo wordmark is set in Space Grotesk Medium, lowercase "lumaquill". The Typography page names the Chinese face **Noto Sans SC** (east Asian font); its one shared copy is `../fonts-han/NotoSansSC.ttf`.

## Grounds, shape, line

- Slides: dark. Deep Ink #0B1F1E ground, Bone text.
- Written documents: light. Bone ground, Deep Ink text.
- Corners: square, no rounded corners anywhere.
- Lines: 1 px hairlines (Slate on dark, Fog on light); 3 px rules above document sections and on the left of callouts. No shadows, no gradients.
- Charts: one baseline, no gridlines, direct value labels in mono; Lagoon bars, one Amber bar for the point that matters.
- Code: mono on Ink Raised with a 1 px Slate border; keywords amber, strings Tide, comments Slate.
- Slide canvas 960 × 540 px (16:9), 56 px margins.

## Logo

- Mark: a square tile with two horizontal database layers and a slanted amber quill-nib bar above them (the nib is always Nib Amber). Lockup: tile plus lowercase "lumaquill".
- Versions: Ink tile with Bone layers on light grounds; Bone tile with Ink layers on Deep Ink.
- Clear space: half the tile height on every side. Minimum size: tile 20 px (6 mm) high.
- On slides: top-left on the cover (large); bottom-right, small, beside the page number on every other slide.
- Never place it on Amber.

## Footer text

Every slide and every document page carries "LUMAQUILL · INTERNAL · lumaquill.example.com" bottom-left, in mono, Slate. Slides add the page number and lockup bottom-right (the cover has the number only). Guideline pages also show brand@lumaquill.example.com bottom-right.

## What makes it recognisably Lumaquill

- Deep Ink with a single amber highlight and teal data.
- A mono, letter-spaced amber kicker with a section number ("02 / FAILOVER") above a sentence-case sans title.
- A serif body face on slides, which is unusual for a tech brand.
- An 8 px amber bar on the cover's left edge.
- Read by `template read`: cover label above title colour #FFB020, caps yes, tracking 0.14 em; cover shapes 1 edge bar (#FFB020).
- Read by `template read`: footer words align left; closing page derived from the cover.
- Read by `template read`: cover footer words: their read colour #5E7270.
- Read by `template read` (--slides 6): slides measured from page 6: 3 panels (cover, content, content); slides ground cover #0B1F1E, content #0B1F1E, section #0B1F1E, dark #0B1F1E; document page ground #F3EEE3, ink #0B1F1E; footer words "LUMAQUILL · INTERNAL · lumaquill.example.com".
- Read by `template read` (--slides 6): content logo place [1231.5, 738, 124.89, 33], cover logo place [84, 72, 248.15, 66]; content page number [1175.7, 748.5, 20.47, 24], cover page number [1333.95, 754.5, 20.47, 24].
- Read by `template read` (--slides 6): slide title weight 500 (Space Grotesk Medium), align left, caps no.
Read by `template read` (--slides 6): large number -78% is accent #FFB020, measured as the emphasis colour (page 6, panel 3).
Read by `template read` (--slides 6): cover label above the title face JetBrains Mono (mono); content label above the title face JetBrains Mono, colour #FFB020 (accent), caps yes, tracking 0.14 em; page number face JetBrains Mono (mono); chart chosen mark #FFB020 (Nib Amber, measured from the one amber bar on page 6).

- Square, flat, hairline-ruled shapes.
- Plain voice that states numbers; banned words include "blazing fast", "seamless" and "revolutionary".

## Example slides (page 6 of the PDF)

A: cover, "Production Lumastor, without the pager." B: content with an SQL code panel. C: bar chart, median failover time 41 / 33 / 19 / 9 seconds for Q1 to Q4, "−78%" (the stated figure is the Q1 to Q4 drop). All figures are invented.

## Files

- `lumaquill-brand-guidelines.pdf`: the brand guidelines, 7 pages, A4 landscape (297 x 210 mm), printed by headless Chrome from the same markup in `../lib/lumaquill.mjs`. Its source is itself a PDF.
- `pages.pdf`: the same seven pages (a copy of the source PDF; no office export is needed).
- `logo.svg`, `logo.png`: the lockup for light grounds (Ink tile, Bone layers, Ink wordmark), 430 x 128 px transparent PNG.
- `logo-light.svg`, `logo-light.png`: the lockup for Deep Ink (Bone tile, Ink layers, Bone wordmark), 430 x 128 px.
- `fonts/`: Space Grotesk, Source Serif 4 and JetBrains Mono files with their licences and `SOURCES.md`.
- `facts.md`: this document.

The PDF embeds subsets of SpaceGrotesk-Medium, SpaceGrotesk-Regular, SourceSerif4-Regular, SourceSerif4-Bold, SourceSerif4-It, JetBrainsMono-Regular and JetBrainsMono-Bold. `../make.mjs` writes the PDF and the logos from repository data with fixed dates, so two builds give the same bytes.

## Soft palette names (`pale`, `mist`, `whisper`)

These names are soft tints in the engine, so a colour of theirs holds one only when its contrast with the slide ground (Deep Ink, #0B1F1E, measured from the slides) is 2:1 or less, and a colour with a clear hue left after `mid` never takes one. Measured on the slides' ground: `mist` (#8FD0C3 Tide, 9.75:1), `whisper` (#D9DFD6 Fog, 12.59:1) and `pale` (Signal Red #D8472B, 3.95:1, a clear hue) are each over 2:1, so pale, mist and whisper are our tints of Lagoon (mid, #1F8A7A) in Deep Ink: `pale` at 35% `#12443E` (1.56:1 on the ground), `mist` at 25% `#103A35` (1.37:1, the lowest share that keeps the tint visible at 1.25:1), and `whisper` at 20% `#0F3430` (1.26:1); each holds the Bone words on it (9.44:1, 10.81:1 and 11.68:1). Their colours stay unchanged as measured colours `focus` (Signal Red), `press` (Tide) and `part-1` (Fog).

Read by `template read`: title weight 500; corner factor 0; table form chosen (no table in the file); slide grounds cover #0B1F1E, content #0B1F1E, section #0B1F1E, dark #0B1F1E.
