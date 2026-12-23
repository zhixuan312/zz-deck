# Wrenholt Private Bank — report template: the facts of the design

Everything here is fictional (bank, foundation, figures, addresses at example.com). The file is `wrenholt-report.docx`.

## Palette (set in word/theme/theme1.xml, colour scheme "Wrenholt")

| Hex | Name | Theme slot | Role |
|---|---|---|---|
| 17382F | Wren Green | accent1 | Primary brand colour: logo tile, Title, Heading 1, table header fill, cover block |
| A67C3D | Moor Bronze | accent2 | Accent: all rules and borders, Heading 3, cover eyebrow, footer classification, list bullets and numbers |
| 2E5E4E | Leaf Green | accent3 | Heading 2, hyperlinks (hlink) |
| E6ECE8 | Mist | accent4 | Table banding (every second body row), hairlines between rows |
| 8E3B2B | Heather Rust | accent5 | Negative figures in the table |
| D9C7A0 | Sand | accent6 | Labels on the green cover block |
| 1D2421 | Ink | dk1 | Body text |
| 5F6B66 | Slate | dk2 | Subtitle, captions, source notes, header and footer text |
| F5F0E6 | Parchment | lt2 | Table total-row fill; text on the green cover block |
| FFFFFF | Paper | lt1 | Page ground; text on green fills |

Paper / ground colour: plain white (FFFFFF), no page background. Light theme only.

## Typefaces (set in the theme font scheme "Wrenholt" and in the named styles)

| Role | Typeface (commercial) | Where |
|---|---|---|
| Headings (major font) | **Tiempos Headline** | Title, Heading 1, Heading 2, cover values, 38 pt cover title |
| Body (minor font) | **Söhne** | Normal, Body Text, Heading 3, captions, header, footer, lists |
| Numbers | **Söhne Mono** | Table figures (style "Table Number"), set directly in that style, not in the theme |

Sizes: body 10 pt, line spacing 1.35; Title 38 pt; Heading 1 22 pt; Heading 2 15 pt; Heading 3 9.5 pt bold capitals, tracked; Caption 8.5 pt bold; table text 9 pt, table figures 8.5 pt.

These three commercial faces are named in the document with **no font file** (the case of no font file given); no font is embedded. The theme also names the Chinese face **Noto Serif SC** (east Asian font); its one shared copy is `../fonts-han/NotoSerifSC.ttf`. `fonts/SOURCES.md` records the faces and the shared Chinese file.

## Named styles
Title, Subtitle, Heading 1–3, Normal, Body Text, Caption, List Bullet, List Number, Header, Footer, plus custom: Eyebrow, Table Text, Table Number, Table Head, Source Note, Cover Label, Cover Value, and the table style **Wrenholt Table** (header row Wren Green with white bold text; banded rows Mist; last row Parchment, bold, with a green top rule; 1.5 pt Moor Bronze rule above and below the table; no vertical lines).

## Rules, borders and corners
- Corners: square everywhere (radius 0): logo tile, cover block, table.
- Heading 1: 0.75 pt Moor Bronze rule underneath, full text width.
- Header: 0.75 pt Moor Bronze rule underneath. Footer: 0.5 pt Slate rule above.
- Cover: a 1.5 pt Moor Bronze rule above the eyebrow "INVESTMENT MEMORANDUM".
- Bullets are a small square (▪) in Moor Bronze; numbered items use bold Moor Bronze numerals.

## Page
A4, margins 2.5 cm left and right, 3.0 cm top, 2.8 cm bottom. The cover has a different first page: no header, and a footer without a page number. Heading 1 starts "1  Purpose and recommendation" on a new page (one explicit page break before it); "3  Proposed allocation" follows on the current page, and the table's rows do not split across pages.

## Logo
Mark: a square Wren Green tile with a "W" in Parchment and a Moor Bronze horizontal bar across it, which reads as a horizon over a moor. Lockup: tile, then "WRENHOLT" in tracked capitals (Wren Green, serif), a bronze hairline, and "PRIVATE BANK" in tracked small capitals (Slate, sans).
Placement: on pages 2+ it is a picture (logo.png, 4.2 cm wide) at the left of the header, with the document label at the right. On the cover it is the same picture, 7.0 cm wide, at the top left of the body. There is no logo in the footer.
`logo.svg` is the drawing (viewBox 520 x 140) and `logo.png` is 1040 x 280 px with a transparent ground; the wordmark in the SVG names Tiempos Headline and Söhne with serif and sans fallbacks.

## Exact header and footer text
- Header (pages 2 onward): logo picture, then a right-aligned tab, then: `Investment Memorandum  |  WRN-IM-2027-014` (two spaces on each side of the bar)
- Footer line 1 (bold, Moor Bronze, tracked capitals): `STRICTLY PRIVATE & CONFIDENTIAL`; on pages 2 onward a right-aligned tab and then `Page <PAGE> of <NUMPAGES>` (fields)
- Footer line 2 (7.5 pt, Slate): `Wrenholt Private Bank is a fictional institution created to test document templates. Figures are invented and illustrative; nothing here is an offer or advice. wrenholt.example.com`
- The cover footer carries the same two lines but without "Page … of …".

## Cover

Read by `template read`: cover label above title face Söhne (sans); table style Wrenholt Table read: header ground #17382F, words #FFFFFF, rule #17382F, zebra rows.
Read by `template read`: cover label above title colour #A67C3D, caps yes, tracking 0.316 em; cover rule top border 1.5 pt #A67C3D under style Eyebrow; cover panel fill #17382F, label #D9C7A0, value #F5F0E6, 5 rows.
Read by `template read`: footer words align left; closing page derived from the cover.
Read by `template read`: cover footer words: their read colour #A67C3D; slide title rule 0.75 pt #A67C3D (Moor Bronze, accent2, Heading 1 bottom border).
Read by `template read`: table header weight 700; Chinese face Noto Serif SC is a serif, so the system Chinese fallback is "Songti SC", "Noto Serif CJK SC", SimSun.

Logo; rule and eyebrow `INVESTMENT MEMORANDUM`; title `Strategic Allocation Review 2027` (Tiempos Headline, Wren Green); subtitle `Investment memorandum for the Harrowgate Family Foundation` (Slate); then a full-width Wren Green block (a shaded table, not a picture) with five label/value rows:
Prepared for: Investment Committee, Harrowgate Family Foundation (fictional) · Prepared by: Investment Office, Wrenholt Private Bank · Reference: WRN-IM-2027-014 · Date: 21 December 2026 · Classification: Strictly private & confidential.

## Sample content (all invented)
Sections: 1 Purpose and recommendation (with a four-item bullet list), 2 Market context, 3 Proposed allocation (one table, "Table 1. Current and proposed strategic allocation, as at 30 November 2026 (all figures invented for illustration)"), 4 Risks and mitigations (four Heading 3 items), 5 Next steps (four-item numbered list).
Table columns: Asset class · Current weight (%) · Proposed weight (%) · Change (pp) · Proposed value (GBP m). Rows: Global equities 38.0 / 41.0 / +3.0 / 168.9; Investment-grade bonds 27.0 / 26.0 / −1.0 / 107.1; Inflation-linked bonds 6.0 / 8.0 / +2.0 / 33.0; Real assets (land and infrastructure) 10.0 / 12.0 / +2.0 / 49.4; Private markets 10.0 / 8.0 / −2.0 / 33.0; Cash and short-term deposits 9.0 / 5.0 / −4.0 / 20.6; Total 100.0 / 100.0 / 0.0 / 412.0. Currency: GBP. Portfolio value GBP 412.0 million. Recipient: Harrowgate Family Foundation; contact address foundations@wrenholt.example.com.

## What makes it recognisably Wrenholt
Deep wren green with bronze hairlines and nothing else loud; a serif headline face over a neutral grotesque; square corners; the green cover block with sand labels; the bronze rule under every Heading 1; negative numbers in rust; strictly-private classification in the footer on every page, including the cover.

## Files

- `wrenholt-report.docx`: the document template with its sample content, header and footer parts, styles, theme and logo picture.
- `pages.pdf`: the four A4 pages as LibreOffice 26.8.3 draws them. The named commercial faces have no files, so the export's replacement table maps them to Liberation Serif, Liberation Sans and Liberation Mono; its PDF embeds LiberationSerif, LiberationSans and LiberationMono.
- `logo.svg`, `logo.png`.
- `fonts/SOURCES.md`: the three named commercial faces (no files) and the shared Chinese face `../fonts-han/NotoSerifSC.ttf`.
- `facts.md`: this document.

`../make.mjs` writes the docx from the template data, the logo drawing and deterministic zip entries with fixed
document dates. The file has not been opened in Microsoft Word.

## Soft palette names (`pale`, `mist`, `whisper`)

These names are soft tints in the engine, so a colour of theirs holds one only when its contrast with the content ground (white, #FFFFFF) is 2:1 or less; this requirement changed for this rule. Measured: `pale` keeps Mist (accent4, #E6ECE8, 1.20:1); `whisper` keeps Sand (accent6, #D9C7A0, 1.66:1); `mist` is our tint #D5DFDC made from accent5 Heather Rust (#8E3B2B, 7.47:1) with Leaf Green (mid, #2E5E4E) at 20%, and Heather Rust stays unchanged in its theme slot.

Read by `template read`: title weight 400; corner factor 0; table form zebra (header ground #17382F, words #FFFFFF, rule #17382F); slide grounds cover #FFFFFF, content #FFFFFF, section #FFFFFF, dark #FFFFFF.
