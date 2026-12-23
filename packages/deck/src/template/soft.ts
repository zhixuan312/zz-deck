// The soft palette names (`pale`, `mist`, `whisper`) are tints in the engine. One rule for all three readers:
// a colour of theirs holds one only when it is soft against the content ground (2:1 or less); otherwise the name
// takes our tint of mid (or accent when mid is itself soft) mixed into the ground, and their colour stays unchanged.
export type SoftName = 'pale' | 'mist' | 'whisper';
export interface SoftInput {
  name: SoftName;
  theirHex: string;
  groundHex: string;
  midHex: string;
  accentHex: string;
  inkHex: string;
  theirLabel: string;
  stays: string;
  why?: string;
}
export interface SoftResult {
  keep: boolean;
  value: string;
  base: 'mid' | 'accent';
  baseHex: string;
  share: number;
  contrastGround: number;
  contrastInk: number;
  note?: string;
}
const SHARES: Record<SoftName, number> = { pale: 0.35, mist: 0.2, whisper: 0.1 };
export function luminance(hex: string): number {
  const h = hex.replace('#', '').slice(0, 6);
  const a = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * a[0]! + 0.7152 * a[1]! + 0.0722 * a[2]!;
}
export function contrast(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
export function mixHex(toward: string, ground: string, share: number): string {
  const c = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = c(toward), b = c(ground);
  return '#' + a.map((v, i) => Math.max(0, Math.min(255, Math.round(v * share + b[i]! * (1 - share)))).toString(16).padStart(2, '0')).join('').toUpperCase();
}
const SOFT_MAX = 2, INK_MIN = 4.5, PALE_MIN = 1.25;
export function softRole(i: SoftInput): SoftResult {
  const theirContrast = contrast(i.theirHex, i.groundHex);
  const base: 'mid' | 'accent' = contrast(i.midHex, i.groundHex) <= SOFT_MAX ? 'accent' : 'mid';
  const baseHex = base === 'accent' ? i.accentHex : i.midHex;
  if (theirContrast <= SOFT_MAX + 1e-9) {
    return { keep: true, value: i.theirHex, base, baseHex, share: 0, contrastGround: theirContrast, contrastInk: contrast(i.inkHex, i.theirHex) };
  }
  let share = SHARES[i.name];
  let tint = mixHex(baseHex, i.groundHex, share);
  const ok = (t: string): boolean => contrast(i.inkHex, t) >= INK_MIN - 1e-9 && (i.name !== 'pale' || contrast(t, i.groundHex) >= PALE_MIN - 1e-9);
  while (!ok(tint) && share > 0.01) {
    share = Math.round((share - 0.01) * 100) / 100;
    tint = mixHex(baseHex, i.groundHex, share);
  }
  const ink = contrast(i.inkHex, tint), onGround = contrast(tint, i.groundHex);
  const shareText = `${Math.round(share * 100)}%`;
  const why = i.why ?? 'over 2:1';
  const note = `colors.${i.name}: their ${i.theirLabel} is ${theirContrast.toFixed(2)}:1 against the content ground ${i.groundHex} (${why}), so ${i.name} is our tint of ${base} ${baseHex} at ${shareText} in ${i.groundHex}: ${tint} (from: ours; ink holds ${ink.toFixed(2)}:1, the tint is ${onGround.toFixed(2)}:1 on the ground); their colour is unchanged and ${i.stays}`;
  return { keep: false, value: tint, base, baseHex, share, contrastGround: theirContrast, contrastInk: ink, note };
}
