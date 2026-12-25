// Reading a PDF into a look: its fills and their areas, its text runs, sizes and faces, then the rule.
import fs from 'node:fs';
import path from 'node:path';
import { CliExit } from '../fail.ts';
import { PAYLOAD } from '../config.ts';
import { OURS_DIR, resolveTemplate, sha256 } from './load.ts';
import { isFamilyName, isWeightValue } from './writers.ts';
import { isDarkColour } from './pptx.ts';
import { contrast, softRole } from './soft.ts';
import { STAND_INS } from './standins.ts';
import { placeDerivedClosingRule } from './closing.ts';
import { deriveShell } from './shell.ts';
import { isSlidePdf, panelDeckStructure, pdfDeckStructure, pdfDocumentStructure, type PdfBookmark } from './outline.ts';
import { findSlidePanels, measureSlideLook, questionLine, slideGroundHex, slideShape, type PdfRect, type SlidePanel } from './slides.ts';
import type { Box, FaceClass, FrameJson, FrameKind, FrameShape, KindName, LookJson, MaterialJson, Value } from './types.ts';
import { ALL_KIND_NAMES, KIND_NAMES, TITLE_PX } from './types.ts';
import type { ReadResult } from './read.ts';
import {
  IDENT, apply, cmykHex, faceFromFont, isControl, isPua, luminance, mul, pathArea, pdfjs, rgbHex, saturation,
  type FaceInfo, type FillRec, type Mat, type Run, type RunState,
} from './pdf-measure.ts';

const CANVAS_W = 1440, CANVAS_H = 810;
function round2(v: number): number { return Math.round(v * 100) / 100; }
function pathBounds(data: ArrayLike<number>, ctm: Mat): { minx: number; miny: number; maxx: number; maxy: number } | null {
  let i = 0, sx = 0, sy = 0;
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  const add = (x: number, y: number): void => {
    const p = apply(ctm, x, y);
    if (p[0] < minx) minx = p[0]; if (p[0] > maxx) maxx = p[0];
    if (p[1] < miny) miny = p[1]; if (p[1] > maxy) maxy = p[1];
  };
  while (i < data.length) {
    const op = data[i++]!;
    if (op === 0 || op === 1) { const x = data[i++]!, y = data[i++]!; if (op === 0) { sx = x; sy = y; } add(x, y); }
    else if (op === 2) {
      const x1 = data[i++]!, y1 = data[i++]!, x2 = data[i++]!, y2 = data[i++]!, x3 = data[i++]!, y3 = data[i++]!;
      add(x1, y1); add(x2, y2); add(x3, y3);
    } else if (op === 3) { const x1 = data[i++]!, y1 = data[i++]!, x2 = data[i++]!, y2 = data[i++]!; add(x1, y1); add(x2, y2); }
    else if (op === 4) { void sx; void sy; }
  }
  return minx < Infinity ? { minx, miny, maxx, maxy } : null;
}
function nearest8(v: number): number { return Math.max(56, Math.min(144, Math.round(v / 8) * 8)); }
function slugName(file: string): string {
  let base = path.basename(file).replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  base = base.replace(/-template$/, '').replace(/-brand-guidelines$/, '').replace(/-guidelines$/, '');
  return base || 'their-look';
}
function titleCase(id: string): string { return id.split('-').map((w) => w ? w[0]!.toUpperCase() + w.slice(1) : w).join(' '); }
function quoteFamily(name: string): string { return /^[A-Za-z][\w-]*$/.test(name) ? name : `"${name.replace(/"/g, '')}"`; }
function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
// A colour seen on only one page and below one part in a thousand of all coloured fill area is not named as theirs.
const COLOUR_AREA_SHARE = 0.001;
function shareText(share: number): string { return `${Number((share * 100).toPrecision(2))}%`; }

export interface PdfFillRect { hex: string; alpha: number; area: number; box: [number, number, number, number]; curved?: boolean }
export interface PdfImageRect { page: number; box: [number, number, number, number] }
function pathHasCurve(data: ArrayLike<number>): boolean {
  let i = 0;
  while (i < data.length) {
    const op = data[i++]!;
    if (op === 0 || op === 1) i += 2;
    else if (op === 2) return true;
    else if (op === 3) return true;
    else break;
  }
  return false;
}


export async function learnPdf(file: string, bytes: Buffer, slidePages?: number[] | null): Promise<ReadResult> {
  const mod = await pdfjs();
  const OPS = mod.OPS;
  let doc: any;
  try {
    const data = new Uint8Array(bytes);
    doc = await mod.getDocument({ data, isEvalSupported: false, enableScripting: false, fontExtraProperties: true, verbosity: 0 }).promise;
  } catch (e) {
    throw new CliExit(`template read: refused ${path.basename(file)}: ${e instanceof Error ? e.message : String(e)}`, 1);
  }
  const numPages = Number(doc.numPages);
  if (!Number.isInteger(numPages) || numPages <= 0) throw new CliExit(`template read: refused ${path.basename(file)}: the PDF has no pages.`, 1);
  const nameOf: Record<number, string> = {};
  for (const [k, v] of Object.entries(OPS)) if (typeof v === 'number') nameOf[v] = k;
  const fillOps = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const notDrawn: string[] = [];
  const runs: Run[] = [];
  const allFills: FillRec[] = [];
  const faces = new Map<string, FaceInfo>();
  const fontMetrics = new Map<string, { widths?: number[]; defaultWidth: number }>();
  const shapeCandidates: { hex: string; alpha: number; box: [number, number, number, number]; area: number }[] = [];
  const pageSizes: { w: number; h: number }[] = [];
  let gradientCover1 = false, pictureCover1 = false;
  const pageDominant: { [page: number]: string | null } = {};
  const pageFillRects = new Map<number, PdfFillRect[]>();
  const pageImages: PdfImageRect[] = [];

  for (let n = 1; n <= numPages; n++) {
    const page = await doc.getPage(n);
    const view = page.view as number[];
    const W = view[2]! - view[0]!, H = view[3]! - view[1]!;
    pageSizes.push({ w: W, h: H });
    const tc = await page.getTextContent();
    const ol = await page.getOperatorList();
    const pageArea = W * H;
    let state = { ctm: [...IDENT] as Mat, fill: '#000000' as string | null, alpha: 1, fontId: '', fontSize: 0, tm: [...IDENT] as Mat };
    const stack: typeof state[] = [];
    const events: { fontId: string; fill: string | null; alpha: number; size: number; x: number; y: number; str: string; ci: number }[] = [];
    const pageFills: Map<string, { hex: string; alpha: number; area: number }> = new Map();
    for (let i = 0; i < ol.fnArray.length; i++) {
      const nm = nameOf[ol.fnArray[i] as number];
      const a = ol.argsArray[i] as any;
      if (nm === 'save') stack.push({ ...state, ctm: [...state.ctm] as Mat, tm: [...state.tm] as Mat });
      else if (nm === 'restore') state = stack.pop() ?? state;
      else if (nm === 'transform') state.ctm = mul(state.ctm, a as Mat);
      else if (nm === 'setFillRGBColor') state.fill = String(a[0]).toUpperCase();
      else if (nm === 'setFillGray') state.fill = rgbHex(Number(a[0]), Number(a[0]), Number(a[0]));
      else if (nm === 'setFillCMYKColor') state.fill = cmykHex(Number(a[0]), Number(a[1]), Number(a[2]), Number(a[3]));
      else if (nm === 'setFillColorN') {
        const v = a[0];
        if (Array.isArray(v) || ArrayBuffer.isView(v)) {
          const arr = Array.from(v as ArrayLike<number>);
          state.fill = arr.length === 1 ? rgbHex(arr[0]!, arr[0]!, arr[0]!) : arr.length === 4 ? cmykHex(arr[0]!, arr[1]!, arr[2]!, arr[3]!) : rgbHex(arr[0]!, arr[1]!, arr[2]!);
        } else { state.fill = null; }
      } else if (nm === 'setFillTransparent') state.fill = null;
      else if (nm === 'setGState') { for (const pair of (a[0] ?? [])) if (pair[0] === 'ca') state.alpha = Number(pair[1]); }
      else if (nm === 'setFont') { state.fontId = String(a[0]); state.fontSize = Number(a[1]); }
      else if (nm === 'setTextMatrix') { const m = a[0]; state.tm = [Number(m[0]), Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])]; }
      else if (nm === 'moveText') { const [tx, ty] = [Number(a[0]), Number(a[1])]; const m = state.tm; state.tm = [m[0], m[1], m[2], m[3], m[4] + tx * m[0] + ty * m[2], m[5] + tx * m[1] + ty * m[3]]; }
      else if (nm === 'showText' || nm === 'showSpacedText') {
        const glyphs = a[0] as any[];
        let s = '';
        for (const g of glyphs) { if (typeof g === 'string') s += g; else if (g && g.unicode !== undefined) s += String(g.unicode); }
        const p = apply(mul(state.ctm, state.tm), 0, 0);
        const scale = Math.hypot(state.ctm[0], state.ctm[1]);
        events.push({ fontId: state.fontId, fill: state.fill, alpha: state.alpha, size: state.fontSize * scale, x: p[0], y: p[1], str: s, ci: 0 });
      } else if (nm === 'constructPath') {
        const op = a[0] as number;
        if (fillOps.has(op) && state.fill) {
          const ar = pathArea(a[1][0] as ArrayLike<number>, state.ctm, W, H);
          if (ar > 0) {
            const key = state.fill;
            const rec = pageFills.get(key) ?? { hex: key, alpha: state.alpha, area: 0 };
            rec.area += ar; pageFills.set(key, rec);
            allFills.push({ hex: key, alpha: state.alpha, area: ar, pages: [n], transform: [...state.ctm] as Mat });
            const b = pathBounds(a[1][0] as ArrayLike<number>, state.ctm);
            if (b) {
              const rect: PdfFillRect = { hex: key, alpha: state.alpha, area: ar, box: [b.minx, b.miny, b.maxx, b.maxy], curved: pathHasCurve(a[1][0] as ArrayLike<number>) };
              const list = pageFillRects.get(n) ?? []; list.push(rect); pageFillRects.set(n, list);
              if (n === 1 && state.alpha >= 0.9) shapeCandidates.push({ hex: key, alpha: state.alpha, box: [b.minx, b.miny, b.maxx, b.maxy], area: ar });
            }
          }
        } else if (fillOps.has(op) && state.fill === null && n === 1) {
          const ar = pathArea(a[1][0] as ArrayLike<number>, state.ctm, W, H);
          if (ar >= pageArea * 0.6) gradientCover1 = true;
        }
      } else if (nm === 'paintImageXObject' || nm === 'paintInlineImageXObject' || nm === 'paintImageMaskXObject') {
        const det = Math.abs(state.ctm[0] * state.ctm[3] - state.ctm[1] * state.ctm[2]);
        if (n === 1 && det >= pageArea * 0.6) pictureCover1 = true;
        {
          const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => apply(state.ctm, x!, y!));
          const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
          pageImages.push({ page: n, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
        }
      } else if (nm === 'shadingFill') {
        if (n === 1) gradientCover1 = true;
      }
    }
    // Fonts used on this page: face name from the embedded font's name table, subset prefix stripped.
    const seenFonts = new Set<string>();
    for (const ev of events) {
      if (!ev.fontId || seenFonts.has(ev.fontId)) continue;
      seenFonts.add(ev.fontId);
      let fo: any = null;
      try { fo = page.commonObjs.get(ev.fontId); } catch { /* font not loaded */ }
      const face = faceFromFont(ev.fontId, fo);
      if (!faces.has(ev.fontId)) {
        faces.set(ev.fontId, face);
        if (fo) fontMetrics.set(ev.fontId, {
          widths: Array.isArray(fo.widths) && fo.widths.length ? fo.widths as number[] : undefined,
          defaultWidth: Number(fo.defaultWidth ?? 0) || 600,
        });
      }
      if (!isFamilyName(face.family)) notDrawn.push('a typeface name with characters a look cannot carry was left out');
    }
    // Text runs: getTextContent items, with colour, alpha, font and size from the operator walk.
    // Each item takes the state of the showText event at its own place, since a page's items and operators need not share an order.
    const evByPos = new Map<string, typeof events>();
    for (const ev of events) {
      const key = `${Math.round(ev.x)}|${Math.round(ev.y)}`;
      const list = evByPos.get(key) ?? []; list.push(ev); evByPos.set(key, list);
    }
    const stateAt = (x: number, y: number, ch: string): RunState | null => {
      const rx = Math.round(x), ry = Math.round(y);
      let best: typeof events[number] | null = null, bestD = Infinity;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const ev of evByPos.get(`${rx + dx}|${ry + dy}`) ?? []) {
          const d = Math.abs(ev.x - x) + Math.abs(ev.y - y);
          if (d > 2.5) continue;
          const starts = ev.str.startsWith(ch) || ev.str[0] === ch;
          if (starts && d < bestD) { best = ev; bestD = d; }
        }
      }
      if (!best) return null;
      return { fill: best.fill, alpha: best.alpha, fontId: best.fontId, size: best.size };
    };
    let lastState: RunState | null = null;
    for (const item of tc.items as any[]) {
      if (!item.str) continue;
      const str = String(item.str);
      const tr = item.transform as number[];
      const tx = Number(tr[4]), ty = Number(tr[5]);
      const firstCh = str.trim()[0] ?? str[0] ?? '';
      const got: RunState | null = stateAt(tx, ty, firstCh) ?? lastState ?? stateAt(tx, ty, ' ');
      if (!got) continue;
      lastState = got;
      const size = Number(item.height) > 0 ? Number(item.height) : got.size;
      let trackingEm: number | null = null;
      const fm = fontMetrics.get(got.fontId);
      if (fm && size > 0) {
        let letters = 0, natural = 0;
        for (const ch of str) {
          if (ch === ' ') continue;
          letters++;
          const code = ch.codePointAt(0) ?? 0;
          const w = fm.widths ? (fm.widths[code] ?? fm.defaultWidth) : fm.defaultWidth;
          natural += w / 1000 * size;
        }
        if (letters > 1) trackingEm = (Number(item.width ?? 0) - natural) / (letters - 1) / size;
      }
      runs.push({
        page: n, str, raw: str, x: tx, y: ty, width: Number(item.width ?? 0),
        size, colour: got.fill, alpha: got.alpha, fontId: got.fontId, face: faces.get(got.fontId) ?? null, trackingEm,
      });
    }
    // Dominant ground fill on this page.
    let dom: string | null = null, domArea = 0;
    for (const f of pageFills.values()) {
      if (f.hex === '#FFFFFF' || f.alpha < 0.9) continue;
      if (f.area > domArea) { domArea = f.area; dom = f.hex; }
    }
    pageDominant[n] = dom && domArea >= pageArea * 0.6 ? dom : null;
  }

  // RULE VERSION 3: marks first, then garbled runs, then spread by font, then drop bad characters inside good runs.
  for (const r of runs) {
    const cps = Array.from(r.str);
    const noSpace = cps.filter((c) => c !== ' ');
    if (noSpace.length > 0 && noSpace.length <= 3 && noSpace.every(isPua)) { r.mark = true; continue; }
    let garbled = false;
    for (const c of cps) if (isControl(c) && c !== '\t' && c !== '\n' && c !== '\r') { garbled = true; break; }
    if (!garbled) {
      const bad = cps.filter((c) => isPua(c) || c === '\uFFFD').length;
      if (bad > cps.length / 2) garbled = true;
    }
    r.garbled = garbled;
  }
  const byFont = new Map<string, Run[]>();
  for (const r of runs) { const list = byFont.get(r.fontId) ?? []; list.push(r); byFont.set(r.fontId, list); }
  const garbledFonts = new Map<string, Set<number>>();
  for (const [, list] of byFont) {
    const g = list.filter((r) => r.garbled).length;
    if (g * 2 > list.length) {
      for (const r of list) if (!r.mark) r.garbled = true;
    }
  }
  for (const r of runs) {
    if (r.mark) { r.words = ''; continue; }
    if (r.garbled) {
      r.words = '';
      const set = garbledFonts.get(r.fontId) ?? new Set<number>();
      set.add(r.page); garbledFonts.set(r.fontId, set);
      continue;
    }
    r.words = Array.from(r.str).filter((c) => !isPua(c) && !isControl(c)).join('').trim();
  }

  // Slide-shaped panels shown inside a PDF's pages, found before the guide's own repeat and margin rules run.
  const panelsByPage = new Map<number, SlidePanel[]>();
  for (let n = 1; n <= numPages; n++) {
    const ps = findSlidePanels(n, pageFillRects.get(n) ?? [], runs, pageSizes[n - 1]!.w, pageSizes[n - 1]!.h);
    if (ps.length) panelsByPage.set(n, ps);
  }
  const picturePanels = pageImages.filter((pic) => {
    const sz = pageSizes[pic.page - 1];
    return !!sz && slideShape(pic.box, sz.w, sz.h) && !runs.some((r) => r.page === pic.page && !r.mark && r.words && r.x >= pic.box[0] - 1 && r.x <= pic.box[2] + 1 && r.y >= pic.box[1] - 1 && r.y <= pic.box[3] + 1);
  });
  if (slidePages) {
    for (const pg of slidePages) {
      if (!Number.isInteger(pg) || pg < 1 || pg > numPages) throw new CliExit(`template read: refused ${path.basename(file)}: --slides names page ${pg}, which the PDF does not have (it has ${numPages} pages).`, 1);
      if (!panelsByPage.get(pg)?.length) {
        if (picturePanels.some((p) => p.page === pg)) throw new CliExit(`template read: refused ${path.basename(file)}: --slides ${pg}: the slide-shaped panel on page ${pg} is a picture and cannot be measured; give the slide file for the slides.`, 1);
        throw new CliExit(`template read: refused ${path.basename(file)}: --slides ${pg}: page ${pg} has no filled panel in the shape of a slide that holds words.`, 1);
      }
    }
  }
  const pictureNotes = picturePanels.map((p) => `page ${p.page}: a slide-shaped panel is a picture and cannot be measured; give the slide file for the slides.`);
  const slideQuestions: { page: number; count: number }[] = [];
  for (const [pg, ps] of [...panelsByPage.entries()].sort((a, b) => a[0] - b[0])) {
    const sizes = new Map<string, number>();
    for (const p of ps) { const key = `${Math.round(p.pw)}x${Math.round(p.ph)}`; sizes.set(key, (sizes.get(key) ?? 0) + 1); }
    const count = Math.max(...sizes.values());
    if (count >= 2) slideQuestions.push({ page: pg, count });
  }
  const slideGround = slidePages?.length ? slideGroundHex(slidePages.flatMap((n) => panelsByPage.get(n) ?? [])) : null;
  let slidesMeta: FrameJson['slides'] | undefined;
  const slideExtraNotes: string[] = [];
  if (slidePages === undefined) {
    if (slideQuestions.length) {
      slidesMeta = { answer: '', questions: slideQuestions };
      for (const q of slideQuestions) slideExtraNotes.push(questionLine(q.page, q.count));
    }
  } else if (slidePages && slidePages.length === 0) {
    slidesMeta = { answer: 'none' };
  }

  // Header and footer: runs that repeat in the same place on more than half the pages (digits count as the same).
  // Grouped by normalized words and a small position bucket, so the work grows with the runs and not with pages squared.
  interface RepCluster { x: number; y: number; runs: Run[]; pages: Set<number> }
  const normOf = (s: string): string => s.replace(/\d/g, '#').replace(/\s+/g, ' ').trim();
  const repBuckets = new Map<string, RepCluster[]>();
  const repKey = (norm: string, bx: number, by: number): string => `${norm}|${bx}|${by}`;
  for (const r of runs) {
    if (r.mark || r.garbled || !r.words) continue;
    const norm = normOf(r.words);
    if (!norm) continue;
    const bx = Math.round(r.x / 8), by = Math.round(r.y / 3);
    let hit: RepCluster | null = null;
    outer: for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const c of repBuckets.get(repKey(norm, bx + dx, by + dy)) ?? []) {
        if (Math.abs(c.x - r.x) < 8 && Math.abs(c.y - r.y) < 3) { hit = c; break outer; }
      }
    }
    if (!hit) {
      hit = { x: r.x, y: r.y, runs: [], pages: new Set<number>() };
      const k = repKey(norm, bx, by);
      const list = repBuckets.get(k) ?? [];
      list.push(hit); repBuckets.set(k, list);
    }
    hit.runs.push(r); hit.pages.add(r.page);
  }
  for (const list of repBuckets.values()) for (const c of list) {
    if (c.pages.size * 2 > numPages) for (const r of c.runs) r.repeat = true;
  }

  // RULE VERSION 2: margins from the body text only (header and footer runs left out), median over pages,
  // the smaller of the left and right gap for both sides of the body box.
  const bodyPages: { left: number; right: number; w: number }[] = [];
  for (let n = 1; n <= numPages; n++) {
    const body = runs.filter((r) => r.page === n && !r.mark && !r.repeat && r.width > 0 && r.raw.trim().length > 0);
    if (!body.length) continue;
    const w = pageSizes[n - 1]!.w;
    const left = Math.max(0, Math.min(...body.map((r) => r.x)));
    const right = Math.min(w, Math.max(...body.map((r) => r.x + r.width)));
    bodyPages.push({ left, right, w });
  }
  const leftGaps = bodyPages.map((p) => p.left / p.w), rightGaps = bodyPages.map((p) => (p.w - p.right) / p.w);
  const medianLeft = median(leftGaps), medianRight = median(rightGaps);
  const marginRatio = bodyPages.length ? Math.min(medianLeft, medianRight) : 0.055;
  const inset = nearest8(marginRatio * CANVAS_W);
  const marginMeasure = {
    margin_left: medianLeft, margin_right: medianRight, margin_used: marginRatio,
    page_width_pt: pageSizes[0]?.w ?? 0, page_height_pt: pageSizes[0]?.h ?? 0, inset_px: inset,
  };

  // Title alignment and the character of the type from the largest size tier.
  const bodyWords = runs.filter((r) => !r.mark && !r.garbled && r.words && !r.repeat);
  const maxSize = bodyWords.length ? Math.max(...bodyWords.map((r) => r.size)) : 0;
  const tier = bodyWords.filter((r) => r.size >= maxSize - 0.6);
  const tierLeft = tier.length ? Math.min(...tier.map((r) => r.x)) : 0;
  const leftStarts = tier.filter((r) => Math.abs(r.x - tierLeft) <= 3).length;
  const titleAlign: 'left' | 'center' = tier.length > 0 && leftStarts === tier.length ? 'left' : 'center';
  const tierLetters = tier.map((r) => r.words!.replace(/[^\p{L}]/gu, '')).join('');
  const titleCaps = tierLetters.length > 0 && tierLetters === tierLetters.toUpperCase() && tierLetters !== tierLetters.toLowerCase();
  const tierFace = tier.find((r) => r.face)?.face ?? null;
  const titleHasWeight = Boolean(tierFace && isWeightValue(tierFace.weight));
  const titleWeight = titleHasWeight ? Number(tierFace!.weight) : 400;
  const titleColourHex = tier.find((r) => r.colour)?.colour ?? null;

  // Fills: aggregate by colour, palette roles, and the cover and content grounds.
  const agg = new Map<string, FillRec>();
  for (const f of allFills) {
    const hit = agg.get(f.hex);
    if (!hit) agg.set(f.hex, { ...f, pages: [f.pages[0]!] });
    else { hit.area += f.area; if (!hit.pages.includes(f.pages[0]!)) hit.pages.push(f.pages[0]!); }
  }
  const fillsSorted = [...agg.values()].sort((a, b) => b.area - a.area);
  for (const f of fillsSorted) f.pages.sort((a, b) => a - b);
  const page1Fills = new Map<string, number>();
  for (const f of allFills) if (f.pages[0] === 1 && f.hex !== '#FFFFFF' && f.alpha >= 0.9) page1Fills.set(f.hex, (page1Fills.get(f.hex) ?? 0) + f.area);
  const p1Area = (pageSizes[0]?.w ?? 1) * (pageSizes[0]?.h ?? 1);
  let coverHex: string | null = null, coverShare = 0;
  for (const [hex, area] of page1Fills) if (area > p1Area * coverShare) { coverShare = area / p1Area; coverHex = hex; }
  const coverMeasured = !gradientCover1 && !pictureCover1 && coverHex !== null && coverShare >= 0.6;
  if (gradientCover1 || pictureCover1) notDrawn.push('a gradient or a picture covers page 1, so the cover takes our ground with their accent');
  else if (!coverMeasured) notDrawn.push('no fill covers 60% of page 1, so the cover takes our ground with their accent');

  const coverGround = coverMeasured ? coverHex! : null;
  const domCounts = new Map<string, number>();
  for (const n of Object.keys(pageDominant)) { const hex = pageDominant[Number(n)]; if (hex) domCounts.set(hex, (domCounts.get(hex) ?? 0) + 1); }
  let contentHex: string | null = null, contentCount = 0;
  for (const [hex, c] of domCounts) if (c > contentCount) { contentCount = c; contentHex = hex; }
  const contentGround = contentHex && contentCount * 2 > numPages ? contentHex : null;

  const guideContentGround = contentGround;
  // Material: start from our own look; measured fills and faces replace what the rule reads.
  const general = resolveTemplate(OURS_DIR);
  const material: MaterialJson = JSON.parse(JSON.stringify(general.material)) as MaterialJson;
  const frameBase: FrameJson = JSON.parse(JSON.stringify(general.frame)) as FrameJson;
  const pictures = new Map<string, Buffer>();
  const measuredColours: { hex: string; role: string; rec: FillRec }[] = [];
  const roleByHex = new Map<string, string>();
  const candAll = fillsSorted.filter((f) => f.hex !== '#FFFFFF' && f.alpha >= 0.9 && f.area > 0);
  const colouredArea = candAll.reduce((sum, f) => sum + f.area, 0);
  const leftOut = new Map<string, number>();
  const candidates: FillRec[] = [];
  for (const f of candAll) {
    const share = colouredArea > 0 ? f.area / colouredArea : 0;
    if (f.pages.length === 1 && share < COLOUR_AREA_SHARE) leftOut.set(f.hex, share);
    else candidates.push(f);
  }
  const used = new Set<string>();
  const softNotes: string[] = [];
  const pick = (role: string, rec: FillRec | undefined): void => {
    if (!rec || used.has(rec.hex)) return;
    used.add(rec.hex); roleByHex.set(rec.hex, role);
    material.colors[role] = {
      value: rec.hex, from: 'measured',
      measure: { area_pt2: Math.round(rec.area * 100) / 100, pages: rec.pages.join(','), page_count: rec.pages.length, transform: `[${rec.transform.join(', ')}]` },
    };
    measuredColours.push({ hex: rec.hex, role, rec });
  };
  // The content page's ground, before the roles are chosen: the soft names are measured against it.
  const contentGroundHex = slideGround ?? contentGround ?? (() => {
    const v = frameBase.kinds.content.ground.value;
    return v.startsWith('#') ? v : (general.material.colors[v]?.value ?? '#FFFFFF');
  })();
  if (candidates.length) {
    const byLumAsc = [...candidates].sort((a, b) => luminance(a.hex) - luminance(b.hex));
    pick('ink', byLumAsc[0]);
    const paper = [...candidates].filter((f) => f.hex !== byLumAsc[0]?.hex).sort((a, b) => luminance(b.hex) - luminance(a.hex))[0];
    pick('paper', paper);
    const accent = [...candidates].filter((f) => !used.has(f.hex)).sort((a, b) => saturation(b.hex) - saturation(a.hex) || b.area - a.area)[0];
    pick('accent', accent);
    const rest = [...candidates].filter((f) => !used.has(f.hex)).sort((a, b) => luminance(a.hex) - luminance(b.hex) || b.area - a.area);
    // mid is the chart data colour: among colours with a clear hue, the one used most across the file's pages, then by area.
    const clearHue = rest.filter((f) => saturation(f.hex) >= 0.5);
    const mid = [...(clearHue.length ? clearHue : rest)].sort((a, b) => b.pages.length - a.pages.length || b.area - a.area || saturation(b.hex) - saturation(a.hex) || luminance(a.hex) - luminance(b.hex) || a.hex.localeCompare(b.hex))[0];
    pick('mid', mid);
    const roleOrder = ['deep', 'quiet', 'pale', 'mist', 'whisper', 'part-1', 'part-2', 'part-3', 'part-4', 'part-line', 'focus', 'press', 'hair', 'shell'];
    const queue = rest.filter((f) => f.hex !== mid?.hex);
    const deferred: FillRec[] = [];
    const tints: { role: string; src: FillRec; why: string }[] = [];
    const midHex = material.colors.mid?.value ?? material.colors.ink?.value ?? '#000000';
    const accentHex = material.colors.accent?.value ?? midHex;
    const inkHex = material.colors.ink?.value ?? '#000000';
    // The colour of the words actually drawn on the content ground: on a dark slide ground that is their light text colour.
    const wordsOnGroundHex = (() => {
      if (!slideGround || !slidePages?.length) return inkHex;
      const counts = new Map<string, number>();
      const panels = slidePages.flatMap((n) => panelsByPage.get(n) ?? []);
      for (const r of runs) {
        if (r.mark || !r.words || !r.colour || r.colour.toUpperCase() === slideGround.toUpperCase()) continue;
        if (!panels.some((p) => p.page === r.page && r.x >= p.box[0] - 1 && r.x <= p.box[2] + 1 && r.y >= p.box[1] - 1 && r.y <= p.box[3] + 1)) continue;
        counts.set(r.colour, (counts.get(r.colour) ?? 0) + r.words.trim().length);
      }
      return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? inkHex;
    })();
    for (const role of roleOrder) {
      if (role === 'pale' || role === 'mist' || role === 'whisper') {
        const rec = queue.shift();
        if (!rec) continue;
        const clear = saturation(rec.hex) >= 0.5;
        const softEnough = contrast(rec.hex, contentGroundHex) <= 2 + 1e-9;
        if (!clear && softEnough) { pick(role, rec); continue; }
        // A colour too strong for a soft name (or a clear hue, which never takes one) is never changed: it goes on for a chart slot.
        deferred.push(rec);
        tints.push({ role, src: rec, why: clear ? 'over 2:1, and a colour with a clear hue never takes a soft name' : 'over 2:1' });
        continue;
      }
      // A colour that lost a soft name is not a chart series: it stays a measured colour in a role no figure draws.
      const rec = role === 'part-1' || role === 'part-2' || role === 'part-3' || role === 'part-4' ? queue.shift() : (queue.shift() ?? ((role === 'focus' || role === 'press') ? deferred.shift() : undefined));
      if (rec) pick(role, rec);
    }
    // Every measured colour of theirs keeps a role; a colour that declined a soft name goes on to another role no figure draws.
    for (const rec of deferred) {
      if (used.has(rec.hex)) continue;
      const taken = new Set(roleByHex.values());
      const free = ['part-1', 'part-2', 'part-3', 'part-4', 'part-line', 'hair', 'shell', 'focus', 'press'].find((r) => !taken.has(r));
      if (free) pick(free, rec);
    }
    for (const t of tints) {
      const slot = roleByHex.get(t.src.hex);
      const out = softRole({
        name: t.role as 'pale' | 'mist' | 'whisper', theirHex: t.src.hex, groundHex: contentGroundHex, midHex, accentHex, inkHex, wordHex: wordsOnGroundHex,
        theirLabel: `${t.src.hex} (area ${Math.round(t.src.area * 100) / 100} pt2, pages ${t.src.pages.join(', ')})`,
        stays: slot ? `is kept as the measured colour ${slot}` : 'keeps its measured colour', why: t.why,
      });
      material.colors[t.role] = { value: out.value, from: 'ours', measure: { from_colour: t.src.hex, share: out.share, base: out.base } };
      if (out.note) softNotes.push(out.note);
    }
  }
  const refOf = (hex: string): string => roleByHex.get(hex) ?? hex;

  // The label above the cover title: a letter-spaced or capitalised short line above the largest type on page 1.
  const coverLabelAbove = (() => {
    const page1 = runs.filter((r) => r.page === 1 && !r.mark && !r.garbled && r.words && !r.repeat && r.face);
    if (!page1.length) return undefined;
    const page1Tier = tier.filter((r) => r.page === 1);
    const maxTitleY = page1Tier.length ? Math.max(...page1Tier.map((r) => r.y)) : Math.max(...page1.map((r) => r.y));
    const eligible = page1.filter((r) => r.size < maxSize * 0.6 && r.y > maxTitleY + maxSize * 0.15);
    const groups: { y: number; size: number; runs: Run[] }[] = [];
    for (const r of [...eligible].sort((a, b) => b.y - a.y || a.x - b.x)) {
      const g = groups.find((x) => Math.abs(x.y - r.y) <= 2 && Math.abs(x.size - r.size) <= 0.6);
      if (g) g.runs.push(r); else groups.push({ y: r.y, size: r.size, runs: [r] });
    }
    const scored = groups.map((g) => {
      const text = g.runs.map((r) => r.raw ?? r.str).join(' ');
      const letters = [...text].filter((c) => /\p{L}/u.test(c)).join('');
      const caps = letters.length > 0 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
      const tracks = g.runs.map((r) => r.trackingEm).filter((v): v is number => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
      const tracking = tracks.length ? tracks[Math.floor(tracks.length / 2)]! : 0;
      const colour = [...g.runs].reverse().find((r) => r.colour)?.colour ?? null;
      return { g, caps, tracking, colour, letters: letters.length };
    }).filter((x) => x.colour && x.letters > 0 && (x.caps || x.tracking >= 0.05));
    scored.sort((a, b) => a.g.y - b.g.y || b.g.runs.length - a.g.runs.length);
    const pick = scored[0];
    if (!pick) return undefined;
    const track = Math.max(0, pick.tracking);
    const em = Number(track.toFixed(3));
    const lf = pick.g.runs.find((r) => r.face)?.face ?? null;
    const lfRole = lf ? (lf.fontClass === 'mono' ? 'mono' : (tierFace && lf.family === tierFace.family ? 'display' : 'sans')) : 'sans';
    return {
      color: { value: refOf(pick.colour!), from: 'measured' as const, measure: { hex: pick.colour! } },
      caps: { value: pick.caps, from: 'measured' as const, measure: { letters: pick.letters, line_y_pt: round2(pick.g.y) } },
      tracking: { value: `${em}em`, from: 'measured' as const, measure: { em, size_pt: round2(pick.g.size), runs: pick.g.runs.length } },
      face: { value: lfRole, from: 'measured' as const, measure: { face: lf?.family ?? '' } },
    };
  })();

  // Page 1's filled rectangles that touch an edge and run 60% of it, or are a rule (4 pt or less thick, 40% of the page wide).
  const coverShapes: FrameShape[] = [];
  {
    const W = pageSizes[0]?.w ?? 1, H = pageSizes[0]?.h ?? 1;
    const seen = new Set<string>();
    for (const c of shapeCandidates) {
      const hex = c.hex.toUpperCase();
      if (hex === (coverGround ?? '').toUpperCase() || hex === '#FFFFFF') continue;
      const x0 = Math.max(0, c.box[0]), y0 = Math.max(0, c.box[1]), x1 = Math.min(W, c.box[2]), y1 = Math.min(H, c.box[3]);
      const w = x1 - x0, h = y1 - y0;
      if (w <= 0 || h <= 0) continue;
      if (c.area < w * h * 0.9) continue;
      const eps = 0.75;
      const touchL = x0 <= eps, touchR = x1 >= W - eps, touchB = y0 <= eps, touchT = y1 >= H - eps;
      const edge = ((touchL || touchR) && h >= H * 0.6) || ((touchB || touchT) && w >= W * 0.6);
      const rule = Math.min(w, h) <= 4 + 1e-6 && Math.max(w, h) >= W * 0.4;
      if (!edge && !rule) continue;
      const key = `${hex}|${round2(x0)}|${round2(y0)}|${round2(w)}|${round2(h)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const box: Box = [
        round2(x0 / W * CANVAS_W), round2((H - y1) / H * CANVAS_H),
        round2(w / W * CANVAS_W), round2(h / H * CANVAS_H),
      ];
      coverShapes.push({
        rect: {
          box, from: 'measured',
          measure: { page_pt: `${round2(x0)} ${round2(y0)} ${round2(w)} ${round2(h)}`, page_width_pt: round2(W), page_height_pt: round2(H), kind: edge ? 'edge' : 'rule' },
        },
        fill: { value: refOf(c.hex), from: 'measured' },
      });
    }
  }
  // Stand-in faces: an embedded subset is not a usable font; the package carries one stand-in per class
  // (sans Sora, serif ZZ Deck Serif, mono JetBrains Mono), chosen from the descriptor flags, and a look
  // receives only the stand-in files its faces use.
  const realFaces = [...faces.values()].filter((f) => isFamilyName(f.family)).sort((a, b) => a.family.localeCompare(b.family) || Number(a.weight) - Number(b.weight) || a.style.localeCompare(b.style));
  const byFamily = new Map<string, FaceInfo[]>();
  for (const f of realFaces) { const l = byFamily.get(f.family) ?? []; l.push(f); byFamily.set(f.family, l); }
  const classOfFamily = (family: string | undefined): FaceClass => (family ? byFamily.get(family)?.[0]?.fontClass : undefined) ?? 'sans';
  const standInOfFamily = (family: string | undefined): string => STAND_INS[classOfFamily(family)].family;
  material.faces = [...byFamily.entries()].map(([family, list]) => {
    const first = list[0]!;
    const si = STAND_INS[first.fontClass];
    return {
      family: { value: si.family, from: 'ours' },
      standIn: { value: true, from: 'ours' },
      standsFor: { value: family, from: 'measured' },
      class: { value: first.fontClass, from: 'measured', measure: { ...first.classMeasure } },
      weights: list.filter((f, i, a) => a.findIndex((x) => x.weight === f.weight && x.style === f.style) === i).map((f) => ({
        weight: { value: f.weight, from: 'measured' }, style: { value: f.style, from: 'measured' },
        file: { value: si.file, from: 'ours' }, licence: { value: si.licence, from: 'ours' },
      })),
    };
  });
  const usedClasses = new Set<FaceClass>([...byFamily.values()].map((list) => list[0]!.fontClass));
  for (const cls of ['sans', 'serif', 'mono'] as FaceClass[]) {
    if (!usedClasses.has(cls)) continue;
    const si = STAND_INS[cls];
    pictures.set(si.file, fs.readFileSync(path.join(PAYLOAD, si.sourceFile)));
    pictures.set(si.licence, fs.readFileSync(path.join(PAYLOAD, si.sourceLicence)));
  }
  material.corners = JSON.parse(JSON.stringify(general.material.corners)) as MaterialJson['corners'];

  // Header and footer words from the repeated runs: the bottom-most repeated line is the footer line.
  const repeatedByPage = new Map<number, Run[]>();
  for (const r of runs) if (r.repeat && r.words) { const l = repeatedByPage.get(r.page) ?? []; l.push(r); repeatedByPage.set(r.page, l); }
  const linesOf = (list: Run[]): Run[][] => {
    const groups: { y: number; runs: Run[] }[] = [];
    for (const r of [...list].sort((a, b) => a.y - b.y)) {
      const g = groups.find((x) => Math.abs(x.y - r.y) <= 2);
      if (g) g.runs.push(r); else groups.push({ y: r.y, runs: [r] });
    }
    return groups.sort((a, b) => a.y - b.y).map((g) => g.runs.sort((a, b) => a.x - b.x));
  };
  const lineText = (line: Run[] | undefined): string => {
    if (!line) return '';
    let s = '';
    for (const r of line) { if (s && !s.endsWith(' ') && !r.words!.startsWith(' ')) s += ' '; s += r.words!; }
    return s.replace(/\s+/g, ' ').trim();
  };
  const footerPage = repeatedByPage.keys().next().value as number | undefined;
  const repLines = footerPage !== undefined ? linesOf(repeatedByPage.get(footerPage)!) : [];
  const footerLine = repLines[0], headerLine = repLines.length > 1 ? repLines[repLines.length - 1] : undefined;
  const footerWords = lineText(footerLine), headerWords = lineText(headerLine);
  let labelText = footerWords;
  if (!labelText) labelText = bodyWords.find((r) => r.words)?.words ?? '';
  const footerRun = footerLine?.[0];
  let pageSide: 'left' | 'right' = 'right';
  if (footerLine) {
    const digit = footerLine.find((r) => /\d/.test(r.words ?? ''));
    const rightHalf = footerLine.some((r) => r.x > (pageSizes[0]?.w ?? 0) * 0.6 && /\d/.test(r.words ?? ''));
    pageSide = digit ? (rightHalf ? 'right' : 'left') : rightMostSide(footerLine, pageSizes[0]?.w ?? 0);
  }

  // Each stack names the stand-in for the face their pages use in that role; a company file supplied later replaces the stand-in name.
  const widthByFace = (list: Run[]): string | undefined => {
    const sums = new Map<string, number>();
    for (const r of list) {
      const fam = r.face?.family;
      if (!fam || !byFamily.has(fam)) continue;
      sums.set(fam, (sums.get(fam) ?? 0) + Math.max(1, r.width));
    }
    return [...sums.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
  };
  const titleFamily = (tierFace && byFamily.has(tierFace.family) ? tierFace.family : undefined) ?? widthByFace(bodyWords) ?? [...byFamily.keys()][0];
  const bodyFamily = widthByFace(bodyWords) ?? titleFamily;
  const labelFamily = footerRun?.face?.family ?? widthByFace(footerLine ?? []) ?? titleFamily;
  // The figure face is the one that draws short numbers (chart labels, figures and kickers), not prose that happens to contain a digit.
  const numericRuns = bodyWords.filter((r) => {
    const w = (r.words ?? '').trim();
    return w.length <= 12 && /\d/.test(w) && /^[-−+]?[\d.,:%/]+(?:\s*[A-Za-z%]{1,4})?$/.test(w);
  });
  const figureFamily = widthByFace(numericRuns) ?? titleFamily;
  const monoFamily = classOfFamily(labelFamily) === 'mono' ? labelFamily : [...byFamily.keys()].find((f) => classOfFamily(f) === 'mono') ?? null;
  const tail = ',"Noto Sans SC","PingFang SC",system-ui,sans-serif';
  const stackFor = (family: string | undefined, fallback: Value<string>): Value<string> => {
    if (!family || !byFamily.has(family)) return JSON.parse(JSON.stringify(fallback)) as Value<string>;
    const cls = classOfFamily(family);
    return {
      value: quoteFamily(standInOfFamily(family)) + (cls === 'mono' ? ',ui-monospace,monospace' : tail),
      from: 'measured', measure: { face: family, class: cls },
    };
  };
  material.stacks = {
    sans: stackFor(bodyFamily, general.material.stacks.sans),
    display: stackFor(titleFamily, general.material.stacks.display),
    figure: stackFor(figureFamily, general.material.stacks.figure),
    doc: stackFor(bodyFamily, general.material.stacks.doc),
    mono: monoFamily ? stackFor(monoFamily, general.material.stacks.mono) : JSON.parse(JSON.stringify(general.material.stacks.mono)) as Value<string>,
  };
  const labelStackName = classOfFamily(labelFamily) === 'mono' ? 'mono'
    : labelFamily === titleFamily && labelFamily !== bodyFamily ? 'display' : 'sans';

  // Grounds and text pairs. A pair is theirs only when words and ground both come from their place in the file.
  const contentGroundValue = contentGround ? refOf(contentGround) : frameBase.kinds.content.ground.value;
  const contentGroundMeasure = contentGround ? { hex: contentGround, pages: contentCount } : undefined;
  const coverGroundValue = coverGround ? refOf(coverGround) : frameBase.kinds.cover.ground.value;
  const coverGroundMeasure = coverGround ? { hex: coverGround, share: Math.round(coverShare * 1000) / 1000, page_area_pt2: Math.round(p1Area * 100) / 100 } : undefined;
  const groundValue = (kind: KindName): { value: Value<string>; measure?: Record<string, number | string> } => {
    if (kind === 'cover') return { value: { value: coverGroundValue, from: coverGround ? 'measured' : 'ours', ...(coverGroundMeasure ? { measure: coverGroundMeasure } : {}) } };
    return { value: { value: contentGroundValue, from: contentGround ? 'measured' : 'ours', ...(contentGroundMeasure ? { measure: contentGroundMeasure } : {}) } };
  };
  const groundHexOf = (name: string): string => name.startsWith('#') ? name : (material.colors[name]?.value ?? '#FFFFFF');
  const labelHex = footerRun?.colour ?? null;
  const bodyColour = bodyWords.length ? [...bodyWords].sort((a, b) => b.width - a.width)[0]?.colour ?? null : null;
  const runPool = (kind: KindName, role: 'title' | 'body' | 'footer'): Run[] => {
    const base = role === 'title' ? tier : bodyWords;
    if (numPages > 1) return base.filter((r) => kind === 'cover' ? r.page === 1 : r.page !== 1);
    return base;
  };
  const dominantColour = (list: Run[], ground: string): string | null => {
    const map = new Map<string, number>();
    for (const r of list) {
      if (!r.colour || r.colour.toUpperCase() === ground.toUpperCase()) continue;
      map.set(r.colour, (map.get(r.colour) ?? 0) + Math.max(1, r.width));
    }
    if (!map.size) return null;
    return [...map.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  };
  const textHexFor = (kind: KindName, role: 'title' | 'body' | 'footer'): string | null => {
    const groundHex = groundHexOf(groundValue(kind).value.value);
    if (role === 'footer') {
      const foot = footerLine?.find((r) => r.colour)?.colour ?? labelHex;
      if (foot && foot.toUpperCase() !== groundHex.toUpperCase()) return foot;
    }
    const own = dominantColour(runPool(kind, role), groundHex);
    if (own) return own;
    if (role === 'title') return dominantColour(runPool(kind, 'body'), groundHex) ?? bodyColour ?? titleColourHex ?? labelHex;
    if (role === 'body') return bodyColour ?? titleColourHex ?? labelHex;
    return bodyColour ?? labelHex;
  };

  // Corners: solid rectangles seen in the file, and whether any of them is a rounded rectangle.
  let pdfRects = 0, pdfRounded = 0;
  for (const list of pageFillRects.values()) for (const f of list) {
    if (f.alpha < 0.9) continue;
    const w = f.box[2] - f.box[0], h = f.box[3] - f.box[1];
    if (!(w >= 2 && h >= 2)) continue;
    const bbox = w * h, ratio = f.area / bbox;
    if (f.curved) {
      if (w >= 8 && h >= 8 && ratio >= 0.85 && ratio <= 0.995 && w / h >= 0.1 && w / h <= 10) pdfRounded++;
    } else if (ratio >= 0.95) pdfRects++;
  }
  const pdfPictures = pageImages.filter((im) => (im.box[2] - im.box[0]) * (im.box[3] - im.box[1]) >= 400).length;
  // Parts, forms and text pairs.
  const chosenS = (): Value<string> => ({ value: '', from: 'chosen' });
  const chosenN = (): Value<number> => ({ value: 0, from: 'chosen' });
  const titleHex = textHexFor('content', 'title') ?? titleColourHex;
  const labelHexUsed = textHexFor('content', 'footer');
  material.parts = {
    title: {
      color: { value: titleHex ? refOf(titleHex) : 'ink', from: 'measured', measure: { size_pt: maxSize, lines: tier.length } },
      face: { value: 'display', from: 'measured', measure: { face: tierFace?.family ?? '(none)', size_pt: maxSize } },
      weight: { value: titleWeight, from: titleHasWeight ? 'measured' : 'ours', measure: { face: tierFace?.family ?? '(none)', weight: titleWeight, size_pt: maxSize } },
      align: { value: titleAlign, from: 'measured', measure: { largest_size_pt: maxSize, lines: tier.length, left_starts: leftStarts, left_edge_pt: Math.round(tierLeft * 100) / 100 } },
      caps: { value: titleCaps, from: 'measured', measure: { largest_size_pt: maxSize, letters: tierLetters.length } },
      tracking: { value: '0', from: 'ours' },
    },
    label: {
      color: { value: labelHexUsed ? refOf(labelHexUsed) : 'quiet', from: labelHexUsed ? 'measured' : 'ours' },
      face: { value: labelStackName, from: labelFamily ? 'measured' : 'ours', ...(labelFamily ? { measure: { face: labelFamily, class: classOfFamily(labelFamily) } } : {}) },
      weight: { value: footerRun?.face && isWeightValue(footerRun.face.weight) ? Number(footerRun.face.weight) : 400, from: footerRun?.face && isWeightValue(footerRun.face.weight) ? 'measured' : 'ours' },
    },
    keyCard: { ground: chosenS(), ink: chosenS(), rule: chosenS(), em: chosenS() },
    tableHead: { color: chosenS(), ground: chosenS(), rule: chosenS(), weight: chosenN() },
    figureMain: { color: chosenS() },
    cornerFactor: pdfRounded > 0
      ? { value: 1, from: 'measured', measure: { rounded_rectangles_seen: pdfRounded, rectangles_seen: pdfRects, pictures_seen: pdfPictures } }
      : (pdfRects + pdfPictures > 0
        ? { value: 0, from: 'measured', measure: { rounded_rectangles_seen: 0, rectangles_seen: pdfRects, pictures_seen: pdfPictures } }
        : chosenN()),
    figureFace: chosenS(),
    emphasis: { color: chosenS() }, mark: { color: chosenS() },
  };
  material.forms = {
    table: { value: '' as 'rules', from: 'chosen' },
    numbers: { value: '' as 'rules', from: 'chosen' },
    sectionMark: { value: '' as 'bar', from: 'chosen' },
  };
  const pairFor = (kind: KindName, role: 'title' | 'body' | 'footer'): { color: Value<string>; ground: Value<string>; from: 'measured' | 'ours' } => {
    const g = groundValue(kind).value;
    const hex = textHexFor(kind, role);
    if (hex) {
      const bothMeasured = g.from === 'measured';
      return {
        color: { value: refOf(hex), from: 'measured', measure: { hex, role } },
        ground: { ...g },
        from: bothMeasured ? 'measured' : 'ours',
      };
    }
    const fallback = isDarkColour(groundHexOf(g.value)) ? 'on-deep' : 'ink';
    return { color: { value: fallback, from: 'ours' }, ground: { ...g }, from: 'ours' };
  };
  material.textPairs = {
    content: { title: pairFor('content', 'title'), body: pairFor('content', 'body'), footer: pairFor('content', 'footer') },
    cover: { title: pairFor('cover', 'title'), body: pairFor('cover', 'body'), footer: pairFor('cover', 'footer') },
    dark: { title: pairFor('dark', 'title'), body: pairFor('dark', 'body'), footer: pairFor('dark', 'footer') },
    section: { title: pairFor('section', 'title'), body: pairFor('section', 'body'), footer: pairFor('section', 'footer') },
    closing: { title: pairFor('cover', 'title'), body: pairFor('cover', 'body'), footer: pairFor('cover', 'footer') },
  };
  // Logos: a picture in a header, footer or page 1 is not extracted when its bytes are not given to us as an image.
  material.logos = { light: { value: { kind: 'none' }, from: 'ours' }, dark: { value: { kind: 'none' }, from: 'ours' } };

  const buildKind = (kindName: KindName): FrameKind => {
    const base = frameBase.kinds[kindName];
    const k: FrameKind = JSON.parse(JSON.stringify(base)) as FrameKind;
    const g = groundValue(kindName).value;
    k.ground = g;
    k.dark = { value: isDarkColour(groundHexOf(g.value)), from: g.from === 'measured' ? 'measured' : 'ours' };
    const bodyBox: Box = [inset, base.body.box[1], CANVAS_W - 2 * inset, base.body.box[3]];
    const frameLeft = bodyBox[0], frameRight = frameLeft + bodyBox[2];
    // Our frame lines up inside their measured margin: title, body, logo, footer and rule share the same edges.
    k.title = { ...k.title, box: [frameLeft, base.title.box[1], bodyBox[2], base.title.box[3]], from: 'ours', align: { value: titleAlign, from: 'measured', measure: { largest_size_pt: Math.round(maxSize * 10) / 10, lines: tier.length } } };
    k.body = { box: bodyBox, from: 'measured', measure: marginMeasure };
    k.logos = [];
    const labelBox: Box = [frameLeft, base.label.box[1], Math.min(base.label.box[2], bodyBox[2]), base.label.box[3]];
    let sourceBox: Box = [frameLeft, base.source.box[1], bodyBox[2], base.source.box[3]];
    if (labelText) {
      const overlap = !(sourceBox[0] + sourceBox[2] <= labelBox[0] || labelBox[0] + labelBox[2] <= sourceBox[0]);
      if (overlap) {
        const above: Box = [bodyBox[0], Math.max(bodyBox[1] + bodyBox[3] + 4, labelBox[1] - 28), bodyBox[2], 24];
        sourceBox = above[1] + above[3] <= labelBox[1] ? above : [bodyBox[0], labelBox[1], Math.max(80, labelBox[0] - bodyBox[0] - 16), labelBox[3]];
      }
    }
    let footerAlign: 'left' | 'center' | 'right' = 'left';
    if (footerLine && footerLine.length) {
      const fmin = Math.min(...footerLine.map((r) => r.x));
      const fmax = Math.max(...footerLine.map((r) => r.x + r.width));
      const W0 = pageSizes[0]?.w ?? 1;
      if (fmin <= W0 * 0.12) footerAlign = 'left';
      else if (fmax >= W0 * 0.88 && fmin >= W0 * 0.4) footerAlign = 'right';
      else footerAlign = 'center';
    }
    k.label = { box: labelBox, text: { value: labelText, from: labelText ? 'measured' : 'ours' }, from: 'ours', align: { value: footerAlign, from: 'measured' } };
    k.page = {
      box: pageSide === 'left' ? [frameLeft, base.page.box[1], base.page.box[2], base.page.box[3]] : [frameRight - base.page.box[2], base.page.box[1], base.page.box[2], base.page.box[3]],
      from: 'measured', measure: { side: pageSide },
    };
    k.source = { box: sourceBox, from: 'ours' };
    k.shapes = kindName === 'cover' ? JSON.parse(JSON.stringify(coverShapes)) as FrameShape[] : [];
    k.pictures = [];
    delete k.fixed;
    if (kindName === 'cover' && coverLabelAbove) {
      k.labelAbove = JSON.parse(JSON.stringify(coverLabelAbove)) as FrameKind['labelAbove'];
      k.fixed = [{ box: { box: [0, 0, 1, 1], from: 'read' }, text: { value: '', from: 'ours' }, color: JSON.parse(JSON.stringify(coverLabelAbove.color)) as Value<string> }];
    }
    return k;
  };
  const kinds = Object.fromEntries(KIND_NAMES.map((k) => [k, buildKind(k)])) as FrameJson['kinds'];
  // No closing page in a PDF: the closing is the cover's frame (logo, bar and footer words) without its facts and chapter line.
  const closingPdf = JSON.parse(JSON.stringify(kinds.cover)) as FrameKind;
  const pdfPanelBox = kinds.cover.panel?.box.box;
  delete closingPdf.panel;
  delete closingPdf.labelAbove;
  closingPdf.shapes = closingPdf.shapes.filter((sh) => !(sh.rect.measure?.place === 'bottom of cover above footer' || (pdfPanelBox && sh.rect.box.every((v, i) => v === pdfPanelBox[i]))));
  placeDerivedClosingRule(closingPdf);
  kinds.closing = closingPdf;
  let slideSummary: string[] = [];
  let guideDoc: { ground: string; ink: string } | null = null;
  if (slidePages?.length) {
    const selected = slidePages.flatMap((n) => panelsByPage.get(n) ?? []);
    const fillsWithPage: PdfRect[] = [];
    for (const [pg, list] of pageFillRects) for (const f of list) fillsWithPage.push({ ...f, page: pg });
    const guideInkHex = material.colors.ink?.value && material.colors.ink.value.startsWith('#') ? material.colors.ink.value : '#000000';
    guideDoc = { ground: guideContentGround ?? '#FFFFFF', ink: guideInkHex };
    const measured = measureSlideLook({
      panels: selected, runs, fills: fillsWithPage, material, kinds,
      base: kinds, refOf, guideGroundHex: guideDoc.ground, guideInkHex: guideDoc.ink,
      fillsSorted,
    });
    for (const k of ALL_KIND_NAMES) if (measured.kinds[k]) kinds[k] = measured.kinds[k]!;
    slidesMeta = { answer: 'slides', pages: slidePages, panels: measured.panels.map((x) => ({ page: x.page, box: x.box, kind: x.kind, page_pt: x.page_pt })) };
    slideSummary = measured.summary;
  }
  const not_drawn = [...new Set(notDrawn)].sort();
  const frame: FrameJson = { canvas: [CANVAS_W, CANVAS_H], kinds, not_drawn, ...(slidesMeta ? { slides: slidesMeta } : {}) };
  // When the slides were measured, the shell derives from them, while the document page keeps the ground and ink of the guide's own pages.
  const shellFrame: FrameJson = guideDoc
    ? { ...frame, kinds: { ...frame.kinds, content: { ...frame.kinds.content, ground: { value: guideDoc.ground, from: 'measured', measure: { hex: guideDoc.ground, source: 'guide pages' } } } } }
    : frame;
  material.shell = deriveShell(material, shellFrame);
  if (guideDoc) {
    material.shell.doc.ground = { value: guideDoc.ground, from: 'measured', measure: { hex: guideDoc.ground, source: 'guide pages' } };
    material.shell.doc.ink = { value: guideDoc.ink, from: 'measured', measure: { hex: guideDoc.ink, source: 'guide pages' } };
  }
  const id = slugName(file);
  const look: LookJson = {
    source: {
      id, name: titleCase(id), learnedFrom: { name: path.basename(file), sha256: sha256(bytes) },
      materialOnly: false, frameHash: null, fingerprint: {}, sealed: { by: '', at: '' },
    },
    frame, material, house: [],
  };
  // Slides a guide shows, pages that are slides themselves, or a document's own headings: a PDF is one of the three.
  if (slidesMeta?.answer === 'slides') {
    const shown = panelDeckStructure(runs, slidesMeta.panels ?? []);
    if (shown) look.structure = { deck: shown };
  } else if (isSlidePdf(pageSizes)) {
    const pages = pdfDeckStructure(runs, numPages, new Set(pageImages.filter((x) => { const s = pageSizes[x.page - 1]!; return (x.box[2] - x.box[0]) * (x.box[3] - x.box[1]) >= s.w * s.h * 0.08; }).map((x) => x.page)));
    if (pages) look.structure = { deck: pages };
  } else {
    let marks: PdfBookmark[] | null = null;
    try { marks = await doc.getOutline() as PdfBookmark[] | null; } catch { /* a PDF with a broken outline has none */ }
    const sections = pdfDocumentStructure(runs, marks);
    if (sections) look.structure = { document: sections };
  }

  const summary: string[] = [];
  summary.push(`PDF: ${numPages} pages, ${pageSizes[0]!.w.toFixed(2)} x ${pageSizes[0]!.h.toFixed(2)} pt`);
  summary.push(`Fills measured (${fillsSorted.length} colours; ${Math.round(colouredArea)} pt2 of coloured area):`);
  for (const f of fillsSorted) {
    const share = colouredArea > 0 ? f.area / colouredArea : 0;
    const pc = f.pages.length;
    const role = roleByHex.get(f.hex);
    const outShare = leftOut.get(f.hex);
    const note = role ? ` (${role})` : outShare !== undefined ? ` (left out: seen once, on page ${f.pages[0]}, ${shareText(outShare)} of the coloured area)` : '';
    const where = pc === 1 ? `page ${f.pages[0]} (1 page)` : `pages ${f.pages.join(', ')} (${pc} pages)`;
    summary.push(`  ${f.hex}: area ${Math.round(f.area * 100) / 100} pt2, ${where}, ${shareText(share)} of the coloured area, alpha ${f.alpha}${note}, transform [${f.transform.join(', ')}]`);
  }
  const sizes = new Map<number, number>();
  for (const r of runs) if (!r.mark && r.words) { const s = Math.round(r.size * 10) / 10; sizes.set(s, (sizes.get(s) ?? 0) + 1); }
  summary.push(`Type sizes: ${[...sizes.entries()].sort((a, b) => b[0] - a[0]).map(([s, c]) => `${s} pt (${c})`).join(', ') || '(none)'}`);
  summary.push(`Faces: ${realFaces.map((f) => `${f.postscript} [${f.family} ${f.weight}${f.style === 'italic' ? ' italic' : ''}]`).join('; ') || '(none)'}`);
  for (const f of [...material.faces].sort((a, b) => (a.standsFor?.value ?? '').localeCompare(b.standsFor?.value ?? ''))) {
    const their = f.standsFor?.value ?? f.family.value;
    const ws = [...new Set(f.weights.map((w) => w.weight.value))].sort();
    summary.push(`Stand-in: ${their} -> ${f.family.value}; give their file with --font "${their}=<file>@<weight>" (weights ${ws.join(', ')})`);
  }
  if (garbledFonts.size) {
    for (const [fontId, pages] of garbledFonts) {
      const face = faces.get(fontId);
      summary.push(`Garbled: pages ${[...pages].sort((a, b) => a - b).join(', ')} in font ${fontId}${face ? ` (${face.postscript})` : ''}: their words are not used.`);
    }
  }
  summary.push(`Margins: left ${(medianLeft * 100).toFixed(1)}%, right ${(medianRight * 100).toFixed(1)}%, used ${(marginRatio * 100).toFixed(1)}% of the page width; body inset ${inset} px`);
  summary.push(`Title: align ${titleAlign}, weight ${titleWeight}, caps ${titleCaps ? 'yes' : 'no'}, tracking ours (0), largest size ${Math.round(maxSize * 10) / 10} pt`);
  summary.push(`Header words: ${headerWords || '(none)'}`);
  summary.push(`Footer words: ${footerWords || '(none)'}`);
  summary.push(`Page number side: ${pageSide}`);
  summary.push(`Grounds: cover ${coverGroundValue}${coverGround ? ` (measured, ${Math.round(coverShare * 100)}% of page 1)` : ' (ours)'}, content ${contentGroundValue}${contentGround ? ' (measured)' : ' (ours)'}`);
  summary.push(`Logos: none (a PDF logo picture is not extracted in this version)`);
  summary.push(`Not drawn: ${not_drawn.length ? not_drawn.join('; ') : 'none'}`);
  if (slidesMeta?.answer === 'slides') {
    const drop = /^(Grounds:|Margins:|Title:|Header words:|Footer words:|Page number side:|Logos:|Not drawn:)/;
    for (let i = summary.length - 1; i >= 0; i--) if (drop.test(summary[i]!)) summary.splice(i, 1);
    summary.push(...slideSummary);
    const bm = kinds.content.body.measure ?? {};
    summary.push(`Margins (slides): left ${((Number(bm.margin_left) || 0) * 100).toFixed(1)}%, right ${((Number(bm.margin_right) || 0) * 100).toFixed(1)}%, used ${((Number(bm.margin_used) || 0) * 100).toFixed(1)}% of the slide width; body inset ${Number(bm.inset_px) || inset} px`);
    summary.push(`Title (slides): align ${material.parts.title.align?.value ?? 'left'}, weight ${material.parts.title.weight.value}, caps ${material.parts.title.caps?.value ? 'yes' : 'no'}, tracking ours (0)`);
    summary.push(`Page number side: right (from the slides)`);
    summary.push(`Not drawn: ${not_drawn.length ? not_drawn.join('; ') : 'none'}`);
  }
  const notes = [...contrastNotesPdf(material), ...softNotes, 'closing: no closing page in the file, so the closing page is the cover\'s frame without its facts and chapter line.', ...slideExtraNotes, ...pictureNotes];
  for (const [hex, share] of leftOut) {
    const f = agg.get(hex)!;
    notes.push(`fill ${hex}: seen once, on page ${f.pages[0]}, ${shareText(share)} of the coloured area (area ${Math.round(f.area * 100) / 100} pt2); left out of the named colours`);
  }
  return { look, pictures, summary: summary.map(cleanTerm), notes: notes.map(cleanTerm), slideCount: numPages };
}

function rightMostSide(line: Run[], W: number): 'left' | 'right' {
  const last = line[line.length - 1];
  return last && last.x > W * 0.5 ? 'right' : 'left';
}
function cleanTerm(s: string): string {
  // Keep the terminal helpers out of this module's import cycle; readTemplate also applies terminalText.
  return s;
}
function contrastNotesPdf(m: MaterialJson): string[] {
  const hexOf = (v: string): string | null => m.colors[v] ? m.colors[v]!.value : v.startsWith('#') ? v : null;
  const lum = (hex: string): number | null => /^#([0-9a-fA-F]{6})/.test(hex) ? luminance(hex) : null;
  const notes: string[] = [];
  for (const kind of KIND_NAMES) {
    for (const part of ['title', 'body', 'footer'] as const) {
      const pair = m.textPairs[kind][part];
      if (pair.from !== 'read' && pair.from !== 'measured') continue;
      const fg = hexOf(pair.color.value), bg = hexOf(pair.ground.value);
      if (!fg || !bg) continue;
      const x = lum(fg), y = lum(bg);
      if (x === null || y === null) continue;
      const ratio = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      const min = part === 'title' && (TITLE_PX[kind] ?? 0) >= 60 ? 3 : 4.5;
      if (ratio + 1e-9 < min) notes.push(`textPairs.${kind}.${part}: ${ratio.toFixed(2)}:1 (${pair.color.value} on ${pair.ground.value}; a ${pair.from} pair; a person decides)`);
    }
  }
  return notes;
}
