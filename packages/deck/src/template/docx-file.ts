// The Word file reader: its zip and XML parts, theme, named styles, page setup and paragraphs.
import { readZip, ZipRefusal } from './zip.ts';
import { attr, child, descendants, descendant, kids, nodeText, parseXml, type XmlNode } from './xml.ts';
const THEME_COLOR: Record<string, string> = {
  text1: 'dk1', background1: 'lt1', text2: 'dk2', background2: 'lt2',
  accent1: 'accent1', accent2: 'accent2', accent3: 'accent3', accent4: 'accent4', accent5: 'accent5', accent6: 'accent6',
  hyperlink: 'hlink', followedHyperlink: 'folHlink', hlink: 'hlink', folHlink: 'folHlink',
};
const THEME_FONT: Record<string, 'major' | 'minor' | 'eaMajor' | 'eaMinor'> = {
  majorHAnsi: 'major', majorAscii: 'major', majorBidi: 'major', majorEastAsia: 'eaMajor',
  minorHAnsi: 'minor', minorAscii: 'minor', minorBidi: 'minor', minorEastAsia: 'eaMinor',
};

export interface Theme {
  name: string; colourScheme: string; slots: Record<string, string>; custom: { name: string; hex: string }[];
  major: string; minor: string; eaMajor: string; eaMinor: string;
}
export interface WStyle { id: string; name: string; type: string; basedOn: string | null; node: XmlNode }
export interface RunInfo {
  face: string | null; sizePt: number | null; colour: string | null; weight: 400 | 700; italic: boolean;
  caps: boolean; trackingPt: number | null;
}
export interface ParaText { text: string; runs: { text: string; rPr: XmlNode | undefined; styleId: string }[]; styleId: string; jc: string; node: XmlNode }

export class Docx {
  readonly file: string;
  readonly bytes: Buffer;
  readonly names: string[];
  private readonly entries: Map<string, Buffer>;
  private readonly xmlCache = new Map<string, XmlNode>();
  readonly theme: Theme;
  readonly styles: Map<string, WStyle>;
  readonly fontTable: Map<string, { family: string; pitch: string }>;
  readonly docDefaults: XmlNode | undefined;

  constructor(file: string, bytes: Buffer) {
    this.file = file;
    this.bytes = bytes;
    const z = readZip(bytes);
    this.entries = z.entries;
    this.names = z.names;
    if (this.names.some((n) => /(^|\/)vbaProject\.bin$/i.test(n) || /\.(exe|dll|bat|cmd|ps1|sh)$/i.test(n))) {
      throw new ZipRefusal('the file carries a macro or executable part, which is not run or read');
    }
    if (!this.entries.has('word/document.xml')) throw new ZipRefusal('the file is not a Word document');
    const rels = this.rels('word/document.xml');
    const themePart = Object.values(rels).find((r) => /\/theme$/.test(r.type))?.target
      ?? this.names.find((n) => /^word\/theme\/theme\d+\.xml$/.test(n));
    if (!themePart) throw new ZipRefusal('the document has no theme');
    this.theme = this.readTheme(themePart);
    const stylesPart = Object.values(rels).find((r) => /\/styles$/.test(r.type))?.target
      ?? (this.entries.has('word/styles.xml') ? 'word/styles.xml' : undefined);
    this.styles = new Map();
    this.docDefaults = undefined;
    if (stylesPart && this.entries.has(stylesPart)) {
      const root = this.xml(stylesPart);
      this.docDefaults = descendant(root, 'docDefaults');
      for (const st of kids(root, 'style')) {
        const id = attr(st, 'styleId') ?? '';
        if (!id) continue;
        const name = attr(child(st, 'name'), 'val') ?? id;
        this.styles.set(id, { id, name, type: attr(st, 'type') ?? 'paragraph', basedOn: attr(child(st, 'basedOn'), 'val') ?? null, node: st });
      }
    }
    // word/fontTable.xml: each face named in the document with its family and pitch classification.
    this.fontTable = new Map();
    const relsDoc = this.rels('word/document.xml');
    const fontPart = Object.values(relsDoc).find((r) => /\/fontTable$/.test(r.type))?.target
      ?? (this.entries.has('word/fontTable.xml') ? 'word/fontTable.xml' : undefined);
    if (fontPart && this.entries.has(fontPart)) {
      const root = this.xml(fontPart);
      for (const f of kids(root, 'font')) {
        const name = attr(f, 'name') ?? '';
        if (!name) continue;
        this.fontTable.set(name, {
          family: (attr(child(f, 'family'), 'val') ?? '').toLowerCase(),
          pitch: (attr(child(f, 'pitch'), 'val') ?? '').toLowerCase(),
        });
      }
    }
  }

  xml(part: string): XmlNode {
    const hit = this.xmlCache.get(part);
    if (hit) return hit;
    const data = this.entries.get(part);
    if (!data) throw new ZipRefusal(`the Word part ${part} is missing`);
    const node = parseXml(data.toString('utf8'), part);
    this.xmlCache.set(part, node);
    return node;
  }

  media(part: string): Buffer {
    const data = this.entries.get(part);
    if (!data) throw new ZipRefusal(`the Word part ${part} is missing`);
    return data;
  }

  rels(part: string): Record<string, { target: string; type: string }> {
    const i = part.lastIndexOf('/');
    const folder = i < 0 ? '' : part.slice(0, i);
    const leaf = part.slice(i + 1);
    const relPart = `${folder}/_rels/${leaf}.rels`;
    if (!this.entries.has(relPart)) return {};
    const root = this.xml(relPart);
    const out: Record<string, { target: string; type: string }> = {};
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
      if (id) out[id] = { target: p, type: attr(rel, 'Type') ?? '' };
    }
    return out;
  }

  private readTheme(part: string): Theme {
    const root = this.xml(part);
    const clr = descendant(root, 'clrScheme');
    const slots: Record<string, string> = {};
    const custom: { name: string; hex: string }[] = [];
    if (clr) {
      for (const slot of clr.children) {
        const inner = slot.children[0];
        const local = slot.tag.replace(/^.*:/, '');
        if (!inner || local === 'extLst') continue;
        const val = attr(inner, 'val') ?? attr(inner, 'lastClr') ?? '';
        if (/^[0-9a-fA-F]{6}$/.test(val)) slots[local] = '#' + val.toUpperCase();
      }
    }
    for (const cu of descendants(root, 'custClr')) {
      const inner = cu.children[0];
      const val = inner ? attr(inner, 'val') ?? attr(inner, 'lastClr') ?? '' : '';
      const name = attr(cu, 'name');
      if (name && /^[0-9a-fA-F]{6}$/.test(val)) custom.push({ name, hex: '#' + val.toUpperCase() });
    }
    const fs = descendant(root, 'fontScheme');
    const fontOf = (which: string, tag: string): string => {
      const f = fs ? child(fs, which) : undefined;
      const t = f ? child(f, tag) : undefined;
      if (t && attr(t, 'typeface')) return attr(t, 'typeface')!;
      if (f) {
        const script = kids(f, 'font').find((x) => attr(x, 'script') === 'Hans');
        if (script && attr(script, 'typeface')) return attr(script, 'typeface')!;
      }
      return '';
    };
    return {
      name: attr(root, 'name') ?? '', colourScheme: clr ? attr(clr, 'name') ?? '' : '',
      slots, custom, major: fontOf('majorFont', 'latin'), minor: fontOf('minorFont', 'latin'),
      eaMajor: fontOf('majorFont', 'ea'), eaMinor: fontOf('minorFont', 'ea'),
    };
  }

  private rPrNodes(styleId: string | null): XmlNode[] {
    const chain: XmlNode[] = [];
    const def = this.docDefaults ? descendant(this.docDefaults, 'rPr') : undefined;
    if (def) chain.push(def);
    const seen = new Set<string>();
    const stack: WStyle[] = [];
    let id = styleId;
    while (id && this.styles.has(id) && !seen.has(id)) {
      seen.add(id);
      const st = this.styles.get(id)!;
      stack.push(st);
      id = st.basedOn;
    }
    for (const st of stack.reverse()) {
      const r = child(st.node, 'rPr');
      if (r) chain.push(r);
    }
    return chain;
  }

  private pPrNodes(styleId: string | null): XmlNode[] {
    const chain: XmlNode[] = [];
    const def = this.docDefaults ? descendant(this.docDefaults, 'pPr') : undefined;
    if (def) chain.push(def);
    const seen = new Set<string>();
    const stack: WStyle[] = [];
    let id = styleId;
    while (id && this.styles.has(id) && !seen.has(id)) {
      seen.add(id);
      const st = this.styles.get(id)!;
      stack.push(st);
      id = st.basedOn;
    }
    for (const st of stack.reverse()) {
      const p = child(st.node, 'pPr');
      if (p) chain.push(p);
    }
    return chain;
  }

  private fontOf(rPr: XmlNode): string | null {
    const rf = child(rPr, 'rFonts');
    if (!rf) return null;
    const plain = attr(rf, 'ascii') ?? attr(rf, 'hAnsi') ?? attr(rf, 'eastAsia');
    if (plain) return plain;
    for (const name of ['asciiTheme', 'hAnsiTheme', 'eastAsiaTheme']) {
      const key = attr(rf, name);
      if (key && THEME_FONT[key]) return this.theme[THEME_FONT[key]!];
    }
    return null;
  }

  colourOf(rPr: XmlNode): string | null {
    const c = child(rPr, 'color');
    if (!c) return null;
    const tc = attr(c, 'themeColor');
    if (tc && THEME_COLOR[tc]) {
      const slot = THEME_COLOR[tc]!;
      const themeHex = this.theme.slots[slot];
      const val = attr(c, 'val');
      if (themeHex) return themeHex;
      if (val && /^[0-9a-fA-F]{6}$/.test(val)) return '#' + val.toUpperCase();
    }
    const val = attr(c, 'val');
    return val && /^[0-9a-fA-F]{6}$/.test(val) ? '#' + val.toUpperCase() : null;
  }

  runInfo(styleId: string | null, runRPr?: XmlNode): RunInfo {
    const nodes = [...this.rPrNodes(styleId)];
    if (runRPr) nodes.push(runRPr);
    let face: string | null = null, sizePt: number | null = null, colour: string | null = null;
    let weight: 400 | 700 = 400, italic = false, caps = false, trackingPt: number | null = null;
    for (const n of nodes) {
      const f = this.fontOf(n);
      if (f !== null) face = f;
      const sz = child(n, 'sz');
      if (sz) { const v = Number(attr(sz, 'val')); if (Number.isFinite(v)) sizePt = v / 2; }
      const c = child(n, 'color');
      if (c) colour = this.colourOf(n) ?? colour;
      const b = child(n, 'b');
      if (b) weight = ['0', 'false', 'off'].includes(String(attr(b, 'val') ?? '1').toLowerCase()) ? 400 : 700;
      const it = child(n, 'i');
      if (it) italic = ['0', 'false', 'off'].includes(String(attr(it, 'val') ?? '1').toLowerCase()) ? false : true;
      const cp = child(n, 'caps');
      if (cp) caps = ['0', 'false', 'off'].includes(String(attr(cp, 'val') ?? '1').toLowerCase()) ? false : true;
      const sp = child(n, 'spacing');
      if (sp) { const v = Number(attr(sp, 'val')); if (Number.isFinite(v)) trackingPt = v / 20; }
    }
    return { face, sizePt, colour, weight, italic, caps, trackingPt };
  }

  paraInfo(styleId: string, pPr?: XmlNode): { jc: string } {
    const nodes = [...this.pPrNodes(styleId)];
    if (pPr) nodes.push(pPr);
    let jc = 'left';
    for (const n of nodes) {
      const j = child(n, 'jc');
      if (j) jc = attr(j, 'val') ?? 'left';
    }
    return { jc };
  }

  borderOf(styleId: string): { colour: string; pt: number; styleId: string } | null {
    const seen = new Set<string>();
    let id: string | null = styleId;
    const order: string[] = [];
    while (id && this.styles.has(id) && !seen.has(id)) { seen.add(id); order.push(id); id = this.styles.get(id)!.basedOn; }
    for (const sid of order) {
      const p = child(this.styles.get(sid)!.node, 'pPr');
      const pBdr = p ? child(p, 'pBdr') : undefined;
      const bottom = pBdr ? child(pBdr, 'bottom') : undefined;
      if (!bottom) continue;
      const val = attr(bottom, 'val') ?? 'single';
      if (val === 'none' || val === 'nil') continue;
      const sz = Number(attr(bottom, 'sz') ?? '4');
      const tc = attr(bottom, 'themeColor');
      let colour: string | null = null;
      if (tc && THEME_COLOR[tc]) colour = this.theme.slots[THEME_COLOR[tc]!] ?? null;
      if (!colour) {
        const raw = attr(bottom, 'color');
        if (raw && /^[0-9a-fA-F]{6}$/.test(raw)) colour = '#' + raw.toUpperCase();
      }
      if (colour) return { colour, pt: (Number.isFinite(sz) ? sz : 4) / 8, styleId: sid };
    }
    return null;
  }

  paragraphBorder(styleId: string, pPr?: XmlNode): { side: string; colour: string; pt: number; styleId: string } | null {
    const nodes = [...this.pPrNodes(styleId)];
    if (pPr) nodes.push(pPr);
    let out: { side: string; colour: string; pt: number; styleId: string } | null = null;
    for (const n of nodes) {
      const pBdr = child(n, 'pBdr');
      if (!pBdr) continue;
      for (const side of ['top', 'bottom', 'left', 'right']) {
        const b = child(pBdr, side);
        if (!b) continue;
        const val = attr(b, 'val') ?? 'single';
        if (val === 'none' || val === 'nil') continue;
        const sz = Number(attr(b, 'sz') ?? '4');
        const tc = attr(b, 'themeColor');
        let colour: string | null = null;
        if (tc && THEME_COLOR[tc]) colour = this.theme.slots[THEME_COLOR[tc]!] ?? null;
        if (!colour) {
          const raw = attr(b, 'color');
          if (raw && /^[0-9a-fA-F]{6}$/.test(raw)) colour = '#' + raw.toUpperCase();
        }
        if (colour) out = { side, colour, pt: (Number.isFinite(sz) ? sz : 4) / 8, styleId };
      }
    }
    return out;
  }

  paragraphs(root: XmlNode): ParaText[] {
    const out: ParaText[] = [];
    for (const p of descendants(root, 'p')) {
      const pPr = child(p, 'pPr');
      const styleId = attr(pPr ? child(pPr, 'pStyle') : undefined, 'val') ?? 'Normal';
      const runs: ParaText['runs'] = [];
      const walk = (node: XmlNode): void => {
        for (const c of node.children) {
          const local = c.tag.replace(/^.*:/, '');
          if (local === 'r') {
            const rPr = child(c, 'rPr');
            let text = '';
            for (const k of c.children) {
              const kl = k.tag.replace(/^.*:/, '');
              if (kl === 't') text += nodeText(k);
              else if (kl === 'tab') text += '\t';
              else if (kl === 'br' || kl === 'cr') text += '\n';
            }
            if (text) runs.push({ text, rPr, styleId });
          } else if (local === 'hyperlink' || local === 'smartTag' || local === 'sdt' || local === 'sdtContent' || local === 'ins') {
            walk(c);
          }
        }
      };
      walk(p);
      const info = this.paraInfo(styleId, pPr);
      out.push({ text: runs.map((r) => r.text).join(''), runs, styleId, jc: info.jc, node: p });
    }
    return out;
  }

  pictures(part: string): { part: string; bytes: Buffer; jc: string }[] {
    const root = this.xml(part);
    const rels = this.rels(part);
    const out: { part: string; bytes: Buffer; jc: string }[] = [];
    const ps = descendants(root, 'p');
    for (const p of ps) {
      const pPr = child(p, 'pPr');
      const styleId = attr(pPr ? child(pPr, 'pStyle') : undefined, 'val') ?? 'Normal';
      const jc = this.paraInfo(styleId, pPr).jc;
      for (const blip of descendants(p, 'blip')) {
        const id = attr(blip, 'embed');
        const rel = id ? rels[id] : undefined;
        if (rel && this.entries.has(rel.target)) out.push({ part: rel.target, bytes: this.media(rel.target), jc });
      }
    }
    return out;
  }
}
