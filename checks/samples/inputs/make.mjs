#!/usr/bin/env node
// Writes every fictional input fixture under checks/samples/inputs from the content modules in lib/.
// Usage: node checks/samples/inputs/make.mjs [brimmel eskerlune tarvenby hadrevin wrenholt lumaquill]
// Reuses the company maker's deterministic zip and LibreOffice PDF helpers; two runs write the same bytes.
import fs from 'node:fs';
import path from 'node:path';
import { makeDocx } from './lib/docx.mjs';
import { makePptx } from './lib/pptx.mjs';
import { findSoffice, exportPdf } from '../companies/export.mjs';
import { cleanPdfMetadata } from '../lib/metadata.mjs';

const here = import.meta.dirname;
const root = path.resolve(here, '../..');
const args = process.argv.slice(2);
const all = ['brimmel', 'eskerlune', 'tarvenby', 'hadrevin', 'wrenholt', 'lumaquill'];
const ids = args.length ? args : all;
const langs = ['zh-CN', 'en-US'];
const fontDirs = [path.join(root, 'samples/companies/fonts-han')];

const EMPTY = {
  'en-US': '# A talk I would like to give\n',
  'zh-CN': '# 我想做的一次分享\n',
};

function normalizePdf(file) {
  const before = fs.readFileSync(file).toString('latin1');
  const id = '20270201000000000000000000000001';
  const after = before
    .replace(/D:\d{14}[+-]\d{2}'\d{2}'/g, "D:20270201000000+00'00'")
    .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}/g, '2027-02-01T00:00:00+00:00')
    .replace(/\/ID\s*\[\s*<[0-9A-Fa-f]{32}>\s*<[0-9A-Fa-f]{32}>\s*\]/g, `/ID [ <${id}>\n<${id}> ]`)
    .replace(/\/DocChecksum\s*\/[0-9A-Fa-f]{32}/g, `/DocChecksum /${id}`);
  if (after.length !== before.length) throw new Error(`normalising PDF metadata changed the length of ${path.basename(file)}`);
  fs.writeFileSync(file, Buffer.from(after, 'latin1'));
}

const soffice = findSoffice();
if (!soffice) throw new Error('LibreOffice is needed to export long.pdf from long.docx');

for (const id of ids) {
  const mod = (await import(`./lib/${id}.mjs`)).default;
  for (const lang of langs) {
    const dir = path.join(here, id, lang);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'brief.md'), mod.brief[lang] + '\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'notes.txt'), mod.notes[lang] + '\n', 'utf8');
    const pptx = makePptx({ title: mod.name[lang], lang, slides: mod.slides[lang] });
    fs.writeFileSync(path.join(dir, 'plain.pptx'), pptx);
    const docx = makeDocx({ ...mod.report[lang], lang });
    const docxPath = path.join(dir, 'long.docx');
    const pdfPath = path.join(dir, 'long.pdf');
    fs.writeFileSync(docxPath, docx);
    exportPdf({ soffice, input: docxPath, output: pdfPath, fontDirs });
    normalizePdf(pdfPath);
    fs.writeFileSync(pdfPath, cleanPdfMetadata(fs.readFileSync(pdfPath)));
    console.log('wrote', path.join(id, lang, 'brief.md'), 'notes.txt', 'plain.pptx', 'long.docx', 'long.pdf');
  }
  console.log('wrote', path.join(id), 'both languages');
}

for (const lang of langs) {
  const dir = path.join(here, lang);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'empty.md'), EMPTY[lang], 'utf8');
  console.log('wrote', path.join(lang, 'empty.md'));
}
