// The one rule for what is an appendix, in the document and in the slides. The word is "Appendix" in English and
// U+9644 U+5F55 in Chinese, at the start of a heading or a chapter name, with or without a number before it.

const NUMBER = '(?:(?:\\d+(?:\\.\\d+)*|[A-Za-z]|[IVXivx]+)[.)\\u3001:\\uff1a]?\\s+|\\d+(?:\\.\\d+)*[.)\\u3001:\\uff1a]\\s*|[\\u4e00\\u4e8c\\u4e09\\u56db\\u4e94\\u516d\\u4e03\\u516b\\u4e5d\\u5341]+[\\u3001.\\uff0e]\\s*|\\u7b2c[\\d\\u4e00-\\u9fff]+[\\u7ae0\\u8282\\u90e8\\u5206]+\\s*)?';
// A whole word: "Appendicitis" is not one, and neither is \u9644\u5f55\u97f3 (an attached recording).
const WORD = new RegExp(`^\\s*${NUMBER}(?:appendix(?![\\p{L}\\p{N}-]*[\\p{L}]{2})|appendices(?![\\p{L}\\p{N}])|\\u9644\\u5f55(?![\\u97f3\\u50cf]))`, 'iu');

export function isAppendix(name: string): boolean {
  return WORD.test(name);
}

/** The level of the headings that make the main line of a document: the first level used more than once, else the first heading's. */
export function mainLevel(levels: number[]): number {
  for (let n = 1; n <= 4; n++) if (levels.filter((l) => l === n).length > 1) return n;
  return levels[0] ?? 1;
}

/**
 * The first main heading that opens the appendix, or -1. Everything from it to the end is the appendix.
 * A document that opens with one has no text before it, so nothing in it is set apart.
 */
export function appendixAt(headings: { level: number; text: string }[]): number {
  const main = mainLevel(headings.filter((h) => h.level <= 4).map((h) => h.level));
  const tops = headings.map((h, i) => ({ ...h, i })).filter((h) => h.level === main);
  const k = tops.findIndex((h) => isAppendix(h.text));
  return k > 0 ? tops[k]!.i : -1;
}

/** The first backup slide: the first slide whose chapter is the appendix. The count of the slides when there is none. */
export function backupFrom(chapters: string[]): number {
  const k = chapters.findIndex((c) => isAppendix(c));
  return k < 0 ? chapters.length : k;
}

/** The number a person reads on a slide: 1, 2, 3 for the talk, and A1, A2 for the backup slides after it. */
export function slideLabel(index: number, main: number): string {
  return index < main ? String(index + 1) : `A${index - main + 1}`;
}
