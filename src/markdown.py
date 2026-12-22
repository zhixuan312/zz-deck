class Document:
    """A Markdown file as HTML for the document view. Standard library only.

    Every character of the source is either rendered or reported: nothing is dropped in silence.
    Raw HTML is shown as text, except <br>, <kbd>, <sub> and <sup>.
    """
    ITEM = re.compile(r'( {0,3})([-*+]|\d{1,9}[.)])( +|$)(.*)')
    FENCE = re.compile(r' {0,3}(`{3,}|~{3,})[ \t]*([^`]*?)[ \t]*$')
    HEAD = re.compile(r' {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$')
    RULE = re.compile(r' {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$')
    DELIM = re.compile(r'\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$')
    HAN = '\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef'
    CALLOUT = re.compile(r'\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*$', re.I)
    FORMS = ('plain', 'cards', 'rows', 'steps', 'columns', 'tree')

    def __init__(self, path):
        self.path = Path(path)
        self.errors, self.notes, self.headings, self.hold = [], [], [], []
        self.used, self.refs, self.meta = {}, {}, []
        self.tables = self.code = self.pictures = self.kept = self.figures = self.depth = 0
        self.want, self.forms, self.plain, self.lost, self.long = None, {}, [], [], []
        self.parts = []  # The top-level blocks in order, in plain words, for the first draft of the slides.
        try:
            text = self.path.read_text(encoding='utf-8')
        except (OSError, ValueError) as exc:
            sys.exit(f'Cannot read the document {self.path}. {exc}')
        lines = text.replace('\r\n', '\n').replace('\r', '\n').replace('\x00', '').expandtabs(4).split('\n')
        first = 0
        if lines and lines[0].strip() == '---':
            for i in range(1, len(lines)):
                if lines[i].strip() in ('---', '...'):
                    for row in lines[1:i]:
                        m = re.match(r'([A-Za-z_][\w -]*):[ \t]+(\S.*)', row)
                        if m:
                            self.meta.append((m.group(1).strip(), m.group(2).strip().strip('"\'')))
                    first = i + 1
                    break
        body = []
        for row in lines[first:]:
            m = re.match(r' {0,3}\[([^\]\^][^\]]*)\]:[ \t]*<?(\S+?)>?(?:[ \t]+["\'(].*["\')])?[ \t]*$', row)
            if m:
                self.refs[m.group(1).strip().lower()] = m.group(2)
                body.append('')
            else:
                body.append(row)
        self.html = self.blocks(body, first)
        self.html = re.sub(r'<a href="#/doc/([^"]*)">(.*?)</a>', self.anchor, self.html, flags=re.S)
        self.title = next((t for level, t, _ in self.headings if level == 1), self.path.stem)
        if not self.html.strip():
            self.errors.append('the document is empty')

    # Blocks
    def blocks(self, lines, no, tight=False):
        out, para, i, n = [], [], 0, len(lines)

        def flush():
            if para:
                text = self.inline('\n'.join(x.strip() for x in para))
                out.append(text if tight else f'<p>{text}</p>')
                self.part('p', self.words(text))
                # More than a screen of words in one paragraph: the document view cannot set it in columns.
                if len(re.sub(r'<[^>]+>', '', text)) > 2600:
                    self.long.append(no + i - len(para) + 1)
                para.clear()

        while i < n:
            line = lines[i]
            if not line.strip():
                flush(); i += 1
                continue
            m = self.FENCE.match(line)
            if m:
                flush()
                mark, lang, pad = m.group(1), m.group(2).split()[0] if m.group(2) else '', len(line) - len(line.lstrip(' '))
                end = re.compile(r' {0,3}' + re.escape(mark[0]) + '{' + str(len(mark)) + r',}[ \t]*$')
                j, body = i + 1, []
                while j < n and not end.match(lines[j]):
                    body.append(lines[j][min(pad, len(lines[j]) - len(lines[j].lstrip(' '))):])
                    j += 1
                if j == n:
                    self.errors.append(f'line {no + i + 1}: the code fence is not closed')
                out.append(self.figure(m.group(2).split()[1:], body, no + i + 1) if lang == 'figure' else self.pre(body, lang))
                i = j + 1
                continue
            if not para and re.match(r' {4,}\S', line):
                j, body = i, []
                while j < n and (not lines[j].strip() or re.match(r' {4}', lines[j])):
                    body.append(lines[j][4:]); j += 1
                while body and not body[-1].strip():
                    body.pop(); j -= 1
                out.append(self.pre(body, ''))
                i = j
                continue
            m = self.HEAD.match(line)
            if m:
                flush()
                out.append(self.heading(len(m.group(1)), m.group(2) or ''))
                i += 1
                continue
            if para and re.match(r' {0,3}(=+|-+)[ \t]*$', line):
                text = '\n'.join(x.strip() for x in para)
                para.clear()
                out.append(self.heading(1 if '=' in line else 2, text))
                i += 1
                continue
            if self.RULE.match(line):
                flush(); out.append('<hr>'); i += 1
                continue
            if re.match(r' {0,3}<!--', line):
                j = i
                while j < n and '-->' not in lines[j]:
                    j += 1
                if j < n and not lines[j].split('-->', 1)[1].strip() and not line.split('<!--', 1)[0].strip():
                    flush()  # A comment is invisible in every Markdown reader. One may name the form of the block after it.
                    form = re.match(r'\s*form:\s*([a-z]+)\s*$', ' '.join(lines[i:j + 1]).split('<!--', 1)[1].split('-->', 1)[0])
                    if form and form.group(1) in self.FORMS:
                        self.want = (form.group(1), id(out), len(out))
                    elif form:
                        self.errors.append(f'line {no + i + 1}: "{form.group(1)}" is not a form. Use one of: ' + ', '.join(self.FORMS))
                    i = j + 1
                    continue
            if '|' in line and i + 1 < n and self.DELIM.match(lines[i + 1]) and '-' in lines[i + 1]:
                head, rule = self.cells(line), self.cells(lines[i + 1])
                if len(head) == len(rule):
                    flush()
                    j, rows = i + 2, []
                    while j < n and lines[j].strip() and '|' in lines[j]:
                        row = self.cells(lines[j])
                        if len(row) > len(head):
                            self.errors.append(f'line {no + j + 1}: this table row has {len(row)} cells and its header {len(head)}. Write a literal | as \\|')
                        rows.append(row + [''] * (len(head) - len(row)))
                        j += 1
                    out.append(self.table(head, rule, rows))
                    i = j
                    continue
            if re.match(r' {0,3}>', line):
                flush()
                j, body = i, []
                while j < n and lines[j].strip() and (re.match(r' {0,3}>', lines[j]) or not self.starts(lines, j)):
                    body.append(re.sub(r'^ {0,3}> ?', '', lines[j])); j += 1
                kind = self.CALLOUT.match(body[0].strip())
                self.depth += 1
                if kind:  # A GitHub alert: its first line names the kind and is not part of the words.
                    inner = f'<blockquote class="callout" data-kind="{kind.group(1).lower()}">' + self.blocks(body[1:], no + i + 1) + '</blockquote>'
                else:
                    inner = '<blockquote>' + self.blocks(body, no + i) + '</blockquote>'
                self.depth -= 1
                out.append(inner)
                self.part('note' if kind else 'quote', self.words(inner))
                i = j
                continue
            m = self.ITEM.match(line)
            if m and (m.group(4) or not para) and (not para or not m.group(2)[0].isdigit() or m.group(2)[:-1] == '1'):
                flush()
                i = self.list(lines, i, no, out)
                continue
            para.append(line)
            i += 1
        flush()
        return '\n'.join(out)

    def starts(self, lines, i):
        line = lines[i]
        return bool(self.FENCE.match(line) or self.HEAD.match(line) or self.RULE.match(line) or self.ITEM.match(line))

    def list(self, lines, i, no, out):
        n, first = len(lines), self.ITEM.match(lines[i])
        ordered, kind, items, loose = first.group(2)[0].isdigit(), first.group(2)[-1], [], False
        while i < n:
            m = self.ITEM.match(lines[i])
            if not m or m.group(2)[0].isdigit() != ordered or m.group(2)[-1] != kind or self.RULE.match(lines[i]):
                break
            gap = len(m.group(3))
            width = len(m.group(1)) + len(m.group(2)) + (gap if 1 <= gap <= 4 else 1)
            body, start = [m.group(4)], i
            i += 1
            while i < n:
                row = lines[i]
                if not row.strip():
                    j = i
                    while j < n and not lines[j].strip():
                        j += 1
                    if j < n and len(lines[j]) - len(lines[j].lstrip(' ')) >= width:
                        body.extend([''] * (j - i))
                        i = j
                        continue
                    break
                indent = len(row) - len(row.lstrip(' '))
                if indent >= width:
                    body.append(row[width:])
                elif self.starts(lines, i) or re.match(r' {0,3}>', row):
                    break
                else:
                    body.append(row.strip())
                i += 1
            items.append((body, start))
            j = i
            while j < n and not lines[j].strip():
                j += 1
            if j > i:
                m = j < n and self.ITEM.match(lines[j])
                if not m or m.group(2)[0].isdigit() != ordered or m.group(2)[-1] != kind:
                    break
                loose, i = True, j
        loose = loose or any('' in body for body, _ in items)
        tag = 'ol' if ordered else 'ul'
        begin = first.group(2)[:-1]
        top = self.depth == 0
        want = self.want[0] if top and self.want and self.want[1:] == (id(out), len(out)) else None
        self.want = None
        self.depth += 1
        cells = []
        for body, start in items:
            box = re.match(r'\[([ xX])\][ \t]+', body[0])
            if box:
                body[0] = body[0][box.end():]
            inner = self.blocks(body, no + start, tight=not loose)
            if box:
                inner = f'<span class="box" data-done="{str(box.group(1) != " ").lower()}"></span>' + inner
            cells.append(inner)
        self.depth -= 1
        self.part('ol' if ordered else 'ul', [self.named(c) for c in cells])
        form = self.shape(tag, cells, want) if top else ''
        if form:
            self.forms.setdefault(form, []).append(no + items[0][1] + 1)
            cells = [self.lead(c, form) for c in cells]
        elif top:
            self.plain.append(no + items[0][1] + 1)
        style = f' style="counter-reset:item {int(begin) - 1}"' if form and ordered and int(begin) != 1 else ''
        out.append(f'<{tag}' + (f' class="form form-{form}"' if form else '') + (f' start="{int(begin)}"' if ordered and int(begin) != 1 else '') + style + '>')
        out.extend(f'<li>{c}</li>' for c in cells)
        out.append(f'</{tag}>')
        return i

    # Forms. Each is a rule on the shape of what the author already wrote, so any document gets them with no extra work.
    # A form changes how a list is drawn and never its words. To add one: a line in shape() and its rules in doc.css.
    LEAD = re.compile(r'(?:<span class="box"[^>]*></span>)?(<p>)?<strong>(.+?)</strong>', re.S)

    def shape(self, tag, cells, want):
        if want:
            return '' if want == 'plain' else want

        def own(cell):
            return len(html.unescape(re.sub(r'<[^>]+>', '', re.sub(r'<(ul|ol)\b.*</\1>', '', cell, flags=re.S))).strip())
        leads = [self.LEAD.match(c) for c in cells]
        named = len(cells) >= 2 and all(x and len(re.sub(r'<[^>]+>', '', x.group(2))) <= 80 for x in leads)
        if named and not any(x.group(1) for x in leads) and (len(cells) > 12 or any(own(c) > 420 for c in cells)):
            return 'rows'      # Names with a lot to say: the name at the start of its row, its words beside it.
        if named and len(cells) <= 12:
            return 'cards'     # A few named points: one card each, side by side.
        if any(re.search(r'<(ul|ol)\b', c) for c in cells):
            return 'tree'      # Items inside items: branches off a line.
        if tag == 'ol' and len(cells) >= 2:
            return 'steps'     # An order: numbers on one line.
        if len(cells) >= 6 and all(own(c) <= 44 for c in cells):
            return 'columns'   # Many short items: columns.
        return ''

    def lead(self, cell, form):
        x = self.LEAD.match(cell)
        if form not in ('cards', 'rows') or not x:
            return cell
        head, rest = cell[:x.end()].replace('<strong>', '<strong class="lead">', 1), cell[x.end():]
        return head + (f'<span class="rest">{rest}</span>' if form == 'rows' and not x.group(1) else rest)

    def part(self, *part):
        if not self.depth:
            self.parts.append(part)

    @staticmethod
    def words(markup):
        return ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', markup)).split())

    def named(self, cell):
        """A list item as (its name, its other words). The name is the bold lead, when it has one."""
        own = re.sub(r'<(ul|ol)\b.*</\1>', '', cell, flags=re.S)
        x = self.LEAD.match(own)
        if not x:
            return '', self.words(own)
        return self.words(x.group(2)).rstrip('.:\uff1a\u3002 '), self.words(own[x.end():]).lstrip('.:\uff1a\u3002 ')

    def pre(self, body, lang):
        self.code += 1
        self.part('code')
        tag = f' data-lang="{html.escape(lang)}"' if lang else ''
        return f'<pre tabindex="0"{tag}><code>' + html.escape('\n'.join(body), False) + '</code></pre>'

    def figure(self, words, body, line):
        """A fence named `figure <type>`: a sentence that says what it shows, then the figure's JSON. Drawn by the slides' own engine."""
        kind = words[0] if words else ''
        start = next((k for k, row in enumerate(body) if row.lstrip()[:1] in ('{', '[')), None)
        say = ' '.join(x.strip() for x in body[:start if start is not None else len(body)] if x.strip())
        if kind not in FIGURES:
            self.errors.append(f'line {line}: "{kind}" is not a figure. Use one of: ' + ', '.join(FIGURES))
            return ''
        if start is None or not say:
            self.errors.append(f'line {line}: a figure needs a sentence that says what it shows, with its numbers, and then its JSON data')
            return ''
        try:
            data = json.loads('\n'.join(body[start:]))
            check_series(kind, data)
        except (ValueError, KeyError, TypeError, IndexError) as exc:
            self.errors.append(f'line {line}: the figure\'s data cannot be drawn. {exc}')
            return ''
        self.figures += 1
        self.part('figure', kind, say, data)
        label = html.escape(say)
        return (f'<figure class="fig doc-fig" data-fig="{kind}" aria-label="{label}" data-ui><script type="application/json">'
                + json.dumps(data, ensure_ascii=False).replace('<', '\\u003c') + f'</script><figcaption>{html.escape(say, False)}</figcaption></figure>')

    def heading(self, level, text):
        inner = self.inline(text.strip())
        plain = html.unescape(re.sub(r'<[^>]+>', '', inner)).strip()
        key = re.sub(r'[^\w\- ]', '', plain.lower()).replace(' ', '-') or 'section'
        count = self.used.get(key, 0)
        self.used[key] = count + 1
        anchor = key if not count else f'{key}-{count}'
        self.headings.append((level, plain, anchor))
        self.part('h', level, plain, anchor)
        return f'<h{level} id="doc-{html.escape(anchor)}">{inner}</h{level}>'

    def cells(self, row):
        row = row.strip()
        if row.startswith('|'):
            row = row[1:]
        if row.endswith('|') and not row.endswith('\\|'):
            row = row[:-1]
        return [c.strip().replace('\\|', '|') for c in re.split(r'(?<!\\)\|', row)]

    def table(self, head, rule, rows):
        self.tables += 1
        side = [' style="text-align:center"' if r.startswith(':') and r.endswith(':') else ' style="text-align:right"' if r.endswith(':') else '' for r in rule]
        head, rows = [self.inline(c) for c in head], [[self.inline(c) for c in row] for row in rows]
        names = [self.words(c) for c in head]
        out = [f'<div class="doc-table" tabindex="0" role="region" aria-label="{html.escape(" · ".join(names))}"><table><thead><tr>']
        out += [f'<th scope="col"{s}>{c}</th>' for c, s in zip(head, side)]
        out.append('</tr></thead><tbody>')
        for row in rows:
            # A cell after the first carries its column's name, and its words in one span, for a phone, where the row is read downwards.
            out.append('<tr>' + ''.join(f'<td{s} data-column="{html.escape(names[j])}"><span>{c}</span></td>' if j and j < len(names) and names[j] else f'<td{s}>{c}</td>'
                                        for j, (c, s) in enumerate(zip(row, side))) + '</tr>')
        out.append('</tbody></table></div>')
        self.part('table', names, [[self.words(c) for c in row] for row in rows])
        return ''.join(out)

    # Inline text
    def keep(self, markup):
        self.hold.append(markup)
        return f'\x00{len(self.hold) - 1}\x00'

    def inline(self, text):
        text = self.spans(text)
        while '\x00' in text:
            text = re.sub(r'\x00(\d+)\x00', lambda m: self.hold[int(m.group(1))], text)
        return text

    def spans(self, text):
        def code(m):
            body = m.group(2).replace('\n', ' ')
            if body.startswith(' ') and body.endswith(' ') and body.strip():
                body = body[1:-1]
            return self.keep('<code>' + html.escape(body, False) + '</code>')
        text = re.sub(r'(?<![\\`])(`+)(?!`)(.+?)(?<!`)\1(?!`)', code, text, flags=re.S)
        text = re.sub(r'(?: {2,}|\\)\n', lambda m: self.keep('<br>'), text)
        text = re.sub(r'\\([!-/:-@\[-`{-~])', lambda m: self.keep(html.escape(m.group(1), False)), text)
        text = re.sub(r'<!--.*?-->', '', text, flags=re.S)
        label = r'((?:[^\[\]]|\[[^\[\]]*\])*)'
        text = re.sub(r'(!?)\[' + label + r'\]\(\s*(<[^<>\n]*>|(?:[^\s()]|\([^\s()]*\))*)(?:\s+(?:"([^"]*)"|\'([^\']*)\'))?\s*\)',
                      lambda m: self.keep(self.link(m.group(1), m.group(2), m.group(3).strip('<>'))), text)
        text = re.sub(r'(!?)\[' + label + r'\](?:\[([^\[\]]*)\])?',
                      lambda m: self.keep(self.link(m.group(1), m.group(2), self.refs[(m.group(3) or m.group(2)).strip().lower()]))
                      if (m.group(3) or m.group(2)).strip().lower() in self.refs else m.group(0), text)
        text = re.sub(r'<((?:https?://|mailto:)[^\s<>]+)>', lambda m: self.keep(self.link('', m.group(1).replace('mailto:', ''), m.group(1), True)), text)

        def bare(m):
            url = m.group(0)
            tail = re.search(r'[.,;:!?)\]\'"]+$', url)
            tail = tail.group(0) if tail else ''
            if ')' in tail and url.count('(') >= url.count(')'):
                tail = ''
            url = url[:len(url) - len(tail)] if tail else url
            return self.keep(self.link('', url, url, True)) + tail
        text = re.sub(r'(?<![\w/"=\x00])https?://[^\s<>\x00]+', bare, text)
        text = re.sub(r'<(br)[ \t]*/?>|<(/?(?:kbd|sub|sup))>', lambda m: self.keep(f'<{m.group(1) or m.group(2)}>'), text, flags=re.I)
        text = html.escape(text, False)
        text = re.sub(r'(?<=[' + self.HAN + r'])\n(?=[' + self.HAN + r'])', '', text)
        text = re.sub(r'\*\*(?=\S)(.+?)(?<=\S)\*\*', r'<strong>\1</strong>', text, flags=re.S)
        text = re.sub(r'(?<![A-Za-z0-9_])__(?=\S)(.+?)(?<=\S)__(?![A-Za-z0-9_])', r'<strong>\1</strong>', text, flags=re.S)
        text = re.sub(r'(?<![*A-Za-z0-9])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![*A-Za-z0-9])', r'<em>\1</em>', text, flags=re.S)
        text = re.sub(r'(?<![A-Za-z0-9_])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![A-Za-z0-9_])', r'<em>\1</em>', text, flags=re.S)
        return re.sub(r'~~(?=\S)(.+?)(?<=\S)~~', r'<del>\1</del>', text, flags=re.S)

    def link(self, picture, label, target, plain=False):
        target = html.unescape(target.strip())
        if picture:
            alt = html.escape(html.unescape(re.sub(r'<[^>]+>', '', self.inline(label))))
            if re.match(r'data:image/', target):
                return f'<img alt="{alt}" src="{html.escape(target)}">'
            file = self.path.parent / target
            if re.match(r'[a-z][a-z0-9+.-]*:', target, re.I) or not file.is_file():
                self.errors.append(f'the document\'s picture "{target}" is not a local file beside it')
                return ''
            self.pictures += 1
            kind = mimetypes.guess_type(file.name)[0] or 'application/octet-stream'
            return f'<img alt="{alt}" src="data:{kind};base64,{base64.b64encode(file.read_bytes()).decode()}">'
        inner = html.escape(label, False) if plain else self.spans(label)
        if re.match(r'(https?://|mailto:)', target, re.I):
            return f'<a href="{html.escape(target)}" target="_blank" rel="noopener noreferrer">{inner}</a>'
        if target.startswith('#'):
            return f'<a href="#/doc/{html.escape(target[1:].lower())}">{inner}</a>'
        self.kept += 1  # Another file: it is not inside this one, so the words stay and the link goes.
        self.lost.append(target)
        return f'<span class="elsewhere" title="{html.escape(target)}">{inner}</span>'

    def anchor(self, m):
        if any(a == html.unescape(m.group(1)) for _, _, a in self.headings):
            return m.group(0)
        self.kept += 1
        self.lost.append('#' + html.unescape(m.group(1)))
        return m.group(2)

    def report(self):
        """What the build made of the document, so its shapes can be checked without opening it."""
        def at(rows):
            return f"line{'s' if len(rows) > 1 else ''} {', '.join(map(str, rows))}"
        drawn = ', '.join(f'{len(rows)} as {form} ({at(rows)})' for form, rows in self.forms.items()) or 'none in a form'
        lines = [f"Lists: {drawn}" + (f"; {len(self.plain)} left plain ({at(self.plain)})" if self.plain else '') + '.']
        if self.plain:
            lines.append('A plain list is right for a few sentences with no name. Give it a shape when its items have names, an order or parts.')
        if self.long:
            lines.append(f"{len(self.long)} paragraph{'s' if len(self.long) > 1 else ''} longer than a screen ({at(self.long)}). One thought a paragraph: break each where the thought changes, or the reader faces a wall of words.")
        if self.lost:
            lines.append(f"{len(self.lost)} link{'s' if len(self.lost) > 1 else ''} kept as plain words, because the file or heading is not in this document: " + ', '.join(dict.fromkeys(self.lost)) + '.')
        return lines

    def article(self, lang):
        meta = ''.join(f'<div><dt>{html.escape(k)}</dt><dd>{html.escape(v)}</dd></div>' for k, v in self.meta)
        return (f'<article id="doc" lang="{html.escape(lang)}" data-file="{html.escape(self.path.name)}" data-title="{html.escape(self.title)}">\n'
                + (f'<dl class="doc-meta">{meta}</dl>\n' if meta else '') + self.html + '\n</article>')
