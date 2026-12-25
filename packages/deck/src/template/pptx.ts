// Reading a PowerPoint file: its slide size, theme, masters, layouts and the sample slides' tables.
import { readZip, ZipRefusal } from './zip.ts';
import { attr, child, descendants, descendant, kids, nodeText, parseXml, type XmlNode } from './xml.ts';
import { classFromPptx, inferFaceClass } from './standins.ts';

// The words a text body holds: <a:t> runs, but never a field's own text (‹#›, a date or a slide number).
function textOf(n: XmlNode | undefined | null): string {
  let out = '';
  const walk = (x: XmlNode, field: boolean): void => {
    for (const c of x.children) {
      const tag = c.tag.replace(/^.*:/, '');
      if (tag === 'fld') walk(c, true);
      else if (tag === 't') { if (!field) out += nodeText(c); }
      else walk(c, field);
    }
  };
  if (n) walk(n, false);
  return out;
}

export const CANVAS_W = 1440, CANVAS_H = 810;
const SLOT: Record<string, string> = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };

export interface PptxTheme {
  name: string; colourScheme: string;
  slots: Record<string, string>;
  custom: { name: string; hex: string }[];
  major: string; minor: string; eaMajor: string; eaMinor: string;
  fontClasses: Record<string, ReturnType<typeof classFromPptx>>;
}
export interface PptxHolder {
  type: string; name: string; idx: number | null; box: [number, number, number, number] | null; anchor: string; align: string;
  sizePx: number | null; bold: boolean; caps: boolean; colour: string | null; face?: string | null;
  fill: string | null; geom: string | null; text: string; trackingEm?: number | null;
}
export interface PptxShape {
  kind: 'rect' | 'ellipse' | 'line' | 'arc' | 'picture' | 'gradient' | 'text';
  box: [number, number, number, number];
  fill?: string; stroke?: string; width?: number; radius?: number;
  part?: string; text?: string; colour?: string | null; align?: string; sizePx?: number | null; caps?: boolean; trackingEm?: number | null; arc?: [number, number]; lineCap?: string;
  stops?: { pos: number; colour: string; alpha: number }[]; angle?: number;
}
export interface PptxSheet {
  part: string; name: string; type: string; own: boolean; ground: string | null;
  shapes: PptxShape[]; holders: Record<string, PptxHolder[]>; skipped: string[];
}

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const parts = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const a = parts.map((c) => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * a[0]! + 0.7152 * a[1]! + 0.0722 * a[2]!;
}
export const isDarkColour = (hex: string): boolean => luminance(hex) < 0.3;

function withAlpha(hex: string, alpha: string | undefined): string {
  if (!alpha) return hex;
  const a = Math.round(Number(alpha) / 100000 * 255);
  return hex.length === 7 && a < 255 ? hex + a.toString(16).padStart(2, '0') : hex;
}

export class Pptx {
  readonly file: string;
  readonly bytes: Buffer;
  readonly names: string[];
  private readonly entries: Map<string, Buffer>;
  private readonly xmlCache = new Map<string, XmlNode>();
  private tableStyle: XmlNode | null = null;
  readonly cx: number;
  readonly cy: number;
  readonly pxPerPt: number;
  readonly theme: PptxTheme;
  readonly masterPart: string;
  readonly layoutParts: string[];
  readonly slideParts: string[];
  readonly master: PptxSheet;
  readonly layouts: PptxSheet[];
  readonly titleColour: string | null;
  readonly bodyColour: string | null;
  readonly titleAlign: string;
  readonly bodyAlign: string;
  readonly styleFaces: { title: string | null; body: string | null; other: string | null };
  readonly clrMap: Record<string, string>;
  readonly defaultTextColour: string | null;
  readonly otherColour: string | null;

  constructor(file: string, bytes: Buffer) {
    this.file = file;
    this.bytes = bytes;
    const z = readZip(bytes);
    this.entries = z.entries;
    this.names = z.names;
    if (this.names.some((n) => /(^|\/)vbaProject\.bin$/i.test(n) || /\.(exe|dll|bat|cmd|ps1|sh)$/i.test(n))) throw new ZipRefusal('the file carries a macro or executable part, which is not run or read');
    if (!this.entries.has('ppt/presentation.xml')) throw new ZipRefusal('the file is not a PowerPoint presentation');
    const pres = this.xml('ppt/presentation.xml');
    const sz = descendant(pres, 'sldSz');
    if (!sz) throw new ZipRefusal('the presentation has no slide size');
    this.cx = Number(attr(sz, 'cx')); this.cy = Number(attr(sz, 'cy'));
    if (!(this.cx > 0 && this.cy > 0)) throw new ZipRefusal('the presentation has no usable slide size');
    if (Math.abs(this.cx / this.cy - 16 / 9) > 0.02) throw new ZipRefusal(`the slide size is ${this.cx} x ${this.cy}, which is not 16:9`);
    this.pxPerPt = CANVAS_W / (this.cx / 12700);
    const masters = this.names.filter((n) => /^ppt\/slideMasters\/slideMaster\d+\.xml$/.test(n));
    if (masters.length === 0) throw new ZipRefusal('the presentation has no slide master');
    if (masters.length > 1) throw new ZipRefusal(`the presentation has ${masters.length} slide masters; one is allowed`);
    this.masterPart = masters[0]!;
    this.layoutParts = this.names.filter((n) => /^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(n))
      .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)![1]) - Number(/(\d+)\.xml$/.exec(b)![1]));
    // The slides in the order they are shown, which the presentation lists; the numbers in the part names are the order they were made in.
    const byName = this.names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)![1]) - Number(/(\d+)\.xml$/.exec(b)![1]));
    const targets = this.rels('ppt/presentation.xml');
    const listed = descendants(pres, 'sldId').map((n) => targets[attr(n, 'r:id') ?? ''] ?? '').filter((part) => byName.includes(part));
    this.slideParts = listed.length ? [...new Set(listed)] : byName;
    const themePart = Object.values(this.rels(this.masterPart)).find((p) => /theme\/theme\d+\.xml$/.test(p))
      ?? this.names.find((n) => /^ppt\/theme\/theme\d+\.xml$/.test(n));
    if (!themePart) throw new ZipRefusal('the presentation has no theme');
    this.theme = this.readTheme(themePart);
    const masterRoot = this.xml(this.masterPart);
    const cm = descendant(masterRoot, 'clrMap');
    const clrMap: Record<string, string> = {};
    for (const name of Object.keys(SLOT)) clrMap[name] = (cm ? attr(cm, name) : undefined) || SLOT[name]!;
    this.clrMap = clrMap;
    this.defaultTextColour = this.theme.slots[clrMap.tx1 ?? 'dk1'] ?? null;
    try {
      const ts = this.names.find((n) => /^ppt\/tableStyles\.xml$/.test(n));
      if (ts) {
        const root = this.xml(ts);
        const def = attr(root, 'def');
        this.tableStyle = def ? descendants(root, 'tblStyle').find((x) => attr(x, 'styleId') === def) ?? null : null;
      }
    } catch { this.tableStyle = null; }
    const styles = descendant(masterRoot, 'txStyles');
    const styleColour = (name: string): string | null => {
      const st = styles ? child(styles, name) : undefined;
      const lvl = st ? child(st, 'lvl1pPr') : undefined;
      const rpr = lvl ? child(lvl, 'defRPr') : undefined;
      return rpr ? this.firstColourIn(rpr) : null;
    };
    this.titleColour = styleColour('titleStyle');
    this.bodyColour = styleColour('bodyStyle');
    this.otherColour = styleColour('otherStyle') ?? this.defaultTextColour;
    const styleAlign = (name: string): string => {
      const st = styles ? child(styles, name) : undefined;
      const lvl = st ? child(st, 'lvl1pPr') : undefined;
      return lvl ? attr(lvl, 'algn') ?? '' : '';
    };
    this.titleAlign = styleAlign('titleStyle');
    this.bodyAlign = styleAlign('bodyStyle');
    const styleFace = (name: string): string | null => {
      const st = styles ? child(styles, name) : undefined;
      const lvl = st ? child(st, 'lvl1pPr') : undefined;
      const rpr = lvl ? child(lvl, 'defRPr') : undefined;
      const latin = rpr ? child(rpr, 'latin') : undefined;
      const raw = latin ? attr(latin, 'typeface') ?? '' : '';
      if (!raw) return null;
      if (raw === '+mj-lt') return this.theme.major || null;
      if (raw === '+mn-lt') return this.theme.minor || null;
      return raw;
    };
    this.styleFaces = { title: styleFace('titleStyle'), body: styleFace('bodyStyle'), other: styleFace('otherStyle') };
    this.master = this.readSheet(this.masterPart);
    this.layouts = this.layoutParts.map((p) => this.readSheet(p));
  }

  xml(part: string): XmlNode {
    const cached = this.xmlCache.get(part);
    if (cached) return cached;
    const data = this.entries.get(part);
    if (!data) throw new ZipRefusal(`the PowerPoint part ${part} is missing`);
    const node = parseXml(data.toString('utf8'), part);
    this.xmlCache.set(part, node);
    return node;
  }

  media(part: string): Buffer {
    const data = this.entries.get(part);
    if (!data) throw new ZipRefusal(`the PowerPoint part ${part} is missing`);
    return data;
  }

  rels(part: string): Record<string, string> {
    const i = part.lastIndexOf('/');
    const folder = i < 0 ? '' : part.slice(0, i);
    const leaf = part.slice(i + 1);
    const relPart = `${folder}/_rels/${leaf}.rels`;
    if (!this.entries.has(relPart)) return {};
    const root = this.xml(relPart);
    const out: Record<string, string> = {};
    for (const rel of root.children) {
      if (attr(rel, 'TargetMode') === 'External') continue;
      const target = attr(rel, 'Target') ?? '';
      let p = target.startsWith('/') ? target.slice(1) : `${folder}/${target}`;
      const parts: string[] = [];
      for (const piece of p.split('/')) {
        if (piece === '..') parts.pop();
        else if (piece !== '.' && piece !== '') parts.push(piece);
      }
      p = parts.join('/');
      const id = attr(rel, 'Id');
      if (id) out[id] = p;
    }
    return out;
  }

  private readTheme(part: string): PptxTheme {
    const root = this.xml(part);
    const clr = descendant(root, 'clrScheme');
    const slots: Record<string, string> = {};
    const custom: { name: string; hex: string }[] = [];
    if (clr) {
      for (const slot of clr.children) {
        const inner = slot.children[0];
        if (!inner) continue;
        const val = attr(inner, 'val') ?? attr(inner, 'lastClr') ?? '';
        if (/^[0-9a-fA-F]{6}$/.test(val)) slots[slot.tag.replace(/^.*:/, '')] = '#' + val.toUpperCase();
      }
    }
    for (const cu of descendants(root, 'custClr')) {
      const inner = cu.children[0];
      const val = inner ? attr(inner, 'val') ?? attr(inner, 'lastClr') ?? '' : '';
      const name = attr(cu, 'name');
      if (name && /^[0-9a-fA-F]{6}$/.test(val)) custom.push({ name, hex: '#' + val.toUpperCase() });
    }
    const fs = descendant(root, 'fontScheme');
    const fontClasses: PptxTheme['fontClasses'] = {};
    const noteFont = (name: string, node: XmlNode | undefined): void => {
      if (!name) return;
      const has = Boolean(attr(node, 'pitchFamily') || attr(node, 'panose'));
      if (has || !(name in fontClasses)) fontClasses[name] = has
        ? classFromPptx(attr(node, 'pitchFamily'), attr(node, 'panose'))
        : { value: inferFaceClass(name) ?? 'sans', from: 'ours' };
    };
    const fontOf = (which: string, tag: string): string => {
      const f = fs ? child(fs, which) : undefined;
      const t = f ? child(f, tag) : undefined;
      const direct = t && attr(t, 'typeface');
      if (direct) { noteFont(direct, t); return direct; }
      if (f) {
        const script = kids(f, 'font').find((x) => attr(x, 'script') === 'Hans');
        if (script && attr(script, 'typeface')) { const name = attr(script, 'typeface')!; noteFont(name, script); return name; }
      }
      return '';
    };
    return {
      name: attr(root, 'name') ?? '', colourScheme: clr ? attr(clr, 'name') ?? '' : '',
      slots, custom, major: fontOf('majorFont', 'latin'), minor: fontOf('minorFont', 'latin'),
      eaMajor: fontOf('majorFont', 'ea'), eaMinor: fontOf('minorFont', 'ea'), fontClasses,
    };
  }

  private colourNode(holder: XmlNode | undefined): string | null {
    if (!holder) return null;
    const fill = child(holder, 'solidFill');
    if (!fill || !fill.children.length) return null;
    return this.colourElement(fill.children[0]!);
  }

  private colourElement(n: XmlNode): string | null {
    const tag = n.tag.replace(/^.*:/, '');
    let hex: string | null = null;
    if (tag === 'srgbClr') hex = '#' + (attr(n, 'val') ?? '').toUpperCase();
    else if (tag === 'sysClr') hex = '#' + (attr(n, 'lastClr') ?? '000000').toUpperCase();
    else if (tag === 'schemeClr') {
      const name = attr(n, 'val') ?? '';
      const slot = this.clrMap?.[name] ?? SLOT[name] ?? name;
      hex = this.theme.slots[slot] ?? null;
    }
    if (!hex || !/^#[0-9A-Fa-f]{6}$/.test(hex)) return null;
    const alpha = child(n, 'alpha');
    return withAlpha(hex, alpha ? attr(alpha, 'val') : undefined);
  }

  private firstColourIn(node: XmlNode | undefined): string | null {
    if (!node) return null;
    for (const d of [node, ...descendants(node, 'solidFill')]) {
      if (d !== node && d.tag.replace(/^.*:/, '') !== 'solidFill') continue;
      const target = d === node ? d : d.children[0];
      if (!target) continue;
      const c = this.colourElement(target);
      if (c) return c;
    }
    return null;
  }

  private boxOf(node: XmlNode): [number, number, number, number] | null {
    const xfrm = descendant(node, 'xfrm');
    if (!xfrm) return null;
    const off = child(xfrm, 'off'), ext = child(xfrm, 'ext');
    if (!off || !ext) return null;
    const x = Number(attr(off, 'x')), y = Number(attr(off, 'y')), w = Number(attr(ext, 'cx')), h = Number(attr(ext, 'cy'));
    if (![x, y, w, h].every(Number.isFinite)) return null;
    return [Math.round(x / this.cx * CANVAS_W), Math.round(y / this.cy * CANVAS_H), Math.round(w / this.cx * CANVAS_W), Math.round(h / this.cy * CANVAS_H)];
  }

  private groundOf(root: XmlNode): string | null {
    const cSld = child(root, 'cSld');
    const bg = child(cSld, 'bg');
    if (!bg) return null;
    const pr = child(bg, 'bgPr');
    if (pr) { const c = this.colourNode(pr); if (c) return c; }
    const ref = child(bg, 'bgRef');
    if (ref && ref.children.length) return this.colourElement(ref.children[0]!);
    return null;
  }

  private readShape(node: XmlNode, rels: Record<string, string>, sheet: PptxSheet): void {
    const kind = node.tag.replace(/^.*:/, '');
    const xfrm = descendant(node, 'xfrm');
    let at: [number, number, number, number] | null = xfrm ? this.boxOf(xfrm) : null;
    if (!at) at = this.boxOf(node);
    if (kind === 'pic') {
      const blip = descendant(node, 'blip');
      const target = blip ? rels[attr(blip, 'embed') ?? ''] : undefined;
      if (at && target) sheet.shapes.push({ kind: 'picture', box: at, part: target });
      else if (at) sheet.skipped.push('a picture without a readable file is not drawn');
      return;
    }
    if (kind !== 'sp' && kind !== 'cxnSp') return;
    const spPr = descendant(node, 'spPr');
    const ph = kind === 'sp' ? descendant(descendant(node, 'nvSpPr'), 'ph') : undefined;
    const line = spPr ? child(spPr, 'ln') : undefined;
    const stroke = line ? this.colourNode(line) ?? this.firstColourIn(kids(line, 'solidFill')[0]) : null;
    const widthRaw = line ? Number(attr(line, 'w') ?? '12700') : 12700;
    const width = Math.max(1, Math.round(widthRaw / 12700 * this.pxPerPt * 10) / 10);
    if (ph) {
      const type = attr(ph, 'type') ?? 'body';
      const txBody = child(node, 'txBody');
      const bodyPr = txBody ? child(txBody, 'bodyPr') : undefined;
      const runs = txBody ? descendants(txBody, 'rPr') : [];
      const defRuns = txBody ? descendants(txBody, 'defRPr') : [];
      const run = runs.find((r) => attr(r, 'sz')) ?? defRuns.find((r) => attr(r, 'sz'));
      const faceRun = [...runs, ...defRuns].find((r) => attr(child(r, 'latin') ?? r, 'typeface'));
      const tfRaw = faceRun ? attr(child(faceRun, 'latin') ?? faceRun, 'typeface') : undefined;
      let faceResolved = tfRaw === '+mj-lt' ? this.theme.major : tfRaw === '+mn-lt' ? this.theme.minor : tfRaw ?? null;
      if (!faceResolved) faceResolved = type === 'title' || type === 'ctrTitle' ? this.styleFaces.title
        : type === 'body' || type === 'subTitle' ? this.styleFaces.body : this.styleFaces.other;
      const para = txBody ? [...descendants(txBody, 'pPr'), ...descendants(txBody, 'lvl1pPr')].find((p) => attr(p, 'algn')) : undefined;
      const boldTag = [...runs, ...defRuns].find((r) => attr(r, 'b') === '1');
      const capTag = [...runs, ...defRuns].find((r) => attr(r, 'cap') === 'all');
      const spcTag = [...runs, ...defRuns].find((r) => attr(r, 'spc') && attr(r, 'sz'));
      const spcVal = spcTag ? Number(attr(spcTag, 'spc')) : NaN, szVal = spcTag ? Number(attr(spcTag, 'sz')) : NaN;
      const trackingEm = Number.isFinite(spcVal) && Number.isFinite(szVal) && szVal > 0 ? spcVal / szVal : null;
      const explicit = (txBody ? this.firstColourIn(txBody) : null) ?? this.firstColourIn(run) ?? null;
      const styleCol = type === 'title' || type === 'ctrTitle' ? this.titleColour : type === 'body' || type === 'subTitle' ? this.bodyColour : null;
      const colour = explicit ?? styleCol;
      const text = txBody ? textOf(txBody) : '';
      const fill = spPr ? this.colourNode(spPr) : null;
      const geom = spPr ? descendant(spPr, 'prstGeom') : undefined;
      const nameNode = descendant(descendant(node, 'nvSpPr') ?? node, 'cNvPr');
      const entry: PptxHolder = {
        type, name: nameNode ? attr(nameNode, 'name') ?? '' : '', idx: attr(ph, 'idx') ? Number(attr(ph, 'idx')) : null, box: at, anchor: bodyPr ? attr(bodyPr, 'anchor') ?? 'top' : 'top',
        align: para ? attr(para, 'algn') ?? '' : '',
        sizePx: run && attr(run, 'sz') ? Math.round(Number(attr(run, 'sz')) / 100 * this.pxPerPt) : null,
        bold: Boolean(boldTag), caps: Boolean(capTag), colour, face: faceResolved,
        fill: fill && fill.toUpperCase() !== (sheet.ground ?? '').toUpperCase() ? fill : null,
        geom: geom ? attr(geom, 'prst') ?? null : null, text, trackingEm,
      };
      (sheet.holders[type] ??= []).push(entry);
      if (entry.fill && at) {
        const shape: PptxShape = { kind: entry.geom === 'ellipse' ? 'ellipse' : 'rect', box: at, fill: entry.fill };
        if (entry.geom === 'roundRect') shape.radius = Math.round(Math.min(at[2], at[3]) * 0.1667);
        sheet.shapes.push(shape);
      }
      return;
    }
    if (!at) return;
    const fill = spPr ? this.colourNode(spPr) : null;
    const grad = spPr ? child(spPr, 'gradFill') : undefined;
    const geomNode = spPr ? descendant(spPr, 'prstGeom') : undefined;
    const geom = geomNode ? attr(geomNode, 'prst') ?? 'rect' : 'rect';
    const text = textOf(node).trim();
    if (grad) {
      const lin = child(grad, 'lin');
      const pathGrad = child(grad, 'path');
      if (geom === 'rect' && !pathGrad) {
        const stops = kids(child(grad, 'gsLst'), 'gs').map((gs) => {
          const inner = gs.children[0];
          const base = inner ? this.colourElement(inner) : null;
          const alphaNode = inner ? child(inner, 'alpha') : undefined;
          const pos = Number(attr(gs, 'pos') ?? 'NaN') / 1000;
          const alphaVal = alphaNode ? Number(attr(alphaNode, 'val')) / 100000 : 1;
          return { pos, colour: base && /^#[0-9A-Fa-f]{6}/.test(base) ? base.slice(0, 7) : '', alpha: Number.isFinite(alphaVal) ? alphaVal : NaN };
        });
        if (stops.length && stops.every((x) => x.colour && Number.isFinite(x.pos) && Number.isFinite(x.alpha))) {
          sheet.shapes.push({ kind: 'gradient', box: at, stops, angle: lin ? Number(attr(lin, 'ang') ?? '0') / 60000 : 90 });
          return;
        }
      }
      sheet.skipped.push('a gradient fill that could not be read is not drawn');
      return;
    }
    if (text && !fill && !stroke) {
      const rPrs = descendants(node, 'rPr');
      const run = rPrs.find((r) => attr(r, 'sz'));
      const para = descendants(node, 'pPr').find((p) => attr(p, 'algn'));
      const capTag = rPrs.find((r) => attr(r, 'cap') === 'all');
      const spcTag = rPrs.find((r) => attr(r, 'spc') && attr(r, 'sz'));
      const spcVal = spcTag ? Number(attr(spcTag, 'spc')) : NaN, szVal = spcTag ? Number(attr(spcTag, 'sz')) : NaN;
      sheet.shapes.push({ kind: 'text', box: at, text, colour: this.firstColourIn(node), align: para ? attr(para, 'algn') : 'left', sizePx: run ? Math.round(Number(attr(run, 'sz')) / 100 * this.pxPerPt) : null, caps: Boolean(capTag), trackingEm: Number.isFinite(spcVal) && Number.isFinite(szVal) && szVal > 0 ? spcVal / szVal : null });
      return;
    }
    if (geom === 'arc' && stroke) {
      const av = geomNode ? descendant(geomNode, 'avLst') : undefined;
      const angleOf = (name: string, fallback: number): number => {
        const gd = av ? kids(av, 'gd').find((g) => attr(g, 'name') === name) : undefined;
        const m = gd ? /val\s+(-?[0-9.]+)/.exec(attr(gd, 'fmla') ?? '') : null;
        return m ? Number(m[1]) / 60000 : fallback;
      };
      const ln = spPr ? child(spPr, 'ln') : undefined;
      sheet.shapes.push({ kind: 'arc', box: at, stroke, width, arc: [angleOf('adj1', 270), angleOf('adj2', 0)], lineCap: ln ? attr(ln, 'cap') : undefined });
      return;
    }
    if (kind === 'cxnSp' || geom === 'line' || (!fill && stroke && (at[2] === 0 || at[3] === 0))) {
      sheet.shapes.push({ kind: 'line', box: at, stroke: stroke ?? undefined, width });
      return;
    }
    if (fill && (geom === 'rect' || geom === 'roundRect' || geom === 'ellipse' || geom === 'round1Rect' || geom === 'round2SameRect')) {
      const shape: PptxShape = { kind: geom === 'ellipse' ? 'ellipse' : 'rect', box: at, fill };
      if (geom !== 'rect' && geom !== 'ellipse') {
        const gd = descendant(geomNode, 'gd');
        const share = gd ? Number((attr(gd, 'fmla') ?? '').replace(/\D/g, '') || 16667) / 100000 : 0.16667;
        shape.radius = Math.round(Math.min(at[2], at[3]) * Math.min(share, 0.5));
      }
      sheet.shapes.push(shape);
      return;
    }
    if (fill || stroke || grad) sheet.skipped.push(`a ${geom} shape is not drawn`);
  }

  private readSheet(part: string): PptxSheet {
    const root = this.xml(part);
    const cSld = child(root, 'cSld')!;
    const sheet: PptxSheet = {
      part, name: attr(cSld, 'name') ?? '', type: attr(root, 'type') ?? '',
      own: attr(root, 'showMasterSp') === '0', ground: this.groundOf(root),
      shapes: [], holders: {}, skipped: [],
    };
    const rels = this.rels(part);
    const spTree = child(cSld, 'spTree');
    const walk = (node: XmlNode): void => {
      const tag = node.tag.replace(/^.*:/, '');
      if (tag === 'sp' || tag === 'pic' || tag === 'cxnSp') this.readShape(node, rels, sheet);
      else if (tag === 'grpSp') { for (const c of node.children) walk(c); }
    };
    if (spTree) for (const c of spTree.children) walk(c);
    return sheet;
  }

  /** Every colour drawn by their slides, layouts, master, charts and table styles; a theme slot nothing draws is not here. */
  drawnColours(): Set<string> {
    const out = new Set<string>();
    const parts = [this.masterPart, ...this.layoutParts, ...this.slideParts,
      ...this.names.filter((n) => /^ppt\/(?:charts|diagrams)\/.*\.xml$/.test(n) || /^ppt\/tableStyles\.xml$/.test(n))];
    for (const part of parts) {
      let root: XmlNode;
      try { root = this.xml(part); } catch { continue; }
      for (const tag of ['srgbClr', 'schemeClr', 'sysClr'] as const) {
        for (const n of descendants(root, tag)) {
          const c = this.colourElement(n);
          if (c && /^#[0-9A-Fa-f]{6}/.test(c)) out.add(c.slice(0, 7).toUpperCase());
        }
      }
    }
    return out;
  }

  /** The series fill colours of the first chart on the sample slides, in the order the chart draws them. */
  chartSeriesColours(): string[] {
    for (const part of this.slideParts) {
      const root = this.xml(part);
      const rels = this.rels(part);
      for (const ref of descendants(root, 'chart')) {
        const rid = attr(ref, 'id');
        const chartPart = rid ? rels[rid] : undefined;
        if (!chartPart || !/^ppt\/charts\/chart\d+\.xml$/.test(chartPart) || !this.entries.has(chartPart)) continue;
        const chart = this.xml(chartPart);
        const out: string[] = [];
        for (const ser of descendants(chart, 'ser')) {
          const spPr = child(ser, 'spPr');
          const fill = spPr ? this.colourNode(spPr) : null;
          if (fill && /^#[0-9A-Fa-f]{6}/.test(fill)) out.push(fill.slice(0, 7));
        }
        if (out.length) return out;
      }
    }
    return [];
  }

  /** The first table in the sample slides: header fill, header ink, borders and banding. */
  // The title's weight as the file states it: the slide's title run, then the layout's title placeholder, then the master's
  // title style, then the theme; none bold is 400.
  titleBold(opts: { slide?: string; layout?: string }): boolean {
    const scan = (root: XmlNode, titleOnly: boolean): boolean | null => {
      for (const sp of descendants(root, 'sp')) {
        if (titleOnly) {
          const ph = descendant(descendant(sp, 'nvSpPr') ?? sp, 'ph');
          const type = ph ? attr(ph, 'type') ?? 'body' : '';
          if (type !== 'title' && type !== 'ctrTitle') continue;
        }
        const tx = child(sp, 'txBody'); if (!tx) continue;
        for (const r of [...descendants(tx, 'rPr'), ...descendants(tx, 'endParaRPr'), ...descendants(tx, 'defRPr')]) {
          const b = attr(r, 'b');
          if (b !== undefined) return ['1', 'true', 'on'].includes(b.toLowerCase());
        }
      }
      return null;
    };
    if (opts.slide) { const v = scan(this.xml(opts.slide), true); if (v !== null) return v; }
    if (opts.layout) { const v = scan(this.xml(opts.layout), true); if (v !== null) return v; }
    const m = scan(this.xml(this.masterPart), true); if (m !== null) return m;
    const styles = descendant(this.xml(this.masterPart), 'txStyles');
    const st = styles ? child(styles, 'titleStyle') : undefined;
    if (st) for (const r of [...descendants(st, 'defRPr'), ...descendants(st, 'rPr')]) {
      const b = attr(r, 'b'); if (b !== undefined) return ['1', 'true', 'on'].includes(b.toLowerCase());
    }
    return false;
  }

  private cellBorder(tcPr: XmlNode | undefined, which: 'lnL' | 'lnR' | 'lnT' | 'lnB'): { width: number; colour: string } | null {
    const ln = tcPr ? child(tcPr, which) : undefined;
    if (!ln || child(ln, 'noFill')) return null;
    const w = Number(attr(ln, 'w') ?? '0');
    if (!(w > 0)) return null;
    const fill = child(ln, 'solidFill');
    const c = fill && fill.children.length ? this.colourElement(fill.children[0]!) : null;
    return c ? { width: w, colour: c } : null;
  }
  private styleFill(node: XmlNode | undefined): string | null {
    const tcStyle = node ? child(node, 'tcStyle') : undefined;
    const fill = tcStyle ? child(tcStyle, 'fill') : undefined;
    const solid = fill ? child(fill, 'solidFill') : undefined;
    return solid && solid.children.length ? this.colourElement(solid.children[0]!) : null;
  }
  private styleInk(node: XmlNode | undefined): string | null {
    const tx = node ? child(node, 'tcTxStyle') : undefined;
    if (!tx) return null;
    for (const c of tx.children) { const hex = this.colourElement(c); if (hex) return hex; }
    const solid = child(tx, 'solidFill');
    return solid && solid.children.length ? this.colourElement(solid.children[0]!) : null;
  }
  private styleBorder(node: XmlNode | undefined, which: 'insideV' | 'insideH'): boolean {
    const tcStyle = node ? child(node, 'tcStyle') : undefined;
    const bdr = tcStyle ? child(tcStyle, 'tcBdr') : undefined;
    const ln = bdr ? child(bdr, which) : undefined;
    if (!ln || child(ln, 'noFill')) return false;
    const w = Number(attr(ln, 'w') ?? '0');
    return w > 0 && Boolean(child(ln, 'solidFill'));
  }
  // The table on a slide, or else the file's default table style: header ground, words and rule, row lines and vertical borders.
  tableSample(): { found: boolean; headFill: string | null; headInk: string | null; headRule: string | null; headBold: boolean | null; vertical: boolean; horizontal: boolean; band: boolean; cellFill: string | null } {
    for (const part of this.slideParts) {
      const root = this.xml(part);
      const tbl = descendant(root, 'tbl');
      if (!tbl) continue;
      const tblPr = child(tbl, 'tblPr');
      const rows = kids(tbl, 'tr');
      const tr = rows[0], tc = tr ? child(tr, 'tc') : undefined;
      const tcPr = tc ? child(tc, 'tcPr') : undefined;
      const headFill = tcPr ? this.colourNode(tcPr) : null;
      const run = tc ? descendants(tc, 'rPr')[0] : undefined;
      const headInk = (run ? this.firstColourIn(run) : null) ?? (tc ? this.firstColourIn(child(tc, 'txBody')) : null);
      const headRule = this.cellBorder(tcPr, 'lnB')?.colour ?? null;
      const headRuns = tr ? descendants(tr, 'rPr') : [];
      const headB = headRuns.map((r) => attr(r, 'b')).filter((v): v is string => v !== undefined);
      const headBold = headB.some((v) => ['1', 'true', 'on'].includes(v.toLowerCase()));
      const band = attr(tblPr, 'bandRow') === '1' || attr(tblPr, 'bandRow') === 'true';
      let vertical = false, horizontal = false;
      for (const row of rows) for (const cell of kids(row, 'tc')) {
        const pr = child(cell, 'tcPr'); if (!pr) continue;
        const ownFill = this.colourNode(pr);
        const ground = (ownFill ?? this.master.ground ?? this.theme.slots['lt1'] ?? '#FFFFFF').slice(0, 7).toUpperCase();
        for (const side of ['lnL', 'lnR'] as const) { const bd = this.cellBorder(pr, side); if (bd && bd.colour.slice(0, 7).toUpperCase() !== ground) vertical = true; }
        for (const side of ['lnT', 'lnB'] as const) { const bd = this.cellBorder(pr, side); if (bd && bd.colour.slice(0, 7).toUpperCase() !== ground) horizontal = true; }
      }
      const tr2 = rows[1], tc2 = tr2 ? child(tr2, 'tc') : undefined;
      const cellFill = tc2 && child(tc2, 'tcPr') ? this.colourNode(child(tc2, 'tcPr')) : null;
      return { found: true, headFill, headInk, headRule, headBold, vertical, horizontal, band, cellFill };
    }
    const st = this.tableStyle;
    if (st) {
      const firstRow = child(st, 'firstRow') ?? kids(st, 'tblStylePr').find((x) => attr(x, 'type') === 'firstRow');
      const whole = child(st, 'wholeTbl');
      const headFill = this.styleFill(firstRow);
      const headInk = this.styleInk(firstRow);
      const txStyle = firstRow ? child(firstRow, 'tcTxStyle') : undefined;
      const b = txStyle ? attr(txStyle, 'b') : undefined;
      const headBold = b !== undefined ? ['1', 'true', 'on'].includes(b.toLowerCase()) : false;
      const vertical = this.styleBorder(whole, 'insideV');
      const horizontal = this.styleBorder(whole, 'insideH');
      return { found: true, headFill, headInk, headRule: null, headBold, vertical, horizontal, band: false, cellFill: null };
    }
    return { found: false, headFill: null, headInk: null, headRule: null, headBold: null, vertical: false, horizontal: false, band: false, cellFill: null };
  }
  // Filled panels, pictures and tables across the master, layouts and slides, and how many rectangles are rounded.
  cornerEvidence(): { rounded: number; panels: number; pictures: number; tables: number } {
    const sheets = [this.master, ...this.layouts, ...this.slideParts.map((p) => this.readSheet(p))];
    let rounded = 0, panels = 0, pictures = 0;
    for (const sheet of sheets) for (const sh of sheet.shapes) {
      if (sh.kind === 'picture') {
        const base = (sh.part ?? '').split('/').pop() ?? '';
        if (!/logo/i.test(base)) pictures++;
      } else if ((sh.kind === 'rect' || sh.kind === 'gradient') && (sh.fill || sh.stroke || sh.stops?.length)) {
        panels++;
        if ((sh.radius ?? 0) > 0) rounded++;
      }
    }
    let tables = 0;
    for (const part of this.slideParts) { try { if (descendants(this.xml(part), 'tbl').length) tables++; } catch { /* not readable */ } }
    return { rounded, panels, pictures, tables };
  }
}

export { luminance, ZipRefusal };
