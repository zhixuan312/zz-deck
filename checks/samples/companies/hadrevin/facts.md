# Hadrevin — template facts

## The company (invented)

- Hadrevin is a mid-size enterprise IT services firm of about 400 staff.
- It integrates ERP and warehouse management software for manufacturers: rollouts, interfaces, data migration, hypercare.
- Everything here is invented: the firm, its projects, figures and dates. No person is named; addresses are at `example.com` only.

## Theme colours (colour scheme "Hadrevin", `ppt/theme/theme1.xml`)

| Slot | Hex | Role |
|---|---|---|
| dk1 | 000000 | All body text (`tx1`) |
| lt1 | FFFFFF | Slide ground (`bg1`); title text on the blue band and blocks |
| dk2 | 003A70 | A darker navy; defined, used nowhere |
| lt2 | EEECE1 | Office 2007–2010 default tan, never changed; used nowhere |
| accent1 | 0B4EA2 | Corporate blue: title band, cover and closing blocks, section ground, logo, first chart series, column headings on the two-content sample |
| accent2 | E8731A | Orange: the thin line under the band, the lines on cover, section and closing, the table header row, second chart series, the crossbar in the logo |
| accent3 | 9BBB59 | Office default green, never changed; third chart series |
| accent4 | 8064A2 | Office default purple, never changed; used nowhere |
| accent5 | 4BACC6 | Office default aqua, never changed; used nowhere |
| accent6 | F79646 | Office default orange, never changed; used nowhere |
| hlink | 0000FF | Office default link blue |
| folHlink | 800080 | Office default followed-link purple |

Colours written directly, outside the theme: footer grey 898989; footer rule BFBFBF; table borders 000000; table band F2F2F2;
status cells 00B050 (green), FFC000 (amber), FF0000 (red); note text 595959 and 7F7F7F; chart axes and gridlines 868686.

## Faces and sizes
Read by `template read`: footer words align center; closing page from the Closing layout.
Read by `template read`: cover footer words: their read colour #000000.
Read by `template read`: table header weight 700.


- One face: Liberation Sans, open-licence and shipped in `fonts/` with its licence (Regular, Bold and Italic). The theme's major and minor font are both `Liberation Sans`; nothing is embedded in the pptx. The theme also names the Chinese face **Noto Sans SC** (east Asian font); its one shared copy is `../fonts-han/NotoSansSC.ttf`.
- Title: 28 pt bold, white, left, centred vertically in the band.
- Body, five levels: 20 / 18 / 16 / 14 / 12 pt, regular, black, the default round bullet `•` at every level, 20% space before.
- Footer (date, confidentiality line, page number): 9 pt, grey 898989.
- Cover: title 36 pt bold, subtitle 20 pt, "Presenter · Date" 14 pt, all white.
- Section header: title 40 pt bold, subtitle 20 pt, white.
- Closing: "Thank you" 44 pt bold, "Questions?" 28 pt, contact line 16 pt.
- As the sample slides were filled: bullets 16 pt with sub-bullets at 12 and 11 pt; two-content text 16 and 14 pt under an 18 pt bold blue heading;
  table text 12 pt; notes 10 and 9 pt; chart text 14 pt.

## Slide and master

- 16:9, 13.333 x 7.5 in (12192000 x 6858000 EMU), white ground, side margin 0.3 in.
- The master draws: a blue band across the top (full width, 0.95 in high); an orange line under it (0.05 in); the white logo at the top right
  inside the band (2.0 x 0.4 in); a 0.5 pt grey rule above the footer.
- Master placeholders, each with its own `a:xfrm`: title (in the band), body (0.3 in from the sides, 1.1 in to 6.85 in), date `dt` (bottom left),
  footer `ftr` (bottom centre, "Hadrevin – Company Confidential"), slide number `sldNum` (bottom right).

## Layouts

| # | Name | `type` | What stands on it |
|---|---|---|---|
| 1 | Title Slide | `title` | Own shapes only (`showMasterSp="0"`). White ground; the colour logo large at the top left (4.5 in wide); a blue block over the lower half with an orange line along its top edge; in the block the title (`ctrTitle`), a subtitle (`subTitle`) and a text placeholder "Presenter · Date". No footer. |
| 2 | Title and Content | `obj` | The master's band, line, logo and rule; title; one content placeholder; date, footer, page number. |
| 3 | Section Header | `secHead` | Own shapes only. The whole ground in the blue (`p:bg`); the white logo at the top right; the title in white, bottom-anchored at the left; a short orange bar under it; a one-line subtitle; date, footer and page number in the master's grey. |
| 4 | Two Content | `twoObj` | As Title and Content, with two content placeholders side by side (6.2 in each, 0.33 in apart). |
| 5 | Title Only | `titleOnly` | The master's shapes, the title, and the footer row. |
| 6 | Closing | none (a custom layout) | Own shapes only. A blue block over the top 4.3 in with an orange line under it; "Thank you" as the title placeholder's words; "Questions?" as a fixed text box; a centred contact line (text placeholder, "Name  \|  name@example.com  \|  www.example.com"); the colour logo centred below; footer and page number, no date. |

## The six sample slides (a quarterly project status review)

1. Cover (Title Slide): "Q3 2026 Project Status Review".
2. Section header: "Programme Overview".
3. Bullets (Title and Content): seven bullets with seven sub-bullets and one third-level bullet, shrunk to 16 / 12 / 11 pt.
4. Two content: "Completed in Q3" and "Planned for Q4".
5. Table (Title Only): a real `a:tbl` in a `p:graphicFrame`, 7 columns by 7 rows, every border drawn in 1 pt black, an orange header row, grey bands, red/amber/green status cells.
6. Chart (Title and Content): clustered columns, three series, legend at the right; a 9 pt italic note under it says all figures, projects and dates are invented.

No sample slide uses the Closing layout.

## The chart

A real chart part: `ppt/charts/chart1.xml` (`c:barChart`, `barDir="col"`, `grouping="clustered"`, three series filled with `accent1`, `accent2`, `accent3`),
shown through a `p:graphicFrame` in the content placeholder of slide 6. Its data is also kept as a workbook part,
`ppt/embeddings/Microsoft_Excel_Sheet1.xlsx`, which `../make.mjs` writes itself. Nothing is drawn with rectangles.

## The logo

- A blue rounded square tile holding an "H" made of two white bars and an orange crossbar, then the wordmark HADREVIN in slanted bold capitals, drawn as strokes (no font needed).
- `logo.svg` and `logo.png` (800 x 160 px, transparent ground): the colour version, for a white ground. On the cover and the closing layout.
- `logo-light.svg` and `logo-light.png` (800 x 160 px, transparent ground): all white, the "H" cut out of the tile, for the blue ground. On the master's band and the section header.
- Both PNGs are embedded in the .pptx (`ppt/media/`).

## What is deliberately ordinary or weak

- Footer type is 9 pt grey 898989 on white: contrast 3.5:1, under the 4.5:1 a small text needs.
- On the section header the same grey footer stands on the blue: 2.29:1.
- The table header is white bold 12 pt on orange: 3.04:1. The status cells: white on green 2.87:1, white on red 4.0:1.
- The third chart series is the Office default green 9BBB59: 2.18:1 against white.
- The orange line under the band is 0.05 in thin and carries no meaning.
- Five bullet levels, down to 12 pt, all with the same round bullet; staff shrink them further (11 pt on the sample).
- One face, Liberation Sans, for everything; hierarchy is size and bold only.
- Tight 0.3 in margins and a body box the full width of the slide: lines of more than 100 characters at 16 pt.
- The title shares the band with the logo and has one line only; a long title would run toward the logo (the title box ends 0.33 in before it).
- Every table border is drawn in black, with bands as well; the status colours are Office's standard colours, outside the theme.
- The chart is PowerPoint's default form: no title, no data labels, gridlines, legend at the right, theme accents in order.
- Half the theme was never set: lt2, accent3 to accent6 and both link colours are the Office 2007–2010 defaults; dk2 is defined and unused.
- A crowded footer of three items on every slide, with a rule above it; the master's date is a field in `dd/mm/yyyy`, while staff typed "14 October 2026" by hand.
- The cover has no confidentiality line; the closing has no date; "Questions?" is a fixed text box, not a placeholder.
- Notes under the table and the chart are 10 and 9 pt.
- The white logo sits on every content slide at 2.0 in; the cover repeats it at 4.5 in.

## Files

- `hadrevin-template.pptx`: the template with its six sample slides.
- `pages.pdf`: the six slides as LibreOffice 26.8.3 draws them, exported with Liberation Sans visible through an isolated font configuration.
- `logo.svg`, `logo.png`, `logo-light.svg`, `logo-light.png`.
- `fonts/`: Liberation Sans files with their licence and `SOURCES.md`.
- `facts.md`: this document.

## How the files were made

- `../make.mjs` writes the pptx from the template data, the logo drawings and deterministic zip entries with fixed
  document dates. Before writing it checks that every part parses, has a content type, and that every relationship leads
  to a part. Two builds give the same bytes.
- The PDF embeds LiberationSans, LiberationSans-Bold and LiberationSans-Italic.
- The workbook part is written but never read back: only the chart's own cached values are drawn.
- The file has not been opened in Microsoft PowerPoint or Keynote, and the workbook has not been opened in Excel.

## Soft palette names (`pale`, `mist`, `whisper`)

These names are soft tints in the engine, so a colour of theirs holds one only when its contrast with the content ground (white, #FFFFFF) is 2:1 or less; this requirement changed for this rule. Measured: all three become our tints made with the green mid (accent3, #9BBB59): `pale` #DCE7C5 from accent4 purple (#8064A2, 4.93:1), which stays unchanged as part-4; `mist` #DAE6C2 from accent5 aqua (#4BACC6, 2.62:1) at 37% and `whisper` #DFE9CA from accent6 orange (#F79646, 2.23:1) at 32% (the lowest shares that keep each tint visible at 1.25:1, 1.31:1 and 1.26:1 here). The aqua and orange stay unchanged in their theme slots.

Read by `template read`: title weight 700; corner factor 0; table form grid (header ground #E8731A, words #FFFFFF, rule #E8731A); slide grounds cover #FFFFFF, content #FFFFFF, section #0B4EA2, dark #0B4EA2.
