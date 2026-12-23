#!/usr/bin/env node
// Writes every sample company's source file and logos from the data in this folder.
// Usage: node checks/samples/companies/make.mjs [brimmel eskerlune tarvenby hadrevin wrenholt lumaquill]
// Node's standard library only; Chrome is used here to rasterise logos and print Lumaquill's PDF.
// When LibreOffice is present, the office samples are also exported to pages.pdf.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { zip, screenshot, printPdf } from './lib/ooxml.mjs';
import { LOGOS } from './lib/logos.mjs';
import { findSoffice, exportPdf, WRENHOLT_REPLACEMENTS } from './export.mjs';
import { cleanOoxmlParts, cleanPdfMetadata, normalizePdfIdentity } from '../lib/metadata.mjs';

// Fixed identity and dates for exported PDFs so the maker writes the same bytes on each run.
const PDF_IDENTITY = { isoDate: '2026-12-22T00:00:00+00:00', pdfDate: "D:20261222000000+00'00'", id: '20261222000000000000000000000001', checksum: '20261222000000000000000000000001' };

const here = import.meta.dirname;
const args = process.argv.slice(2);
const ids = args.length ? args : ['brimmel', 'eskerlune', 'tarvenby', 'hadrevin', 'wrenholt', 'lumaquill'];

function writeLogos(id) {
  const dir = path.join(here, id);
  for (const logo of LOGOS[id] || []) {
    fs.writeFileSync(path.join(dir, logo.file), logo.svg);
    const face = logo.font
      ? `<style>@font-face{font-family:'Space Grotesk';src:url('${pathToFileURL(path.join(dir, 'fonts', logo.font)).href}') format('truetype');font-weight:${logo.weight};font-style:normal}</style>`
      : '';
    const html = `<!doctype html><meta charset=utf-8>${face}<style>html,body{margin:0;background:transparent}svg{display:block;width:${logo.w}px;height:${logo.h}px}</style>${logo.svg}`;
    screenshot(html, logo.w, logo.h, path.join(dir, logo.png));
    console.log('wrote', path.join(id, logo.file), path.join(id, logo.png));
  }
}

async function writePptxLike(id) {
  const mod = await import(`./lib/${id}.mjs`);
  const dir = path.join(here, id);
  const parts = mod.parts();
  for (const [part, rel] of Object.entries(mod.media)) parts[part] = fs.readFileSync(path.join(dir, rel));
  fs.writeFileSync(path.join(dir, mod.file), zip(cleanOoxmlParts(parts)));
  console.log('wrote', path.join(id, mod.file));
  return mod;
}

function exportLibreOffice(id, sourceFile) {
  const pages = path.join(id, 'pages.pdf');
  const soffice = findSoffice();
  if (!soffice) {
    console.log('skipped LibreOffice export of', pages, '(LibreOffice not found)');
    return;
  }
  exportPdf({
    soffice,
    input: path.join(here, id, sourceFile),
    output: path.join(here, id, 'pages.pdf'),
    fontDirs: [path.join(here, id, 'fonts')],
    replacements: id === 'wrenholt' ? WRENHOLT_REPLACEMENTS : [],
  });
  const pdf = path.join(here, id, 'pages.pdf');
  fs.writeFileSync(pdf, cleanPdfMetadata(normalizePdfIdentity(fs.readFileSync(pdf), PDF_IDENTITY)));
  console.log('exported', pages);
}

async function writeLumaquill() {
  const mod = await import('./lib/lumaquill.mjs');
  const dir = path.join(here, 'lumaquill');
  const font = (f) => pathToFileURL(path.join(dir, 'fonts', f)).href;
  const html = mod.html({
    spaceMedium: font('SpaceGrotesk-Medium.ttf'), spaceRegular: font('SpaceGrotesk-Regular.ttf'),
    serifRegular: font('SourceSerif4-Regular.ttf'), serifItalic: font('SourceSerif4-It.ttf'), serifBold: font('SourceSerif4-Bold.ttf'),
    monoRegular: font('JetBrainsMono-Regular.ttf'), monoBold: font('JetBrainsMono-Bold.ttf'),
  });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-lumaquill-'));
  try {
    const page = path.join(tmp, 'lumaquill.html');
    fs.writeFileSync(page, html);
    const out = path.join(dir, mod.file);
    printPdf(page, out);
    const clean = cleanPdfMetadata(fs.readFileSync(out));
    fs.writeFileSync(out, clean);
    fs.writeFileSync(path.join(dir, 'pages.pdf'), clean);
    console.log('wrote', path.join('lumaquill', mod.file), path.join('lumaquill', 'pages.pdf'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

for (const id of ids) {
  writeLogos(id);
  if (id === 'lumaquill') {
    await writeLumaquill();
  } else {
    const mod = await writePptxLike(id);
    exportLibreOffice(id, mod.file);
  }
}
