BRIEF = ('Audience', 'Point', 'Ask', 'Time', 'Language')
BRIEF_FILE = """Audience:
Point:
Ask:
Time:
Language:

<!--
Fill each line before a word of the article is written. One line each.

Audience   Who is in the room, what they know already and what they care about.
Point      The one sentence they should be able to repeat afterwards.
Ask        What they are asked to decide or do. Write "none" when nothing is asked.
Time       Minutes for the talk, as a number.
Language   The audience's language as a tag, such as zh-CN or en-US.
-->
"""


def read_brief(path):
    """The five lines every later step reads. A line that is missing or empty stops the work here, where it is cheap."""
    try:
        text = Path(path).read_text(encoding='utf-8')
    except (OSError, ValueError) as exc:
        sys.exit(f'Cannot read the brief {path}. {exc}\nMake one with: python3 assemble.py start --out {Path(path).parent}')
    text = re.sub(r'<!--.*?-->', '', text, flags=re.S)
    brief, wrong = {}, []
    for name in BRIEF:
        m = re.search(r'^[ \t]*' + name + r'[ \t]*[:\uff1a][ \t]*(.*)$', text, re.M | re.I)
        brief[name] = m.group(1).strip() if m else ''
        if not brief[name]:
            wrong.append(f'{name} is empty.')
    minutes = re.search(r'\d+', brief['Time'])
    if brief['Time'] and not minutes:
        wrong.append('Time needs the minutes as a number, such as "Time: 10".')
    if brief['Language'] and not re.fullmatch(r'[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*', brief['Language']):
        wrong.append('Language needs a tag such as zh-CN or en-US.')
    if wrong:
        sys.exit(f'The brief {path} is not finished.\n- ' + '\n- '.join(wrong) + '\nAsk the user when the material does not say.')
    brief['minutes'] = int(minutes.group(0))
    brief['asks'] = brief['Ask'].strip(' ."\'').lower() not in ('none', 'nothing', 'no', '\u65e0', '\u6ca1\u6709')
    return brief


def sentence(text):
    """The first sentence of a paragraph, whole."""
    m = re.match(r'.+?(?:[.!?](?=["\u201d\')\]]*(?:\s|$))|[\u3002\uff01\uff1f][\u201d\u300d]?)', text, re.S)
    return (m.group(0) if m else text).strip()


def units(document):
    """The article as the pieces a slide can stand on.

    A section is a heading at the level the article is divided by. Each section is one unit with the blocks
    before its first sub-heading, and each sub-heading is a unit of its own with everything under it.
    """
    levels = [p[1] for p in document.parts if p[0] == 'h']
    base = next((n for n in range(1, 7) if levels.count(n) > 1), 2)
    out, unit, parent = [], None, None
    for part in document.parts:
        if part[0] == 'h' and base <= part[1] <= base + 1:
            _, level, text, anchor = part
            top = level == base or parent is None
            unit = dict(top=top, heading=text, anchor=anchor, blocks=[], children=[], chapter=text if top else parent['heading'])
            if top:
                parent = unit
            else:
                parent['children'].append(unit)
            out.append(unit)
        elif unit and part[0] != 'h':
            unit['blocks'].append(part)
    return out


def bare(heading):
    """A heading without the number in front of it: "3. Who pays" is titled "Who pays"."""
    return re.sub(r'^\s*(?:\d+[a-z]?[.)\u3001]|\d+(?:\.\d+)+\.?|[\u7b2c][\d\u4e00-\u9fff]+[\u7ae0\u8282\u90e8\u5206]+)\s*', '', heading).strip() or heading


NUMBER = re.compile(r'[-+\u2212~\u2248<>]?\s*[A-Z]{0,3}[$\u20ac\u00a3\u00a5]?\d[\d,.]*\s*(?:%|[A-Za-z\u4e00-\u9fff]{1,3})?')


def choose(unit):
    """The layout a unit's own blocks can fill, the stage that draws it, and what the draft could not do.

    A slot is filled only with words or numbers the article holds. When a layout needs a fact the unit does not
    give, the unit takes a plainer layout, and the plainest shows that a person still has to choose.
    """
    e, blocks = html.escape, unit['blocks']
    kinds = [b[0] for b in blocks]
    if 'figure' in kinds:
        _, kind, say, data = blocks[kinds.index('figure')]
        body = (f'<figure class="fig" data-fig="{kind}" aria-label="{e(say)}"><script type="application/json">'
                + json.dumps(data, ensure_ascii=False).replace('<', '\\u003c') + '</script></figure>')
        return FIGURE_LAYOUT.get(kind, kind), body, ''
    held = ''
    for i, block in enumerate(blocks):
        if block[0] == 'table':
            _, head, rows = block
            if not 1 <= len(rows) <= 7 or not 2 <= len(head) <= 5:
                held = held or f'its table has {len(rows)} rows and {len(head)} columns, and a slide holds seven and five: choose the rows that carry the point'
                continue
            side = [all(NUMBER.fullmatch(r[k]) for r in rows if r[k]) and any(r[k] for r in rows) for k in range(len(head))]
            n = [' class="n"' if s and k else '' for k, s in enumerate(side)]
            body = ('<table class="table table--fill table--data"><thead><tr>' + ''.join(f'<th{n[k]}>{e(c)}</th>' for k, c in enumerate(head)) + '</tr></thead><tbody>'
                    + ''.join('<tr>' + ''.join((f'<th>{e(c)}</th>' if not k else f'<td{n[k]}>{e(c)}</td>') for k, c in enumerate(r)) + '</tr>' for r in rows) + '</tbody></table>')
            return 'records', body, ''
        if block[0] in ('ol', 'ul'):
            items = block[1]
            named = all(name for name, _ in items)
            if block[0] == 'ol' and (named or all(len(rest) <= 48 for _, rest in items)):
                if not 3 <= len(items) <= 5:
                    held = held or f'its {len(items)} steps do not fit the three to five a slide holds: group them, or use timeline or lanes'
                    continue
                steps = ''.join(f'<div class="step "><span class="no">{k}</span><div><h3>{e(name or rest)}</h3>' + (f'<p>{e(brief_words(rest))}</p>' if name and rest else '') + '</div></div>'
                                for k, (name, rest) in enumerate(items, 1))
                return 'process', f'<div class="steps">{steps}</div>', ''
            if not named and all(len(sentence(rest)) <= 80 for _, rest in items):
                # Short points with no name: the first sentence of each is its name.
                items, named = [(sentence(rest).rstrip('.\u3002'), rest[len(sentence(rest)):].strip()) for _, rest in items], True
            if named:
                if not 3 <= len(items) <= 5:
                    held = held or (f'its {len(items)} points do not fit the three to five a slide holds: choose, or group them' if len(items) > 1
                                    else 'its one point does not fill a slide: fold it into the slide beside it')
                    continue
                return 'reasons', rows_of(items), ''
            held = held or 'its list has long items with no name in bold: a slide needs a short name for each point'
        if block[0] == 'quote' and len(block[1].split()) <= 40 and len(block[1]) <= 220:
            after = blocks[i + 1][1] if i + 1 < len(blocks) and blocks[i + 1][0] == 'p' else ''
            if not after or len(after) > 160:
                held = held or 'its quotation has no line after it that names the speaker and the date'
                continue
            words = block[1].strip().strip('"\u201c\u201d\u300c\u300d')
            return 'quote', f'<div class="quote"><blockquote>{WORDS["lq"]}{e(words)}{WORDS["rq"]}</blockquote><p class="lede">{e(after)}</p></div>', ''
    return '', '', held


CUT = [0]  # How many points the draft shortened, so its report can say so.


def brief_words(rest):
    """A point's words as a slide can hold them: whole when short, and otherwise the first sentence, counted as a cut."""
    if len(rest) <= 150:
        return rest
    CUT[0] += 1
    return sentence(rest)


def rows_of(items):
    e = html.escape
    return '<div class="rows">' + ''.join(f'<div class="row"><span class="no">{k}</span><h3>{e(name)}</h3>' + (f'<p>{e(brief_words(rest))}</p>' if rest else '') + '</div>'
                                         for k, (name, rest) in enumerate(items, 1)) + '</div>'


def draft(args):
    """A first set of slides from the article: one for each section, in the layout that section's own shape fills."""
    brief = read_brief(args.brief)
    document = Document(args.doc)
    if document.errors:
        sys.exit('Not drafted. The document cannot be included yet.\n- ' + '\n- '.join(document.errors))
    out = Path(args.out)
    if out.exists():
        sys.exit(f'{out} exists. Choose a new path, so an edited file is never written over.')
    e, zh = html.escape, brief['Language'].lower().startswith('zh')
    global WORDS
    WORDS = DRAFT_WORDS['zh-CN' if zh else 'en-US']
    slides, lines, used = [], [], set()

    def add(key, chapter, title, layout, stage, unit=None, head=True, ground='', note='', todo=''):
        while key in used:
            key += '-slide'
        used.add(key)
        source = f'\n<p class="source">{WORDS["source"]}<a href="#/doc/{e(unit["anchor"])}">{e(unit["heading"])}</a></p>' if unit else ''
        slides.append(f'<section class="slide" data-slide-id="{e(key)}" data-chapter="{e(chapter)}"' + (f' data-ground="{ground}"' if ground else '') + (f' data-todo="{e(todo)}"' if todo else '') + f' aria-label="{e(title)}">\n'
                      + (f'<header class="head"><h2>{e(title)}</h2></header>\n' if head else '') + f'<div class="stage">{stage}</div>{source}\n</section>')
        lines.append((key, layout, note))

    point, title = brief['Point'], document.title
    same = re.sub(r'\W', '', point).lower() == re.sub(r'\W', '', title).lower()
    add('cover', WORDS['start'], title, 'cover', f'<div class="cover"><p class="eyebrow" data-sign></p><h1>{e(title)}</h1>' + ('' if same else f'<p class="lede">{e(point)}</p>') + '</div>',
        head=False, ground='paper', note="the article's title" + ('' if same else ", and the brief's point under it"))
    todo, shown = 0, set()
    all_units = units(document)
    for unit in all_units:
        unit['layout'], unit['stage'], unit['held'] = choose(unit)
    for unit in all_units:
        name, chapter = bare(unit['heading']), bare(unit['chapter'])
        if unit['layout']:
            quote = unit['layout'] == 'quote'
            add(unit['anchor'], chapter, name, unit['layout'], unit['stage'], unit, head=not quote, ground='paper' if quote else '')
            shown.add(id(unit))
        elif unit['top'] and not any(c['layout'] for c in unit['children']):
            shown.update([id(unit)] + [id(c) for c in unit['children']])
            parts = [(bare(c['heading']), next((b[1] for b in c['blocks'] if b[0] == 'p'), '')) for c in unit['children']]
            if 3 <= len(parts) <= 5:
                add(unit['anchor'], chapter, name, 'reasons', rows_of(parts), unit, note='its sub-headings, each with its first sentence')
                continue
            first = next((b[1] for b in unit['blocks'] if b[0] == 'p'), '')
            todo += 1
            why = unit['held'] or next((c['held'] for c in unit['children'] if c['held']), '') or 'it is reasoning with no list, table, figure or quotation'
            add(unit['anchor'], chapter, name, 'TO DO', '<div class="copy">' + (f'<h3>{e(sentence(first))}</h3>' if first else '') + '</div>', unit, note=why, todo=why)
    if brief['asks']:
        add('close', WORDS['end'], brief['Ask'], 'statement', f'<div class="statement"><h1>{e(brief["Ask"])}</h1><p class="lede">{e(point)}</p></div>', head=False, ground='paper',
            note="the brief's ask, with its point. When the room must decide, rebuild it as decision or verdict with the owners and dates the article gives")
    else:
        add('close', WORDS['end'], point, 'statement', f'<div class="statement"><h1>{e(point)}</h1></div>', head=False, ground='paper', note="the brief's point")
    text = '\n\n'.join(slides) + '\n'
    wrong = [x for x in Pages(text).errors if 'TO DO' not in x]
    if wrong:
        sys.exit('Not drafted. Report this with the article:\n- ' + '\n- '.join(wrong))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text, encoding='utf-8')
    low = max(3, round(brief['minutes'] / 2))
    high = max(low, round(brief['minutes'] / 1.25))
    n = len(slides)
    fit = 'which fits' if low <= n <= high else f'so merge or cut {n - high}' if n > high else 'so the talk has room for more evidence'
    print(f'{out.resolve()}  {n} slides drafted from {document.path.name}. {brief["minutes"]} minutes hold {low} to {high}, {fit}.')
    width = max(len(key) for key, _, _ in lines)
    for k, (key, layout, note) in enumerate(lines, 1):
        print(f'  {k:02d}  {key:{width}}  {layout:10}' + (f'  {note}' if note else ''))
    left = [bare(u['heading']) for u in all_units if id(u) not in shown and any(b[0] != 'h' for b in u['blocks'])]
    first = next((k for k, p in enumerate(document.parts) if p[0] == 'h' and all_units and p[3] == all_units[0]['anchor']), len(document.parts))
    above = any(p[0] != 'h' for p in document.parts[:first])
    if n <= 2:
        print('No slide was drafted between the cover and the close: the document has no section a slide could take. Give the article a heading for each claim and draft again, or write the slides yourself with show.')
    print('Still for you, because no command can do them:')
    if left:
        print(f'- {len(left)} section{"s have" if len(left) > 1 else " has"} no slide and stay{"" if len(left) > 1 else "s"} in the document only: ' + '; '.join(left) + '. Read each: a limit or a risk the room must hear goes on the slide beside it.')
    if above and n > 2:
        print("- The text above the first section stays in the document only. The cover carries the brief's point in its place.")
    last = brief['Ask'] if brief['asks'] else point
    if not zh and len(title.split()) > 9:
        print(f"- The cover's title runs to {len(title.split())} words, and a cover holds nine. Shorten it on the cover, and keep the cover's aria-label the same.")
    if not zh and len(last.split()) > 14:
        print(f"- The last slide's sentence runs to {len(last.split())} words, and a statement holds 14. Shorten it there, and say the rest in the line under it.")
    print('- Every title is the heading of its section. Rewrite each as the claim its slide proves.')
    if todo:
        print(f'- {todo} slide{"s" if todo > 1 else ""} marked TO DO hold{"" if todo > 1 else "s"} a heading and one sentence, and carr{"y" if todo > 1 else "ies"} data-todo with the reason. '
              'Give each a layout, fold it into the slide beside it or delete it. The build refuses a slide that still has data-todo.')
    if CUT[0]:
        print(f'- {CUT[0]} long point{"s were" if CUT[0] > 1 else " was"} cut to the first sentence. Read the section, and put back a caveat or a "not known" the cut removed.')
    print('- Every slide has its own chapter, named by its section. Group neighbouring slides under one name of a word or two, two to five chapters for a talk.')
    if any('data-fig=' in s or 'class="table' in s or '<table' in s for s in slides):
        print('- A figure or a table was copied whole. Mark the one bar, row or number the claim rests on.')
    print('- Add speaker notes where the speaker needs a transition or a qualification.')
    print(f'Then: python3 assemble.py build {args.out} --doc {args.doc} --lang {brief["Language"]} --out {out.with_name("talk.html")}')
