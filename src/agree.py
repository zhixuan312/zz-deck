# Slides against the document they cite. A number on a slide should stand in a section that the slide's source line cites,
# so a document that is revised shows which slides still carry the old figure. It reads digits only, and it is a note, not a failure.

FULL_WIDTH = {ord(a): b for a, b in zip('０１２３４５６７８９．，：％', '0123456789.,:%')}
FIGURE = re.compile(r'(?<![A-Za-z\d.])(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?::\d\d)+|\d+(?:\.\d+)*)')


def figures_in(text):
    """The numbers written in a text, each in the one form it is compared in: 1,240 as 1240, 4.0 as 4, 17:30 and 1.7.22 whole."""
    found = []
    for token in FIGURE.findall(str(text).translate(FULL_WIDTH)):
        token = token.replace(',', '') if ':' not in token else token
        if token.count('.') == 1:
            token = token.rstrip('0').rstrip('.') or '0'
        found.append(token)
    return found


def values_in(kind, data):
    """The values a figure draws, without its names, its scale or the positions of its marks."""
    try:
        if kind in ('columns', 'bars', 'funnel', 'waterfall'):
            got = [row[1] for row in data['items']] + ([data['target']['value']] if kind == 'columns' and data.get('target') else [])
        elif kind in ('grouped', 'stacked'):
            got = [v for row in data['items'] for v in row[1]]
        elif kind in ('line', 'radar'):
            got = [v for series in data['series'] for v in series['values']]
        elif kind == 'heat':
            got = [v for row in data['rows'] for v in row[1]]
        elif kind == 'dots':
            got = [data['value'], data.get('total', 100)]
        elif kind == 'scatter':
            got = [v for point in data['points'] if len(point) > 3 and point[3] for v in point[:2]]
        else:
            got = []
    except (KeyError, TypeError, IndexError):
        return []
    return [figures_in(format(v, 'f') if isinstance(v, float) else v)[0] for v in got if isinstance(v, (int, float)) and not isinstance(v, bool)]


class SlideFigures(HTMLParser):
    """Every number on each slide, with the place it stands in: the title, the slide, a figure, the notes.
    The source line is left out, and so is a drawn interface (.app), whose values are examples."""
    def __init__(self, content):
        super().__init__()
        self.slides, self.now, self.stack, self.kind, self.json = [], None, [], None, None
        self.feed(content)
        self.close()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = (a.get('class') or '').split()
        if tag == 'section' and 'slide' in classes:
            self.now = dict(found=[], counts=[])
            self.slides.append(self.now)
            self.stack = []
            self.add('title', a.get('aria-label') or '')
        if self.now is None:
            return
        if tag == 'figure' and 'fig' in classes:
            self.kind = a.get('data-fig')
            self.add('figure', a.get('aria-label') or '')
        if tag == 'script':
            self.json = ''
        if tag not in ('br', 'img', 'hr', 'input', 'meta', 'link', 'source', 'path', 'rect', 'circle', 'line'):
            place = 'notes' if 'notes' in classes else 'source' if set(classes) & {'source', 'app'} else 'count' if set(classes) & {'no', 'pin'} else 'title' if tag in ('h1', 'h2') else ''
            self.stack.append((tag, place))

    def handle_endtag(self, tag):
        if self.now is None:
            return
        if tag == 'script' and self.json is not None:
            try:
                for value in values_in(self.kind, json.loads(self.json)):
                    self.now['found'].append((value, 'figure'))
            except ValueError:
                pass
            self.json = None
        if tag == 'figure':
            self.kind = None
        for k in range(len(self.stack) - 1, -1, -1):
            if self.stack[k][0] == tag:
                del self.stack[k:]
                break
        if tag == 'section':
            # Rows numbered 1, 2, 3 are an order, not figures from the document.
            counts = self.now.pop('counts')
            if counts != [str(k + 1) for k in range(len(counts))]:
                self.now['found'] += [(c, 'slide') for c in counts]
            self.now = None

    def handle_data(self, data):
        if self.now is None:
            return
        if self.json is not None:
            self.json += data
            return
        places = [place for _, place in self.stack]
        if 'source' in places:
            return
        if 'count' in places and 'notes' not in places:
            self.now['counts'] += figures_in(data) if data.strip() else []
            return
        self.add('notes' if 'notes' in places else 'title' if 'title' in places else 'figure' if self.kind else 'slide', data)

    def add(self, place, text):
        self.now['found'] += [(n, place) for n in figures_in(text)]


def sections_of(document):
    """Each heading's address with the numbers under it, its sub-sections included, and its title."""
    marks = [(m.start(), int(m.group(1)), html.unescape(m.group(2))) for m in re.finditer(r'<h([1-6]) id="doc-([^"]*)"', document.html)]
    names = {anchor: name for _, name, anchor in document.headings}
    out = {}
    for k, (start, level, anchor) in enumerate(marks):
        stop = next((s for s, lvl, _ in marks[k + 1:] if lvl <= level), len(document.html))
        part = document.html[start:stop]
        found = set()
        for m in re.finditer(r'<figure class="fig doc-fig" data-fig="([^"]*)"[^>]*><script type="application/json">(.*?)</script>', part, re.S):
            try:
                found.update(values_in(m.group(1), json.loads(m.group(2))))
            except ValueError:
                pass
        found.update(figures_in(Document.words(re.sub(r'<script\b.*?</script>', ' ', part, flags=re.S))))
        out[anchor] = (names.get(anchor, anchor), found, stop - start)
    return out


def agree(pages, entries, cites, document):
    """What build says about the slides' numbers: the lines to print, and the same findings for the manifest."""
    sections = sections_of(document)
    whole = set().union(*(found for _, found, _ in sections.values())) | set(figures_in(Document.words(re.sub(r'<script\b.*?</script>', ' ', document.html, flags=re.S))))
    slides = SlideFigures(pages).slides
    findings, compared, cited = [], 0, 0
    for entry, slide in zip(entries, slides):
        anchors = [a for n, a in cites if n == entry['number']]
        if not anchors:
            continue
        cited += 1
        known = whole if '' in anchors else set().union(*(sections[a][1] for a in anchors if a in sections))
        names = ', '.join(f'"{sections[a][0]}"' for a in dict.fromkeys(anchors) if a in sections) or 'the document'
        missing = {}
        for value, place in slide['found']:
            compared += 1
            if value not in known:
                missing.setdefault(value, []).append(place)
        for value, places in missing.items():
            # The nearest heading over the number: the shortest section that holds it.
            elsewhere = min(((size, name) for anchor, (name, found, size) in sections.items() if value in found and anchor not in anchors), default=(0, ''))[1]
            findings.append(dict(n=entry['number'], id=entry['id'], value=value, places=list(dict.fromkeys(places)), cites=names, elsewhere=elsewhere))
    limit = ('Digits only are compared. A number written as a word, one you worked out, or one from the brief is not found this way: '
             'write a worked-out number into the document, or leave the note.')
    left = len(entries) - cited
    apart = f" {left} slide{'s' if left != 1 else ''} cite{'s' if left == 1 else ''} no section and {'was' if left == 1 else 'were'} not compared." if left else ''
    if not cited:
        return ["Numbers: none compared. No slide's source line links to a section of the document, so there was nothing to look a number up in. "
                'Link each slide to its section: <p class="source">Source: <a href="#/doc/ADDRESS">Heading</a></p>, with the address that outline prints.'], []
    if not findings:
        return [f"Numbers: {compared} on {cited} slide{'s' if cited != 1 else ''} were looked for in the sections those slides cite, and each was found there.{apart}", limit], []
    by = {}
    for f in findings:
        by.setdefault(f['n'], []).append(f)
    lines = [f"Numbers: {len(by)} slide{'s' if len(by) != 1 else ''} carr{'y' if len(by) != 1 else 'ies'} a number that the section it cites does not. "
             'Change the slide, change the document, or cite the section that holds the number.']
    for n, group in by.items():
        one = lambda f: f"{f['value']} ({', '.join(f['places'])})"
        if len(group) <= 3:
            what = ', '.join(one(f) for f in group[:-1]) + (' and ' if len(group) > 1 else '') + one(group[-1])
            say = f"{what} {'is' if len(group) == 1 else 'are'} not in {group[0]['cites']}."
            say += ''.join(f' {f["value"]} is in "{f["elsewhere"]}".' for f in group if f['elsewhere'])
        else:
            places = list(dict.fromkeys(p for f in group for p in f['places']))
            more = len(group) - 8
            say = (f"{len(group)} numbers ({', '.join(places)}) are not in {group[0]['cites']}: "
                   + ', '.join(f['value'] for f in group[:8]) + (f' and {more} more' if more > 0 else '') + '.')
        group[0]['say'] = say
        lines.append(f"  {n:02d}  {group[0]['id']}  {say}")
    findings = [group[0] for group in by.values()]
    lines += [f"{compared} numbers on {cited} slide{'s' if cited != 1 else ''} were compared.{apart}", limit]
    return lines, findings
