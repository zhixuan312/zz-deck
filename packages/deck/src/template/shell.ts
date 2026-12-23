// The viewer shell a learned look wears: the opening page, the document view and the blue parts of the bar
// are derived from the colours of their own file, never copied from our look. Every derived value says why in measure.
import type { FrameJson, FrameKind, From, MaterialJson, Value } from './types.ts';

type Shell = MaterialJson['shell'];
type Part = keyof Shell;
type Swatch = { key: string; hex: string; value: Value<string> };

const HEX = /^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/;

function hex6(value: string): string | null {
  const m = HEX.exec(value.trim());
  return m ? '#' + m[1]!.toUpperCase() : null;
}

function alphaOf(value: string): number {
  const m = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})$/.exec(value.trim());
  return m ? parseInt(m[1]!, 16) / 255 : 1;
}

function rgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-fA-F]{6})/.exec(hex);
  if (!m) return null;
  return [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16)) as [number, number, number];
}

export function luminanceOf(hex: string): number {
  const c = rgb(hex);
  if (!c) return 0;
  const v = c.map((x) => {
    const s = x / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
}

export function contrastOf(a: string, b: string): number {
  const x = luminanceOf(a), y = luminanceOf(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function isDark(hex: string): boolean {
  return luminanceOf(hex) < 0.3;
}

function mixHex(a: string, b: string, t: number): string {
  const ca = rgb(a), cb = rgb(b);
  if (!ca || !cb) return a;
  const k = Math.max(0, Math.min(1, t));
  return '#' + ca.map((x, i) => Math.round(x + (cb[i]! - x) * k).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function withAlpha(hex: string, alpha: string): string {
  const h = hex6(hex);
  return h ? h + alpha.toLowerCase() : hex;
}

function resolveHex(m: MaterialJson, name: string): string | null {
  const direct = hex6(name);
  if (direct) return direct;
  const c = m.colors[name];
  return c ? hex6(c.value) : null;
}

function isTheirs(v: Value<unknown> | undefined): boolean {
  return Boolean(v && (v.from === 'read' || v.from === 'measured'));
}

function groundOf(m: MaterialJson, k: FrameKind | undefined): { hex: string; value: Value<string> } | null {
  if (!k) return null;
  const hex = resolveHex(m, k.ground.value);
  return hex ? { hex, value: k.ground } : null;
}

function coverIsPhoto(k: FrameKind | undefined): boolean {
  if (!k) return false;
  return k.pictures.some((p) => p.box.box[2] >= 1440 * 0.95 && p.box.box[3] >= 810 * 0.95);
}

function collectSwatches(m: MaterialJson, f: FrameJson): Swatch[] {
  const out: Swatch[] = [];
  const seen = new Set<string>();
  const add = (key: string, value: Value<string> | undefined): void => {
    if (!value || !isTheirs(value) || typeof value.value !== 'string') return;
    const hex = resolveHex(m, value.value);
    if (!hex || alphaOf(value.value) < 0.5) return;
    const id = `${key}|${hex}`;
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ key, hex, value });
  };
  for (const [name, value] of Object.entries(m.colors)) add(name, value);
  for (const [kind, k] of Object.entries(f.kinds)) {
    add(`frame.${kind}.ground`, k.ground);
    if (k.labelAbove) add(`frame.${kind}.labelAbove`, k.labelAbove.color);
    if (k.number) add(`frame.${kind}.number`, k.number.color);
    if (k.panel) {
      add(`frame.${kind}.panel.fill`, k.panel.fill);
      add(`frame.${kind}.panel.label`, k.panel.label);
      add(`frame.${kind}.panel.value`, k.panel.value);
    }
    for (const shape of k.shapes) add(`frame.${kind}.shape`, shape.fill);
    for (const fixed of k.fixed ?? []) if (fixed.color) add(`frame.${kind}.fixed`, fixed.color);
    const pairs = m.textPairs[kind as keyof typeof m.textPairs];
    if (pairs) for (const role of ['title', 'body', 'footer'] as const) {
      add(`textPairs.${kind}.${role}.color`, pairs[role].color);
      add(`textPairs.${kind}.${role}.ground`, pairs[role].ground);
    }
  }
  return out;
}

function origin(hex: string, swatches: Swatch[]): Swatch | null {
  const h = hex6(hex);
  if (!h) return null;
  return swatches.find((s) => s.hex === h) ?? null;
}

// A value as it stands in their file keeps read/measured; a value we make or fall back to is ours. Both record the rule.
function exactValue(hex: string, rule: string, swatches: Swatch[]): Value<string> {
  const h = hex6(hex) ?? hex;
  const sw = origin(h, swatches);
  if (sw) {
    const from: From = sw.value.from === 'read' || sw.value.from === 'measured' ? sw.value.from : 'ours';
    return {
      value: typeof sw.value.value === 'string' && hex6(sw.value.value) === h ? sw.value.value : h,
      from,
      measure: { ...(sw.value.measure ?? {}), rule },
    };
  }
  return { value: h, from: 'ours', measure: { rule } };
}

function derivedValue(hex: string, rule: string, extra: Record<string, number | string> = {}): Value<string> {
  return { value: hex, from: 'ours', measure: { rule, ...extra } };
}

interface PickOptions {
  min?: number;
  prefer?: string[];
  avoid?: string[];
}

function pickSwatch(swatches: Swatch[], onHex: string, opts: PickOptions): Swatch | null {
  const min = opts.min ?? 4.5;
  let list = swatches.filter((s) => contrastOf(s.hex, onHex) + 1e-9 >= min);
  if (opts.avoid?.length) {
    const avoid = new Set(opts.avoid.map((v) => hex6(v) ?? v));
    const kept = list.filter((s) => !avoid.has(s.hex));
    if (kept.length) list = kept;
  }
  if (!list.length) return null;
  const order = new Map((opts.prefer ?? []).map((name, i) => [name, i]));
  list = [...list].sort((a, b) => {
    const pa = order.has(a.key) ? order.get(a.key)! : 999;
    const pb = order.has(b.key) ? order.get(b.key)! : 999;
    if (pa !== pb) return pa - pb;
    return contrastOf(b.hex, onHex) - contrastOf(a.hex, onHex);
  });
  return list[0] ?? null;
}

function pickHex(swatches: Swatch[], onHex: string, opts: PickOptions, fallback: string): string {
  const sw = pickSwatch(swatches, onHex, opts);
  return sw ? sw.hex : fallback;
}

function bestTextOn(swatches: Swatch[], onHex: string, prefer?: string[], avoid?: string[]): string {
  const picked = pickSwatch(swatches, onHex, { min: 4.5, prefer, avoid });
  if (picked) return picked.hex;
  // A palette with no colour holding 4.5 on this ground still gets the best contrast black or white.
  const light = contrastOf('#FFFFFF', onHex), dark = contrastOf('#000000', onHex);
  return light >= dark ? '#FFFFFF' : '#000000';
}

// The lightest first surface of theirs that holds the given words, preferring one other than the page ground.
function pickSurface(swatches: Swatch[], checks: string[], prefer: string[], differentFrom?: string): Swatch | null {
  const good = swatches.filter((s) => {
    if (luminanceOf(s.hex) < 0.32) return false;
    return checks.every((fg) => contrastOf(fg, s.hex) + 1e-9 >= 4.5);
  });
  if (!good.length) return null;
  const order = new Map(prefer.map((name, i) => [name, i]));
  const sorted = [...good].sort((a, b) => {
    const pa = order.has(a.key) ? order.get(a.key)! : 999;
    const pb = order.has(b.key) ? order.get(b.key)! : 999;
    if (pa !== pb) return pa - pb;
    return contrastOf(checks[0] ?? '#000000', b.hex) - contrastOf(checks[0] ?? '#000000', a.hex);
  });
  if (differentFrom) {
    const hit = sorted.find((s) => s.hex !== hex6(differentFrom));
    if (hit) return hit;
  }
  return sorted[0] ?? null;
}

function subtleTint(groundHex: string, inkHex: string, checks: string[], start: number): { hex: string; alpha: number } {
  for (const alpha of [start, 0.12, 0.1, 0.08, 0.06, 0.04, 0.02, 0]) {
    if (alpha > start) continue;
    const h = mixHex(groundHex, inkHex, alpha);
    if (checks.every((fg) => contrastOf(fg, h) + 1e-9 >= 4.5)) return { hex: h, alpha };
  }
  return { hex: groundHex, alpha: 0 };
}

// A panel, chip or code ground of a learned look stands at least 1.1:1 from the sheet and carries its words at 4.5:1.
const PANEL_GAP = 1.1;
function panelHolds(hex: string, checks: string[], sheet: string): boolean {
  return contrastOf(hex, sheet) + 1e-9 >= PANEL_GAP && checks.every((fg) => contrastOf(fg, hex) + 1e-9 >= 4.5);
}
function panelSurface(swatches: Swatch[], checks: string[], prefer: string[], sheet: string, differentFrom?: string): Swatch | null {
  const good = swatches.filter((s) => luminanceOf(s.hex) >= 0.32 && panelHolds(s.hex, checks, sheet));
  if (!good.length) return null;
  const order = new Map(prefer.map((name, i) => [name, i]));
  const sorted = [...good].sort((a, b) => {
    const pa = order.has(a.key) ? order.get(a.key)! : 999;
    const pb = order.has(b.key) ? order.get(b.key)! : 999;
    if (pa !== pb) return pa - pb;
    return contrastOf(checks[0] ?? '#000000', b.hex) - contrastOf(checks[0] ?? '#000000', a.hex);
  });
  if (differentFrom) {
    const hit = sorted.find((s) => s.hex !== hex6(differentFrom));
    if (hit) return hit;
  }
  return sorted[0] ?? null;
}
function panelTintAt(sheet: string, ink: string): { hex: string; alpha: number } {
  for (let i = 1; i <= 200; i++) {
    const alpha = i / 200, h = mixHex(sheet, ink, alpha);
    if (contrastOf(h, sheet) + 1e-9 >= PANEL_GAP) return { hex: h, alpha };
  }
  return { hex: mixHex(sheet, ink, 1), alpha: 1 };
}
function panelTint(sheet: string, ink: string, checks: string[]): { hex: string; alpha: number } | null {
  const first = panelTintAt(sheet, ink);
  for (let i = Math.round(first.alpha * 200); i <= 200; i++) {
    const alpha = i / 200, h = mixHex(sheet, ink, alpha);
    if (checks.every((fg) => contrastOf(fg, h) + 1e-9 >= 4.5)) return { hex: h, alpha };
  }
  return null;
}

function theirNamed(m: MaterialJson, names: string[]): Swatch | null {
  for (const name of names) {
    const v = m.colors[name];
    if (!v || !isTheirs(v)) continue;
    const hex = resolveHex(m, v.value);
    if (hex) return { key: name, hex, value: v };
  }
  return null;
}

const INK_ORDER = ['ink', 'on-deep', 'paper', 'white', 'quiet', 'deep', 'accent', 'emphasis', 'mid', 'pale', 'mist', 'whisper', 'press', 'focus', 'part-1', 'part-2', 'part-3', 'part-4'];
const QUIET_ORDER = ['quiet', 'mid', 'mist', 'whisper', 'pale', 'deep', 'accent', 'emphasis', 'paper', 'on-deep', 'white', 'ink', 'press', 'focus', 'part-1', 'part-2', 'part-3', 'part-4'];
const LINE_ORDER = ['quiet', 'mid', 'mist', 'deep', 'pale', 'whisper', 'accent', 'emphasis', 'press', 'focus', 'part-1', 'part-2', 'part-3', 'part-4', 'on-deep', 'ink', 'paper', 'white'];
const SURFACE_ORDER = ['white', 'paper', 'whisper', 'mist', 'pale'];

function openingGround(m: MaterialJson, f: FrameJson, swatches: Swatch[]): { hex: string; value: Value<string>; rule: string } {
  const cover = groundOf(m, f.kinds.cover);
  const section = groundOf(m, f.kinds.section);
  const ink = resolveHex(m, 'ink');
  const content = groundOf(m, f.kinds.content);
  const row: { name: string; hex: string; value: Value<string> }[] = [];
  if (cover && !coverIsPhoto(f.kinds.cover)) row.push({ name: 'cover ground', hex: cover.hex, value: cover.value });
  if (section) row.push({ name: 'section ground', hex: section.hex, value: section.value });
  if (ink && isTheirs(m.colors.ink)) row.push({ name: 'their ink', hex: ink, value: m.colors.ink! });
  if (content) row.push({ name: 'content ground', hex: content.hex, value: content.value });
  const holdsTwo = (g: string): boolean => {
    const others = swatches.filter((s) => s.hex !== g);
    const small = others.filter((s) => contrastOf(s.hex, g) + 1e-9 >= 4.5);
    const title = others.filter((s) => contrastOf(s.hex, g) + 1e-9 >= 3);
    // One colour at 4.5:1 is not two: another distinct colour of theirs must hold at 3:1 or more.
    const titleHexes = new Set(title.map((s) => s.hex));
    return small.length > 0 && [...titleHexes].some((h) => small.some((s) => s.hex !== h));
  };
  const picked = row.find((c) => holdsTwo(c.hex)) ?? row.find((c) => swatches.some((s) => s.hex !== c.hex && contrastOf(s.hex, c.hex) + 1e-9 >= 4.5)) ?? row[0];
  const hex = picked?.hex ?? '#FFFFFF';
  const rule = picked
    ? `opening ground: first of the cover ground, section ground, their ink and content ground on which two other colours of theirs hold (4.5:1 small words and buttons, 3:1 title)${picked.name === 'cover ground' ? ', without a photographic cover ground' : ''}`
    : 'opening ground: white, because their file names no ground';
  return { hex, value: exactValue(hex, rule, swatches), rule };
}

function openingPart(m: MaterialJson, f: FrameJson, swatches: Swatch[]): { door: Record<string, Value<string>>; ground: string; ink: string; muted: string; lede: string; hoverHex: string } {
  const g = openingGround(m, f, swatches);
  const ground = g.hex;
  const ink = bestTextOn(swatches, ground, INK_ORDER);
  const lede = pickHex(swatches, ground, { min: 4.5, prefer: QUIET_ORDER, avoid: [ink] }, ink);
  const muted = pickHex(swatches, ground, { min: 4.5, prefer: QUIET_ORDER, avoid: [ink, lede] }, lede);
  const line = pickHex(swatches, ground, { min: 3, prefer: LINE_ORDER }, ink);
  const piece = pickHex(swatches, ground, { min: 3, prefer: LINE_ORDER }, line);
  const border = pickHex(swatches, ground, { min: 3, prefer: LINE_ORDER }, line);
  const focusRule = pickHex(swatches, ground, { min: 3, prefer: ['focus', 'emphasis', 'accent', 'deep', 'quiet', 'mid', 'mist', 'pale', 'whisper', 'on-deep', 'white', 'ink'] }, ink);
  const lit = pickHex(swatches, ground, { min: 3, prefer: ['emphasis', 'accent', 'focus', 'deep', 'mid', 'mist', 'quiet', 'on-deep', 'white', 'ink'] }, ink);
  const hover = subtleTint(ground, ink, [ink, lede, muted], 0.12);
  const hoverRule = hover.alpha
    ? `hover: opening ground ${ground} mixed ${Math.round(hover.alpha * 100)}% towards opening ink ${ink}`
    : 'hover: opening ground, because no tint keeps the opening words at 4.5:1';

  // The primary way in is a button of their palette that holds its words at 4.5:1 and differs from the ground.
  const textPrefer = ['on-deep', 'paper', 'white', 'ink', 'quiet', 'deep', 'accent', 'emphasis', 'mid', 'mist', 'whisper', 'pale', 'press', 'focus'];
  const wayCandidates: Swatch[] = [];
  for (const names of [['emphasis', 'accent'], ['ink'], ['paper', 'on-deep', 'white']]) {
    const hit = theirNamed(m, names);
    if (hit) wayCandidates.push(hit);
  }
  for (const s of swatches) wayCandidates.push(s);
  let wayGround = ground, wayInk = ink;
  let wayFound = false;
  for (const cand of wayCandidates) {
    if (cand.hex === ground) continue;
    if (contrastOf(cand.hex, ground) + 1e-9 < 1.25) continue;
    const text = pickSwatch(swatches, cand.hex, { min: 4.5, prefer: textPrefer });
    if (!text) continue;
    wayGround = cand.hex;
    wayInk = text.hex;
    wayFound = true;
    break;
  }
  if (!wayFound) {
    const text = bestTextOn(swatches, ground, textPrefer);
    wayGround = ground;
    wayInk = text;
  }
  const wayHover = subtleTint(wayGround, wayInk, [wayInk], 0.12);
  const wayHoverRule = wayHover.alpha
    ? `primary button hover: its ground ${wayGround} mixed ${Math.round(wayHover.alpha * 100)}% towards its words ${wayInk}`
    : 'primary button hover: its ground, because no tint keeps its words at 4.5:1';

  // A plate, only if a logo ever needs one, stands in their content ground with words that hold on it.
  const content = groundOf(m, f.kinds.content)?.hex;
  let plateGround = content && !isDark(content) ? content : '#FFFFFF';
  if (isDark(plateGround)) plateGround = '#FFFFFF';
  const plateInk = bestTextOn(swatches, plateGround, INK_ORDER);

  const rule = (what: string, hex: string): string => `${what} on the opening ground ${ground} (${hex})`;
  const door: Record<string, Value<string>> = {
    ground: g.value,
    ink: exactValue(ink, rule('opening ink: their colour holding 4.5:1 for small words and buttons', ink), swatches),
    lede: exactValue(lede, rule('opening supporting words: their colour holding 4.5:1', lede), swatches),
    muted: exactValue(muted, rule('opening quiet words: their colour holding 4.5:1', muted), swatches),
    piece: exactValue(piece, rule('opening path line: their colour holding 3:1', piece), swatches),
    border: exactValue(border, rule('opening button line: their colour holding 3:1', border), swatches),
    hover: derivedValue(hover.hex, hoverRule),
    plateGround: exactValue(plateGround, 'logo plate ground: their content ground when light, otherwise white', swatches),
    plateInk: exactValue(plateInk, `logo plate ink: their colour holding 4.5:1 on the plate ground ${plateGround}`, swatches),
    wayGround: exactValue(wayGround, `primary button ground: their colour differing from the opening ground and carrying words at 4.5:1`, swatches),
    wayInk: exactValue(wayInk, `primary button words: their colour holding 4.5:1 on the button ground ${wayGround}`, swatches),
    wayHover: derivedValue(wayHover.hex, wayHoverRule),
    focus: exactValue(focusRule, rule('opening focus: their colour holding 3:1', focusRule), swatches),
    lit: exactValue(lit, rule('opening path light: their colour holding 3:1', lit), swatches),
  };
  return { door, ground, ink, muted, lede, hoverHex: hover.hex };
}

// The document ground and ink template read recorded from their own document pages (a PDF that shows its own slides
// keeps its guide pages' pair, recorded on the kind's ground and in the look's shell); shell uses them as they stand.
function recordedDocument(m: MaterialJson, f: FrameJson): { ground: string; ink: string } | null {
  const isGuide = (v: Value<string> | undefined): boolean =>
    Boolean(v && (v.from === 'read' || v.from === 'measured') && v.measure?.source === 'guide pages');
  const doc = m.shell?.doc;
  if (doc && isGuide(doc.ground) && isGuide(doc.ink)) {
    const ground = resolveHex(m, doc.ground!.value), ink = resolveHex(m, doc.ink!.value);
    if (ground && ink) return { ground, ink };
  }
  const cg = f.kinds.content?.ground;
  if (isGuide(cg) && isTheirs(m.colors.ink)) {
    const ground = resolveHex(m, cg!.value), ink = resolveHex(m, 'ink');
    if (ground && ink) return { ground, ink };
  }
  return null;
}

function docPart(m: MaterialJson, f: FrameJson, swatches: Swatch[], opening: ReturnType<typeof openingPart>): Record<string, Value<string>> {
  const recorded = recordedDocument(m, f);
  let groundHex: string;
  let groundRule: string;
  let inkHex: string;
  if (recorded) {
    groundHex = recorded.ground;
    groundRule = 'document ground: the ground template read recorded from their own document pages';
    inkHex = recorded.ink;
  } else {
    const content = groundOf(m, f.kinds.content);
    const contentLight = content && !isDark(content.hex);
    if (content && contentLight) {
      groundHex = content.hex;
      groundRule = 'document ground: their content ground, which is light';
    } else {
      // Their slides are dark and their file records no own document ground: use white, never another light colour of theirs.
      groundHex = '#FFFFFF';
      groundRule = 'document ground: white, because their slides are dark and their file has no own document ground';
    }
    const theirInkHex = isTheirs(m.colors.ink) ? resolveHex(m, 'ink') : null;
    const holdingInk = swatches
      .filter((s) => contrastOf(s.hex, groundHex) + 1e-9 >= 4.5)
      .sort((a, b) => luminanceOf(a.hex) - luminanceOf(b.hex) || contrastOf(b.hex, groundHex) - contrastOf(a.hex, groundHex))[0];
    inkHex = theirInkHex && contrastOf(theirInkHex, groundHex) + 1e-9 >= 4.5
      ? theirInkHex
      : holdingInk
        ? holdingInk.hex
        : '#22242A';
  }
  const quietHex = pickHex(swatches, groundHex, { min: 4.5, prefer: QUIET_ORDER, avoid: [inkHex] }, inkHex);
  const deepPrefer = ['deep', 'accent', 'emphasis', 'focus', 'quiet', 'mid', 'press', 'part-1', 'part-2', 'part-3', 'part-4', 'ink', 'pale', 'mist', 'whisper', 'paper', 'on-deep', 'white'];
  let deepHex = pickHex(swatches, groundHex, { min: 4.5, prefer: deepPrefer }, quietHex);

  // A surface for chips and inline code: light enough that the page ink and the link colour hold on it.
  // The old choice stands where it already stands apart from the sheet; otherwise a panel stands at least 1.1:1 from the sheet.
  const legacyPanels = (deep: string) => {
    const a = pickSurface(swatches, [inkHex, deep], SURFACE_ORDER, groundHex) ?? pickSurface(swatches, [inkHex, deep], SURFACE_ORDER);
    const ah = a?.hex ?? groundHex;
    const b = pickSurface(swatches, [inkHex, deep, quietHex], ['paper', 'whisper', 'white', 'mist', 'pale'], ah)
      ?? pickSurface(swatches, [inkHex, deep], SURFACE_ORDER, groundHex) ?? a;
    const bh = b?.hex ?? groundHex;
    const c = pickSurface(swatches, [inkHex, quietHex, deep], SURFACE_ORDER, bh)
      ?? pickSurface(swatches, [inkHex, quietHex, deep], SURFACE_ORDER)
      ?? pickSurface(swatches, [inkHex, deep], SURFACE_ORDER) ?? a;
    return { mist: { hex: ah, sw: a }, whisper: { hex: bh, sw: b }, figure: { hex: c?.hex ?? groundHex, sw: c } };
  };
  const legacy = legacyPanels(deepHex);
  interface PanelPick { hex: string; sw: Swatch | null; alpha: number | null; failed: boolean }
  const choosePanel = (checks: string[], prefer: string[], old: { hex: string; sw: Swatch | null }, differentFrom?: string): PanelPick => {
    if (panelHolds(old.hex, checks, groundHex)) return { hex: old.hex, sw: old.sw, alpha: null, failed: false };
    const sw = panelSurface(swatches, checks, prefer, groundHex, differentFrom);
    if (sw) return { hex: sw.hex, sw, alpha: null, failed: false };
    const tint = panelTint(groundHex, inkHex, checks);
    if (tint) return { hex: tint.hex, sw: null, alpha: tint.alpha, failed: false };
    const at = panelTintAt(groundHex, inkHex);
    return { hex: at.hex, sw: null, alpha: at.alpha, failed: true };
  };
  const planPanels = (deep: string) => {
    const mist = choosePanel([inkHex, deep], SURFACE_ORDER, legacy.mist);
    const whisper = choosePanel([inkHex, deep, quietHex], ['paper', 'whisper', 'white', 'mist', 'pale'], legacy.whisper, mist.hex);
    // The figure panel keeps its ground when it carries its words; it is not held to the 1.1:1 panel gap.
    const figChecks = [inkHex, quietHex, deep];
    const figure: PanelPick = figChecks.every((fg) => contrastOf(fg, legacy.figure.hex) + 1e-9 >= 4.5)
      ? { hex: legacy.figure.hex, sw: legacy.figure.sw, alpha: null, failed: false }
      : (() => {
        const sw = pickSurface(swatches, figChecks, SURFACE_ORDER, whisper.hex) ?? pickSurface(swatches, figChecks, SURFACE_ORDER);
        return sw ? { hex: sw.hex, sw, alpha: null, failed: false } : { ...whisper };
      })();
    return { mist, whisper, figure };
  };
  const pickDeep = (panels: string[]): string => {
    const good = swatches.filter((s) => [groundHex, ...panels].every((p) => contrastOf(s.hex, p) + 1e-9 >= 4.5));
    if (!good.length) return deepHex;
    const order = new Map(deepPrefer.map((name, i) => [name, i]));
    const sorted = [...good].sort((a, b) => {
      const pa = order.has(a.key) ? order.get(a.key)! : 999;
      const pb = order.has(b.key) ? order.get(b.key)! : 999;
      if (pa !== pb) return pa - pb;
      return contrastOf(b.hex, groundHex) - contrastOf(a.hex, groundHex);
    });
    return sorted[0]!.hex;
  };
  let panels = planPanels(deepHex);
  for (let pass = 0; pass < 3 && [panels.mist, panels.whisper, panels.figure].some((p) => p.failed); pass++) {
    const next = pickDeep([panels.mist.hex, panels.whisper.hex, panels.figure.hex]);
    if (next === deepHex && pass > 0) break;
    deepHex = next;
    panels = planPanels(deepHex);
  }
  const accentHex = pickHex(swatches, groundHex, { min: 4.5, prefer: ['accent', 'emphasis', 'deep', 'focus', 'quiet', 'mid', 'press', 'part-1', 'part-2', 'part-3', 'part-4', 'ink'], avoid: [deepHex] }, deepHex);
  const focusHex = pickHex(swatches, groundHex, { min: 3, prefer: ['focus', 'emphasis', 'accent', 'deep', 'quiet', 'mid', 'mist', 'pale', 'on-deep', 'white', 'ink'] }, deepHex);
  const midHex = pickHex(swatches, groundHex, { min: 3, prefer: ['mid', 'pale', 'deep', 'accent', 'emphasis', 'quiet', 'focus', 'part-1', 'part-2', 'part-3', 'part-4'], avoid: [inkHex] }, quietHex);
  const paleHex = isTheirs(m.colors.pale) ? resolveHex(m, m.colors.pale!.value) : null;
  const pale = paleHex ?? mixHex(groundHex, inkHex, 0.18);
  const panelValue = (pick: PanelPick, what: string, words: string): Value<string> => {
    if (pick.alpha !== null) {
      return derivedValue(pick.hex, `${what}: sheet ${groundHex} mixed ${Math.round(pick.alpha * 100)}% towards ink ${inkHex} until it stands 1.1:1 from the sheet and carries ${words} at 4.5:1`);
    }
    return exactValue(pick.hex, `${what}: their surface standing 1.1:1 from the sheet and carrying ${words} at 4.5:1`, swatches);
  };

  // The document's head wears the opening page's ground and words.
  const tileGround = opening.ground, tileInk = opening.ink, tileMuted = opening.muted, tileLede = opening.lede;
  const tileHover = subtleTint(tileGround, tileInk, [tileInk, tileMuted, tileLede], 0.12);
  const tileHoverRule = tileHover.alpha
    ? `document head hover: opening ground ${tileGround} mixed ${Math.round(tileHover.alpha * 100)}% towards opening ink ${tileInk}`
    : 'document head hover: opening ground, because no tint keeps the head words at 4.5:1';
  const tileHit = subtleTint(tileGround, tileInk, [tileInk], 0.16);
  const tileHitRule = tileHit.alpha
    ? `document head mark: opening ground ${tileGround} mixed ${Math.round(tileHit.alpha * 100)}% towards opening ink ${tileInk}`
    : 'document head mark: opening ground, because no tint keeps the head words at 4.5:1';

  const rule = (what: string): string => `${what}; document ground ${groundHex}, ink ${inkHex}`;
  const shadows: Record<string, string> = {
    shadow1: '0f', shadow2: '05', keysShadowEdge: '14', keysShadow: '33', remarkShadow: '2e', popShadow: '24',
  };
  const doc: Record<string, Value<string>> = {
    ground: exactValue(groundHex, groundRule, swatches),
    ink: exactValue(inkHex, rule('document ink: their colour holding 4.5:1 on the document ground'), swatches),
    quiet: exactValue(quietHex, rule('document quiet words: their colour holding 4.5:1 on the document ground'), swatches),
    rule: derivedValue(withAlpha(inkHex, '2e'), `document rules: document ink ${inkHex} at 18%`),
    accent: exactValue(accentHex, rule('document counters: their colour holding 4.5:1 on the document ground'), swatches),
    deep: exactValue(deepHex, rule('document links and slide marks: their colour holding 4.5:1 on the document ground and panels'), swatches),
    mid: exactValue(midHex, rule('document marks: their colour holding 3:1 on the document ground'), swatches),
    pale: isTheirs(m.colors.pale) ? exactValue(pale, 'document soft marks: their pale colour', swatches) : derivedValue(pale, `document soft marks: ${groundHex} mixed 18% towards ink ${inkHex}`),
    mist: panelValue(panels.mist, 'document marks panel', 'ink and links'),
    whisper: panelValue(panels.whisper, 'document inline code panel', 'ink, links and quiet words'),
    shell: derivedValue(mixHex(groundHex, inkHex, 0.04), `document frame: document ground ${groundHex} mixed 4% towards ink ${inkHex}`),
    press: derivedValue(withAlpha(inkHex, '0f'), `document press: document ink ${inkHex} at 6%`),
    focus: exactValue(focusHex, rule('document focus: their colour holding 3:1 on the document ground'), swatches),
    tileGround: exactValue(tileGround, 'document head ground: the opening page ground', swatches),
    tileInk: exactValue(tileInk, 'document head ink: the opening page ink', swatches),
    tileMuted: exactValue(tileMuted, 'document head quiet words: the opening page quiet words', swatches),
    tileLede: exactValue(tileLede, 'document head lede: the opening page lede', swatches),
    tileHover: derivedValue(tileHover.hex, tileHoverRule),
    tileHit: derivedValue(tileHit.hex, tileHitRule),
    tileBorder: exactValue(tileInk, 'document head cursor: the opening page ink', swatches),
    figureGround: exactValue(panels.figure.hex, rule('figure panel: their surface carrying ink, quiet words and links at 4.5:1'), swatches),
    fieldLine: derivedValue(withAlpha(inkHex, '3d'), `document field line: document ink ${inkHex} at 24%`),
    backdrop: derivedValue(withAlpha(inkHex, '47'), `document backdrop: document ink ${inkHex} at 28%`),
  };
  for (const [name, alpha] of Object.entries(shadows)) {
    const pct = Math.round((parseInt(alpha, 16) / 255) * 100);
    doc[name] = derivedValue(withAlpha(inkHex, alpha), `document shadow: document ink ${inkHex} at ${pct}%`);
  }
  // Keep the shell order stable and complete for the schema checker.
  const order: (keyof typeof doc)[] = [
    'ground', 'ink', 'quiet', 'rule', 'accent', 'deep', 'mid', 'pale', 'mist', 'whisper', 'shell', 'press', 'focus',
    'tileGround', 'tileInk', 'tileMuted', 'tileLede', 'tileHover', 'tileHit', 'tileBorder', 'figureGround',
    'shadow1', 'shadow2', 'keysShadowEdge', 'keysShadow', 'remarkShadow', 'popShadow', 'fieldLine', 'backdrop',
  ];
  const out: Record<string, Value<string>> = {};
  for (const key of order) out[key] = doc[key]!;
  return out;
}

function barPart(m: MaterialJson, base: Record<string, Value<string>>, swatches: Swatch[]): Record<string, Value<string>> {
  const out: Record<string, Value<string>> = {};
  for (const [key, value] of Object.entries(base)) out[key] = JSON.parse(JSON.stringify(value)) as Value<string>;
  const barGround = hex6(base.ground?.value ?? '#F1F2F4') ?? '#F1F2F4';
  const inkNamed = theirNamed(m, ['ink']);
  const emphasis = theirNamed(m, ['emphasis', 'accent']);
  const activeGround = hex6(base.activeGround?.value ?? '#FFFFFF') ?? '#FFFFFF';
  const primaryInk = hex6(base.primaryInk?.value ?? '#FFFFFF') ?? '#FFFFFF';
  const holdsOnBar = (hex: string): boolean =>
    contrastOf(hex, activeGround) + 1e-9 >= 4.5 && contrastOf(hex, primaryInk) + 1e-9 >= 4.5;
  const barHolds = (hex: string): number => Math.min(contrastOf(hex, activeGround), contrastOf(hex, primaryInk));
  const isGrey = (hex: string): boolean => {
    const c = rgb(hex);
    return !c || Math.max(c[0]!, c[1]!, c[2]!) - Math.min(c[0]!, c[1]!, c[2]!) <= 4;
  };
  // Their emphasis, their ink, then their other colours from strongest contrast down (a hue before a grey); else our ink.
  let accentHex = '#22242A';
  let accentRule = `bar blue: our ink ${accentHex}, because none of their colours holds 4.5:1 on the chosen button and the primary button`;
  const tried = new Set<string>();
  let chosenBlue = false;
  const consider = (hex: string, label: string): boolean => {
    if (tried.has(hex)) return false;
    tried.add(hex);
    if (!holdsOnBar(hex)) return false;
    accentHex = hex;
    accentRule = `bar blue: their ${label} ${hex} holds 4.5:1 on the chosen button and the primary button`;
    return true;
  };
  if (emphasis) chosenBlue = consider(emphasis.hex, 'emphasis');
  if (!chosenBlue && inkNamed) chosenBlue = consider(inkNamed.hex, 'ink');
  if (!chosenBlue) {
    const others = [...swatches]
      .filter((s) => !tried.has(s.hex))
      .sort((a, b) => (Number(isGrey(a.hex)) - Number(isGrey(b.hex))) || barHolds(b.hex) - barHolds(a.hex));
    for (const s of others) if (consider(s.hex, `colour ${s.key}`)) { chosenBlue = true; break; }
  }
  const value = (hex: string, rule: string): Value<string> => (hex === '#22242A' && !chosenBlue) ? derivedValue(hex, rule) : exactValue(hex, rule, swatches);

  out.activeInk = value(accentHex, accentRule);
  out.primaryGround = value(accentHex, accentRule);
  const hoverPick = subtleTint(accentHex, primaryInk, [primaryInk], 0.12);
  out.primaryHover = hoverPick.alpha
    ? derivedValue(hoverPick.hex, `bar primary hover: ${accentHex} mixed ${Math.round(hoverPick.alpha * 100)}% towards its words ${primaryInk}`)
    : value(accentHex, accentRule);
  const focusHex = pickHex(swatches, barGround, { min: 3, prefer: ['focus', 'emphasis', 'accent', 'deep', 'quiet', 'mid', 'ink'] }, accentHex);
  out.focus = value(focusHex, `bar focus: their colour holding 3:1 on the bar ground ${barGround}`);
  const soft = (alpha: number, name: string, pct: number): Value<string> =>
    derivedValue(mixHex(barGround, accentHex, alpha), `bar ${name}: bar ground ${barGround} mixed ${pct}% towards ${accentHex}`);
  out.mist = soft(0.1, 'soft mark', 10);
  out.pale = soft(0.25, 'soft line', 25);
  out.mid = soft(0.55, 'soft dot', 55);
  return out;
}

export function deriveShell(material: MaterialJson, frame: FrameJson): MaterialJson['shell'] {
  const current = material.shell;
  const own = current && (Object.keys(current) as Part[]).some((part) =>
    Object.values(current[part] ?? {}).some((v) => v && v.from !== 'ours'));
  if (own) return JSON.parse(JSON.stringify(current)) as Shell;
  const swatches = collectSwatches(material, frame);
  const opening = openingPart(material, frame, swatches);
  const doc = docPart(material, frame, swatches, opening);
  const baseBar = current?.bar ?? {};
  const bar = barPart(material, baseBar, swatches);
  return { bar, door: opening.door, doc } as Shell;
}

