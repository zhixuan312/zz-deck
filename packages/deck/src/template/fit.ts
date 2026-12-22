// Which layouts of ours fit a look's body box, and which slide uses which layout.
import type { Box } from './types.ts';

export const LAYOUT_MIN: Record<string, { w: number; h: number }> = {
  answer: { w: 720, h: 360 }, 'one-figure': { w: 720, h: 360 }, figures: { w: 900, h: 400 },
  reasons: { w: 720, h: 360 }, split: { w: 900, h: 400 }, screen: { w: 900, h: 400 },
  'before-after': { w: 900, h: 400 }, 'three-pictures': { w: 900, h: 400 }, options: { w: 900, h: 400 },
  scorecard: { w: 900, h: 400 }, records: { w: 900, h: 400 }, quadrant: { w: 900, h: 400 },
  coverage: { w: 900, h: 400 }, owners: { w: 900, h: 400 }, risks: { w: 900, h: 400 },
  verdict: { w: 720, h: 360 }, process: { w: 720, h: 360 }, timeline: { w: 720, h: 360 },
  gantt: { w: 900, h: 400 }, roadmap: { w: 720, h: 360 }, lanes: { w: 900, h: 400 },
  sequence: { w: 900, h: 400 }, states: { w: 720, h: 360 }, loop: { w: 720, h: 360 },
  tree: { w: 900, h: 400 }, layers: { w: 720, h: 360 }, rings: { w: 720, h: 360 },
  flow: { w: 900, h: 400 }, entities: { w: 900, h: 400 }, overlap: { w: 900, h: 400 },
  columns: { w: 720, h: 360 }, ranking: { w: 720, h: 360 }, groups: { w: 720, h: 360 },
  shares: { w: 720, h: 360 }, bridge: { w: 720, h: 360 }, trend: { w: 720, h: 360 },
  scatter: { w: 900, h: 400 }, heat: { w: 900, h: 400 }, dots: { w: 720, h: 360 },
  funnel: { w: 720, h: 360 }, profiles: { w: 900, h: 400 }, finding: { w: 900, h: 400 },
  'picture-full': { w: 900, h: 400 }, quote: { w: 720, h: 360 }, statement: { w: 720, h: 360 },
  cover: { w: 720, h: 360 }, 'cover-picture': { w: 720, h: 360 }, section: { w: 720, h: 360 },
};

export function layoutNeed(id: string): { w: number; h: number } {
  return LAYOUT_MIN[id] ?? { w: 720, h: 360 };
}

export function layoutFits(id: string, body: Box): boolean {
  const need = layoutNeed(id);
  return body[2] >= need.w && body[3] >= need.h;
}

export function excludedLayouts(ids: string[], body: Box): { id: string; need: { w: number; h: number }; body: Box }[] {
  return ids.filter((id) => !layoutFits(id, body)).map((id) => ({ id, need: layoutNeed(id), body }));
}

/** A structural fingerprint of a slide or guide section: tag and class skeleton, no words or attributes. */
export function skeleton(html: string): string {
  const out: string[] = [];
  const cleaned = html.replace(/<aside\b[^>]*>[\s\S]*?<\/aside>/gi, '');
  const tagRe = /<\/?([a-zA-Z][\w-]*)([^>]*)>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(cleaned))) {
    const closing = m[0].startsWith('</');
    const tag = m[1]!.toLowerCase();
    if (['script', 'style', 'aside', 'a'].includes(tag)) continue;
    const cls = /\bclass\s*=\s*("([^"]*)"|'([^']*)')/.exec(m[2] ?? '');
    const classes = (cls?.[2] ?? cls?.[3] ?? '').trim().split(/\s+/).filter(Boolean).sort().join('.');
    out.push(`${closing ? '/' : ''}${tag}${classes ? '.' + classes : ''}`);
  }
  return out.join(' ');
}

export function slideSections(html: string): string[] {
  return html.match(/<section\b[^>]*\bclass\s*=\s*["'][^"']*\bslide\b[^"']*["'][^>]*>[\s\S]*?<\/section>/g) ?? [];
}

export function layoutOfSection(section: string, guide: { id: string; html: string }[]): string | null {
  const sk = skeleton(section);
  for (const g of guide) if (skeleton(g.html) === sk) return g.id;
  return null;
}
