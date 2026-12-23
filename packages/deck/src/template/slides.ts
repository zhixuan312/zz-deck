// Slides shown inside a PDF's pages: find the slide-shaped panels, measure each as its own 1440 x 810 page,
// and give the look its slide kinds while the guide's own pages keep the document page.
import { isDarkColour } from './pptx.ts';
import { isWeightValue } from './writers.ts';
import type { Run } from './pdf-measure.ts';
import type { Box, CoverLabelStyle, FrameKind, FrameShape, KindName, MaterialJson, Value } from './types.ts';

export interface PdfRect { hex: string; alpha: number; area: number; box: [number, number, number, number]; page?: number }
export interface SlidePanel { page: number; box: [number, number, number, number]; pw: number; ph: number; ground: string; pageW: number; pageH: number }
export interface SlidePicturePanel { page: number; box: [number, number, number, number]; pw: number; ph: number }

const W = 1440, H = 810;
const round2 = (v: number): number => Math.round(v * 100) / 100;
const inside = (x: number, y: number, b: [number, number, number, number], pad = 1): boolean => x >= b[0] - pad && x <= b[2] + pad && y >= b[1] - pad && y <= b[3] + pad;
export function slideShape(b: [number, number, number, number], pageW: number, pageH: number): boolean {
  const w = b[2] - b[0], h = b[3] - b[1];
  if (w <= 0 || h <= 0) return false;
  const ratio = w / h;
  if (Math.abs(ratio / (16 / 9) - 1) > 0.02 && Math.abs(ratio / (4 / 3) - 1) > 0.02) return false;
  return w >= pageW * 0.12 && h >= pageH * 0.12;
}
export function questionLine(page: number, count: number): string {
  return `theirs/page-${page}.png: ${count} panels in the shape of a slide. If these are their slides, read the file again with --slides ${page}; if not, with --slides none.`;
}

// Every filled panel in the shape of a slide (16:9 or 4:3, within 2%) that holds words is one slide of theirs.
export function findSlidePanels(page: number, rects: PdfRect[], runs: Run[], Wp: number, Hp: number): SlidePanel[] {
  const cands: (SlidePanel & { area: number })[] = [];
  for (const f of rects) {
    if (f.alpha < 0.9) continue;
    const [x0, y0, x1, y1] = f.box;
    const w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) continue;
    if (f.area < w * h * 0.85) continue;
    if (!slideShape(f.box, Wp, Hp)) continue;
    const holds = runs.some((r) => r.page === page && !r.mark && !!r.words && inside(r.x, r.y, f.box, 1));
    if (!holds) continue;
    cands.push({ page, box: [x0, y0, x1, y1], pw: w, ph: h, ground: f.hex, pageW: Wp, pageH: Hp, area: f.area });
  }
  cands.sort((a, b) => b.area - a.area);
  const kept: SlidePanel[] = [];
  for (const c of cands) {
    const contained = kept.some((k) => {
      const ix = Math.max(0, Math.min(c.box[2], k.box[2]) - Math.max(c.box[0], k.box[0]));
      const iy = Math.max(0, Math.min(c.box[3], k.box[3]) - Math.max(c.box[1], k.box[1]));
      return ix * iy >= c.area * 0.9;
    });
    if (!contained) kept.push({ page: c.page, box: c.box, pw: c.pw, ph: c.ph, ground: c.ground, pageW: c.pageW, pageH: c.pageH });
  }
  kept.sort((a, b) => a.box[0] - b.box[0] || b.box[3] - a.box[3] || a.box[1] - b.box[1]);
  return kept;
}

export interface SlidesInput {
  panels: SlidePanel[];
  runs: Run[];
  fills: PdfRect[];
  material: MaterialJson;
  kinds: Record<KindName, FrameKind>;
  base: Record<KindName, FrameKind>;
  refOf: (hex: string) => string;
  guideGroundHex: string;
  guideInkHex: string;
  fillsSorted: { hex: string; alpha: number; area: number; pages: number[]; transform: number[] }[];
}

interface LocalSlide {
  index: number;
  panel: SlidePanel;
  runs: Run[];
  fills: { hex: string; alpha: number; area: number; box: [number, number, number, number] }[];
  kind: KindName;
  logo: Box | null;
}

function clusterShapes(slide: LocalSlide): { box: [number, number, number, number]; count: number; fills: { hex: string; box: [number, number, number, number] }[] }[] {
  const { pw, ph } = slide.panel;
  const small = slide.fills.filter((f) => {
    const [x0, y0, x1, y1] = f.box;
    return f.alpha >= 0.9 && x1 > x0 && y1 > y0 && (x1 - x0) * (y1 - y0) >= f.area * 0.85 && x1 - x0 <= 0.25 * pw && y1 - y0 <= 0.25 * ph;
  });
  const parent = small.map((_, i) => i);
  const find = (i: number): number => parent[i] === i ? i : (parent[i] = find(parent[i]!));
  for (let i = 0; i < small.length; i++) for (let j = i + 1; j < small.length; j++) {
    const a = small[i]!.box, b = small[j]!.box, t = 0.3;
    if (a[0] <= b[2] + t && a[2] >= b[0] - t && a[1] <= b[3] + t && a[3] >= b[1] - t) { const ra = find(i), rb = find(j); if (ra !== rb) parent[ra] = rb; }
  }
  const groups = new Map<number, typeof small>();
  small.forEach((f, i) => { const r = find(i); const l = groups.get(r) ?? []; l.push(f); groups.set(r, l); });
  return [...groups.values()].map((g) => {
    const box: [number, number, number, number] = [Math.min(...g.map((f) => f.box[0])), Math.min(...g.map((f) => f.box[1])), Math.max(...g.map((f) => f.box[2])), Math.max(...g.map((f) => f.box[3]))];
    return { box, count: g.length, fills: g.map((f) => ({ hex: f.hex, box: f.box })) };
  });
}

function wordmarkBox(slide: LocalSlide, cluster: [number, number, number, number]): [number, number, number, number] {
  const [x0, y0, x1, y1] = cluster, h = y1 - y0;
  const near = slide.runs.filter((r) => {
    if (!r.words || !/\p{L}/u.test(r.words)) return false;
    if (r.y < y0 - h * 0.35 || r.y > y1 + h * 0.35) return false;
    return r.x >= x1 - h * 0.2 && r.x <= x1 + 4 * h;
  }).sort((a, b) => a.x - b.x);
  let right = x1;
  for (const r of near) {
    if (r.x - right > 1.6 * h) break;
    right = Math.max(right, r.x + r.width);
  }
  return [x0, y0, right, y1];
}

function canvasBox(box: [number, number, number, number], p: SlidePanel): Box {
  const [x0, y0, x1, y1] = box;
  return [round2(x0 / p.pw * W), round2((p.ph - y1) / p.ph * H), round2((x1 - x0) / p.pw * W), round2((y1 - y0) / p.ph * H)];
}
function runCanvas(r: Run, p: SlidePanel): { left: number; right: number; top: number; bottom: number; baseline: number; size: number } {
  const sx = W / p.pw, sy = H / p.ph;
  const left = r.x * sx, right = (r.x + r.width) * sx, baseline = (p.ph - r.y) * sy, size = r.size * sy;
  return { left, right, top: baseline - size, bottom: baseline, baseline, size };
}
function median(values: number[]): number { const s = [...values].sort((a, b) => a - b), m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; }
function nearest8(v: number): number { return Math.max(56, Math.min(144, Math.round(v / 8) * 8)); }

// The slides' own ground for the soft roles, text pairs and rule colours.
export function slideGroundHex(panels: SlidePanel[]): string | null {
  if (!panels.length) return null;
  const counts = new Map<string, number>();
  for (const p of panels) counts.set(p.ground, (counts.get(p.ground) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export function measureSlideLook(input: SlidesInput): { kinds: Record<KindName, FrameKind>; summary: string[]; panels: { page: number; box: [number, number, number, number]; kind: KindName; page_pt: [number, number] }[] } {
  const { panels, runs, fills, material, base, refOf } = input;
  const stackRole = (family: string | undefined): string => {
    if (!family) return 'sans';
    const f = material.faces.find((x) => x.family.value === family || x.standsFor?.value === family);
    if (f?.class?.value === 'mono') return 'mono';
    const disp = material.stacks.display?.value ?? '';
    if (disp.includes(family) || (f && (disp.includes(f.family.value) || (f.standsFor && disp.includes(f.standsFor.value))))) return 'display';
    return 'sans';
  };
  const slides: LocalSlide[] = panels.map((p, i) => {
    const pr = runs.filter((r) => r.page === p.page && !r.mark && !r.garbled && r.words && inside(r.x, r.y, p.box, 1)).map((r) => ({ ...r, page: i + 1, x: r.x - p.box[0], y: r.y - p.box[1] }));
    const pf = fills.filter((f) => f.page === p.page && f.alpha >= 0.9).map((f) => ({
      hex: f.hex, alpha: f.alpha, area: f.area,
      box: [f.box[0] - p.box[0], f.box[1] - p.box[1], f.box[2] - p.box[0], f.box[3] - p.box[1]] as [number, number, number, number],
    })).filter((f) => {
      const [x0, y0, x1, y1] = f.box;
      return x0 >= -1 && y0 >= -1 && x1 <= p.pw + 1 && y1 <= p.ph + 1 && !(Math.abs(x0) <= 1 && Math.abs(y0) <= 1 && Math.abs(x1 - p.pw) <= 1 && Math.abs(y1 - p.ph) <= 1 && f.hex === p.ground);
    });
    return { index: i, panel: p, runs: pr, fills: pf, kind: 'content' as KindName, logo: null };
  });

  // Edge shapes and rules of a slide, measured in its own coordinates.
  const edgeShapesOf = (sl: LocalSlide): { raw: [number, number, number, number]; hex: string; kind: 'edge' | 'rule' }[] => {
    const p = sl.panel, out: { raw: [number, number, number, number]; hex: string; kind: 'edge' | 'rule' }[] = [];
    for (const f of sl.fills) {
      const [x0, y0, x1, y1] = f.box, w = x1 - x0, h = y1 - y0;
      if (w <= 0 || h <= 0 || f.area < w * h * 0.85) continue;
      if (f.hex === p.ground) continue;
      const eps = 0.75;
      const touchL = x0 <= eps, touchR = x1 >= p.pw - eps, touchB = y0 <= eps, touchT = y1 >= p.ph - eps;
      const edge = ((touchL || touchR) && h >= p.ph * 0.6) || ((touchB || touchT) && w >= p.pw * 0.6);
      const cw = w / p.pw * W, ch = h / p.ph * H;
      const rule = Math.min(cw, ch) <= 4 + 1e-6 && Math.max(cw, ch) >= W * 0.4;
      if (!edge && !rule) continue;
      out.push({ raw: [x0, y0, x1, y1], hex: f.hex, kind: edge ? 'edge' : 'rule' });
    }
    return out;
  };

  // Which slide is the cover: an edge shape or a logo place the others do not share, else the largest title.
  const clustersOf = slides.map((sl) => clusterShapes(sl));
  const edgeSig = (sl: LocalSlide): string[] => edgeShapesOf(sl).map((s) => `${s.kind}|${s.hex}|${Math.round((s.raw[0] + s.raw[2]) / 2 / sl.panel.pw * W / 8)}|${Math.round((s.raw[1] + s.raw[3]) / 2 / sl.panel.ph * H / 8)}`);
  const clusterSig = (sl: LocalSlide, c: { box: [number, number, number, number] }): string => {
    const b = canvasBox(c.box, sl.panel);
    return `${Math.round((b[0] + b[2] / 2) / 16)}|${Math.round((b[1] + b[3] / 2) / 16)}`;
  };
  const titleSizeOf = (sl: LocalSlide): number => sl.runs.reduce((m, r) => Math.max(m, r.size), 0);
  const maxTitle = Math.max(...slides.map(titleSizeOf));
  const edgeSets = slides.map(edgeSig);
  const clusterSets = slides.map((sl, i) => new Set((clustersOf[i] ?? []).map((c) => clusterSig(sl, c))));
  let coverIdx = -1;
  for (let i = 0; i < slides.length; i++) {
    const uniqueEdge = edgeSets[i]!.some((s) => edgeSets.every((e, j) => j === i || !e.includes(s)));
    const uniqueLogo = [...clusterSets[i]!].some((s) => clusterSets.every((e, j) => j === i || !e.has(s))) && clusterSets[i]!.size > 0;
    if (uniqueEdge || (uniqueLogo && slides.length > 1)) { coverIdx = i; break; }
  }
  if (coverIdx < 0) {
    // The one with the largest title when none stands out; on a tie, the first.
    coverIdx = slides.findIndex((sl) => Math.abs(titleSizeOf(sl) - maxTitle) < 0.01);
    if (coverIdx < 0) coverIdx = 0;
  }
  slides.forEach((sl, i) => { sl.kind = i === coverIdx ? 'cover' : 'content'; });
  const coverSlide = slides[coverIdx]!;
  const contentSlides = slides.filter((s) => s.kind === 'content');

  // The logo place: the group of small filled shapes in the same place on the content panels; its own place on the cover.
  const logoMatch = (a: Box, b: Box): boolean => Math.abs((a[0] + a[2] / 2) - (b[0] + b[2] / 2)) <= 24 && Math.abs((a[1] + a[3] / 2) - (b[1] + b[3] / 2)) <= 24 && Math.abs(a[2] - b[2]) <= Math.max(12, a[2] * 0.5) && Math.abs(a[3] - b[3]) <= Math.max(12, a[3] * 0.5);
  let contentLogo: Box | null = null, contentLogoCount = 0;
  if (contentSlides.length) {
    const firstClusters = clustersOf[contentSlides[0]!.index] ?? [];
    let best: { score: number; count: number; box: Box } | null = null;
    for (const c of firstClusters) {
      const cb = canvasBox(c.box, contentSlides[0]!.panel);
      let hits = 0; const boxes: Box[] = [];
      for (const sl of contentSlides) {
        const cs = clustersOf[sl.index] ?? [];
        const m = cs.map((x) => ({ x, b: canvasBox(x.box, sl.panel) })).find((q) => q.x.count === c.count && logoMatch(cb, q.b));
        if (m) { hits++; boxes.push(m.b); }
      }
      const score = hits * 10 + c.count;
      if (!best || score > best.score || (score === best.score && c.count > best.count)) best = { score, count: c.count, box: boxes[0] ?? cb };
      if (hits === contentSlides.length || contentSlides.length === 1) {
        // extend to the wordmark on each matching panel, then average
        const ext: Box[] = [];
        for (const sl of contentSlides) {
          const cs = clustersOf[sl.index] ?? [];
          const m = cs.find((x) => x.count === c.count && logoMatch(cb, canvasBox(x.box, sl.panel)));
          if (m) ext.push(canvasBox(wordmarkBox(sl, m.box), sl.panel));
        }
        const avg: Box = [median(ext.map((b) => b[0])), median(ext.map((b) => b[1])), median(ext.map((b) => b[2])), median(ext.map((b) => b[3]))];
        if (!contentLogo || hits > (best?.score ?? 0) / 10) { contentLogo = avg; contentLogoCount = c.count; }
      }
    }
  }
  let coverLogo: Box | null = null;
  if (contentLogo || !contentSlides.length) {
    const cs = clustersOf[coverSlide.index] ?? [];
    const pick = (contentLogo ? cs.find((c) => c.count === contentLogoCount) : undefined) ?? [...cs].sort((a, b) => b.count - a.count || (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]) - (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]))[0];
    if (pick) coverLogo = canvasBox(wordmarkBox(coverSlide, pick.box), coverSlide.panel);
  }
  if (contentLogo || coverLogo) for (const sl of slides) sl.logo = sl.kind === 'cover' ? coverLogo : contentLogo;

  // Runs of a slide that are not the logo (mark and wordmark), footer words or page number.
  const inLogo = (sl: LocalSlide, r: Run): boolean => {
    if (!sl.logo) return false;
    const p = sl.panel, b = sl.logo;
    const rx = r.x / p.pw * W, ry = (p.ph - r.y) / p.ph * H;
    return rx >= b[0] - 6 && rx <= b[0] + b[2] + 6 && ry >= b[1] - 6 && ry <= b[1] + b[3] + 12;
  };
  // Footer words: the repeated line at the bottom of every slide.
  const normOf = (s: string): string => s.replace(/\d/g, '#').replace(/\s+/g, ' ').trim();
  interface Rep { x: number; y: number; runs: Run[]; pages: Set<number> }
  const clusters: Rep[] = [];
  for (const sl of slides) for (const r of sl.runs) {
    if (!r.words || inLogo(sl, r)) continue;
    const n = normOf(r.words);
    const hit = clusters.find((c) => Math.abs(c.x - r.x) < 8 && Math.abs(c.y - r.y) < 3 && normOf(c.runs[0]!.words!) === n);
    if (hit) { hit.runs.push(r); hit.pages.add(sl.index); } else clusters.push({ x: r.x, y: r.y, runs: [r], pages: new Set([sl.index]) });
  }
  const allPages = clusters.filter((c) => c.pages.size === slides.length);
  const band = (list: typeof clusters): Run[] => {
    if (!list.length) return [];
    const low = Math.min(...list.map((c) => c.y));
    return list.filter((c) => Math.abs(c.y - low) <= 2).flatMap((c) => c.runs);
  };
  const footerRuns = band(allPages.length ? allPages : clusters.filter((c) => c.pages.size * 2 > slides.length));
  const lineText = (list: Run[]): string => {
    let s = '';
    for (const r of [...list].sort((a, b) => a.x - b.x)) { const w = (r.words ?? '').trim(); if (!w) continue; if (s && !s.endsWith(' ') && !r.words!.startsWith(' ')) s += ' '; s += w; }
    return s.replace(/\s+/g, ' ').trim();
  };
  const footerOnSlide = (sl: LocalSlide): Run[] => footerRuns.filter((r) => r.page === sl.index + 1);
  const footerAll = slides.flatMap((sl) => footerOnSlide(sl));
  const footerText = lineText(footerOnSlide(slides.find((s) => s.kind === 'cover') ?? slides[0]!) ?? []);

  // Page numbers: short digit runs at the foot of a slide, outside the logo and footer line.
  const pageRunsOf = (sl: LocalSlide): Run[] => sl.runs.filter((r) => {
    const w = (r.words ?? '').trim();
    if (!/^\d{1,3}$/.test(w)) return false;
    if (inLogo(sl, r)) return false;
    if (footerRuns.some((f) => Math.abs(f.x - r.x) < 0.5 && Math.abs(f.y - r.y) < 0.5 && f.words === r.words)) return false;
    return r.y <= sl.panel.ph * 0.25;
  });
  const pageBoxOf = (sl: LocalSlide): { box: Box; color: string | null; weight: number; face: string } | null => {
    const rs = pageRunsOf(sl); if (!rs.length) return null;
    const c = rs.map((r) => runCanvas(r, sl.panel));
    const left = Math.min(...c.map((x) => x.left)), right = Math.max(...c.map((x) => x.right));
    const bottom = Math.max(...c.map((x) => x.bottom));
    const color = rs.find((r) => r.colour)?.colour ?? null;
    const pRun = rs.find((r) => r.face) ?? null;
    const weight = pRun?.face?.weight;
    return { box: [round2(left), round2(bottom - 12), round2(Math.max(16, right - left)), 24], color, weight: weight && isWeightValue(weight) ? Number(weight) : 400, face: stackRole(pRun?.face?.family) };
  };

  // Title runs and label above the title of a slide.
  const titleOf = (sl: LocalSlide): { runs: Run[]; size: number; top: number; bottom: number; left: number; right: number; face: Run['face']; colour: string | null; align: 'left' | 'center'; caps: boolean } | null => {
    const pool = sl.runs.filter((r) => !inLogo(sl, r) && !footerRuns.some((f) => Math.abs(f.x - r.x) < 0.6 && Math.abs(f.y - r.y) < 0.6 && f.page === r.page) && !pageRunsOf(sl).some((f) => Math.abs(f.x - r.x) < 0.5 && Math.abs(f.y - r.y) < 0.5 && f.words === r.words));
    if (!pool.length) return null;
    const size = Math.max(...pool.map((r) => r.size));
    const tier = pool.filter((r) => r.size >= size - 0.6);
    const cs = tier.map((r) => ({ r, c: runCanvas(r, sl.panel) }));
    const left = Math.min(...cs.map((x) => x.c.left)), right = Math.max(...cs.map((x) => x.c.right));
    const top = Math.min(...cs.map((x) => x.c.top)), bottom = Math.max(...cs.map((x) => x.c.bottom));
    const tierLeft = Math.min(...tier.map((r) => r.x));
    const leftStarts = tier.filter((r) => Math.abs(r.x - tierLeft) <= 3).length;
    const letters = tier.map((r) => (r.words ?? '').replace(/[^\p{L}]/gu, '')).join('');
    const colour = tier.find((r) => r.colour)?.colour ?? null;
    return { runs: tier, size, top, bottom, left, right, face: tier.find((r) => r.face)?.face ?? null, colour, align: leftStarts === tier.length ? 'left' : 'center', caps: letters.length > 0 && letters === letters.toUpperCase() && letters !== letters.toLowerCase() };
  };
  const labelAboveOf = (sl: LocalSlide, title: NonNullable<ReturnType<typeof titleOf>>): CoverLabelStyle | undefined => {
    const maxTitleY = Math.max(...title.runs.map((r) => r.y));
    const pool = sl.runs.filter((r) => !inLogo(sl, r) && r.face && r.words && !footerRuns.some((f) => Math.abs(f.x - r.x) < 0.6 && Math.abs(f.y - r.y) < 0.6 && f.page === r.page) && r.size < title.size * 0.6 && r.y > maxTitleY + title.size * 0.15);
    if (!pool.length) return undefined;
    const groups: { y: number; size: number; runs: Run[] }[] = [];
    for (const r of [...pool].sort((a, b) => b.y - a.y || a.x - b.x)) {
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
    const pick = scored[0]; if (!pick) return undefined;
    const track = Math.max(0, pick.tracking);
    const em = Number(track.toFixed(3));
    const lface = pick.g.runs.find((r) => r.face)?.face ?? null;
    return {
      color: { value: refOf(pick.colour!), from: 'measured', measure: { hex: pick.colour!, page: sl.panel.page, panel: sl.index + 1 } },
      caps: { value: pick.caps, from: 'measured', measure: { letters: pick.letters, panel: sl.index + 1 } },
      tracking: { value: `${em}em`, from: 'measured', measure: { em, size_pt: round2(pick.g.size), runs: pick.g.runs.length, page: sl.panel.page } },
      face: { value: stackRole(lface?.family), from: 'measured', measure: { face: lface?.family ?? '', page: sl.panel.page, panel: sl.index + 1 } },
    };
  };

  const coverTitle = titleOf(coverSlide);
  const contentTitles = contentSlides.map((sl) => ({ sl, t: titleOf(sl) })).filter((x) => x.t);
  const titleForKind = (kind: KindName) => kind === 'cover' ? coverTitle : contentTitles[0]?.t ?? null;

  // Measured margin from the slides' own text runs (footer, page number and logo left out).
  const marginOf = (sl: LocalSlide): { left: number; right: number; w: number } | null => {
    const pool = sl.runs.filter((r) => !inLogo(sl, r) && !footerRuns.some((f) => Math.abs(f.x - r.x) < 0.6 && Math.abs(f.y - r.y) < 0.6 && f.page === r.page) && !pageRunsOf(sl).some((f) => Math.abs(f.x - r.x) < 0.5 && Math.abs(f.y - r.y) < 0.5 && f.words === r.words));
    if (!pool.length) return null;
    const left = Math.max(0, Math.min(...pool.map((r) => r.x)));
    const right = Math.min(sl.panel.pw, Math.max(...pool.map((r) => r.x + r.width)));
    return { left, right, w: sl.panel.pw };
  };
  const contentMargins = contentSlides.map(marginOf).filter((x): x is NonNullable<typeof x> => !!x);
  const medianLeft = contentMargins.length ? median(contentMargins.map((m) => m.left / m.w)) : 0.055;
  const medianRight = contentMargins.length ? median(contentMargins.map((m) => (m.w - m.right) / m.w)) : medianLeft;
  const marginRatio = Math.min(medianLeft, medianRight);
  const inset = nearest8(marginRatio * W);
  const marginMeasure = { margin_left: medianLeft, margin_right: medianRight, margin_used: marginRatio, page_width_pt: panels[0]?.pw ?? 0, page_height_pt: panels[0]?.ph ?? 0, inset_px: inset, source: 'slide panels' };

  const refGround = (hex: string, measureExtra: Record<string, number | string>, page: number): Value<string> => ({ value: refOf(hex), from: 'measured', measure: { hex, page, ...measureExtra } });

  // Shapes of a slide kind: the shapes common to the content panels; the cover's own on the cover.
  const shapeOf = (sl: LocalSlide, sh: { raw: [number, number, number, number]; hex: string; kind: 'edge' | 'rule' }): FrameShape => ({
    rect: {
      box: canvasBox(sh.raw, sl.panel), from: 'measured',
      measure: { kind: sh.kind, page: sl.panel.page, panel: sl.index + 1, page_pt: sh.raw.map(round2).join(' '), page_width_pt: round2(sl.panel.pw), page_height_pt: round2(sl.panel.ph) },
    },
    fill: { value: refOf(sh.hex), from: 'measured' },
  });
  const shapeKey = (s: FrameShape): string => { const b = s.rect.box; return `${s.rect.measure?.kind}|${s.fill.value}|${Math.round(b[0] / 4)}|${Math.round(b[1] / 4)}|${Math.round(b[2] / 4)}|${Math.round(b[3] / 4)}`; };
  const coverShapes = edgeShapesOf(coverSlide).map((s) => shapeOf(coverSlide, s));
  let contentShapes: FrameShape[] = [];
  if (contentSlides.length) {
    const lists = contentSlides.map((sl) => edgeShapesOf(sl).map((s) => shapeOf(sl, s)));
    contentShapes = lists[0]!.filter((s) => { const k = shapeKey(s); return lists.every((l) => l.some((x) => shapeKey(x) === k)); });
  }

  // Build the kinds from the slides.
  const kinds = JSON.parse(JSON.stringify(base)) as Record<KindName, FrameKind>;
  const coverGroundHex = coverSlide.panel.ground;
  const contentGroundHex = slideGroundHex(contentSlides.map((s) => s.panel)) ?? coverGroundHex;
  const labelText = footerText || base.content.label.text.value;
  const labelAlign: 'left' | 'center' | 'right' = (() => {
    if (!footerAll.length) return 'left';
    const minX = Math.min(...footerAll.map((r) => r.x / (slides[0]?.panel.pw ?? 1)));
    const maxX = Math.max(...footerAll.map((r) => (r.x + r.width) / (slides[0]?.panel.pw ?? 1)));
    if (minX <= 0.12) return 'left';
    if (maxX >= 0.88 && minX >= 0.4) return 'right';
    return 'center';
  })();
  const footerAlignMeasured = { value: labelAlign, from: 'measured' as const, measure: { pages: [...new Set(footerAll.map((r) => r.page))].join(',') } };
  const titleAlignFor = (kind: KindName): { value: 'left' | 'center'; from: 'measured'; measure: Record<string, number | string> } => {
    const t = titleForKind(kind);
    return { value: t?.align ?? 'left', from: 'measured', measure: { largest_size_pt: t ? round2(t.size / (H / (panels[0]?.ph ?? 1))) : 0, lines: t?.runs.length ?? 0, source: 'slide panels' } };
  };
  const titleColourOf = (t: NonNullable<ReturnType<typeof titleOf>> | null, ground: string): string => {
    if (!t) return '';
    const counts = new Map<string, number>();
    for (const r of t.runs) if (r.colour && r.colour.toUpperCase() !== ground.toUpperCase()) counts.set(r.colour, (counts.get(r.colour) ?? 0) + Math.max(1, r.width));
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? t.colour ?? '';
  };
  const bodyColourOf = (sls: LocalSlide[], ground: string): string => {
    const counts = new Map<string, number>();
    for (const sl of sls) for (const r of sl.runs) {
      if (!r.colour || inLogo(sl, r) || footerRuns.some((f) => Math.abs(f.x - r.x) < 0.6 && Math.abs(f.y - r.y) < 0.6 && f.page === r.page)) continue;
      if (r.colour.toUpperCase() === ground.toUpperCase()) continue;
      const w = (r.words ?? '').trim();
      if (!w) continue;
      counts.set(r.colour, (counts.get(r.colour) ?? 0) + Math.max(1, r.words!.length));
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  };
  const footerColourOf = (sls: LocalSlide[]): string => {
    const rs = sls.flatMap((sl) => footerOnSlide(sl));
    return rs.find((r) => r.colour)?.colour ?? '';
  };
  const bodyColourCover = bodyColourOf([coverSlide], coverGroundHex);
  // The cover's line under the title: runs below the title that are not the footer or the label above it.
  const coverSubColour = (() => {
    if (!coverTitle) return '';
    const maxTitleBottom = Math.max(...coverTitle.runs.map((r) => r.y));
    const counts = new Map<string, number>();
    for (const r of coverSlide.runs) {
      if (!r.colour || inLogo(coverSlide, r)) continue;
      if (footerRuns.some((f) => Math.abs(f.x - r.x) < 0.6 && Math.abs(f.y - r.y) < 0.6 && f.page === r.page)) continue;
      if (r.y >= maxTitleBottom - 0.5 || r.size >= coverTitle.size * 0.6) continue;
      counts.set(r.colour, (counts.get(r.colour) ?? 0) + Math.max(1, r.width));
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  })();

  const setKind = (kindName: KindName, groundHex: string, shapeList: FrameShape[], logo: Box | null, title: ReturnType<typeof titleOf>, sourceRuns: LocalSlide[], extraLabelAbove?: CoverLabelStyle) => {
    const k = kinds[kindName];
    const p0 = sourceRuns[0]?.panel;
    const measureExtra = { panels: sourceRuns.map((sl) => sl.index + 1).join(','), panel_count: sourceRuns.length, share: 1, ...(p0 ? { panel_box: p0.box.map(round2).join(' '), panel_pt: `${round2(p0.pw)} x ${round2(p0.ph)}` } : {}) };
    k.ground = refGround(groundHex, measureExtra, sourceRuns[0]?.panel.page ?? coverSlide.panel.page);
    k.dark = { value: isDarkColour(groundHex), from: 'measured' };
    const bodyBox: Box = [inset, base[kindName].body.box[1], W - 2 * inset, base[kindName].body.box[3]];
    const frameLeft = bodyBox[0], frameRight = frameLeft + bodyBox[2];
    const tt = title;
    const titleTop = tt ? Math.max(0, Math.min(H - 64, Math.round(tt.top - 4))) : base[kindName].title.box[1];
    const titleH = tt ? Math.max(40, Math.round(tt.bottom - tt.top + 8)) : base[kindName].title.box[3];
    k.title = {
      box: [frameLeft, titleTop, bodyBox[2], titleH], from: 'measured',
      align: titleAlignFor(kindName),
      ...(kindName === 'cover' || kindName === 'dark' || kindName === 'closing' ? { anchor: { value: 'top' as const, from: 'measured' as const } } : {}),
    };
    k.body = { box: bodyBox, from: 'measured', measure: marginMeasure };
    k.logos = logo ? [{ box: logo, from: 'measured', measure: { kind: 'slide mark group', panel: sourceRuns[0] ? (slides.find((s) => s.kind === kindName)?.index ?? 0) + 1 : 1 } }] : [];
    const labelBox: Box = [frameLeft, base[kindName].label.box[1], Math.min(base[kindName].label.box[2], bodyBox[2]), base[kindName].label.box[3]];
    k.label = { box: labelBox, text: { value: labelText, from: labelText ? 'measured' : 'ours' }, from: 'ours', align: footerAlignMeasured };
    const pr = sourceRuns.map(pageBoxOf).find((x) => x);
    const pageW = pr ? Math.max(16, pr.box[2]) : base[kindName].page.box[2];
    k.page = {
      box: pr ? [pr.box[0], pr.box[1], pageW, 24] : [frameRight - base[kindName].page.box[2], base[kindName].page.box[1], base[kindName].page.box[2], base[kindName].page.box[3]],
      from: 'measured', measure: { side: 'right', page: sourceRuns[0]?.panel.page ?? coverSlide.panel.page, source: 'slide panels' },
    };
    if (pr && pr.color) {
      k.pageStyle = {
        color: { value: refOf(pr.color), from: 'measured', measure: { hex: pr.color } },
        align: { value: 'right', from: 'measured', measure: { source: 'slide page number' } },
        weight: { value: pr.weight, from: 'measured', measure: { weight: pr.weight } },
        face: { value: pr.face, from: 'measured', measure: { face: pr.face, source: 'slide page number' } },
      };
    } else delete k.pageStyle;
    const labelOverlaps = !(k.page.box[0] >= labelBox[0] + labelBox[2] || k.page.box[0] + k.page.box[2] <= labelBox[0]);
    let sourceBox: Box = [frameLeft, base[kindName].source.box[1], bodyBox[2], base[kindName].source.box[3]];
    if (labelText && labelOverlaps) {
      const above: Box = [bodyBox[0], Math.max(bodyBox[1] + bodyBox[3] + 4, labelBox[1] - 28), bodyBox[2], 24];
      sourceBox = above[1] + above[3] <= labelBox[1] ? above : [bodyBox[0], labelBox[1], Math.max(80, labelBox[0] - bodyBox[0] - 16), labelBox[3]];
    }
    k.source = { box: sourceBox, from: 'ours' };
    k.shapes = JSON.parse(JSON.stringify(shapeList)) as FrameShape[];
    k.pictures = [];
    delete k.fixed;
    delete k.number;
    delete k.panel;
    if (extraLabelAbove) {
      k.labelAbove = JSON.parse(JSON.stringify(extraLabelAbove)) as CoverLabelStyle;
      if (kindName === 'cover') k.fixed = [{ box: { box: [0, 0, 1, 1], from: 'read' }, text: { value: '', from: 'ours' }, color: JSON.parse(JSON.stringify(extraLabelAbove.color)) as Value<string> }];
    } else delete k.labelAbove;
  };

  const coverLabelAbove = coverTitle ? labelAboveOf(coverSlide, coverTitle) : undefined;
  setKind('cover', coverGroundHex, coverShapes, coverLogo, coverTitle, [coverSlide], coverLabelAbove);
  const contentRep = contentSlides.length ? contentSlides : [coverSlide];
  const contentLabelAbove = contentTitles[0]?.t ? labelAboveOf(contentTitles[0].sl, contentTitles[0].t) : undefined;
  setKind('content', contentGroundHex, contentShapes, contentLogo, contentTitles[0]?.t ?? null, contentRep, contentLabelAbove);
  // section, dark and closing follow the rules that already exist, from these slides.
  setKind('section', contentGroundHex, contentShapes, contentLogo, contentTitles[0]?.t ?? null, contentRep);
  setKind('dark', contentGroundHex, contentShapes, contentLogo, contentTitles[0]?.t ?? null, contentRep);
  setKind('closing', coverGroundHex, coverShapes, coverLogo, coverTitle, [coverSlide]);
  // The closing page is the cover's frame without its facts and label above the title, as the derived closing rule says.
  const closing = kinds.closing;
  delete closing.labelAbove; delete closing.fixed; delete closing.panel;

  // A chart mark drawn once in a colour other than the rest of its marks is their chosen mark (measured).
  {
    let found: { hex: string; slide: LocalSlide } | null = null;
    for (const sl of slides) {
      if (sl.kind === 'cover' && slides.length > 1) continue;
      const bars = sl.fills.filter((f) => {
        const [x0, y0, x1, y1] = f.box, w = x1 - x0, h = y1 - y0;
        return f.alpha >= 0.9 && w >= 4 && h >= 2 && w <= 0.2 * sl.panel.pw && h <= 0.7 * sl.panel.ph && f.area >= 0.85 * w * h && f.hex !== sl.panel.ground;
      });
      const groups: { f: typeof bars[number] }[][] = [];
      for (const f of bars) {
        const g = groups.find((x) => Math.abs(x[0]!.f.box[1] - f.box[1]) <= 0.8 && Math.abs((x[0]!.f.box[2] - x[0]!.f.box[0]) - (f.box[2] - f.box[0])) <= 1.5);
        if (g) g.push({ f }); else groups.push([{ f }]);
      }
      for (const g of groups) {
        if (g.length < 3) continue;
        const counts = new Map<string, number>();
        for (const q of g) counts.set(q.f.hex, (counts.get(q.f.hex) ?? 0) + 1);
        const single = [...counts.entries()].filter(([, c]) => c === 1);
        const multi = [...counts.entries()].filter(([, c]) => c >= 2);
        if (single.length === 1 && multi.length === 1) { found = { hex: single[0]![0], slide: sl }; break; }
      }
      if (found) break;
    }
    if (found) material.parts.figureMain = { color: { value: refOf(found.hex), from: 'measured', measure: { hex: found.hex, page: found.slide.panel.page, panel: found.slide.index + 1, kind: 'chart mark' } } };
  }
  // The large number: when a page draws a number much larger than its body text, its colour is the emphasis colour.
  {
    let found: { hex: string; slide: LocalSlide; size: number; body: number; text: string } | null = null;
    const isNumber = (s: string): boolean => /^[\s\u2212\u2013\-+]?(?:[$\u20ac\u00a3\u00a5]\s*)?\d[\d.,\s]*\s*(?:%|\u2030|\u00d7|x|X)?$/.test(s.trim());
    for (const sl of slides) {
      if (sl.kind === 'cover' && slides.length > 1) continue;
      const pool = sl.runs.filter((r) => !inLogo(sl, r) && r.words && r.face && r.alpha >= 0.9 && !footerRuns.some((f) => Math.abs(f.x - r.x) < 0.6 && Math.abs(f.y - r.y) < 0.6 && f.page === r.page) && !pageRunsOf(sl).some((f) => Math.abs(f.x - r.x) < 0.5 && Math.abs(f.y - r.y) < 0.5 && f.words === r.words));
      if (!pool.length) continue;
      const sizes = pool.map((r) => r.size).sort((a, b) => a - b);
      const body = sizes[Math.floor(sizes.length / 2)] ?? sizes[0]!;
      const bigs = pool.filter((r) => r.colour && r.size >= Math.max(body * 1.8, body + 2) && /\d/.test(r.words ?? ''))
        .sort((a, b) => a.y - b.y || a.x - b.x);
      const groups: { runs: Run[]; size: number; y: number; colour: string }[] = [];
      for (const r of bigs) {
        const g = groups.find((x) => Math.abs(x.y - r.y) <= 2 && Math.abs(x.size - r.size) <= 0.6 && x.colour === r.colour);
        if (g) g.runs.push(r); else groups.push({ runs: [r], size: r.size, y: r.y, colour: r.colour! });
      }
      for (const g of groups) {
        const text = g.runs.sort((a, b) => a.x - b.x).map((r) => r.words ?? '').join(' ').replace(/\s+/g, ' ').trim();
        if (!isNumber(text)) continue;
        if (!found || g.size > found.size) found = { hex: g.colour, slide: sl, size: g.size, body, text };
      }
    }
    if (found) {
      material.parts.emphasis = {
        color: {
          value: refOf(found.hex), from: 'measured',
          measure: { hex: found.hex, page: found.slide.panel.page, panel: found.slide.index + 1, kind: 'large number', size_pt: round2(found.size), body_pt: round2(found.body), text: found.text.slice(0, 24) },
        },
      };
    }
  }
  // Parts and text pairs from the slides.
  const titleFace = titleForKind('content')?.face ?? coverTitle?.face ?? null;
  const titleWeightNum = titleFace && isWeightValue(titleFace.weight) ? Number(titleFace.weight) : 400;
  const contentTitleColour = titleColourOf(titleForKind('content'), contentGroundHex);
  const coverTitleColour = titleColourOf(coverTitle, coverGroundHex);
  const contentBodyColour = bodyColourOf(contentRep, contentGroundHex);
  const coverBodyColour = coverSubColour || bodyColourCover;
  const contentFooterColour = footerColourOf(contentRep);
  const coverFooterColour = footerColourOf([coverSlide]);
  material.parts.title = {
    color: { value: refOf(contentTitleColour || material.colors.ink.value), from: 'measured', measure: { hex: contentTitleColour, source: 'slide panels' } },
    face: { value: 'display', from: 'measured', measure: { face: titleFace?.family ?? '(none)', source: 'slide panels' } },
    weight: { value: titleWeightNum, from: 'measured', measure: { face: titleFace?.family ?? '(none)', weight: titleWeightNum, source: 'slide panels' } },
    align: titleAlignFor('content'),
    caps: { value: Boolean(titleForKind('content')?.caps), from: 'measured', measure: { source: 'slide panels' } },
    tracking: { value: '0', from: 'ours' },
  };
  const labelRun = footerAll.find((r) => r.face) ?? null;
  material.parts.label = {
    color: { value: refOf(contentFooterColour || material.colors.quiet.value), from: 'measured', measure: { hex: contentFooterColour, source: 'slide panels' } },
    face: { value: labelRun?.face && material.faces.some((f) => f.family.value === labelRun.face!.family || f.standsFor?.value === labelRun.face!.family) ? (labelRun.face.fontClass === 'mono' ? 'mono' : 'sans') : material.parts.label.face.value, from: 'measured', measure: { face: labelRun?.face?.family ?? '', source: 'slide panels' } },
    weight: { value: labelRun?.face && isWeightValue(labelRun.face.weight) ? Number(labelRun.face.weight) : 400, from: 'measured', measure: { source: 'slide panels' } },
  };
  const pair = (colorHex: string, groundHex: string, role: string, page: number, panelsUsed: string): { color: Value<string>; ground: Value<string>; from: 'measured' } => {
    return {
      color: { value: colorHex ? refOf(colorHex) : material.colors.ink.value, from: 'measured', measure: { hex: colorHex, role, source: 'slide panels' } },
      ground: { value: refOf(groundHex), from: 'measured', measure: { hex: groundHex, panels: panelsUsed, page } },
      from: 'measured',
    };
  };
  const contentPages = contentRep.map((s) => s.index + 1).join(',');
  material.textPairs = {
    content: { title: pair(contentTitleColour, contentGroundHex, 'title', contentRep[0]!.panel.page, contentPages), body: pair(contentBodyColour, contentGroundHex, 'body', contentRep[0]!.panel.page, contentPages), footer: pair(contentFooterColour, contentGroundHex, 'footer', contentRep[0]!.panel.page, contentPages) },
    cover: { title: pair(coverTitleColour, coverGroundHex, 'title', coverSlide.panel.page, String(coverSlide.index + 1)), body: pair(coverBodyColour, coverGroundHex, 'body', coverSlide.panel.page, String(coverSlide.index + 1)), footer: pair(coverFooterColour, coverGroundHex, 'footer', coverSlide.panel.page, String(coverSlide.index + 1)) },
    dark: { title: pair(contentTitleColour, contentGroundHex, 'title', contentRep[0]!.panel.page, contentPages), body: pair(contentBodyColour, contentGroundHex, 'body', contentRep[0]!.panel.page, contentPages), footer: pair(contentFooterColour, contentGroundHex, 'footer', contentRep[0]!.panel.page, contentPages) },
    section: { title: pair(contentTitleColour, contentGroundHex, 'title', contentRep[0]!.panel.page, contentPages), body: pair(contentBodyColour, contentGroundHex, 'body', contentRep[0]!.panel.page, contentPages), footer: pair(contentFooterColour, contentGroundHex, 'footer', contentRep[0]!.panel.page, contentPages) },
    closing: { title: pair(coverTitleColour, coverGroundHex, 'title', coverSlide.panel.page, String(coverSlide.index + 1)), body: pair(coverBodyColour, coverGroundHex, 'body', coverSlide.panel.page, String(coverSlide.index + 1)), footer: pair(coverFooterColour, coverGroundHex, 'footer', coverSlide.panel.page, String(coverSlide.index + 1)) },
  };
  // The colours of their rules on the slides, and the text colour on a dark slide, measured from the slides.
  const ruleFills = contentSlides.flatMap((sl) => edgeShapesOf(sl).filter((s) => s.kind === 'rule').map((s) => s.hex));
  const ruleHex = [...new Set(ruleFills)].sort((a, b) => ruleFills.filter((x) => x === b).length - ruleFills.filter((x) => x === a).length)[0] ?? contentFooterColour;
  const measuredColour = (hex: string, source: string) => {
    const rec = input.fillsSorted.find((f) => f.hex.toUpperCase() === hex.toUpperCase());
    return {
      value: hex, from: 'measured' as const,
      measure: rec
        ? { area_pt2: Math.round(rec.area * 100) / 100, pages: rec.pages.join(','), page_count: rec.pages.length, transform: `[${rec.transform.join(', ')}]`, hex, source }
        : { area_pt2: 0, pages: '', page_count: 0, transform: '[1, 0, 0, 1, 0, 0]', hex, source },
    };
  };
  if (ruleHex) {
    material.colors['on-deep-rule'] = measuredColour(ruleHex, 'slide rules');
    material.colors['hair'] = measuredColour(ruleHex, 'slide rules');
  }
  if (contentTitleColour) material.colors['on-deep'] = measuredColour(contentTitleColour, 'slide text');
  const panelNotes = panels.map((p, i) => `slide ${i + 1}: page ${p.page}, panel [${p.box.map(round2).join(', ')}] pt, taken for ${slides[i]!.kind}`);
  const summary = [
    `Slides measured from page${[...new Set(panels.map((p) => p.page))].length === 1 ? '' : 's'} ${[...new Set(panels.map((p) => p.page))].join(', ')}: ${panels.length} panel${panels.length === 1 ? '' : 's'} (${panels.map((_, i) => `${slides[i]!.kind}`).join(', ')})`,
    ...panelNotes.map((n) => `  ${n}`),
    `Grounds: cover ${kinds.cover.ground.value} (measured from the slides), content ${kinds.content.ground.value} (measured from the slides); document page ground ${input.guideGroundHex}, ink ${input.guideInkHex} (guide pages)`,
    `Footer words (slides): ${labelText || '(none)'}`,
    `Logo place: ${coverLogo ? `cover [${coverLogo.join(', ')}]` : 'cover (none)'}${contentLogo ? `, content [${contentLogo.join(', ')}]` : ', content (none)'} (measured from the slides)`,
  ];
  return { kinds, summary, panels: panels.map((p, i) => ({ page: p.page, box: p.box, kind: slides[i]!.kind, page_pt: [p.pageW, p.pageH] })) };
}
