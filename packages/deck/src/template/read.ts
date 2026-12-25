// template read: learn a look from a company's PowerPoint file into a new folder.
import fs from 'node:fs';
import path from 'node:path';
import { CliExit } from '../fail.ts';
import { OURS_DIR, resolveTemplate, sha256, stableJson, frameHash, LOOK_FILE } from './load.ts';
import { excludedLayouts } from './fit.ts';
import { PAYLOAD } from '../config.ts';
import { isFamilyName, isWeightValue, terminalText } from './writers.ts';
import { Pptx, CANVAS_H, CANVAS_W, isDarkColour, luminance, type PptxHolder, type PptxShape, type PptxSheet } from './pptx.ts';
import { attr, child, descendants, nodeText } from './xml.ts';
import { ZipRefusal } from './zip.ts';
import { renderPdfPages } from './pages.ts';
import { softRole, type SoftName } from './soft.ts';
import { visibleLogoSlot } from './media.ts';
import { placeDerivedClosingRule } from './closing.ts';
import { deriveShell } from './shell.ts';
import { completeLook } from './ready.ts';
import { learnDocx } from './docx.ts';
import { learnPdf } from './pdf.ts';
import { inferFaceClass } from './standins.ts';
import { pptxStructure } from './outline.ts';
import { structureLines } from './structure.ts';
import { logoFileIssue, missingPagesCommand, missingPagesNote } from './check.ts';
import type { Box, BoxValue, FrameJson, FrameKind, FrameShape, KindName, LookJson, MaterialJson, Value } from './types.ts';
import { ALL_KIND_NAMES, KIND_NAMES, TITLE_PX } from './types.ts';

const SLOT_ROLE: Record<string, string> = {
  dk1: 'ink', lt1: 'white', dk2: 'quiet', lt2: 'paper', accent1: 'accent', accent2: 'deep',
  accent3: 'mid', accent4: 'pale', accent5: 'mist', accent6: 'whisper', hlink: 'focus', folHlink: 'press',
};
const ROLE_ORDER = ['ink', 'white', 'quiet', 'paper', 'accent', 'deep', 'mid', 'pale', 'mist', 'whisper', 'focus', 'press'];

function slugName(file: string): string {
  let base = path.basename(file).replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  base = base.replace(/-template$/, '');
  return base || 'their-look';
}
function titleCase(id: string): string {
  return id.split('-').map((w) => w ? w[0]!.toUpperCase() + w.slice(1) : w).join(' ');
}
function quoteFamily(name: string): string {
  return /^[A-Za-z][\w-]*$/.test(name) ? name : `"${name.replace(/"/g, '')}"`;
}
function stackFamily(stack: string, from: string, to: string): string {
  const plain = (s: string): string => s.trim().replace(/^["']|["']$/g, '').toLowerCase();
  const fromName = plain(from);
  if (!fromName || fromName === plain(to)) return stack;
  return stack.split(',').map((part) => plain(part) === fromName ? quoteFamily(to) : part.trim()).join(',');
}

interface Ctx {
  deck: Pptx;
  refName: (hex: string) => string | null;
  refOf: (hex: string) => string;
  material: MaterialJson;
  pictures: Map<string, Buffer>;
  pictureNames: Map<string, string>;
  logos: Map<string, { light: boolean; dark: boolean }>;
  notDrawn: string[];
  gradientNotes: string[];
}

function refNameFor(deck: Pptx, hex: string): string | null {
  const up = hex.slice(0, 7).toUpperCase();
  for (const role of ROLE_ORDER) {
    const slot = Object.entries(SLOT_ROLE).find(([, r]) => r === role);
    if (slot && deck.theme.slots[slot[0]]?.toUpperCase() === up) return role;
  }
  return null;
}

function insideBox(inner: Box, outer: Box): boolean {
  return inner[0] >= outer[0] && inner[1] >= outer[1] && inner[0] + inner[2] <= outer[0] + outer[2] && inner[1] + inner[3] <= outer[1] + outer[3];
}

function groundUnder(sheets: PptxSheet[], box: Box | null | undefined, fallback: string): string {
  if (!box) return fallback;
  let found = fallback;
  for (const sheet of sheets) {
    for (const s of sheet.shapes) {
      if ((s.kind === 'rect' || s.kind === 'ellipse') && s.fill && insideBox(box, s.box)) found = s.fill;
    }
  }
  return found;
}

function clipBox(b: Box): Box | null {
  const x = Math.max(0, b[0]), y = Math.max(0, b[1]);
  const x2 = Math.min(CANVAS_W, b[0] + b[2]), y2 = Math.min(CANVAS_H, b[1] + b[3]);
  if (x2 <= x || y2 <= y) return null;
  return [x, y, x2 - x, y2 - y];
}

function validBox(b: Box | null): Box {
  if (!b) return [0, CANVAS_H, 0, 0];
  const x = Math.max(0, Math.min(CANVAS_W, b[0])), y = Math.max(0, Math.min(CANVAS_H, b[1]));
  const w = Math.max(0, Math.min(CANVAS_W - x, b[2])), h = Math.max(0, Math.min(CANVAS_H - y, b[3]));
  return [x, y, w, h];
}

function mergeHolder(base: PptxHolder | undefined, over: PptxHolder | undefined): PptxHolder | undefined {
  if (!base) return over;
  if (!over) return base;
  const nonEmpty = <K extends keyof PptxHolder>(k: K): PptxHolder[K] => {
    const v = over[k];
    return (v === null || v === undefined || v === '' || v === false) ? base[k] : v;
  };
  return {
    type: over.type || base.type, name: over.name || base.name, idx: over.idx ?? base.idx, box: over.box ?? base.box, anchor: over.anchor !== 'top' ? over.anchor : base.anchor,
    align: over.align || base.align, sizePx: nonEmpty('sizePx'), bold: Boolean(over.bold || base.bold), face: over.face ?? base.face,
    caps: Boolean(over.caps || base.caps), colour: nonEmpty('colour'), fill: nonEmpty('fill'), geom: nonEmpty('geom'),
    text: over.text || base.text,
  };
}

function pickHolder(list: PptxHolder[] | undefined, base?: PptxHolder): PptxHolder | undefined {
  if (!list?.length) return base;
  const ordered = [...list].sort((a, b) => (a.idx ?? 999) - (b.idx ?? 999));
  const chosen = (base && base.idx !== null ? ordered.find((h) => h.idx === base.idx) : undefined) ?? ordered.find((h) => h.idx === 1) ?? ordered[0];
  return mergeHolder(base, chosen);
}

function hold(ctx: Ctx, layout: PptxSheet | null, types: string[], withMaster: boolean): PptxHolder | undefined {
  for (const type of types) {
    const list = layout?.holders[type];
    const declared = Boolean(list?.length);
    // A layout that declares a placeholder (even empty) inherits its master position and style; a layout that hides
    // the master and declares none has none.
    const base = (withMaster || declared) ? ctx.deck.master.holders[type]?.[0] : undefined;
    const merged = pickHolder(list, base);
    if (merged) return merged;
  }
  return undefined;
}

function sheetsOf(ctx: Ctx, layout: PptxSheet | null): PptxSheet[] {
  if (!layout) return [ctx.deck.master];
  return layout.own ? [layout] : [ctx.deck.master, layout];
}

function groundOf(ctx: Ctx, layout: PptxSheet | null): string {
  const g = (layout && layout.ground) ?? ctx.deck.master.ground ?? ctx.deck.theme.slots['lt1'] ?? '#FFFFFF';
  return g;
}

function isFullPhoto(layout: PptxSheet): boolean {
  return layout.shapes.some((s) => s.kind === 'picture' && s.box[2] >= CANVAS_W * 0.95 && s.box[3] >= CANVAS_H * 0.95);
}

function kindDark(layout: PptxSheet | null, groundHex: string, title: PptxHolder | undefined): boolean {
  if (layout && isFullPhoto(layout) && title?.colour && luminance(title.colour) > 0.6) return true;
  return isDarkColour(groundHex);
}

function logoBySize(part: string, box: Box): boolean {
  const base = part.split('/').pop() ?? '';
  if (/logo/i.test(base)) return true;
  const w = box[2], h = box[3];
  return h <= CANVAS_H * 0.15 && (w <= CANVAS_W * 0.35 || w / Math.max(1, h) >= 2);
}

function safeMediaName(part: string): string {
  const base = (part.split('/').pop() ?? 'image').replace(/[^A-Za-z0-9._-]+/g, '-');
  return base.replace(/^[-.]+/, '') || 'image';
}

function uniquePictureName(ctx: Ctx, preferred: string): string {
  if (!ctx.pictures.has(preferred)) return preferred;
  const slash = preferred.lastIndexOf('/'), dot = preferred.lastIndexOf('.');
  const stem = dot > slash ? preferred.slice(0, dot) : preferred;
  const ext = dot > slash ? preferred.slice(dot) : '';
  let n = 2, name = `${stem}-${n}${ext}`;
  while (ctx.pictures.has(name)) name = `${stem}-${++n}${ext}`;
  return name;
}

function mediaPictureName(ctx: Ctx, part: string): string {
  const hit = ctx.pictureNames.get(part);
  if (hit) return hit;
  const name = uniquePictureName(ctx, `pictures/${safeMediaName(part)}`);
  ctx.pictureNames.set(part, name);
  ctx.pictures.set(name, ctx.deck.media(part));
  return name;
}

function addShape(ctx: Ctx, shape: PptxShape, kind: string, shapes: FrameShape[], boxes: Box[], pictures: { file: Value<string>; box: BoxValue; fit?: Value<'cover' | 'contain'> }[], fixed: { box: BoxValue; text: Value<string>; color?: Value<string>; align?: Value<'left' | 'center' | 'right'> }[]): void {
  if (shape.kind === 'text') {
    if (shape.text && shape.text.trim()) {
      const raw = (shape.align ?? '').toLowerCase();
      const align: 'left' | 'center' | 'right' = /^(ctr|center)$/.test(raw) ? 'center' : /^(r|right)$/.test(raw) ? 'right' : 'left';
      fixed.push({ box: { box: validBox(shape.box), from: 'read' }, text: { value: shape.text.trim(), from: 'read' }, ...(shape.colour ? { color: { value: ctx.refOf(shape.colour), from: 'read' as const } } : {}), align: { value: align, from: 'read', measure: { align: shape.align ?? 'left' } } });
    }
    return;
  }
  if (shape.kind === 'picture') {
    const part = shape.part!;
    if (logoBySize(part, shape.box)) {
      const b = validBox(shape.box);
      if (b[2] > 0 && b[3] > 0) boxes.push(b);
      const use = ctx.logos.get(part) ?? { light: false, dark: false };
      if (kind === 'dark' || kind === 'cover' || kind === 'closing') { /* recorded by the caller through kind dark flag */ }
      ctx.logos.set(part, use);
      return;
    }
    const clipped = clipBox(shape.box) ?? shape.box;
    const name = mediaPictureName(ctx, part);
    const fit: Value<'cover' | 'contain'> = { value: shape.box[2] >= CANVAS_W * 0.3 || shape.box[3] >= CANVAS_H * 0.6 ? 'cover' : 'contain', from: 'ours' };
    pictures.push({ file: { value: name, from: 'read' }, box: { box: validBox(clipped), from: 'read' }, fit });
    return;
  }
  if (shape.kind === 'arc') {
    if (!shape.stroke) { ctx.notDrawn.push('an arc without a colour is not drawn'); return; }
    const b = validBox(shape.box);
    if (b[2] <= 0 || b[3] <= 0) return;
    const round = /^(rnd|round)$/i.test(shape.lineCap ?? '');
    shapes.push({
      rect: { box: b, from: 'read' },
      fill: { value: ctx.refOf(shape.stroke), from: 'read' },
      arc: {
        from: { value: Math.round((shape.arc?.[0] ?? 270) * 10) / 10, from: 'read' },
        to: { value: Math.round((shape.arc?.[1] ?? 0) * 10) / 10, from: 'read' },
        weight: { value: Math.round(Math.max(1, shape.width ?? 1) * 100) / 100, from: 'read' },
        round: { value: round, from: 'read' },
      },
    });
    return;
  }
  if (shape.kind === 'line') {
    if (!shape.stroke) { ctx.notDrawn.push('a line without a colour is not drawn'); return; }
    const t = Math.max(1, Math.round(shape.width ?? 1));
    const horizontal = shape.box[2] >= shape.box[3] && shape.box[3] <= 3;
    const vertical = shape.box[3] > shape.box[2] && shape.box[2] <= 3;
    if (!horizontal && !vertical) { ctx.notDrawn.push('a diagonal line is not drawn'); return; }
    const box: Box = horizontal ? [shape.box[0], shape.box[1] - Math.floor(t / 2), shape.box[2], t] : [shape.box[0] - Math.floor(t / 2), shape.box[1], t, shape.box[3]];
    const c = clipBox(box);
    if (!c) return;
    shapes.push({ rect: { box: c, from: 'read' }, fill: { value: ctx.refOf(shape.stroke), from: 'read' } });
    return;
  }
  const visible = clipBox(shape.box);
  if (!visible) { ctx.notDrawn.push(`a ${shape.kind} shape outside the slide is not drawn`); return; }
  // A solid fill keeps its opacity: a colour with alpha stays an 8-digit hex, using its role's base colour.
  const solidRef = (raw: string): string => {
    const m = /^#([0-9A-Fa-f]{6})([0-9A-Fa-f]{2})$/i.exec(raw);
    if (!m || m[2]!.toUpperCase() === 'FF') return ctx.refOf(raw);
    const base = '#' + m[1]!;
    const role = ctx.refOf(base);
    const hex = role.startsWith('#') ? base.toUpperCase() : '#' + String(ctx.material.colors[role]?.value ?? base).slice(1, 7).toUpperCase();
    return hex + m[2]!.toUpperCase();
  };
  // Keep the shape's own box, even where it bleeds off the canvas: clipping it would turn their circle into an oval.
  const box: Box = shape.box.map((v) => Math.round(v * 100) / 100) as Box;
  if (shape.kind === 'gradient') {
    const rawStops = shape.stops ?? [];
    if (!rawStops.length || rawStops.some((s) => !/^#[0-9A-Fa-f]{6}$/.test(s.colour) || !Number.isFinite(s.pos) || !Number.isFinite(s.alpha))) {
      ctx.gradientNotes.push('theirs: a gradient fill that could not be read is not drawn.');
      return;
    }
    const last = rawStops[rawStops.length - 1]!;
    const lastAlpha = last.alpha < 1 ? Math.round(Math.max(0, Math.min(1, last.alpha)) * 255).toString(16).padStart(2, '0').toUpperCase() : '';
    const cssAngle = (((shape.angle ?? 90) + 90) % 360 + 360) % 360;
    const out: FrameShape = {
      rect: { box, from: 'read' },
      fill: { value: solidRef(last.colour + lastAlpha), from: 'read' },
      gradient: {
        angle: { value: Math.round(cssAngle * 10) / 10, from: 'read' },
        stops: rawStops.map((s) => ({
          color: { value: ctx.refOf(s.colour), from: 'read' },
          alpha: { value: Math.round(Math.max(0, Math.min(1, s.alpha)) * 1000) / 1000, from: 'read' },
          at: { value: Math.round(s.pos * 10) / 10, from: 'read' },
        })),
      },
    };
    shapes.push(out);
    return;
  }
  let fill = shape.fill ?? '#000000';
  const out: FrameShape = { rect: { box, from: 'read' }, fill: { value: solidRef(fill), from: 'read' } };
  if (shape.kind === 'ellipse') out.ellipse = { value: true, from: 'read' };
  else if (shape.radius) out.radius = { value: `${shape.radius}px`, from: 'read' };
  shapes.push(out);
}

interface KindBuild {
  kind: FrameKind;
  sheets: PptxSheet[];
  groundHex: string;
  dark: boolean;
  title: PptxHolder | undefined;
  body: PptxHolder | undefined;
  footer: PptxHolder | undefined;
  sub: PptxHolder | undefined;
}

function pairOf(ctx: Ctx, entry: PptxHolder | undefined, ground: Value<string>, dark: boolean): { color: Value<string>; ground: Value<string>; from: 'read' | 'ours' } {
  if (entry?.colour) {
    return { color: { value: ctx.refOf(entry.colour), from: 'read' }, ground: { ...ground }, from: ground.from === 'read' ? 'read' : 'ours' };
  }
  // No holder states a colour: the master's text style (tx1 through the colour map) is what the file draws,
  // and the pair is theirs when it holds on that ground. When it does not, the pair is ours and must hold.
  const groundHex = colourHexOf(ctx.material, ground.value);
  if (ctx.deck.otherColour) {
    const ratio = groundHex ? contrastRatio(ctx.deck.otherColour, groundHex) : null;
    if (ratio === null || ratio >= 4.5 - 1e-9) {
      return { color: { value: ctx.refOf(ctx.deck.otherColour), from: 'read' }, ground: { ...ground }, from: ground.from === 'read' ? 'read' : 'ours' };
    }
  }
  if (groundHex) {
    for (const role of [dark ? 'on-deep' : 'ink', 'on-deep', 'ink', 'white', 'paper', 'quiet']) {
      const hex = colourHexOf(ctx.material, role);
      const cr = hex ? contrastRatio(hex, groundHex) : null;
      if (cr !== null && cr >= 4.5 - 1e-9) {
        return { color: { value: role, from: 'ours' }, ground: { ...ground }, from: 'ours' };
      }
    }
  }
  const fallback = dark ? 'on-deep' : 'ink';
  return { color: { value: fallback, from: 'ours' }, ground: { ...ground }, from: 'ours' };
}

function titleAnchor(a: string | undefined): 'top' | 'middle' | 'bottom' {
  const v = (a ?? 'top').toLowerCase();
  if (v === 'ctr' || v === 'center' || v === 'middle') return 'middle';
  if (v === 'b' || v === 'bottom') return 'bottom';
  return 'top';
}

// The words their section slide gives each placeholder, by type and idx, for the chapter number's own text there.
function slidePlaceholderTexts(deck: Pptx, layoutPart: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const sp of deck.slideParts) {
    if (!Object.values(deck.rels(sp)).includes(layoutPart)) continue;
    const root = deck.xml(sp);
    for (const node of descendants(root, 'sp')) {
      const ph = descendants(node, 'ph')[0];
      if (!ph) continue;
      const type = attr(ph, 'type') ?? 'body', idx = attr(ph, 'idx') ?? '';
      const text = descendants(node, 't').map(nodeText).join('').trim();
      if (text) out.set(`${type}|${idx}`, text);
    }
  }
  return out;
}

function buildKind(ctx: Ctx, kindName: KindName, layout: PptxSheet | null, withMaster: boolean, fallback: KindBuild | null): KindBuild {
  const coverLike = kindName === 'cover' || kindName === 'closing';
  const title = hold(ctx, layout, coverLike ? ['ctrTitle', 'title'] : ['title'], withMaster);
  const sub = hold(ctx, layout, coverLike ? ['subTitle', 'body'] : ['subTitle', 'body'], withMaster);
  const footer = hold(ctx, layout, ['ftr'], withMaster);
  const number = hold(ctx, layout, ['sldNum'], withMaster);
  const photoDark = Boolean(layout && isFullPhoto(layout) && layout.ground === null && title?.colour && luminance(title.colour) > 0.6 && kindName !== 'cover');
  const groundHex = photoDark ? (ctx.deck.theme.slots['dk1'] ?? '#1A1A1A') : groundOf(ctx, layout);
  const dark = photoDark || kindDark(layout, groundHex, title);
  const gName = ctx.refOf(groundHex);
  const ground: Value<string> = { value: gName, from: 'read' };
  const titleBox: Box = validBox(title?.box ?? fallback?.kind.title.box ?? ctx.deck.master.holders['title']?.[0]?.box ?? null);
  const bodyBox: Box = validBox(
    kindName === 'content' ? (hold(ctx, layout, ['body'], withMaster)?.box ?? null)
      : coverLike ? (sub?.box ?? title?.box ?? null)
        : (sub?.box ?? bodyOf(ctx, layout, withMaster)?.box ?? fallback?.kind.body.box ?? title?.box ?? null));
  const footerBox: Box = validBox(footer?.box ?? fallback?.kind.source.box ?? number?.box ?? bodyBox);
  const labelBox: Box = validBox(footer?.box ?? fallback?.kind.label.box ?? [bodyBox[0], Math.min(CANVAS_H, bodyBox[1] + bodyBox[3]), bodyBox[2], 24]);
  const pageBox: Box = validBox(number?.box ?? fallback?.kind.page.box ?? [CANVAS_W - 140, CANVAS_H - 34, 60, 24]);
  const sheets = sheetsOf(ctx, layout);
  const shapes: FrameShape[] = [], boxes: Box[] = [], pictures: { file: Value<string>; box: BoxValue; fit?: Value<'cover' | 'contain'> }[] = [], fixed: { box: BoxValue; text: Value<string>; color?: Value<string>; align?: Value<'left' | 'center' | 'right'> }[] = [];
  for (const sheet of sheets) {
    for (const shape of sheet.shapes) {
      if (shape.kind === 'picture' && shape.part && logoBySize(shape.part, shape.box)) {
        const use = ctx.logos.get(shape.part) ?? { light: false, dark: false };
        const logoGround = groundUnder(sheets, shape.box, groundHex);
        if (isDarkColour(logoGround)) use.dark = true; else use.light = true;
        ctx.logos.set(shape.part, use);
      }
      addShape(ctx, shape, kindName, shapes, boxes, pictures, fixed);
    }
    for (const s of sheet.skipped) ctx.notDrawn.push(s);
  }
  // A layout that hides the master still inherits the master placeholder's own shape (the slide number circle).
  if (layout?.own && number?.fill && number.box) {
    const b = validBox(number.box);
    if (b[2] > 0 && b[3] > 0 && !shapes.some((s) => s.rect.box.every((v, i) => v === b[i]))) {
      shapes.push({ rect: { box: b, from: 'read' }, fill: { value: ctx.refOf(number.fill), from: 'read' }, ...(number.geom === 'ellipse' ? { ellipse: { value: true, from: 'read' } } : {}) });
    }
  }
  // Words of a page's body are never carried into a deck: a text shape stays frame only as a tagline beside their logo.
  const nearLogo = (b: Box): boolean => boxes.some((l) => {
    const gapX = Math.max(0, Math.max(l[0], b[0]) - Math.min(l[0] + l[2], b[0] + b[2]));
    const gapY = Math.max(0, Math.max(l[1], b[1]) - Math.min(l[1] + l[3], b[1] + b[3]));
    return gapX <= 48 && gapY <= 48;
  });
  // Footer words written as a plain text box stay in the footer band; body words away from logo and footer still go.
  const footerBandTop = Math.min(labelBox[1], footerBox[1]) - 24;
  // Only words whose whole box lies in the footer band stay: a box that merely reaches up into it is body words.
  const inFooterBand = (b: Box): boolean => b[1] >= footerBandTop - 1 && b[1] + b[3] <= CANVAS_H + 1 && b[2] > 0 && b[3] > 0;
  const fixedKept = fixed.filter((f) => !f.text.value.trim() || nearLogo(f.box.box) || inFooterBand(f.box.box));
  fixed.length = 0;
  fixed.push(...fixedKept);
  const labelText = footer?.text ?? '';
  const footerAlignRaw = (footer?.align ?? '').toLowerCase();
  const labelAlign: 'left' | 'center' | 'right' = /^(ctr|center)$/.test(footerAlignRaw) ? 'center' : /^(r|right)$/.test(footerAlignRaw) ? 'right' : 'left';
  const label: FrameKind['label'] = { box: labelBox, text: { value: labelText, from: labelText ? 'read' : 'ours' }, from: 'read', ...(footer ? { align: { value: labelAlign, from: 'read' as const } } : {}) };
  let sourceBox: Box = footerBox;
  if (labelText) {
    const overlap = !(sourceBox[0] + sourceBox[2] <= labelBox[0] || labelBox[0] + labelBox[2] <= sourceBox[0]);
    if (overlap) {
      const above: Box = [bodyBox[0], Math.max(bodyBox[1] + bodyBox[3] + 4, labelBox[1] - 28), bodyBox[2], 24];
      sourceBox = validBox(above[1] + above[3] <= labelBox[1] ? above : [bodyBox[0], labelBox[1], Math.max(80, labelBox[0] - bodyBox[0] - 16), labelBox[3]]);
    }
  }
  // Each page kind's title alignment is read from its own layout (falling back to the deck's title style).
  const titleAlignRaw = (title?.align ?? '').toLowerCase();
  const kindAlign: 'left' | 'center' = /^(ctr|center)$/.test(titleAlignRaw) ? 'center' : /^(l|left)$/.test(titleAlignRaw) ? 'left' : (/^(ctr|center)$/i.test(ctx.deck.titleAlign) ? 'center' : 'left');
  // On a section page, their chapter number's own box, alignment, anchor and colour are read when the layout has one.
  let chapterNumber: FrameKind['number'];
  if (kindName === 'section' && layout) {
    const layoutPart = ctx.deck.layoutParts[ctx.deck.layouts.indexOf(layout)];
    const slideText = layoutPart ? slidePlaceholderTexts(ctx.deck, layoutPart) : new Map<string, string>();
    const chosenBody = hold(ctx, layout, ['body'], withMaster) ?? sub;
    const candidates: { type: string; h: PptxHolder; digits: boolean; named: boolean; slideDigits: boolean }[] = [];
    for (const [type, list] of Object.entries(layout.holders)) {
      if (type === 'sldNum' || type === 'ftr' || type === 'dt' || type === 'title' || type === 'ctrTitle') continue;
      for (const h of list) {
        if (h === title || h === chosenBody || h === sub) continue;
        if (!h.box || h.box[2] <= 0 || h.box[3] <= 0) continue;
        const onSlide = (slideText.get(`${h.type}|${h.idx ?? ''}`) ?? '').trim();
        const own = (h.text ?? '').trim();
        candidates.push({ type, h, digits: /^\d{1,3}$/.test(own), named: /\bnumber\b/i.test(h.name ?? ''), slideDigits: /^\d{1,3}$/.test(onSlide) });
      }
    }
    const pick = candidates.find((c) => c.slideDigits) ?? candidates.find((c) => c.digits) ?? candidates.find((c) => c.named);
    if (pick) {
      const h = pick.h;
      const rawAlign = (h.align ?? '').toLowerCase();
      const align: 'left' | 'center' | 'right' = /^(ctr|center)$/.test(rawAlign) ? 'center' : /^(r|right)$/.test(rawAlign) ? 'right' : 'left';
      chapterNumber = {
        box: { box: validBox(h.box), from: 'read' },
        align: { value: align, from: 'read' },
        anchor: { value: titleAnchor(h.anchor), from: 'read' },
        color: h.colour
          ? { value: /^#[0-9A-Fa-f]{8}$/.test(h.colour) && h.colour.slice(7).toUpperCase() !== 'FF' ? h.colour : ctx.refOf(h.colour), from: 'read' }
          : { value: dark ? 'on-deep' : 'ink', from: 'ours' },
      };
    }
  }
  let coverLabelAbove: FrameKind['labelAbove'];
  if (coverLike) {
    interface LabelCand { box: Box; colour: string; caps: boolean; trackingEm: number | null; text: string }
    const cands: LabelCand[] = [];
    const aboveTitle = (b: Box): boolean => b[1] + b[3] <= titleBox[1] + 8 && b[1] >= 0;
    if (layout) {
      for (const [type, list] of Object.entries(layout.holders)) {
        if (type === 'title' || type === 'ctrTitle' || type === 'ftr' || type === 'sldNum' || type === 'dt') continue;
        for (const h of list) {
          if (!h.box || !h.colour || !h.text.trim() || !aboveTitle(h.box)) continue;
          cands.push({ box: h.box, colour: h.colour, caps: Boolean(h.caps), trackingEm: h.trackingEm ?? null, text: h.text });
        }
      }
      for (const sh of layout.shapes) {
        if (sh.kind === 'text' && sh.colour && sh.text?.trim() && aboveTitle(sh.box)) {
          cands.push({ box: sh.box, colour: sh.colour, caps: Boolean(sh.caps), trackingEm: sh.trackingEm ?? null, text: sh.text });
        }
      }
    }
    cands.sort((a, b) => (b.box[1] + b.box[3]) - (a.box[1] + a.box[3]) || b.text.length - a.text.length);
    const pick = cands[0];
    if (pick) {
      const letters = [...pick.text].filter((c) => /\p{L}/u.test(c)).join('');
      const textCaps = letters.length > 0 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
      const em = pick.trackingEm && pick.trackingEm > 0 ? Number(pick.trackingEm.toFixed(3)) : 0;
      coverLabelAbove = {
        color: { value: ctx.refOf(pick.colour), from: 'read' },
        caps: { value: pick.caps || textCaps, from: 'read' },
        tracking: { value: `${em}em`, from: 'read', measure: { em, text: pick.text.slice(0, 40) } },
      };
    }
  }
  if (kindName === 'cover' && coverLabelAbove) {
    fixed.push({ box: { box: [0, 0, 1, 1], from: 'read' }, text: { value: '', from: 'ours' }, color: JSON.parse(JSON.stringify(coverLabelAbove.color)) as Value<string> });
  }
  const frame: FrameKind = {
    ground, dark: { value: dark, from: 'read' },
    title: { box: titleBox, from: 'read', align: { value: kindAlign, from: 'read' }, ...(title ? { anchor: { value: titleAnchor(title.anchor), from: 'read' as const } } : {}) },
    body: { box: bodyBox, from: 'read' },
    logos: boxes.map((b) => ({ box: b, from: 'read' })),
    label,
    titleMark: null,
    page: { box: pageBox, from: 'read' },
    ...(number ? { pageStyle: {
      color: number.colour ? { value: ctx.refOf(number.colour), from: 'read' as const }
        : (() => {
          if (ctx.deck.otherColour) {
            const ratio = contrastRatio(ctx.deck.otherColour, groundHex);
            if (ratio === null || ratio >= 4.5 - 1e-9) return { value: ctx.refOf(ctx.deck.otherColour), from: 'read' as const };
          }
          for (const role of [dark ? 'on-deep' : 'ink', 'on-deep', 'ink', 'white', 'paper', 'quiet']) {
            const hex = colourHexOf(ctx.material, role);
            const cr = hex ? contrastRatio(hex, groundHex) : null;
            if (cr !== null && cr >= 4.5 - 1e-9) return { value: role, from: 'ours' as const };
          }
          return { value: dark ? 'on-deep' : 'ink', from: 'ours' as const };
        })(),
      align: { value: (/^(ctr|center)$/i.test(number.align) ? 'center' : /^(r|right)$/i.test(number.align) ? 'right' : 'left') as 'left' | 'center' | 'right', from: 'read' as const },
      weight: { value: number.bold ? 700 : 400, from: 'read' as const },
      face: number.face
        ? {
          value: ctx.deck.theme.major && number.face.toLowerCase() === ctx.deck.theme.major.toLowerCase() ? 'display' : (ctx.deck.theme.minor && number.face.toLowerCase() === ctx.deck.theme.minor.toLowerCase() ? 'sans' : 'display'),
          from: 'read' as const, measure: { face: number.face },
        }
        : { value: 'sans' as const, from: 'ours' as const, measure: { face: '(unstated)' } },
    } } : {}),
    source: { box: sourceBox, from: 'read' },
    shapes, pictures,
    ...(fixed.length ? { fixed } : {}),
    ...(chapterNumber ? { number: chapterNumber } : {}),
    ...(coverLabelAbove ? { labelAbove: coverLabelAbove } : {}),
  };
  return { kind: frame, sheets, groundHex, dark, title, body: hold(ctx, layout, ['body'], withMaster) ?? sub, footer, sub };
}

function bodyOf(ctx: Ctx, layout: PptxSheet | null, withMaster: boolean): PptxHolder | undefined {
  return hold(ctx, layout, ['body'], withMaster);
}

function buildTableForm(deck: Pptx): { found: boolean; form: 'rules' | 'fill' | 'grid' | 'zebra'; headBold: boolean; head: { fill?: string; ink?: string; rule?: string } } {
  const t = deck.tableSample();
  if (!t.found) return { found: false, form: 'rules', headBold: false, head: {} };
  let form: 'rules' | 'fill' | 'grid' | 'zebra' = 'rules';
  if (t.vertical) form = 'grid';
  else if (t.headFill && (t.band || t.cellFill)) form = 'zebra';
  else if (t.headFill) form = 'fill';
  return { found: true, form, headBold: Boolean(t.headBold), head: { ...(t.headFill ? { fill: t.headFill } : {}), ...(t.headInk ? { ink: t.headInk } : {}), ...(t.headRule ? { rule: t.headRule } : t.headFill ? { rule: t.headFill } : {}) } };
}

function collectWeights(deck: Pptx): { major: Set<string>; minor: Set<string> } {
  const major = new Set<string>(['700']), minor = new Set<string>(['400']);
  for (const part of [deck.masterPart, ...deck.layoutParts, ...deck.slideParts]) {
    const root = deck.xml(part);
    for (const r of [...descendants(root, 'rPr'), ...descendants(root, 'defRPr')]) {
      const latin = child(r, 'latin');
      const face = latin ? (attr(latin, 'typeface') ?? '') : '';
      const bold = attr(r, 'b') === '1';
      if (face === '+mj-lt') major.add(bold ? '700' : '400');
      else if (face === '+mn-lt') minor.add(bold ? '700' : '400');
      else if (face === deck.theme.major && bold) major.add('700');
      else if (face === deck.theme.minor && bold) minor.add('700');
    }
  }
  return { major, minor };
}

export interface ReadResult {
  look: LookJson;
  pictures: Map<string, Buffer>;
  summary: string[];
  notes: string[];
  slideCount: number;
  pageKinds?: KindName[];
}

export function learnPptx(file: string, bytes: Buffer): ReadResult {
  const deck = new Pptx(path.basename(file), bytes);
  const general = resolveTemplate(OURS_DIR);
  const material: MaterialJson = JSON.parse(JSON.stringify(general.material)) as MaterialJson;
  const refName = (hex: string): string | null => refNameFor(deck, hex);
  let refOf = (hex: string): string => refName(hex) ?? hex;
  const notDrawn: string[] = [];
  const ctx: Ctx = { deck, refName, refOf, material, pictures: new Map(), pictureNames: new Map(), logos: new Map(), notDrawn, gradientNotes: [] };

  // Theme colours: fixed roles read from the theme slots, and the theme's own slot names kept in material.theme.
  for (const [slot, role] of Object.entries(SLOT_ROLE)) {
    const hex = deck.theme.slots[slot];
    if (hex) material.colors[role] = { value: hex, from: 'read' };
  }
  if (deck.theme.slots['lt1']) material.colors['on-deep'] = { value: deck.theme.slots['lt1']!, from: 'read' };
  if (deck.theme.slots['accent1']) material.colors['emphasis'] = { value: deck.theme.slots['accent1']!, from: 'read' };
  // Chart series colours, in the order their first chart draws them; without a chart, the theme accents in order.
  const chartSeries = deck.chartSeriesColours();
  const themeAccents = ['accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6']
    .map((slot) => deck.theme.slots[slot]).filter((x): x is string => Boolean(x));
  const seenSeries = new Set<string>();
  const series: string[] = [];
  for (const hex of [...chartSeries, ...themeAccents]) {
    const up = hex.slice(0, 7).toUpperCase();
    if (!seenSeries.has(up)) { seenSeries.add(up); series.push(up); }
  }
  for (let i = 0; i < 4; i++) {
    if (series[i]) material.colors[`part-${i + 1}`] = { value: series[i]!, from: 'read' };
  }
  material.theme = {
    name: { value: deck.theme.name, from: 'read' },
    colourScheme: { value: deck.theme.colourScheme, from: 'read' },
    slots: Object.fromEntries(Object.entries(deck.theme.slots).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, { value: v, from: 'read' as const }])),
    custom: deck.theme.custom.map((c) => ({ name: { value: c.name, from: 'read' as const }, value: { value: c.hex, from: 'read' as const } })),
  };
  // The soft names hold only soft colours of theirs; otherwise they take our tint, and their colour stays unchanged.
  const layouts = deck.layouts;
  const plain = layouts.find((l) => l.type === 'obj' && !l.own) ?? layouts.find((l) => l.type === 'obj') ?? layouts[0] ?? null;
  const softNotes: string[] = [];
  const lostSoftPart = new Map<string, string>();
  const contentGroundHex = plain ? groundOf(ctx, plain) : (deck.theme.slots['lt1'] ?? '#FFFFFF');
  const drawnHexes = deck.drawnColours();
  for (const name of ['pale', 'mist', 'whisper'] as SoftName[]) {
    const entry = material.colors[name];
    if (!entry || entry.from !== 'read') continue;
    const slot = Object.entries(SLOT_ROLE).find(([, r]) => r === name)?.[0] ?? name;
    const partRole = ['part-1', 'part-2', 'part-3', 'part-4'].find((r) => material.colors[r]?.value?.slice(0, 7).toUpperCase() === entry.value.slice(0, 7).toUpperCase());
    const out = softRole({
      name, theirHex: entry.value, groundHex: contentGroundHex,
      midHex: material.colors.mid?.value ?? entry.value,
      accentHex: material.colors.accent?.value ?? material.colors.mid?.value ?? entry.value,
      inkHex: material.colors.ink?.value ?? '#000000',
      wordHex: isDarkColour(contentGroundHex) ? (material.colors['on-deep']?.value ?? '#FFFFFF') : (material.colors.ink?.value ?? '#000000'),
      theirLabel: `${slot} ${entry.value}`,
      stays: partRole ? `stays as ${partRole}` : `stays in the theme slot ${slot}`,
      drawn: drawnHexes.has(entry.value.slice(0, 7).toUpperCase()),
    });
    if (!out.keep) {
      material.colors[name] = { value: out.value, from: 'ours', measure: { from_colour: entry.value, share: out.share, base: out.base } };
      if (partRole) lostSoftPart.set(entry.value.slice(0, 7).toUpperCase(), partRole);
      if (out.note) softNotes.push(out.note);
    }
  }
  // A colour of theirs that lost a soft name is never changed: it stays as its chart slot, or as its own hex and theme slot.
  const finalRole = (hex: string): string | null => {
    const up = hex.slice(0, 7).toUpperCase();
    const lost = lostSoftPart.get(up);
    if (lost) return lost;
    for (const role of ROLE_ORDER) {
      const v = material.colors[role]?.value;
      if (typeof v === 'string' && v.slice(0, 7).toUpperCase() === up) return role;
    }
    for (const role of ['part-1', 'part-2', 'part-3', 'part-4']) {
      const v = material.colors[role]?.value;
      if (typeof v === 'string' && v.slice(0, 7).toUpperCase() === up) return role;
    }
    return null;
  };
  ctx.refName = finalRole;
  ctx.refOf = (hex: string): string => finalRole(hex) ?? hex;
  refOf = ctx.refOf;

  // Faces and weights from the theme font scheme; a name a writer cannot carry is left out with a line.
  const themeNames = [deck.theme.major, deck.theme.minor, deck.theme.eaMajor, deck.theme.eaMinor];
  if (themeNames.some((name) => name && !isFamilyName(name))) notDrawn.push('a typeface name with characters a look cannot carry was left out');
  const majorName = isFamilyName(deck.theme.major) ? deck.theme.major : '';
  const minorName = isFamilyName(deck.theme.minor) ? deck.theme.minor : '';
  const eaMajor = isFamilyName(deck.theme.eaMajor) ? deck.theme.eaMajor : '';
  const eaMinor = isFamilyName(deck.theme.eaMinor) ? deck.theme.eaMinor : '';
  const families: { family: string; role: 'major' | 'minor' }[] = [];
  if (majorName) families.push({ family: majorName, role: 'major' });
  if (minorName && minorName !== majorName) families.push({ family: minorName, role: 'minor' });
  // East Asian theme faces without a font file stay in the stacks as the system's Chinese face, named in a note; they are not material faces.
  const systemFaces = [...new Set([eaMajor, eaMinor].filter((f) => f && !families.some((x) => x.family === f)))];
  const weights = collectWeights(deck);
  material.faces = families.map(({ family, role }) => {
    const ws = role === 'major' ? [...weights.major] : [...weights.minor];
    if (role === 'major' && deck.theme.major === deck.theme.minor) for (const w of weights.minor) if (!ws.includes(w)) ws.push(w);
    const ordered = ws.map((w) => ({ weight: w, style: 'normal', slug: family.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'face' }))
      .filter((w, i, a) => a.findIndex((x) => x.weight === w.weight) === i);
    return {
      family: { value: family, from: 'read' },
      standIn: { value: false, from: 'read' },
      class: deck.theme.fontClasses[family] ?? { value: 'sans', from: 'ours' },
      weights: ordered.map((w) => ({
        weight: { value: w.weight, from: 'read' }, style: { value: w.style, from: 'read' },
        file: { value: `fonts/${w.slug}-${w.weight.replace(/\s+/g, '-')}.woff2`, from: 'read' },
      })),
    };
  });
  const majorStack = quoteFamily(majorName || minorName || 'sans-serif');
  const minorStack = quoteFamily(minorName || majorName || 'sans-serif');
  // The stacks name their Chinese face: the heading face for display and figures, the text face for body and prose.
  // A Chinese face with no file is drawn by the system's face of the same class: a serif for a serif, a sans for a sans.
  const hanTail = (face: string): string => {
    const cls = inferFaceClass(face) === 'serif' ? 'serif' : 'sans';
    const sys = cls === 'serif' ? ['Songti SC', 'Noto Serif CJK SC', 'SimSun'] : ['PingFang SC', 'Noto Sans CJK SC', 'Microsoft YaHei'];
    return `,${quoteFamily(face)},${sys.map(quoteFamily).join(',')},system-ui,${cls === 'serif' ? 'serif' : 'sans-serif'}`;
  };
  const majorHan = eaMajor || eaMinor || 'Noto Sans SC';
  const minorHan = eaMinor || eaMajor || 'Noto Sans SC';
  material.stacks = {
    sans: { value: minorStack + hanTail(minorHan), from: 'read' },
    display: { value: majorStack + hanTail(majorHan), from: 'read' },
    figure: { value: majorStack + hanTail(majorHan), from: 'read' },
    doc: { value: minorStack + hanTail(minorHan), from: 'read' },
    mono: { ...general.material.stacks.mono! },
  };
  if (general.material.stacks.mono) material.stacks.mono = JSON.parse(JSON.stringify(general.material.stacks.mono)) as Value<string>;

  // Build the four kinds.
  if (!hold(ctx, plain, ['title'], true) || !bodyOf(ctx, plain, true)) {
    throw new CliExit(`${file}: the master has no title or no body placeholder; this file cannot give a frame.`, 1);
  }
  const content = buildKind(ctx, 'content', plain, true, null);
  const coverLayout = layouts.find((l) => l.type === 'title' || 'ctrTitle' in l.holders) ?? null;
  const cover = coverLayout ? buildKind(ctx, 'cover', coverLayout, false, content) : buildKind(ctx, 'cover', plain, true, content);
  let openerLayout = layouts.find((l) => l.type === 'secHead' && kindDark(l, groundOf(ctx, l), hold(ctx, l, ['title'], false))) ?? null;
  if (!openerLayout) openerLayout = layouts.find((l) => l.type === 'secHead') ?? null;
  const section = openerLayout ? buildKind(ctx, 'section', openerLayout, false, content) : buildKind(ctx, 'section', plain, true, content);
  let darkBuild = section.dark ? section : cover.dark ? cover : content.dark ? content : section;
  if (!openerLayout && !cover.dark && !content.dark) darkBuild = cover;
  if (section.dark && openerLayout && !openerLayout.ground) { /* the photograph gives the ground; dk1 is the dark fallback */ }

  // A closing layout is named by whole words only: a phrase anywhere, or one word alone as the whole name.
  const closingTypeSays = (type: string): boolean => /\bclosing\b/i.test((type || '').replace(/[_-]+/g, ' '));
  const closingNamed = (name: string): boolean => {
    const raw = (name || '').trim();
    if (!raw) return false;
    if (/谢谢|感谢|致谢|封底|结束页|尾页/.test(raw)) return true;
    const en = raw.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (/(?:^|[^a-z])(?:thank you|thanks|closing slide|closing page|end slide|end page|back cover)(?:[^a-z]|$)/.test(en)) return true;
    const stripped = en.replace(/[^a-z0-9]+/g, ' ').replace(/\d+/g, ' ').replace(/\b(?:slide|page|layout|title|dark|light)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^(?:closing|close|end|questions|goodbye)$/.test(stripped)) return true;
    const zh = raw.replace(/[\d\s]+/g, '').replace(/[、，。,.:：;；!！?？\-_/\\|·—–()（）\[\]【】{}<>《》“”"'‘’]/g, '').replace(/页$/, '');
    if (/^(?:结束|问答|提问|谢谢|感谢|致谢|封底)$/.test(zh)) return true;
    return false;
  };
  const layoutHasContentPlace = (part: string, sheet: PptxSheet | null): boolean => {
    const holders = sheet?.holders ?? {};
    for (const t of ['body', 'subTitle', 'tbl', 'chart', 'dgm', 'obj']) if ((holders[t]?.length ?? 0) > 0) return true;
    try {
      const root = deck.xml(part);
      if (descendants(root, 'tbl').length || descendants(root, 'chart').length || descendants(root, 'dgm').length) return true;
      if (descendants(root, 'buChar').length || descendants(root, 'buAutoNum').length) return true;
    } catch { return true; }
    return false;
  };
  const layoutOfSlide = (part: string): string | undefined => Object.values(deck.rels(part)).find((p) => /slideLayouts\/slideLayout\d+\.xml$/.test(p));
  // The closing page: a layout whose type or name says closing or end, or the layout of the last slide when it is not the content layout.
  const lastSlidePart = deck.slideParts[deck.slideParts.length - 1];
  const lastLayoutPart = lastSlidePart ? layoutOfSlide(lastSlidePart) : undefined;
  const lastLayout = lastLayoutPart ? deck.layouts[deck.layoutParts.indexOf(lastLayoutPart)] ?? null : null;
  // A layout's name says closing by whole words (English and Chinese); its type says closing whatever its name is.
  let closingLayout = layouts.find((l) => closingTypeSays(l.type) || closingNamed(l.name)) ?? null;
  // The last slide's layout is taken only when no other slide uses it and it has no place for body text, a table, a chart or a list.
  if (!closingLayout && lastLayout && lastLayout !== plain && lastLayoutPart) {
    const usedElsewhere = deck.slideParts.slice(0, -1).some((p) => layoutOfSlide(p) === lastLayoutPart);
    if (!usedElsewhere && !layoutHasContentPlace(lastLayoutPart, lastLayout)) closingLayout = lastLayout;
  }
  let closingDerived = false;
  let closing: KindBuild;
  if (closingLayout) closing = buildKind(ctx, 'closing', closingLayout, false, cover);
  else {
    closingDerived = true;
    closing = { ...cover, kind: JSON.parse(JSON.stringify(cover.kind)) as FrameKind };
    const coverPanelBox = cover.kind.panel?.box.box;
    delete closing.kind.panel;
    delete closing.kind.labelAbove;
    // The closing keeps the cover's rule or bar, logo and footer words; its panel and label above the title are left out.
    closing.kind.shapes = closing.kind.shapes.filter((sh) => !(sh.rect.measure?.place === 'bottom of cover above footer' || (coverPanelBox && sh.rect.box.every((v, i) => v === coverPanelBox[i]))));
    placeDerivedClosingRule(closing.kind);
  }

  // Text pairs per kind: a pair is read only when the words' colour and the ground both came from their file.
  const pairForKind = (b: KindBuild, titleE: PptxHolder | undefined, bodyE: PptxHolder | undefined, footerE: PptxHolder | undefined) => {
    const g = (e: PptxHolder | undefined): Value<string> => {
      const hex = groundUnder(b.sheets, e?.box, b.groundHex);
      const name = ctx.refOf(hex);
      return name.startsWith('#') ? { value: name, from: 'read' } : { value: name, from: 'read' };
    };
    return {
      title: pairOf(ctx, titleE, g(titleE), b.dark),
      body: pairOf(ctx, bodyE, g(bodyE), b.dark),
      footer: pairOf(ctx, footerE, g(footerE), b.dark),
    };
  };
  const pairs = {
    content: pairForKind(content, content.title, content.body, content.footer),
    cover: pairForKind(cover, cover.title, cover.sub ?? cover.body, cover.footer),
    dark: pairForKind(darkBuild, darkBuild.title, darkBuild.body ?? darkBuild.sub, darkBuild.footer),
    section: pairForKind(section, section.title, section.sub ?? section.body, section.footer),
    closing: pairForKind(closing, closing.title, closing.sub ?? closing.body, closing.footer),
  };
  material.textPairs = pairs;

  // Parts: what the file states; design choices stay open for the agent as chosen items.
  const chosenS = (): Value<string> => ({ value: '', from: 'chosen' });
  const chosenN = (): Value<number> => ({ value: 0, from: 'chosen' });
  const titleColour = content.title?.colour ? refOf(content.title.colour) : 'ink';
  const footerColour = content.footer?.colour ? refOf(content.footer.colour) : 'quiet';
  const table = buildTableForm(deck);
  const cornerEv = deck.cornerEvidence();
  const cornerFactor: Value<number> = cornerEv.rounded > 0
    ? { value: 1, from: 'read', measure: { rounded_rectangles: cornerEv.rounded, rectangles: cornerEv.panels, pictures: cornerEv.pictures, tables: cornerEv.tables } }
    : (cornerEv.panels + cornerEv.pictures + cornerEv.tables > 0
      ? { value: 0, from: 'read', measure: { rounded_rectangles: 0, rectangles: cornerEv.panels, pictures: cornerEv.pictures, tables: cornerEv.tables } }
      : chosenN());
  const contentLayoutPart = plain ? deck.layoutParts[layouts.indexOf(plain)] : undefined;
  const contentSlidePart = contentLayoutPart ? deck.slideParts.find((p) => Object.values(deck.rels(p)).find((x) => /slideLayouts\/slideLayout\d+\.xml$/.test(x)) === contentLayoutPart) : undefined;
  const titleBold = deck.titleBold({ layout: contentLayoutPart, slide: contentSlidePart });
  material.parts = {
    title: {
      color: { value: titleColour, from: 'read' }, face: { value: 'display', from: 'read' },
      weight: { value: titleBold ? 700 : 400, from: 'read' },
      align: { value: (/^(ctr|center)$/i.test(content.title?.align || deck.titleAlign) ? 'center' : 'left') as 'left' | 'center', from: 'read' },
      caps: { value: Boolean(content.title?.caps), from: 'read' },
    },
    label: {
      color: { value: footerColour, from: 'read' }, face: { value: 'sans', from: 'read' },
      weight: { value: content.footer?.bold ? 700 : 400, from: 'read' },
    },
    keyCard: { ground: chosenS(), ink: chosenS(), rule: chosenS(), em: chosenS() },
    tableHead: table.found && table.head.ink
      ? {
        color: { value: refOf(table.head.ink), from: 'read' },
        ground: table.head.fill ? { value: refOf(table.head.fill), from: 'read' } : { value: 'transparent', from: 'read' },
        rule: table.form === 'grid' && table.head.fill ? { value: refOf(table.head.fill), from: 'read' }
          : table.head.rule ? { value: refOf(table.head.rule), from: 'read' }
            : table.head.fill ? { value: refOf(table.head.fill), from: 'read' } : { value: 'transparent', from: 'read' },
        weight: { value: table.headBold ? 700 : 400, from: 'read' },
      }
      : { color: chosenS(), ground: chosenS(), rule: chosenS(), weight: chosenN() },
    figureMain: { color: chosenS() },
    cornerFactor,
    figureFace: chosenS(),
    emphasis: { color: chosenS() },
    mark: { color: chosenS() },
  };
  material.forms = {
    table: table.found ? { value: table.form, from: 'read' as const } : { value: 'rules' as const, from: 'chosen' as const },
    numbers: { value: '' as 'rules', from: 'chosen' },
    sectionMark: { value: '' as 'bar', from: 'chosen' },
  };
  // Corners start from our own look; the shell comes from their colours once the frame is built.
  material.corners = JSON.parse(JSON.stringify(general.material.corners)) as MaterialJson['corners'];

  // Logos: choose the part used on light grounds and the part used on dark grounds.
  const logoParts = [...ctx.logos.entries()].sort(([a], [b]) => a.localeCompare(b));
  const ext = (p: string): string => path.extname(p).toLowerCase() || '.png';
  if (logoParts.length) {
    const lightPart = logoParts.find(([, u]) => u.light)?.[0] ?? logoParts[0]![0];
    const darkPart = logoParts.find(([, u]) => u.dark)?.[0] ?? lightPart;
    const lFile = uniquePictureName(ctx, `pictures/logo-light${ext(lightPart)}`);
    ctx.pictures.set(lFile, deck.media(lightPart));
    let lightVal: Value<{ kind: 'img'; file: string }> = { value: { kind: 'img', file: lFile }, from: 'read' };
    let darkVal: Value<{ kind: 'img'; file: string }> = lightVal;
    if (darkPart !== lightPart) {
      const dFile = uniquePictureName(ctx, `pictures/logo-dark${ext(darkPart)}`);
      ctx.pictures.set(dFile, deck.media(darkPart));
      darkVal = { value: { kind: 'img', file: dFile }, from: 'read' };
    }
    material.logos = { light: lightVal, dark: darkVal };
  } else {
    material.logos = { light: { value: { kind: 'none' }, from: 'ours' }, dark: { value: { kind: 'none' }, from: 'ours' } };
  }

  // Their layouts are named, not learned.
  const layoutNames = layouts.map((l) => l.name).filter(Boolean);
  for (const name of layoutNames) notDrawn.push(`their layout ${name}: arranged by our layouts`);
  if (deck.names.some((n) => /^ppt\/fonts\//.test(n))) notDrawn.push('an embedded font file is not extracted');
  const not_drawn = [...new Set(notDrawn)].sort();
  // A statement page keeps its kind's title alignment but never a section page's chapter number box.
  const darkKind: FrameKind = JSON.parse(JSON.stringify(darkBuild.kind)) as FrameKind;
  delete darkKind.number;
  const frame: FrameJson = {
    canvas: [CANVAS_W, CANVAS_H],
    kinds: { content: content.kind, cover: cover.kind, dark: darkKind, section: section.kind, closing: closing.kind },
    not_drawn,
  };
  material.shell = deriveShell(material, frame);
  const id = slugName(file);
  const look: LookJson = {
    source: {
      id, name: titleCase(id), learnedFrom: { name: path.basename(file), sha256: sha256(bytes) },
      materialOnly: false, frameHash: null, fingerprint: {}, sealed: { by: '', at: '' },
    },
    frame, material, house: [],
  };

  let layoutIds: string[] = [];
  try {
    const html = fs.readFileSync(path.join(PAYLOAD, 'deck-guidebook.html'), 'utf8');
    const mm = /<script id="deck-manifest"[^>]*>([\s\S]*?)<\/script>/.exec(html);
    if (mm) layoutIds = (JSON.parse(mm[1]!) as { slides: { id: string }[] }).slides.map((x) => x.id);
  } catch { /* the guidebook is not built here */ }
  const left = excludedLayouts(layoutIds, frame.kinds.content.body.box);
  const summary = summaryLines(deck, frame, material, ctx, not_drawn);
  if (left.length) for (const x of left) summary.push(`Left out for this look: ${x.id} — it needs a body box of at least ${x.need.w} x ${x.need.h}, and this look's body box is ${x.body[2]} x ${x.body[3]}.`);
  else summary.push('Left out for this look: no layout.');
  const notes = [...contrastNotes(material), ...softNotes, ...ctx.gradientNotes, ...(notDrawn.some((x) => /gradient fill that could not be read/.test(x)) ? ['gradient: a gradient fill that could not be read is not drawn.'] : []), ...(closingDerived ? ['closing: no closing layout in the file, so the closing page is the cover\'s frame without its facts and chapter line.'] : []),
    ...systemFaces.map((face) => `Chinese face ${face}: no font file; the system's Chinese face draws it. Keep it in the stacks and out of material.faces; to embed their file: --font "${face}=<file>@400"`) ];
  const layoutPartOf = (l: PptxSheet | null): string | undefined => (l ? deck.layoutParts[layouts.indexOf(l)] : undefined);
  const kindByLayout = new Map<string, KindName>();
  const kindEntries: [string | undefined, KindName][] = [[contentLayoutPart, 'content'], [layoutPartOf(coverLayout), 'cover'], [layoutPartOf(openerLayout), 'section'], [layoutPartOf(closingLayout), 'closing']];
  for (const [part, kind] of kindEntries) {
    if (part && !kindByLayout.has(part)) kindByLayout.set(part, kind);
  }
  const pageKinds: KindName[] = deck.slideParts.map((p) => {
    const lp = layoutOfSlide(p);
    return (lp ? kindByLayout.get(lp) : undefined) ?? 'content';
  });
  const pages = pptxStructure(deck, pageKinds);
  if (pages) look.structure = { deck: pages };
  return { look, pictures: ctx.pictures, summary: summary.map(terminalText), notes: notes.map(terminalText), slideCount: deck.slideParts.length, pageKinds };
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

export function contrastNotes(m: MaterialJson): string[] {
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
      const min = part === 'title' && (TITLE_PX[kind] ?? 0) >= 60 ? 3 : 4.5;
      if (c + 1e-9 < min) notes.push(`textPairs.${kind}.${part}: ${c.toFixed(2)}:1 (${pair.color.value} on ${pair.ground.value}; a read pair; a person decides)`);
    }
  }
  return notes;
}

function summaryLines(deck: Pptx, frame: FrameJson, m: MaterialJson, ctx: Ctx, notDrawn: string[]): string[] {
  const out: string[] = [];
  out.push(`Theme: ${deck.theme.name || '(none)'} · colour scheme ${deck.theme.colourScheme || '(none)'}${m.theme ? '' : ''}`);
  const uses = (name: string): string => {
    const where: string[] = [];
    for (const kind of KIND_NAMES) {
      const k = frame.kinds[kind];
      if (k.ground.value === name) where.push(`${kind} ground`);
      const shapes = k.shapes.filter((x) => x.fill.value === name).length;
      if (shapes) where.push(`${kind} shapes`);
      for (const role of ['title', 'body', 'footer'] as const) {
        const pair = m.textPairs[kind][role];
        if (pair.color.value === name) where.push(`${kind} ${role}`);
        if (pair.ground.value === name) where.push(`${kind} ${role} ground`);
      }
    }
    const parts: [string, string | undefined][] = [
      ['title', m.parts.title.color.value], ['label', m.parts.label.color.value], ['keyCard', m.parts.keyCard.ground.value],
      ['tableHead', m.parts.tableHead.ground.value], ['figureMain', m.parts.figureMain.color.value],
      ['emphasis', m.parts.emphasis.color.value], ['mark', m.parts.mark.color.value],
    ];
    for (const [k, v] of parts) if (v === name) where.push(`part ${k}`);
    return [...new Set(where)].join(', ');
  };
  for (const [slot, hex] of Object.entries(deck.theme.slots)) {
    const role = ctx.refName(hex) ?? 'not a named role';
    const u = ctx.refName(hex) ? uses(ctx.refName(hex)!) : '';
    out.push(`  colour ${slot}: ${hex} (${role})${u ? ` — ${u}` : ''}`);
  }
  for (const c of deck.theme.custom) {
    const role = ctx.refName(c.hex) ?? 'not a named role';
    const u = ctx.refName(c.hex) ? uses(ctx.refName(c.hex)!) : '';
    out.push(`  colour ${c.name}: ${c.hex} (${role})${u ? ` — ${u}` : ''}`);
  }
  for (const kind of KIND_NAMES) {
    const k = frame.kinds[kind];
    out.push(`  ${kind}: ground ${k.ground.value}, title [${k.title.box.join(', ')}], align ${k.title.align?.value ?? '?'}, body [${k.body.box.join(', ')}]`);
    if (k.number) out.push(`  section number: box [${k.number.box.box.join(', ')}], align ${k.number.align.value}, anchor ${k.number.anchor.value}, colour ${k.number.color.value}`);
  }
  const faces = m.faces.map((f) => `${f.family.value} (${f.weights.map((w) => w.weight.value).join(', ')})`).join('; ');
  out.push(`Faces: ${faces || '(none)'}`);
  out.push(`Not drawn: ${notDrawn.length ? notDrawn.join('; ') : 'none'}`);
  return out;
}

function applyGivenLogo(result: ReadResult, files: { ext: string; bytes: Buffer }[], sourceKind: 'pptx' | 'word' | 'pdf'): void {
  const look = result.look, m = look.material;
  const frame = look.frame;
  if (!frame || !files.length) return;
  const oldFiles = new Set<string>();
  for (const side of ['light', 'dark'] as const) {
    const v = m.logos?.[side]?.value as { kind?: string; file?: string } | undefined;
    if (v?.kind === 'img' && v.file) oldFiles.add(v.file);
  }
  const usedByPicture = new Set<string>();
  for (const kind of ALL_KIND_NAMES) if (frame.kinds[kind]) for (const pic of frame.kinds[kind].pictures ?? []) usedByPicture.add(pic.file.value);
  for (const f of oldFiles) if (!usedByPicture.has(f) && result.pictures.has(f)) result.pictures.delete(f);
  const targets: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i]!;
    let target = i === 0 ? `pictures/logo${f.ext}` : `pictures/logo-${i + 1}${f.ext}`;
    if (result.pictures.has(target)) {
      target = i === 0 ? `pictures/logo-given${f.ext}` : `pictures/logo-given-${i + 1}${f.ext}`;
      let n = i + 2;
      while (result.pictures.has(target)) target = `pictures/logo-given-${n++}${f.ext}`;
    }
    result.pictures.set(target, f.bytes);
    targets.push(target);
  }
  const valueOf = (target: string) => ({ kind: 'img' as const, file: target });
  const lightValue = valueOf(targets[0]!), darkValue = valueOf(targets[targets.length > 1 ? 1 : 0]!);
  m.logos = { light: { value: lightValue, from: 'given' }, dark: { value: darkValue, from: 'given' } };
  // A look with no logo slot yet takes ours at the frame's left edge, top left, and the cover draws it too;
  // in a Word or PDF look the content page keeps the logo at the right end of the title line.
  if (!KIND_NAMES.some((k) => frame.kinds[k].logos.length > 0)) {
    const first = files[0]!;
    const kinds: KindName[] = frame.kinds.closing ? [...KIND_NAMES, 'closing'] : [...KIND_NAMES];
    for (const kind of kinds) {
      const k = frame.kinds[kind];
      const b = k.body.box;
      if (sourceKind !== 'pptx' && kind === 'content') {
        const vis = visibleLogoSlot(first.bytes, first.ext, 56);
        if (vis) {
          k.logos = [{
            box: [k.title.box[0] + k.title.box[2] - vis.width, k.title.box[1], vis.width, 56], from: 'ours',
            measure: { slot_height_px: 56, image_width_px: vis.box.imgW, image_height_px: vis.box.imgH, visible_left_px: vis.box.left, visible_top_px: vis.box.top, visible_right_px: vis.box.right, visible_bottom_px: vis.box.bottom },
          }];
          continue;
        }
      }
      const w = Math.min(320, b[2]);
      const box: [number, number, number, number] = [b[0], 54, w, 56];
      k.logos = [{ box, from: 'ours' }];
    }
  }
  result.summary = result.summary.filter((line) => !/^Logos?: /.test(line));
  result.summary.push(`Logo: given (${targets.join(', ')}) from --logo`);
  if (oldFiles.size) result.notes.push('logo: the given file is used; the logo read from their file is left out.');
}

export async function readTemplate(file: string, outDir: string, pages: string | undefined, fonts: string[], logos: string[] = [], slides?: string): Promise<void> {
  const ext = path.extname(file).toLowerCase();
  const isPptx = ext === '.pptx' || ext === '.potx';
  const isWord = ext === '.docx' || ext === '.dotx';
  const isPdf = ext === '.pdf';
  if (!isPptx && !isWord && !isPdf) throw new CliExit(terminalText(`${path.basename(file)}: template read reads a PowerPoint, Word or PDF file.`), 1);
  const absOut = path.resolve(outDir);
  if (fs.existsSync(absOut)) {
    if (!fs.statSync(absOut).isDirectory() || fs.readdirSync(absOut).length) throw new CliExit(`template read: --out ${outDir} must be new or empty.`, 1);
  }
  let slidePages: number[] | null | undefined;
  if (slides !== undefined) {
    const raw = slides.trim().toLowerCase();
    if (!isPdf) throw new CliExit(terminalText('template read: refused --slides: --slides names the pages of a PDF that show its slides; a PowerPoint or Word file has its own slides.'), 1);
    if (raw === 'none') slidePages = [];
    else if (!/^\d+(?:\s*,\s*\d+)*$/.test(raw)) throw new CliExit(terminalText(`template read: refused --slides ${slides}: give comma-separated page numbers or none.`), 1);
    else slidePages = [...new Set(raw.split(',').map((x) => Number(x.trim())))];
  }
  if (logos.length > 2) throw new CliExit(terminalText('template read: --logo may be given at most twice (one for light grounds, one for dark).'), 1);
  const givenLogos: { ext: string; bytes: Buffer }[] = [];
  for (const logo of logos) {
    const src = path.resolve(logo), base = path.basename(src);
    if (!fs.existsSync(src) || !fs.statSync(src).isFile()) throw new CliExit(terminalText(`template read: refused --logo ${base}: the file does not exist.`), 1);
    const logoExt = path.extname(src).toLowerCase();
    if (logoExt !== '.svg' && logoExt !== '.png') throw new CliExit(terminalText(`template read: refused --logo ${base}: --logo takes an SVG or a PNG file.`), 1);
    const logoBytes = fs.readFileSync(src);
    const issue = logoFileIssue(src, logoBytes, { given: true });
    if (issue) throw new CliExit(terminalText(`template read: refused --logo ${base}: ${issue}.`), 1);
    givenLogos.push({ ext: logoExt, bytes: logoBytes });
  }
  let result: ReadResult;
  try {
    const bytes = fs.readFileSync(path.resolve(file));
    result = isPptx ? learnPptx(path.resolve(file), bytes) : isWord ? learnDocx(path.resolve(file), bytes) : await learnPdf(path.resolve(file), bytes, slidePages);
  } catch (e) {
    if (e instanceof ZipRefusal) throw new CliExit(terminalText(`template read: refused ${path.basename(file)}: ${e.message}`), 1);
    if (e instanceof CliExit) throw e;
    throw new CliExit(terminalText(`template read: refused ${path.basename(file)}: ${e instanceof Error ? e.message : String(e)}`), 1);
  }
  // --font: their face=file@weight adds a file (or stand-in) to a face. On a PDF it replaces the stand-in:
  // the face becomes theirs, no longer a stand-in, and the stacks follow it.
  for (const spec of fonts) {
    const m = /^(.+?)=(.+?)@([0-9 ]+)$/.exec(spec);
    if (!m) throw new CliExit(terminalText(`template read: --font "${spec}" must be <their face>=<file>@<weight>.`), 1);
    const [, faceName, fontFile, weight] = m;
    if (!isFamilyName(faceName) || !isWeightValue(weight!.trim())) throw new CliExit('template read: --font must name a plain face and a weight from 100 to 900 in steps of 100.', 1);
    const src = path.resolve(fontFile!);
    if (!fs.existsSync(src)) throw new CliExit(`template read: font file ${fontFile} does not exist.`, 1);
    const data = fs.readFileSync(src);
    const fname = path.basename(src);
    const target = `fonts/${fname}`;
    result.pictures.set(target, data);
    // A licence file beside the given font covers it: its name matches the face, or the folder holds fonts of this family only.
    let licTarget = '';
    try {
      const dir = path.dirname(src);
      const norm = (x: string): string => x.toLowerCase().replace(/[^a-z0-9]+/g, '');
      const fn = norm(faceName!);
      const entries = fs.readdirSync(dir);
      const cands = entries.filter((f) => /^(ofl|license|licence)/i.test(f) && /\.(txt|md)$/i.test(f)).sort();
      const baseOf = (f: string): string => norm(f.replace(/\.(txt|md)$/i, '')).replace(/^(ofl|license|licence)/, '');
      const fontBases = entries.filter((f) => /\.(ttf|otf|woff2?)$/i.test(f)).map((f) => norm(f.replace(/\.[^.]+$/, '')).replace(/^(regular|bold|semibold|demibold|italic|medium|light|black|heavy|thin|book)/, ''));
      const onlyFamily = fontBases.length > 0 && fontBases.every((b) => b && (b.startsWith(fn) || fn.startsWith(b)));
      const hit = cands.find((f) => baseOf(f) === fn)
        ?? cands.find((f) => { const b = baseOf(f); return b.length >= 3 && (b.includes(fn) || fn.includes(b)); })
        ?? (onlyFamily && cands.length === 1 ? cands[0] : undefined);
      if (hit) {
        licTarget = `fonts/${hit}`;
        if (!result.pictures.has(licTarget)) result.pictures.set(licTarget, fs.readFileSync(path.join(dir, hit)));
      }
    } catch { /* no licence folder beside the font */ }
    let face = result.look.material.faces.find((f) => f.family.value === faceName || f.standsFor?.value === faceName);
    if (face && face.standsFor?.value === faceName && isPdf) {
      const drawn = face.family.value;
      face.family = { value: faceName!, from: 'measured' };
      face.standIn = { value: false, from: 'measured' };
      delete face.standsFor;
      for (const st of Object.values(result.look.material.stacks)) st.value = stackFamily(st.value, drawn, faceName!);
    }
    if (!face) {
      face = { family: { value: faceName!, from: 'read' }, standIn: { value: false, from: 'read' }, weights: [] };
      result.look.material.faces.push(face);
    }
    const existing = face.weights.find((w) => w.weight.value === weight!.trim());
    const wVal: Value<string> = { value: weight!.trim(), from: 'read' };
    if (existing) {
      existing.file = { value: target, from: 'read' };
      if (licTarget) existing.licence = { value: licTarget, from: 'read' };
    } else {
      face.weights.push({ weight: wVal, style: { value: 'normal', from: 'read' }, file: { value: target, from: 'read' }, ...(licTarget ? { licence: { value: licTarget, from: 'read' } } : {}) });
    }
  }
  if (fonts.length) {
    const referenced = new Set<string>();
    for (const f of result.look.material.faces) for (const w of f.weights) {
      if (w.file?.value) referenced.add(w.file.value);
      if (w.licence?.value) referenced.add(w.licence.value);
    }
    for (const key of [...result.pictures.keys()]) if (key.startsWith('fonts/') && !referenced.has(key)) result.pictures.delete(key);
    // The summary names only the faces that are still stand-ins after --font.
    result.summary = result.summary.filter((line) => !/^Stand-in: /.test(line));
    for (const f of result.look.material.faces.filter((x) => x.standIn?.value === true).sort((a, b) => (a.standsFor?.value ?? '').localeCompare(b.standsFor?.value ?? ''))) {
      const their = f.standsFor?.value ?? f.family.value;
      const ws = [...new Set(f.weights.map((w) => w.weight.value))].sort();
      result.summary.push(`Stand-in: ${their} -> ${f.family.value}; give their file with --font "${their}=<file>@<weight>" (weights ${ws.join(', ')})`);
    }
    // A face given a file joins the Faces line and needs no no-file note.
    const withFiles = new Set(result.look.material.faces.map((f) => f.family.value));
    result.notes = result.notes.filter((line) => {
      const m = /^Chinese face (.+?): no font file;/.exec(line);
      return !(m && withFiles.has(m[1]!));
    });
    if (isPptx || isWord) {
      const facesLine = `Faces: ${result.look.material.faces.map((f) => `${f.family.value} (${f.weights.map((w) => w.weight.value + (w.style?.value === 'italic' ? ' italic' : '')).join(', ')})`).join('; ') || '(none)'}`;
      const at = result.summary.findIndex((line) => line.startsWith('Faces: '));
      if (at >= 0) result.summary[at] = facesLine;
      else result.summary.push(facesLine);
    }
  }
  if (givenLogos.length) applyGivenLogo(result, givenLogos, isPptx ? 'pptx' : isWord ? 'word' : 'pdf');
  let pageBuffers: Map<string, Buffer> | undefined;
  let pageNote: string | undefined;
  const notDrawnNote = (stderrLine: string): string => `note theirs/: no pictures of their pages were drawn because Chrome has no usable sandbox here (${stderrLine}); allow user namespaces for this Chrome, or set DECK_BROWSER to a browser that runs; then run: ${missingPagesCommand(absOut, path.basename(file))}`;
  if (isPdf) {
    const drawn = await renderPdfPages(path.resolve(file), result.slideCount);
    if (drawn.notDrawn) {
      pageNote = notDrawnNote(drawn.notDrawn.stderrLine);
    } else {
      if (drawn.count !== result.slideCount) {
        throw new CliExit(`template read: refused ${path.basename(file)}: the PDF has ${drawn.count} pages but its pages count is ${result.slideCount}.`, 1);
      }
      pageBuffers = drawn.pages;
    }
  } else if (pages) {
    const drawn = await renderPdfPages(pages, isPptx ? result.slideCount : undefined);
    if (drawn.notDrawn) {
      pageNote = notDrawnNote(drawn.notDrawn.stderrLine);
    } else {
      if (isPptx && drawn.count !== result.slideCount) {
        throw new CliExit(`template read: refused ${path.basename(pages)}: the PDF has ${drawn.count} pages but the presentation has ${result.slideCount} slides.`, 1);
      }
      pageBuffers = drawn.pages;
    }
  }
  // The package's finishing pass: stand-ins for faces with no file and every chosen value filled with a page where it is seen.
  const ready = completeLook(result.look, result.pictures, pageBuffers ?? new Map(), result.pageKinds);
  result.summary = result.summary.filter((line) => !/^Stand-in: /.test(line));
  for (const si of ready.standIns) {
    result.summary.push(`Stand-in: ${si.their} -> ${si.drawn}; give their file with --font "${si.their}=<file>@<weight>" (weights ${si.weights.join(', ')})`);
  }
  if (isPptx || isWord) {
    const facesLine = `Faces: ${result.look.material.faces.map((f) => `${f.family.value} (${f.weights.map((w) => w.weight.value + (w.style?.value === 'italic' ? ' italic' : '')).join(', ')})`).join('; ') || '(none)'}`;
    const at = result.summary.findIndex((line) => line.startsWith('Faces: '));
    if (at >= 0) result.summary[at] = facesLine;
    else result.summary.push(facesLine);
  }
  if (result.look.structure) result.summary.push(...structureLines(result.look.structure), 'A deck takes this order only when it is a new edition of this file: "Structure: yes" in its brief.');
  else result.notes.push('structure: this file shows no order of sections or slides (no heading styles, no bookmarks, or a single slide), so none was learned.');
  writeResult(result, absOut, pageBuffers);
  console.log(terminalText(`template ${result.look.source.id} read from ${path.basename(file)}:`));
  for (const line of result.summary) console.log(terminalText(line));
  for (const n of result.notes) console.log(terminalText(`note ${n}`));
  if (pageNote) console.log(terminalText(pageNote));
  else if (!pageBuffers) console.log(terminalText(missingPagesNote(absOut, path.basename(file))));
}

export function writeResult(result: ReadResult, absOut: string, pageBuffers?: Map<string, Buffer>): void {
  fs.mkdirSync(absOut, { recursive: true });
  const look = result.look;
  look.source.frameHash = frameHash(look.frame);
  fs.writeFileSync(path.join(absOut, LOOK_FILE), stableJson(look));
  for (const [rel, data] of [...result.pictures.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const target = path.join(absOut, rel);
    if (!path.resolve(target).startsWith(absOut + path.sep)) throw new CliExit('template read: refused a path outside --out.', 1);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
  if (pageBuffers) {
    fs.mkdirSync(path.join(absOut, 'theirs'), { recursive: true });
    for (const [name, data] of [...pageBuffers.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const target = path.join(absOut, 'theirs', name);
      if (!path.resolve(target).startsWith(absOut + path.sep)) throw new CliExit('template read: refused a path outside --out.', 1);
      fs.writeFileSync(target, data);
    }
  }
}
