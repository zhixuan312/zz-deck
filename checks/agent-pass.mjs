// The stand-in agent pass used by the checks: it gives a raw read its font files and stand-ins,
// chooses for each chosen part a colour of theirs that holds our contrast standard where it is drawn,
// and fills the chosen forms with named defaults. It writes look.json and copies font files; it does not seal.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

export function normName(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, ''); }

function lum(hex) {
  const h = hex.slice(1, 7);
  const a = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
}
function contrast(a, b) {
  const la = lum(a), lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
function resolve(m, v) {
  if (!v) return null;
  if (v.startsWith('#')) return /^#[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : null;
  const c = m.colors[v];
  return c && typeof c.value === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.value) ? c.value.toUpperCase() : null;
}
function inside(x, y, b) { return x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3]; }
function slotGround(m, k, rect) {
  let g = resolve(m, k.ground.value) || '#FFFFFF';
  const cx = rect[0] + rect[2] / 2, cy = rect[1] + rect[3] / 2;
  for (const s of k.shapes ?? []) {
    if (inside(cx, cy, s.rect.box)) {
      const f = resolve(m, s.fill.value);
      if (f) g = f;
    }
  }
  return g;
}

export function applyAgentPass(dir, options = {}) {
  const lookFile = path.join(dir, 'look.json');
  const look = JSON.parse(fs.readFileSync(lookFile, 'utf8'));
  const m = look.material;
  const pages = fs.existsSync(path.join(dir, 'theirs'))
    ? fs.readdirSync(path.join(dir, 'theirs')).filter((f) => /^page-\d+\.png$/.test(f)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))
    : [];
  const page = pages[0] ?? 'page-1.png';
  const chosen = (value) => ({ value, from: 'chosen', page });

  // Fonts: a face the reader made a stand-in takes the company's own file when the folder holds that face, and
  // is then no stand-in. A face with no company file takes the package stand-in of its own class (sans Sora,
  // serif ZZ Deck Serif, mono JetBrains Mono), and the stacks name that stand-in; a look gets only the ones it uses.
  const fontsDir = path.join(dir, 'fonts');
  fs.mkdirSync(fontsDir, { recursive: true });
  const companyDir = options.companyDir;
  const actual = Boolean(options.actualFonts && companyDir);
  const pools = actual ? [path.join(companyDir, 'fonts'), path.join(companyDir, '..', 'fonts-han')].filter((d) => fs.existsSync(d)) : [];
  const all = pools.flatMap((pool) => fs.readdirSync(pool).map((f) => ({ file: path.join(pool, f), name: f })));
  const fonts = all.filter((f) => /\.(ttf|otf|woff2?)$/i.test(f.name));
  const licences = all.filter((f) => /^(ofl|license|licence)/i.test(f.name));
  const ASSET_DIR = path.join(ROOT, 'packages/deck/assets');
  const STAND_INS = {
    sans: { family: 'Sora', file: 'fonts/sora-variable.woff2', licence: 'fonts/OFL.txt', srcFile: 'templates/general/fonts/sora-variable.woff2', srcLicence: 'templates/general/fonts/OFL.txt' },
    serif: { family: 'ZZ Deck Serif', file: 'fonts/zz-deck-serif-latin.woff2', licence: 'fonts/OFL-SourceSerif4.md', srcFile: 'standins/zz-deck-serif-latin.woff2', srcLicence: 'standins/OFL-SourceSerif4.md' },
    mono: { family: 'JetBrains Mono', file: 'fonts/jetbrains-mono-latin.woff2', licence: 'fonts/OFL-JetBrainsMono.txt', srcFile: 'standins/jetbrains-mono-latin.woff2', srcLicence: 'standins/OFL-JetBrainsMono.txt' },
  };
  const standInClass = (family) => Object.keys(STAND_INS).find((k) => STAND_INS[k].family === family) ?? null;
  const ensureStandIn = (cls) => {
    const real = STAND_INS[cls] ? cls : 'sans';
    const si = STAND_INS[real];
    for (const [srcName, rel] of [[si.srcFile, si.file], [si.srcLicence, si.licence]]) {
      const dest = path.join(dir, rel);
      if (!fs.existsSync(dest)) fs.copyFileSync(path.join(ASSET_DIR, srcName), dest);
    }
    return si;
  };
  const isItalicFile = (name) => /italic|oblique|(?:^|[-_ ])it(?:[-_ .]|$)/i.test(name.replace(/\.[^.]+$/, ''));
  const weightOfFile = (name) => {
    const base = name.replace(/\.[^.]+$/, '');
    if (isItalicFile(name)) return null;
    if (/thin|hairline|extralight|ultralight/i.test(base)) return '200';
    if (/(?:^|[-_ ])light/i.test(base)) return '300';
    if (/semibold|demibold/i.test(base)) return '600';
    if (/extrabold|ultrabold|black|heavy/i.test(base)) return '800';
    if (/bold/i.test(base)) return '700';
    if (/medium/i.test(base)) return '500';
    return '400';
  };
  const stackEdits = [];
  const replaceToken = (stack, from, to) => {
    const plain = (x) => String(x).trim().replace(/^["']|["']$/g, '').toLowerCase();
    const f = plain(from), t = plain(to);
    if (!f || f === t) return stack;
    return String(stack).split(',').map((part) => plain(part) === f ? (/^[A-Za-z][\w-]*$/.test(to) ? to : `"${to.replace(/"/g, '')}"`) : part.trim()).join(',');
  };
  for (const face of m.faces ?? []) {
    const wasStandIn = face.standIn?.value === true;
    const oldFamily = face.family.value;
    const original = wasStandIn ? (face.standsFor?.value ?? oldFamily) : oldFamily;
    const fn = normName(original);
    const matches = actual ? fonts.filter((f) => {
      const base = normName(f.name.replace(/\.[^.]+$/, ''));
      return base.startsWith(fn) || fn.startsWith(base.replace(/[-_](regular|bold|semibold|italic|medium|light)$/i, ''));
    }).sort((a, b) => a.name.localeCompare(b.name)) : [];
    if (matches.length) {
      const pick = (weight, style) => {
        const w = String(weight);
        const same = matches.filter((f) => (style === 'italic') === isItalicFile(f.name));
        return same.find((f) => weightOfFile(f.name) === w)
          ?? (w === '700' ? same.find((f) => /bold|black|heavy/i.test(f.name)) : undefined)
          ?? same.find((f) => /regular|normal|400|500|book/i.test(f.name))
          ?? same[0]
          ?? matches.find((f) => !isItalicFile(f.name))
          ?? matches[0];
      };
      const lic = licences.find((l) => normName(l.name).includes(fn) || fn.includes(normName(l.name).replace(/^(ofl|license|licence)/, '').replace(/\.[^.]+$/, '')));
      const licTarget = lic ? `fonts/${lic.name}` : '';
      if (lic && !fs.existsSync(path.join(fontsDir, lic.name))) fs.copyFileSync(lic.file, path.join(fontsDir, lic.name));
      face.family = { value: original, from: wasStandIn ? 'measured' : (face.family.from ?? 'read') };
      face.standIn = { value: false, from: 'read' };
      delete face.standsFor;
      for (const w of face.weights) {
        const f = pick(w.weight.value, w.style.value);
        if (f && !fs.existsSync(path.join(fontsDir, f.name))) fs.copyFileSync(f.file, path.join(fontsDir, f.name));
        if (f) w.file = chosen(`fonts/${f.name}`);
        if (licTarget) w.licence = chosen(licTarget);
      }
      // When the company's fonts folder holds another weight of this face, the pass supplies it too: the text face's
      // semibold and bold keep headings and strong words from an artificial bold.
      const found = new Map();
      for (const f of matches) {
        const w = weightOfFile(f.name);
        if (!w || found.has(w)) continue;
        found.set(w, f);
      }
      const have = new Set(face.weights.map((w) => `${w.weight.value}|${w.style.value}`));
      for (const [w, f] of [...found.entries()].sort((a, b) => Number(a[0]) - Number(b[0]))) {
        if (have.has(`${w}|normal`)) continue;
        if (!fs.existsSync(path.join(fontsDir, f.name))) fs.copyFileSync(f.file, path.join(fontsDir, f.name));
        face.weights.push({
          weight: { value: w, from: 'read' }, style: { value: 'normal', from: 'read' },
          file: chosen(`fonts/${f.name}`), ...(licTarget ? { licence: chosen(licTarget) } : {}),
        });
      }
      face.weights.sort((a, b) => Number(a.weight.value) - Number(b.weight.value) || a.style.value.localeCompare(b.style.value));
      stackEdits.push({ from: [oldFamily, original], to: original });
      continue;
    }
    const cls = STAND_INS[face.class?.value] ? face.class.value : (standInClass(oldFamily) ?? 'sans');
    if (!face.class) face.class = { value: cls, from: 'ours' };
    const si = ensureStandIn(cls);
    face.family = { value: si.family, from: 'ours' };
    face.standIn = { value: true, from: wasStandIn ? (face.standIn?.from ?? 'ours') : 'ours' };
    face.standsFor = { value: original, from: wasStandIn ? (face.standsFor?.from ?? 'measured') : 'read' };
    for (const w of face.weights) {
      w.file = { value: si.file, from: 'ours' };
      w.licence = { value: si.licence, from: 'ours' };
    }
    stackEdits.push({ from: [oldFamily, original], to: si.family });
  }
  for (const edit of stackEdits) for (const st of Object.values(m.stacks ?? {})) {
    if (!st || typeof st.value !== 'string') continue;
    for (const from of edit.from) st.value = replaceToken(st.value, from, edit.to);
  }
  // A look receives only the stand-in files its faces use.
  {
    const referenced = new Set();
    for (const face of m.faces ?? []) for (const w of face.weights ?? []) {
      if (w.file?.value) referenced.add(w.file.value);
      if (w.licence?.value) referenced.add(w.licence.value);
    }
    for (const si of Object.values(STAND_INS)) {
      for (const rel of [si.file, si.licence]) {
        if (referenced.has(rel)) continue;
        const target = path.join(dir, rel);
        if (fs.existsSync(target)) fs.rmSync(target, { force: true });
      }
    }
    if (fs.existsSync(fontsDir)) for (const f of fs.readdirSync(fontsDir)) {
      if (/\.(woff2?|ttf|otf)$/i.test(f) && !referenced.has(`fonts/${f}`)) fs.rmSync(path.join(fontsDir, f), { force: true });
    }
  }

  // A Chinese face named in a stack is supplied from the shared fonts when the look's faces do not hold it yet (a PDF has no theme).
  const stackNames = new Set();
  for (const st of Object.values(m.stacks ?? {})) for (const raw of String(st?.value ?? '').split(',')) {
    const name = raw.trim().replace(/^["']|["']$/g, '');
    if (!name || /^(system-ui|sans-serif|serif|ui-monospace|monospace)$/i.test(name)) continue;
    stackNames.add(name);
  }
  const haveFam = new Set((m.faces ?? []).map((f) => normName(f.family.value)));
  for (const name of [...stackNames].sort()) {
    const fn = normName(name);
    if (haveFam.has(fn)) continue;
    const matches = actual ? fonts.filter((f) => normName(f.name.replace(/\.[^.]+$/, '')).startsWith(fn)) : [];
    if (!matches.length) continue;
    const lic = licences.find((l) => normName(l.name).includes(fn) || fn.includes(normName(l.name).replace(/^(ofl|license|licence)/, '').replace(/\.[^.]+$/, '')));
    const licTarget = lic ? `fonts/${lic.name}` : '';
    if (lic && !fs.existsSync(path.join(fontsDir, lic.name))) fs.copyFileSync(lic.file, path.join(fontsDir, lic.name));
    const f = matches[0];
    if (f && !fs.existsSync(path.join(fontsDir, f.name))) fs.copyFileSync(f.file, path.join(fontsDir, f.name));
    m.faces = m.faces ?? [];
    m.faces.push({
      family: { value: name, from: 'read' }, standIn: { value: false, from: 'read' },
      weights: [{ weight: { value: '400', from: 'read' }, style: { value: 'normal', from: 'read' }, file: chosen(`fonts/${f.name}`), ...(licTarget ? { licence: chosen(licTarget) } : {}) }],
    });
    haveFam.add(fn);
  }

  // Their palette: the named colours read or measured from their file.
  const roles = {};
  for (const [name, v] of Object.entries(m.colors ?? {})) {
    if (!v || (v.from !== 'read' && v.from !== 'measured')) continue;
    if (typeof v.value === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.value)) roles[name] = v.value.toUpperCase();
  }
  // A chosen fill must be a colour their own pages fill with: a ground, a frame shape or a measured fill area, not a text colour.
  const fillHexes = new Set();
  const addFill = (name) => { const h = resolve(m, name); if (h) fillHexes.add(h); };
  for (const k of Object.values(look.frame?.kinds ?? {})) {
    addFill(k.ground?.value);
    for (const s of k.shapes ?? []) addFill(s.fill?.value);
  }
  const readTableHead = m.parts?.tableHead?.ground;
  if (readTableHead && (readTableHead.from === 'read' || readTableHead.from === 'measured')) addFill(readTableHead.value);
  for (const [name, v] of Object.entries(m.colors ?? {})) {
    if (v && v.measure && typeof v.measure === 'object' && 'area_pt2' in v.measure) addFill(name);
  }
  const available = (preference) => preference.filter((r) => r in roles);
  const fillAvailable = (preference) => preference.filter((r) => r in roles && fillHexes.has(roles[r]));
  const pickFirst = (ground, candidates, min = 4.5) => candidates.find((r) => contrast(roles[r], ground) >= min) ?? null;
  const grounds = [];
  for (const k of Object.values(look.frame?.kinds ?? {})) {
    if (k.dark?.value) continue;
    const g = resolve(m, k.ground.value);
    if (g) grounds.push(g);
  }
  const allKindGrounds = Object.values(look.frame?.kinds ?? {}).map((k) => resolve(m, k.ground.value)).filter(Boolean);
  const contentGround = resolve(m, look.frame?.kinds?.content?.ground?.value) ?? '#FFFFFF';
  const groundInkName = (() => {
    const inkH = roles.ink, lightH = roles['on-deep'];
    if (inkH && lightH) return contrast(inkH, contentGround) >= contrast(lightH, contentGround) ? 'ink' : 'on-deep';
    return inkH ? 'ink' : (lightH ? 'on-deep' : null);
  })();

  const p = m.parts;
  if (p.emphasis.color.from === 'chosen') {
    const cand = available(['accent', 'emphasis', 'deep', 'mid', 'ink', 'quiet', 'pale', 'mist', 'white', 'on-deep', 'focus', 'press', 'whisper']);
    const ok = cand.find((r) => grounds.every((g) => contrast(roles[r], g) >= 4.5));
    const pick = ok ?? cand.sort((a, b) => Math.min(...grounds.map((g) => contrast(roles[b], g))) - Math.min(...grounds.map((g) => contrast(roles[a], g))))[0];
    if (pick) p.emphasis.color = chosen(pick);
  }
  if (p.figureMain.color.from === 'chosen') {
    const onDeep = resolve(m, 'on-deep') || '#FFFFFF';
    const cand = available(['accent', 'emphasis', 'deep', 'ink', 'quiet', 'mid', 'pale', 'mist', 'white', 'on-deep', 'focus', 'press', 'whisper']);
    // Today's colour stays when it stands at least 3:1 from the content ground; else accent, then the ground's ink.
    let pick = cand.find((r) => contrast(roles[r], onDeep) >= 4.5) ?? cand[0];
    if (!pick || contrast(roles[pick], contentGround) < 3 - 1e-9) {
      const alt = ['accent', 'emphasis'].find((r) => r in roles && contrast(roles[r], contentGround) >= 3 - 1e-9);
      if (alt) pick = alt;
      else if (groundInkName && roles[groundInkName] && contrast(roles[groundInkName], contentGround) >= 3 - 1e-9) pick = groundInkName;
      else pick = Object.keys(roles).sort((a, b) => contrast(roles[b], contentGround) - contrast(roles[a], contentGround))[0] ?? pick;
    }
    if (pick) p.figureMain.color = chosen(pick);
  }
  if (p.mark.color.from === 'chosen') {
    const em = p.emphasis.color.from === 'chosen' && p.emphasis.color.value in roles ? p.emphasis.color.value : null;
    const onDeep = resolve(m, 'on-deep') || '#FFFFFF';
    const cand = available(['accent', 'emphasis', 'deep', 'ink', 'quiet', 'mid', 'pale', 'mist', 'white', 'on-deep', 'focus', 'press', 'whisper']);
    const pick = em ?? cand.find((r) => contrast(roles[r], onDeep) >= 4.5);
    if (pick) p.mark.color = chosen(pick);
  }
  if (p.keyCard.ground.from === 'chosen' || p.keyCard.ink.from === 'chosen' || p.keyCard.em.from === 'chosen') {
    const inkPref = available(['white', 'on-deep', 'paper', 'pale', 'mid', 'deep', 'accent', 'quiet', 'ink', 'focus', 'press', 'whisper']);
    const emPref = available(['accent', 'emphasis', 'deep', 'mid', 'pale', 'mist', 'quiet', 'ink', 'white', 'on-deep', 'focus', 'press', 'whisper']);
    const fillNames = Object.keys(roles).filter((r) => fillHexes.has(roles[r]));
    const groundPref = [...new Set([...fillAvailable(['ink', 'deep', 'quiet', 'accent', 'emphasis', 'mid', 'mist', 'pale', 'white', 'on-deep', 'focus', 'press', 'whisper', 'paper']), ...fillNames])];
    // The chosen card's ink is the title's ink when it holds 4.5:1 on that ground, else their colour with the highest ratio.
    const titleInk = p.title?.color?.value;
    const cardInk = (g) => {
      if (titleInk && titleInk in roles && contrast(roles[titleInk], roles[g]) >= 4.5 - 1e-9) return titleInk;
      const hold = Object.keys(roles).filter((r) => contrast(roles[r], roles[g]) >= 4.5 - 1e-9).sort((a, b) => contrast(roles[b], roles[g]) - contrast(roles[a], roles[g]));
      return hold[0] ?? null;
    };
    let groundName = p.keyCard.ground.value in roles ? p.keyCard.ground.value : null;
    if (groundName && p.keyCard.ground.from === 'chosen' && !fillHexes.has(roles[groundName])) groundName = null;
    let pickInk = null, pickEm = null;
    if (groundName) {
      pickInk = cardInk(groundName);
      pickEm = pickFirst(roles[groundName], emPref);
    }
    if (!groundName || !pickInk || !pickEm) {
      for (const g of groundPref) {
        const i = cardInk(g), e = pickFirst(roles[g], emPref);
        if (i && e) { groundName = g; pickInk = i; pickEm = e; break; }
      }
    }
    if (groundName) {
      if (p.keyCard.ground.from === 'chosen') p.keyCard.ground = chosen(groundName);
      if (p.keyCard.ink.from === 'chosen' && pickInk) p.keyCard.ink = chosen(pickInk);
      if (p.keyCard.em.from === 'chosen') p.keyCard.em = chosen(pickEm);
      if (p.keyCard.rule.from === 'chosen') {
        const rule = available(['quiet', 'mid', 'mist', 'pale', 'deep', 'ink', 'white', 'on-deep', 'accent', 'emphasis', 'focus', 'press', 'whisper'])[0];
        if (rule) p.keyCard.rule = chosen(rule);
      }
    }
  }
  if (p.tableHead.color.from === 'chosen' || p.tableHead.ground.from === 'chosen' || p.tableHead.rule.from === 'chosen') {
    const colPref = available(['ink', 'quiet', 'accent', 'emphasis', 'deep', 'mid', 'mist', 'pale', 'white', 'on-deep', 'focus', 'press', 'whisper']);
    const fillNames = Object.keys(roles).filter((r) => fillHexes.has(roles[r]));
    const groundPref = [...new Set([...fillAvailable(['white', 'paper', 'pale', 'mid', 'deep', 'accent', 'quiet', 'ink', 'mist', 'on-deep', 'focus', 'press', 'whisper']), ...fillNames])];
    let groundName = p.tableHead.ground.value in roles ? p.tableHead.ground.value : null;
    if (groundName && p.tableHead.ground.from === 'chosen' && !fillHexes.has(roles[groundName])) groundName = null;
    let groundHex = p.tableHead.ground.value === 'transparent' ? (resolve(m, look.frame?.kinds?.content?.ground?.value) || '#FFFFFF') : (resolve(m, p.tableHead.ground.value) || null);
    let pickCol = groundHex ? pickFirst(groundHex, colPref) : null;
    if (!pickCol) {
      for (const g of groundPref) {
        const c = pickFirst(roles[g], colPref);
        if (c) { groundName = g; groundHex = roles[g]; pickCol = c; break; }
      }
    }
    if (pickCol) {
      if (p.tableHead.ground.from === 'chosen' && groundName) p.tableHead.ground = chosen(groundName);
      if (p.tableHead.color.from === 'chosen') p.tableHead.color = chosen(pickCol);
      if (p.tableHead.rule.from === 'chosen') p.tableHead.rule = chosen(pickCol);
    }
  }
  // A chosen title or label colour (rare: readers leave both read or measured): the first colour of theirs that holds on their grounds.
  if (p.title.color.from === 'chosen') {
    const cand = available(['ink', 'white', 'quiet', 'accent', 'emphasis', 'deep', 'mid', 'pale', 'mist', 'on-deep', 'focus', 'press', 'whisper']);
    const pick = cand.find((r) => grounds.every((g) => contrast(roles[r], g) >= 4.5));
    if (pick) p.title.color = chosen(pick);
  }
  if (p.label.color.from === 'chosen') {
    const cand = available(['quiet', 'ink', 'white', 'accent', 'emphasis', 'deep', 'mid', 'pale', 'mist', 'on-deep', 'focus', 'press', 'whisper']);
    const pick = cand.find((r) => allKindGrounds.every((g) => contrast(roles[r], g) >= 4.5));
    if (pick) p.label.color = chosen(pick);
  }
  if (p.cornerFactor.from === 'chosen') p.cornerFactor = chosen(1);
  if (p.figureFace.from === 'chosen') p.figureFace = chosen('figure');
  if (m.forms) {
    if (m.forms.numbers.from === 'chosen') m.forms.numbers = chosen('rules');
    if (m.forms.table.from === 'chosen') m.forms.table = chosen('rules');
    if (m.forms.sectionMark.from === 'chosen') m.forms.sectionMark = chosen('rule');
  }
  if (!look.house?.length) look.house = [`${page} | * | Keep the look at its own size and keep its required label readable.`];
  look.source.fingerprint = {};
  look.source.sealed = { by: '', at: '' };
  fs.writeFileSync(lookFile, JSON.stringify(look, null, 2) + '\n');
  return { page, look };
}
