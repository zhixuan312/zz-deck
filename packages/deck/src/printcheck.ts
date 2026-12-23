// Reading the printed handout PDF itself for overlaps: the page that prints, not only the page laid out for it.
import fs from 'node:fs';
import { htmlUnescape } from './py.ts';
import { apply, mul, pdfjs, type Mat } from './template/pdf-measure.ts';

interface PrintedFinding { n: number; name: string; message: string; page?: number }

interface TextLine {
  str: string; x: number; y: number; w: number; h: number; font: string;
  l: number; r: number; b: number; t: number; block: number;
}
interface ImageBox { l: number; r: number; b: number; t: number; area: number }

const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();
const textbox = (x: number, y: number, w: number, h: number): Pick<TextLine, 'l' | 'r' | 'b' | 't'> => ({
  l: x, r: x + w, b: y - 0.3 * h, t: y + 0.9 * h,
});

function slideTexts(html: string, slides: { id: string; title: string }[]): string[] {
  const sections = html.match(/<section\b[^>]*\bclass\s*=\s*["'][^"']*\bslide\b[^"']*["'][^>]*>[\s\S]*?<\/section>/g) ?? [];
  const out: string[] = [];
  for (let i = 0; i < slides.length; i++) {
    const sec = sections[i] ?? '';
    const text = htmlUnescape(sec
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]*>/g, ' '));
    out.push(norm(`${slides[i]!.title} ${text}`));
  }
  return out;
}

function mapToSlide(texts: string[], candidates: string[], pageNo: number, pageCount: number, slideCount: number): number {
  for (const c of [...candidates].filter((x) => x.length >= 3).sort((a, b) => b.length - a.length)) {
    const t = norm(c);
    const hit = texts.findIndex((s) => s.includes(t));
    if (hit >= 0) return hit;
  }
  if (pageCount === slideCount) return pageNo - 1;
  return -1;
}

/** Overlaps inside the printed PDF: text over another block of text, or over a picture. Returns one-indexed slide findings. */
export async function printedOverlaps(pdfFile: string, htmlFile: string, slides: { id: string; title: string }[]): Promise<PrintedFinding[]> {
  const mod = await pdfjs();
  const data = new Uint8Array(fs.readFileSync(pdfFile));
  let doc: any;
  try {
    doc = await mod.getDocument({ data, isEvalSupported: false, enableScripting: false, verbosity: 0 }).promise;
  } catch (e) {
    throw new Error(`pdf.js could not open the printed handout: ${e instanceof Error ? e.message : String(e)}`);
  }
  const pageCount = Number(doc.numPages) || 0;
  let html = '';
  try { html = fs.readFileSync(htmlFile, 'utf8'); } catch { /* map by page when the file cannot be read */ }
  const texts = slideTexts(html, slides);
  const findings: PrintedFinding[] = [];
  const seen = new Set<string>();
  const add = (i: number, message: string, page: number): void => {
    if (i >= 0 && !slides[i]) return;
    const key = `${i}|${page}|${message}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (i < 0) findings.push({ n: 0, name: 'Overlap', message, page });
    else findings.push({ n: i + 1, name: 'Overlap', message });
  };

  for (let p = 1; p <= pageCount; p++) {
    const page = await doc.getPage(p);
    const view = (page.view as number[]) ?? [0, 0, 612, 792];
    const W = Number(view[2]) - Number(view[0]), H = Number(view[3]) - Number(view[1]);
    const pageArea = W * H;
    const slidePage = W / H > 1.4;
    const tc = await page.getTextContent();
    const raw: { str: string; x: number; y: number; w: number; h: number; font: string }[] = [];
    const styles = (tc.styles ?? {}) as Record<string, { fontFamily?: string }>;
    for (const item of tc.items as any[]) {
      const str = norm(String(item.str ?? ''));
      if (!str) continue;
      const tr = item.transform as number[];
      const w = Number(item.width ?? 0);
      const h = Number(item.height) > 0 ? Number(item.height) : Math.hypot(tr[2] ?? 0, tr[3] ?? 0);
      if (!(w > 0) || !(h > 0)) continue;
      // A PDF names each embedded subset separately (g_d0_f15, g_d0_f17); compare the face family so the lines of one
      // heading or paragraph are one block, whatever subset wrote each line.
      raw.push({ str, x: Number(tr[4]), y: Number(tr[5]), w, h, font: String(styles[String(item.fontName ?? '')]?.fontFamily ?? item.fontName ?? '') });
    }
    // Fragments of one line become one box; nearby lines in the same style, column and spacing are one block.
    const lines: TextLine[] = [];
    for (const it of raw) {
      // Fragments on one baseline are one line, whatever face each run uses; a wide gap keeps a footer apart.
      const line = lines.find((ln) => {
        if (Math.abs(ln.y - it.y) > 0.12 * Math.min(ln.h, it.h)) return false;
        const gap = it.x - ln.r;
        const reach = 3 * Math.min(ln.h, it.h) + 2;
        return gap <= reach && gap >= -reach;
      });
      if (line) {
        line.str = `${line.str} ${it.str}`;
        line.x = Math.min(line.x, it.x);
        line.r = Math.max(line.r, it.x + it.w);
        line.w = line.r - line.l;
      } else {
        const x = it.x, y = it.y, w = it.w, h = it.h;
        lines.push({ ...it, ...textbox(x, y, w, h), block: -1 });
      }
    }
    lines.sort((a, b) => b.y - a.y || a.x - b.x);
    let nextBlock = 0;
    for (const ln of lines) {
      let above: TextLine | null = null;
      for (const prev of lines) {
        if (prev === ln || prev.block < 0 || prev.y <= ln.y) continue;
        const dy = prev.y - ln.y;
        if (Math.abs(prev.h - ln.h) > 0.08 * Math.max(prev.h, ln.h)) continue;
        // Chrome prints CJK as unnamed Type3 fonts that differ from line to line, so a normal line advance joins lines whatever face they name.
        if (prev.font !== ln.font && dy < 0.95 * ln.h) continue;
        if (Math.abs(prev.x - ln.x) > 2.5 || dy < 0.5 * ln.h || dy > 1.8 * ln.h) continue;
        if (!above || dy < above.y - ln.y) above = prev;
      }
      if (above) ln.block = above.block; else ln.block = nextBlock++;
    }

    // Pictures from the operator stream, in page coordinates; a full-page ground is not a picture under the words.
    const OPS = mod.OPS;
    const nameOf: Record<number, string> = {};
    for (const [k, v] of Object.entries(OPS)) if (typeof v === 'number') nameOf[v] = k;
    const pictures: ImageBox[] = [];
    const ol = slidePage ? await page.getOperatorList() : { fnArray: [], argsArray: [] };
    let ctm: Mat = [1, 0, 0, 1, 0, 0];
    const stack: Mat[] = [];
    for (let i = 0; i < ol.fnArray.length; i++) {
      const nm = nameOf[ol.fnArray[i] as number];
      const a = ol.argsArray[i] as any;
      if (nm === 'save') stack.push([...ctm] as Mat);
      else if (nm === 'restore') ctm = stack.pop() ?? ctm;
      else if (nm === 'transform') ctm = mul(ctm, a as Mat);
      else if (nm === 'paintImageXObject' || nm === 'paintInlineImageXObject' || nm === 'paintImageXObjectRepeat') {
        const p0 = apply(ctm, 0, 0), p1 = apply(ctm, 1, 0), p2 = apply(ctm, 0, 1), p3 = apply(ctm, 1, 1);
        const xs = [p0[0], p1[0], p2[0], p3[0]], ys = [p0[1], p1[1], p2[1], p3[1]];
        const l = Math.min(...xs), r = Math.max(...xs), b = Math.min(...ys), t = Math.max(...ys);
        const area = (r - l) * (t - b);
        if (r - l > 1 && t - b > 1 && area < pageArea * 0.6) pictures.push({ l, r, b, t, area });
      }
    }

    const overlapsText: { a: TextLine; b: TextLine; message: string }[] = [];
    for (let i = 0; i < lines.length; i++) {
      for (let j = i + 1; j < lines.length; j++) {
        const a = lines[i]!, b = lines[j]!;
        if (a.block === b.block) continue;
        const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const h = Math.min(a.t, b.t) - Math.max(a.b, b.b);
        if (w <= 1 || h <= 1) continue;
        const area = w * h;
        const minArea = Math.min((a.r - a.l) * (a.t - a.b), (b.r - b.l) * (b.t - b.b));
        if (area <= minArea * 0.08) continue;
        overlapsText.push({ a, b, message: `In the printed handout, two pieces of text overlap: "${a.str.slice(0, 30)}" and "${b.str.slice(0, 30)}".` });
      }
    }
    for (const hit of overlapsText) {
      const idx = mapToSlide(texts, [hit.a.str, hit.b.str], p, pageCount, slides.length);
      add(idx, hit.message, p);
    }
    for (const ln of lines) {
      for (const pic of pictures) {
        const w = Math.min(ln.r, pic.r) - Math.max(ln.l, pic.l);
        const h = Math.min(ln.t, pic.t) - Math.max(ln.b, pic.b);
        if (w <= 1 || h <= 1) continue;
        const area = w * h;
        const minArea = Math.min((ln.r - ln.l) * (ln.t - ln.b), pic.area);
        if (area <= minArea * 0.25) continue;
        const idx = mapToSlide(texts, [ln.str], p, pageCount, slides.length);
        add(idx, `In the printed handout, text overlaps a picture: "${ln.str.slice(0, 30)}".`, p);
        break;
      }
    }
  }
  try { await doc.destroy(); } catch { /* already gone */ }
  return findings;
}
