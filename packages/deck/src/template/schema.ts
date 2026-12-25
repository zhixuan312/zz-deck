// The fixed names of the template schema, shared by the checker and by the JSON Schema files under assets/template/schema/.
export const COLOR_NAMES = [
  'ink', 'white', 'shell', 'paper', 'quiet', 'hair', 'accent', 'deep', 'mid', 'pale', 'mist', 'whisper',
  'part-line', 'part-1', 'part-2', 'part-3', 'part-4', 'focus', 'press', 'emphasis',
  'on-deep', 'on-deep-rule', 'on-deep-way', 'on-deep-axis', 'on-deep-muted', 'on-deep-lede', 'on-deep-border',
  'on-deep-hover', 'on-deep-piece', 'on-deep-hit',
  'shadow-slide-1', 'shadow-slide-2', 'shadow-button', 'shadow-frame-1', 'shadow-frame-2', 'shadow-app',
  'shadow-pop', 'shadow-keys', 'shadow-doc', 'shadow-keys-edge', 'shadow-chip', 'field-line',
  'presenting', 'backdrop', 'disabled', 'transparent',
] as const;
export const STACK_NAMES = ['sans', 'display', 'figure', 'doc', 'mono'] as const;
export const PART_NAMES = ['title', 'label', 'keyCard', 'tableHead', 'figureMain', 'cornerFactor', 'figureFace', 'emphasis', 'mark'] as const;
export const FORM_NUMBERS = ['rules', 'tiles', 'ledger', 'strip'] as const;
export const FORM_TABLE = ['rules', 'fill', 'grid', 'zebra'] as const;
export const FORM_MARK = ['bar', 'rule'] as const;
export const CORNER_NAMES = [
  'card', 'r2', 'r3', 'control', 'tile', 'box', 'chip', 'tiny', 'panel', 'code', 'small', 'sheet', 'pill', 'circle',
  'reading', 'node-end', 'sheet-top', 'small-top', 'r2-top', 'r2-bottom', 'ctl',
] as const;
export const SHELL_BAR_NAMES = [
  'ground', 'ink', 'quiet', 'disabled', 'line', 'press', 'activeGround', 'activeInk', 'activeShadow', 'activeShadow2',
  'primaryGround', 'primaryInk', 'primaryHover', 'focus', 'fieldLine', 'presenting', 'backdrop', 'frameGround',
  'frameShadow1', 'frameShadow2', 'pale', 'mid', 'mist', 'primaryBorder',
] as const;
export const SHELL_DOOR_NAMES = [
  'ground', 'ink', 'muted', 'lede', 'piece', 'border', 'hover', 'plateGround', 'plateInk', 'wayGround', 'wayInk',
  'wayHover', 'focus', 'lit',
] as const;
export const SHELL_DOC_NAMES = [
  'ground', 'ink', 'quiet', 'rule', 'accent', 'deep', 'mid', 'pale', 'mist', 'whisper', 'shell', 'press', 'focus',
  'tileGround', 'tileInk', 'tileMuted', 'tileLede', 'tileHover', 'tileHit', 'tileBorder', 'figureGround',
  'shadow1', 'shadow2', 'keysShadowEdge', 'keysShadow', 'remarkShadow', 'popShadow', 'fieldLine', 'backdrop',
] as const;
export const LOOK_KEYS = ['source', 'frame', 'material', 'house', 'structure'] as const;
export const SOURCE_KEYS = ['id', 'name', 'learnedFrom', 'materialOnly', 'frameHash', 'fingerprint', 'sealed'] as const;
export const FRAME_KEYS = ['canvas', 'kinds', 'not_drawn', 'slides'] as const;
export const KIND_KEYS = ['ground', 'dark', 'title', 'body', 'logos', 'label', 'titleMark', 'page', 'pageStyle', 'source', 'shapes', 'pictures', 'fixed', 'number', 'labelAbove', 'panel'] as const;
export const MIN_BODY = { width: 720, height: 360 } as const;
