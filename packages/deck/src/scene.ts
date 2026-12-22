// The sample picture: a library after closing, one arch still lit. Drawn in the general palette, flat.
export const scene = (vb = '0 0 1440 810', label = 'A library at night. Five arches are dark and one is lit, with a reader walking to it.'): string => {
  const W: Record<string, string> = { sky: '#474d79', far: '#545a88', wall: '#6a70a1', trim: '#7f85b1', dark: '#3b4069', lit: '#f8f6f1', path: '#8f95bd', ground: '#3b4069', ink: '#22242a' };
  const arch = (x: number, w: number, top: number, bot: number, c: string) => `<path fill="${c}" d="M${x} ${bot}V${top + w / 2}a${w / 2} ${w / 2} 0 0 1 ${w} 0V${bot}Z"/>`;
  const xs = [330, 490, 650, 810, 970, 1130];
  return `<svg viewBox="${vb}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${label}">
<rect x="-400" y="-400" width="2240" height="1700" fill="${W.sky}"/>
<path fill="${W.far}" d="M-400 660V470h180V400h150v-60h170v90h120v230ZM1290 660V380h130v-70h160v120h260v230Z"/>
<rect x="270" y="250" width="1040" height="410" fill="${W.wall}"/><rect x="246" y="222" width="1088" height="34" rx="6" fill="${W.trim}"/><rect x="300" y="182" width="980" height="40" fill="${W.wall}"/>
${xs.map((x, i) => arch(x, 120, 330, 660, i === 4 ? W.lit! : W.dark!)).join('')}
${xs.map((x, i) => i === 4 ? '' : `<path d="M${x + 60} 332V660M${x} 470h120" stroke="${W.wall}" stroke-width="6"/>`).join('')}
<rect x="-400" y="660" width="2240" height="640" fill="${W.ground}"/>
<path fill="${W.path}" d="M970 660h120l150 320H760Z"/><path fill="${W.trim}" opacity=".5" d="M944 660h172v10H944Z"/>
<rect x="985" y="560" width="90" height="100" rx="8" fill="${W.trim}"/><rect x="975" y="548" width="110" height="16" rx="6" fill="${W.sky}"/>
<circle cx="1030" cy="478" r="19" fill="${W.ink}"/><path d="M998 548v-14a32 32 0 0 1 64 0v14Z" fill="${W.ink}"/>
<g transform="translate(930 640)"><circle cx="0" cy="0" r="17" fill="${W.ink}"/><path d="M-23 94V48a23 23 0 0 1 46 0v46Z" fill="${W.ink}"/><path d="M-11 92-18 150M11 92l9 58" stroke="${W.ink}" stroke-width="13" stroke-linecap="round"/><rect x="18" y="62" width="30" height="40" rx="4" fill="${W.lit}"/></g>
</svg>`;
};
