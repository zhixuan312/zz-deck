// Logo drawings for the six invented companies. Each returns SVG text and the size of its transparent PNG.
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function brimmel(light) {
  const disc = light ? '#FFFFFF' : '#E95F1C';
  const face = light ? '#E95F1C' : '#FFFFFF';
  const word = light ? '#FFFFFF' : '#3A2618';
  const dot = light ? '#FFCE6B' : '#E95F1C';
  const bubbles = light ? '#FFCE6B' : '#FFCE6B';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 918 232" width="918" height="232" role="img" aria-label="Brimmel">
  <title>Brimmel</title>
  <circle cx="104" cy="124" r="92" fill="${disc}"/>
  <circle cx="189" cy="44" r="20" fill="${bubbles}"/>
  <circle cx="220" cy="17" r="9" fill="${bubbles}"/>
  <circle cx="74" cy="108" r="9" fill="${face}"/>
  <circle cx="134" cy="108" r="9" fill="${face}"/>
  <path d="M66 138Q104 180 142 138" fill="none" stroke="${face}" stroke-width="13" stroke-linecap="round"/>
  <g fill="none" stroke="${word}" stroke-width="22" stroke-linecap="round" stroke-linejoin="round">
    <path d="M262 62V202"/>
    <circle cx="298" cy="166" r="36"/>
    <path d="M374 130V202M374 160a30 30 0 0 1 30-30"/>
    <path d="M438 130V202"/>
    <path d="M478 130V202M478 158a28 28 0 0 1 56 0V202M534 158a28 28 0 0 1 56 0V202"/>
    <path d="M630 130V202M630 158a28 28 0 0 1 56 0V202M686 158a28 28 0 0 1 56 0V202"/>
    <path d="M782 166H854A36 36 0 1 0 836 197.2"/>
    <path d="M894 62V202"/>
  </g>
  <circle cx="438" cy="84" r="15" fill="${dot}"/>
</svg>`;
}

function eskerlune(light) {
  const ink = light ? '#FFFFFF' : '#212F2A';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 445 120" width="445" height="120" role="img" aria-label="Eskerlune">
  <title>Eskerlune</title>
  <g fill="none" stroke="${ink}" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="55" cy="60" r="44" stroke-width="3.4"/>
    <path d="M46.0,101.5 C89.0,84.0 17.0,77.0 52.0,59.0 C72.0,49.0 48.0,43.0 62.0,33.0" stroke-width="3.4"/>
    <g stroke-width="8.50" stroke-linecap="square" stroke-linejoin="bevel">
      <path transform="translate(133.00,40.00) scale(0.4)" d="M50,0 H0 V100 H50 M0,50 H42"/>
      <path transform="translate(166.60,40.00) scale(0.4)" d="M51,19 C46,7 37,0 26,0 C12,0 2,10 2,25 C2,40 14,46 27,50 C42,54 54,61 54,76 C54,90 43,100 27,100 C15,100 5,93 0,81"/>
      <path transform="translate(201.80,40.00) scale(0.4)" d="M0,0 V100 M54,0 L0,60 M21,40 L56,100"/>
      <path transform="translate(237.80,40.00) scale(0.4)" d="M50,0 H0 V100 H50 M0,50 H42"/>
      <path transform="translate(271.40,40.00) scale(0.4)" d="M0,100 V0 H28 C44,0 52,12 52,27 C52,42 44,54 28,54 H0 M29,54 L54,100"/>
      <path transform="translate(306.60,40.00) scale(0.4)" d="M0,0 V100 H44"/>
      <path transform="translate(337.80,40.00) scale(0.4)" d="M0,0 V66 C0,87 12,100 30,100 C48,100 60,87 60,66 V0"/>
      <path transform="translate(375.40,40.00) scale(0.4)" d="M0,100 V0 L62,100 V0"/>
      <path transform="translate(413.80,40.00) scale(0.4)" d="M50,0 H0 V100 H50 M0,50 H42"/>
    </g>
  </g>
</svg>`;
}

const TARVENBY_LETTERS = {
  T: 'M0 0H28M14 0V40', A: 'M0 40L14 0L28 40M6 28H22', R: 'M0 40V0H28V20H0M13 20L28 40',
  V: 'M0 0L14 40L28 0', E: 'M28 0H0V40H28M0 20H22', N: 'M0 40V0L28 40V0',
  B: 'M0 40V0H17C24 0 28 4 28 10C28 16 24 20 17 20H0M17 20C25 20 28 24 28 30C28 36 24 40 17 40H0',
  Y: 'M0 0L14 20L28 0M14 20V40',
};
function strokeWord(name, letters, map, color, startX, step) {
  return [...name].map((ch, i) => `<path transform="translate(${startX + i * step} 24)" d="${map[ch]}" fill="none" stroke="${color}" stroke-width="${letters}" stroke-linejoin="miter" stroke-miterlimit="3"/>`).join('\n  ');
}
function tarvenby(light) {
  const name = 'TARVENBY';
  const tile = light ? '#24476B' : '#0E1F33';
  const word = light ? '#FFFFFF' : '#0E1F33';
  const paths = strokeWord(name, '6.5', { ...TARVENBY_LETTERS }, word, 126, 40);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="920" height="200" viewBox="0 0 460 100">
  <rect x="0" y="0" width="100" height="100" fill="${tile}"/>
  <path d="M26 30H74M50 30V68" fill="none" stroke="#FFFFFF" stroke-width="8"/>
  <rect x="26" y="76" width="48" height="6" fill="#F5A800"/>
  ${paths}
  <rect x="126" y="76" width="30" height="5" fill="#F5A800"/>
</svg>`;
}

const HADREVIN_LETTERS = {
  H: 'M0 0V44M28 0V44M0 22H28', A: 'M0 44L15 0L30 44M6 31H24',
  D: 'M0 0V44H10C22 44 30 34 30 22C30 10 22 0 10 0H0',
  R: 'M0 44V0H18C25 0 29 6 29 12C29 18 25 23 18 23H0M16 23L30 44',
  E: 'M28 0H0V44H28M0 22H23', V: 'M0 0L15 44L30 0', I: 'M0 0V44', N: 'M0 44V0L29 44V0',
};
function hadrevin(light) {
  const name = 'HADREVIN';
  const xs = [0, 44, 86, 128, 170, 204, 246, 266];
  const word = light ? '#FFFFFF' : '#0B4EA2';
  const paths = [...name].map((ch, i) => `<path transform="translate(${xs[i]} 0)" d="${HADREVIN_LETTERS[ch]}"/>`).join('');
  const mark = light
    ? `<mask id="k" maskUnits="userSpaceOnUse" x="0" y="0" width="96" height="96"><rect x="0" y="0" width="96" height="96" fill="#FFFFFF"/><rect x="22" y="20" width="14" height="56" fill="#000000"/><rect x="60" y="20" width="14" height="56" fill="#000000"/><rect x="36" y="41" width="24" height="14" fill="#000000"/></mask>
<rect x="0" y="0" width="96" height="96" rx="10" fill="#FFFFFF" mask="url(#k)"/>`
    : `<rect x="0" y="0" width="96" height="96" rx="10" fill="#0B4EA2"/>
<rect x="22" y="20" width="14" height="56" fill="#FFFFFF"/>
<rect x="60" y="20" width="14" height="56" fill="#FFFFFF"/>
<rect x="36" y="41" width="24" height="14" fill="#E8731A"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="160" viewBox="0 0 480 96">
${mark}
<g transform="translate(132 23.4) scale(1.12) skewX(-10)" fill="none" stroke="${word}" stroke-width="9" stroke-linejoin="miter" stroke-miterlimit="3">${paths}</g>
</svg>`;
}

function wrenholt() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 140" width="520" height="140" role="img" aria-label="Wrenholt Private Bank">
  <title>Wrenholt Private Bank</title>
  <rect x="0" y="10" width="120" height="120" fill="#17382F"/>
  <polyline points="22,38 41,106 60,58 79,106 98,38" fill="none" stroke="#F5F0E6" stroke-width="9" stroke-linejoin="miter" stroke-linecap="butt"/>
  <line x1="18" y1="84" x2="102" y2="84" stroke="#A67C3D" stroke-width="6"/>
  <text x="152" y="80" font-family="'Tiempos Headline','Iowan Old Style',Georgia,serif" font-size="46" letter-spacing="5" fill="#17382F">WRENHOLT</text>
  <line x1="154" y1="94" x2="500" y2="94" stroke="#A67C3D" stroke-width="1.5"/>
  <text x="154" y="118" font-family="'Söhne','Helvetica Neue',sans-serif" font-size="15" letter-spacing="7" fill="#5F6B66">PRIVATE BANK</text>
</svg>`;
}

// The wordmark is outlined from Space Grotesk Medium (weight 600) as the guide's lockup draws it: at a tile
// height of 128 px the wordmark is 79.4 px (0.62 of the tile), tracking -0.02em, its baseline and gap matching
// the guide's page 2 lockup at that tile height; every glyph is a path, so the logo needs no font.
const LUMAQUILL_WORD_PATH = `M149.28 90.85L149.28 35.27L157.46 35.27L157.46 90.85ZM183.03 91.56Q178.58 91.56 175.09 89.58Q171.6 87.59 169.61 83.94Q167.63 80.29 167.63 75.21L167.63 51.71L175.8 51.71L175.8 74.65Q175.8 79.73 178.34 82.16Q180.89 84.58 185.41 84.58Q190.41 84.58 193.47 81.2Q196.53 77.83 196.53 71.48L196.53 51.71L204.71 51.71L204.71 90.85L196.69 90.85L196.69 84.97L195.42 84.97Q194.3 87.36 191.45 89.46Q188.59 91.56 183.03 91.56ZM215.19 90.85L215.19 51.71L223.21 51.71L223.21 56.31L224.48 56.31Q225.59 54.25 228.01 52.66Q230.43 51.07 234.72 51.07Q239.09 51.07 241.75 52.9Q244.41 54.72 245.76 57.42L247.03 57.42Q248.3 54.72 250.92 52.9Q253.54 51.07 258.3 51.07Q263.94 51.07 267.71 54.6Q271.48 58.14 271.48 64.81L271.48 90.85L263.3 90.85L263.3 65.36Q263.3 61.87 261.36 59.92Q259.41 57.98 255.84 57.98Q252.03 57.98 249.73 60.44Q247.42 62.9 247.42 67.51L247.42 90.85L239.24 90.85L239.24 65.36Q239.24 61.87 237.3 59.92Q235.35 57.98 231.78 57.98Q227.97 57.98 225.67 60.44Q223.36 62.9 223.36 67.51L223.36 90.85ZM293.79 91.96Q289.58 91.96 286.29 90.53Q282.99 89.1 281.05 86.32Q279.1 83.55 279.1 79.58Q279.1 73.62 283.35 70.56Q287.6 67.51 294.03 67.51L305.94 67.51L305.94 64.97Q305.94 61.63 303.88 59.53Q301.81 57.42 297.52 57.42Q293.32 57.42 291.09 59.41Q288.87 61.39 288.15 64.57L280.53 62.11Q281.49 59.01 283.59 56.39Q285.69 53.77 289.15 52.18Q292.6 50.59 297.6 50.59Q305.23 50.59 309.59 54.48Q313.96 58.38 313.96 65.52L313.96 81.64Q313.96 84.02 316.18 84.02L319.52 84.02L319.52 90.85L313.4 90.85Q310.7 90.85 308.96 89.42Q307.21 87.99 307.21 85.53L307.21 85.29L305.94 85.29Q305.31 86.56 304.04 88.11Q302.76 89.66 300.3 90.81Q297.84 91.96 293.79 91.96ZM294.98 85.21Q299.83 85.21 302.88 82.39Q305.94 79.58 305.94 74.65L305.94 73.86L294.51 73.86Q291.25 73.86 289.27 75.25Q287.28 76.64 287.28 79.34Q287.28 82.04 289.35 83.62Q291.41 85.21 294.98 85.21ZM355.57 106.73L355.57 85.53L354.3 85.53Q352.95 87.91 349.89 89.94Q346.83 91.96 341.11 91.96Q336.19 91.96 332.06 89.58Q327.93 87.2 325.47 82.71Q323.01 78.23 323.01 71.87L323.01 70.68Q323.01 64.41 325.51 59.88Q328.01 55.36 332.1 52.98Q336.19 50.59 341.11 50.59Q346.83 50.59 349.89 52.66Q352.95 54.72 354.45 57.34L355.72 57.34L355.72 51.71L363.74 51.71L363.74 106.73ZM343.42 84.82Q348.74 84.82 352.19 81.4Q355.65 77.99 355.65 71.64L355.65 70.92Q355.65 64.65 352.19 61.23Q348.74 57.82 343.42 57.82Q338.18 57.82 334.72 61.23Q331.27 64.65 331.27 70.92L331.27 71.64Q331.27 77.99 334.68 81.4Q338.1 84.82 343.42 84.82ZM389.23 91.56Q384.78 91.56 381.29 89.58Q377.8 87.59 375.81 83.94Q373.83 80.29 373.83 75.21L373.83 51.71L382.01 51.71L382.01 74.65Q382.01 79.73 384.55 82.16Q387.09 84.58 391.61 84.58Q396.62 84.58 399.67 81.2Q402.73 77.83 402.73 71.48L402.73 51.71L410.91 51.71L410.91 90.85L402.89 90.85L402.89 84.97L401.62 84.97Q400.51 87.36 397.65 89.46Q394.79 91.56 389.23 91.56ZM421.39 90.85L421.39 51.71L429.57 51.71L429.57 90.85ZM425.52 46.39Q423.14 46.39 421.51 44.84Q419.88 43.29 419.88 40.83Q419.88 38.37 421.51 36.82Q423.14 35.27 425.52 35.27Q427.9 35.27 429.53 36.82Q431.15 38.37 431.15 40.83Q431.15 43.29 429.53 44.84Q427.9 46.39 425.52 46.39ZM440.13 90.85L440.13 35.27L448.3 35.27L448.3 90.85ZM458.87 90.85L458.87 35.27L467.04 35.27L467.04 90.85Z`;
function lumaquill(light) {
  const tile = light ? '#F3EEE3' : '#0B1F1E';
  const bar = light ? '#0B1F1E' : '#F3EEE3';
  const text = light ? '#F3EEE3' : '#0B1F1E';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="478" height="128" viewBox="0 0 478 128"><g transform="scale(2)"><rect width="64" height="64" fill="${tile}"/><rect x="12" y="34" width="40" height="7" fill="${bar}"/><rect x="12" y="46" width="40" height="7" fill="${bar}"/><polygon points="12,20 12,27 42,27 52,17 52,11 38,11 12,20" fill="#FFB020"/></g><path d="${LUMAQUILL_WORD_PATH}" fill="${text}"/></svg>`;
}

export const LOGOS = {
  brimmel: [
    { file: 'logo.svg', svg: brimmel(false), png: 'logo.png', w: 1836, h: 464 },
    { file: 'logo-light.svg', svg: brimmel(true), png: 'logo-light.png', w: 1836, h: 464 },
  ],
  eskerlune: [
    { file: 'logo.svg', svg: eskerlune(false), png: 'logo.png', w: 1780, h: 480 },
    { file: 'logo-light.svg', svg: eskerlune(true), png: 'logo-light.png', w: 1780, h: 480 },
  ],
  tarvenby: [
    { file: 'logo.svg', svg: tarvenby(false), png: 'logo.png', w: 920, h: 200 },
    { file: 'logo-light.svg', svg: tarvenby(true), png: 'logo-light.png', w: 920, h: 200 },
  ],
  hadrevin: [
    { file: 'logo.svg', svg: hadrevin(false), png: 'logo.png', w: 800, h: 160 },
    { file: 'logo-light.svg', svg: hadrevin(true), png: 'logo-light.png', w: 800, h: 160 },
  ],
  wrenholt: [
    { file: 'logo.svg', svg: wrenholt(), png: 'logo.png', w: 1040, h: 280 },
  ],
  lumaquill: [
    { file: 'logo.svg', svg: lumaquill(false), png: 'logo.png', w: 478, h: 128 },
    { file: 'logo-light.svg', svg: lumaquill(true), png: 'logo-light.png', w: 478, h: 128 },
  ],
};
