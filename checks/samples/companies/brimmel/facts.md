# Brimmel: template facts

Everything here is invented. Addresses are at `example.com`; no real person is named.

## Company

**Brimmel Oat Co.** (logo and everyday name: "brimmel", always lower case in the logo) makes oat drinks and delivers them to
households by weekly doorstep subscription, in a returnable crate. Three cartons appear in the samples: Everyday Oat,
Barista Oat and Choc Oat. The name plays on "to the brim". Strapline: "Oat drinks for the whole table".

## Name check

One web search was run on 2026-12-22 with the query `"Brimmel" oat drink OR oat milk brand`. It returned no oat drink,
oat milk or other drink brand named Brimmel; the results were other brands only (Oatly, MOMA, Alpro, PureOaty, Rude
Health, MYOM). The name was kept. This is one search, not a trademark clearance.

## Palette (theme colour scheme "Brimmel Breakfast", `ppt/theme/theme1.xml`)

| Theme slot | Hex | Name | Role |
|---|---|---|---|
| dk1 | 3A2618 | Cocoa | All titles and body text on light grounds; table text |
| lt1 | FFFFFF | Milk | Content cards on the cream ground; text on Marmalade |
| dk2 | 6E4B35 | Malt | Secondary text: footer, chapter subtitle, cover strapline, chart labels |
| lt2 | FFF3E0 | Oat Cream | The ground of every content slide; cover subtitle; chart gridlines |
| accent1 | E95F1C | Marmalade | The one strong colour: cover and closing ground, page-number sticker, bullets, title smile, first chart series, table header |
| accent2 | FFCE6B | Butter | Soft support: chapter ground, corner sun, notes card, second chart series, second-level bullets |
| accent3 | F9BFA8 | Peach | Soft support: corner bubble, empty picture circle, third chart series, chart baseline |
| accent4 | B9D3A8 | Sprout | Soft green for a fourth chart series or a positive value (defined, not used in the samples) |
| accent5 | C98A4B | Crust | Toffee tone for a fifth chart series (defined, not used in the samples) |
| accent6 | D8435A | Berry | Alerts and negative values (defined, not used in the samples) |
| hlink | C4501A | Deep Marmalade | Hyperlinks |
| folHlink | 8C5A7A | Plum | Followed hyperlinks |

The master maps `bg1` to lt1, `tx1` to dk1, `bg2` to lt2 and `tx2` to dk2, and its background is `bg2`, so the default
slide ground is Oat Cream, not white. Every fill, line and text colour in the file is a theme colour; the two logo
pictures use Marmalade, Butter, Cocoa and white only.

## Typefaces (theme font scheme "Brimmel Round")

- Heading (major) font: **Outfit**, bold. Used for every title, the chapter number, the key figure, the big number,
  the page number and the table header row.
- Body (minor) font: **Inter**, regular (bold for a lead-in line). Used for body text, subtitles, notes, the footer,
  the cover strapline, chart labels and table cells.
- Bullets are the round bullet character (U+2022) from Inter at 110%: Marmalade at level 1, Butter below.
- Both are open-licence faces, shipped in `fonts/` with their licences (Outfit Regular, SemiBold and Bold; Inter Regular, SemiBold, Bold and Italic). No font is embedded in the pptx.
- The theme also names the Chinese face **Noto Sans SC** (east Asian font); its one shared copy is `../fonts-han/NotoSansSC.ttf`.

Sizes in points: title 32 (line spacing 90%); cover title 48; chapter title 44; closing title 48;
chapter number 120; key figure 44; big number 60; body levels 20 / 18 / 16 / 14 / 14 (18 / 16 / 14 on Two up); notes 16;
big-number story 24; cover strapline 16; footer 10; page number 11 bold; chart labels 12.
Space before a paragraph: 10 pt at level 1, 6 pt at level 2, 4 pt below. Level 1 hangs 0.31 in; each level steps in 0.375 in.

## Slide

16:9, 13.333 x 7.5 in (12192000 x 6858000 EMU). Every position below is a fraction of the slide: x and w of its width,
y and h of its height, measured from the top left. A value below 0 or a sum above 1 means the shape runs off the slide
on purpose, so only part of a circle shows.

## Composition, in short

- Content slides: the **title is centred** at the top (not top left), with a small Marmalade **smile** under it.
- The **logo is bottom left** on every content slide and on the Chapter slide (not top right).
- The **footer text is bottom centre**; the **page number is bottom right, white on a Marmalade circle**.
- Content sits on **white cards with 0.4 in rounded corners** on the Oat Cream ground.
- **Circles** come in from the corners: a Butter sun top right, a Peach bubble top left, a Marmalade dot beside it.
- Cover and Goodbye are on Marmalade, Chapter on Butter; those three hide the master's shapes and draw their own.

In the tables below, "Element" is this document's own label. A drawn shape carries PowerPoint's default name in the
file (second column); a placeholder carries the name shown.

## Slide master "Brimmel" (`ppt/slideMasters/slideMaster1.xml`)

Ground: Oat Cream (FFF3E0). The master has no date placeholder.

| Element | Name in the file | Kind | x | y | w | h | What it is |
|---|---|---|---|---|---|---|---|
| Butter sun | `Oval 1` | circle | 0.866 | -0.140 | 0.188 | 0.333 | Butter (FFCE6B), 2.50 in across |
| Peach bubble | `Oval 2` | circle | -0.064 | -0.107 | 0.142 | 0.253 | Peach (F9BFA8), 1.90 in across |
| Marmalade dot | `Oval 3` | circle | 0.090 | 0.083 | 0.019 | 0.035 | Marmalade (E95F1C), 0.26 in across |
| Title smile | `Arc 4` | arc | 0.455 | 0.069 | 0.090 | 0.160 | 3 pt Marmalade line with round ends, the lower arc from 50 to 130 degrees of a 1.2 in circle; what shows is a smile about 0.77 in wide centred under the title, between y 0.211 and 0.229 |

Read by `template read`: shape Arc 4 arc, colour #E95F1C, weight 4.5 px, angles 50 to 130, round ends.
Read by `template read`: footer words align center; closing page from the Goodbye layout (the last slide's layout).
Read by `template read`: cover footer words: their read colour #FFFFFF.
Read by `template read`: cover chapter names use the furthest cover small words colour #FFFFFF.
Read by `template read`: soft pale is our tint #F7BF9B (their accent4 #B9D3A8 is not drawn on any slide, layout, chart or table).

| Brimmel logo | `Picture 5` | picture `logo.png` | 0.052 | 0.896 | 0.137 | 0.061 | 1.82 x 0.46 in |
| Title Placeholder 1 | `Title Placeholder 1` | placeholder `title` | 0.142 | 0.067 | 0.715 | 0.133 | 32 pt bold Outfit (heading font), Cocoa (3A2618), centred, anchored middle, no bullets |
| Text Placeholder 2 | `Text Placeholder 2` | placeholder `body` idx 1 | 0.075 | 0.273 | 0.850 | 0.567 | 20 pt regular Inter (body font), Cocoa (3A2618), left, anchored top, bullets |
| Footer Placeholder 3 | `Footer Placeholder 3` | placeholder `ftr` idx 3 | 0.275 | 0.904 | 0.450 | 0.045 | 10 pt regular Inter (body font), Malt (6E4B35), centred, anchored middle, no bullets; text "Brimmel Oat Co. · For our team only" |
| Slide Number Placeholder 4 | `Slide Number Placeholder 4` | placeholder `sldNum` idx 4 | 0.910 | 0.893 | 0.037 | 0.067 | 11 pt bold Outfit (heading font), Milk (FFFFFF), centred, anchored middle, no bullets; the placeholder is itself a Marmalade circle |

Outer margin 0.7 in left and right; the footer row sits between y 0.893 and 0.960.

## Layouts

Eight layouts, in this order. Footer and page number are placeholders `ftr` idx 11 and `sldNum` idx 12 on a layout
(idx 3 and 4 on the master).

### 1. Cover (`slideLayout1.xml`, `type="title"`)

Marmalade ground. Title and subtitle stand left, bottom-anchored against the middle; the logo sits large inside a cream moon that rises off the right edge. No page number.

- Ground: Marmalade (E95F1C)
- Master shapes: hidden (`showMasterSp="0"`), so the layout draws its own circles and logo

| Element | Name in the file | Kind | x | y | w | h | What it is |
|---|---|---|---|---|---|---|---|
| Cream moon | `Oval 1` | circle | 0.544 | -0.073 | 0.645 | 1.147 | Oat Cream (FFF3E0), 8.60 in across |
| Butter sun | `Oval 2` | circle | 0.472 | 0.073 | 0.128 | 0.227 | Butter (FFCE6B), 1.70 in across |
| Peach bubble | `Oval 3` | circle | 0.506 | 0.767 | 0.083 | 0.147 | Peach (F9BFA8), 1.10 in across |
| Brimmel logo | `Picture 4` | picture `logo.png` | 0.623 | 0.400 | 0.330 | 0.148 | 4.40 x 1.11 in |
| Strapline | `TextBox 5` | fixed text box | 0.623 | 0.567 | 0.330 | 0.053 | "Oat drinks for the whole table", 16 pt regular Inter, Malt, centred |
| Title 1 | `Title 1` | placeholder `ctrTitle` | 0.060 | 0.253 | 0.405 | 0.347 | 48 pt bold Outfit (heading font), Milk (FFFFFF), left, anchored bottom, no bullets |
| Subtitle 2 | `Subtitle 2` | placeholder `subTitle` idx 1 | 0.060 | 0.627 | 0.397 | 0.133 | 20 pt regular Inter (body font), Oat Cream (FFF3E0), left, anchored top, no bullets |
| Footer Placeholder | `Footer Placeholder` | placeholder `ftr` idx 11 | 0.060 | 0.896 | 0.397 | 0.045 | 10 pt regular Inter (body font), Milk (FFFFFF), left, anchored middle, no bullets; text "Brimmel Oat Co. · For our team only" |

### 2. Chapter (`slideLayout2.xml`, `type="secHead"`)

Butter ground. A large white circle comes in from the left edge and holds the chapter number in Marmalade; the chapter title stands to its right, left-aligned.

- Ground: Butter (FFCE6B)
- Master shapes: hidden (`showMasterSp="0"`), so the layout draws its own circles and logo

| Element | Name in the file | Kind | x | y | w | h | What it is |
|---|---|---|---|---|---|---|---|
| Milk circle | `Oval 1` | circle | -0.068 | 0.073 | 0.420 | 0.747 | Milk (FFFFFF), 5.60 in across |
| Peach bubble | `Oval 2` | circle | 0.848 | -0.120 | 0.195 | 0.347 | Peach (F9BFA8), 2.60 in across |
| Marmalade dot | `Oval 3` | circle | 0.806 | 0.207 | 0.024 | 0.043 | Marmalade (E95F1C), 0.32 in across |
| Brimmel logo | `Picture 4` | picture `logo.png` | 0.052 | 0.896 | 0.137 | 0.061 | 1.82 x 0.46 in |
| Chapter number | `Chapter number` | placeholder `body` idx 13 | 0.037 | 0.293 | 0.270 | 0.307 | 120 pt bold Outfit (heading font), Marmalade (E95F1C), centred, anchored middle, no bullets |
| Title 1 | `Title 1` | placeholder `title` | 0.412 | 0.267 | 0.517 | 0.253 | 44 pt bold Outfit (heading font), Cocoa (3A2618), left, anchored bottom, no bullets |
| Text Placeholder 2 | `Text Placeholder 2` | placeholder `body` idx 1 | 0.412 | 0.540 | 0.487 | 0.147 | 20 pt regular Inter (body font), Malt (6E4B35), left, anchored top, no bullets |
| Footer Placeholder | `Footer Placeholder` | placeholder `ftr` idx 11 | 0.275 | 0.904 | 0.450 | 0.045 | 10 pt regular Inter (body font), Malt (6E4B35), centred, anchored middle, no bullets; position inherited from the master; text "Brimmel Oat Co. · For our team only" |
| Slide Number Placeholder | `Slide Number Placeholder` | placeholder `sldNum` idx 12 | 0.910 | 0.893 | 0.037 | 0.067 | 11 pt bold Outfit (heading font), Milk (FFFFFF), centred, anchored middle, no bullets; position inherited from the master; the placeholder is itself a Marmalade circle |

### 3. Content (`slideLayout3.xml`, `type="obj"`)

Cream ground with the master's corner circles. Centred title with the smile under it; one white card holds the content.

- Ground: Oat Cream (FFF3E0), from the master
- Master shapes: shown

| Element | Name in the file | Kind | x | y | w | h | What it is |
|---|---|---|---|---|---|---|---|
| Milk card | `Rounded Rectangle 1` | rounded rectangle | 0.052 | 0.267 | 0.895 | 0.593 | Milk (FFFFFF), corner radius 0.4 in (`adj` 8989) |
| Title 1 | `Title 1` | placeholder `title` | 0.142 | 0.067 | 0.715 | 0.133 | 32 pt bold Outfit (heading font), Cocoa (3A2618), centred, anchored middle, no bullets; position inherited from the master |
| Content Placeholder 2 | `Content Placeholder 2` | placeholder `body` idx 1 | 0.086 | 0.307 | 0.827 | 0.513 | 20 pt regular Inter (body font), Cocoa (3A2618), left, anchored top, bullets |
| Footer Placeholder | `Footer Placeholder` | placeholder `ftr` idx 11 | 0.275 | 0.904 | 0.450 | 0.045 | 10 pt regular Inter (body font), Malt (6E4B35), centred, anchored middle, no bullets; position inherited from the master; text "Brimmel Oat Co. · For our team only" |
| Slide Number Placeholder | `Slide Number Placeholder` | placeholder `sldNum` idx 12 | 0.910 | 0.893 | 0.037 | 0.067 | 11 pt bold Outfit (heading font), Milk (FFFFFF), centred, anchored middle, no bullets; position inherited from the master; the placeholder is itself a Marmalade circle |

### 4. Two up (`slideLayout4.xml`, `type="twoObj"`)

Centred title; two equal white cards side by side, 0.3 in apart.

- Ground: Oat Cream (FFF3E0), from the master
- Master shapes: shown

| Element | Name in the file | Kind | x | y | w | h | What it is |
|---|---|---|---|---|---|---|---|
| Milk card left | `Rounded Rectangle 1` | rounded rectangle | 0.052 | 0.267 | 0.436 | 0.593 | Milk (FFFFFF), corner radius 0.4 in (`adj` 8989) |
| Milk card right | `Rounded Rectangle 2` | rounded rectangle | 0.511 | 0.267 | 0.436 | 0.593 | Milk (FFFFFF), corner radius 0.4 in (`adj` 8989) |
| Title 1 | `Title 1` | placeholder `title` | 0.142 | 0.067 | 0.715 | 0.133 | 32 pt bold Outfit (heading font), Cocoa (3A2618), centred, anchored middle, no bullets; position inherited from the master |
| Content Placeholder 2 | `Content Placeholder 2` | placeholder `body` idx 1 | 0.083 | 0.307 | 0.376 | 0.513 | 18 pt regular Inter (body font), Cocoa (3A2618), left, anchored top, bullets |
| Content Placeholder 3 | `Content Placeholder 3` | placeholder `body` idx 2 | 0.541 | 0.307 | 0.376 | 0.513 | 18 pt regular Inter (body font), Cocoa (3A2618), left, anchored top, bullets |
| Footer Placeholder | `Footer Placeholder` | placeholder `ftr` idx 11 | 0.275 | 0.904 | 0.450 | 0.045 | 10 pt regular Inter (body font), Malt (6E4B35), centred, anchored middle, no bullets; position inherited from the master; text "Brimmel Oat Co. · For our team only" |
| Slide Number Placeholder | `Slide Number Placeholder` | placeholder `sldNum` idx 12 | 0.910 | 0.893 | 0.037 | 0.067 | 11 pt bold Outfit (heading font), Milk (FFFFFF), centred, anchored middle, no bullets; position inherited from the master; the placeholder is itself a Marmalade circle |

### 5. Chart and notes (`slideLayout5.xml`, `type="chartAndTx"`)

Centred title; a wide white card holds the chart placeholder, and a Butter card to its right holds one key figure and the notes.

- Ground: Oat Cream (FFF3E0), from the master
- Master shapes: shown

| Element | Name in the file | Kind | x | y | w | h | What it is |
|---|---|---|---|---|---|---|---|
| Milk card | `Rounded Rectangle 1` | rounded rectangle | 0.052 | 0.267 | 0.589 | 0.593 | Milk (FFFFFF), corner radius 0.4 in (`adj` 8989) |
| Butter card | `Rounded Rectangle 2` | rounded rectangle | 0.664 | 0.267 | 0.284 | 0.593 | Butter (FFCE6B), corner radius 0.4 in (`adj` 10573) |
| Title 1 | `Title 1` | placeholder `title` | 0.142 | 0.067 | 0.715 | 0.133 | 32 pt bold Outfit (heading font), Cocoa (3A2618), centred, anchored middle, no bullets; position inherited from the master |
| Chart Placeholder 2 | `Chart Placeholder 2` | placeholder `chart` idx 13 | 0.071 | 0.293 | 0.551 | 0.540 | 20 pt regular Inter (body font), Cocoa (3A2618), left, anchored top, no bullets |
| Key figure | `Key figure` | placeholder `body` idx 14 | 0.686 | 0.300 | 0.239 | 0.133 | 44 pt bold Outfit (heading font), Cocoa (3A2618), left, anchored middle, no bullets |
| Notes | `Notes` | placeholder `body` idx 15 | 0.686 | 0.447 | 0.239 | 0.380 | 16 pt regular Inter (body font), Cocoa (3A2618), left, anchored top, no bullets |
| Footer Placeholder | `Footer Placeholder` | placeholder `ftr` idx 11 | 0.275 | 0.904 | 0.450 | 0.045 | 10 pt regular Inter (body font), Malt (6E4B35), centred, anchored middle, no bullets; position inherited from the master; text "Brimmel Oat Co. · For our team only" |
| Slide Number Placeholder | `Slide Number Placeholder` | placeholder `sldNum` idx 12 | 0.910 | 0.893 | 0.037 | 0.067 | 11 pt bold Outfit (heading font), Milk (FFFFFF), centred, anchored middle, no bullets; position inherited from the master; the placeholder is itself a Marmalade circle |

### 6. Big number (`slideLayout6.xml`, no `type` attribute (a custom layout))

Centred title; a Marmalade circle on the left holds one large figure and its caption in white, with the story in large type to the right.

- Ground: Oat Cream (FFF3E0), from the master
- Master shapes: shown

| Element | Name in the file | Kind | x | y | w | h | What it is |
|---|---|---|---|---|---|---|---|
| Marmalade circle | `Oval 1` | circle | 0.098 | 0.280 | 0.315 | 0.560 | Marmalade (E95F1C), 4.20 in across |
| Butter bubble | `Oval 2` | circle | 0.367 | 0.260 | 0.075 | 0.133 | Butter (FFCE6B), 1.00 in across |
| Title 1 | `Title 1` | placeholder `title` | 0.142 | 0.067 | 0.715 | 0.133 | 32 pt bold Outfit (heading font), Cocoa (3A2618), centred, anchored middle, no bullets; position inherited from the master |
| Big number | `Big number` | placeholder `body` idx 13 | 0.116 | 0.427 | 0.278 | 0.173 | 60 pt bold Outfit (heading font), Milk (FFFFFF), centred, anchored middle, no bullets |
| Number caption | `Number caption` | placeholder `body` idx 14 | 0.142 | 0.607 | 0.225 | 0.113 | 16 pt regular Inter (body font), Milk (FFFFFF), centred, anchored top, no bullets |
| Text Placeholder 2 | `Text Placeholder 2` | placeholder `body` idx 1 | 0.457 | 0.320 | 0.480 | 0.480 | 24 pt regular Inter (body font), Cocoa (3A2618), left, anchored middle, no bullets |
| Footer Placeholder | `Footer Placeholder` | placeholder `ftr` idx 11 | 0.275 | 0.904 | 0.450 | 0.045 | 10 pt regular Inter (body font), Malt (6E4B35), centred, anchored middle, no bullets; position inherited from the master; text "Brimmel Oat Co. · For our team only" |
| Slide Number Placeholder | `Slide Number Placeholder` | placeholder `sldNum` idx 12 | 0.910 | 0.893 | 0.037 | 0.067 | 11 pt bold Outfit (heading font), Milk (FFFFFF), centred, anchored middle, no bullets; position inherited from the master; the placeholder is itself a Marmalade circle |

### 7. Picture and story (`slideLayout7.xml`, `type="picTx"`)

Centred title; a round picture placeholder on the left (Peach when empty) with a Butter bubble behind its lower right, and the text to the right, on the cream ground.

- Ground: Oat Cream (FFF3E0), from the master
- Master shapes: shown

| Element | Name in the file | Kind | x | y | w | h | What it is |
|---|---|---|---|---|---|---|---|
| Butter bubble | `Oval 1` | circle | 0.330 | 0.687 | 0.098 | 0.173 | Butter (FFCE6B), 1.30 in across |
| Title 1 | `Title 1` | placeholder `title` | 0.142 | 0.067 | 0.715 | 0.133 | 32 pt bold Outfit (heading font), Cocoa (3A2618), centred, anchored middle, no bullets; position inherited from the master |
| Picture Placeholder 2 | `Picture Placeholder 2` | placeholder `pic` idx 13 | 0.068 | 0.267 | 0.330 | 0.587 | 16 pt regular Inter (body font), Cocoa (3A2618), centred, anchored top, no bullets; the placeholder is a circle, filled Peach when empty |
| Text Placeholder 3 | `Text Placeholder 3` | placeholder `body` idx 1 | 0.443 | 0.307 | 0.502 | 0.513 | 20 pt regular Inter (body font), Cocoa (3A2618), left, anchored top, bullets |
| Footer Placeholder | `Footer Placeholder` | placeholder `ftr` idx 11 | 0.275 | 0.904 | 0.450 | 0.045 | 10 pt regular Inter (body font), Malt (6E4B35), centred, anchored middle, no bullets; position inherited from the master; text "Brimmel Oat Co. · For our team only" |
| Slide Number Placeholder | `Slide Number Placeholder` | placeholder `sldNum` idx 12 | 0.910 | 0.893 | 0.037 | 0.067 | 11 pt bold Outfit (heading font), Milk (FFFFFF), centred, anchored middle, no bullets; position inherited from the master; the placeholder is itself a Marmalade circle |

### 8. Goodbye (`slideLayout8.xml`, no `type` attribute (a custom layout))

Marmalade ground. Everything is centred: the white logo, the closing line, the contact lines. No page number.

- Ground: Marmalade (E95F1C)
- Master shapes: hidden (`showMasterSp="0"`), so the layout draws its own circles and logo

| Element | Name in the file | Kind | x | y | w | h | What it is |
|---|---|---|---|---|---|---|---|
| Butter sun | `Oval 1` | circle | -0.105 | 0.667 | 0.270 | 0.480 | Butter (FFCE6B), 3.60 in across |
| Peach bubble | `Oval 2` | circle | 0.855 | -0.147 | 0.217 | 0.387 | Peach (F9BFA8), 2.90 in across |
| Cream dot | `Oval 3` | circle | 0.825 | 0.267 | 0.030 | 0.053 | Oat Cream (FFF3E0), 0.40 in across |
| Brimmel logo, white | `Picture 4` | picture `logo-light.png` | 0.380 | 0.180 | 0.240 | 0.108 | 3.20 x 0.81 in |
| Title 1 | `Title 1` | placeholder `title` | 0.142 | 0.367 | 0.715 | 0.200 | 48 pt bold Outfit (heading font), Milk (FFFFFF), centred, anchored middle, no bullets |
| Text Placeholder 2 | `Text Placeholder 2` | placeholder `body` idx 1 | 0.255 | 0.587 | 0.490 | 0.173 | 20 pt regular Inter (body font), Oat Cream (FFF3E0), centred, anchored top, no bullets |
| Footer Placeholder | `Footer Placeholder` | placeholder `ftr` idx 11 | 0.275 | 0.904 | 0.450 | 0.045 | 10 pt regular Inter (body font), Milk (FFFFFF), centred, anchored middle, no bullets; position inherited from the master; text "Brimmel Oat Co. · For our team only" |


## Sample slides

1. **Cover**: "Spring at the breakfast table"; "Range and doorstep review · March 2027"
2. **Chapter**: "01"; "How the doorstep round is doing"
3. **Content**: "What households told us this winter"; "Seven in ten households reorder before the last carton runs out"
4. **Two up**: "Two cartons, two kinds of morning"; "Everyday Oat"
5. **Chart and notes**: "Weekly doorstep deliveries, by drink"; "+41%" (with the stacked column chart)
6. **Goodbye**: "Thanks a brimful."; "Questions, ideas or a recipe to share?"

The cover and the closing slide carry the footer text and no page number; slides 2 to 5 carry both. Two layouts,
Big number and Picture and story, are in the template and not used by a sample slide.

## Logo

- A lock-up of a mark and a wordmark, both drawn as shapes and round-ended strokes (no font needed). The mark is a
  round face: a disc with two dot eyes and a smile (a full glass seen from above), with two Butter bubbles rising off
  its upper right rim. The wordmark is "brimmel" in lower-case geometric letters with a 22-unit round stroke on a
  918 x 232 artboard; the dot of the i is a filled circle.
- `logo.svg` / `logo.png` (for light grounds: Oat Cream, white, Butter): Marmalade disc, white face, Cocoa wordmark,
  Marmalade i-dot. `logo-light.svg` / `logo-light.png` (for Marmalade): white disc, Marmalade face, white wordmark,
  Butter i-dot. Both PNG files are 1836 x 464 px with a transparent ground, and both are embedded
  in the pptx as `ppt/media/logo.png` and `ppt/media/logo-light.png`.
- Placement on content slides (master) and Chapter: **bottom left**, 1.82 x 0.46 in, left edge on the 0.7 in
  margin, top at 6.72 in (x 0.052, y 0.896, w 0.137, h 0.061).
- Cover: large, 4.40 x 1.11 in, inside the cream moon on the right half (x 0.623, y 0.400),
  with the strapline centred under it.
- Goodbye: the white version, 3.20 x 0.81 in, centred horizontally at y 0.180.
- The logo is never top right.

## Footer and page number

- Exact footer text: `Brimmel Oat Co. · For our team only` (the separator is a middle dot, U+00B7).
- Bottom centre, 10 pt Inter, Malt on light grounds and white on Marmalade; on the Cover it is bottom left instead,
  under the title column.
- Page number: bottom right, the plain number in 11 pt bold Outfit, white, centred in a 0.5 in Marmalade circle whose
  right edge is on the 0.7 in margin. Not shown on Cover or Goodbye.
- No date.

## Corners, rules and effects

- Corners: every card is a rounded rectangle with a 0.4 in radius. Everything else the template draws is a full
  circle. Nothing has a square corner except pictures, charts and the slide itself.
- Rules: there are no ruled lines on a slide. The only strokes are the title smile (3 pt, round ends), the chart's
  baseline (1.5 pt Peach, round ends) and its gridlines (1 pt Oat Cream). No outlines on any shape.
- Fills are flat: no gradients, no shadows, no transparency.
- Theme line styles have round caps and round joins (0.75 / 1.5 / 3 pt).

## Chart and table

- Sample chart (slide 5, `ppt/charts/chart1.xml`, data in the embedded workbook): stacked columns, gap width 60%,
  categories Sep to Feb, value axis 0 to 100 in steps of 25 with no axis line, legend at the bottom, 12 pt Malt labels.
  Series from the bottom: Everyday Oat in Marmalade (42, 44, 47, 49, 52, 55); Barista Oat in Butter (12, 14, 17, 19, 22, 24); Choc Oat in Peach (15, 15, 16, 18, 17, 18). Series order for further series: accent1, accent2, accent3, accent4, accent5.
  Columns are square-cornered: PowerPoint does not round them.
- Default table style "Brimmel Table" (`ppt/tableStyles.xml`, id `{01E7C33C-25C8-57D3-990D-8E16E7211D72}`): header row in Marmalade with
  bold white heading-font text; body cells white with Cocoa text, banded rows in Oat Cream; 1 pt Oat Cream rules
  between rows, no vertical rules; a total row gets a 1.5 pt Marmalade rule above it. No sample slide holds a table.

## Recognisable as Brimmel

A warm cream ground, one loud orange, butter yellow and peach circles sliding in from the corners, white cards with
generous corners, a centred rounded title with a smile under it, the smiling round logo bottom left and the page
number on an orange sticker bottom right.

## Files

- `brimmel-template.pptx`: one master, eight layouts, six sample slides, one chart with its workbook, two logo pictures.
- `pages.pdf`: the six slides as LibreOffice 26.8.3 draws them, exported with Outfit and Inter visible through an isolated font configuration.
- `logo.svg`, `logo.png`: the logo for light grounds. `logo-light.svg`, `logo-light.png`: the logo for Marmalade.
- `fonts/`: Outfit and Inter files with their licences and `SOURCES.md`.
- `facts.md`: this document.

## How the files were made

- `../make.mjs` writes the pptx from the template data, the logo drawings and deterministic zip entries with fixed
  document dates. The zip opens, every part named in `[Content_Types].xml` exists and has a content type, every
  relationship target exists, and every XML part parses.
- `pages.pdf` is the LibreOffice export (`soffice --headless --convert-to pdf`) made with a temporary font configuration
  that sees only the company's fonts; the PDF embeds Outfit-Bold, Inter-Regular and Inter-Bold.
- The column values, colours and words are the file's; the file has not been opened in Microsoft PowerPoint.

## Soft palette names (`pale`, `mist`, `whisper`)

These names are soft tints in the engine, so a colour of theirs holds one only when its contrast with the content ground (Oat Cream, #FFF3E0) is 2:1 or less; a soft colour also has to be drawn by some slide, layout, chart or table of theirs. Sprout (accent4, #B9D3A8, 1.48:1) is defined in the theme but never drawn, so it does not take a soft name. Measured: `pale` is our tint #F7BF9B made from accent Marmalade (#E95F1C) at 35%; `mist` is our tint #F9CDAD made from accent5 Crust (#C98A4B, 2.65:1) with accent Marmalade at 26% (the lowest share that keeps the tint visible at 1.25:1, 1.33:1 here), because Peach (mid, #F9BFA8) is itself soft (1.47:1); `whisper` is our tint #FAD4B7 made from accent6 Berry (#D8435A, 3.93:1) at 21% (1.26:1 on the ground). Their colours stay unchanged in their theme slots and chart roles.

Read by `template read`: title weight 700; corner factor 1; table form fill (header ground #E95F1C, words #FFFFFF, rule #E95F1C); table header weight 700; slide grounds cover #E95F1C, content #FFF3E0, section #FFCE6B, dark #E95F1C.
