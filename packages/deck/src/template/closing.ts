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
    // A rule already clear below the logo stays where it is.
    if (sh.rect.box[1] >= logoBottom + 12) return sh;
    const box: [number, number, number, number] = [sh.rect.box[0], logoBottom + CLOSING_LOGO_RULE_GAP, sh.rect.box[2], sh.rect.box[3]];
    return { ...sh, rect: { ...sh.rect, box, from: 'ours' as const } };
  });
}
