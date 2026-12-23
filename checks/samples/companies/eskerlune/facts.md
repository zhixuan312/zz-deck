# Eskerlune presentation template: ground truth

Everything here describes `eskerlune-template.pptx` as built. Positions are fractions of the slide: x and w of its width, y and h of its height, measured from the top left corner.

## Company

- **Name:** Eskerlune. Invented.
- **Trade:** outdoor travel. Eskerlune sells small-group walking journeys in northern hill country (Iceland, Scotland, the Alps): hut to hut, eight walkers and two guides.
- **Who uses the template:** staff who present to travel partners and to guests. The sample deck is a partner briefing for the 2027 season.
- **Addresses:** all at example.com (`eskerlune.example.com`, `partners@eskerlune.example.com`). No real person is named.

## Name check

One web search was run on 2026-12-22 for the exact string `"Eskerlune"`. It returned no result for that term: only pages about eskers (the glacial landform) and a Norwegian farm called Eskelund. No company in outdoor travel, or in any trade, was found with the name, so it was kept. No second search was run.

## Slide

- 16:9, 12192000 x 6858000 EMU (13.333 x 7.5 in). One slide master, eight layouts, six sample slides.
- Outer margin 609600 EMU (48 pt): 0.0500 of the width, 0.0889 of the height.
- The slide ground is Paper, not white.
- Language of the sample text: British English (`en-GB`).

## Palette

Ten colours, all sampled from the five photographs. Theme colour scheme name: `Eskerlune Field`. The same names are in the theme's custom colour list.

| Name | Hex | Theme slot | Role | Taken from |
|---|---|---|---|---|
| Spruce | #212F2A | dk1 | Text, the dark end of the photograph scrim, the dark logo | the darkest firs in the mountainside photograph |
| White | #FFFFFF | lt1 | Text, rule and logo over photographs | snow |
| Fir | #47524D | dk2 | Secondary text: subtitles, footer, slide number, table headers | mid-tone firs in the mountainside photograph |
| Paper | #F2EDEA | lt2 | Slide background and the plates that sit on photographs | the overcast sky of the moor and mist photographs |
| Moss | #6E6E45 | accent1 | The one accent: list dashes, first chart series, links | the moss beside the path in the cover photograph |
| Bracken | #A29267 | accent2 | Second chart series, a warm highlight used sparingly | dry grass on the moor |
| Glacier | #8FA5B3 | accent3 | Third chart series, cool counterpoint | the blue of the snow shadow and sky in the cover photograph, deepened |
| Granite | #847D75 | accent4 | Hairline rules, table row lines, followed links | the rock slab in the tarn photograph |
| Mist | #D0C5C2 | accent5 | Empty picture placeholders, quiet fills | the mist band in the section photograph |
| Lava | #4C463F | accent6 | Sixth chart series, dark neutral | the gravel of the path in the cover photograph |
| (link) | #6E6E45 | hlink | Hyperlinks: Moss | |
| (followed link) | #847D75 | folHlink | Followed hyperlinks: Granite | |

Colour map on the master: bg1 = lt1 (White), tx1 = dk1 (Spruce), bg2 = lt2 (Paper), tx2 = dk2 (Fir). The master background is bg2, Paper.

Moss is the only accent in ordinary slides, and only as the dash of a list. Bracken, Glacier and Lava exist for charts. There is no bright colour, no gradient but the one photograph scrim, and no shadow.

## Typefaces
Read by `template read`: footer words align left; closing page from the Closing layout.
Read by `template read`: cover footer words: their read colour #212F2A.
Read by `template read`: section scrim gradient #212F2A (ink) at 0% opacity on stop 0% to 80% opacity on stop 100%, direction 180deg (top to bottom), over the photograph.


| Use | Typeface | Theme font |
|---|---|---|
| Headings | Source Serif 4, written in the file as `Source Serif 4` | major |
| Text | Inter, written in the file as `Inter`, Regular | minor |

Both are open-licence faces, shipped in `fonts/` with their licences (Source Serif 4 Regular, Bold and Italic; Inter Regular and Bold). No font is embedded in the pptx. The theme also names the Chinese face **Noto Serif SC** (east Asian font); its one shared copy is `../fonts-han/NotoSerifSC.ttf`.

| Text | Size | Colour | Other |
|---|---|---|---|
| Slide title | 32 pt Source Serif 4 | Spruce | left, line spacing 90%, tracking -0.2 pt, sentence case, never bold, anchored to the bottom of its box |
| Body, level 1 | 16 pt Inter | Spruce | no bullet, line spacing 110%, 10 pt before |
| Body, level 2 | 16 pt | Spruce | en dash (U+2013) in Moss, hanging indent 0.25 in, 5 pt before |
| Body, level 3 | 14 pt | Spruce | en dash in Moss, indent 0.5 in |
| Body, levels 4 and 5 | 12 pt | Spruce | en dash in Moss |
| Cover title | 36 pt Source Serif 4 | Spruce | on the plate |
| Cover subtitle | 14 pt Inter | Fir | |
| Section title | 44 pt Source Serif 4 | White | on the photograph |
| Section line | 11 pt Inter | White | all capitals, tracking +2 pt |
| Closing title | 28 pt Source Serif 4 | Spruce | on the plate |
| Closing text | 12 pt Inter | Fir | 3 pt before each line |
| Footer, date, slide number | 8 pt Inter | Fir | |
| Empty picture placeholder prompt | 12 pt Inter | Fir | centred |
| Table (sample slide 4) | header 9 pt capitals, tracking +1.2 pt, Fir; cells 11 pt Spruce | | no fills; a 0.75 pt Spruce line under the header, 0.5 pt Granite lines under rows; last column right-aligned |

Every text placeholder has zero internal margins, so text starts exactly on the margin.

## Photographs in the file

Five JPEGs, embedded as `ppt/media/image1.jpeg` to `image4.jpeg` and `image7.jpeg`. Where a frame's shape differs from the picture's, the picture is cropped with `a:srcRect`, never stretched.

| Media part | File in `photos/` | Pixels | Where it is used |
|---|---|---|---|
| image1.jpeg | eskerlune-trail.jpg | 1600 x 900 | Cover layout, full bleed, not cropped |
| image2.jpeg | eskerlune-mist.jpg | 1920 x 1080 | Section layout, full bleed, not cropped |
| image3.jpeg | eskerlune-slope.jpg | 1920 x 1280 | Master strip (cropped left 32.59%, top 0.00%, right 52.59%, bottom 0.00% of the picture); Closing layout, full bleed (cropped left 0.00%, top 12.81%, right 0.00%, bottom 2.81% of the picture) |
| image4.jpeg | eskerlune-moor.jpg | 1920 x 1281 | Content with photograph layout, panel (cropped left 29.76%, top 0.00%, right 25.76%, bottom 0.00% of the picture) |
| image7.jpeg | eskerlune-tarn.jpg | 1920 x 1280 | Sample slide 5 only, in the picture placeholder (cropped left 30.37%, top 0.00%, right 10.37%, bottom 0.00% of the picture) |

`image5.png` is the dark logo and `image6.png` the light logo.

## Slide master

Background: Paper. The master draws three things and holds five placeholders.

| Element | x | y | w | h | What it is |
|---|---|---|---|---|---|
| Photograph strip (picture) | 0.8750 | 0.0000 | 0.1250 | 1.0000 | The mountainside photograph, full height on the right edge. Drawn by the master, so every layout that shows master shapes carries it |
| Footer rule (line) | 0.0500 | 0.9000 | 0.8250 | 0.0000 | 0.5 pt, Granite. Runs from the left margin to the edge of the photograph strip |
| Logo (picture) | 0.0500 | 0.9194 | 0.0579 | 0.0278 | Dark logo, 0.2083 in high, bottom left, centred on the footer row |
| Title placeholder | 0.0500 | 0.0889 | 0.7750 | 0.1667 | Anchored bottom |
| Body placeholder (idx 1) | 0.0500 | 0.2889 | 0.7750 | 0.5667 | Anchored top |
| Date placeholder | 0.6000 | 0.9111 | 0.1500 | 0.0444 | Right-aligned |
| Footer placeholder | 0.1250 | 0.9111 | 0.4500 | 0.0444 | Left-aligned, starts to the right of the logo |
| Slide number placeholder | 0.7500 | 0.9111 | 0.0750 | 0.0444 | Right-aligned; its right edge is the right edge of the text column, 0.8250 |

The text column runs from x 0.0500 to 0.8250. The strip takes 0.8750 to 1.0000.

## Layouts

Eight, in this order.

### 1. `Cover` (type `title`; master shapes hidden)

| Element | x | y | w | h | What it is |
|---|---|---|---|---|---|
| Photograph (picture) | 0.0000 | 0.0000 | 1.0000 | 1.0000 | Full bleed. The path photograph |
| Plate (rectangle) | 0.0500 | 0.5222 | 0.4000 | 0.3889 | Paper, square corners, no outline. Lower left, one margin from the left and bottom edges |
| Logo (picture) | 0.0813 | 0.5667 | 0.0695 | 0.0333 | Dark logo on the plate, 0.25 in high |
| Title placeholder (ctrTitle) | 0.0813 | 0.6222 | 0.3375 | 0.1556 | 36 pt, anchored bottom, on the plate |
| Subtitle placeholder (idx 1) | 0.0813 | 0.7889 | 0.3375 | 0.0778 | 14 pt Fir, anchored top, on the plate |

No footer, date or slide number. The plate's inner margin is 381000 EMU (0.4167 in) left and right, 304800 EMU (0.3333 in) top and bottom.

### 2. `Section` (type `secHead`; master shapes hidden)

| Element | x | y | w | h | What it is |
|---|---|---|---|---|---|
| Photograph (picture) | 0.0000 | 0.0000 | 1.0000 | 1.0000 | Full bleed. The mist photograph |
| Scrim (rectangle) | 0.0000 | 0.5000 | 1.0000 | 0.5000 | Lower half. Linear gradient, top to bottom, Spruce at 0% to Spruce at 80% opacity |
| Title placeholder | 0.0500 | 0.6333 | 0.7000 | 0.2000 | 44 pt White, anchored bottom, directly on the photograph |
| Section rule (line) | 0.0500 | 0.8500 | 0.0750 | 0.0000 | 0.75 pt, White, short |
| Text placeholder (idx 1) | 0.0500 | 0.8667 | 0.5000 | 0.0444 | 11 pt White capitals: the part and its subject |
| Logo (picture) | 0.8573 | 0.8667 | 0.0927 | 0.0444 | Light logo, 0.3333 in high, bottom right, on the same line as the text placeholder |

No footer, date or slide number.

### 3. `Title and content` (type `obj`)

The layout draws nothing of its own. The master's photograph strip, rule and logo show, and the text stands to the left of the strip.

| Element | x | y | w | h | What it is |
|---|---|---|---|---|---|
| Title placeholder | 0.0500 | 0.0889 | 0.7750 | 0.1667 | Master position, anchored bottom |
| Content placeholder (idx 1) | 0.0500 | 0.2889 | 0.7750 | 0.5667 | Master body position, anchored top |
| Date placeholder (idx 10) | 0.6000 | 0.9111 | 0.1500 | 0.0444 | Master position, right-aligned |
| Footer placeholder (idx 11) | 0.1250 | 0.9111 | 0.4500 | 0.0444 | Master position |
| Slide number placeholder (idx 12) | 0.7500 | 0.9111 | 0.0750 | 0.0444 | Master position, right-aligned |

### 4. `Two content` (type `twoObj`)

The layout draws nothing of its own. The master's photograph strip, rule and logo show.

| Element | x | y | w | h | What it is |
|---|---|---|---|---|---|
| Title placeholder | 0.0500 | 0.0889 | 0.7750 | 0.1667 | Master position, anchored bottom |
| Content placeholder (idx 1) | 0.0500 | 0.2889 | 0.3750 | 0.5667 | Left column |
| Content placeholder (idx 2) | 0.4500 | 0.2889 | 0.3750 | 0.5667 | Right column |
| Date placeholder (idx 10) | 0.6000 | 0.9111 | 0.1500 | 0.0444 | Master position, right-aligned |
| Footer placeholder (idx 11) | 0.1250 | 0.9111 | 0.4500 | 0.0444 | Master position |
| Slide number placeholder (idx 12) | 0.7500 | 0.9111 | 0.0750 | 0.0444 | Master position, right-aligned |

The gutter between the columns is 0.0250 of the width.

### 5. `Content with photograph` (no type; user-drawn)

| Element | x | y | w | h | What it is |
|---|---|---|---|---|---|
| Photograph panel (picture) | 0.6250 | 0.0000 | 0.3750 | 1.0000 | The moor photograph, full height on the right. Drawn by the layout; it covers the master strip |
| Title placeholder | 0.0500 | 0.0889 | 0.5250 | 0.1667 |  |
| Content placeholder (idx 1) | 0.0500 | 0.2889 | 0.5250 | 0.5667 | Text beside the panel |
| Footer placeholder | 0.1250 | 0.9111 | 0.2875 | 0.0444 |  |
| Slide number placeholder | 0.5000 | 0.9111 | 0.0750 | 0.0444 | Right edge at 0.5750, the end of the text column |

No date placeholder. The master's rule, logo and strip still draw; the rule shows from the left margin to the panel's edge.

### 6. `Picture and text` (type `picTx`)

| Element | x | y | w | h | What it is |
|---|---|---|---|---|---|
| Picture placeholder (type pic, idx 13) | 0.5000 | 0.0000 | 0.5000 | 1.0000 | The right half, full height. Empty, it is a Mist rectangle with a prompt; it covers the master strip |
| Title placeholder | 0.0500 | 0.0889 | 0.4000 | 0.1667 |  |
| Text placeholder (body, idx 1) | 0.0500 | 0.2889 | 0.4000 | 0.5667 | The text box beside the picture |
| Footer placeholder | 0.1250 | 0.9111 | 0.2500 | 0.0444 |  |
| Slide number placeholder | 0.4000 | 0.9111 | 0.0500 | 0.0444 | Right edge at 0.4500 |

No date placeholder.

### 7. `Title only` (type `titleOnly`)

The layout draws nothing of its own. The master's photograph strip, rule and logo show; the space under the title is free.

| Element | x | y | w | h | What it is |
|---|---|---|---|---|---|
| Title placeholder | 0.0500 | 0.0889 | 0.7750 | 0.1667 | Master position, anchored bottom |
| Date placeholder (idx 10) | 0.6000 | 0.9111 | 0.1500 | 0.0444 | Master position, right-aligned |
| Footer placeholder (idx 11) | 0.1250 | 0.9111 | 0.4500 | 0.0444 | Master position |
| Slide number placeholder (idx 12) | 0.7500 | 0.9111 | 0.0750 | 0.0444 | Master position, right-aligned |

### 8. `Closing` (no type; user-drawn; master shapes hidden)

| Element | x | y | w | h | What it is |
|---|---|---|---|---|---|
| Photograph (picture) | 0.0000 | 0.0000 | 1.0000 | 1.0000 | Full bleed. The mountainside photograph, whole |
| Plate (rectangle) | 0.5750 | 0.5222 | 0.3750 | 0.3889 | Paper, square corners. Lower right, one margin from the right and bottom edges |
| Logo (picture) | 0.6062 | 0.5667 | 0.0695 | 0.0333 | Dark logo on the plate, 0.25 in high |
| Title placeholder | 0.6062 | 0.6333 | 0.3125 | 0.0889 | 28 pt, anchored top |
| Text placeholder (body, idx 1) | 0.6062 | 0.7333 | 0.3125 | 0.1333 | 12 pt Fir: who to write to |

No footer, date or slide number.

## Logo

- `logo.svg`: the master drawing, viewBox 445 x 120 (ratio 3.708 : 1), Spruce #212F2A, strokes only, no fill, no typeface. A ring (the moon, "lune") holding one winding line (a path along an esker), then the wordmark ESKERLUNE in drawn monoline capitals, widely spaced.
- `logo.png`: the same in Spruce on a transparent ground, 1780 x 480 px. In the file as `image5.png`.
- `logo-light.png`: the same in White on a transparent ground, 1780 x 480 px, for use over a photograph. In the file as `image6.png`.

| Where | Version | x | y | w | h |
|---|---|---|---|---|---|
| Master footer (every content slide) | dark | 0.0500 | 0.9194 | 0.0579 | 0.0278 |
| Cover, on the plate | dark | 0.0813 | 0.5667 | 0.0695 | 0.0333 |
| Section, bottom right on the photograph | light | 0.8573 | 0.8667 | 0.0927 | 0.0444 |
| Closing, on the plate | dark | 0.6062 | 0.5667 | 0.0695 | 0.0333 |

The logo never sits on a photograph in the dark version, and never on Paper in the light one.

## Footer

Exact text, in the master, in every layout that has a footer, and in sample slides 3, 4 and 5:

`Walking journeys in the high north · eskerlune.example.com`

(The separator is a middle dot, U+00B7, with one space each side.) The slide number is a `slidenum` field. The cover, section and closing slides have no footer and no number.

## Corners and rules

- Every corner is square: plates, pictures, panels and the picture placeholder are plain rectangles. Nothing is rounded.
- No outline on any shape, no shadow, no glow, no bevel.
- Rules are hairlines: the footer rule is 0.5 pt Granite; the section rule is 0.75 pt White; table lines are 0.5 pt Granite with 0.75 pt Spruce under the header.
- A photograph always bleeds off at least two edges of the slide: full bleed, a full-height strip or panel on the right, or the right half. It is never boxed, framed or tilted, and text never sits on it without the plate or the scrim.
- The theme's default shape is a Mist rectangle without an outline and with 12 pt centred Spruce text; the default line is 0.5 pt Granite.

## Sample slides

| # | Layout | Content |
|---|---|---|
| 1 | Cover | "New paths for the 2027 season" / "Partner briefing · January 2027" |
| 2 | Section | "Where we walk next" / "Part one · New routes for 2027" |
| 3 | Content with photograph | "Three new routes, all above the last farm": two paragraphs and three dashed lines, beside the moor panel |
| 4 | Two content | "Departures and prices for 2027": text on the left, a four-column table of departures on the right (in the idx 2 placeholder), beside the master strip |
| 5 | Picture and text | "Day four: the tarn under the north wall": the tarn photograph in the picture placeholder, text on the left |
| 6 | Closing | "Walk with us in 2027" and the partner desk's addresses |

## Files

- `eskerlune-template.pptx`: one master, eight layouts, six sample slides, five photographs and two logo pictures.
- `pages.pdf`: the six slides as LibreOffice 26.8.3 draws them, exported with Source Serif 4 and Inter visible through an isolated font configuration.
- `logo.svg`, `logo.png` (dark; in the pptx as `image5.png`), `logo-light.svg`, `logo-light.png` (light; `image6.png`).
- `photos/`: the five CC0 photographs and `SOURCES.md` with their pages, authors and quoted licence.
- `fonts/`: Source Serif 4 and Inter files with their licences and `SOURCES.md`.
- `facts.md`: this document.

`../make.mjs` writes the pptx from the template data, the logo drawings and deterministic zip entries with fixed
document dates; the pdf is the LibreOffice export (`soffice --headless --convert-to pdf`). The PDF embeds
SourceSerif4-Regular and Inter-Regular. The file has not been opened in Microsoft PowerPoint.

## Soft palette names (`pale`, `mist`, `whisper`)

These names are soft tints in the engine, so a colour of theirs holds one only when its contrast with the content ground (Paper, #F2EDEA) is 2:1 or less; this requirement changed for this rule. Measured: `mist` keeps Mist (accent5, #D0C5C2, 1.45:1); `pale` is our tint #CFD4D7 made from accent4 Granite (#847D75, 3.50:1) with Glacier (mid, #8FA5B3) at 35%, and Granite stays unchanged as part-4; `whisper` is our tint #D2D6D8 made from accent6 Lava (#4C463F, 8.02:1) at 32% (the lowest share that keeps it visible at 1.25:1, 1.26:1 here), and Lava stays unchanged in its theme slot.

Read by `template read`: title weight 400; corner factor 0; table form rules (header ground transparent, words #47524D, rule #212F2A); table header weight 400; slide grounds cover #F2EDEA, content #F2EDEA, section #212F2A, dark #212F2A.
