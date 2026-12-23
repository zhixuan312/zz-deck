// The three classes of face a look can stand in for, and the one package font each receives.
import type { FaceClass, Value } from './types.ts';

export interface StandIn {
  family: string;
  file: string;
  licence: string;
  sourceFile: string;
  sourceLicence: string;
}
export const STAND_INS: Record<FaceClass, StandIn> = {
  sans: {
    family: 'Sora', file: 'fonts/sora-variable.woff2', licence: 'fonts/OFL.txt',
    sourceFile: 'templates/general/fonts/sora-variable.woff2', sourceLicence: 'templates/general/fonts/OFL.txt',
  },
  serif: {
    family: 'ZZ Deck Serif', file: 'fonts/zz-deck-serif-latin.woff2', licence: 'fonts/OFL-SourceSerif4.md',
    sourceFile: 'standins/zz-deck-serif-latin.woff2', sourceLicence: 'standins/OFL-SourceSerif4.md',
  },
  mono: {
    family: 'JetBrains Mono', file: 'fonts/jetbrains-mono-latin.woff2', licence: 'fonts/OFL-JetBrainsMono.txt',
    sourceFile: 'standins/jetbrains-mono-latin.woff2', sourceLicence: 'standins/OFL-JetBrainsMono.txt',
  },
};
export const FACE_CLASSES: FaceClass[] = ['sans', 'serif', 'mono'];

// A face name whose file states no class: a serif or monospace word in the name is still a class of face.
export function inferFaceClass(family: string): FaceClass | null {
  const f = family.trim();
  if (!f) return null;
  if (/mono|courier|consolas|menlo|source code|jetbrains|fira code|inconsolata/i.test(f)) return 'mono';
  if (/serif|tiempos|georgia|times|garamond|baskerville|caslon|playfair|lora|merriweather|songti|simsun|ming|sung|宋|明|serif/i.test(f)) return 'serif';
  if (/sans|gothic|grotesk|arial|helvetica|inter|outfit|roboto|barlow|liberation/i.test(f)) return 'sans';
  return null;
}

export function standInFamilyClass(family: string): FaceClass | null {
  for (const cls of FACE_CLASSES) if (STAND_INS[cls].family === family) return cls;
  return null;
}

// A PDF's font descriptor flags: FixedPitch (fo.isMonospace) and Serif (fo.isSerifFont), as pdf.js exposes them.
export function classFromPdf(fo: { isSerifFont?: boolean; isMonospace?: boolean; isMonospaceFont?: boolean } | null): Value<FaceClass> {
  const fixed = fo?.isMonospace === true || fo?.isMonospaceFont === true;
  const serif = fo?.isSerifFont === true;
  const value: FaceClass = fixed ? 'mono' : serif ? 'serif' : 'sans';
  return { value, from: 'measured', measure: { serif: serif ? 'yes' : 'no', fixed_pitch: fixed ? 'yes' : 'no' } };
}

// Word's fontTable.xml: pitch fixed is mono; family roman or script is serif; otherwise (swiss, modern, decorative, auto) sans.
export function classFromWord(family: string | undefined, pitch: string | undefined): Value<FaceClass> {
  const fam = (family ?? '').toLowerCase(), pit = (pitch ?? '').toLowerCase();
  const value: FaceClass = pit === 'fixed' ? 'mono' : (fam === 'roman' || fam === 'script') ? 'serif' : 'sans';
  return { value, from: fam || pit ? 'read' : 'ours', measure: { font_table_family: fam || '(none)', font_table_pitch: pit || '(none)' } };
}

// PowerPoint's pitchFamily (low nibble FIXED_PITCH=1, VARIABLE_PITCH=2; high nibble FF_ROMAN=1, FF_SWISS=2, FF_MODERN=3) or panose.
export function classFromPptx(pitchFamily: string | undefined, panose: string | undefined): Value<FaceClass> {
  const pfRaw = (pitchFamily ?? '').trim();
  const pan = (panose ?? '').trim().replace(/[^0-9a-fA-F]/g, '');
  let value: FaceClass = 'sans';
  const measure: Record<string, string> = {};
  if (pfRaw) {
    measure.pitch_family = pfRaw;
    const pf = /^0x/i.test(pfRaw) ? parseInt(pfRaw, 16) : Number(pfRaw);
    if (Number.isFinite(pf)) {
      const pitch = pf & 0x0f, fam = (pf >> 4) & 0x0f;
      if (pitch === 1) value = 'mono';
      else if (fam === 1 || fam === 4) value = 'serif';
    }
  }
  if (pan.length >= 4) {
    measure.panose = pan.slice(0, 20);
    const kind = parseInt(pan.slice(0, 2), 16), serifStyle = parseInt(pan.slice(2, 4), 16);
    if (kind === 2) {
      // PANOSE serif style 2-10 is serif, 11-15 is sans.
      if (value === 'sans' && serifStyle >= 2 && serifStyle <= 10) value = 'serif';
    }
  }
  return { value, from: Object.keys(measure).length ? 'read' : 'ours', ...(Object.keys(measure).length ? { measure } : {}) };
}
