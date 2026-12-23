// A closing page derived from the cover keeps the cover's frame in the cover's order: logo, space, rule.
// On the cover a read word-rule is drawn as the top border of the label above the title; without that label the
// rule's read box sits at the title's top, across the logo. Put the rule below the logo, clear of it, as on the cover.
import type { FrameKind } from './types.ts';

export const CLOSING_LOGO_RULE_GAP = 24;

export function placeDerivedClosingRule(kind: FrameKind): void {
  const logo = kind.logos[0]?.box;
  if (!logo) return;
  const logoBottom = logo[1] + logo[3];
  kind.shapes = kind.shapes.map((sh) => {
    if (sh.rect.measure?.kind !== 'word-rule') return sh;
    // Only a rule that crosses the logo moves; one clear above or below it stays where their file put it.
    const top = sh.rect.box[1], bottom = top + sh.rect.box[3];
    const crosses = top <= logoBottom && bottom >= logo[1];
    if (!crosses) return sh;
    const h = sh.rect.box[3];
    let y = logoBottom + CLOSING_LOGO_RULE_GAP;
    if (y + h > 810) {
      // No room below: stand the rule above the logo, or at the nearest edge that keeps it on the canvas.
      const above = logo[1] - CLOSING_LOGO_RULE_GAP - h;
      y = above >= 0 ? above : Math.max(0, Math.min(810 - h, y));
    }
    const box: [number, number, number, number] = [sh.rect.box[0], y, sh.rect.box[2], h];
    return { ...sh, rect: { ...sh.rect, box, from: 'ours' as const } };
  });
}
