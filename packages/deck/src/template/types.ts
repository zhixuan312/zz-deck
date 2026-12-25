// The fixed schema of a template folder. Every design value names where it came from.
import type { Structure } from './structure.ts';

export type From = 'read' | 'measured' | 'chosen' | 'ours' | 'given';

export interface Measure { [key: string]: number | string }
export interface Value<T> {
  value: T;
  from: From;
  page?: string;
  measure?: Measure;
}

export type Box = [number, number, number, number];

export interface BoxValue {
  box: Box;
  from: From;
  page?: string;
  measure?: Measure;
}

export interface FaceWeight {
  weight: Value<string>;
  style: Value<string>;
  file: Value<string>;
  licence?: Value<string>;
}

export type FaceClass = 'sans' | 'serif' | 'mono';

export interface Face {
  family: Value<string>;
  standIn: Value<boolean>;
  standsFor?: Value<string>;
  class?: Value<FaceClass>;
  weights: FaceWeight[];
}

export type LogoValue =
  | { kind: 'none' }
  | { kind: 'img'; file: string; alt?: string }
  | { kind: 'text'; text: string; alt?: string };

export interface PartTitle {
  color: Value<string>; face: Value<string>; weight: Value<number>;
  align?: Value<'left' | 'center'>;
  caps?: Value<boolean>;
  tracking?: Value<string>;
}
export interface PartLabel { color: Value<string>; face: Value<string>; weight: Value<number> }
export interface PartKeyCard { ground: Value<string>; ink: Value<string>; rule: Value<string>; em: Value<string> }
export interface PartTableHead { color: Value<string>; ground: Value<string>; rule: Value<string>; weight?: Value<number> }

export interface TextPair {
  color: Value<string>;
  ground: Value<string>;
  from: From;
  page?: string;
}
export interface KindTextPairs { title: TextPair; body: TextPair; footer: TextPair }

export interface MaterialJson {
  colors: Record<string, Value<string>>;
  faces: Face[];
  stacks: Record<string, Value<string>>;
  parts: {
    title: PartTitle;
    label: PartLabel;
    keyCard: PartKeyCard;
    tableHead: PartTableHead;
    figureMain: { color: Value<string> };
    cornerFactor: Value<number>;
    figureFace: Value<string>;
    emphasis: { color: Value<string> };
    mark: { color: Value<string> };
  };
  forms: {
    numbers: Value<'rules' | 'tiles' | 'ledger' | 'strip'>;
    table: Value<'rules' | 'fill' | 'grid' | 'zebra'>;
    sectionMark: Value<'bar' | 'rule'>;
  };
  textPairs: Record<KindName, KindTextPairs>;
  corners: Record<string, Value<string>>;
  shell: {
    bar: Record<string, Value<string>>;
    door: Record<string, Value<string>>;
    doc: Record<string, Value<string>>;
  };
  logos: { light: Value<LogoValue>; dark: Value<LogoValue> };
  theme?: {
    name: Value<string>;
    colourScheme: Value<string>;
    slots: Record<string, Value<string>>;
    custom: { name: Value<string>; value: Value<string> }[];
  };
}

export interface ShapeGradientStop { color: Value<string>; alpha: Value<number>; at: Value<number> }
export interface ShapeGradient { angle: Value<number>; stops: ShapeGradientStop[] }
export interface FrameShape {
  rect: BoxValue;
  fill: Value<string>;
  gradient?: ShapeGradient;
  radius?: Value<string>;
  ellipse?: Value<boolean>;
  arc?: { from: Value<number>; to: Value<number>; weight: Value<number>; round?: Value<boolean> };
}

export interface FramePicture {
  file: Value<string>;
  box: BoxValue;
  fit?: Value<'cover' | 'contain'>;
}

export interface PageStyle {
  color: Value<string>;
  align: Value<'left' | 'center' | 'right'>;
  weight?: Value<number>;
  face?: Value<string>;
}
export interface FrameNumber {
  box: BoxValue;
  align: Value<'left' | 'center' | 'right'>;
  anchor: Value<'top' | 'middle' | 'bottom'>;
  color: Value<string>;
}
export interface CoverLabelStyle {
  color: Value<string>;
  caps: Value<boolean>;
  tracking: Value<string>;
  face?: Value<string>;
}
export interface CoverPanel {
  box: BoxValue;
  fill: Value<string>;
  label: Value<string>;
  value: Value<string>;
}
export interface FrameKind {
  ground: Value<string>;
  dark: Value<boolean>;
  title: { box: Box; from: From; page?: string; anchor?: Value<'top' | 'middle' | 'bottom'>; align?: Value<'left' | 'center'> };
  body: BoxValue;
  logos: BoxValue[];
  label: { box: Box; text: Value<string>; from: From; page?: string; align?: Value<'left' | 'center' | 'right'> };
  titleMark: BoxValue | null;
  page: BoxValue;
  pageStyle?: PageStyle;
  source: BoxValue;
  shapes: FrameShape[];
  pictures: FramePicture[];
  fixed?: { box: BoxValue; text: Value<string>; color?: Value<string>; align?: Value<'left' | 'center' | 'right'> }[];
  number?: FrameNumber;
  labelAbove?: CoverLabelStyle;
  panel?: CoverPanel;
}

export interface SlidesMeta {
  answer: '' | 'slides' | 'none';
  pages?: number[];
  questions?: { page: number; count: number }[];
  panels?: { page: number; box: [number, number, number, number]; kind: KindName; page_pt: [number, number] }[];
}
export interface FrameJson {
  canvas: [number, number];
  kinds: Record<KindName, FrameKind>;
  not_drawn: string[];
  slides?: SlidesMeta;
}

export interface LookSource {
  id: string;
  name: string;
  learnedFrom: { name: string; sha256: string } | null;
  materialOnly: boolean;
  frameHash: string | null;
  fingerprint: Record<string, string>;
  sealed: { by: string; at: string; pages?: boolean };
}

export interface LookJson {
  source: LookSource;
  frame: FrameJson | null;
  material: MaterialJson;
  house: string[];
  structure?: Structure;
}

export interface ResolvedTemplate {
  dir: string;
  baseDir: string;
  materialOnly: boolean;
  source: LookSource;
  frame: FrameJson;
  material: MaterialJson;
  house: string[];
  structure?: Structure;
}

export const KIND_NAMES = ['content', 'cover', 'dark', 'section'] as const;
export const ALL_KIND_NAMES = [...KIND_NAMES, 'closing'] as const;
export type KindName = typeof ALL_KIND_NAMES[number];

// The engine's own type scale is fixed; these are the title sizes each kind draws, used only for the 60 px contrast rule.
export const TITLE_PX: Record<string, number> = { content: 44, cover: 108, dark: 86, section: 69, closing: 69 };
