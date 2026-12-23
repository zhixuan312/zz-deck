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

// The wordmark is outlined from Space Grotesk Medium at 60 px (baseline y=82, x=152, tracking -1.5) so the logo
// needs no font on a reader's machine; every glyph is a path.
const LUMAQUILL_WORD_PATH = `M156.56 82V40H162.74V82Z M181.76 82.54Q178.4 82.54 175.76 81.04Q173.12 79.54 171.62 76.78Q170.12 74.02 170.12 70.18V52.42H176.3V69.76Q176.3 73.6 178.22 75.43Q180.14 77.26 183.56 77.26Q187.34 77.26 189.65 74.71Q191.96 72.16 191.96 67.36V52.42H198.14V82H192.08V77.56H191.12Q190.28 79.36 188.12 80.95Q185.96 82.54 181.76 82.54Z M205.76 82V52.42H211.82V55.9H212.78Q213.62 54.34 215.45 53.14Q217.28 51.94 220.52 51.94Q223.82 51.94 225.83 53.32Q227.84 54.7 228.86 56.74H229.82Q230.78 54.7 232.76 53.32Q234.74 51.94 238.34 51.94Q242.6 51.94 245.45 54.61Q248.3 57.28 248.3 62.32V82H242.12V62.74Q242.12 60.1 240.65 58.63Q239.18 57.16 236.48 57.16Q233.6 57.16 231.86 59.02Q230.12 60.88 230.12 64.36V82H223.94V62.74Q223.94 60.1 222.47 58.63Q221 57.16 218.3 57.16Q215.42 57.16 213.68 59.02Q211.94 60.88 211.94 64.36V82Z M264.86 82.84Q261.68 82.84 259.19 81.76Q256.7 80.68 255.23 78.58Q253.76 76.48 253.76 73.48Q253.76 68.98 256.97 66.67Q260.18 64.36 265.04 64.36H274.04V62.44Q274.04 59.92 272.48 58.33Q270.92 56.74 267.68 56.74Q264.5 56.74 262.82 58.24Q261.14 59.74 260.6 62.14L254.84 60.28Q255.56 57.94 257.15 55.96Q258.74 53.98 261.35 52.78Q263.96 51.58 267.74 51.58Q273.5 51.58 276.8 54.52Q280.1 57.46 280.1 62.86V75.04Q280.1 76.84 281.78 76.84H284.3V82H279.68Q277.64 82 276.32 80.92Q275 79.84 275 77.98V77.8H274.04Q273.56 78.76 272.6 79.93Q271.64 81.1 269.78 81.97Q267.92 82.84 264.86 82.84ZM265.76 77.74Q269.42 77.74 271.73 75.61Q274.04 73.48 274.04 69.76V69.16H265.4Q262.94 69.16 261.44 70.21Q259.94 71.26 259.94 73.3Q259.94 75.34 261.5 76.54Q263.06 77.74 265.76 77.74Z M311.96 94V77.98H311Q309.98 79.78 307.67 81.31Q305.36 82.84 301.04 82.84Q297.32 82.84 294.2 81.04Q291.08 79.24 289.22 75.85Q287.36 72.46 287.36 67.66V66.76Q287.36 62.02 289.25 58.6Q291.14 55.18 294.23 53.38Q297.32 51.58 301.04 51.58Q305.36 51.58 307.67 53.14Q309.98 54.7 311.12 56.68H312.08V52.42H318.14V94ZM302.78 77.44Q306.8 77.44 309.41 74.86Q312.02 72.28 312.02 67.48V66.94Q312.02 62.2 309.41 59.62Q306.8 57.04 302.78 57.04Q298.82 57.04 296.21 59.62Q293.6 62.2 293.6 66.94V67.48Q293.6 72.28 296.18 74.86Q298.76 77.44 302.78 77.44Z M337.1 82.54Q333.74 82.54 331.1 81.04Q328.46 79.54 326.96 76.78Q325.46 74.02 325.46 70.18V52.42H331.64V69.76Q331.64 73.6 333.56 75.43Q335.48 77.26 338.9 77.26Q342.68 77.26 344.99 74.71Q347.3 72.16 347.3 67.36V52.42H353.48V82H347.42V77.56H346.46Q345.62 79.36 343.46 80.95Q341.3 82.54 337.1 82.54Z M361.1 82V52.42H367.28V82ZM364.22 48.4Q362.42 48.4 361.19 47.23Q359.96 46.06 359.96 44.2Q359.96 42.34 361.19 41.17Q362.42 40 364.22 40Q366.02 40 367.25 41.17Q368.48 42.34 368.48 44.2Q368.48 46.06 367.25 47.23Q366.02 48.4 364.22 48.4Z M374.96 82V40H381.14V82Z M388.82 82V40H395V82Z`;
function lumaquill(light) {
  const tile = light ? '#F3EEE3' : '#0B1F1E';
  const bar = light ? '#0B1F1E' : '#F3EEE3';
  const text = light ? '#F3EEE3' : '#0B1F1E';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="430" height="128" viewBox="0 0 430 128"><g transform="scale(2)"><rect width="64" height="64" fill="${tile}"/><rect x="12" y="34" width="40" height="7" fill="${bar}"/><rect x="12" y="46" width="40" height="7" fill="${bar}"/><polygon points="12,20 12,27 42,27 52,17 52,11 38,11 12,20" fill="#FFB020"/></g><path d="${LUMAQUILL_WORD_PATH}" fill="${text}"/></svg>`;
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
    { file: 'logo.svg', svg: lumaquill(false), png: 'logo.png', w: 430, h: 128 },
    { file: 'logo-light.svg', svg: lumaquill(true), png: 'logo-light.png', w: 430, h: 128 },
  ],
};
