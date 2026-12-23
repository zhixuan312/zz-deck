// Frame-aware geometry for a learned look: our parts stand in the frame's boxes, never on their text, logo or marks.
import { cssColor, cssCustomName, cssPx } from './writers.ts';
import { KIND_NAMES, type Box, type FrameJson, type FrameKind, type KindName, type MaterialJson, type ResolvedTemplate } from './types.ts';

export interface FitSpec { left: number; top: number; width: number; maxH: number; maxLines: number; steps: number[] }
export interface LedeFit { left: number; top: number; width: number; maxH: number; steps: number[] }
export interface SlotSpec { left: number; top: number; width: number; height: number; color: string }
export interface SectionFit { left: number; top: number; width: number; height: number; noSteps: number[]; hSteps: number[] }
export interface RuntimeKind {
  titleFit: FitSpec | null;
  ledeFit: LedeFit | null;
  meta: SlotSpec | null;
  talk: SlotSpec | null;
  section: SectionFit | null;
  kickerBody: boolean;
}
export interface RuntimeLayout { boxed: boolean; kinds: Record<KindName, RuntimeKind> }

const COVER_STEPS = [108, 86, 69, 44, 34, 28, 24, 18];
const CONTENT_STEPS = [44, 34, 28, 24, 18];
const STATEMENT_STEPS = [86, 69, 44, 34, 28, 24, 18];
const SECTION_H_STEPS = [69, 44, 34, 28, 24, 18];
const LEDE_STEPS = [28, 24, 18];
const TALK_H = 32;
const META_H = 48;
const SOURCE_H = 24;
// One line of our body text (--t2) between the last content and the source line; inside a card the source also clears the card's side inset.
const SOURCE_GAP = 25;
type TitleAnchor = 'top' | 'middle' | 'bottom';
const ANCHOR_JUSTIFY: Record<TitleAnchor, string> = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
const ANCHOR_ALIGN: Record<TitleAnchor, string> = { top: 'start', middle: 'center', bottom: 'end' };

export function boxedFrame(f: FrameJson): boolean {
  return KIND_NAMES.some((k) => f.kinds[k].title.from === 'read');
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
function fillHex(m: MaterialJson, fill: string): string | null {
  return hex6(resolveColour(m, fill));
}
function shapeVisible(m: MaterialJson, shape: FrameKind['shapes'][number], groundHex: string): boolean {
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
  const obs = [...hardObstacles(m, k, ground), ...own];
  for (let y = Math.max(0, Math.floor(ty - 10 - h)); y >= 0; y -= 4) {
    const r: Box = [tx, y, w, h];
    if (!anyOverlap(r, obs)) {
      const g = slotGround(m, k, r);
      return { left: tx, top: y, width: w, height: h, color: pairColour(m, 'cover', g).css };
    }
  }
  return null;
}
function shapeCoversPoint(m: MaterialJson, k: FrameKind, x: number, y: number): boolean {
  for (const s of k.shapes) {
    if (s.fill.value === 'transparent' || /^#\w{6}00$/i.test(s.fill.value)) continue;
    if (fillHex(m, s.fill.value) && insidePoint(x, y, s.rect.box)) return true;
  }
  return false;
}
function findTalk(m: MaterialJson, k: FrameKind, kind: KindName, ground: string, own: Box[]): SlotSpec | null {
  const label = k.label;
  if (!label.text.value.trim() && label.box[3] >= TALK_H && label.box[2] >= 120) {
    const r: Box = [label.box[0], label.box[1], label.box[2], label.box[3]];
    // An empty label box is a frame slot: text there may sit on their shape, but not on their logo, picture or fixed words.
    const hard: Box[] = [];
    const covered = shapeCoversPoint(m, k, r[0] + r[2] / 2, r[1] + r[3] / 2);
    if (!covered) for (const p of k.pictures) hard.push(p.box.box);
    for (const b of k.logos) hard.push(b.box);
    for (const fx of k.fixed ?? []) hard.push(fx.box.box);
    hard.push(k.title.box, k.body.box, ...own);
    if (!anyOverlap(r, hard, 0)) {
      const g = slotGround(m, k, r);
      return { left: r[0], top: r[1], width: r[2], height: r[3], color: pairColour(m, kind, g).css };
    }
  }
  const obs = [...hardObstacles(m, k, ground), ...own];
  const x = k.title.box[0];
  const maxRight = Math.min(1440 - 24, Math.max(k.title.box[0] + k.title.box[2], k.body.box[0] + k.body.box[2]));
  const w = Math.max(160, maxRight - x);
  const anchors = new Set<number>();
  if (label.text.value.trim()) anchors.add(label.box[1] - 2);
  else anchors.add(810 - 24);
  anchors.add((sourceFitsInBody(k) ? sourceSlotBox(k)[1] : k.source.box[1]) - 12);
  anchors.add(k.page.box[1] - 12);
  anchors.add(k.body.box[1] + k.body.box[3] + 52);
  const starts = [...anchors].map((a) => Math.round(a - TALK_H)).filter((y) => y >= k.title.box[1] && y + TALK_H <= 810);
  starts.sort((a, b) => b - a);
  for (const y of starts) {
    const r: Box = [x, y, w, TALK_H];
    if (!anyOverlap(r, obs)) {
      const g = slotGround(m, k, r);
      return { left: x, top: y, width: w, height: TALK_H, color: pairColour(m, kind, g).css };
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
    const r: Box = kind === 'content'
      ? [k.body.box[0], contentAvailBottom(m, k, ground) - SOURCE_H, k.body.box[2], SOURCE_H]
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
function contentAvailBottom(m: MaterialJson, k: FrameKind, ground: string): number {
  const base = k.body.box;
  const card = cardOf(m, k, ground);
  if (!card) return base[1] + base[3];
  const top = Math.min(base[1], card[1] + 8);
  // The source line keeps at least the card's side inset from the card's bottom edge, and stays inside the body box.
  const sideLeft = base[0] - card[0], sideRight = card[0] + card[2] - (base[0] + base[2]);
  const sideInset = Math.max(0, Math.min(sideLeft, sideRight) >= 0 ? Math.max(sideLeft, sideRight) : 0);
  let bottomLimit = Math.min(base[1] + base[3], card[1] + card[3] - sideInset);
  if (k.page.box[1] > top) bottomLimit = Math.min(bottomLimit, k.page.box[1] - 8);
  if (k.source.box[1] > top) bottomLimit = Math.min(bottomLimit, k.source.box[1] - 8);
  if (k.label.text.value.trim() && k.label.box[1] > top) bottomLimit = Math.min(bottomLimit, k.label.box[1] - 12);
  return Math.max(base[1] + 80 + SOURCE_H + SOURCE_GAP, bottomLimit);
}
function stageBox(m: MaterialJson, k: FrameKind, ground: string): Box {
  const base = k.body.box;
  const card = cardOf(m, k, ground);
  const top = card ? Math.min(base[1], card[1] + 8) : base[1];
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
  for (const kind of KIND_NAMES) {
    kinds[kind] = { titleFit: null, ledeFit: null, meta: null, talk: null, section: null, kickerBody: false };
  }
  if (!boxed) {
    // Stage-3 looks keep our flow for cover, section and dark; the content title keeps clear of their logo when it stands on it.
    for (const kind of ['cover', 'section'] as const) {
      const k = f.kinds[kind];
      const ground = hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF';
      if (kind === 'cover') kinds[kind].titleFit = { left: k.title.box[0], top: k.title.box[1], width: k.title.box[2], maxH: k.title.box[3], maxLines: 3, steps: COVER_STEPS };
      kinds[kind].talk = findTalk(m, k, kind, ground, []);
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
  for (const kind of KIND_NAMES) {
    const k = f.kinds[kind];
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
      kinds[kind].ledeFit = { left: k.body.box[0], top: k.body.box[1], width: k.body.box[2], maxH: sourceFitsInBody(k) ? Math.max(18, k.body.box[3] - SOURCE_H - SOURCE_GAP) : k.body.box[3], steps: LEDE_STEPS };
      const meta = findMeta(m, k, ground, []);
      kinds[kind].meta = meta;
      kinds[kind].talk = findTalk(m, k, kind, ground, meta ? [[meta.left, meta.top, meta.width, meta.height]] : []);
    } else if (kind === 'dark') {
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
    content: `${P} .slide:not(:has(.cover)):not(:has(.section)):not([data-ground=night])`,
    cover: `${P} .slide:has(.cover)`,
    dark: `${P} .slide[data-ground=night]:not(:has(.cover)):not(:has(.section))`,
    section: `${P} .slide:has(.section):not(:has(.cover))`,
    closing: `${P} .slide:has(.cover)`,
  };
  const nsel: Record<KindName, string> = {
    content: `${NR} .slide:not(:has(.cover)):not(:has(.section)):not([data-ground=night])`,
    cover: `${NR} .slide:has(.cover)`,
    dark: `${NR} .slide[data-ground=night]:not(:has(.cover)):not(:has(.section))`,
    section: `${NR} .slide:has(.section):not(:has(.cover))`,
    closing: `${NR} .slide:has(.cover)`,
  };
  const ink = (name: string): string => name.startsWith('#') ? cssColor(name) : colourCss(name);
  // Their title face draws every title: the slides, the opening page, the document, the phone column and the chapter number.
  rules.push(`${P} :is(#door h1,#doc h1,#doc h2,#doc h3,.slide .head h2,.slide .cover>h1,.slide .section h1,.slide .statement h1,.slide .section .no,.slide .quote blockquote){font-family:var(--title-face)}`);
  // Their figure face draws the big numbers as well as the figures.
  rules.push(`${P} .figure-no{font-family:var(--fig-font)}`);
  const titleAlign = m.parts.title.align?.value === 'center' ? 'center' : 'left';
  // The title alignment of each page kind is read for that kind; the look's own value stands only where none was read.
  const alignOf = (kind: KindName): 'left' | 'center' => {
    const v = f.kinds[kind].title.align?.value;
    return v === 'center' || v === 'left' ? v : titleAlign;
  };
  const anchorOf = (k: FrameKind): TitleAnchor => {
    const a = k.title.anchor?.value;
    return a === 'middle' || a === 'bottom' ? a : 'top';
  };
  // Their page number stays in its frame box when the chapter line takes the foot: the chapter line is ours.
  rules.push(`${NR} .slide:has(.section):has(>.talk)>.foot{display:flex}`);
  rules.push(`${NR} .slide:has(.section):has(>.talk)>.foot>.source{display:none}`);
  // The frame's kind decides the ground and the words' pair; our data-ground does not move theirs.
  for (const kind of KIND_NAMES) {
    const k = f.kinds[kind];
    const pair = m.textPairs[kind];
    rules.push(`${sel[kind]}{--bg:${ink(k.ground.value)};--fg:${ink(pair.title.color.value)};--sub:${ink(pair.footer.color.value)};--body:${ink(pair.body.color.value)}${k.dark.value ? ';--rule:var(--on-deep-rule);--em:var(--on-deep)' : ''}}`);
  }
  // In the phone column and paper the frame's shapes and pictures are not drawn, so our words take the pair that reads on the frame's own ground.
  const R = 'html.tpl-frame.reading';
  const rsel: Record<KindName, string> = {
    content: `${R} .slide:not(:has(.cover)):not(:has(.section)):not([data-ground=night])`,
    cover: `${R} .slide:has(.cover)`,
    dark: `${R} .slide[data-ground=night]:not(:has(.cover)):not(:has(.section))`,
    section: `${R} .slide:has(.section):not(:has(.cover))`,
    closing: `${R} .slide:has(.cover)`,
  };
  for (const kind of KIND_NAMES) {
    const k = f.kinds[kind];
    const g = hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF';
    const col = pairColour(m, kind, g).css;
    rules.push(`${rsel[kind]}{--bg:${ink(k.ground.value)};--fg:${col};--body:${col};--sub:${col}}`);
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
  rules.push(`${P} .slide .stage :is(.panel--deep,.option.on,.layer.on,.quad>.cell.on,.tag--on,.app .line.on) .label{color:inherit}`);
  rules.push(`${P} .slide .stage .app .line.on{background:var(--key-ground);color:var(--key-ink);--sub:var(--key-ink)}`);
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
  // The kit's colour and grounds pages: words take ink or the light colour on each fill; when neither holds they stand below it on the page.
  const directOn = (fillName: string): string | null => {
    const fill = hex6(resolveColour(m, fillName)), inkHex = hex6(resolveColour(m, INK_NAME)), lightHex = hex6(resolveColour(m, LIGHT_NAME));
    if (!fill || !inkHex || !lightHex) return null;
    const ci = contrastHex(inkHex, fill), cl = contrastHex(lightHex, fill);
    return ci >= TEXT_MIN || cl >= TEXT_MIN ? (ci >= cl ? INK_NAME : LIGHT_NAME) : null;
  };
  const colourSlide = `${NR} .slide[data-slide-id="colour"]`;
  ['ink', 'deep', 'mid', 'pale', 'mist'].forEach((name, i) => {
    const pick = directOn(name), v = `var(--${cssCustomName(name)})`, tag = `${colourSlide} .swatches>div:nth-child(${i + 1})`;
    if (i === 0) rules.push(`${tag}{background:${v}!important;color:var(--${cssCustomName(pick ?? LIGHT_NAME)})!important}`);
    else if (pick) rules.push(`${tag}{color:var(--${cssCustomName(pick)})!important}`);
    else rules.push(`${tag}{background:linear-gradient(${v},${v}) top/100% 58% no-repeat!important;background-color:transparent!important;color:var(--body)!important}`);
  });
  const groundsSlide = `${NR} .slide[data-slide-id="grounds"]`;
  ['white', 'paper', 'mist', 'deep'].forEach((name, i) => {
    if (i === 0) return;
    const pick = directOn(name), v = `var(--${cssCustomName(name)})`, tag = `${groundsSlide} .shots>figure:nth-child(${i + 1}) .panel`;
    if (pick) rules.push(`${tag}{color:var(--${cssCustomName(pick)})!important}`);
    else rules.push(`${tag}{background:linear-gradient(${v},${v}) top/100% 52% no-repeat!important;background-color:transparent!important;color:var(--body)!important;align-content:end}`);
  });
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
  rules.push(`${NR} .slide[data-slide-id="type"] .rows{grid-auto-rows:minmax(min-content,1fr);height:100%;padding-top:12px}`);
  rules.push(`${NR} .slide[data-slide-id="type"] .row:first-child{padding:14px 0}`);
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
  rules.push(`${P} .slide .head h2,${P} .slide:has(.cover) .cover>h1,${P} .slide:has(.section) .section h1,${P} .slide[data-ground=night] .statement h1{color:var(--fg)}`);
  // Reading column: their words and logo stand in the flow, never wider than the column.
  rules.push(`${P} .slide .tpl-label{box-sizing:border-box}`);
  const reading = 'html.tpl-frame.reading';
  rules.push(`${reading} .slide .tpl-label{width:auto!important;max-width:100%;height:auto!important;white-space:normal}`);
  rules.push(`${reading} .slide .tpl-fixed{position:static;order:10;width:auto!important;max-width:100%;height:auto!important;white-space:normal}`);
  rules.push(`${reading} .slide .stage .no{font-size:var(--s5)!important}`);
  // A sign with a light and a dark file sits inside spans; it takes the same size as a single-file sign, on the slide and in the phone column.
  rules.push(`${P} .product-sign>span>img{display:block;max-width:min(100%,var(--logo-w));height:var(--logo-h);object-fit:contain;object-position:left center}`);
  rules.push(`${P}.reading .slide .stage .product-sign>span>img{height:40px;max-width:min(100%,240px);width:auto}`);
  // The in-flow sign steps aside where the frame draws the logo in its own slot.
  if (f.kinds.cover.logos.length > 0) rules.push(`${P} .slide:has(.cover) .cover>:is(.eyebrow,[data-sign]){display:none}`);
  // Non-reading slide structure: we place our parts in the frame's boxes ourselves.
  for (const kind of KIND_NAMES) {
    const k = f.kinds[kind];
    const S = nsel[kind];
    // Logo boxes and labels stay where the frame puts them; the label takes the footer pair's colour.
    if (k.label.text.value) rules.push(`${S} .tpl-label{color:${ink(m.textPairs[kind].footer.color.value)}}`);
    // Our source line stands inside the body box, above their footer (or just below a body box too small for both).
    const ss = sourceSlot(m, k, kind, hex6(resolveColour(m, k.ground.value)) ?? '#FFFFFF');
    rules.push(`${S} .foot .source{position:absolute;left:${cssPx(ss.left)};top:${cssPx(ss.top)};width:${cssPx(ss.width)};height:${cssPx(ss.height)};margin:0;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;clip-path:inset(0);color:${ss.color};font-size:var(--t1);line-height:${cssPx(ss.height)}}`);
    // Page number in its own box and style when the layout has one.
    if (k.pageStyle) {
      const align = k.pageStyle.align.value;
      const justify = align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start';
      rules.push(`${S} .foot .no{position:absolute;left:${cssPx(k.page.box[0])};top:${cssPx(k.page.box[1])};width:${cssPx(k.page.box[2])};height:${cssPx(k.page.box[3])};margin:0;display:flex;align-items:center;justify-content:${justify};color:${ink(k.pageStyle.color.value)};font-weight:${k.pageStyle.weight?.value ?? 500};font-size:var(--t1);line-height:1.3}`);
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
        rules.push(`${K}>.talk{position:absolute;grid-row:auto;left:${cssPx(tk.left)};top:${cssPx(tk.top)};width:${cssPx(tk.width)};height:auto;z-index:1;color:${tk.color};font-size:var(--t1);line-height:1.2}`);
        rules.push(`${K}>.talk>span{gap:6px}`);
      } else {
        rules.push(`${nsel[kind]}>.talk{display:none}`);
      }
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
    rules.push(`${S} .cover>h1{position:absolute;left:${cssPx(t.left)};top:${cssPx(titleTop)};width:${cssPx(t.width)};max-width:none${titleShift}}`);
    rules.push(`${S} .cover>.lede{position:absolute;left:${cssPx(l.left)};top:${cssPx(l.top)};width:${cssPx(l.width)};max-width:none;margin:0;text-align:${alignOf('cover')}}`);
    if (spec.meta) {
      const ms = spec.meta;
      rules.push(`${S} .cover>.meta{position:absolute;left:${cssPx(ms.left)};top:${cssPx(ms.top)};width:${cssPx(ms.width)};height:${cssPx(ms.height)};margin:0;display:flex;flex-wrap:wrap;align-content:flex-end;column-gap:40px;row-gap:2px;font-size:var(--t1);line-height:1.3;color:${ms.color}}`);
    } else {
      rules.push(`${S} .cover>.meta{display:none}`);
    }
    if (spec.talk) {
      const ts = spec.talk;
      rules.push(`${S}>.talk{position:absolute;grid-row:auto;left:${cssPx(ts.left)};top:${cssPx(ts.top)};width:${cssPx(ts.width)};height:auto;z-index:1;color:${ts.color};font-size:var(--t1);line-height:1.2}`);
      rules.push(`${S}>.talk>span{gap:6px}`);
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
    }
    if (spec.talk) {
      const ts = spec.talk;
      rules.push(`${S}>.talk{position:absolute;grid-row:auto;left:${cssPx(ts.left)};top:${cssPx(ts.top)};width:${cssPx(ts.width)};height:auto;z-index:1;color:${ts.color};font-size:var(--t1);line-height:1.2}`);
      rules.push(`${S}>.talk>span{gap:6px}`);
    } else {
      rules.push(`${S}>.talk{display:none}`);
    }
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
