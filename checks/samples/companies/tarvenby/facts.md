# Tarvenby Logistics — template facts

Company (fictional): freight and warehousing operator moving pallets between ports, depots and stores for retailers. All content, figures and addresses are invented (`example.com` only).

## Palette (theme colour scheme "Tarvenby Harbour", ppt/theme/theme1.xml)

| Theme slot | Hex | Name | Role |
|---|---|---|---|
| dk1 | 0E1F33 | Harbour Navy | Body and title text on light slides; ground of cover and closing slides; table header fill |
| lt1 | FFFFFF | White | Light-slide background; text on dark grounds |
| dk2 | 2B4560 | Deep Slate | Secondary text (chart takeaway line) |
| lt2 | F3EEE4 | Pallet Sand | Side-panel fill on the chart layout; subtitle text on dark grounds; gridlines |
| accent1 | F5A800 | Signal Amber | Primary accent: bullets, title slat, current-year series, logo block |
| accent2 | 0E7C86 | Container Teal | Section divider ground; second slat on cover/closing |
| accent3 | 6C8EAD | Tide Blue | Comparison series (prior year) in charts |
| accent4 | C8472D | Port Red | Alerts / negative values (defined, not used in samples) |
| accent5 | 5F6F7D | Steel Grey | Footer text, footer rule, third slat |
| accent6 | 5E8C3A | Depot Green | Positive values (defined, not used in samples) |
| hlink | 0E7C86 | Container Teal | Hyperlinks |
| folHlink | 7A6A99 | Muted Violet | Followed hyperlinks |

Additional literal colour (logo files only, not in the theme): 24476B, the logo tile on dark grounds (`logo-light`, embedded in the pptx for the cover, section and closing layouts).

## Typefaces (theme font scheme "Tarvenby Type")
Read by `template read`: footer words align left; closing page from the Closing layout.
Read by `template read`: cover footer words: their read colour #F3EEE4.


- Headings (major font): **Barlow Condensed**, bold. Slide titles, section number, big cover and closing titles.
- Body (minor font): **Barlow**, regular. Bullets, takeaways, table text, footer.
- Numbers: **Barlow Condensed** (the theme heading font, referenced as `+mj-lt`): table figures and slide numbers.
- Both are open-licence faces, shipped in `fonts/` with their licences (Barlow Condensed Regular and Bold; Barlow Regular and Bold). No font is embedded in the pptx.
- The theme also names the Chinese face **Noto Sans SC** (east Asian font); its one shared copy is `../fonts-han/NotoSansSC.ttf`.

## Grounds, corners and lines

- Light ground (white) for content layouts: Title and Content, Two Content, Chart or Table.
- Dark grounds for emphasis layouts: Cover and Closing on Harbour Navy 0E1F33; Section Divider on Container Teal 0E7C86.
- Corners are square everywhere: no rounded rectangles, no shadows, no gradients (flat fills only).
- Lines: a 0.75 pt Steel Grey hairline (45% opacity) above the footer; table rows separated by 0.75 pt hairlines, no vertical lines, no banding.
- Signature motifs: a short Signal Amber "slat" bar (0.7 in x 0.09 in) above every title on light slides (0.9 in x 0.1 in on cover/closing); three stacked horizontal "pallet slat" bars in amber, teal and steel, flush to the right edge, on Cover and Closing; a vertical amber bar on the left edge of the Section Divider. Bullets are a small square (▪) in amber; second-level bullets are an en dash.

## Layouts (slide master "Tarvenby Corporate")

1. Cover (title)
2. Section Divider (large faded section number, title, one-line subtitle)
3. Title and Content
4. Two Content
5. Chart or Table (title, takeaway line, chart/table placeholder, sand "key figures" panel on the right)
6. Closing (thank-you title, contact lines)

Six sample slides use them in that order (Cover, Section Divider, Title and Content, Two Content with a table, Chart or Table with a clustered column chart, Closing).

## Logo

- Lockup: a square navy tile (0E1F33) holding a white T in thin strokes with a short amber (F5A800) bar under it, then the wordmark TARVENBY drawn as geometric strokes, with a short amber bar under the first letters. Drawn as paths (no font needed).
- Placement: top right of every light-ground slide (on the master), 1.68 in x 0.40 in, right edge on the 0.6 in margin, top at 0.42 in. On Cover and Closing it is top left, 2.52 in x 0.6 in, at (0.6 in, 0.6 in), in the light variant (tile 24476B, white wordmark). On the Section Divider it is top right, light variant. All are pictures (PNG).
- Files: `logo.svg` and `logo.png` (navy wordmark, transparent background, 920 x 200), `logo-light.svg` and `logo-light.png` (light variant, 920 x 200).

## Footer

- Exact footer text: `Tarvenby Logistics · Confidential – Internal use only` (middle dot, en dash).
- Bottom left, 10 pt body font (Barlow), Steel Grey on light slides, sand at 70% opacity on dark slides.
- Page number: bottom right, 10 pt bold Barlow Condensed, plain number (no "Page"), on every slide except the Cover (the Cover has the footer text only).
- No date field.

## Sizes (pt)

Title 36 bold (cover and closing 54, section 48, section number 160); body level 1 20, level 2 18, level 3 16; chart takeaway 18; side panel 16; footer 10. Slide size 13.333 x 7.5 in (16:9). Outer margin 0.6 in.

## Recognisable as Tarvenby

Flat navy-and-amber freight look, condensed bold Barlow Condensed headlines, the amber slat above titles, the three stacked slats on the cover and closing, teal section dividers, the sand key-figures panel, and the confidentiality footer.

## Files

- `tarvenby-template.pptx`: one master, six layouts, six sample slides, one chart with its workbook, two logo pictures.
- `pages.pdf`: the six slides as LibreOffice 26.8.3 draws them, exported with Barlow Condensed and Barlow visible through an isolated font configuration.
- `logo.svg`, `logo.png`, `logo-light.svg`, `logo-light.png`.
- `fonts/`: Barlow Condensed and Barlow files with their licences and `SOURCES.md`.
- `facts.md`: this document.

`../make.mjs` writes the pptx from the template data, the logo drawings and deterministic zip entries with fixed
document dates. The PDF embeds Barlow-Bold, Barlow-Regular, BarlowCondensed-Bold and BarlowCondensed-Regular (plus
DejaVuMathTeXGyre-Regular for the bullet glyph). The file has not been opened in Microsoft PowerPoint.

## Soft palette names (`pale`, `mist`, `whisper`)

These names are soft tints in the engine, so a colour of theirs holds one only when its contrast with the content ground (white, #FFFFFF) is 2:1 or less; this requirement changed for this rule. Measured: all three become our tints made with Tide Blue (mid, accent3, #6C8EAD): `pale` #CCD7E2 from accent4 Port Red (#C8472D, 4.78:1), which stays unchanged as part-4; `mist` #D7E0E9 from accent5 Steel Grey (#5F6F7D, 5.18:1) at 27% and `whisper` #DFE6ED from accent6 Depot Green (#5E8C3A, 3.97:1) at 22% (the lowest shares that keep each tint visible at 1.25:1, 1.34:1 and 1.26:1 here). Steel Grey and Depot Green stay unchanged in their theme slots.

Read by `template read`: footer hairline shape #5F6F7D at 45% opacity (solid fill keeps its alpha 0.45).
Read by `template read`: title weight 700; corner factor 0; table form fill (header ground #0E1F33, words #FFFFFF, rule #5F6F7D73); table header weight 700; slide grounds cover #0E1F33, content #FFFFFF, section #0E7C86, dark #0E7C86.
