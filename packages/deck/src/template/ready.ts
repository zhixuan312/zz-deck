// The finishing pass of `template read`: package stand-ins for faces with no file, and every chosen value
// filled by our rules with a page of theirs where its colour or form can be seen.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { PAYLOAD } from '../config.ts';
import { STAND_INS, inferFaceClass, type StandIn } from './standins.ts';
import type { Face, FaceClass, KindName, LookJson, MaterialJson, Value } from './types.ts';

export interface ReadyResult {
  standIns: { their: string; drawn: string; weights: string[] }[];
}

function lum(hex: string): number {
  const h = hex.slice(1, 7);
  const a = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * a[0]! + 0.7152 * a[1]! + 0.0722 * a[2]!;
}
function contrast(a: string, b: string): number {
  const la = lum(a), lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
function resolve(m: MaterialJson, v: string | undefined | null): string | null {
  if (!v) return null;
  if (v.startsWith('#')) return /^#[0-9a-fA-F]{6}/.test(v) ? v.slice(0, 7).toUpperCase() : null;
  const c = m.colors[v];
  return c && typeof c.value === 'string' && /^#[0-9a-fA-F]{6}/.test(c.value) ? c.value.slice(0, 7).toUpperCase() : null;
}
// Page pictures are PNGs from the browser; decode once per page and ask whether a colour is drawn there.
interface PngImage { w: number; h: number; bpp: number; data: Buffer }
function decodePng(buf: Buffer): PngImage {
  let pos = 8, w = 0, h = 0, depth = 0, ct = 0;
  const idat: Buffer[] = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]!; ct = data[9]!; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (depth !== 8 || ![0, 2, 6].includes(ct)) return { w: 0, h: 0, bpp: 0, data: Buffer.alloc(0) };
  const bpp = ct === 2 ? 3 : ct === 6 ? 4 : 1, stride = w * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat)), out = Buffer.alloc(stride * h);
  let p = 0, prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[p++]!; const line = Buffer.from(raw.subarray(p, p + stride)); p += stride;
    if (f === 1) for (let x = bpp; x < stride; x++) line[x] = (line[x]! + line[x - bpp]!) & 255;
    else if (f === 2) for (let x = 0; x < stride; x++) line[x] = (line[x]! + prev[x]!) & 255;
    else if (f === 3) for (let x = 0; x < stride; x++) line[x] = (line[x]! + (((x >= bpp ? line[x - bpp]! : 0) + prev[x]!) >> 1)) & 255;
    else if (f === 4) for (let x = 0; x < stride; x++) { const a = x >= bpp ? line[x - bpp]! : 0, b = prev[x]!, c = x >= bpp ? prev[x - bpp]! : 0; const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); line[x] = (line[x]! + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255; }
    line.copy(out, y * stride); prev = line;
  }
  return { w, h, bpp, data: out };
}

export function completeLook(look: LookJson, pictures: Map<string, Buffer>, pageBuffers: Map<string, Buffer>, pageKinds?: (KindName | null)[]): ReadyResult {
  const m = look.material;
  const pages = [...pageBuffers.keys()].sort((a, b) => (Number(/(\d+)/.exec(a)?.[1] ?? 0) - Number(/(\d+)/.exec(b)?.[1] ?? 0)) || a.localeCompare(b));
  const pageNo = (p: string): number => Number(/(\d+)/.exec(p)?.[1] ?? 0);

  // 1. Stand-in faces: a face with no file in the look takes the package stand-in of its class.
  const standIns: ReadyResult['standIns'] = [];
  const standInsByFace = new Map<Face, StandIn>();
  const stackEdits: { from: string; to: string }[] = [];
  const copyAsset = (srcRel: string, targetRel: string): void => {
    if (!pictures.has(targetRel)) pictures.set(targetRel, fs.readFileSync(path.join(PAYLOAD, srcRel)));
  };
  const fileInPictures = (w: { file?: Value<string> }): boolean => Boolean(w.file?.value && pictures.has(w.file.value));
  for (const face of m.faces ?? []) {
    const missing = (face.weights ?? []).filter((w) => !fileInPictures(w));
    if (!missing.length) continue;
    const provided = (face.weights ?? []).filter((w) => fileInPictures(w));
    if (provided.length) {
      // A font file was given for one weight of the face: the face keeps its name and the other weights take the nearest file.
      for (const w of missing) {
        const nearest = [...provided].sort((a, b) => Math.abs(Number(a.weight.value) - Number(w.weight.value)) - Math.abs(Number(b.weight.value) - Number(w.weight.value)))[0]!;
        w.file = { value: nearest.file.value, from: nearest.file.from };
        if (nearest.licence) w.licence = { value: nearest.licence.value, from: nearest.licence.from };
      }
      continue;
    }
    const original = face.standsFor?.value ?? face.family.value;
    const readCls = face.class?.value;
    const cls: FaceClass = face.class && face.class.from !== 'ours' && readCls && readCls in STAND_INS ? readCls : (inferFaceClass(original) ?? (readCls && readCls in STAND_INS ? readCls : 'sans'));
    const si = STAND_INS[cls];
    copyAsset(si.sourceFile, si.file);
    copyAsset(si.sourceLicence, si.licence);
    face.class = { ...(face.class ?? {}), value: cls, from: face.class && face.class.from !== 'ours' ? face.class.from : 'ours' };
    face.family = { value: si.family, from: 'ours' };
    face.standIn = { value: true, from: face.standIn?.from ?? 'ours' };
    face.standsFor = { value: original, from: face.standsFor?.from ?? 'read' };
    for (const w of face.weights ?? []) {
      w.file = { value: si.file, from: 'ours' };
      w.licence = { value: si.licence, from: 'ours' };
    }
    standInsByFace.set(face, si);
    stackEdits.push({ from: original, to: si.family });
  }
  for (const face of m.faces ?? []) {
    if (face.standIn?.value === true && face.standsFor?.value) {
      const their = face.standsFor.value;
      if (!standIns.some((s) => s.their === their)) {
        const ws = [...new Set((face.weights ?? []).map((w) => w.weight.value))].sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
        standIns.push({ their, drawn: face.family.value, weights: ws });
      }
    }
  }
  const plainName = (x: string): string => x.trim().replace(/^["']|["']$/g, '').toLowerCase();
  for (const st of Object.values(m.stacks ?? {})) {
    if (!st || typeof st.value !== 'string') continue;
    for (const edit of stackEdits) {
      const from = plainName(edit.from), to = edit.to;
      if (!from || from === plainName(to)) continue;
      st.value = st.value.split(',').map((part) => plainName(part) === from ? (/^[A-Za-z][\w-]*$/.test(to) ? to : `"${to.replace(/"/g, '')}"`) : part.trim()).join(',');
    }
  }
  // A look receives only the stand-in files its faces use.
  {
    const referenced = new Set<string>();
    for (const face of m.faces ?? []) for (const w of face.weights ?? []) {
      if (w.file?.value) referenced.add(w.file.value);
      if (w.licence?.value) referenced.add(w.licence.value);
    }
    for (const key of [...pictures.keys()]) if (key.startsWith('fonts/') && !referenced.has(key)) pictures.delete(key);
  }

  // 2. PNG pages: which page of theirs draws a given colour.
  const decoded = new Map<string, PngImage | null>();
  const imageOf = (page: string): PngImage | null => {
    if (decoded.has(page)) return decoded.get(page) ?? null;
    const buf = pageBuffers.get(page);
    let img: PngImage | null = null;
    try { img = buf ? decodePng(buf) : null; } catch { img = null; }
    decoded.set(page, img);
    return img;
  };
  const scanned = new Map<string, string | null>();
  const pageHasColour = (page: string, hex: string): boolean => {
    const img = imageOf(page);
    if (!img || !img.bpp) return false;
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    const d = img.data, bpp = img.bpp, tol = 5;
    for (let i = 0; i < d.length; i += bpp) {
      if (bpp === 4 && d[i + 3] === 0) continue;
      if (bpp === 1) { if (Math.abs(d[i]! - r) <= tol && Math.abs(d[i]! - g) <= tol && Math.abs(d[i]! - b) <= tol) return true; continue; }
      if (Math.abs(d[i]! - r) <= tol && Math.abs(d[i + 1]! - g) <= tol && Math.abs(d[i + 2]! - b) <= tol) return true;
    }
    return false;
  };
  const measuredPageByHex = new Map<string, string>();
  for (const ent of Object.values(m.colors ?? {})) {
    const hex = typeof ent?.value === 'string' && /^#[0-9a-fA-F]{6}/.test(ent.value) ? ent.value.slice(0, 7).toUpperCase() : null;
    if (!hex || !ent?.measure || typeof ent.measure !== 'object' || !('pages' in ent.measure)) continue;
    const first = String(ent.measure.pages).split(',')[0]?.trim();
    const name = first ? `page-${first}.png` : '';
    if (name && pages.includes(name) && !measuredPageByHex.has(hex)) measuredPageByHex.set(hex, name);
  }
  const panelKinds = new Map<number, KindName>();
  for (const p of look.frame?.slides?.panels ?? []) if (!panelKinds.has(p.page) || p.kind === 'content') panelKinds.set(p.page, p.kind);
  const slidePageNames = new Set((look.frame?.slides?.pages ?? []).map((n) => `page-${n}.png`));
  const contentPage = pages.find((p) => panelKinds.get(pageNo(p)) === 'content')
    ?? pages.find((_p, i) => pageKinds?.[i] === 'content')
    ?? pages.find((p) => slidePageNames.has(p))
    ?? pages[1] ?? pages[0] ?? 'page-1.png';
  const sectionPage = pages.find((p) => pageKinds?.[pageNo(p) - 1] === 'section')
    ?? pages.find((_p, i) => pageKinds?.[i] === 'section')
    ?? pages.find((p) => panelKinds.get(pageNo(p)) === 'section')
    ?? contentPage;
  const pageOfColour = (hexIn: string | null, fallback = contentPage): string => {
    const hex = hexIn ? hexIn.slice(0, 7).toUpperCase() : null;
    if (!hex) return fallback;
    const measured = measuredPageByHex.get(hex);
    if (measured) return measured;
    if (scanned.has(hex)) return scanned.get(hex) ?? fallback;
    let found: string | null = null;
    for (const p of pages) if (pageHasColour(p, hex)) { found = p; break; }
    scanned.set(hex, found);
    return found ?? fallback;
  };
  const chosen = <T,>(value: T, page: string): Value<T> => ({ value, from: 'chosen', ...(pages.length ? { page: pages.includes(page) ? page : pages[0]! } : {}) });
  const pageOfRole = (role: string | null | undefined, fallback = contentPage): string => pageOfColour(role ? resolve(m, role) : null, fallback);

  // 3. Their palette and the chosen values, filled here with a page of theirs for each.
  const roles: Record<string, string> = {};
  for (const [name, v] of Object.entries(m.colors ?? {})) {
    if (!v || (v.from !== 'read' && v.from !== 'measured')) continue;
    if (typeof v.value === 'string' && /^#[0-9a-fA-F]{6}/.test(v.value)) roles[name] = v.value.slice(0, 7).toUpperCase();
  }
  const fillHexes = new Set<string>();
  const addFill = (name: string | undefined): void => { const h = resolve(m, name); if (h) fillHexes.add(h); };
  for (const k of Object.values(look.frame?.kinds ?? {})) {
    addFill(k.ground?.value);
    for (const s of k.shapes ?? []) addFill(s.fill?.value);
  }
  const readTableHead = m.parts?.tableHead?.ground;
  if (readTableHead && (readTableHead.from === 'read' || readTableHead.from === 'measured')) addFill(readTableHead.value);
  for (const [name, v] of Object.entries(m.colors ?? {})) {
    if (v && v.measure && typeof v.measure === 'object' && 'area_pt2' in v.measure) addFill(name);
  }
  const available = (preference: string[]): string[] => preference.filter((r) => r in roles);
  const fillAvailable = (preference: string[]): string[] => preference.filter((r) => r in roles && fillHexes.has(roles[r]!));
  const pickFirst = (ground: string, candidates: string[], min = 4.5): string | null => candidates.find((r) => contrast(roles[r]!, ground) >= min) ?? null;
  const grounds: string[] = [];
  for (const k of Object.values(look.frame?.kinds ?? {})) {
    if (k.dark?.value) continue;
    const g = resolve(m, k.ground.value);
    if (g) grounds.push(g);
  }
  const allKindGrounds = Object.values(look.frame?.kinds ?? {}).map((k) => resolve(m, k.ground.value)).filter((x): x is string => Boolean(x));
  const contentGround = resolve(m, look.frame?.kinds?.content?.ground?.value) ?? '#FFFFFF';
  const groundInkName = (() => {
    const inkH = roles.ink, lightH = roles['on-deep'];
    if (inkH && lightH) return contrast(inkH, contentGround) >= contrast(lightH, contentGround) ? 'ink' : 'on-deep';
    return inkH ? 'ink' : (lightH ? 'on-deep' : null);
  })();

  const p = m.parts;
  if (p.emphasis.color.from === 'chosen') {
    const cand = available(['accent', 'emphasis', 'deep', 'mid', 'ink', 'quiet', 'pale', 'mist', 'white', 'on-deep', 'focus', 'press', 'whisper']);
    const ok = cand.find((r) => grounds.every((g) => contrast(roles[r]!, g) >= 4.5));
    const pick = ok ?? [...cand].sort((a, b) => Math.min(...grounds.map((g) => contrast(roles[b]!, g))) - Math.min(...grounds.map((g) => contrast(roles[a]!, g))))[0];
    if (pick) p.emphasis.color = chosen(pick, pageOfRole(pick));
  }
  if (p.figureMain.color.from === 'chosen') {
    const onDeep = resolve(m, 'on-deep') || '#FFFFFF';
    const cand = available(['accent', 'emphasis', 'deep', 'ink', 'quiet', 'mid', 'pale', 'mist', 'white', 'on-deep', 'focus', 'press', 'whisper']);
    let pick = cand.find((r) => contrast(roles[r]!, onDeep) >= 4.5) ?? cand[0];
    if (!pick || contrast(roles[pick]!, contentGround) < 3 - 1e-9) {
      const alt = ['accent', 'emphasis'].find((r) => r in roles && contrast(roles[r]!, contentGround) >= 3 - 1e-9);
      if (alt) pick = alt;
      else if (groundInkName && roles[groundInkName] && contrast(roles[groundInkName]!, contentGround) >= 3 - 1e-9) pick = groundInkName;
      else pick = Object.keys(roles).sort((a, b) => contrast(roles[b]!, contentGround) - contrast(roles[a]!, contentGround))[0] ?? pick;
    }
    if (pick) p.figureMain.color = chosen(pick, pageOfRole(pick));
  }
  if (p.mark.color.from === 'chosen') {
    const em = p.emphasis.color.from === 'chosen' && p.emphasis.color.value in roles ? p.emphasis.color.value : null;
    const onDeep = resolve(m, 'on-deep') || '#FFFFFF';
    const cand = available(['accent', 'emphasis', 'deep', 'ink', 'quiet', 'mid', 'pale', 'mist', 'white', 'on-deep', 'focus', 'press', 'whisper']);
    const pick = em ?? cand.find((r) => contrast(roles[r]!, onDeep) >= 4.5);
    if (pick) p.mark.color = chosen(pick, pageOfRole(pick));
  }
  if (p.keyCard.ground.from === 'chosen' || p.keyCard.ink.from === 'chosen' || p.keyCard.em.from === 'chosen') {
    const emPref = available(['accent', 'emphasis', 'deep', 'mid', 'pale', 'mist', 'quiet', 'ink', 'white', 'on-deep', 'focus', 'press', 'whisper']);
    const fillNames = Object.keys(roles).filter((r) => fillHexes.has(roles[r]!));
    const groundPref = [...new Set([...fillAvailable(['ink', 'deep', 'quiet', 'accent', 'emphasis', 'mid', 'mist', 'pale', 'white', 'on-deep', 'focus', 'press', 'whisper', 'paper']), ...fillNames])];
    const titleInk = p.title?.color?.value;
    const cardInk = (g: string): string | null => {
      if (titleInk && titleInk in roles && contrast(roles[titleInk]!, roles[g]!) >= 4.5 - 1e-9) return titleInk;
      const hold = Object.keys(roles).filter((r) => contrast(roles[r]!, roles[g]!) >= 4.5 - 1e-9).sort((a, b) => contrast(roles[b]!, roles[g]!) - contrast(roles[a]!, roles[g]!));
      return hold[0] ?? null;
    };
    let groundName: string | null = p.keyCard.ground.value in roles ? p.keyCard.ground.value : null;
    if (groundName && p.keyCard.ground.from === 'chosen' && !fillHexes.has(roles[groundName]!)) groundName = null;
    let pickInk: string | null = null, pickEm: string | null = null;
    if (groundName) {
      pickInk = cardInk(groundName);
      pickEm = pickFirst(roles[groundName]!, emPref);
    }
    if (!groundName || !pickInk || !pickEm) {
      for (const g of groundPref) {
        const i = cardInk(g), e = pickFirst(roles[g]!, emPref);
        if (i && e) { groundName = g; pickInk = i; pickEm = e; break; }
      }
    }
    if (groundName) {
      if (p.keyCard.ground.from === 'chosen') p.keyCard.ground = chosen(groundName, pageOfRole(groundName));
      if (p.keyCard.ink.from === 'chosen' && pickInk) p.keyCard.ink = chosen(pickInk, pageOfRole(pickInk));
      if (p.keyCard.em.from === 'chosen' && pickEm) p.keyCard.em = chosen(pickEm, pageOfRole(pickEm));
      if (p.keyCard.rule.from === 'chosen') {
        const rule = available(['quiet', 'mid', 'mist', 'pale', 'deep', 'ink', 'white', 'on-deep', 'accent', 'emphasis', 'focus', 'press', 'whisper'])[0];
        if (rule) p.keyCard.rule = chosen(rule, pageOfRole(rule));
      }
    }
  }
  if (p.tableHead.color.from === 'chosen' || p.tableHead.ground.from === 'chosen' || p.tableHead.rule.from === 'chosen') {
    const colPref = available(['ink', 'quiet', 'accent', 'emphasis', 'deep', 'mid', 'mist', 'pale', 'white', 'on-deep', 'focus', 'press', 'whisper']);
    const fillNames = Object.keys(roles).filter((r) => fillHexes.has(roles[r]!));
    const groundPref = [...new Set([...fillAvailable(['white', 'paper', 'pale', 'mid', 'deep', 'accent', 'quiet', 'ink', 'mist', 'on-deep', 'focus', 'press', 'whisper']), ...fillNames])];
    let groundName: string | null = p.tableHead.ground.value in roles ? p.tableHead.ground.value : null;
    if (groundName && p.tableHead.ground.from === 'chosen' && !fillHexes.has(roles[groundName]!)) groundName = null;
    let groundHex = p.tableHead.ground.value === 'transparent' ? (resolve(m, look.frame?.kinds?.content?.ground?.value) || '#FFFFFF') : (resolve(m, p.tableHead.ground.value) || null);
    let pickCol = groundHex ? pickFirst(groundHex, colPref) : null;
    if (!pickCol) {
      for (const g of groundPref) {
        const c = pickFirst(roles[g]!, colPref);
        if (c) { groundName = g; groundHex = roles[g]!; pickCol = c; break; }
      }
    }
    if (pickCol) {
      if (p.tableHead.ground.from === 'chosen' && groundName) p.tableHead.ground = chosen(groundName, pageOfRole(groundName));
      if (p.tableHead.color.from === 'chosen') p.tableHead.color = chosen(pickCol, pageOfRole(pickCol));
      if (p.tableHead.rule.from === 'chosen') p.tableHead.rule = chosen(pickCol, pageOfRole(pickCol));
    }
  }
  if (p.title.color.from === 'chosen') {
    const cand = available(['ink', 'white', 'quiet', 'accent', 'emphasis', 'deep', 'mid', 'pale', 'mist', 'on-deep', 'focus', 'press', 'whisper']);
    const pick = cand.find((r) => grounds.every((g) => contrast(roles[r]!, g) >= 4.5));
    if (pick) p.title.color = chosen(pick, pageOfRole(pick));
  }
  if (p.label.color.from === 'chosen') {
    const cand = available(['quiet', 'ink', 'white', 'accent', 'emphasis', 'deep', 'mid', 'pale', 'mist', 'on-deep', 'focus', 'press', 'whisper']);
    const pick = cand.find((r) => allKindGrounds.every((g) => contrast(roles[r]!, g) >= 4.5));
    if (pick) p.label.color = chosen(pick, pageOfRole(pick));
  }
  if (p.tableHead.weight && p.tableHead.weight.from === 'chosen') p.tableHead.weight = chosen(500, contentPage);
  if (p.cornerFactor.from === 'chosen') p.cornerFactor = chosen(1, contentPage);
  if (p.figureFace.from === 'chosen') p.figureFace = chosen('figure', contentPage);
  if (m.forms) {
    if (m.forms.numbers.from === 'chosen') m.forms.numbers = chosen('rules', contentPage);
    if (m.forms.table.from === 'chosen') m.forms.table = chosen('rules', contentPage);
    if (m.forms.sectionMark.from === 'chosen') m.forms.sectionMark = chosen('rule', sectionPage);
  }
  return { standIns };
}
