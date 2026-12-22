// Exports an office sample to pages.pdf through LibreOffice in a temporary profile.
// The committed pages.pdf stay the record; the export is a repeatable maker step, not a byte-equal source.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const WRENHOLT_REPLACEMENTS = [
  ['Tiempos Headline', 'Liberation Serif'],
  ['Söhne', 'Liberation Sans'],
  ['Söhne Mono', 'Liberation Mono'],
];

const SOFFICE_CANDIDATES = [
  '/Applications/LibreOffice.app/Contents/MacOS/soffice',
  '/opt/homebrew/bin/soffice',
  '/usr/local/bin/soffice',
  '/usr/bin/soffice',
  '/usr/bin/libreoffice',
];

const BUNDLED_FONT_DIRS = [
  '/Applications/LibreOffice.app/Contents/Resources/fonts/truetype',
  '/usr/lib/libreoffice/share/fonts/truetype',
];

export function findSoffice() {
  if (Object.hasOwn(process.env, 'SOFFICE')) {
    const chosen = process.env.SOFFICE;
    return chosen && fs.existsSync(chosen) ? chosen : null;
  }
  for (const candidate of SOFFICE_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  for (const name of ['soffice', 'libreoffice']) {
    const result = spawnSync(name, ['--version'], { encoding: 'utf8', timeout: 15000 });
    if (result.status === 0) return name;
  }
  return null;
}

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function fontConfig(fontDirs, cacheDir) {
  const dirs = [...fontDirs, ...BUNDLED_FONT_DIRS].filter((d, i, all) => d && fs.existsSync(d) && all.indexOf(d) === i);
  return `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
${dirs.map((d) => `  <dir>${xml(d)}</dir>`).join('\n')}
  <cachedir>${xml(cacheDir)}</cachedir>
</fontconfig>
`;
}

function replacementProfile(replacements) {
  const pairs = replacements.map(([from, to], i) => `<item oor:path="/org.openoffice.Office.Common/Font/Substitution/FontPairs"><node oor:name="m${i + 1}" oor:op="replace"><prop oor:name="Always" oor:op="fuse"><value>true</value></prop><prop oor:name="OnScreenOnly" oor:op="fuse"><value>false</value></prop><prop oor:name="ReplaceFont" oor:op="fuse"><value>${xml(from)}</value></prop><prop oor:name="SubstituteFont" oor:op="fuse"><value>${xml(to)}</value></prop></node></item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Office.Common/Font/Substitution"><prop oor:name="Replacement" oor:op="fuse"><value>true</value></prop></item>
${pairs}
</oor:items>
`;
}

export function exportPdf({ soffice, input, output, fontDirs = [], replacements = [] }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-export-'));
  const home = path.join(tmp, 'home');
  const profile = path.join(tmp, 'profile');
  const outDir = path.join(tmp, 'out');
  const cache = path.join(tmp, 'cache');
  for (const dir of [home, profile, outDir, cache]) fs.mkdirSync(dir, { recursive: true });
  try {
    const confPath = path.join(tmp, 'fonts.conf');
    fs.writeFileSync(confPath, fontConfig(fontDirs, cache), 'utf8');
    if (replacements.length) {
      const userDir = path.join(profile, 'user');
      fs.mkdirSync(userDir, { recursive: true });
      fs.writeFileSync(path.join(userDir, 'registrymodifications.xcu'), replacementProfile(replacements), 'utf8');
    }
    const result = spawnSync(soffice, [
      '--headless',
      `-env:UserInstallation=${pathToFileURL(profile).href}`,
      '--convert-to', 'pdf',
      '--outdir', outDir,
      path.resolve(input),
    ], {
      encoding: 'utf8',
      timeout: 180000,
      env: { ...process.env, HOME: home, FONTCONFIG_FILE: confPath },
    });
    const produced = path.join(outDir, path.basename(input).replace(/\.[^.]+$/, '.pdf'));
    if (result.error || result.status !== 0 || !fs.existsSync(produced)) {
      throw new Error(`LibreOffice export failed for ${path.basename(input)}: ${(result.error?.message || result.stderr || result.stdout || '').slice(0, 500)}`);
    }
    fs.copyFileSync(produced, output);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
