// Lumaquill brand guidelines: the HTML that the maker prints to lumaquill-brand-guidelines.pdf.
export const NAME = 'Lumaquill';
export const file = 'lumaquill-brand-guidelines.pdf';
const INK = '#0B1F1E', BONE = '#F3EEE3', AMB = '#FFB020', LAG = '#1F8A7A', TIDE = '#8FD0C3', SLATE = '#5E7270', FOG = '#D9DFD6', RED = '#D8472B', RAISED = '#143533';
const H = "'Space Grotesk',sans-serif";
const B = "'Source Serif 4',Georgia,serif";
const M = "'JetBrains Mono',monospace";

export function html(fonts) {
  const NAME_U = NAME.toUpperCase(), domain = `${NAME.toLowerCase()}.example.com`;
  const mark = (size = 64, tile = INK, bar = BONE, nib = AMB) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" fill="${tile}"/><rect x="12" y="34" width="40" height="7" fill="${bar}"/><rect x="12" y="46" width="40" height="7" fill="${bar}"/><polygon points="12,20 12,27 42,27 52,17 52,11 38,11 12,20" fill="${nib}"/></svg>`;
  const lockup = (h = 40, tile = INK, bar = BONE, nib = AMB, text = INK) =>
    `<span class="lk" style="height:${h}px">${mark(h, tile, bar, nib)}<b style="color:${text};font-size:${(h * 0.62).toFixed(1)}px">${NAME.toLowerCase()}</b></span>`;
  const footer = `${NAME_U} · INTERNAL · ${domain}`;

  const slideCover = () => `<div class="sl" style="background:${INK};color:${BONE}">
<div class="abs" style="left:56px;top:48px">${lockup(44, BONE, INK, AMB, BONE)}</div>
<div class="abs" style="left:56px;top:210px;width:700px"><div class="mono" style="color:${AMB};font-size:13px;letter-spacing:.14em">Q4 PLATFORM REVIEW</div>
<h1 style="font-size:58px;line-height:1.04;margin:14px 0 0">Production Postgres,<br>without the pager.</h1>
<p style="font:italic 20px ${B};color:${TIDE};margin:22px 0 0">Reliability and cost across 4,200 managed clusters</p></div>
<div class="abs" style="left:0;top:0;width:8px;height:540px;background:${AMB}"></div>
<div class="ft"><span>${footer}</span><span>01</span></div></div>`;
  const slideContent = () => `<div class="sl" style="background:${INK};color:${BONE}">
<div class="abs" style="left:56px;top:40px;width:700px"><div class="mono" style="color:${AMB};font-size:12px;letter-spacing:.14em">02 / FAILOVER</div>
<h2 style="font-size:36px;line-height:1.1;margin:10px 0 0">Failover now completes in under ten seconds</h2></div>
<div class="abs" style="left:56px;top:176px;width:420px;font:18px/1.5 ${B}"><p style="margin:0 0 14px">Replicas are promoted by a quorum of three witnesses, not by a timer.</p><p style="margin:0 0 14px">Connections are drained and replayed by the proxy, so most clients see a single slow query.</p><p style="margin:0;color:${TIDE}">No application change is needed.</p></div>
<div class="abs" style="left:520px;top:176px;width:384px;background:${RAISED};border:1px solid ${SLATE};padding:18px 20px;font:13px/1.65 ${M}">
<div style="color:${SLATE}">-- promote the replica</div>
<div><span style="color:${AMB}">SELECT</span> lq_promote(</div>
<div>&nbsp;&nbsp;cluster <span style="color:${AMB}">=&gt;</span> <span style="color:${TIDE}">'orders-prod'</span>,</div>
<div>&nbsp;&nbsp;witnesses <span style="color:${AMB}">=&gt;</span> 3</div>
<div>);</div><div style="color:${SLATE};margin-top:8px">-- 8.4 s · 0 rows lost</div></div>
<div class="abs" style="left:56px;top:438px;width:848px;border-top:1px solid ${SLATE}"></div>
<div class="ft"><span>${footer}</span><span style="display:flex;align-items:center;gap:22px"><span>02</span>${lockup(22, BONE, INK, AMB, BONE)}</span></div></div>`;
  const slideChart = () => {
    const vals = [['Q1', 41], ['Q2', 33], ['Q3', 19], ['Q4', 9]];
    let bars = ''; const base = 330, mx = 41;
    vals.forEach(([q, v], i) => {
      const x = 70 + i * 110, h = (v / mx) * 210, last = i === 3;
      const col = last ? AMB : LAG;
      bars += `<rect x="${x}" y="${base - h}" width="64" height="${h}" fill="${col}"/><text x="${x + 32}" y="${base - h - 10}" text-anchor="middle" font-family="'JetBrains Mono'" font-size="16" fill="${last ? AMB : BONE}">${v} s</text><text x="${x + 32}" y="${base + 24}" text-anchor="middle" font-family="'JetBrains Mono'" font-size="13" fill="${TIDE}">${q}</text>`;
    });
    const svg = `<svg width="520" height="360" viewBox="0 0 520 360" xmlns="http://www.w3.org/2000/svg"><line x1="40" y1="${base}" x2="500" y2="${base}" stroke="${SLATE}" stroke-width="1"/>${bars}</svg>`;
    return `<div class="sl" style="background:${INK};color:${BONE}">
<div class="abs" style="left:56px;top:40px;width:800px"><div class="mono" style="color:${AMB};font-size:12px;letter-spacing:.14em">03 / RELIABILITY</div>
<h2 style="font-size:36px;line-height:1.1;margin:10px 0 0">Median failover time fell 78% in a year</h2></div>
<div class="abs" style="left:56px;top:130px">${svg}</div>
<div class="abs" style="left:640px;top:190px;width:264px"><div style="font:500 64px ${H};color:${AMB};line-height:1">−78%</div><p style="font:16px/1.5 ${B};margin:12px 0 0;color:${BONE}">Seconds to promote a replica, median per quarter, all regions.</p><p class="mono" style="font-size:11px;color:${SLATE};margin-top:14px">SOURCE: LQ FLEET TELEMETRY, 4,200 CLUSTERS</p></div>
<div class="ft"><span>${footer}</span><span style="display:flex;align-items:center;gap:22px"><span>03</span>${lockup(22, BONE, INK, AMB, BONE)}</span></div></div>`;
  };
  const SLIDES = [slideCover(), slideContent(), slideChart()];
  const CSS = `
@font-face{font-family:'Space Grotesk';src:url('${fonts.spaceMedium}') format('truetype');font-weight:600;font-style:normal}
@font-face{font-family:'Space Grotesk';src:url('${fonts.spaceRegular}') format('truetype');font-weight:400;font-style:normal}
@font-face{font-family:'Source Serif 4';src:url('${fonts.serifRegular}') format('truetype');font-weight:400;font-style:normal}
@font-face{font-family:'Source Serif 4';src:url('${fonts.serifItalic}') format('truetype');font-weight:400;font-style:italic}
@font-face{font-family:'Source Serif 4';src:url('${fonts.serifBold}') format('truetype');font-weight:700;font-style:normal}
@font-face{font-family:'JetBrains Mono';src:url('${fonts.monoRegular}') format('truetype');font-weight:400;font-style:normal}
@font-face{font-family:'JetBrains Mono';src:url('${fonts.monoBold}') format('truetype');font-weight:700;font-style:normal}
*{box-sizing:border-box} body{margin:0;font-family:${B};color:${INK};background:#fff}
h1,h2,h3{font-family:${H};font-weight:600;margin:0} .mono{font-family:${M}}
.lk{display:inline-flex;align-items:center;gap:.5em} .lk b{font-family:${H};font-weight:600;letter-spacing:-.02em} .lk svg{display:block}
.sl{position:relative;width:960px;height:540px;overflow:hidden} .abs{position:absolute}
.ft{position:absolute;left:56px;right:56px;bottom:26px;display:flex;justify-content:space-between;align-items:center;font:10.5px ${M};letter-spacing:.1em;color:${SLATE}}
.sw{transform-origin:0 0}
`;
  const scaled = (html, w) => {
    const s = w / 960;
    return `<div style="width:${w}px;height:${(540 * s).toFixed(1)}px;overflow:hidden"><div class="sw" style="transform:scale(${s})">${html}</div></div>`;
  };
  const page = (n, title, body, dark = false) => {
    const bg = dark ? INK : BONE, fg = dark ? BONE : INK;
    return `<section class="pg" style="background:${bg};color:${fg}"><header><span class="mono">${NAME_U} BRAND GUIDELINES · v2.1</span><span class="mono">${String(n).padStart(2, '0')}</span></header>
<div class="body">${body}</div><footer class="mono"><span>${footer}</span><span>brand@${domain}</span></footer></section>`;
  };
  const sec = (num, t, sub) => `<div class="mono" style="color:${LAG};font-size:12px;letter-spacing:.14em">${num}</div><h2 style="font-size:40px;margin:6px 0 8px">${t}</h2><p style="font-size:16px;line-height:1.5;color:${SLATE};margin:0 0 22px;max-width:640px">${sub}</p>`;
  const P = [];
  P.push(`<section class="pg" style="background:${INK};color:${BONE}"><div style="position:absolute;left:0;top:0;width:12px;height:100%;background:${AMB}"></div>
<div style="position:absolute;left:80px;top:70px">${lockup(64, BONE, INK, AMB, BONE)}</div>
<div style="position:absolute;left:80px;top:300px"><div class="mono" style="color:${AMB};font-size:14px;letter-spacing:.16em">BRAND GUIDELINES · VERSION 2.1</div>
<h1 style="font-size:84px;line-height:1;margin-top:18px">Plain, exact,<br>built to be trusted.</h1>
<p style="font-size:20px;color:${TIDE};max-width:620px;margin-top:22px;line-height:1.5;font-style:italic">How ${NAME} looks and sounds, for employees and the agencies who work with us.</p></div>
<footer class="mono" style="color:${SLATE}"><span>${footer}</span><span>brand@${domain}</span></footer></section>`);
  const clear = () => `<div style="position:relative;width:420px;height:250px;background:#fff;border:1px solid ${FOG}">
<div style="position:absolute;left:50px;top:50px;right:50px;bottom:50px;border:1px dashed ${LAG}"></div>
<div style="position:absolute;left:78px;top:93px">${lockup(64)}</div>
<div class="mono" style="position:absolute;left:12px;top:18px;font-size:11px;color:${LAG}">x</div><div class="mono" style="position:absolute;left:12px;bottom:10px;font-size:11px;color:${LAG}">x = tile height ÷ 2</div></div>`;
  P.push(page(2, '', sec('01 · LOGO', 'The lockup', `The mark is a square tile holding two database layers and an amber quill-nib. It is always set beside the lowercase word ${NAME.toLowerCase()}.`) + `
<div style="display:flex;gap:40px">${clear()}
<div style="flex:1"><div style="display:flex;gap:16px;margin-bottom:18px">
<div style="background:${INK};padding:22px 26px">${lockup(40, BONE, INK, AMB, BONE)}</div><div style="background:#fff;border:1px solid ${FOG};padding:22px 26px">${lockup(40)}</div></div>
<p style="font-size:15px;line-height:1.55;margin:0 0 10px"><b style="font-family:${H}">Clear space.</b> Keep a margin of half the tile height (x) free on every side. Nothing, including slide edges, enters it.</p>
<p style="font-size:15px;line-height:1.55;margin:0 0 10px"><b style="font-family:${H}">Minimum size.</b> Tile 20 px (6 mm) high on screen or print. Below that, use the tile alone.</p>
<p style="font-size:15px;line-height:1.55;margin:0 0 10px"><b style="font-family:${H}">Versions.</b> Ink tile with Bone layers on light grounds; Bone tile with Ink layers on Deep Ink. The nib is always Nib Amber.</p>
<p style="font-size:15px;line-height:1.55;margin:0"><b style="font-family:${H}">Placement.</b> On slides the lockup sits top-left on the cover and bottom-right on every other slide.</p></div></div>`));
  const sw = (name, hexv, role, fg = BONE, border = false) => {
    const b = border ? `border:1px solid ${FOG};` : '';
    return `<div style="width:196px"><div style="background:${hexv};${b}height:92px;color:${fg};padding:10px 12px"><b style="font-family:${H};font-size:15px">${name}</b></div><div class="mono" style="font-size:12px;margin-top:6px"><b>${hexv}</b></div><div style="font-size:13px;line-height:1.4;color:${SLATE};margin-top:3px">${role}</div></div>`;
  };
  P.push(page(3, '', sec('02 · COLOUR', 'Palette', 'Deep Ink and Bone carry most of every layout. Amber is a single highlight, used once per view. Colour never carries meaning alone.') + `
<div style="display:flex;flex-wrap:wrap;gap:22px 20px">
${sw('Deep Ink', INK, 'Slide ground, headings and text on light grounds')}
${sw('Bone', BONE, 'Document ground, text on dark grounds', INK, true)}
${sw('Nib Amber', AMB, 'The one highlight: kicker labels, key figure, logo nib', INK)}
${sw('Lagoon', LAG, 'Primary data series, links, section numbers')}
${sw('Tide', TIDE, 'Secondary data and strings in code on dark', INK)}
${sw('Slate', SLATE, 'Secondary text, axes, hairline rules on dark')}
${sw('Fog', FOG, 'Rules, table lines and panels on light grounds', INK)}
${sw('Ink Raised', RAISED, 'Code and callout panels on Deep Ink')}
${sw('Signal Red', RED, 'Errors and negative deltas only, never decoration')}
</div>`));
  P.push(page(4, '', sec('03 · TYPE', 'Typography', `Three typefaces, each with one job. Licences are held by Brand Operations; agencies request them at brand@${domain}.`) + `
<div style="display:flex;gap:28px">
<div style="flex:1;border-top:3px solid ${INK};padding-top:12px"><div class="mono" style="font-size:11px;color:${LAG}">HEADINGS · LABELS</div><div style="font:600 64px ${H};line-height:1.1;margin:8px 0">Aa</div><div style="font:600 22px ${H}">Failover in 8.4 seconds</div><p style="font-size:13px;line-height:1.5;color:${SLATE}">Space Grotesk Medium; medium in tight spaces. Sentence case, tight tracking. Subtitles never exceed two lines.</p></div>
<div style="flex:1;border-top:3px solid ${INK};padding-top:12px"><div class="mono" style="font-size:11px;color:${LAG}">BODY TEXT</div><div style="font:64px ${B};line-height:1.1;margin:8px 0">Aa</div><div style="font:italic 20px ${B}">A database you can read like prose.</div><p style="font-size:13px;line-height:1.5;color:${SLATE}">Source Serif 4 Regular, 11 to 12 pt in documents, 18 px or larger on slides; italic for subtitles and pull quotes.</p></div>
<div style="flex:1;border-top:3px solid ${INK};padding-top:12px"><div class="mono" style="font-size:11px;color:${LAG}">CODE · NUMBERS</div><div style="font:64px ${M};line-height:1.1;margin:8px 0">Aa</div><div style="font:18px ${M}">p99 = 412 ms</div><p style="font-size:13px;line-height:1.5;color:${SLATE}">JetBrains Mono Regular for code, figures in charts, kickers (uppercase, letter-spaced) and footers.</p></div></div>
<p style="font-size:14px;line-height:1.5;color:${SLATE};margin:18px 0 0">Chinese text: Noto Sans SC, Regular for text and Bold for headings.</p>
<div style="margin-top:26px;display:flex;gap:28px;align-items:flex-end;border-top:1px solid ${FOG};padding-top:16px">
<div style="font:600 34px/1.1 ${H}">Slide title 36 px</div><div style="font:18px ${B}">Body 18 px / 1.5</div><div class="mono" style="font-size:12px;letter-spacing:.14em;color:${LAG}">KICKER 12 PX CAPS</div></div>`));
  P.push(page(5, '', sec('04 · SLIDES &amp; DOCUMENTS', 'Grounds, shapes and data', 'Slides are dark; written documents are light.') + `
<div style="display:flex;gap:30px">
<div style="flex:1"><h3 style="font-size:19px;margin-bottom:8px">Slides</h3>
<ul style="margin:0;padding-left:18px;font-size:14.5px;line-height:1.55">
<li><b>Ground:</b> Deep Ink ${INK}, text Bone. 56 px margins on a 960 × 540 canvas.</li>
<li><b>Cover:</b> 8 px Nib Amber bar on the left edge; lockup top-left.</li>
<li><b>Title block:</b> mono kicker in amber with section number, then a sentence-case title at 36 px.</li>
<li><b>Footer:</b> every slide carries “${footer}” bottom-left, page number and lockup bottom-right.</li>
<li><b>Shapes:</b> square corners, 1 px hairlines in Slate. No shadows, gradients or icons in circles.</li>
<li><b>Charts:</b> one baseline, no gridlines, direct value labels in mono; Lagoon for series, Amber for the one that matters.</li>
<li><b>Code:</b> JetBrains Mono on Ink Raised, 1 px Slate border; keywords amber, strings Tide, comments Slate.</li></ul></div>
<div style="flex:1"><h3 style="font-size:19px;margin-bottom:8px">Documents</h3>
<ul style="margin:0;padding-left:18px;font-size:14.5px;line-height:1.55">
<li><b>Ground:</b> Bone, text Deep Ink, Lagoon for links and section numbers.</li>
<li><b>Layout:</b> one column of 65 characters, wide left margin for notes; 24 px between blocks.</li>
<li><b>Headings:</b> sans, sentence case, with a 3 px Deep Ink rule above each section.</li>
<li><b>Tables:</b> Fog hairlines between rows, no fills, numbers in mono and right-aligned.</li>
<li><b>Callouts:</b> square panel, 3 px Lagoon rule on the left.</li>
<li><b>Footer:</b> the same internal line, repeated on every page, in mono.</li></ul>
<div style="margin-top:18px;border-left:3px solid ${LAG};padding:8px 14px;background:#fff;font-size:14px;line-height:1.5"><b style="font-family:${H}">Voice.</b> Say what happened, with the number. Never “blazing fast”, “seamless” or “revolutionary”.</div></div></div>`));
  const ex = (i, t, s) => `<div style="display:inline-block;vertical-align:top;width:340px;margin-right:22px"><div style="border:1px solid ${SLATE}">${scaled(s, 338)}</div><div class="mono" style="font-size:11px;margin-top:8px;color:${LAG}">${t}</div></div>`;
  P.push(page(6, '', sec('05 · EXAMPLES', 'Three slides', 'Cover, content with code, and a chart. Copy the structure, not the words.') + `
<div style="display:block;margin-top:6px;margin-right:-22px;font-size:0">${ex(1, 'A · COVER', SLIDES[0])}${ex(2, 'B · CONTENT WITH CODE', SLIDES[1])}${ex(3, 'C · CHART', SLIDES[2])}</div>
<p style="font-size:14px;line-height:1.55;margin-top:22px;max-width:900px">Note on all three: Deep Ink ground, amber kicker, one amber highlight, hairline rules, the internal footer, and the lockup (top-left on the cover, bottom-right elsewhere).</p>`));
  const dd = (ok, t, inner, desc) => {
    const c = ok ? LAG : RED;
    return `<div style="flex:1"><div style="border-top:3px solid ${c};padding-top:8px" class="mono"><b style="color:${c};font-size:12px">${ok ? 'DO' : 'DON’T'}</b></div><div style="margin:10px 0">${inner}</div><div style="font-size:14px;line-height:1.5">${desc}</div></div>`;
  };
  const mini = (bg, inner) => `<div style="height:110px;background:${bg};display:flex;align-items:center;justify-content:center;border:1px solid ${FOG};overflow:hidden">${inner}</div>`;
  P.push(page(7, '', sec('06 · DO &amp; DON’T', 'Keep it recognisable', 'Check any new layout against these six before it leaves the team.') + `
<div style="display:flex;gap:22px;margin-bottom:22px">
${dd(true, '', mini(INK, lockup(36, BONE, INK, AMB, BONE)), 'Set the lockup in its Bone-on-Ink version on dark grounds.')}
${dd(false, '', mini(AMB, lockup(36, BONE, INK, AMB, BONE)), 'Don’t place the logo on Amber, or any ground that hides the nib.')}
${dd(true, '', mini(INK, `<div style="background:${RAISED};border:1px solid ${SLATE};padding:8px 12px;font:12px ${M};color:${TIDE}">SELECT 1;</div>`), 'Show code in mono on Ink Raised with a square 1 px border.')}</div>
<div style="display:flex;gap:22px">
${dd(false, '', mini(INK, `<div style="background:linear-gradient(135deg,${LAG},${AMB});border-radius:22px;box-shadow:0 8px 18px #0008;padding:14px 22px;font:600 15px ${H};color:#fff">Rounded gradient card</div>`), 'Don’t use rounded corners, gradients or shadows.')}
${dd(true, '', mini(INK, `<svg width="150" height="90"><line x1="5" y1="80" x2="145" y2="80" stroke="${SLATE}"/><rect x="20" y="30" width="26" height="50" fill="${LAG}"/><rect x="60" y="45" width="26" height="35" fill="${LAG}"/><rect x="100" y="12" width="26" height="68" fill="${AMB}"/></svg>`), 'Highlight one bar in Amber; others stay Lagoon; no gridlines.')}
${dd(false, '', mini(INK, `<svg width="150" height="90"><g stroke="${SLATE}"><line x1="5" y1="20" x2="145" y2="20"/><line x1="5" y1="45" x2="145" y2="45"/><line x1="5" y1="70" x2="145" y2="70"/></g><rect x="20" y="30" width="26" height="50" fill="${RED}"/><rect x="60" y="45" width="26" height="35" fill="${AMB}"/><rect x="100" y="12" width="26" height="68" fill="#7B5CD6"/></svg>`), 'Don’t colour every series, add gridlines, or use colours outside the palette.')}</div>`));
  return `<!doctype html><meta charset=utf-8><title>${NAME} Brand Guidelines</title><style>${CSS}
@page{size:297mm 210mm;margin:0}
.pg{position:relative;width:297mm;height:210mm;overflow:hidden;page-break-after:always;break-after:page}
.pg header{position:absolute;left:56px;right:56px;top:28px;display:flex;justify-content:space-between;font-size:10.5px;letter-spacing:.12em;color:${SLATE}}
.pg footer{position:absolute;left:56px;right:56px;bottom:26px;display:flex;justify-content:space-between;font-size:10.5px;letter-spacing:.1em;color:${SLATE}}
.pg .body{position:absolute;left:56px;right:56px;top:72px;bottom:60px}
.pg:last-child{page-break-after:auto}
</style>${P.join('')}`;
}
