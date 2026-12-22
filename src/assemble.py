#!/usr/bin/env python3
"""Make an offline presentation with its whole document behind it. One step feeds the next.
W is the talk's own work folder, outside this package.

  python3 assemble.py start --out $W                          $W/brief.md: five lines to fill first
  python3 assemble.py outline $W/article.md                   the document's headings, each with its address, and its shapes
  python3 assemble.py draft $W/article.md --brief $W/brief.md --out $W/slides.html
                                                                a first set of slides, one for each section
  python3 assemble.py build $W/slides.html --doc $W/article.md --lang en-US --out $W/talk.html
                      [--brand brand.json | --product ID] [--audience-out share.html] [--doc-lang en]
  python3 assemble.py check $W/talk.html --shots $W/shots   every slide measured, and a picture of each

  python3 assemble.py list [word]                               every layout: id, name, when to use it, its limits
  python3 assemble.py show one-figure bars                      the markup of a layout, or of the layout that draws a figure type
  python3 assemble.py example product --lang en-US --out $W/example   a finished example to read: brief, article, slides

slides.html holds only <section class="slide"> elements, in order. The manifest is made from them,
and a picture named by a relative path is embedded, so the result is one offline file.
With --doc the file also carries that whole Markdown document, and opens on a page that offers both.
"""
import argparse, base64, colorsys, html, json, math, mimetypes, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path
from html.parser import HTMLParser

HERE = Path(__file__).resolve().parent
VERSION = "{{VERSION}}"
PRODUCTS = {{PRODUCTS}}
FIGURES = {{FIGURES}}
FIGURE_LAYOUT = {{FIGURE_LAYOUT}}  # The layout that draws each figure type.
LAYOUT_FIGURE = {{LAYOUT_FIGURE}}  # The figure type each layout draws.
DRAFT_WORDS = {{DRAFT_WORDS}}
STORIES = {{STORIES}}


def guide():
    text = (HERE / "deck-guidebook.html").read_text(encoding="utf-8")
    manifest = json.loads(re.search(r'<script id="deck-manifest"[^>]*>(.*?)</script>', text, re.S).group(1))
    return manifest["slides"], re.findall(r'<section class="slide.*?</section>', text, re.S)


# {{MARKDOWN}}


# {{DRAFT}}


# {{CHECK}}


# {{AGREE}}


class Pages(HTMLParser):
    """Read structure and retain original source offsets for an audience copy."""
    def __init__(self, content):
        super().__init__()
        self.content = content
        self.starts = [0] + [m.end() for m in re.finditer("\n", content)]
        self.entries, self.remove, self.errors = [], [], []
        self.slide = self.notes = self.chart = None
        self.signs = 0
        self.depth = 0
        self.cites = []
        self.feed(content)
        self.close()
        if self.notes is not None or self.slide:
            self.errors.append("Close each slide and notes block.")
        if not self.entries:
            self.errors.append('No slides found.')

    def position_in_source(self):
        row, col = self.getpos()
        return self.starts[row - 1] + col

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = (a.get('class') or '').split()
        if 'notes' in classes and tag != 'aside':
            self.errors.append('Use <aside class="notes"> for speaker notes.')
        if tag == 'aside':
            if 'notes' in classes and self.notes is None:
                self.notes = self.position_in_source()
            if self.notes is not None:
                self.depth += 1
        if self.notes is not None:
            return
        if 'data-sign' in a and self.slide:
            self.signs += 1
        if tag == 'section':
            if self.slide or 'slide' not in classes:
                self.errors.append("Use one section.slide for each slide, never one inside another.")
            if 'data-todo' in a:
                self.errors.append(f"Slide {len(self.entries)+1} is still marked TO DO: {a['data-todo'] or 'no layout yet'}. Give it a layout, fold it into another slide or delete it, then remove data-todo.")
            self.slide = dict(number=len(self.entries)+1, id=a.get('data-slide-id'),
                              title=a.get('aria-label'), chapter=a.get('data-chapter') or '')
            self.entries.append(self.slide)
            self.stage = 0
        if 'stage' in classes and self.slide:
            self.stage += 1
        if tag == 'figure' and 'fig' in classes:
            self.chart = a.get('data-fig')
            self.chart_data = False
            if not self.chart or not (a.get('aria-label') or '').strip():
                self.errors.append(f"Slide {len(self.entries)} needs a figure type and a description.")
        if tag == 'script' and self.chart and a.get('type') == 'application/json':
            self.data_start = self.position_in_source() + len(self.get_starttag_text())
        if tag == 'a' and (a.get('href') or '').startswith('#/doc'):
            self.cites.append((len(self.entries), a['href'][6:]))
        if tag == 'img' and 'alt' not in a:
            self.errors.append(f"Slide {len(self.entries)} needs image alt text.")
        if tag in ('img','source','audio','video','iframe','script','link'):
            for key in ('src','poster','srcset','href'):
                url = a.get(key) or ''
                if url and not url.startswith(('data:', '#')):
                    self.errors.append(f"Slide {len(self.entries)} has an unembedded {key}. Use a local media file or embed it.")

    def handle_endtag(self, tag):
        if tag == 'aside' and self.notes is not None:
            self.depth -= 1
            if not self.depth:
                self.remove.append((self.notes, self.content.index('>', self.position_in_source()) + 1))
                self.notes = None
            return
        if self.notes is not None:
            return
        if tag == 'section':
            if not self.slide or self.stage != 1:
                self.errors.append(f"Slide {len(self.entries)} needs one stage and a matching section.")
            self.slide = None
        if tag == 'script' and self.chart and getattr(self, 'data_start', None) is not None:
            self.chart_data = True
            try:
                data = json.loads(self.content[self.data_start:self.position_in_source()])
                check_series(self.chart, data)
            except (ValueError, TypeError, KeyError, AttributeError, IndexError, OverflowError) as exc:
                self.errors.append(f'Slide {len(self.entries)} ({self.chart}) needs valid data. {exc}')
            self.data_start = None
        if tag == 'figure':
            if self.chart and not self.chart_data:
                self.errors.append(f'Slide {len(self.entries)} needs a JSON data block.')
            self.chart = None

    def audience(self):
        chunks, cursor = [], 0
        for start, stop in self.remove:
            chunks.append(self.content[cursor:start])
            cursor = stop
        return ''.join(chunks) + self.content[cursor:]


def check_series(kind, data):
    if not isinstance(data, dict):
        raise ValueError("Supply a JSON object.")
    if kind not in ("line", "bars", "columns", "heat", "stacked", "grouped"):
        return
    if kind == "line":
        length = len(data["x"])
        if length < 2:
            raise ValueError("Supply at least two dates.")
        rows = [s["values"] for s in data["series"]]
    elif kind in ("bars","columns"):
        length, rows = 1, [[r[1]] for r in data["items"]]
    elif kind == "heat":
        length, rows = len(data["cols"]), [row[1] for row in data["rows"]]
    else:
        length, rows = len(data["series"]), [row[1] for row in data["items"]]
    if not rows or not length:
        raise ValueError("Supply observations or explain why they are missing.")
    for row in rows:
        if not isinstance(row,list) or len(row) != length:
            raise ValueError("The number of values must match the labels.")
        for v in row:
            if v is None and kind != "stacked":
                continue
            if type(v) not in (int,float) or not math.isfinite(v):
                raise ValueError("Use finite numbers. Stacked parts cannot be missing.")
            if v < 0 and kind != "bars":
                raise ValueError("Use bars for signed values.")
            if "max" in data and abs(v) > data["max"]:
                raise ValueError("A value exceeds the axis maximum.")
        if kind == "stacked" and data.get("unit") == "%" and not math.isclose(sum(row),100,abs_tol=0.0001):
            raise ValueError("Percentage parts must total 100.")


def palette(value):
    """Keep the source hue, with predictable contrast even for very light logos."""
    if not re.fullmatch(r'#[0-9a-fA-F]{6}',value):
        sys.exit('Use a six-digit accent such as "#D45C31".')
    rgb = [int(value[i:i+2],16)/255 for i in (1,3,5)]
    h, _, sat = colorsys.rgb_to_hls(*rgb)
    sat = min(sat, (max(rgb)-min(rgb))*2, .74)

    def tone(target, amount=1):
        # Search lightness at fixed hue. Luminance determines text contrast.
        low, high = 0, 1
        for _ in range(18):
            light = (low+high)/2
            channels = colorsys.hls_to_rgb(h,light,sat*amount)
            lum = sum(k*(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4)
                      for k,v in zip((.2126,.7152,.0722),channels))
            if lum > target:
                high = light
            else:
                low = light
        return '#' + ''.join(f'{round(v*255):02x}' for v in channels)

    tokens = {
        'brand-color':value,'accent':tone(.125),'deep':tone(.072,.9),'focus':tone(.104),
        'mid':tone(.28,.73),'pale':tone(.61,.64),'mist':tone(.865,.52),
        'art-night':tone(.101,.9),'art-mist':tone(.75,.5),'art-paper':tone(.072,.9),
        'art-white':tone(.89,.48),'whisper':tone(.92,.4),'part-line':tone(.23,.56),
        'part-1':tone(.49,.56),'part-2':tone(.61,.53),'part-3':tone(.74,.49),'part-4':tone(.85,.44)
    }
    return ';'.join(f'--{k}:{v}' for k,v in tokens.items())


def identity(args, inputs):
    if not args.brand:
        if args.product == 'general':
            return 'general', '', ''
        preset = json.loads((HERE/'presets.json').read_text(encoding='utf-8'))[args.product]
        return args.product, preset['css'], preset['sign']

    path = Path(args.brand)
    inputs.append(path.resolve())
    try:
        profile = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError) as exc:
        sys.exit(f'Cannot read brand profile {path}. {exc}')
    if not isinstance(profile,dict) or set(profile)-{'name','accent','logo'}:
        sys.exit('Supply a JSON object with name and optional accent and logo.')
    for key in ('name', 'accent', 'logo'):
        if key == 'name' or key in profile:
            if not isinstance(profile.get(key),str) or not profile[key].strip():
                sys.exit(f'Provide a nonempty {key} in the brand profile.')
    name = html.escape(profile['name'].strip())
    css = palette(profile['accent']) if 'accent' in profile else ''
    sign = f'<span>{name}</span>'
    if 'logo' in profile:
        logo = path.parent / profile['logo']
        inputs.append(logo.resolve())
        mime = {'.svg':'svg+xml','.png':'png','.webp':'webp','.jpg':'jpeg','.jpeg':'jpeg'}.get(logo.suffix.lower())
        if not mime or not logo.is_file() or not logo.stat().st_size:
            sys.exit(f'Use a local SVG, PNG, JPEG or WebP logo relative to {path}. Cannot load {logo}.')
        data = base64.b64encode(logo.read_bytes()).decode()
        sign = f'<img alt="{name}" src="data:image/{mime};base64,{data}">'
    return 'custom', css, sign


def build(args):
    source = Path(args.slides)
    pages = re.sub(r"<!--.*?-->", "", source.read_text(encoding="utf-8"), flags=re.S).strip()
    wrong = []
    paths = [source.resolve(), Path(args.out).resolve()]
    if args.audience_out:
        paths.append(Path(args.audience_out).resolve())
    document = Document(args.doc) if args.doc else None
    if document:
        paths.append(document.path.resolve())
        wrong.extend(document.errors)
    product, css, sign = identity(args, paths)
    if len(set(paths)) != len(paths):
        sys.exit("Use separate paths for input files, presentation and audience copy.")
    def embed(match):
        path = html.unescape(match.group(3))
        if re.match(r"(data:|https?:|#)", path):
            if path.startswith("http"):
                wrong.append(f"{path} needs a network. Save the picture and use its path")
            return match.group(0)
        file = source.parent / path
        if not file.is_file():
            wrong.append(f"picture not found: {file}")
            return match.group(0)
        kind = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
        return f'{match.group(1)}"data:{kind};base64,{base64.b64encode(file.read_bytes()).decode()}"'

    pages = re.sub(r"""(<(?:img|source|video|audio)\b[^>]*?\s(?:src|poster)\s*=\s*)(["'])(.*?)\2""", embed, pages, flags=re.I)
    parsed = Pages(pages)
    entries = parsed.entries
    wrong.extend(parsed.errors)
    ids = [e['id'] for e in entries if e['id']]
    wrong.extend(f"Slide {e['number']} needs a {key}." for e in entries for key in ('id','title') if not (e[key] or '').strip())
    args.title = args.title or (entries[0]['title'] if entries else '') or 'Presentation'
    wrong.extend(f'Two slides have the id "{i}".' for i in sorted({i for i in ids if ids.count(i) > 1}))
    wrong.extend(f'The slide id "{i}" cannot begin with a slash.' for i in ids if i.startswith('/'))
    known = {a for _, _, a in document.headings} if document else set()
    for number, anchor in parsed.cites:
        if not document:
            wrong.append(f'Slide {number} links to the document. Add --doc with its Markdown file.')
        elif anchor and anchor not in known:
            wrong.append(f'Slide {number} links to "#/doc/{anchor}", which is not a heading. Run: python3 assemble.py outline {args.doc}')
    base = (HERE / "deck-chassis.html").read_text(encoding="utf-8")
    marker = "<!-- ZZ:CONTENT -->"
    if base.count(marker) != 1:
        wrong.append("the chassis has been changed: its marker is missing")
    if args.brand and not parsed.signs:
        wrong.append('Add <p class="eyebrow" data-sign></p> to the cover for the product name or logo.')
    if base.count('/*PROFILE*/') != 1 or base.count('/*SIGNS*/{}') != 1 or base.count('<!-- ZZ:DOC -->') != 1:
        wrong.append('Use deck-chassis.html from the same package as assemble.py.')
    if wrong:
        sys.exit("Not built.\n- " + "\n- ".join(dict.fromkeys(wrong)))
    # Serialize only this presentation's mark, before inserting user content.
    signs = json.dumps({product:sign} if sign and parsed.signs else {}).replace("<", "\\u003c")
    base = base.replace('/*SIGNS*/{}', signs, 1).replace('/*PROFILE*/', ':root{'+css+'}' if css else '', 1)
    base = base.replace('<!-- ZZ:DOC -->', document.article(args.doc_lang or args.lang) if document else '', 1)
    about = dict(doc=dict(title=document.title, file=document.path.name)) if document else {}
    said, unmatched = agree(pages, entries, parsed.cites, document) if document else ([], [])
    if unmatched:
        about['numbers'] = [dict(n=f['n'], id=f['id'], say=f['say']) for f in unmatched]
    def write(path, body, audience):
        meta = json.dumps(dict(name=args.title, version=VERSION, slides=entries, audience=audience, **about), ensure_ascii=False).replace("<", "\\u003c")
        deck = base.replace(marker, f'{body}\n<script id="deck-manifest" type="application/json">{meta}</script>')
        deck = deck.replace('<html lang="en" data-product="general">', f'<html lang="{html.escape(args.lang)}" data-product="{product}">', 1)
        deck = deck.replace("<title>ZZ Deck</title>", f"<title>{html.escape(args.title)}</title>", 1)
        out = Path(path)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(deck, encoding="utf-8")
        notes = len(parsed.remove)
        print(f"{out.resolve()}  {len(entries)} slides, " + (f"without their {notes} notes. Everything else is in it" + (", the whole document included" if document else "") + ": read it before it is sent." if audience else f"{notes} notes."))

    write(args.out, pages, False)
    if args.audience_out:
        write(args.audience_out, parsed.audience(), True)
    if document:
        count = lambda n, word: f"{n} {word}" + ("" if n == 1 else "s")
        print(f"Whole document included in each file: {document.path.name}, {count(len(document.headings), 'heading')}, {count(document.tables, 'table')}, "
              f"{count(document.code, 'code block')}, {count(document.figures, 'figure')}, {count(document.pictures, 'picture')}. The file opens on a page that offers both.")
        print('\n'.join(document.report()))
        print('\n'.join(said))
    print(f'Then: python3 assemble.py check {args.out} --shots {Path(args.out).with_name("shots")}')


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    start = commands.add_parser("start", help="Begin a talk: a work folder with the brief to fill")
    start.add_argument("--out", required=True, metavar="DIR")
    commands.add_parser("outline", help="A document's headings and shapes").add_argument("doc")
    d = commands.add_parser("draft", help="A first set of slides from the document")
    d.add_argument("doc")
    d.add_argument("--brief", required=True, metavar="FILE")
    d.add_argument("--out", required=True, metavar="FILE")
    b = commands.add_parser("build", help="One offline file from the slides and the document")
    b.add_argument("slides")
    b.add_argument("--title", help="The name on the browser tab and the opening page. Left out, it is the first slide's title.")
    b.add_argument("--out", required=True)
    b.add_argument("--audience-out", help="Second HTML file without speaker notes")
    b.add_argument("--lang", default="en", help="The slides' language as a tag, such as zh-CN or en-US")
    brand = b.add_mutually_exclusive_group()
    brand.add_argument("--product", default="general", choices=PRODUCTS, help="Optional built-in family identity")
    brand.add_argument("--brand", metavar="FILE", help="Any product. JSON with name and optional accent (#RRGGBB) and local logo")
    b.add_argument("--doc", metavar="FILE", help="A Markdown document to carry whole beside the slides. The file then opens on a choice of the two")
    b.add_argument("--doc-lang", help="The document's language when it differs from --lang")
    c = commands.add_parser("check", help="Measure every slide of a built file in a browser on this machine")
    c.add_argument("file")
    c.add_argument("--shots", metavar="DIR", help="Also save a picture of each slide, and sheets of nine")
    commands.add_parser("list", help="Every layout").add_argument("filter", nargs="?", default="")
    commands.add_parser("show", help="The markup of layouts").add_argument("ids", nargs="+")
    x = commands.add_parser("example", help="A finished example to read")
    x.add_argument("story", choices=sorted({k.split('.')[0] for k in STORIES}))
    x.add_argument("--lang", choices=["zh-CN", "en-US"], default="en-US")
    x.add_argument("--out", required=True, metavar="DIR")
    args = parser.parse_args()
    if args.command == "build":
        return build(args)
    if args.command == "draft":
        return draft(args)
    if args.command == "check":
        return check(args)
    if args.command == "outline":
        document = Document(args.doc)
        for level, text, anchor in document.headings:
            print(f"{'  ' * (level - 1)}{text}   #/doc/{anchor}")
        print('\n'.join(document.report()))
        if document.errors:
            sys.exit("Cannot be included yet.\n- " + "\n- ".join(document.errors))
        print("It can be included as it is." + (" Look at each plain list, long paragraph and link named above: fix the ones that are a mistake, and leave the rest." if document.plain or document.lost or document.long else " Nothing to fix."))
        return
    if args.command in ("start", "example"):
        out = Path(args.out)
        if out.exists() and any(out.iterdir()):
            sys.exit(f"{out} is not empty. Choose a new folder.")
        out.mkdir(parents=True, exist_ok=True)
        if args.command == "start":
            (out / "brief.md").write_text(BRIEF_FILE, encoding="utf-8")
            print(f"{(out / 'brief.md').resolve()}\nFill its five lines from the material, and ask the user for a line the material does not give.\n"
                  f"Then write {out / 'article.md'}, or take the document the user supplied as it is, and run these two in order:\n"
                  f"  python3 assemble.py outline {out / 'article.md'}\n"
                  f"  python3 assemble.py draft {out / 'article.md'} --brief {out / 'brief.md'} --out {out / 'slides.html'}")
            return
        story = f"{args.story}.{args.lang}"
        files = STORIES[story]
        for name in files:
            shutil.copyfile(HERE / "examples" / story / name, out / name)
        brand = f" --brand {out / 'brand.json'}" if "brand.json" in files else ""
        print(f"A finished example in {out.resolve()}: {', '.join(files)}. It is fictional. Read it for the standard, and copy none of its facts.\n"
              f"  python3 assemble.py build {out / 'slides.html'} --doc {out / 'article.md'} --lang {args.lang}{brand} --out {out / 'talk.html'}")
        return
    slides, sections = guide()
    if args.command == "list":
        chapter = None
        order = list(dict.fromkeys(s["chapter"] for s in slides))  # One group for each purpose, however the guidebook's pages are ordered.
        for s in sorted(slides, key=lambda s: order.index(s["chapter"])):
            if args.filter.lower() not in ' '.join(s.get(k,'') for k in ('id','chapter','layout','use')).lower():
                continue
            if s["chapter"] != chapter:
                chapter = s["chapter"]
                print(f"\n{chapter}")
            draws = LAYOUT_FIGURE.get(s["id"])
            print(f"  {s['id']:15} {s['layout']}. {s['use']} Limits: {s['limits']}" + (f" Figure type: {draws}." if draws else ""))
        return
    by_id = {s["id"]: (s, x) for s, x in zip(slides, sections)}
    for i in args.ids:
        i = i if i in by_id else FIGURE_LAYOUT.get(i, i)
        if i not in by_id:
            sys.exit(f'No layout or figure type "{i}". Run: python3 assemble.py list')
        s, x = by_id[i]
        x = re.sub(r"<svg viewBox=.*?</svg>", '<img src="picture.jpg" alt="What the picture shows">', x, flags=re.S)
        print(f"<!-- Layout {s['id']}: {s['layout']}. Use it when: {s['use']} Choose another when: {s['avoid']} Limits: {s['limits']} -->\n{x}\n")
    print('<!-- Every word and number above is about a fictional library: replace all of it.\n'
          '     After the stage of each slide come its source line and its notes:\n'
          '     <p class="source">Source: <a href="#/doc/ADDRESS">The heading as the reader sees it</a>, what the numbers are</p>\n'
          '     <aside class="notes" hidden><p>What the speaker says here.</p></aside> -->')


if __name__ == "__main__":
    main()
