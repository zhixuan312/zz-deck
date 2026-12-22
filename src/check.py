BROWSERS = ('Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser')


def browser():
    """A Chromium-family browser already on this machine. The package installs nothing."""
    named = os.environ.get('DECK_BROWSER')
    if named:
        return named if Path(named).is_file() else None
    found = []
    if sys.platform == 'darwin':
        found = [root / f'{name}.app/Contents/MacOS/{name}' for root in (Path('/Applications'), Path.home() / 'Applications') for name in BROWSERS]
    elif os.name == 'nt':
        roots = [os.environ.get(k) for k in ('PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA')]
        found = [Path(r) / sub for r in roots if r for sub in ('Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe',
                                                             'Chromium/Application/chrome.exe', 'BraveSoftware/Brave-Browser/Application/brave.exe')]
    for path in found:
        if path.is_file():
            return str(path)
    for name in ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser', 'chrome'):
        if shutil.which(name):
            return shutil.which(name)
    return None


def headless(exe, profile, url, size, *flags):
    """One headless run with a profile of its own, so the user's browser and its windows are never touched."""
    cmd = [exe, '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
           f'--user-data-dir={profile}', f'--window-size={size[0]},{size[1]}', '--virtual-time-budget=12000', *flags, url]
    if hasattr(os, 'geteuid') and os.geteuid() == 0:
        cmd.insert(1, '--no-sandbox')
    return subprocess.run(cmd, capture_output=True, timeout=180)


def picture(exe, profile, url, size, *flags):
    """A picture is extra: when the browser fails on one, the others are still taken and the count says one is missing."""
    try:
        headless(exe, profile, url, size, *flags)
    except (OSError, subprocess.TimeoutExpired):
        pass


def not_run(reason):
    print(f'Not run: {reason}\nNothing was checked, so do not report the slides as checked. Open the file with ?qa in a browser and read its Check tab instead.')
    sys.exit(2)


def check(args):
    """Open a built file in a browser on this machine without a window, and print what its own checks found on every slide."""
    file = Path(args.file).resolve()
    if not file.is_file():
        sys.exit(f'Cannot find {args.file}. Build it first.')
    exe = browser()
    if not exe:
        not_run('no Chrome, Chromium, Edge or Brave was found on this machine. Set DECK_BROWSER to the path of one.')
    with tempfile.TemporaryDirectory(prefix='deck-check-') as tmp:
        profile = Path(tmp) / 'profile'
        try:
            run = headless(exe, profile, file.as_uri() + '?report', (1440, 810), '--dump-dom')
        except (OSError, subprocess.TimeoutExpired) as exc:
            not_run(f'{exe} did not finish. {exc}')
        found = re.search(r'<script[^>]*id="deck-report"[^>]*>(.*?)</script>', run.stdout.decode('utf-8', 'replace'), re.S)
        if not found:
            not_run(f'{Path(exe).name} opened the file and it gave no report. Build the file again with this package, then check it.')
        report = json.loads(html.unescape(found.group(1)))
        notes = ('Fill', 'Mark', 'Number')
        slides, flagged = report['slides'], [s for s in report['slides'] if any(name not in notes for name, _ in s['bad'])]
        print(f'{len(slides)} slides measured at 1440 x 810 in {Path(exe).name}.')
        for s in flagged:
            for name, what in s['bad']:
                if name not in notes:
                    print(f"  {s['n']:02d}  {s['id']}  {name}: {what}")
        for error in report.get('errors', []):
            print(f'  The file raised a script error: {error}')
        print(f'{len(flagged)} flagged, {len(slides) - len(flagged)} pass.' if flagged else f'All {len(slides)} pass.')
        noted = [(s, what) for s in slides for name, what in s['bad'] if name in notes]
        if noted:
            print('Notes. They do not fail the check: look at each slide and decide.')
            for s, what in noted:
                print(f"  {s['n']:02d}  {s['id']}  {what}")
        broken = report.get('figures', [])
        for figure in broken:
            print(f"  A figure in the document could not be drawn: {figure['bad']} It is the one that says: {figure['say'][:90]}")
        if args.shots:
            out = Path(args.shots)
            out.mkdir(parents=True, exist_ok=True)
            shots = []
            for s in slides:
                shot = out / f"{s['n']:02d}-{re.sub(r'[^A-Za-z0-9_-]', '', s['id']) or 'slide'}.png"
                shot.unlink(missing_ok=True)
                picture(exe, profile, file.as_uri() + f"?shot={s['n']}", (1440, 810), f'--screenshot={shot}')
                if shot.is_file():
                    shots.append(shot)
            sheets = []
            for k in range(0, len(shots), 9):
                group = shots[k:k + 9]
                sheet, page = out / f'sheet-{k // 9 + 1}.png', Path(tmp) / 'sheet.html'
                page.write_text('<body style="margin:0;background:#777;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:10px">'
                                + ''.join(f'<img style="width:100%;display:block" src="{x.resolve().as_uri()}">' for x in group) + '</body>', encoding='utf-8')
                rows = -(-len(group) // 3)
                sheet.unlink(missing_ok=True)
                picture(exe, profile, page.as_uri(), (2000, 10 + rows * 383), f'--screenshot={sheet}')
                if sheet.is_file():
                    sheets.append(sheet)
            extra = []
            if report.get('document'):
                # The other two faces of the file, and the paper a reader gets from it.
                for name, what, size in (('opening.png', 'door', (1440, 810)), ('document.png', 'doc', (1440, 2600))):
                    (out / name).unlink(missing_ok=True)
                    picture(exe, profile, file.as_uri() + f'?shot={what}', size, f'--screenshot={out / name}')
                    extra += [name] if (out / name).is_file() else []
                (out / 'handout.pdf').unlink(missing_ok=True)
                picture(exe, profile, file.as_uri() + '#/doc', (1440, 810), '--no-pdf-header-footer', f'--print-to-pdf={out / "handout.pdf"}')
                extra += ['handout.pdf'] if (out / 'handout.pdf').is_file() else []
            if len(shots) < len(slides):
                print(f'Pictures: only {len(shots)} of {len(slides)} could be taken. Open the file and look at the others yourself.')
            else:
                print(f'Pictures: {out.resolve()}  one for each slide, and {", ".join(x.name for x in sheets)} with nine on each.')
            if extra:
                print(f'Also: {", ".join(extra)}. The opening page, the top of the document view, and the whole handout as it prints: slides, document, remarks.')
            print('Look at every sheet, and at full size any slide that looks tight.' + (' Read the document pages of handout.pdf for a list, table or figure drawn wrong.' if 'handout.pdf' in extra else ''))
    print('The check measures fit, type size, contrast, figures and sources. It cannot judge the argument, a crop, or whether a number is right: read those yourself.')
    sys.exit(1 if flagged or broken or report.get('errors') else 0)
