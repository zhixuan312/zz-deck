// Frame-aware geometry for a learned look: our parts stand in the frame's boxes, never on their text, logo or marks.
import { cssColor, cssCustomName, cssLength, cssPx, isLengthValue } from './writers.ts';
import { CORNER_NAMES } from './schema.ts';
import { KIND_NAMES, ALL_KIND_NAMES, type Box, type FrameJson, type FrameKind, type KindName, type MaterialJson, type ResolvedTemplate } from './types.ts';

export interface FitSpec { left: number; top: number; width: number; maxH: number; maxLines: number; steps: number[] }
export interface LedeFit { left: number; top: number; width: number; maxH: number; sourceMaxH?: number; steps: number[] }
export interface SlotSpec { left: number; top: number; width: number; height: number; color: string; ground?: string }
export interface SectionFit { left: number; top: number; width: number; height: number; noSteps: number[]; hSteps: number[] }
export interface RuntimeKind {
  titleFit: FitSpec | null;
  ledeFit: LedeFit | null;
  meta: SlotSpec | null;
  talk: SlotSpec | null;
  section: SectionFit | null;
  kickerBody: boolean;
  panel: boolean;
}
export interface RuntimeLayout { boxed: boolean; kinds: Record<KindName, RuntimeKind> }

const COVER_STEPS = [108, 86, 69, 44, 34, 28, 24, 18];
const CONTENT_STEPS = [44, 34, 28, 24, 18];
const STATEMENT_STEPS = [86, 69, 44, 34, 28, 24, 18];
const SECTION_H_STEPS = [69, 44, 34, 28, 24, 18];
const LEDE_STEPS = [28, 24, 18];
const TALK_H = 32;
// A cover's chapter row has the section pages' line to letters: a 6 px gap and a 1.2 line height (not 2 px and 1).
// The row's top rises by the 4 px gap and 1.8 px half-leading at 18 px (the room comes from above), and 2 px more so its names stay put.
// A non-boxed cover row rises 10 px more: its footer label stands high in its box, so the names keep clear of the footer words.
const COVER_TALK_SHIFT = 4 + 1.8;
const COVER_TALK_RAISE = COVER_TALK_SHIFT + 2;
const COVER_TALK_RAISE_OPEN = COVER_TALK_SHIFT + 10;
const COVER_TALK_LH = 1.2;
const COVER_TALK_GAP = 6;
// A closing page's line (source or chapter) stands this far under the lede when the stack flows down.
const CLOSING_LINE_GAP = 16;
const META_H = 48;
const META_MIN_W = 280;
const SOURCE_H = 24;
// One line of our body text (--t2) between the last content and the source line; inside a card the source also clears the card's side inset.
const SOURCE_GAP = 25;
type TitleAnchor = 'top' | 'middle' | 'bottom';
const ANCHOR_JUSTIFY: Record<TitleAnchor, string> = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
const ANCHOR_ALIGN: Record<TitleAnchor, string> = { top: 'start', middle: 'center', bottom: 'end' };

export function boxedFrame(f: FrameJson): boolean {
  return KIND_NAMES.some((k) => f.kinds[k].title.from === 'read');
}
// Their file has a section page of its own when a PowerPoint section layout was read or a slide named with --slides is one.
export function sectionPageTheirs(f: FrameJson): boolean {
  return f.kinds.section?.title?.from === 'read' || (f.slides?.panels ?? []).some((p) => p.kind === 'section');
}
// A section page from their file draws our number only when that page has one; one arranged by us keeps our number.
export function sectionNumberDrawn(f: FrameJson): boolean {
  return Boolean(f.kinds.section?.number) || !sectionPageTheirs(f);
}

function resolveColour(m: MaterialJson, v: string): string | null {
  if (v.startsWith('#')) return v;
  const c = m.colors[v];
  return c && typeof c.value === 'string' ? c.value : null;
}
function hex6(v: string | null): string | null {
  if (!v) return null;
  const m = /^#([0-9a-fA-F]{6})/.exec(v);
  return m ? '#' + m[1]!.toUpperCase() : null;
}
function colourCss(v: string): string {
  return v.startsWith('#') ? cssColor(v) : `var(--${cssCustomName(v)})`;
}
function faceCss(name: string): string {
  if (name === 'mono') return 'var(--mono)';
  if (name === 'display') return 'var(--display)';
  if (name === 'figure') return 'var(--fig-font)';
  if (name === 'doc') return 'var(--doc-sans)';
  return 'var(--sans)';
}
function emphasisCss(m: MaterialJson, kind: KindName, k: FrameKind, ground: string): string {
  if (!k.dark.value) return colourCss(m.parts.emphasis.color.value);
  const em = m.parts.emphasis?.color;
  if (em && (em.from === 'read' || em.from === 'measured')) {
    const eh = hex6(resolveColour(m, em.value));
    if (eh && contrastHex(eh, ground) >= TEXT_MIN - 1e-9) return colourCss(em.value);
  }
  const titleC = hex6(resolveColour(m, m.textPairs[kind].title.color.value));
  if (titleC && contrastHex(titleC, ground) >= TEXT_MIN - 1e-9) return colourCss(m.textPairs[kind].title.color.value);
  const bodyC = hex6(resolveColour(m, m.textPairs[kind].body.color.value));
  if (bodyC && contrastHex(bodyC, ground) >= TEXT_MIN - 1e-9) return colourCss(m.textPairs[kind].body.color.value);
  return colourCss(m.textPairs[kind].title.color.value);
}
function lum(hex: string): number {
  const h = hex.slice(1, 7);
  const a = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * a[0]! + 0.7152 * a[1]! + 0.0722 * a[2]!;
}
export function contrastHex(a: string, b: string): number {
  const la = lum(a), lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
// Words on one of our fills take the look's ink or its light colour, whichever holds the standard on that fill.
// When neither does, the surface takes another ground from the look on which one of them holds (R2, R3).
const TEXT_MIN = 4.5;
const INK_NAME = 'ink';
const LIGHT_NAME = 'on-deep';
const GROUND_ORDER = ['deep', 'ink', 'accent', 'paper', 'white', 'mid', 'pale', 'mist', 'whisper', 'quiet'];
export function textOnFill(m: MaterialJson, fillName: string): { ground: string; fg: string } | null {
  const ink = hex6(resolveColour(m, INK_NAME)), light = hex6(resolveColour(m, LIGHT_NAME));
  if (!ink || !light) return null;
  const fill = hex6(resolveColour(m, fillName));
  if (fill) {
    const ci = contrastHex(ink, fill), cl = contrastHex(light, fill);
    if (ci >= TEXT_MIN || cl >= TEXT_MIN) return { ground: fillName, fg: ci >= cl ? INK_NAME : LIGHT_NAME };
  }
  for (const ground of GROUND_ORDER) {
    const gh = hex6(resolveColour(m, ground));
    if (!gh) continue;
    const ci = contrastHex(ink, gh), cl = contrastHex(light, gh);
    if (ci >= TEXT_MIN || cl >= TEXT_MIN) return { ground, fg: ci >= cl ? INK_NAME : LIGHT_NAME };
  }
  return null;
}
// A marked surface (option, layer, cell, tag, table column) must stand off the ground behind it by 1.25:1,
// and hold the words: when its own ground is too close to the page ground, the next named ground deep, ink, accent wins.
const MARK_MIN = 1.25;
const MARK_ORDER = ['deep', 'ink', 'accent'] as const;
export function markedOnFill(m: MaterialJson, fillName: string, behindHex: string): { ground: string; fg: string } | null {
  const ink = hex6(resolveColour(m, INK_NAME)), light = hex6(resolveColour(m, LIGHT_NAME));
  if (!ink || !light) return null;
  const pick = (gh: string): string | null => {
    const ci = contrastHex(ink, gh), cl = contrastHex(light, gh);
    return ci >= TEXT_MIN || cl >= TEXT_MIN ? (ci >= cl ? INK_NAME : LIGHT_NAME) : null;
  };
  const fill = hex6(resolveColour(m, fillName));
  if (fill && contrastHex(fill, behindHex) + 1e-9 >= MARK_MIN) {
    const fg = pick(fill);
    if (fg) return { ground: fillName, fg };
  }
  for (const g of MARK_ORDER) {
    const gh = hex6(resolveColour(m, g));
    if (!gh || contrastHex(gh, behindHex) + 1e-9 < MARK_MIN) continue;
    const fg = pick(gh);
    if (fg) return { ground: g, fg };
  }
  if (fill) { const fg = pick(fill); if (fg) return { ground: fillName, fg }; }
  return null;
}
function overlaps(a: Box, b: Box, pad = 2): boolean {
  return a[0] < b[0] + b[2] - pad && a[0] + a[2] > b[0] + pad && a[1] < b[1] + b[3] - pad && a[1] + a[3] > b[1] + pad;
}
function anyOverlap(r: Box, list: Box[], pad = 2): boolean {
  return list.some((b) => overlaps(r, b, pad));
}
function insidePoint(x: number, y: number, b: Box): boolean {
  return x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3];
}
// Words of ours keep 12 px or more from the edge of any frame shape they do not stand inside.
function clearOfShapes(m: MaterialJson, k: FrameKind, ground: string, r: Box, inset = 12): boolean {
  for (const sh of k.shapes) {
    if (!shapeVisible(m, sh, ground)) continue;
    const b = sh.rect.box;
    const inside = r[0] >= b[0] && r[1] >= b[1] && r[0] + r[2] <= b[0] + b[2] && r[1] + r[3] <= b[1] + b[3];
    if (inside) continue;
    if (overlaps(r, b, -inset)) return false;
  }
  return true;
}
// Chapter names on a cover are our words: they take, among the colours that cover draws for its small words
// (subtitle, facts, footer), the one that stands furthest from the ground, at full strength; when none of them
// holds 3:1, the look's ink or paper, whichever stands further from the ground.
const COVER_TALK_MIN = 3;
function coverTalkColour(m: MaterialJson, ground: string): string {
  const g = hex6(ground) ?? '#FFFFFF';
  const pair = m.textPairs.cover;
  const small = [hex6(resolveColour(m, pair.body.color.value)), hex6(resolveColour(m, pair.footer.color.value))]
    .filter((c): c is string => Boolean(c));
  let best: string | null = null, bestRatio = -1;
  for (const c of small) {
    const r = contrastHex(c, g);
    if (r > bestRatio) { best = c; bestRatio = r; }
  }
  if (best && bestRatio >= COVER_TALK_MIN - 1e-9) return colourCss(best);
  for (const name of ['ink', 'paper']) {
    const c = hex6(resolveColour(m, name));
    if (!c) continue;
    const r = contrastHex(c, g);
    if (r > bestRatio) { best = c; bestRatio = r; }
  }
  return colourCss(best ?? hex6(resolveColour(m, 'ink')) ?? '#000000');
}
function fillHex(m: MaterialJson, fill: string): string | null {
  return hex6(resolveColour(m, fill));
}
function shapeVisible(m: MaterialJson, shape: FrameKind['shapes'][number], groundHex: string): boolean {
  if (shape.arc) return false;
  const f = fillHex(m, shape.fill.value);
  if (!f) return false;
  if (shape.fill.value === 'transparent' || /^#\w{6}00$/i.test(shape.fill.value)) return false;
  return f.toUpperCase() !== groundHex.toUpperCase();
}
function slotGround(m: MaterialJson, k: FrameKind, rect: Box): string {
  const base = hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF';
  let ground = base;
  const cx = rect[0] + rect[2] / 2, cy = rect[1] + rect[3] / 2;
  for (const s of k.shapes) {
    if (s.arc) continue;
    const b = s.rect.box;
    if (insidePoint(cx, cy, b) && s.fill.value !== 'transparent') {
      const f = fillHex(m, s.fill.value);
      if (f) ground = f;
    }
  }
  return ground;
}
function pairColour(m: MaterialJson, kind: KindName, ground: string): { css: string; hex: string } {
  const pairs = [m.textPairs[kind].footer, m.textPairs[kind].body, m.textPairs[kind].title];
  const rows = pairs.map((p) => ({ p, c: hex6(resolveColour(m, p.color.value)), g: hex6(resolveColour(m, p.ground.value)) }));
  const exact = rows.filter((x) => x.g && x.g.toUpperCase() === ground.toUpperCase());
  const pool = exact.length ? exact : rows;
  let best = pool[0]!;
  let bestC = -1;
  for (const x of pool) {
    const c = x.c ? contrastHex(x.c, ground) : 0;
    if (c > bestC) { bestC = c; best = x; }
  }
  return { css: colourCss(best.p.color.value), hex: best.c ?? ground };
}
function hardObstacles(m: MaterialJson, k: FrameKind, ground: string, skip: { shapes?: boolean; labelText?: boolean; title?: boolean; body?: boolean } = {}): Box[] {
  const out: Box[] = [];
  if (!skip.shapes) for (const s of k.shapes) if (shapeVisible(m, s, ground)) out.push(s.rect.box);
  for (const p of k.pictures) out.push(p.box.box);
  for (const b of k.logos) out.push(b.box);
  for (const fx of k.fixed ?? []) out.push(fx.box.box);
  if (!skip.labelText && k.label.text.value.trim()) out.push(k.label.box);
  if (!skip.title) out.push(k.title.box);
  if (!skip.body) out.push(k.body.box);
  return out;
}
function findMeta(m: MaterialJson, k: FrameKind, ground: string, own: Box[]): SlotSpec | null {
  const [tx, ty, tw] = k.title.box;
  const w = tw, h = META_H;
  const obs = [...hardObstacles(m, k, ground, { shapes: true }), ...own];
  for (let y = Math.max(0, Math.floor(ty - 14 - h)); y >= 0; y -= 4) {
    // The facts keep the title's left edge and narrow from its right edge when a shape stands there.
    for (let rw = w; rw >= Math.min(w, META_MIN_W); rw -= 4) {
      const r: Box = [tx, y, rw, h];
      if (anyOverlap(r, obs)) continue;
      if (clearOfShapes(m, k, ground, r, 12)) {
        const g = slotGround(m, k, r);
        return { left: tx, top: y, width: rw, height: h, color: pairColour(m, 'cover', g).css };
      }
    }
  }
  return null;
}
function shapeCoversPoint(m: MaterialJson, k: FrameKind, x: number, y: number): boolean {
  for (const s of k.shapes) {
    if (s.arc) continue;
    if (s.fill.value === 'transparent' || /^#\w{6}00$/i.test(s.fill.value)) continue;
    if (fillHex(m, s.fill.value) && insidePoint(x, y, s.rect.box)) return true;
  }
  return false;
}
function findTalk(m: MaterialJson, k: FrameKind, kind: KindName, ground: string, own: Box[], skipBoxes = false): SlotSpec | null {
  const label = k.label;
  // A cover chapter line is compact (a 4 px bar, a 6 px gap, the names) so it can keep 12 px from their shapes and footer words under it.
  const h = kind === 'cover' ? 24 : TALK_H;
  if (!label.text.value.trim() && label.box[3] >= h && label.box[2] >= 120) {
    // The chapter line starts at the title's left edge, never at the footer box's edge.
    const x = k.title.box[0];
    const width = Math.max(label.box[2], Math.min(1440 - 24 - x, k.title.box[2]));
    const r: Box = [x, label.box[1], width, label.box[3]];
    // An empty label box is a frame slot: text there may sit on their shape, but not on their logo, picture or fixed words.
    const hard: Box[] = [];
    const covered = shapeCoversPoint(m, k, r[0] + r[2] / 2, r[1] + r[3] / 2);
    if (!covered) for (const p of k.pictures) hard.push(p.box.box);
    for (const b of k.logos) hard.push(b.box);
    for (const fx of k.fixed ?? []) hard.push(fx.box.box);
    hard.push(k.title.box, k.body.box, ...own);
    if (!anyOverlap(r, hard, 0) && (covered || clearOfShapes(m, k, ground, r, 12))) {
      const g = slotGround(m, k, r);
      return { left: r[0], top: r[1], width: r[2], height: r[3], color: kind === 'cover' ? coverTalkColour(m, g) : pairColour(m, kind, g).css, ground: g };
    }
  }
  const obs = [...hardObstacles(m, k, ground, { title: skipBoxes, body: skipBoxes }), ...own];
  const x = k.title.box[0];
  const maxRight = Math.min(1440 - 24, Math.max(k.title.box[0] + k.title.box[2], k.body.box[0] + k.body.box[2]));
  const w = Math.max(160, maxRight - x);
  const anchors = new Set<number>();
  if (label.text.value.trim()) anchors.add(label.box[1] - (kind === 'cover' ? 12 : 14));
  else anchors.add(810 - 24);
  anchors.add((sourceFitsInBody(k) ? sourceSlotBox(k)[1] : k.source.box[1]) - 14);
  anchors.add(k.page.box[1] - 14);
  anchors.add(k.body.box[1] + k.body.box[3] + 52);
  const starts = [...anchors].map((a) => Math.round(a - h)).filter((y) => y >= k.title.box[1] && y + h <= 810);
  starts.sort((a, b) => b - a);
  for (const y of starts) {
    const r: Box = [x, y, w, h];
    if (!anyOverlap(r, obs) && clearOfShapes(m, k, ground, r, 12)) {
      const g = slotGround(m, k, r);
      return { left: x, top: y, width: w, height: h, color: kind === 'cover' ? coverTalkColour(m, g) : pairColour(m, kind, g).css, ground: g };
    }
  }
  return null;
}
function titleMaxH(m: MaterialJson, k: FrameKind, ground: string, limitY: number, boxSlack: number): number {
  const [tx, ty, , th] = k.title.box;
  let limit = Math.min(limitY, ty + th + boxSlack);
  const cx = tx + k.title.box[2] / 2, cy = ty + 6;
  for (const s of k.shapes) {
    if (!shapeVisible(m, s, ground)) continue;
    const b = s.rect.box;
    if (insidePoint(cx, cy, b)) limit = Math.min(limit, b[1] + b[3]);
    else if (b[0] < tx + k.title.box[2] && b[0] + b[2] > tx && b[1] >= ty + 2) limit = Math.min(limit, b[1] - 4);
  }
  for (const b of k.logos) {
    if (b.box[0] < tx + k.title.box[2] && b.box[0] + b.box[2] > tx && b.box[1] >= ty + 2) limit = Math.min(limit, b.box[1] - 4);
  }
  for (const fx of k.fixed ?? []) {
    if (fx.box.box[0] < tx + k.title.box[2] && fx.box.box[0] + fx.box.box[2] > tx && fx.box.box[1] >= ty + 2) limit = Math.min(limit, fx.box.box[1] - 4);
  }
  return Math.max(18, limit - ty);
}
/** Our source line takes its place inside the body box, above their footer. */
export function sourceSlotBox(k: FrameKind): Box {
  const [bx, by, bw, bh] = k.body.box;
  const h = Math.min(SOURCE_H, Math.max(0, bh));
  return [bx, by + bh - h, bw, h];
}
function sourceFitsInBody(k: FrameKind): boolean {
  return k.body.box[3] >= SOURCE_H + SOURCE_GAP + 24;
}
function sourceSlot(m: MaterialJson, k: FrameKind, kind: KindName, ground: string): SlotSpec {
  if (kind === 'content' || sourceFitsInBody(k)) {
    const cb = kind === 'content' ? contentBounds(m, k, ground) : null;
    const r: Box = cb
      ? [cb[0], contentAvailBottom(m, k, ground) - SOURCE_H, cb[2], SOURCE_H]
      : sourceSlotBox(k);
    const g = slotGround(m, k, r);
    return { left: r[0], top: r[1], width: r[2], height: r[3], color: pairColour(m, kind, g).css };
  }
  // A body box too small for a line of ours and our source: place the source just below it, above their footer.
  const body = k.body.box;
  const r: Box = [body[0], Math.min(810 - SOURCE_H, body[1] + body[3] + SOURCE_GAP), Math.min(body[2], 1440 - 16 - body[0]), SOURCE_H];
  const hard: Box[] = [k.title.box, k.body.box, k.page.box];
  if (k.label.text.value.trim() || kind !== 'dark') hard.push(k.label.box);
  for (const fx of k.fixed ?? []) hard.push(fx.box.box);
  for (const b of k.logos) hard.push(b.box);
  if (!shapeCoversPoint(m, k, r[0] + r[2] / 2, r[1] + r[3] / 2)) for (const p of k.pictures) hard.push(p.box.box);
  for (const s of k.shapes) if (shapeVisible(m, s, ground)) hard.push(s.rect.box);
  if (!anyOverlap(r, hard, 0)) {
    const g = slotGround(m, k, r);
    return { left: r[0], top: r[1], width: r[2], height: r[3], color: pairColour(m, kind, g).css };
  }
  const sb = k.source.box;
  const g = slotGround(m, k, sb);
  return { left: sb[0], top: sb[1], width: sb[2], height: sb[3], color: pairColour(m, kind, g).css };
}
export function sourceBoxOf(rt: ResolvedTemplate, kind: KindName): Box {
  const k = rt.frame.kinds[kind];
  const ground = hex6(resolveColour(rt.material, k.ground.value)) ?? '#FFFFFF';
  const ss = sourceSlot(rt.material, k, kind, ground);
  return [ss.left, ss.top, ss.width, ss.height];
}

function sectionZone(k: FrameKind): { left: number; top: number; width: number; height: number } {
  const [tx, ty, tw] = k.title.box;
  let bottom = 810;
  if (k.page.box[1] > ty) bottom = Math.min(bottom, k.page.box[1] - 8);
  if (k.label.text.value.trim() && k.label.box[1] > ty) bottom = Math.min(bottom, k.label.box[1] - 12);
  const srcTop = sourceSlotBox(k)[1];
  if (srcTop > ty && sourceFitsInBody(k)) bottom = Math.min(bottom, srcTop - 8);
  for (const b of k.logos) if (b.box[1] > ty && b.box[0] < tx + tw && b.box[0] + b.box[2] > tx) bottom = Math.min(bottom, b.box[1] - 8);
  for (const fx of k.fixed ?? []) if (fx.box.box[1] > ty && fx.box.box[0] < tx + tw && fx.box.box[0] + fx.box.box[2] > tx) bottom = Math.min(bottom, fx.box.box[1] - 8);
  return { left: tx, top: ty, width: tw, height: Math.max(60, bottom - ty) };
}

function cardOf(m: MaterialJson, k: FrameKind, ground: string): Box | null {
  const b = k.body.box;
  const cx = b[0] + b[2] / 2, cy = b[1] + b[3] / 2;
  let card: Box | null = null;
  for (const s of k.shapes) if (shapeVisible(m, s, ground) && insidePoint(cx, cy, s.rect.box)) card = s.rect.box;
  return card;
}
// Content on a panel of theirs keeps 24 px or more from the panel's edges on all four sides.
const PANEL_INSET = 24;
const PANEL_TEXT_INSET = 40;
function contentBounds(m: MaterialJson, k: FrameKind, ground: string): Box {
  const base = k.body.box;
  const card = cardOf(m, k, ground);
  if (!card) return [...base] as Box;
  // Inside a drawn card the body keeps the left and right inset their own text has there, and at least 40 px.
  const ownLeft = base[0] - card[0], ownRight = (card[0] + card[2]) - (base[0] + base[2]);
  const left = Math.max(0, card[0] + Math.max(PANEL_TEXT_INSET, ownLeft > 0 ? ownLeft : 0));
  const top = Math.max(0, card[1] + PANEL_INSET);
  const right = Math.min(1440, card[0] + card[2] - Math.max(PANEL_TEXT_INSET, ownRight > 0 ? ownRight : 0));
  const bottom = Math.min(810, card[1] + card[3] - PANEL_INSET);
  if (right - left < 240 || bottom - top < 160) return [...base] as Box;
  return [left, top, right - left, bottom - top];
}
function contentAvailBottom(m: MaterialJson, k: FrameKind, ground: string): number {
  const base = contentBounds(m, k, ground);
  const top = base[1];
  let bottomLimit = base[1] + base[3];
  if (k.page.box[1] > top) bottomLimit = Math.min(bottomLimit, k.page.box[1] - 8);
  if (k.source.box[1] > top) bottomLimit = Math.min(bottomLimit, k.source.box[1] - 8);
  if (k.label.text.value.trim() && k.label.box[1] > top) bottomLimit = Math.min(bottomLimit, k.label.box[1] - 12);
  return Math.max(top + 80 + SOURCE_H + SOURCE_GAP, bottomLimit);
}
function stageBox(m: MaterialJson, k: FrameKind, ground: string): Box {
  const base = contentBounds(m, k, ground);
  const top = base[1];
  const avail = contentAvailBottom(m, k, ground);
  const bottom = Math.max(top + 80, avail - SOURCE_H - SOURCE_GAP);
  return [base[0], top, base[2], bottom - top];
}

export function stageBoxOf(rt: ResolvedTemplate, kind: KindName): Box {
  const k = rt.frame.kinds[kind];
  if (kind !== 'content' || !boxedFrame(rt.frame)) return k.body.box;
  const ground = hex6(resolveColour(rt.material, k.ground.value)) ?? '#FFFFFF';
  return stageBox(rt.material, k, ground);
}

export function learnedLayout(rt: ResolvedTemplate): RuntimeLayout {
  const f = rt.frame, m = rt.material;
  const boxed = boxedFrame(f);
  const kinds = {} as Record<KindName, RuntimeKind>;
  for (const kind of ALL_KIND_NAMES) {
    kinds[kind] = { titleFit: null, ledeFit: null, meta: null, talk: null, section: null, kickerBody: false, panel: false };
  }
  if (!boxed) {
    // Stage-3 looks keep our flow for cover, section and dark; the content title keeps clear of their logo when it stands on it.
    for (const kind of ['cover', 'section'] as const) {
      const k = f.kinds[kind];
      const ground = hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF';
      if (kind === 'cover') {
        kinds[kind].titleFit = { left: k.title.box[0], top: k.title.box[1], width: k.title.box[2], maxH: k.title.box[3], maxLines: 3, steps: COVER_STEPS };
        kinds[kind].panel = Boolean(k.panel);
      }
      kinds[kind].talk = findTalk(m, k, kind, ground, [], kind === 'section');
    }
    if (f.kinds.closing) {
      const k = f.kinds.closing;
      kinds.closing.titleFit = { left: k.title.box[0], top: k.title.box[1], width: k.title.box[2], maxH: k.title.box[3], maxLines: 4, steps: STATEMENT_STEPS };
      kinds.closing.ledeFit = { left: k.body.box[0], top: k.body.box[1], width: k.body.box[2], maxH: Math.max(18, k.body.box[3] - SOURCE_H - SOURCE_GAP), steps: LEDE_STEPS };
    }
    const kc = f.kinds.content;
    let left = kc.title.box[0], top = kc.title.box[1], width = kc.title.box[2];
    for (const b of kc.logos) {
      if (overlaps([left, top, width, kc.title.box[3]], b.box, 0)) {
        const right = kc.title.box[0] + kc.title.box[2];
        if (b.box[0] + b.box[2] / 2 <= kc.title.box[0] + kc.title.box[2] / 2) {
          const nl = b.box[0] + b.box[2] + 24;
          if (right - nl >= 240) { left = nl; width = right - nl; }
        } else {
          // A logo at the right end of the title line leaves the title at the frame's left edge and stops it before the logo.
          const stop = b.box[0] - 24 - left;
          if (stop >= 240) width = stop;
        }
      }
    }
    const kg = hex6(resolveColour(m, kc.ground.value)) ?? '#FFFFFF';
    const maxH = titleMaxH(m, kc, kg, kc.body.box[1] - 8, 10000);
    const shapeBelow = kc.shapes.some((sh) => shapeVisible(m, sh, kg) && sh.rect.box[1] >= top + 2 && sh.rect.box[0] < left + width && sh.rect.box[0] + sh.rect.box[2] > left);
    const kickerBody = shapeBelow && kc.body.box[3] >= 392;
    kinds.content.titleFit = { left, top, width, maxH, maxLines: 2, steps: CONTENT_STEPS };
    kinds.content.kickerBody = kickerBody;
    return { boxed, kinds };
  }
  for (const kind of ALL_KIND_NAMES) {
    const k = f.kinds[kind];
    if (!k) continue;
    const ground = hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF';
    if (kind === 'content') {
      const anchorInside = k.shapes.some((s) => shapeVisible(m, s, ground) && insidePoint(k.title.box[0] + k.title.box[2] / 2, k.title.box[1] + 6, s.rect.box));
      const kickerBody = anchorInside && k.body.box[3] >= 392;
      const maxH = titleMaxH(m, k, ground, k.body.box[1] - 8, 10000);
      kinds[kind].titleFit = { left: k.title.box[0], top: k.title.box[1], width: k.title.box[2], maxH, maxLines: 2, steps: CONTENT_STEPS };
      kinds[kind].kickerBody = kickerBody;
    } else if (kind === 'cover') {
      const maxH = titleMaxH(m, k, ground, k.body.box[1] - 8, 8);
      kinds[kind].titleFit = { left: k.title.box[0], top: k.title.box[1], width: k.title.box[2], maxH, maxLines: 3, steps: COVER_STEPS };
      // A cover keeps the room for a source line only when that cover shows one; the deck reads sourceMaxH when it does.
      kinds[kind].ledeFit = { left: k.body.box[0], top: k.body.box[1], width: k.body.box[2], maxH: k.body.box[3], sourceMaxH: sourceFitsInBody(k) ? Math.max(18, k.body.box[3] - SOURCE_H - SOURCE_GAP) : k.body.box[3], steps: LEDE_STEPS };
      const meta = findMeta(m, k, ground, []);
      kinds[kind].meta = meta;
      kinds[kind].talk = findTalk(m, k, kind, ground, meta ? [[meta.left, meta.top, meta.width, meta.height]] : []);
      kinds[kind].panel = Boolean(k.panel);
    } else if (kind === 'dark' || kind === 'closing') {
      const maxH = titleMaxH(m, k, ground, k.body.box[1] - 8, 8);
      kinds[kind].titleFit = { left: k.title.box[0], top: k.title.box[1], width: k.title.box[2], maxH, maxLines: 4, steps: STATEMENT_STEPS };
      kinds[kind].ledeFit = { left: k.body.box[0], top: k.body.box[1], width: k.body.box[2], maxH: sourceFitsInBody(k) ? Math.max(18, k.body.box[3] - SOURCE_H - SOURCE_GAP) : k.body.box[3], steps: LEDE_STEPS };
    } else {
      const z = sectionZone(k);
      // A chapter number in their own box leaves the title its own box; the fit budget holds the number's box and the title's.
      const titleMax = k.number ? titleMaxH(m, k, ground, k.body.box[1] - 8, 10000) : z.height;
      const height = k.number ? k.number.box.box[3] + 20 + titleMax : z.height;
      kinds[kind].section = { ...z, height, noSteps: COVER_STEPS.length ? [168, 108, 86, 69, 44, 34, 28, 24, 18] : [], hSteps: SECTION_H_STEPS };
      kinds[kind].talk = findTalk(m, k, kind, ground, []);
    }
  }
  return { boxed, kinds };
}

export function learnedCss(rt: ResolvedTemplate): string {
  const f = rt.frame, m = rt.material;
  const layout = learnedLayout(rt);
  const rules: string[] = [];
  const P = 'html.tpl-frame';
  const NR = `${P}:not(.reading)`;
  const sel: Record<KindName, string> = {
    content: `${P} :is(.slide[data-zz-kind="content"],.slide[data-zz-kind="verdict"])`,
    cover: `${P} .slide[data-zz-kind="cover"]`,
    dark: `${P} .slide[data-zz-kind="dark"]`,
    section: `${P} :is(.slide[data-zz-kind="section"],.slide[data-zz-kind="statement-section"])`,
    closing: `${P} .slide[data-zz-kind="closing"]`,
  };
  const nsel: Record<KindName, string> = {
    content: `${NR} :is(.slide[data-zz-kind="content"],.slide[data-zz-kind="verdict"])`,
    cover: `${NR} .slide[data-zz-kind="cover"]`,
    dark: `${NR} .slide[data-zz-kind="dark"]`,
    section: `${NR} :is(.slide[data-zz-kind="section"],.slide[data-zz-kind="statement-section"])`,
    closing: `${NR} .slide[data-zz-kind="closing"]`,
  };
  // A look whose file states square corners draws every card, panel, table mark, code block and picture square on the slides,
  // in the phone's column, on the opening page and in the document; the viewer's bar, side panel and dialogs are ours,
  // buttons keep --corner-ctl and a circle stays a circle.
  if (m.parts.cornerFactor?.value === 0) {
    const zero = Object.keys(m.corners).filter((k) => k !== 'circle' && k !== 'ctl');
    rules.push(`${P} .slide,${P} .frame,${P} #doc,${P} #door{${zero.map((k) => `--corner-${cssCustomName(k)}:0px`).join(';')};--r1:0px;--r2:0px;--r3:0px}`);
  }
  const frameOf = (kind: KindName): FrameKind => f.kinds[kind] ?? f.kinds.cover;
  const pairOfKind = (kind: KindName) => m.textPairs[kind] ?? m.textPairs.cover;
  const cssKinds: readonly KindName[] = f.kinds.closing ? ALL_KIND_NAMES : KIND_NAMES;
  const ink = (name: string): string => name.startsWith('#') ? cssColor(name) : colourCss(name);
  // Their title face draws every title: the slides, the opening page, the document, the phone column and the chapter number.
  rules.push(`${P} :is(#door h1,#doc h1,#doc h2,#doc h3,.slide .head h2,.slide .cover>h1,.slide .section h1,.slide .statement h1,.slide .section .no,.slide .quote blockquote){font-family:var(--title-face)}`);
  // A title mark belongs to a title: a slide with no title of its own draws neither their mark nor their smile arc.
  rules.push(`${P} .slide:not(:has(.head h2,.cover>h1,.section h1,.statement h1)) :is(.tpl-title-mark,.tpl-arc){display:none!important}`);
  // Their figure face draws the big numbers as well as the figures.
  rules.push(`${P} .figure-no{font-family:var(--fig-font)}`);
  const titleAlign = m.parts.title.align?.value === 'center' ? 'center' : 'left';
  // The title alignment of each page kind is read for that kind; the look's own value stands only where none was read.
  const alignOf = (kind: KindName): 'left' | 'center' => {
    const v = frameOf(kind).title.align?.value;
    return v === 'center' || v === 'left' ? v : titleAlign;
  };
  const anchorOf = (k: FrameKind): TitleAnchor => {
    const a = k.title.anchor?.value;
    return a === 'middle' || a === 'bottom' ? a : 'top';
  };
  // A section page's chapter name: one line at the chapter line, or under the title when no chapter line is drawn.
  const secChapStyle = `position:absolute;left:0;top:0;width:auto;right:auto;height:auto;margin:0;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;clip-path:inset(0);color:${pairColour(m, 'section', hex6(resolveColour(m, frameOf('section').ground.value)) ?? '#FFFFFF').css};text-align:${alignOf('section')};font-size:var(--t1);line-height:1.2`;
  rules.push(`${NR} .slide[data-zz-kind="section"]:not(:has(>.talk))>.foot{display:flex}`);
  rules.push(`${NR} .slide[data-zz-kind="section"]:not(:has(>.talk))>.foot .source.only-chapter{${secChapStyle}}`);
  // Their page number stays in its frame box when the chapter line takes the foot: the chapter line is ours.
  rules.push(`${NR} .slide:has(.section):has(>.talk)>.foot{display:flex}`);
  rules.push(`${NR} .slide:has(.section):has(>.talk)>.foot>.source{display:none}`);
  // The frame's kind decides the ground and the words' pair; our data-ground does not move theirs.
  for (const kind of cssKinds) {
    const k = frameOf(kind);
    const pair = pairOfKind(kind);
    const groundH = hex6(resolveColour(m, k.ground.value)), footH = hex6(resolveColour(m, pair.footer.color.value)), bodyH = hex6(resolveColour(m, pair.body.color.value));
    const subV = k.dark.value && groundH && footH && bodyH && contrastHex(footH, groundH) + 1e-9 < TEXT_MIN ? pair.body.color.value : pair.footer.color.value;
    const kGround = hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF';
    rules.push(`${sel[kind]}{--bg:${ink(k.ground.value)};--fg:${ink(pair.title.color.value)};--sub:${ink(subV)};--body:${ink(pair.body.color.value)}${k.dark.value ? `;--rule:var(--on-deep-rule);--em:${emphasisCss(m, kind, k, kGround)}` : ''}}`);
    // A slide ground named mist keeps the look's own rule and way colours, never a blend of two company colours.
    rules.push(`${sel[kind]}[data-ground="mist"]{--rule:${k.dark.value ? 'var(--on-deep-rule)' : 'var(--hair)'};--way:${k.dark.value ? 'var(--on-deep-rule)' : 'var(--hair)'}}`);
  }
  // The cover's chapter line (and the cover's footer-role words) take the cover words tint; deck check notes it as their pair.
  // A closing page keeps its source line visible even when it borrows the cover's frame; its page number is not drawn.
  rules.push(`${NR} .slide[data-zz-kind="closing"]>.foot{visibility:visible!important;display:flex}`);
  rules.push(`${NR} .slide[data-zz-kind="closing"]>.foot .no{display:none!important}`);
  // A slide panel measured with a page number on the cover draws it there; our own cover keeps its foot hidden.
  if (f.kinds.cover.page.measure?.source === 'slide panels') { rules.push(`${NR} .slide:has(.cover)>.foot{display:flex}`); rules.push(`${NR} .slide:has(.cover)>.foot .no{visibility:visible}`); }
  const coverTalkSpec = layout.kinds.cover?.talk;
  if (coverTalkSpec && coverTalkSpec.color.startsWith('#')) {
    rules.push(`${sel.cover}{--sub:${coverTalkSpec.color}}`);
    rules.push(`${sel.cover} .tpl-label{color:${coverTalkSpec.color}}`);
  }
  // In the phone column and paper the frame's shapes and pictures are not drawn, so our words take the pair that reads on the frame's own ground.
  const R = 'html.tpl-frame.reading';
  const rsel: Record<KindName, string> = {
    content: `${R} :is(.slide[data-zz-kind="content"],.slide[data-zz-kind="verdict"])`,
    cover: `${R} .slide[data-zz-kind="cover"]`,
    dark: `${R} .slide[data-zz-kind="dark"]`,
    section: `${R} :is(.slide[data-zz-kind="section"],.slide[data-zz-kind="statement-section"])`,
    closing: `${R} .slide[data-zz-kind="closing"]`,
  };
  for (const kind of cssKinds) {
    const k = frameOf(kind);
    const g = hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF';
    const col = pairColour(m, kind, g).css;
    rules.push(`${rsel[kind]}{--bg:${ink(k.ground.value)};--fg:${col};--body:${col};--sub:${col}}`);
    // Fixed words on a phone card: a pair that already stands on their page on the card's own ground is theirs and stays.
    // Only words standing on another ground on the slide (a circle or card the card does not draw) take the card's lede colour.
    (k.fixed ?? []).forEach((item, i) => {
      if (!item.color || !item.text.value.trim()) return;
      const slideG = slotGround(m, k, item.box.box);
      if (slideG.toUpperCase() === g.toUpperCase()) return;
      rules.push(`${rsel[kind]} .tpl-fixed-${kind}-${i}{color:${col}!important}`);
    });
    // Footer words the look read for a page follow the same rule as the fixed words: on their page's own ground they keep
    // the colour the slide gives them, and on another ground (which the card does not draw) they take the card's lede colour.
    if (k.label.text.value.trim()) {
      const pair = pairOfKind(kind);
      const readInk = kind === 'cover' && pair.footer.color.from === 'ours' ? ink(pair.title.color.value) : ink(pair.footer.color.value);
      const slideG = slotGround(m, k, k.label.box);
      const labelCol = slideG.toUpperCase() === g.toUpperCase() ? readInk : col;
      rules.push(`${rsel[kind]} .tpl-label{color:${labelCol}}`);
    }
  }
  // Our body words take the body pair; only the title slots take the title pair.
  rules.push(`${P} .slide{color:var(--body)}`);
  // Inside a learned frame's body our layouts take smaller steps of our scale and tighter spacing, so they fit the smaller placeholder above the source line.
  rules.push(`${P} .slide .stage{--t4:28px;--t5:34px;--t6:44px;--t7:69px;--t8:69px;--t9:108px;--sub:var(--body)}`);
  rules.push(`${P} .slide .stage .finding .copy{padding-top:24px}`);
  rules.push(`${P} .slide .stage .verdict{gap:16px}`);
  rules.push(`${P} .slide .stage .verdict>header{gap:12px}`);
  // Our labels and figure words inside the body take the body pair, never the title pair (they are not titles).
  rules.push(`${P} .slide .stage .label{color:var(--body)}`);
  rules.push(`${P} .slide .stage :is(.panel--deep,.panel--mist,.option.on,.layer.on,.quad>.cell.on,.tag--on,.app,.app .line.on) .label{color:inherit}`);
  rules.push(`${P} .slide .stage .app .line.on{background:var(--key-ground);color:var(--key-ink);--sub:var(--key-ink)}`);
  // In a learned look a colour on a slide is one of theirs, lighter or transparent, never a blend of two hues:
  // the step numbers take the quiet ink of the ground when it holds, the chapter line takes the words' colour with
  // its shown part in full, and an open tag takes the body colour.
  rules.push(`${P} .slide .stage .step:not(.on) .no{color:var(--sub)}`);
  rules.push(`${P} .slide .stage .tag--open{color:var(--body)}`);
  // A look whose content ground is dark draws our light panels and app with words that hold on them.
  if (f.kinds.content.dark?.value) {
    rules.push(`${NR} .slide .stage .panel--mist{background:var(--white);color:var(--ink);--body:var(--ink);--sub:var(--quiet);--rule:var(--hair);--em:var(--ink);--fg:var(--ink)}`);
    rules.push(`${P} .slide .stage .app{--body:var(--ink);--sub:var(--quiet);--rule:var(--hair);--em:var(--ink);--fg:var(--ink)}`);
  }
  rules.push(`:where(${P} .slide) .fig text{fill:var(--body)}`);
  // Words on a fill of ours take the look's ink or light colour, or a ground of the look on which one of them holds.
  // A marked surface also stands off the ground behind it by 1.25:1, taking deep, then ink, then accent when its own ground is too close.
  const behindHex = hex6(resolveColour(m, f.kinds.content.ground.value)) ?? '#FFFFFF';
  const onMist = textOnFill(m, 'mist');
  const markedMist = markedOnFill(m, 'mist', behindHex) ?? onMist;
  if (onMist) {
    const bg = `var(--${cssCustomName(onMist.ground)})`, fg = `var(--${cssCustomName(onMist.fg)})`;
    rules.push(`${NR} .slide .tag:not(.tag--on):not(.tag--open){background:${bg};color:${fg}}`);
    rules.push(`${NR} .slide .stage .chips span{background:${bg};color:${fg}}`);
    rules.push(`${NR} .slide .stage .cell.on .chips span{background:var(--white);color:var(--ink)}`);
    rules.push(`${NR} .slide .stage .layer:not(.on){background:${bg};color:${fg};--body:${fg};--sub:${fg}}`);
    rules.push(`${NR} .slide .stage .ring.on{background:${bg};color:${fg};--body:${fg};--sub:${fg}}`);
  }
  if (markedMist) {
    const mbg = `var(--${cssCustomName(markedMist.ground)})`, mfg = `var(--${cssCustomName(markedMist.fg)})`;
    rules.push(`${NR} .slide .table tbody .on{background:${mbg};color:${mfg}}`);
    rules.push(`${NR} .slide .table thead .on{background:${mbg};color:${mfg}}`);
  }
  const keyGroundHex = hex6(resolveColour(m, m.parts.keyCard.ground.value));
  if (keyGroundHex && contrastHex(keyGroundHex, behindHex) + 1e-9 < MARK_MIN) {
    const inkHex = hex6(resolveColour(m, INK_NAME)), lightHex = hex6(resolveColour(m, LIGHT_NAME));
    if (inkHex && lightHex) {
      for (const g of MARK_ORDER) {
        const gh = hex6(resolveColour(m, g));
        if (!gh || contrastHex(gh, behindHex) + 1e-9 < MARK_MIN) continue;
        const ci = contrastHex(inkHex, gh), cl = contrastHex(lightHex, gh);
        if (ci < TEXT_MIN && cl < TEXT_MIN) continue;
        const fg = ci >= cl ? INK_NAME : LIGHT_NAME;
        const emHex = hex6(resolveColour(m, m.parts.keyCard.em.value));
        const emVal = emHex && contrastHex(emHex, gh) >= TEXT_MIN ? colourCss(m.parts.keyCard.em.value) : `var(--${cssCustomName(fg)})`;
        rules.push(`${NR} .slide :is(.option.on,.layer.on,.quad>.cell.on,.tag--on,.app .line.on,.choices [aria-pressed=true],.table tfoot .on){--key-ground:var(--${cssCustomName(g)});--key-ink:var(--${cssCustomName(fg)});--key-em:${emVal};--key-rule:var(--${cssCustomName(fg)})}`);
        break;
      }
    }
  }
  rules.push(`${P} .fig text.g-ink{fill:var(--ink)}`);
  rules.push(`${P} .fig text.g-light{fill:var(--on-deep)}`);
  rules.push(`${P} .fig text.tl{fill:var(--body,var(--fg))}`);
  // Words on the chosen mark's fill take ink or the light colour, whichever holds on that fill.
  {
    const mainH = hex6(resolveColour(m, m.parts.figureMain.color.value));
    const inkH = hex6(resolveColour(m, 'ink')), lightH = hex6(resolveColour(m, 'on-deep'));
    if (mainH && inkH && lightH) rules.push(`${P} .fig text.w{fill:var(--${contrastHex(inkH, mainH) >= contrastHex(lightH, mainH) ? 'ink' : 'on-deep'})}`);
  }
  // The kit's colour and grounds pages are built by injectFrame in render.ts: they draw the look's own grounds and ink.
  // Our own spacing is comfortable first and becomes tight only when the look's body is short: spacing grows from the
  // tight floor to our own look's comfortable space as the content stage grows, and stops there (type sizes stay the look's steps).
  const kcStage = f.kinds.content, kcGroundHex = hex6(resolveColour(m, kcStage.ground.value)) ?? '#FFFFFF';
  const sbStage = stageBox(m, kcStage, kcGroundHex);
  let stageH = layout.boxed ? sbStage[3] : Math.max(80, kcStage.body.box[3] - SOURCE_H - SOURCE_GAP);
  if (layout.boxed && layout.kinds.content.kickerBody) stageH -= 32;
  else if (!layout.boxed && layout.kinds.content.kickerBody && (anchorOf(kcStage) !== 'top' || (layout.kinds.content.titleFit?.top ?? 0) < 34)) stageH -= 48;
  const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
  const mixPx = (a: number, b: number, t: number): string => `${Math.round((a + (b - a) * t) * 100) / 100}px`;
  // Options: tight 328.75px at the floor, comfortable 480.75px at our own row space; rows share the height evenly.
  const rOpt = clamp01((stageH - 328.75) / 152);
  // The vertical spacing grows to our own row space; the side inset stays at the roomy minimum so a row does not wrap early.
  rules.push(`${NR} .slide .stage .option{padding:${mixPx(14, 40, rOpt)} 26px ${mixPx(10, 26, rOpt)}}`);
  rules.push(`${NR} .slide .stage .option>h3{margin:${mixPx(2, 8, rOpt)} 0 ${mixPx(10, 30, rOpt)}}`);
  rules.push(`${NR} .slide .stage .option>div{padding:${mixPx(6, 18, rOpt)} 0;gap:${mixPx(2, 6, rOpt)}}`);
  // The type specimen's rows share the stage height evenly without pushing a glyph out of its line.
  rules.push(`${NR} .slide:has(>.stage>.rows>.row>span.num.em) .rows{grid-auto-rows:minmax(min-content,1fr);height:100%;padding-top:12px}`);
  rules.push(`${NR} .slide:has(>.stage>.rows>.row>span.num.em) .row:first-child{padding:14px 0}`);
  // Metrics and the screen mock likewise: comfortable at the look's own space, tighter only where the body is short.
  const rMet = clamp01((stageH - 375) / 105);
  rules.push(`${NR} .slide .stage .metric{padding-top:${mixPx(26, 38, rMet)};gap:${mixPx(10, 12, rMet)}}`);
  rules.push(`${NR} .slide .stage .metrics[data-rows="1"] .metric{padding-top:${mixPx(26, 44, rMet)};gap:${mixPx(10, 20, rMet)}}`);
  const rApp = clamp01((stageH - 375) / 165);
  rules.push(`${NR} .slide .stage .app>header{height:${mixPx(48, 64, rApp)};padding:0 ${mixPx(20, 30, rApp)}}`);
  rules.push(`${NR} .slide .stage .app>div{padding:${mixPx(16, 30, rApp)};gap:${mixPx(6, 18, rApp)}}`);
  rules.push(`${NR} .slide .stage .app .line{padding:${mixPx(6, 18, rApp)} ${mixPx(14, 22, rApp)}}`);
  rules.push(`${NR} .slide .stage .app .go{padding:${mixPx(8, 14, rApp)} ${mixPx(18, 28, rApp)}}`);
  rules.push(`@media print{${P} #doc .doc-tile :is(h1,.h){line-height:1.4}}`);
  rules.push(`${P} .slide .head h2,${P} .slide:has(.cover) .cover>h1,${P} .slide:has(.section) .section h1,${P} .slide[data-ground=night] .statement h1,${P} .slide[data-zz-kind="closing"] .statement h1,${P} .slide[data-zz-kind="statement-section"] .statement h1,${P} .slide[data-zz-kind="verdict"] .verdict h1{color:var(--fg)}`);
  // Reading column: their words and logo stand in the flow, never wider than the column.
  rules.push(`${P} .slide .tpl-label{box-sizing:border-box}`);
  const reading = 'html.tpl-frame.reading';
  rules.push(`${reading} .slide .tpl-label{width:auto!important;max-width:100%;height:auto!important;white-space:normal}`);
  rules.push(`${reading} .slide .tpl-fixed{position:static;order:10;width:auto!important;max-width:100%;height:auto!important;white-space:normal}`);
  // One reading column: the logo or its plate, label, rule, title, fixed words and footer words all start at the left text edge.
  rules.push(`${reading} .slide .tpl-logo{justify-content:flex-start!important;align-self:flex-start!important}`);
  rules.push(`${reading} .slide .tpl-label,${reading} .slide .tpl-label-above{justify-content:flex-start!important;text-align:left!important;align-self:flex-start!important}`);
  rules.push(`${reading} .slide .tpl-label-above{width:auto!important;max-width:100%!important}`);
  rules.push(`${reading} .slide .tpl-fixed{justify-content:flex-start!important;text-align:left!important;align-self:flex-start!important}`);
  rules.push(`${reading} .slide :is(.head h2,.cover>h1,.section h1,.statement h1){text-align:left!important}`);
  rules.push(`${reading} .slide>.foot,${reading} .slide>.foot .source{justify-content:flex-start!important;text-align:left!important}`);
  rules.push(`${reading} .slide .stage .no{font-size:var(--s5)!important}`);
  // A sign with a light and a dark file sits inside spans; it takes the same size as a single-file sign, on the slide and in the phone column.
  rules.push(`${P} .product-sign>span>img{display:block;max-width:min(100%,var(--logo-w));height:var(--logo-h);object-fit:contain;object-position:left center}`);
  rules.push(`${P}.reading .slide .stage .product-sign>span>img{height:40px;max-width:min(100%,240px);width:auto}`);
  // The in-flow sign steps aside where the frame draws the logo in its own slot.
  if (f.kinds.cover.logos.length > 0) rules.push(`${P} .slide:has(.cover) .cover>:is(.eyebrow,[data-sign]){display:none}`);
  // A cover label above the title, a rule above it and the panel where our facts stand, when their cover gives them.
  const coverLabel = f.kinds.cover.labelAbove;
  const coverRuleIdx = (f.kinds.cover.shapes ?? []).findIndex((sh) => sh.rect.measure?.kind === 'word-rule');
  if (coverLabel || coverRuleIdx >= 0) {
    const bits = [
      'display:block', 'grid-area:2/1/3/3', 'align-self:end', 'justify-self:stretch', 'margin:0 0 24px',
      `text-align:${alignOf('cover')}`,
    ];
    if (coverLabel) {
      bits.push(`color:${ink(coverLabel.color.value)}`);
      if (coverLabel.face) bits.push(`font-family:${faceCss(coverLabel.face.value)}`);
      bits.push(`text-transform:${coverLabel.caps.value ? 'uppercase' : 'none'}`);
      bits.push(`letter-spacing:${cssLength(coverLabel.tracking.value)}`);
    }
    if (coverRuleIdx >= 0) {
      const sh = f.kinds.cover.shapes[coverRuleIdx]!;
      const px = Number(sh.rect.measure?.border_px ?? 2);
      bits.push(`border-top:${px}px solid ${ink(sh.fill.value)}`, 'padding-top:12px', 'margin-bottom:24px');
      rules.push(`${NR} .slide:has(.cover) .tpl-shape-cover-${coverRuleIdx}{display:none}`);
    }
    // The rule under the logo stands at the same height in both languages: its row is fixed under the logo's box.
    const coverLogoBox = f.kinds.cover.logos[0]?.box;
    const coverTop = f.kinds.cover.body.box[1];
    if (coverRuleIdx >= 0 && !layout.boxed && coverLogoBox) rules.push(`${NR} .slide:has(.cover) .cover{grid-template-rows:${cssPx(Math.max(0, coverLogoBox[1] + coverLogoBox[3] + 24 - coverTop))} auto auto auto minmax(0,1fr)}`);
    rules.push(`${P} .slide:has(.cover) .cover>:is(.eyebrow,[data-sign]){display:none}`);
    rules.push(`${P} .slide:has(.cover) .cover>.tpl-label-above{${bits.join(';')}}`);
    rules.push(`${P} .slide:has(.cover) .cover>.tpl-label-above>.tpl-fixed{position:static;display:inline;font:inherit;color:inherit;white-space:normal;overflow:visible;pointer-events:none}`);
  }
  const coverPanel = f.kinds.cover.panel;
  const coverPanelBox = coverPanel?.box.box;
  const coverPanelShapeIdx = coverPanelBox
    ? f.kinds.cover.shapes.findIndex((sh) => !sh.arc && sh.rect.box.every((v, i) => v === coverPanelBox[i]))
    : -1;
  // A cover with a dark block keeps the order logo, rule, label, title, line below, block, chapter row, footer words.
  // The block is its words plus 24 px above and below, 28 px under the line below; the chapter row stands 24 px under it.
  // A cover with a dark block keeps the order logo, rule, label, title, line below, block, chapter row, footer words.
  // In our flow (a measured frame) the block is the facts' own box: the stack runs in one column, the facts inside it.
  // A boxed frame keeps the read block box and places the facts within it.
  const coverPanelFlow = !layout.boxed && Boolean(coverPanelBox);
  const coverNoFacts = `${NR} .slide:has(.cover):not(:has(.cover>.meta:not(:empty)))`;
  if (coverPanel) {
    const b = coverPanel.box.box;
    const ca = alignOf('cover');
    const items = ca === 'center' ? 'center' : 'flex-start';
    rules.push(`${NR} .slide:has(.cover) .cover>.meta>span:first-child{color:${ink(coverPanel.label.value)}}`);
    if (coverPanelFlow) {
      rules.push(`${coverNoFacts} .cover>.meta{display:none}`);
    } else {
      rules.push(`${NR} .slide:has(.cover) .cover>.meta{grid-area:auto;position:absolute;left:${cssPx(b[0] + 24)};top:${cssPx(b[1] + 18)};width:${cssPx(Math.max(0, b[2] - 48))};height:auto;margin:0;display:flex;flex-direction:column;justify-content:flex-start;align-items:${items};gap:6px;color:${ink(coverPanel.value.value)};font-size:var(--t1);line-height:1.3;text-align:${ca}}`);
      if (coverPanelShapeIdx >= 0) rules.push(`${coverNoFacts} .tpl-shape-cover-${coverPanelShapeIdx}{display:none}`);
    }
  }
  // The label above the title on content pages: their face, colour, capitals and spacing over our words.
  {
    const cl = f.kinds.content.labelAbove;
    if (cl) {
      const kb = [`font-family:${faceCss(cl.face?.value ?? m.parts.label.face.value)}`, `color:${ink(cl.color.value)}`, `letter-spacing:${cssLength(cl.tracking.value)}`, 'font-weight:400'];
      if (cl.caps?.value) kb.push('text-transform:uppercase');
      rules.push(`${P} .slide .head .kicker{${kb.join(';')}}`);
    }
  }
  // The cover's facts and supporting sentence share the title's alignment.
  rules.push(`${P} .slide:has(.cover) .cover>.lede{text-align:${alignOf('cover')}}`);
  rules.push(`${P} .slide:has(.cover) .cover>.meta{text-align:${alignOf('cover')}${!coverPanel ? `;justify-content:${alignOf('cover') === 'center' ? 'center' : 'flex-start'}` : ''}}`);
  // In a table without vertical lines a marked first cell keeps the same space before its first word as after its last.
  if (m.forms.table.value !== 'grid') rules.push(`${NR} .slide .table :is(thead,tbody,tfoot) tr>:is(th,td).on:first-child{padding-left:24px}`);
  // Non-reading slide structure: we place our parts in the frame's boxes ourselves.
  for (const kind of cssKinds) {
    const k = frameOf(kind);
    const S = nsel[kind];
    const pair = pairOfKind(kind);
    // Logo boxes and labels stay where the frame puts them; on a cover the footer words keep the colour read from their cover,
    // and where the cover gives none they take the cover's text colour, not the content page's grey.
    const labelInk = kind === 'cover' && pair.footer.color.from === 'ours' ? ink(pair.title.color.value) : ink(pair.footer.color.value);
    if (k.label.text.value) rules.push(`${S} .tpl-label{color:${labelInk}}`);
    // Our source line stands inside the body box, above their footer (or just below a body box too small for both).
    const ss = sourceSlot(m, k, kind, hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF');
    rules.push(`${S} .foot .source{position:absolute;left:${cssPx(ss.left)};top:${cssPx(ss.top)};width:${cssPx(ss.width)};height:${cssPx(ss.height)};margin:0;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;clip-path:inset(0);color:${ss.color};font-size:var(--t1);line-height:${cssPx(ss.height)}}`);
    // Page number in its own box and style when the layout has one.
    if (k.pageStyle) {
      const align = k.pageStyle.align.value;
      const justify = align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start';
      rules.push(`${S} .foot .no{position:absolute;left:${cssPx(k.page.box[0])};top:${cssPx(k.page.box[1])};width:${cssPx(k.page.box[2])};height:${cssPx(k.page.box[3])};margin:0;display:flex;align-items:center;justify-content:${justify};color:${ink(k.pageStyle.color.value)};font-weight:${k.pageStyle.weight?.value ?? 400};font-size:var(--t1);line-height:1.3${k.pageStyle.face ? `;font-family:${faceCss(k.pageStyle.face.value)}` : ''}}`);
    } else if (layout.boxed) {
      rules.push(`${S} .foot .no{display:none}`);
    } else {
      const right = k.page.box[0] > 720;
      rules.push(`${S} .foot .no{position:absolute;left:${cssPx(k.page.box[0])};top:${cssPx(k.page.box[1])};width:${cssPx(k.page.box[2])};height:${cssPx(k.page.box[3])};margin:0;display:flex;align-items:center;justify-content:${right ? 'flex-end' : 'flex-start'};color:var(--sub);font-weight:500;font-size:var(--t1);line-height:1.3}`);
    }
  }
  // Cover with a picture stays inside the frame's body box: the words on the left, the picture filling the right.
  const bleedRules = (S: string, b: Box): void => {
    const gap = 32, leftW = Math.max(240, Math.round(b[2] * 5 / 11)), rightX = b[0] + leftW + gap, rightW = Math.max(120, b[2] - leftW - gap);
    rules.push(`${S}.bleed>.stage{position:absolute;left:${cssPx(b[0])};top:${cssPx(b[1])};width:${cssPx(leftW)};height:${cssPx(b[3])};padding:0;align-content:center}`);
    rules.push(`${S}.bleed>.visual{position:absolute;left:${cssPx(rightX)};top:${cssPx(b[1])};width:${cssPx(rightW)};height:${cssPx(b[3])};margin:0;overflow:hidden}`);
  };
  if (!layout.boxed) {
    const spec = layout.kinds.content, k = f.kinds.content, S = nsel.content, t = spec.titleFit;
    if (t) {
      rules.push(`${S}{display:block;padding:0}`);
      rules.push(`${S} .stage{position:absolute;left:${cssPx(k.body.box[0])};top:${cssPx(k.body.box[1])};width:${cssPx(k.body.box[2])};height:${cssPx(Math.max(80, k.body.box[3] - SOURCE_H - SOURCE_GAP))}}`);
      rules.push(`${S}:has(>.stage>.quad):not(:has(>.foot>.source:not([data-foot-chapter]):not(:empty))) .stage{bottom:${cssPx(810 - contentAvailBottom(m, k, hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF'))};height:auto}`);
      bleedRules(S, [k.body.box[0], k.body.box[1], k.body.box[2], Math.max(80, k.body.box[3] - SOURCE_H - SOURCE_GAP)]);
      const anchor = anchorOf(k);
      if (spec.kickerBody) {
        if (anchor !== 'top') {
          rules.push(`${S} .head{position:absolute;left:${cssPx(t.left)};top:${cssPx(t.top)};width:${cssPx(t.width)};height:${cssPx(k.title.box[3])};display:flex;flex-direction:column;justify-content:${ANCHOR_JUSTIFY[anchor]};gap:0}`);
          rules.push(`${S} .head h2{position:static;left:auto;top:auto;width:100%;max-width:none}`);
          rules.push(`${S} .head .kicker{position:absolute;left:0;top:${cssPx(k.body.box[1] - t.top)};width:${cssPx(t.width)};z-index:1;text-align:${alignOf('content')}}`);
        } else if (t.top >= 34) {
          // The chapter line goes above the title, as in the other looks, with room between it and the title.
          rules.push(`${S} .head{position:static;display:block}`);
          rules.push(`${S} .head h2{position:absolute;left:${cssPx(t.left)};top:${cssPx(t.top)};width:${cssPx(t.width)};max-width:none}`);
          rules.push(`${S} .head .kicker{position:absolute;left:${cssPx(t.left)};top:${cssPx(t.top - 30)};width:${cssPx(t.width)};z-index:1;text-align:${alignOf('content')}}`);
        } else {
          rules.push(`${S} .head{position:static;display:block}`);
          rules.push(`${S} .head h2{position:absolute;left:${cssPx(t.left)};top:${cssPx(t.top)};width:${cssPx(t.width)};max-width:none}`);
          rules.push(`${S} .head .kicker{position:absolute;left:${cssPx(t.left)};top:${cssPx(k.body.box[1])};width:${cssPx(t.width)};z-index:1;text-align:${alignOf('content')}}`);
        }
        if (anchor !== 'top' || t.top < 34) rules.push(`${S}:has(.head .kicker) .stage{top:${cssPx(k.body.box[1] + 48)};height:${cssPx(Math.max(80, k.body.box[3] - 48 - SOURCE_H - SOURCE_GAP))}}`);
      } else {
        const anchored = anchor !== 'top' ? `height:${cssPx(k.title.box[3])};align-content:${ANCHOR_ALIGN[anchor]};` : 'height:auto;';
        rules.push(`${S} .head{position:absolute;left:${cssPx(t.left)};top:${cssPx(t.top)};width:${cssPx(t.width)};${anchored}display:grid;gap:10px}`);
        rules.push(`${S} .head h2{max-width:none}`);
        rules.push(`${S} .head .kicker{text-align:${alignOf('content')}}`);
      }
    }
    for (const kind of KIND_NAMES) {
      const sp = layout.kinds[kind];
      if (sp.talk) {
        const K = nsel[kind];
        const tk = sp.talk;
        const talkTop = cssPx(kind === 'cover' ? tk.top - COVER_TALK_RAISE_OPEN : tk.top);
        rules.push(`${K}>.talk{position:absolute;grid-row:auto;left:${cssPx(tk.left)};top:${talkTop};width:${cssPx(tk.width)};height:auto;z-index:1;color:${tk.color};font-size:var(--t1);line-height:${kind === 'cover' ? COVER_TALK_LH : 1.2}}`);
        rules.push(`${K}>.talk>span{gap:${kind === 'cover' ? COVER_TALK_GAP : 6}px}`);
        rules.push(`${K}>.talk i{background:${tk.color};opacity:.3}`);
        rules.push(`${K}>.talk :is(.read,.now) i{background:${tk.color};opacity:1}`);
      } else {
        rules.push(`${nsel[kind]}>.talk{display:none}`);
        if (kind === 'section') {
          rules.push(`${NR} .slide[data-zz-kind="section"]>.foot{display:flex}`);
          rules.push(`${NR} .slide[data-zz-kind="section"]>.foot .source.only-chapter{${secChapStyle}}`);
        }
      }
    }
    // Closing and other statement pages flow inside their frame's clear part.
    for (const [kind, marker] of [['closing', 'closing'], ['section', 'statement-section']] as const) {
      if (!f.kinds[kind]) continue;
      const k = f.kinds[kind];
      const S = `${NR} .slide[data-zz-kind="${marker}"]`;
      const al = alignOf(kind);
      if (marker === 'closing') {
        // The closing stack flows in one column: title, lede, then the source or chapter line under it.
        // The foot line keeps its frame place when short and moves down with the lede when long; nothing is drawn over it.
        const ground = hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF';
        const ss = sourceSlot(m, k, 'closing', ground);
        const padLeft = k.title.box[0], padRight = Math.max(0, 1440 - (padLeft + k.title.box[2]));
        const padBottom = Math.max(0, 810 - (ss.top + SOURCE_H));
        // A measured frame's closing title starts its stack; the stage carries 8 px of room for the first line's glyphs.
        const tuck = k.title.from === 'measured' ? 8 : 0;
        const padTop = k.title.box[1] + SOURCE_H + CLOSING_LINE_GAP - tuck;
        rules.push(`${S}{display:flex!important;flex-direction:column;align-items:stretch;row-gap:0!important;padding:${cssPx(padTop)} ${cssPx(padRight)} ${cssPx(padBottom)} ${cssPx(padLeft)}}`);
        rules.push(`${S}>.stage{position:static!important;inset:auto!important;display:flex!important;flex-direction:column;flex:1 0 auto;width:auto;height:auto!important;min-height:0;padding:${tuck ? cssPx(tuck) : '0'} 0 0;margin:0}`);
        rules.push(`${S} .statement{display:flex;flex-direction:column;align-items:${al === 'center' ? 'center' : 'flex-start'};gap:24px;width:100%;max-width:${cssPx(k.title.box[2])};height:auto;margin:auto 0;text-align:${al}}`);
        rules.push(`${S} .statement h1{font-size:var(--t7);color:var(--fg);text-align:${al};width:100%}`);
        rules.push(`${S} .statement .lede{color:var(--body);text-align:${al};width:100%;max-width:820px}`);
        rules.push(`${S}>.foot{position:static!important;display:flex;flex:none;align-self:stretch;margin:0;padding:${cssPx(CLOSING_LINE_GAP)} 0 0;width:auto;height:auto;box-sizing:border-box}`);
        rules.push(`${S}>.foot .source{position:static!important;left:auto!important;top:auto!important;display:block;width:100%!important;height:${cssPx(SOURCE_H)};margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;clip-path:inset(0);font-size:var(--t1);line-height:${cssPx(SOURCE_H)};text-align:${al}}`);
        continue;
      }
      rules.push(`${S} .statement{display:grid;align-content:center;justify-items:${al === 'center' ? 'center' : 'start'};gap:24px;max-width:${cssPx(k.title.box[2])};height:100%;text-align:${al}}`);
      rules.push(`${S} .statement h1{font-size:var(--t7);color:var(--fg);text-align:${al}}`);
      rules.push(`${S} .statement .lede{color:var(--body);text-align:${al}}`);
    }
    // A verdict stays on the content page: its sentence is the page title (moved into the head by the renderer), and its cards take the room it frees.
    if (f.kinds.content) {
      rules.push(`${NR} .slide[data-zz-kind="verdict"] .verdict{grid-template-rows:auto minmax(0,1fr);gap:24px}`);
      rules.push(`${NR} .slide[data-zz-kind="verdict"] .verdict>header{max-width:none;align-content:start;gap:8px}`);
      rules.push(`${NR} .slide .head h2.verdict-title .em{color:inherit}`);
    }

    // A measured frame's cover: label, title, line below, block with its facts inside it, chapter row flow in one column.
    // The facts stand side by side in equal columns; when one does not fit its column they stand under one another.
    if (coverPanelFlow && coverPanelBox) {
      const k = f.kinds.cover, S = `${NR} .slide[data-zz-kind="cover"]`;
      const ca = alignOf('cover');
      const panelShape = coverPanelShapeIdx >= 0 ? k.shapes[coverPanelShapeIdx] : undefined;
      const fill = panelShape ? ink(panelShape.fill.value) : ink(coverPanel.fill.value);
      let radius = '';
      if (panelShape) {
        if (panelShape.ellipse?.value) radius = 'border-radius:50%;';
        else if (panelShape.radius) {
          if (isLengthValue(panelShape.radius.value)) radius = `border-radius:${cssLength(panelShape.radius.value)};`;
          else if ((CORNER_NAMES as readonly string[]).includes(panelShape.radius.value)) radius = `border-radius:var(--corner-${cssCustomName(panelShape.radius.value)});`;
        }
      }
      const logoBox = k.logos[0]?.box;
      const coverTop = k.body.box[1];
      const padTop = logoBox ? Math.max(0, logoBox[1] + logoBox[3] + 24 - coverTop) : 0;
      if (coverPanelShapeIdx >= 0) rules.push(`${NR} .slide:has(.cover) .tpl-shape-cover-${coverPanelShapeIdx}{display:none}`);
      rules.push(`${S}{display:flex!important;flex-direction:column;align-items:stretch;row-gap:0!important}`);
      rules.push(`${S}>.stage{display:block!important;position:static!important;width:100%;height:auto;flex:none;min-height:0}`);
      rules.push(`${S}>.foot{display:none!important}`);
      rules.push(`${S} .cover{display:flex;flex-direction:column;align-items:flex-start;height:auto;width:100%;padding-top:${cssPx(padTop)};row-gap:0;column-gap:0}`);
      rules.push(`${S} .cover>.tpl-label-above{align-self:stretch;width:100%}`);
      rules.push(`${S} .cover>h1{position:static;width:100%;max-width:${cssPx(k.title.box[2])};margin:0;left:auto;top:auto;transform:none}`);
      rules.push(`${S} .cover>.lede{position:static;width:100%;max-width:820px;margin:28px 0 0;left:auto;top:auto;transform:none}`);
      rules.push(`${S} .cover>.meta{grid-area:auto;position:static;align-self:stretch;width:100%;max-width:100%;box-sizing:border-box;height:auto;margin:28px 0 0;padding:24px;display:flex;flex-wrap:nowrap;justify-content:flex-start;align-items:flex-start;column-gap:0;background:${fill};${radius}color:${ink(coverPanel.value.value)};font-size:var(--t1);line-height:1.3;text-align:${ca}}`);
      rules.push(`${S} .cover>.meta>span{flex:1 1 0;min-width:0;white-space:nowrap;text-align:inherit}`);
      rules.push(`${S} .cover>.meta.stacked{flex-direction:column;row-gap:6px}`);
      rules.push(`${S} .cover>.meta.stacked>span{flex:none;min-width:0;white-space:normal}`);
      rules.push(`${S}>.talk{position:static!important;left:auto!important;top:auto!important;margin:24px 0 0;width:100%!important;height:auto;flex:none;align-self:stretch;grid-row:auto}`);
      rules.push(`${coverNoFacts}>.talk{margin-top:28px}`);
      if (spec.talk) { rules.push(`${S}>.talk i{background:${spec.talk.color};opacity:.3}`); rules.push(`${S}>.talk :is(.read,.now) i{background:${spec.talk.color};opacity:1}`); }
    }
    return rules.join('\n');
  }
  // Boxed frame (PowerPoint): every kind places our parts in its boxes.
  rules.push(`${NR} .slide{display:block;padding:0}`);
  {
    const spec = layout.kinds.content, k = f.kinds.content;
    const S = nsel.content;
    const t = spec.titleFit!;
    const sb = stageBox(m, k, hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF');
    rules.push(`${S} .stage{position:absolute;left:${cssPx(sb[0])};top:${cssPx(sb[1])};width:${cssPx(sb[2])};height:${cssPx(sb[3])}}`);
    rules.push(`${S}:has(>.stage>.quad):not(:has(>.foot>.source:not([data-foot-chapter]):not(:empty))) .stage{bottom:${cssPx(810 - contentAvailBottom(m, k, hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF'))};height:auto}`);
    bleedRules(S, sb);
    const anchor = anchorOf(k);
    if (spec.kickerBody) {
      if (anchor !== 'top') {
        rules.push(`${S} .head{position:absolute;left:${cssPx(t.left)};top:${cssPx(t.top)};width:${cssPx(t.width)};height:${cssPx(k.title.box[3])};display:flex;flex-direction:column;justify-content:${ANCHOR_JUSTIFY[anchor]};gap:0}`);
        rules.push(`${S} .head h2{position:static;left:auto;top:auto;width:100%;max-width:none}`);
        rules.push(`${S} .head .kicker{position:absolute;left:0;top:${cssPx(k.body.box[1] - t.top)};width:${cssPx(t.width)};z-index:1;text-align:${alignOf('content')}}`);
      } else {
        rules.push(`${S} .head{position:static;display:block}`);
        rules.push(`${S} .head h2{position:absolute;left:${cssPx(t.left)};top:${cssPx(t.top)};width:${cssPx(t.width)};max-width:none}`);
        rules.push(`${S} .head .kicker{position:absolute;left:${cssPx(t.left)};top:${cssPx(k.body.box[1])};width:${cssPx(t.width)};z-index:1;text-align:${alignOf('content')}}`);
      }
      rules.push(`${S}:has(.head .kicker) .stage{top:${cssPx(sb[1] + 32)};height:${cssPx(sb[3] - 32)}}`);
    } else {
      const anchored = anchor !== 'top' ? `height:${cssPx(k.title.box[3])};align-content:${ANCHOR_ALIGN[anchor]};` : 'height:auto;';
      rules.push(`${S} .head{position:absolute;left:${cssPx(t.left)};top:${cssPx(t.top)};width:${cssPx(t.width)};${anchored}display:grid;gap:10px}`);
      rules.push(`${S} .head h2{max-width:none}`);
      rules.push(`${S} .head .kicker{text-align:${alignOf('content')}}`);
    }
  }
  {
    const spec = layout.kinds.cover;
    const S = nsel.cover;
    const t = spec.titleFit!, l = spec.ledeFit!;
    const anchor = anchorOf(f.kinds.cover);
    const titleTop = anchor === 'bottom' ? t.top + f.kinds.cover.title.box[3] : anchor === 'middle' ? t.top + f.kinds.cover.title.box[3] / 2 : t.top;
    const titleShift = anchor === 'bottom' ? ';transform:translateY(-100%)' : anchor === 'middle' ? ';transform:translateY(-50%)' : '';
    rules.push(`${S} .stage{position:absolute;inset:0;display:block}`);
    rules.push(`${S} .cover{display:block;height:auto}`);
    rules.push(`${S} .cover>h1{position:absolute;left:${cssPx(t.left)};top:${cssPx(titleTop)};width:${cssPx(t.width)};max-width:none;line-height:1.06${titleShift}}`);
    rules.push(`${S} .cover>.lede{position:absolute;left:${cssPx(l.left)};top:${cssPx(l.top)};width:${cssPx(l.width)};max-width:none;margin:0;text-align:${alignOf('cover')}}`);
    if (spec.meta) {
      const ms = spec.meta;
      rules.push(`${S} .cover>.meta{position:absolute;left:${cssPx(ms.left)};top:${cssPx(ms.top)};width:${cssPx(ms.width)};height:${cssPx(ms.height)};margin:0;display:flex;flex-wrap:wrap;justify-content:${alignOf('cover') === 'center' ? 'center' : 'flex-start'};align-content:flex-end;column-gap:40px;row-gap:2px;font-size:var(--t1);line-height:1.3;color:${ms.color};text-align:${alignOf('cover')}}`);
    } else {
      rules.push(`${S} .cover>.meta{display:none}`);
    }
    if (spec.talk) {
      const ts = spec.talk;
      const talkTop = cssPx(ts.top - COVER_TALK_RAISE);
      rules.push(`${S}>.talk{position:absolute;grid-row:auto;left:${cssPx(ts.left)};top:${talkTop};width:${cssPx(ts.width)};height:auto;z-index:1;color:${ts.color};font-size:var(--t1);line-height:${COVER_TALK_LH}}`);
      rules.push(`${S}>.talk>span{gap:${COVER_TALK_GAP}px}`);
      rules.push(`${S}>.talk i{background:${ts.color};opacity:.3}`);
      rules.push(`${S}>.talk :is(.read,.now) i{background:${ts.color};opacity:1}`);
    } else {
      rules.push(`${S}>.talk{display:none}`);
    }
  }
  {
    const spec = layout.kinds.dark;
    const S = nsel.dark;
    const t = spec.titleFit!, l = spec.ledeFit!;
    const anchor = anchorOf(f.kinds.dark);
    const titleTop = anchor === 'bottom' ? t.top + f.kinds.dark.title.box[3] : anchor === 'middle' ? t.top + f.kinds.dark.title.box[3] / 2 : t.top;
    const titleShift = anchor === 'bottom' ? ';transform:translateY(-100%)' : anchor === 'middle' ? ';transform:translateY(-50%)' : '';
    rules.push(`${S} .stage{position:absolute;inset:0;display:block}`);
    rules.push(`${S} .statement{display:block;max-width:none}`);
    rules.push(`${S} .statement h1{position:absolute;left:${cssPx(t.left)};top:${cssPx(titleTop)};width:${cssPx(t.width)};max-width:none${titleShift}}`);
    rules.push(`${S} .statement .lede{position:absolute;left:${cssPx(l.left)};top:${cssPx(l.top)};width:${cssPx(l.width)};max-width:none;margin:0;text-align:${alignOf('dark')}}`);
  }
  {
    const spec = layout.kinds.section;
    const S = nsel.section;
    const z = spec.section!;
    const anchor = anchorOf(f.kinds.section);
    const kb = f.kinds.section.title.box;
    rules.push(`${S} .stage{position:absolute;inset:0;display:block}`);
    const num = f.kinds.section.number;
    if (num) {
      // Their chapter number stands in its own box, in their colour; the title stands in the title box, aligned as theirs is.
      const nb = num.box.box;
      const hTop = anchor === 'bottom' ? 'top:100%;transform:translateY(-100%)' : anchor === 'middle' ? 'top:50%;transform:translateY(-50%)' : 'top:0';
      const numJustify = num.align.value === 'center' ? 'center' : num.align.value === 'right' ? 'flex-end' : 'flex-start';
      const numItems = num.anchor.value === 'middle' ? 'center' : num.anchor.value === 'bottom' ? 'flex-end' : 'flex-start';
      rules.push(`${S} .section{position:absolute;left:${cssPx(kb[0])};top:${cssPx(kb[1])};width:${cssPx(kb[2])};height:${cssPx(kb[3])};max-width:none;display:block}`);
      rules.push(`${S} .section h1{position:absolute;left:0;${hTop};width:100%;max-width:none;margin:0;text-align:${alignOf('section')}}`);
      rules.push(`${S} .section .no{position:absolute;left:${cssPx(nb[0] - kb[0])};top:${cssPx(nb[1] - kb[1])};width:${cssPx(nb[2])};height:${cssPx(nb[3])};margin:0;display:flex;align-items:${numItems};justify-content:${numJustify};text-align:${num.align.value};color:${ink(num.color.value)};line-height:1;z-index:1}`);
    } else {
      if (anchor === 'bottom') rules.push(`${S} .section{position:absolute;left:${cssPx(z.left)};top:auto;bottom:${cssPx(810 - (kb[1] + kb[3]))};width:${cssPx(z.width)};height:auto;max-width:none;display:grid;align-content:start;gap:32px}`);
      else if (anchor === 'middle') rules.push(`${S} .section{position:absolute;left:${cssPx(z.left)};top:${cssPx(kb[1] + kb[3] / 2)};transform:translateY(-50%);width:${cssPx(z.width)};height:auto;max-width:none;display:grid;align-content:start;gap:32px}`);
      else rules.push(`${S} .section{position:absolute;left:${cssPx(z.left)};top:${cssPx(z.top)};width:${cssPx(z.width)};height:${cssPx(z.height)};max-width:none;display:grid;align-content:start;gap:32px}`);
      if (alignOf('section') === 'center') rules.push(`${S} .section .no{text-align:center}`);
      // A section page of theirs with no number of its own does not draw ours; one arranged by us keeps it.
      // The phone card follows the slide: no number where the slide draws none.
      if (!sectionNumberDrawn(f)) {
        rules.push(`${S} .section .no{display:none}`);
        rules.push(`${rsel.section} .section .no{display:none!important}`);
      }
    }
    if (spec.talk) {
      const ts = spec.talk;
      rules.push(`${S}>.talk{position:absolute;grid-row:auto;left:${cssPx(ts.left)};top:${cssPx(ts.top)};width:${cssPx(ts.width)};height:auto;z-index:1;color:${ts.color};font-size:var(--t1);line-height:1.2}`);
      rules.push(`${S}>.talk>span{gap:6px}`);
      rules.push(`${S}>.talk i{background:${ts.color};opacity:.3}`);
      rules.push(`${S}>.talk :is(.read,.now) i{background:${ts.color};opacity:1}`);
    } else {
      rules.push(`${S}>.talk{display:none}`);
      rules.push(`${NR} .slide[data-zz-kind="section"]>.foot{display:flex}`);
      rules.push(`${NR} .slide[data-zz-kind="section"]>.foot .source.only-chapter{${secChapStyle}}`);
    }
  }
  // Boxed closing and other statement pages: the statement stands in the frame's title box, its sentence and source under it in the clear part.
  for (const [kind, marker] of [['closing', 'closing'], ['section', 'statement-section']] as const) {
    if (!f.kinds[kind]) continue;
    const k = f.kinds[kind];
    const S = `${NR} .slide[data-zz-kind="${marker}"]`;
    const kb = k.title.box;
    const anchor = anchorOf(k);
    const titleTop = anchor === 'bottom' ? kb[1] + kb[3] : anchor === 'middle' ? kb[1] + kb[3] / 2 : kb[1];
    const titleShift = anchor === 'bottom' ? ';transform:translateY(-100%)' : anchor === 'middle' ? ';transform:translateY(-50%)' : '';
    const steps = kind === 'closing' ? STATEMENT_STEPS : COVER_STEPS;
    const maxLines = kind === 'closing' ? 2 : 3;
    const px = steps.find((v) => v * 1.12 * maxLines <= kb[3] && v * 11 <= kb[2]) ?? STATEMENT_STEPS[STATEMENT_STEPS.length - 1]!;
    const al = alignOf(kind);
    if (marker === 'statement-section') {
      // A statement on a section frame flows in the clear part from the title box down to the source line.
      const ground = hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF';
      const ss = sourceSlot(m, k, 'section', ground);
      const top = kb[1];
      let bottom = ss.top > top ? Math.max(top + 80, ss.top - 16) : Math.min(810 - 16, top + kb[3]);
      // The statement keeps 12 px from any frame shape below it (Eskerlune's short rule under the lede).
      for (const sh of k.shapes) {
        if (sh.arc || !shapeVisible(m, sh, ground)) continue;
        const b = sh.rect.box;
        if (b[0] < kb[0] + kb[2] && b[0] + b[2] > kb[0] && b[1] > top) bottom = Math.min(bottom, b[1] - 12);
      }
      bottom = Math.max(top + 80, bottom);
      rules.push(`${S} .stage{position:absolute;inset:0;display:block}`);
      rules.push(`${S} .statement{position:absolute;left:${cssPx(kb[0])};top:${cssPx(top)};width:${cssPx(kb[2])};height:${cssPx(Math.max(80, bottom - top))};max-width:none;margin:0;display:grid;align-content:${anchor === 'bottom' ? 'end' : 'start'};justify-items:${al === 'center' ? 'center' : 'start'};gap:16px;text-align:${al}}`);
      rules.push(`${S} .statement h1{position:static;margin:0;font-family:var(--title-face);font-size:${px}px;display:block;line-height:1.12;font-weight:var(--title-weight);color:var(--fg);text-align:${al};letter-spacing:0}`);
      rules.push(`${S} .statement .lede{position:static;margin:0;color:var(--body);text-align:${al}}`);
      continue;
    }
    const body = k.body.box;
    const ledeBox: Box = body[3] >= 40 && body[1] >= kb[1] + Math.min(kb[3], 40)
      ? body
      : [kb[0], Math.min(810 - 48, Math.max(kb[1] + 20, kb[1] + kb[3] + 16)), kb[2], 80];
    // The line under the title steps down with it, so the title is always the largest words on the page.
    const ledePx = LEDE_STEPS.find((v) => v <= px * 0.6 - 1e-9) ?? Math.max(12, Math.round(px * 0.6));
    // The closing stack flows in one column: the title stays in its box, the lede and the line under it (source or
    // chapter) flow below it, so a long lede pushes the line down instead of drawing over it. The foot line keeps
    // its frame place when short and moves down when long.
    const ground = hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF';
    const ss = sourceSlot(m, k, 'closing', ground);
    const padLeft = ledeBox[0], padRight = Math.max(0, 1440 - (padLeft + ledeBox[2]));
    const padBottom = Math.max(0, 810 - (ss.top + SOURCE_H));
    rules.push(`${S}{display:flex!important;flex-direction:column;align-items:stretch;row-gap:0!important;padding:0 0 ${cssPx(padBottom)} 0}`);
    rules.push(`${S}>.stage{position:static!important;inset:auto!important;display:block!important;flex:1 0 auto;width:auto;height:auto!important;min-height:0;padding:${cssPx(ledeBox[1])} ${cssPx(padRight)} 0 ${cssPx(padLeft)};margin:0;box-sizing:border-box}`);
    rules.push(`${S} .statement{display:block;width:100%;max-width:none;margin:0}`);
    rules.push(`${S} .statement h1{position:absolute;left:${cssPx(kb[0])};top:${cssPx(titleTop)};width:${cssPx(kb[2])};max-width:none;margin:0;font-family:var(--title-face);font-size:${px}px;display:block;line-height:1.12;font-weight:var(--title-weight);color:var(--fg);text-align:${al};letter-spacing:0${titleShift}}`);
    rules.push(`${S} .statement .lede{position:static;display:block;width:100%;max-width:none;margin:0;color:var(--body);text-align:${al};font-size:${ledePx}px}`);
    rules.push(`${S}>.foot{position:static!important;display:flex;flex:none;align-self:stretch;margin:0;padding:${cssPx(CLOSING_LINE_GAP)} ${cssPx(padRight)} 0 ${cssPx(padLeft)};width:auto;height:auto;box-sizing:border-box}`);
    rules.push(`${S}>.foot .source{position:static!important;left:auto!important;top:auto!important;display:block;width:100%!important;height:${cssPx(SOURCE_H)};margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;clip-path:inset(0);font-size:var(--t1);line-height:${cssPx(SOURCE_H)};text-align:${al}}`);
  }
  // A verdict on a boxed content page: sentence in the title box, cards share the room it frees.
  if (f.kinds.content) {
    rules.push(`${NR} .slide[data-zz-kind="verdict"] .verdict{grid-template-rows:auto minmax(0,1fr);gap:24px}`);
    rules.push(`${NR} .slide[data-zz-kind="verdict"] .verdict>header{max-width:none;align-content:start;gap:8px}`);
    rules.push(`${NR} .slide .head h2.verdict-title .em{color:inherit}`);
  }
  return rules.join('\n');
}

/** Notes for template check and proof: a part of ours whose frame box is too small for our smallest step names that box. */
export function learnedFitNotes(rt: ResolvedTemplate): string[] {
  const f = rt.frame, layout = learnedLayout(rt), notes: string[] = [];
  for (const kind of KIND_NAMES) {
    const k = f.kinds[kind], spec = layout.kinds[kind];
    if (spec.titleFit && spec.titleFit.maxH < 21) notes.push(`note look.json: frame.${kind}.title [${k.title.box.join(', ')}]: our smallest title (18 px) does not fit the box`);
    if (spec.ledeFit && spec.ledeFit.maxH < 26) notes.push(`note look.json: frame.${kind}.body [${k.body.box.join(', ')}]: our smallest subtitle (18 px) does not fit the box`);
    if (kind === 'section' && spec.section && spec.section.height < 62) notes.push(`note look.json: frame.${kind}.title [${k.title.box.join(', ')}]: our smallest section opener does not fit the box`);
    if (layout.boxed && kind === 'cover' && !spec.meta) notes.push(`note look.json: frame.${kind}.title [${k.title.box.join(', ')}]: our meta line has no free place in the frame`);
    if ((kind === 'cover' || kind === 'section') && !spec.talk) notes.push(`note look.json: frame.${kind}.label [${k.label.box.join(', ')}]: our chapter line has no free place in the frame`);
  }
  return notes;
}
