# Figures

A figure is drawn from JSON by its **figure type**, the word in `data-fig` on a slide and after `figure` in the document. Each type has a **layout** that shows it on a slide. `npx zz-deck layouts <figure type or layout>` prints the exact JSON structure. The viewer computes coordinates. Write the title, the labels beside the data and a self-contained description in the audience's language.

| Figure type | Layout | Data and constraints |
|---|---|---|
| `columns` | `columns`, and beside text in `split` and `finding` | Ordered categories, up to 12. Each row is a name and a nonnegative number or null. An optional third item 1 marks one bar. An optional `target`, `{"value": 60, "label": "Target"}`, draws one dotted reference line and names it above the plot. In `finding`, name the baseline, compute the difference from the same data and keep to six short labels. |
| `bars` | `ranking` | It sorts largest first. Signed values share a symmetric axis. Null sorts last. |
| `grouped` | `groups` | Each category has one number per series. Focus is a zero-based series index. Use at most three series. |
| `stacked` | `shares` | Complete nonnegative parts with a positive total. Up to four parts. If units are percentages check that each row sums to 100. Each part must be wide enough for its number and its series name, so keep series names to a word or two. Use a table when a part is still too narrow. |
| `line` | `trend` | Align each series to the same dates. Include null at an unknown date. A missing point breaks the line. Use at least two dates. Keep the scale nonnegative. |
| `heat` | `heat` | Rows of nonnegative values with one value per column. Null shows a dash. Six tones of the selected palette show relative size. |
| `waterfall` | `bridge` | Check that the starting total plus every signed movement equals the final total. Use a table for totals below zero. |
| `dots` | `dots` | One share, counted out: `{"value": 42, "total": 100, "cols": 10}`. `total` is the number of dots and `cols` the dots in a row, so a count such as 29 of 41 can be shown as it is. |
| `scatter`, `funnel` | The layout of the same name | Run `layouts` for the explicit scales, denominators and successive stages. Give the audience the exact figures when the picture alone cannot show them. |
| `radar` | `profiles` | Two profiles over the same five or six axes, each with an explicit scale. |
| `gantt`, `sequence`, `loop` | The layout of the same name | Process diagrams. Run `layouts` for the structure. |
| `venn` | `overlap` | Two or three circles. Name the overlap. |
| `map` | `lanes`, `states`, `tree`, `flow`, `entities` | A grid, with each node's `at` field holding a column and row index. Write the nodes in the order a person should read them: a phone shows them as a list in that order. |

The unit field is appended to labels. S$, US$, $, €, £ and ¥ go before the number. A unit that starts with a currency sign and goes on puts the sign before the number and the rest after it: `£m` prints £168.9m, `£ million` prints £168.9 million, and `¥万` prints ¥168.9万; the minus stays before the sign (−£1.5m), and a unit that is only a sign stays as it is (£168.90). A unit that is a word takes one space after the number when the data gives none, and never two ("42 parcels", "42 kg", "42 分钟"); no space goes before %, ‰, °, ×, x, k, K, M, B, bn, tn, a unit that starts with a slash such as `/day`, or what starts with one of those signs. Use JSON numbers without separators. A true zero is a measurement. A missing observation is null. Use the word for missing data in the deck language. If a figure type has no missing-data representation, use a table with an em dash and a reason. Never make up a point or interpolate a period.

Describe the start, branches and outcome of a diagram for anyone who cannot read the drawing.
