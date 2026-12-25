// Reading a Word document into a look: the rule, header and footer, logo, faces, table style and summary.
import path from 'node:path';
import { OURS_DIR, resolveTemplate, sha256 } from './load.ts';
import { isFamilyName, isStyleValue, isWeightValue } from './writers.ts';
import { attr, child, descendants, descendant, kids, nodeText, type XmlNode } from './xml.ts';
import { CANVAS_H, CANVAS_W } from './pptx.ts';
import { Docx, type RunInfo } from './docx-file.ts';
import type { Box, FrameJson, FrameKind, KindName, LookJson, MaterialJson, Value } from './types.ts';
import { KIND_NAMES } from './types.ts';
import type { ReadResult } from './read.ts';
import { softRole, type SoftName } from './soft.ts';
import { pngIssue, visibleLogoSlot } from './media.ts';
import { classFromWord, inferFaceClass } from './standins.ts';
import { placeDerivedClosingRule } from './closing.ts';
import { deriveShell } from './shell.ts';
import { docxStructure } from './outline.ts';

const SLOT_ROLE: Record<string, string> = {
  dk1: 'ink', lt1: 'white', dk2: 'quiet', lt2: 'paper', accent1: 'accent', accent2: 'deep',
  accent3: 'mid', accent4: 'pale', accent5: 'mist', accent6: 'whisper', hlink: 'focus', folHlink: 'press',
};
const ROLE_ORDER = ['ink', 'white', 'quiet', 'paper', 'accent', 'deep', 'mid', 'pale', 'mist', 'whisper', 'focus', 'press'];
const THEME_COLOR: Record<string, string> = {
  text1: 'dk1', background1: 'lt1', text2: 'dk2', background2: 'lt2',
  accent1: 'accent1', accent2: 'accent2', accent3: 'accent3', accent4: 'accent4', accent5: 'accent5', accent6: 'accent6',
  hyperlink: 'hlink', followedHyperlink: 'folHlink', hlink: 'hlink', folHlink: 'folHlink',
};
function slugName(file: string): string {
  let base = path.basename(file).replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  base = base.replace(/-template$/, '').replace(/-report$/, '');
  return base || 'their-look';
}
function titleCase(id: string): string {
  return id.split('-').map((w) => w ? w[0]!.toUpperCase() + w.slice(1) : w).join(' ');
}
function quoteFamily(name: string): string {
  return /^[A-Za-z][\w-]*$/.test(name) ? name : `"${name.replace(/"/g, '')}"`;
}
function nearest8(v: number): number {
  return Math.max(56, Math.min(144, Math.round(v / 8) * 8));
}


function refNameFor(deck: Docx, hex: string): string | null {
  const up = hex.slice(0, 7).toUpperCase();
  for (const role of ROLE_ORDER) {
    const slot = Object.entries(SLOT_ROLE).find(([, r]) => r === role);
    if (slot && deck.theme.slots[slot[0]]?.toUpperCase() === up) return role;
  }
  return null;
}

function contrastRatio(a: string, b: string): number | null {
  const rgb = (hex: string): [number, number, number] | null => {
    const m = /^#([0-9a-fA-F]{6})/.exec(hex);
    if (!m) return null;
    return [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16)) as [number, number, number];
  };
  const la = (c: [number, number, number]): number => {
    const a2 = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * a2[0]! + 0.7152 * a2[1]! + 0.0722 * a2[2]!;
  };
  const ca = rgb(a), cb = rgb(b);
  if (!ca || !cb) return null;
  const x = la(ca), y = la(cb);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function colourHexOf(m: MaterialJson, v: string): string | null {
  const hit = m.colors[v];
  return hit ? hit.value : v.startsWith('#') ? v : null;
}
function notesFor(m: MaterialJson): string[] {
  const notes: string[] = [];
  for (const kind of KIND_NAMES) {
    const p = m.textPairs[kind];
    for (const part of ['title', 'body', 'footer'] as const) {
      const pair = p[part];
      if (pair.from !== 'read' && pair.from !== 'measured') continue;
      const fg = colourHexOf(m, pair.color.value), bg = colourHexOf(m, pair.ground.value);
      if (!fg || !bg) continue;
      const c = contrastRatio(fg, bg);
      if (c === null) continue;
      if (c + 1e-9 < 4.5) notes.push(`textPairs.${kind}.${part}: ${c.toFixed(2)}:1 (${pair.color.value} on ${pair.ground.value}; a ${pair.from} pair; a person decides)`);
    }
  }
  return notes;
}

export function learnDocx(file: string, bytes: Buffer): ReadResult {
  const doc = new Docx(path.basename(file), bytes);
  const general = resolveTemplate(OURS_DIR);
  const material: MaterialJson = JSON.parse(JSON.stringify(general.material)) as MaterialJson;
  const frameBase: FrameJson = JSON.parse(JSON.stringify(general.frame)) as FrameJson;
  const notDrawn: string[] = [];
  const pictures = new Map<string, Buffer>();
  let refName = (hex: string): string | null => refNameFor(doc, hex);
  let refOf = (hex: string): string => refName(hex) ?? hex;

  // The theme's twelve colours.
  for (const [slot, role] of Object.entries(SLOT_ROLE)) {
    const hex = doc.theme.slots[slot];
    if (hex) material.colors[role] = { value: hex, from: 'read' };
  }
  if (doc.theme.slots['lt1']) material.colors['on-deep'] = { value: doc.theme.slots['lt1']!, from: 'read' };
  if (doc.theme.slots['accent1']) material.colors['emphasis'] = { value: doc.theme.slots['accent1']!, from: 'read' };
  material.theme = {
    name: { value: doc.theme.name, from: 'read' },
    colourScheme: { value: doc.theme.colourScheme, from: 'read' },
    slots: Object.fromEntries(Object.entries(doc.theme.slots).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, { value: v, from: 'read' as const }])),
    custom: doc.theme.custom.map((c) => ({ name: { value: c.name, from: 'read' as const }, value: { value: c.hex, from: 'read' as const } })),
  };
  // The soft names hold only soft colours of theirs; otherwise they take our tint, and their colour stays in its theme slot.
  const softNotes: string[] = [];
  for (const name of ['pale', 'mist', 'whisper'] as SoftName[]) {
    const entry = material.colors[name];
    if (!entry || entry.from !== 'read') continue;
    const slot = Object.entries(SLOT_ROLE).find(([, r]) => r === name)?.[0] ?? name;
    const out = softRole({
      name, theirHex: entry.value, groundHex: '#FFFFFF',
      midHex: material.colors.mid?.value ?? entry.value,
      accentHex: material.colors.accent?.value ?? material.colors.mid?.value ?? entry.value,
      inkHex: material.colors.ink?.value ?? '#000000',
      wordHex: material.colors.ink?.value ?? '#000000',
      theirLabel: `${slot} ${entry.value}`,
      stays: `stays in the theme slot ${slot}`,
    });
    if (!out.keep) {
      material.colors[name] = { value: out.value, from: 'ours', measure: { from_colour: entry.value, share: out.share, base: out.base } };
      if (out.note) softNotes.push(out.note);
    }
  }
  const finalRole = (hex: string): string | null => {
    const up = hex.slice(0, 7).toUpperCase();
    for (const role of ROLE_ORDER) {
      const v = material.colors[role]?.value;
      if (typeof v === 'string' && v.slice(0, 7).toUpperCase() === up) return role;
    }
    return null;
  };
  refName = finalRole;
  refOf = (hex: string): string => finalRole(hex) ?? hex;

  // Styles: resolve each style's character, and list the faces the document uses.
  const styleRows: { name: string; id: string; info: RunInfo }[] = [];
  const themeFonts = [doc.theme.major, doc.theme.minor, doc.theme.eaMajor, doc.theme.eaMinor];
  if (themeFonts.some((n) => n && !isFamilyName(n))) notDrawn.push('a typeface name with characters a look cannot carry was left out');
  const faceWeights = new Map<string, { weight: string; style: string }[]>();
  const addFace = (family: string, weight: number, italic: boolean): void => {
    if (!family) return;
    if (!isFamilyName(family)) { notDrawn.push('a typeface name with characters a look cannot carry was left out'); return; }
    const list = faceWeights.get(family) ?? [];
    const w = String(isWeightValue(String(weight)) ? weight : 400);
    const st = isStyleValue(italic ? 'italic' : 'normal') ? (italic ? 'italic' : 'normal') : 'normal';
    if (!list.some((x) => x.weight === w && x.style === st)) list.push({ weight: w, style: st });
    faceWeights.set(family, list);
  };
  const directFonts = new Set<string>();
  for (const st of [...doc.styles.values()].sort((a, b) => a.id.localeCompare(b.id))) {
    if (st.type !== 'paragraph' && st.type !== 'character') continue;
    const info = doc.runInfo(st.id);
    if (info.face) {
      addFace(info.face, info.weight, info.italic);
      if (!themeFonts.includes(info.face)) directFonts.add(info.face);
      styleRows.push({ name: st.name, id: st.id, info });
    }
  }
  const eaMajor = isFamilyName(doc.theme.eaMajor) ? doc.theme.eaMajor : '';
  const eaMinor = isFamilyName(doc.theme.eaMinor) ? doc.theme.eaMinor : '';
  if (isFamilyName(doc.theme.major)) addFace(doc.theme.major, 400, false);
  if (isFamilyName(doc.theme.minor)) addFace(doc.theme.minor, 400, false);
  // East Asian theme faces without a font file stay in the stacks as the system's Chinese face, named in a note.
  const latinTheme = new Set([doc.theme.major, doc.theme.minor].filter((f) => isFamilyName(f)));
  const systemFaces = [...new Set([eaMajor, eaMinor].filter((f) => f && !latinTheme.has(f) && !faceWeights.has(f)))];
  const families = [...faceWeights.keys()];
  material.faces = families.map((family) => {
    const ws = [...faceWeights.get(family)!].sort((a, b) => Number(a.weight) - Number(b.weight) || a.style.localeCompare(b.style));
    const slug = family.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'face';
    const ft = doc.fontTable.get(family);
    return {
      family: { value: family, from: 'read' },
      standIn: { value: false, from: 'read' },
      class: classFromWord(ft?.family, ft?.pitch),
      weights: ws.map((w) => ({
        weight: { value: w.weight, from: 'read' }, style: { value: w.style, from: 'read' },
        file: { value: `fonts/${slug}-${w.weight}${w.style === 'italic' ? '-italic' : ''}.woff2`, from: 'read' },
      })),
    };
  });
  const majorName = isFamilyName(doc.theme.major) ? doc.theme.major : (isFamilyName(doc.theme.minor) ? doc.theme.minor : 'sans-serif');
  const minorName = isFamilyName(doc.theme.minor) ? doc.theme.minor : majorName;
  // The stacks name their Chinese face: the heading face for display and figures, the text face for body and prose.
  // A Chinese face with no file is drawn by the system's face of the same class: a serif for a serif, a sans for a sans.
  const hanTail = (face: string): string => {
    const cls = inferFaceClass(face) === 'serif' ? 'serif' : 'sans';
    const sys = cls === 'serif' ? ['Songti SC', 'Noto Serif CJK SC', 'SimSun'] : ['PingFang SC', 'Noto Sans CJK SC', 'Microsoft YaHei'];
    return `,${quoteFamily(face)},${sys.map(quoteFamily).join(',')},system-ui,${cls === 'serif' ? 'serif' : 'sans-serif'}`;
  };
  const majorHan = eaMajor || eaMinor || 'Noto Sans SC';
  const minorHan = eaMinor || eaMajor || 'Noto Sans SC';
  const monoFamily = [...directFonts].find((f) => /mono/i.test(f)) ?? null;
  material.stacks = {
    sans: { value: quoteFamily(minorName) + hanTail(minorHan), from: 'read' },
    display: { value: quoteFamily(majorName) + hanTail(majorHan), from: 'read' },
    figure: { value: quoteFamily(majorName) + hanTail(majorHan), from: 'read' },
    doc: { value: quoteFamily(minorName) + hanTail(minorHan), from: 'read' },
    mono: monoFamily ? { value: quoteFamily(monoFamily) + ',ui-monospace,monospace', from: 'read' } : JSON.parse(JSON.stringify(general.material.stacks.mono)) as Value<string>,
  };

  // Page setup: the four margins divided by the page width.
  const body = child(doc.xml('word/document.xml'), 'body')!;
  const sectPr = child(body, 'sectPr') ?? descendants(body, 'sectPr').slice(-1)[0];
  const pgMar = sectPr ? child(sectPr, 'pgMar') : undefined;
  const pgSz = sectPr ? child(sectPr, 'pgSz') : undefined;
  const num = (n: XmlNode | undefined, name: string, fallback: number): number => {
    const v = Number(attr(n, name) ?? fallback);
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  const pageW = num(pgSz, 'w', 11906), pageH = num(pgSz, 'h', 16838);
  const mL = num(pgMar, 'left', 1417), mR = num(pgMar, 'right', 1417), mT = num(pgMar, 'top', 1701), mB = num(pgMar, 'bottom', 1587);
  const ratioL = mL / pageW, ratioR = mR / pageW, ratioT = mT / pageW, ratioB = mB / pageW;
  const insetL = nearest8(ratioL * CANVAS_W), insetR = nearest8(ratioR * CANVAS_W);
  const marginMeasure = {
    margin_left: ratioL, margin_right: ratioR, margin_top: ratioT, margin_bottom: ratioB,
    page_width_twips: pageW, page_height_twips: pageH, inset_left_px: insetL, inset_right_px: insetR,
  };

  // Named styles: the title style and the top heading style.
  const titleStyle = [...doc.styles.values()].find((s) => s.name.toLowerCase() === 'title' || s.id.toLowerCase() === 'title') ?? null;
  const headingStyle = [...doc.styles.values()]
    .filter((s) => s.type === 'paragraph' && child(child(s.node, 'pPr') ?? undefined, 'outlineLvl') && attr(child(child(s.node, 'pPr') ?? undefined, 'outlineLvl')!, 'val') === '0')[0]
    ?? [...doc.styles.values()].find((s) => /^heading 1$/i.test(s.name)) ?? null;
  const charStyle = titleStyle ?? headingStyle;
  const headingId = headingStyle?.id ?? charStyle?.id ?? 'Normal';
  const titleInfo = doc.runInfo(charStyle?.id ?? 'Normal');
  const headingInfo = doc.runInfo(headingId);
  const normalInfo = doc.runInfo('Normal');
  const border = titleStyle ? doc.borderOf(titleStyle.id) : null;
  const ruleBorder = border ?? (headingStyle ? doc.borderOf(headingStyle.id) : null);

  // The cover region of the document: paragraphs and the first table before the first heading.
  const paraText = (p: XmlNode): string => descendants(p, 't').map(nodeText).join('');
  const paraStyleId = (p: XmlNode): string => {
    const pPr = child(p, 'pPr');
    return attr(pPr ? child(pPr, 'pStyle') : undefined, 'val') ?? 'Normal';
  };
  const isHeading = (id: string): boolean => {
    const st = doc.styles.get(id);
    if (!st) return false;
    if (/^heading\s+[1-9]$/i.test(st.name)) return true;
    const pPr = child(st.node, 'pPr');
    return Boolean(pPr && child(pPr, 'outlineLvl'));
  };
  const coverParas: { node: XmlNode; styleId: string; text: string }[] = [];
  let coverTable: XmlNode | undefined;
  for (const node of body.children) {
    const tag = node.tag.replace(/^.*:/, '');
    if (tag === 'sectPr') break;
    if (tag === 'p') {
      const styleId = paraStyleId(node);
      if (isHeading(styleId)) break;
      coverParas.push({ node, styleId, text: paraText(node) });
    } else if (tag === 'tbl' && !coverTable) coverTable = node;
  }
  const titleParaIdx = coverParas.findIndex((p) => p.styleId === titleStyle?.id || /^title$/i.test(doc.styles.get(p.styleId)?.name ?? ''));
  const labelPara = (titleParaIdx > 0 ? coverParas.slice(0, titleParaIdx) : coverParas.slice(0, Math.max(0, titleParaIdx))).reverse().find((p) => p.text.trim());
  let coverLabelAbove: FrameKind['labelAbove'];
  if (labelPara) {
    const r = descendant(labelPara.node, 'r');
    const rPr = r ? child(r, 'rPr') : undefined;
    const info = doc.runInfo(labelPara.styleId, rPr);
    if (info.colour) {
      const size = info.sizePt && info.sizePt > 0 ? info.sizePt : 10;
      const em = Number(((info.trackingPt ?? 0) / size).toFixed(3));
      const letters = [...labelPara.text].filter((c) => /\p{L}/u.test(c)).join('');
      const textCaps = letters.length > 0 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
      const lf = info.face;
      const lfRole = lf && monoFamily && lf === monoFamily ? 'mono' : (lf && titleInfo.face && lf === titleInfo.face ? 'display' : 'sans');
      coverLabelAbove = {
        color: { value: refOf(info.colour), from: 'read', measure: { hex: info.colour, style: labelPara.styleId } },
        caps: { value: info.caps || textCaps, from: 'read', measure: { style: labelPara.styleId, size_pt: size } },
        tracking: { value: `${em}em`, from: 'read', measure: { em, tracking_pt: info.trackingPt ?? 0, size_pt: size, style: labelPara.styleId } },
        face: { value: lfRole, from: 'read', measure: { face: lf ?? '', style: labelPara.styleId } },
      };
    }
  }
  let coverRule: { side: string; colour: string; pt: number; styleId: string } | null = null;
  for (const p of coverParas) {
    const b = doc.paragraphBorder(p.styleId, child(p.node, 'pPr'));
    if (b) { coverRule = b; break; }
  }
  // A shaded table on the cover page becomes one panel: its fill, label colour and value colour are read.
  let coverPanel: { fill: string; label: string; value: string; rows: number; widthTwips: number } | null = null;
  if (coverTable) {
    const rows = kids(coverTable, 'tr');
    let fill: string | null = null, label: string | null = null, value: string | null = null;
    for (const row of rows) for (const tc of kids(row, 'tc')) {
      const tcPr = child(tc, 'tcPr');
      const shd = tcPr ? child(tcPr, 'shd') : undefined;
      if (!fill && shd) {
        const tf = attr(shd, 'themeFill');
        if (tf && THEME_COLOR[tf] && doc.theme.slots[THEME_COLOR[tf]!]) fill = doc.theme.slots[THEME_COLOR[tf]!]!;
        else { const raw = attr(shd, 'fill'); if (raw && /^[0-9a-fA-F]{6}$/.test(raw)) fill = '#' + raw.toUpperCase(); }
      }
      const p = child(tc, 'p');
      if (p) {
        const styleId = paraStyleId(p);
        const r = descendant(tc, 'r');
        const info = doc.runInfo(styleId, r ? child(r, 'rPr') : undefined);
        if (info.colour) {
          if (!label) label = info.colour;
          else if (!value) value = info.colour;
        }
      }
    }
    const tblPr = child(coverTable, 'tblPr');
    const tblW = tblPr ? child(tblPr, 'tblW') : undefined;
    let widthTwips = Number(attr(tblW, 'w') ?? 0) || 0;
    if (!widthTwips && rows[0]) {
      for (const tc of kids(rows[0]!, 'tc')) {
        const tcPr = child(tc, 'tcPr');
        const tcW = tcPr ? child(tcPr, 'tcW') : undefined;
        widthTwips += Number(attr(tcW, 'w') ?? 0) || 0;
      }
    }
    if (fill && rows.length) coverPanel = { fill, label: label ?? fill, value: value ?? label ?? '#FFFFFF', rows: rows.length, widthTwips };
  }

  // Header and footer parts from the section references.
  const rels = doc.rels('word/document.xml');
  const refsOf = (name: string): { type: string; part: string }[] => {
    const out: { type: string; part: string }[] = [];
    if (!sectPr) return out;
    for (const ref of descendants(sectPr, name)) {
      const rid = attr(ref, 'id');
      const type = attr(ref, 'type') ?? 'default';
      const rel = rid ? rels[rid] : undefined;
      if (rel && doc.names.includes(rel.target)) out.push({ type, part: rel.target });
    }
    return out;
  };
  const headers = refsOf('headerReference');
  const footers = refsOf('footerReference');
  const pick = (list: { type: string; part: string }[], type: string): string | null =>
    list.find((r) => r.type === type)?.part ?? list[0]?.part ?? null;
  const headerPart = pick(headers, 'default');
  const footerPart = pick(footers, 'default') ?? pick(footers, 'first');
  const headerParas = headerPart ? doc.paragraphs(doc.xml(headerPart)) : [];
  const footerParas = footerPart ? doc.paragraphs(doc.xml(footerPart)) : [];
  const cleanText = (s: string): string => s.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim();
  const headerWords = headerParas.map((p) => cleanText(p.text)).filter(Boolean).join(' | ');
  const footerLines = footerParas.map((p) => cleanText(p.text)).filter(Boolean);
  const labelSource = footerParas.map((p) => p.text.split('\t')[0]!.trim()).find(Boolean) ?? cleanText(footerParas[0]?.text ?? '');
  const labelText = labelSource || (headerWords ? headerWords.split(' | ')[0]! : '');
  const footerStyle = footerParas[0]?.styleId ?? 'Normal';
  const footerColourRun = footerParas[0]?.runs.find((r) => r.text.trim());
  const footerInfo = footerColourRun ? doc.runInfo(footerColourRun.styleId, footerColourRun.rPr) : doc.runInfo(footerStyle);

  // The page number sits on the side where the footer puts it.
  let pageSide: 'left' | 'right' = 'right';
  for (const p of footerParas) {
    let seenTab = false, seenPage = false;
    const walk = (node: XmlNode): void => {
      for (const c of node.children) {
        const local = c.tag.replace(/^.*:/, '');
        if (local === 'tab') seenTab = true;
        else if (local === 'instrText' && /PAGE\b/i.test(nodeText(c))) { if (!seenPage) pageSide = seenTab ? 'right' : 'left'; seenPage = true; }
        else if (local === 'fldSimple' && /PAGE\b/i.test(attr(c, 'instr') ?? '')) { if (!seenPage) pageSide = seenTab ? 'right' : 'left'; seenPage = true; }
        else walk(c);
      }
    };
    walk(p.node);
    if (seenPage) break;
  }

  // Logo: a picture in the header, footer or on page 1.
  const headerPics = headerPart ? doc.pictures(headerPart) : [];
  const footerPics = footerPart ? doc.pictures(footerPart) : [];
  const bodyPics = doc.pictures('word/document.xml');
  const firstHeading = descendants(body, 'p').find((p) => /heading/i.test(attr(child(child(p, 'pPr') ?? undefined, 'pStyle') ?? undefined, 'val') ?? ''));
  const coverPics = firstHeading ? [] : bodyPics.slice(0, 3);
  const logoPic = headerPics[0] ?? coverPics[0] ?? footerPics[0] ?? null;
  let logoCorner = 'left top';
  let logoSource = 'header';
  let logoExt = '';
  if (logoPic) {
    const side = (logoPic.jc === 'right' || logoPic.jc === 'end') ? 'right' : 'left';
    const vertical = headerPics[0] ? 'top' : coverPics[0] ? 'top' : 'bottom';
    logoCorner = `${side} ${vertical}`;
    logoSource = headerPics[0] ? 'header' : coverPics[0] ? 'page 1' : 'footer';
    const ext = path.extname(logoPic.part).toLowerCase();
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext) ? ext : '.png';
    logoExt = safeExt;
    const data = logoPic.bytes;
    if (safeExt === '.png' || safeExt === '.jpg' || safeExt === '.jpeg' || safeExt === '.webp') {
      pictures.set(`pictures/logo${safeExt}`, data);
      material.logos = {
        light: { value: { kind: 'img', file: `pictures/logo${safeExt}` }, from: 'read' },
        dark: { value: { kind: 'img', file: `pictures/logo${safeExt}` }, from: 'read' },
      };
    } else {
      notDrawn.push('a logo that is not a known image type was left out');
    }
  } else {
    material.logos = { light: { value: { kind: 'none' }, from: 'ours' }, dark: { value: { kind: 'none' }, from: 'ours' } };
  }
  if (logoPic && logoExt === '.png') {
    const issue = pngIssue(logoPic.bytes);
    if (issue) notDrawn.push(`a logo picture could not be sized (${issue}); its slot keeps the default width`);
  }

  // The data table with a table style, else the file's default table style, else any table: header fill, ink, banding and rules.
  const allTables = descendants(body, 'tbl');
  const styleIdOf = (t: XmlNode | undefined): string | null => attr(child(child(t, 'tblPr') ?? undefined, 'tblStyle') ?? undefined, 'val') ?? null;
  const styledTable = allTables.find((t) => { const id = styleIdOf(t); return Boolean(id && doc.styles.get(id)?.type === 'table'); });
  const defaultStyle = [...doc.styles.values()].find((st) => st.type === 'table' && ['1', 'true'].includes((attr(st.node, 'default') ?? '').toLowerCase()));
  const firstTable = styledTable ?? allTables[0];
  const tblStyleId = styledTable ? styleIdOf(styledTable) : null;
  const tblStyle = tblStyleId ? doc.styles.get(tblStyleId) : (styledTable ? undefined : defaultStyle);
  let tableFound = Boolean(allTables.length || tblStyle);
  let tableVertical = false;
  let tableForm: 'rules' | 'fill' | 'grid' | 'zebra' = 'rules';
  let tableHead: { color: Value<string>; ground: Value<string>; rule: Value<string>; weight: Value<number> } | null = null;
  let tableBand: string | null = null;
  let tableBold = false;
  const hexOfShd = (shd: XmlNode | undefined): string | null => {
    const raw = shd ? attr(shd, 'fill') ?? '' : '';
    if (!/^[0-9a-fA-F]{6}$/.test(raw)) return null;
    const tf = attr(shd!, 'themeFill');
    return tf && THEME_COLOR[tf] ? (doc.theme.slots[THEME_COLOR[tf]!] ?? '#' + raw.toUpperCase()) : '#' + raw.toUpperCase();
  };
  let fill: string | null = null, ink: string | null = null;
  if (tblStyle) {
    const firstRow = kids(tblStyle.node, 'tblStylePr').find((x) => attr(x, 'type') === 'firstRow');
    const band = kids(tblStyle.node, 'tblStylePr').find((x) => attr(x, 'type') === 'band2Horz');
    const tcPr = firstRow ? child(firstRow, 'tcPr') : undefined;
    fill = hexOfShd(tcPr ? child(tcPr, 'shd') : undefined);
    const rPr = firstRow ? child(firstRow, 'rPr') : undefined;
    ink = rPr ? doc.colourOf(rPr) ?? doc.runInfo('Normal', rPr).colour : null;
    tableBold = rPr ? doc.runInfo('Normal', rPr).weight === 700 : false;
    const bandShd = band && child(band, 'tcPr') ? child(child(band, 'tcPr')!, 'shd') : undefined;
    tableBand = hexOfShd(bandShd);
    const tblPr = child(tblStyle.node, 'tblPr');
    const bdr = tblPr ? child(tblPr, 'tblBorders') : undefined;
    const insideV = bdr ? child(bdr, 'insideV') : undefined;
    if (insideV && !/^(nil|none)$/i.test(attr(insideV, 'val') ?? '') && Number(attr(insideV, 'sz') ?? '0') > 0) tableVertical = true;
  } else if (firstTable) {
    const tr = child(firstTable, 'tr'), tc = tr ? child(tr, 'tc') : undefined;
    const tcPr = tc ? child(tc, 'tcPr') : undefined;
    fill = hexOfShd(tcPr ? child(tcPr, 'shd') : undefined);
    const run = tc ? descendants(tc, 'rPr')[0] : undefined;
    ink = run ? doc.runInfo('Normal', run).colour : null;
    tableBold = run ? doc.runInfo('Normal', run).weight === 700 : false;
  }
  if (tableFound) {
    if (tableVertical) tableForm = 'grid';
    else if (fill && tableBand) tableForm = 'zebra';
    else if (fill) tableForm = 'fill';
    if (fill || ink) tableHead = {
      color: { value: ink ? refOf(ink) : 'ink', from: 'read' },
      ground: { value: fill ? refOf(fill) : 'transparent', from: 'read' },
      rule: { value: fill ? refOf(fill) : 'transparent', from: 'read' },
      weight: { value: tableBold ? 700 : 400, from: 'read' },
    };
  }
  // Corners: rounded rectangles in their drawings; else filled panels, pictures or table cells are square.
  const drawingRoots = [body, ...['word/header1.xml', 'word/footer1.xml'].filter((n) => doc.names.includes(n)).map((n) => doc.xml(n))];
  const roundRects = drawingRoots.reduce((n, r) => n + descendants(r, 'prstGeom').filter((g) => attr(g, 'prst') === 'roundRect').length, 0);
  const drawPics = drawingRoots.reduce((n, r) => n + descendants(r, 'drawing').length + descendants(r, 'pict').length, 0) - (logoPic ? 1 : 0);
  const cornerEv = { rounded: roundRects, panels: allTables.length + (coverPanel ? 1 : 0), pictures: Math.max(0, drawPics), tables: allTables.length };

  const chosenS = (): Value<string> => ({ value: '', from: 'chosen' });
  const chosenN = (): Value<number> => ({ value: 0, from: 'chosen' });
  material.parts = {
    title: {
      color: titleInfo.colour ? { value: refOf(titleInfo.colour), from: 'read' as const } : { value: 'ink', from: 'ours' as const },
      face: { value: 'display', from: 'read' },
      weight: { value: titleInfo.weight, from: 'read' },
      align: { value: doc.paraInfo(charStyle?.id ?? 'Normal').jc === 'center' ? 'center' : 'left', from: 'read' },
      caps: { value: titleInfo.caps, from: 'read' },
      tracking: {
        value: `${((titleInfo.trackingPt ?? 0) / Math.max(1, titleInfo.sizePt ?? 10)).toFixed(3)}em`,
        from: 'read',
      },
    },
    label: {
      color: footerInfo.colour ? { value: refOf(footerInfo.colour), from: 'read' as const } : { value: 'quiet', from: 'ours' as const },
      face: { value: 'sans', from: 'read' },
      weight: { value: footerInfo.weight, from: 'read' },
    },
    keyCard: { ground: chosenS(), ink: chosenS(), rule: chosenS(), em: chosenS() },
    tableHead: tableHead ?? { color: chosenS(), ground: chosenS(), rule: chosenS(), weight: chosenN() },
    figureMain: { color: chosenS() },
    cornerFactor: cornerEv.rounded > 0 ? { value: 1, from: 'read', measure: { rounded_rectangles: cornerEv.rounded, tables: cornerEv.tables, pictures: cornerEv.pictures } } : (cornerEv.panels + cornerEv.pictures + cornerEv.tables > 0 ? { value: 0, from: 'read', measure: { rounded_rectangles: 0, tables: cornerEv.tables, pictures: cornerEv.pictures } } : chosenN()),
    figureFace: chosenS(),
    emphasis: { color: chosenS() },
    mark: { color: chosenS() },
  };
  material.forms = {
    table: tableFound ? { value: tableForm, from: 'read' as const } : { value: 'rules' as const, from: 'chosen' as const },
    numbers: { value: '' as 'rules', from: 'chosen' },
    sectionMark: { value: '' as 'bar', from: 'chosen' },
  };
  material.corners = JSON.parse(JSON.stringify(general.material.corners)) as MaterialJson['corners'];

  // Grounds and text pairs. A Word page has no slide background; its ground is the theme's Paper (lt1) colour, read from theme1.xml.
  const whiteGround: Value<string> = { value: 'white', from: 'read', measure: { slot: 'lt1', hex: doc.theme.slots['lt1'] ?? '#FFFFFF' } };
  const groundOfKind = (): Value<string> => ({ ...whiteGround });
  const pairOf = (colour: string | null): { color: Value<string>; ground: Value<string>; from: 'read' | 'ours' } => {
    if (colour) return { color: { value: refOf(colour), from: 'read' }, ground: groundOfKind(), from: 'read' };
    return { color: { value: 'ink', from: 'ours' }, ground: groundOfKind(), from: 'ours' };
  };
  const bodyStyleInfo = (() => {
    const bs = [...doc.styles.values()].find((s) => /^body text$/i.test(s.name)) ?? [...doc.styles.values()].find((s) => s.id === 'Normal');
    return bs ? doc.runInfo(bs.id) : normalInfo;
  })();
  const subtitleStyle = [...doc.styles.values()].find((s) => s.name.toLowerCase() === 'subtitle');
  const subtitleInfo = subtitleStyle ? doc.runInfo(subtitleStyle.id) : bodyStyleInfo;
  const pairs = {
    content: { title: pairOf(headingInfo.colour), body: pairOf(bodyStyleInfo.colour), footer: pairOf(footerInfo.colour) },
    cover: { title: pairOf(titleInfo.colour), body: pairOf(subtitleInfo.colour), footer: pairOf(footerInfo.colour) },
    section: { title: pairOf(headingInfo.colour), body: pairOf(bodyStyleInfo.colour), footer: pairOf(footerInfo.colour) },
    dark: { title: pairOf(titleInfo.colour), body: pairOf(subtitleInfo.colour), footer: pairOf(footerInfo.colour) },
    closing: { title: pairOf(titleInfo.colour), body: pairOf(subtitleInfo.colour), footer: pairOf(footerInfo.colour) },
  };
  material.textPairs = pairs;

  // Frame kinds: boxes ours except the body box's measured inset; logo and rule from the file.
  const ruleShape = (kindName: KindName, k: FrameKind): FrameKind['shapes'][number] | null => {
    if (!ruleBorder || kindName !== 'content') return null;
    const px = Math.max(1, Math.min(4, Math.round(ruleBorder.pt * 96 / 72)));
    const y = Math.min(k.title.box[1] + k.title.box[3] + 8, k.body.box[1] - 8);
    const right = k.body.box[0] + k.body.box[2];
    const left = k.title.box[0];
    return {
      rect: { box: [left, Math.max(0, y), Math.max(1, right - left), px], from: 'measured', measure: { border_pt: ruleBorder.pt, border_px: px, style: ruleBorder.styleId } },
      fill: { value: refOf(ruleBorder.colour), from: 'read' },
    };
  };
  const alignOfStyle = (id: string | undefined): 'left' | 'center' => doc.paraInfo(id ?? 'Normal').jc === 'center' ? 'center' : 'left';
  const buildKind = (kindName: KindName): FrameKind => {
    const base = frameBase.kinds[kindName];
    const k: FrameKind = JSON.parse(JSON.stringify(base)) as FrameKind;
    k.ground = { value: 'white', from: 'read', measure: { slot: 'lt1', hex: doc.theme.slots['lt1'] ?? '#FFFFFF' } };
    k.dark = { value: false, from: 'ours' };
    const bodyBox: Box = [insetL, base.body.box[1], CANVAS_W - insetL - insetR, base.body.box[3]];
    const frameLeft = bodyBox[0], frameRight = frameLeft + bodyBox[2];
    // Our frame lines up inside their measured margin: title, body, logo, footer and rule share the same edges.
    const titleAlign = alignOfStyle(kindName === 'cover' || kindName === 'dark' ? (charStyle?.id ?? headingId) : headingId);
    k.title = { ...k.title, box: [frameLeft, base.title.box[1], bodyBox[2], base.title.box[3]], from: 'ours', align: { value: titleAlign, from: 'read' } };
    k.body = { box: bodyBox, from: 'measured', measure: marginMeasure };
    const slotH = 56, slotBaseW = 320;
    // On content pages the logo's slot is its visible picture at the slot's height, so the visible edge stands on the frame's right edge.
    const vis = kindName === 'content' && logoPic && logoExt ? visibleLogoSlot(logoPic.bytes, logoExt, slotH) : null;
    const slotW = vis ? vis.width : slotBaseW;
    // On content pages the logo stands at the right end of the title line, so the title starts at the frame's left edge.
    const alignedLogo: Box = kindName === 'content'
      ? [frameRight - slotW, k.title.box[1], slotW, slotH]
      : logoCorner.endsWith('right')
        ? [frameRight - slotBaseW, logoCorner.includes('bottom') ? CANVAS_H - 54 - slotH : 54, slotBaseW, slotH]
        : [frameLeft, logoCorner.includes('bottom') ? CANVAS_H - 54 - slotH : 54, slotBaseW, slotH];
    const logoMeasure: Record<string, number | string> = kindName === 'content'
      ? { corner: logoCorner, source: logoSource, place: 'right end of the title line', ...(vis ? { slot_height_px: slotH, image_width_px: vis.box.imgW, image_height_px: vis.box.imgH, visible_left_px: vis.box.left, visible_top_px: vis.box.top, visible_right_px: vis.box.right, visible_bottom_px: vis.box.bottom } : {}) }
      : { corner: logoCorner, source: logoSource };
    k.logos = logoPic && material.logos.light.value.kind === 'img'
      ? [{ box: alignedLogo, from: 'measured', measure: logoMeasure }]
      : [];
    const labelBox: Box = [frameLeft, base.label.box[1], Math.min(base.label.box[2], bodyBox[2]), base.label.box[3]];
    let sourceBox: Box = [frameLeft, base.source.box[1], bodyBox[2], base.source.box[3]];
    if (labelText) {
      const overlap = !(sourceBox[0] + sourceBox[2] <= labelBox[0] || labelBox[0] + labelBox[2] <= sourceBox[0]);
      if (overlap) {
        const above: Box = [bodyBox[0], Math.max(bodyBox[1] + bodyBox[3] + 4, labelBox[1] - 28), bodyBox[2], 24];
        sourceBox = above[1] + above[3] <= labelBox[1] ? above : [bodyBox[0], labelBox[1], Math.max(80, labelBox[0] - bodyBox[0] - 16), labelBox[3]];
      }
    }
    const fjc = footerParas.find((p) => p.text.trim())?.jc ?? 'left';
    const footerAlign: 'left' | 'center' | 'right' = /^(center|ctr)$/i.test(fjc) ? 'center' : /^(right|end)$/i.test(fjc) ? 'right' : 'left';
    k.label = { box: labelBox, text: { value: labelText, from: labelText ? 'read' : 'ours' }, from: 'ours', align: { value: footerAlign, from: 'read' } };
    k.page = {
      box: pageSide === 'left' ? [frameLeft, base.page.box[1], base.page.box[2], base.page.box[3]] : [frameRight - base.page.box[2], base.page.box[1], base.page.box[2], base.page.box[3]],
      from: 'measured', measure: { side: pageSide },
    };
    k.source = { box: sourceBox, from: 'ours' };
    k.pictures = [];
    const shapes: FrameKind['shapes'] = [];
    if (kindName === 'cover') {
      if (coverLabelAbove) {
        k.labelAbove = JSON.parse(JSON.stringify(coverLabelAbove)) as FrameKind['labelAbove'];
        k.fixed = [...(k.fixed ?? []), { box: { box: [0, 0, 1, 1], from: 'read' }, text: { value: '', from: 'ours' }, color: JSON.parse(JSON.stringify(coverLabelAbove.color)) as Value<string> }];
      }
      if (coverRule) {
        const px = Math.max(1, Math.min(4, Math.round(coverRule.pt * 96 / 72)));
        shapes.push({
          rect: { box: [bodyBox[0], Math.max(0, k.title.box[1] - px), bodyBox[2], px], from: 'read', measure: { border_pt: coverRule.pt, border_px: px, side: coverRule.side, style: coverRule.styleId, kind: 'word-rule' } },
          fill: { value: refOf(coverRule.colour), from: 'read' },
        });
      }
      if (coverPanel) {
        const panelH = 148;
        const panelTop = Math.max(bodyBox[1], k.label.box[1] - 48 - panelH);
        const pbox: Box = [bodyBox[0], panelTop, bodyBox[2], panelH];
        const boxVal = { box: pbox, from: 'measured' as const, measure: { table_rows: coverPanel.rows, table_width_twips: coverPanel.widthTwips, place: 'bottom of cover above footer' } };
        const fillVal = { value: refOf(coverPanel.fill), from: 'read' as const, measure: { hex: coverPanel.fill } };
        k.panel = {
          box: boxVal,
          fill: fillVal,
          label: { value: refOf(coverPanel.label), from: 'read', measure: { hex: coverPanel.label } },
          value: { value: refOf(coverPanel.value), from: 'read', measure: { hex: coverPanel.value } },
        };
        shapes.push({ rect: { box: pbox, from: 'measured', measure: boxVal.measure }, fill: { ...fillVal } });
      }
    } else {
      const shape = ruleShape(kindName, k);
      if (shape) shapes.push(shape);
    }
    k.shapes = shapes;
    if (!(kindName === 'cover' && coverLabelAbove)) delete k.fixed;
    return k;
  };
  const kinds = Object.fromEntries(KIND_NAMES.map((k) => [k, buildKind(k)])) as FrameJson['kinds'];
  // No closing page in a Word file: the closing is the cover's frame (logo, rule and footer words) without its facts and chapter line.
  const closingDoc = JSON.parse(JSON.stringify(kinds.cover)) as FrameKind;
  const docPanelBox = kinds.cover.panel?.box.box;
  delete closingDoc.panel;
  delete closingDoc.labelAbove;
  // The closing keeps the cover's rule, logo and footer words; its panel and label above the title are left out.
  closingDoc.shapes = closingDoc.shapes.filter((sh) => !(sh.rect.measure?.place === 'bottom of cover above footer' || (docPanelBox && sh.rect.box.every((v, i) => v === docPanelBox[i]))));
  placeDerivedClosingRule(closingDoc);
  kinds.closing = closingDoc;

  // Styles and header/footer lines, for the summary.
  for (const name of doc.names) {
    if (/^word\/(header|footer)\d+\.xml$/.test(name) && !['header1', 'footer1'].includes(path.basename(name, '.xml'))) { /* all read through refs */ }
  }
  if (doc.names.some((n) => /^word\/fonts\//.test(n))) notDrawn.push('an embedded font file is not extracted');
  const not_drawn = [...new Set(notDrawn)].sort();
  const frame: FrameJson = { canvas: [CANVAS_W, CANVAS_H], kinds, not_drawn };
  material.shell = deriveShell(material, frame);
  const id = slugName(file);
  const look: LookJson = {
    source: {
      id, name: titleCase(id), learnedFrom: { name: path.basename(file), sha256: sha256(bytes) },
      materialOnly: false, frameHash: null, fingerprint: {}, sealed: { by: '', at: '' },
    },
    frame, material, house: [],
  };
  const sections = docxStructure(doc, body);
  if (sections) look.structure = { document: sections };

  const summary: string[] = [];
  summary.push(`Theme: ${doc.theme.name || '(none)'} · colour scheme ${doc.theme.colourScheme || '(none)'}`);
  for (const [slot, hex] of Object.entries(doc.theme.slots)) summary.push(`  colour ${slot}: ${hex} (${refName(hex) ?? 'not a named role'})`);
  for (const c of doc.theme.custom) summary.push(`  colour ${c.name}: ${c.hex} (${refName(c.hex) ?? 'not a named role'})`);
  summary.push(`Styles:`);
  for (const row of styleRows) {
    const i = row.info;
    summary.push(`  ${row.name}: face ${i.face ?? '(theme)'}, size ${i.sizePt ?? '?'} pt, colour ${i.colour ?? '(none)'} (${i.colour ? refName(i.colour) ?? 'not a named role' : 'none'}), weight ${i.weight}, caps ${i.caps ? 'yes' : 'no'}, tracking ${i.trackingPt ?? 0} pt`);
  }
  summary.push(`Page: ${pageW} x ${pageH} twips; margins left ${mL}, right ${mR}, top ${mT}, bottom ${mB} twips (${(ratioL * 100).toFixed(1)}% / ${(ratioR * 100).toFixed(1)}% of the page width); body inset ${insetL} px / ${insetR} px`);
  if (ruleBorder) summary.push(`Title rule: bottom border under style ${ruleBorder.styleId}: ${ruleBorder.colour} (${refName(ruleBorder.colour) ?? 'not a named role'}), ${ruleBorder.pt} pt`);
  else summary.push('Title rule: no bottom border under the title style');
  summary.push(`Title style: align ${doc.paraInfo(charStyle?.id ?? 'Normal').jc}, weight ${titleInfo.weight}, caps ${titleInfo.caps ? 'yes' : 'no'}, tracking ${titleInfo.trackingPt ?? 0} pt`);
  summary.push(`Header words: ${headerWords || '(none)'}`);
  summary.push(`Footer words: ${footerLines.join(' / ') || '(none)'}`);
  summary.push(`Logo: ${logoPic ? `${logoCorner} (${logoSource})` : '(none)'}`);
  summary.push(`Page number side: ${pageSide}`);
  summary.push(`Faces: ${families.map((f) => `${f} (${faceWeights.get(f)!.map((w) => w.weight + (w.style === 'italic' ? ' italic' : '')).join(', ')})`).join('; ') || '(none)'}`);
  summary.push(`Not drawn: ${not_drawn.length ? not_drawn.join('; ') : 'none'}`);
  const notes = [...notesFor(material), ...softNotes, 'closing: no closing page in the file, so the closing page is the cover\'s frame without its facts and chapter line.',
    ...systemFaces.map((face) => `Chinese face ${face}: no font file; the system's Chinese face draws it. Keep it in the stacks and out of material.faces; to embed their file: --font "${face}=<file>@400"`) ];
  return { look, pictures, summary, notes, slideCount: 0 };
}

