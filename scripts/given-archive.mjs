// The given-downloads archive for a sample company: one folder <id>/ holding the company's file, its page export,
// the Latin font files its look was read with and their licences, the logos where the sample set reads them with
// --logo, the photograph sources for a file that holds pictures, and a README. Fixed names, order and dates give
// the same bytes on every run.
import fs from 'node:fs';
import path from 'node:path';
import { zip } from '../checks/samples/companies/lib/ooxml.mjs';

export function hanFontFiles(companiesDir) {
  const dir = path.join(companiesDir, 'fonts-han');
  return new Set(fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(ttf|otf|woff2?)$/i.test(f)) : []);
}

export function isHanFace(face, hanFonts) {
  return (face.weights ?? []).some((w) => w.file?.value && hanFonts.has(path.basename(w.file.value)));
}

// The company's own Latin font files and licences that the look's faces use. Stand-in faces are ours, and the
// Chinese faces from fonts-han/ are left out for their size.
export function givenFonts(dir, lookJson, hanFonts) {
  const fonts = new Set();
  const licences = new Set();
  const familiesByLicence = new Map();
  for (const face of lookJson.material?.faces ?? []) {
    if (face.standIn?.value === true || isHanFace(face, hanFonts)) continue;
    for (const w of face.weights ?? []) {
      const file = w.file?.value ? path.basename(w.file.value) : null;
      if (file && fs.existsSync(path.join(dir, 'fonts', file))) fonts.add(file);
      const licence = w.licence?.value ? path.basename(w.licence.value) : null;
      if (licence && fs.existsSync(path.join(dir, 'fonts', licence))) {
        licences.add(licence);
        if (!familiesByLicence.has(licence)) familiesByLicence.set(licence, new Set());
        familiesByLicence.get(licence).add(face.family?.value ?? '');
      }
    }
  }
  return { fonts: [...fonts].sort(), licences: [...licences].sort(), familiesByLicence };
}

function readmeText({ id, name, kind, sampleFile, hasPages, fonts, licences, familiesByLicence, logos, photoSources }) {
  const lines = [];
  lines.push(`${name} is an invented company. The files in this folder are samples made for zz-deck.`, '');
  lines.push('Files:');
  const own = kind === 'pptx' ? "the company's PowerPoint template file"
    : kind === 'docx' ? "the company's Word document template file"
      : id === 'lumaquill' ? "the company's brand guidelines PDF; page 6 shows examples of its slides"
        : "the company's PDF file";
  lines.push(`- ${sampleFile} - ${own}.`);
  if (hasPages) lines.push("- pages.pdf - a PDF export of the same file, for reading the look's page pictures and measurements.");
  if (!fonts.length && !licences.length) {
    lines.push("- No font files were handed over for this sample; the look uses zz-deck's stand-in faces for the faces named in the file.");
  } else {
    for (const f of fonts) lines.push(`- fonts/${f} - a Latin font file.`);
    for (const l of licences) {
      const families = [...(familiesByLicence.get(l) ?? [])].filter(Boolean).sort();
      lines.push(`- fonts/${l} - the licence${families.length ? ` for ${families.join(' and ')}` : ''}.`);
    }
  }
  for (const logo of logos) {
    const dark = /^logo-light\./i.test(logo);
    const ext = path.extname(logo).slice(1).toUpperCase();
    lines.push(`- ${logo} - the logo for ${dark ? 'dark' : 'light'} grounds, ${ext}.`);
  }
  if (photoSources) lines.push(`- photos/SOURCES.md - the sources and licences of the photographs inside ${sampleFile}.`);
  lines.push('- README.txt - this file.', '');
  lines.push("Chinese text takes the computer's own Chinese face; no Chinese font file is included in this archive.", '');
  lines.push('To learn this look, give an agent this line:', '');
  lines.push('Run npx zz-deck@latest skill --global, then follow the zz-deck skill it installs to learn the look of the template in this folder.');
  return lines.join('\n') + '\n';
}

export function buildGivenArchive({ id, dir, sample, kind, lookJson, hanFonts, logosRead, photoSources }) {
  const parts = {};
  const addFile = (name, file) => { parts[`${id}/${name}`] = fs.readFileSync(file); };
  const addText = (name, text) => { parts[`${id}/${name}`] = Buffer.from(text, 'utf8'); };
  addFile(sample.file, path.join(dir, sample.file));
  const hasPages = kind !== 'pdf' && fs.existsSync(path.join(dir, 'pages.pdf'));
  if (kind !== 'pdf' && !hasPages) throw new Error(`${id}: pages.pdf is missing`);
  if (hasPages) addFile('pages.pdf', path.join(dir, 'pages.pdf'));
  const { fonts, licences, familiesByLicence } = givenFonts(dir, lookJson, hanFonts);
  for (const f of fonts) addFile(`fonts/${f}`, path.join(dir, 'fonts', f));
  for (const l of licences) addFile(`fonts/${l}`, path.join(dir, 'fonts', l));
  const logos = logosRead?.length
    ? fs.readdirSync(dir).filter((f) => /^logo.*\.(svg|png)$/i.test(f)).sort()
    : [];
  for (const logo of logos) addFile(logo, path.join(dir, logo));
  if (photoSources) addFile('photos/SOURCES.md', path.join(dir, 'photos', 'SOURCES.md'));
  addText('README.txt', readmeText({
    id, name: lookJson.source?.name || id, kind, sampleFile: sample.file, hasPages,
    fonts, licences, familiesByLicence, logos, photoSources,
  }));
  for (const name of Object.keys(parts)) {
    if (!name.startsWith(`${id}/`) || name.split('/').some((p) => p === '' || p === '.' || p === '..')) {
      throw new Error(`${id}: archive entry leaves its folder: ${name}`);
    }
  }
  const buffer = zip(parts);
  if (!zip(parts).equals(buffer)) throw new Error(`${id}: archive bytes differ on a second build`);
  return { buffer, fonts, licences, logos, hasPages };
}

// Compare the look read once from the company's folder with the look read from the archive alone: the colours,
// Latin faces, logos and frames must match, and each Latin face's font and licence and each logo picture byte for byte.
export function compareGivenLooks({ sampleLook, sampleDir, proofLook, proofDir, hanFonts }) {
  const problems = [];
  const canon = (v) => {
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === 'object') {
      const out = {};
      for (const k of Object.keys(v).sort()) out[k] = canon(v[k]);
      return out;
    }
    return v;
  };
  const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
  const eq = (label, a, b) => { if (!same(a, b)) problems.push(label); };
  eq('colours', sampleLook.material?.colors, proofLook.material?.colors);
  eq('theme colours', sampleLook.material?.theme, proofLook.material?.theme);
  eq('text pairs', sampleLook.material?.textPairs, proofLook.material?.textPairs);
  eq('colour roles', sampleLook.material?.parts, proofLook.material?.parts);
  eq('frames', sampleLook.frame, proofLook.frame);
  const latin = (look) => (look.material?.faces ?? []).filter((f) => !isHanFace(f, hanFonts));
  eq('Latin faces', latin(sampleLook), latin(proofLook));
  eq('logos', sampleLook.material?.logos, proofLook.material?.logos);
  eq('stacks', sampleLook.material?.stacks, proofLook.material?.stacks);
  const sameFile = (rel) => {
    const a = path.join(sampleDir, rel), b = path.join(proofDir, rel);
    return fs.existsSync(a) && fs.existsSync(b) && fs.readFileSync(a).equals(fs.readFileSync(b));
  };
  for (const face of latin(proofLook)) for (const w of face.weights ?? []) {
    for (const key of ['file', 'licence']) {
      const v = w[key]?.value;
      if (v && !sameFile(v)) problems.push(`font ${v}`);
    }
  }
  for (const logo of Object.values(proofLook.material?.logos ?? {})) {
    const v = logo?.value?.file;
    if (v && !sameFile(v)) problems.push(`logo ${v}`);
  }
  return [...new Set(problems)];
}
