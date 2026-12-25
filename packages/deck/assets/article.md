# Article

The article is the document behind every deck, whatever the input: a supplied Markdown document taken as it is, a supplied document in another form written into it word for word, or material you write into it yourself. It is the whole argument in prose: what a careful reader needs in order to agree or disagree without the speaker in the room. The slides are its summary, and each slide points back to the section that supports it.

Write the article after reading whatever the person gave and before the brief. The brief's point is composed from the article's claim, and its audience decides what the context must explain.

Write it from the user's material: notes, data, messages, an outline, a recording's transcript, an earlier deck, a plain deck made presentable, slides in HTML, a spreadsheet, pictures of a whiteboard, or several of these together. Keep their facts and their words. Give them a clear order and a chain from evidence to conclusion. If the material is messy or thin, write the article anyway, give it order, and write "not known" where it is silent. Never invent a fact, a number, a name, a date or a source. A thin article makes a short deck: the slide count follows the material, never padding to the time.

Ask only when no article can be written: the person gave nothing, gave no subject, or gave a subject with nothing of their own to say about it. Then ask once, in one message, for the content, saying what is missing, and stop until it comes. The article is not shown to the person for a separate read before the deck is made: continue to the brief without waiting.

## Shape

Use the parts the argument needs, in this order. A short talk may need five of them.

| Part | What it holds |
|---|---|
| Title | The claim or the decision asked for, as a sentence |
| Summary | One paragraph with the answer first: what is found or proposed, for whom, and what is asked of the reader |
| Context | The situation in the reader's terms: what happens today, who is affected, since when, and what is out of scope |
| Evidence | One heading for each piece: what was observed, how and when, the number with its unit and denominator, and its source |
| Reasoning | The steps from the evidence to the claim. Each step names the evidence it rests on. The strongest objection, and the answer to it |
| Options | The option recommended and the one most readers would expect, judged on the same criteria, and why the others lose |
| Proposal | What will be done, by whom, by when and at what cost. How success will be measured, and what would stop the work |
| Risks and open questions | What is not known, and what would change the conclusion |
| Sources | Each document, dataset, person and date behind the evidence |
| Appendix | What a reader looks up and does not read through: long tables, methods, logs. Its main heading begins with "Appendix", or "附录" in Chinese, and it stands last |

When the brief says `Structure: yes`, the parts and their order are the ones in `structure.md`, under their own headings, and the table above only says what a good section holds. The skill's step 2 says how the material moves into them.

## The evidence chain

- Each claim in Reasoning and Proposal rests on a heading under Evidence. Each item of evidence is used by a claim, or removed.
- Say what kind each number is: a measurement, an estimate, a target or an assumption. Give its unit, period and denominator.
- Keep quotes word for word, with the speaker and the date.
- Write "not known" where the material is silent, and list it under open questions. Never invent a number, a name, a date or a source.
- Separate what was observed from what you conclude from it.
- A doubt or a contradiction found in the material goes in the handover to the person, never on a slide or in a source line.

## Writing

- Use the audience's language. One idea a paragraph, with the idea in its first sentence.
- Except where a new edition keeps the headings of its template, every section heading states what the section shows, such as "Readers arrive after closing", never a bare label like "Summary" or "Proposal": a slide's source line names the section it links to, so the heading is read on the slide as the source. The outline alone should tell the story.
- Use a table for records a reader compares, a list for parallel items, and prose for reasoning.
- Write as long as the argument needs. A ten-minute talk usually rests on 800 to 1,500 words.
- Put pictures beside the article and name them by a relative path. Each needs alt text.

The build reads headings, paragraphs, nested and task lists, tables, block quotes, fenced code, links, pictures and emphasis. Raw HTML is shown as text. Front matter, such as `status: draft` between two `---` lines at the very top, appears above the title.

## Give each thought its shape

A reader takes in a shape faster than a paragraph. The document view draws each block by the shape you wrote it in, and `deck draft` gives each section the slide its shape fills. So choose the Markdown that matches what the thought is. Write plain Markdown. Add no HTML and no styling.

| The thought is | Write it as | The reader sees |
|---|---|---|
| A few parallel points, each with a name | A list whose every item opens with the name in bold: `- **Name.** What it means` | One card a point, side by side. When an item runs past about 70 words, the name stands at the start of a row and its words beside it |
| An order of steps | A numbered list, one action an item | Numbered stops on one line. When every step opens with its name in bold, numbered cards |
| A whole and its parts, or who does what | A list with a second level under each item | Branches off a line |
| Six or more short items | A list of a few words an item | Columns |
| Records a reader compares | A table with a header row. Put the name of each row first. Keep a number alone in its cell, with its unit in the header | A table card, with figures aligned to the right |
| A number that changes or is compared | A fenced block named `figure`, described below | A chart drawn from the numbers |
| A caveat, a scope or a warning the reader must not miss | A block quote whose first line is `> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]` or `> [!CAUTION]` | A named note set apart from the text |
| Someone's exact words | A block quote. Name the speaker and the date in the paragraph after it, and say so when the material gives no date | A quotation |
| A command, a file or a shape of data | A fenced code block with its language | A code card that can be copied |
| Reasoning | Paragraphs. One idea each, the idea first | Text across the width |

Use a shape only when the thought has it. Three sentences of reasoning stay a paragraph. A list in which every item is one long paragraph is prose with dots: write it as prose under its own headings.

When the automatic choice is wrong for one list, put a comment on the line before it: `<!-- form: plain -->`, or `cards`, `rows`, `steps`, `columns`, `tree`.

### A figure

````
```figure columns
Parcels returned unclaimed each week: 212, 198, 224 and 231.
{"unit": "", "items": [["Week 1", 212], ["Week 2", 198], ["Week 3", 224], ["Week 4", 231, 1]]}
```
````

The word after `figure` is the figure's type: `columns`, `bars`, `grouped`, `stacked`, `line`, `heat`, `waterfall`, `dots`, `scatter`, `funnel`, `radar`, `gantt`, `sequence`, `loop`, `venn` or `map`. A chart whose numbers have a unit says the unit. The first lines are one sentence that says what the figure shows, with its numbers. It is drawn above the chart only when the chart does not write its own numbers, and a screen reader reads it always. The JSON follows, in the same structure the slides use: run `npx zz-deck layouts bars` with a figure type for its structure, and read [Figures](figures.md) for its limits. Every number in a figure also stands in the text or in a table of the same section, with its source. Never draw a number the material does not hold. A sum or a share you work out from the user's own numbers may be shown, with the word "calculated" beside it.

### The reader's map

The contents are drawn as a tree, so the structure of the headings is the map a reader steers by.

- The main line is the second-level headings. Keep them few, and make each one a step of the argument.
- What explains, qualifies or details a step goes under it as a third-level heading. It then hangs off that step as a branch, and a reader who wants only the main line can pass it.
- When sections are numbered, write "section 4" in the text to point at one. The document view turns those words into a link and lists, beside each section, what it points to and what points to it. In a document without numbers, link the heading: `[the evidence](#the-evidence)`. `deck outline` prints each heading's address as `#/doc/the-evidence`: a slide links to that whole address, and the article to the part after `/doc/`, with `#` before it. The address is the heading in lower case, with punctuation removed and spaces as hyphens, so "1,240 sales" becomes `1240-sales`. A link in the article to a heading that does not exist is kept as plain words, and the build says how many there were.
- A reader sees how long each section takes. Split a section that runs past ten minutes.
- The appendix begins at the first second-level heading that opens with "Appendix" or "附录", and everything after it belongs to it. The reading time, the section count and the share read stop before it, and it carries its own time. Sources and references are part of the text: put them before it. No other word opens an appendix.

## Before the slides

1. Run `npx zz-deck deck outline $W/article.md` and read only the headings. They should make the argument in order. Fix every list it reports as left plain that has a shape, and every link it kept as plain words.
2. Read each number. Check its unit, period, denominator and source against the user's material.
3. Trace each conclusion back to its evidence. Remove a conclusion nothing supports, or mark it as an assumption.
4. Continue to the brief without waiting for the user to read the article. In the handover, say that you wrote it from their material, name what was chosen and name what you could not verify.
5. Run `deck draft`. A section whose slide is marked TO DO is prose alone: it has a list, a table or a figure hiding in it, it belongs to the section beside it, or the talk does not need it.
6. After the first build, open the document view as a reader will see it. A section that is one wall of text is two sections, or one of the shapes above.
