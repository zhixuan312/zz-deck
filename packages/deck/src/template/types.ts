// The fixed schema of a template folder. Every design value names where it came from.
export type From = 'read' | 'measured' | 'chosen' | 'ours';

export interface Value<T> {
  value: T;
  from: From;
  page?: string;
}

export type Box = [number, number, number, number];

export interface BoxValue {
  box: Box;
  from: From;
  page?: string;
}

export interface FaceWeight {
  weight: Value<string>;
  style: Value<string>;
  file: Value<string>;
  licence?: Value<string>;
}

export interface Face {
  family: Value<string>;
  standIn: Value<boolean>;
  standsFor?: Value<string>;
  weights: FaceWeight[];
}

export type LogoValue =
  | { kind: 'none' }
  | { kind: 'img'; file: string; alt?: string }
  | { kind: 'svg'; file: string; alt?: string }
  | { kind: 'text'; text: string; alt?: string };

export interface PartTitle { color: Value<string>; face: Value<string>; weight: Value<number>; size: Value<number> }
export interface PartLabel { color: Value<string>; face: Value<string>; weight: Value<number> }
export interface PartKeyCard { ground: Value<string>; ink: Value<string>; rule: Value<string>; em: Value<string> }
export interface PartTableHead { color: Value<string>; ground: Value<string>; rule: Value<string> }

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
  textPairs: Record<'content' | 'cover' | 'dark' | 'section', KindTextPairs>;
  corners: Record<string, Value<string>>;
  shell: {
    bar: Record<string, Value<string>>;
    door: Record<string, Value<string>>;
    doc: Record<string, Value<string>>;
  };
  logos: { light: Value<LogoValue>; dark: Value<LogoValue> };
}

export interface FrameShape {
  rect: BoxValue;
  fill: Value<string>;
  radius?: Value<string>;
}

export interface FramePicture {
  file: Value<string>;
  box: BoxValue;
  fit?: Value<'cover' | 'contain'>;
}

export interface FrameKind {
  ground: Value<string>;
  dark: Value<boolean>;
  title: { box: Box; size: Value<number>; from: From; page?: string };
  body: BoxValue;
  logos: BoxValue[];
  label: { box: Box; text: Value<string>; from: From; page?: string };
  titleMark: BoxValue | null;
  page: BoxValue;
  source: BoxValue;
  shapes: FrameShape[];
  pictures: FramePicture[];
}

export interface FrameLayout {
  name: Value<string>;
  [key: string]: Value<string> | BoxValue;
}

export interface FrameJson {
  canvas: [number, number];
  kinds: Record<'content' | 'cover' | 'dark' | 'section', FrameKind>;
  layouts: FrameLayout[];
  not_drawn: string[];
}

export interface TemplateJson {
  id: string;
  name: string;
  learnedFrom: { name: string; sha256: string } | null;
  materialOnly: boolean;
  fingerprint: Record<string, string>;
  sealed: { by: string; at: string };
}

export interface ResolvedTemplate {
  dir: string;
  baseDir: string;
  materialOnly: boolean;
  template: TemplateJson;
  frame: FrameJson;
  material: MaterialJson;
  house: string;
}

export const KIND_NAMES = ['content', 'cover', 'dark', 'section'] as const;
export type KindName = typeof KIND_NAMES[number];
