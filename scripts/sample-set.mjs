import { useEmptyDeckHome } from '../checks/deck-home.mjs';
useEmptyDeckHome();
// sample-set: one command makes the demo's samples from the agreed sample article: our look and the six company
// looks, in zh-CN and en-US (14 decks), each built, checked with shots, and for a company look proved; writes
// manifest.json with relative paths, origins and check results, and one given/<id>.zip for each company look with
// everything it handed over, proved from the archive alone. Two runs from one tree give the same bytes except
// pictures.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { chromium } from '@playwright/test';
import { buildGivenArchive, compareGivenLooks, hanFontFiles } from './given-archive.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
process.chdir(ROOT);
const { fontArgsFor, attachCompanyFonts } = await import(pathToFileURL(path.join(ROOT, 'checks/company-fonts.mjs')).href);

const SAMPLE = path.join(ROOT, 'checks/samples/sample-set');
const COMPANIES = path.join(ROOT, 'checks/samples/companies');
const LANGS = ['en-US', 'zh-CN'];
const ORIGINS = ['read', 'measured', 'chosen', 'ours', 'given'];

function usage(message) {
  if (message) console.error(`sample-set: ${message}`);
  console.error('usage: node scripts/sample-set.mjs --out <dir> [--pack <zz-deck tarball>]');
  process.exit(2);
}
function parseArgs(argv) {
  const args = { out: null, pack: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') usage();
    if (a === '--out') { if (i + 1 >= argv.length) usage('--out needs a folder'); args.out = argv[++i]; continue; }
    if (a === '--pack') { if (i + 1 >= argv.length) usage('--pack needs a tarball'); args.pack = argv[++i]; continue; }
    if (a.startsWith('--out=')) { args.out = a.slice(6); continue; }
    if (a.startsWith('--pack=')) { args.pack = a.slice(7); continue; }
    usage(`unknown argument: ${a}`);
  }
  if (!args.out) usage('--out is required');
  return args;
}
const args = parseArgs(process.argv.slice(2));
const OUT = path.resolve(args.out);
const rel = (file) => path.relative(OUT, file).split(path.sep).join('/');

function run(cmd, cmdArgs, cwd = ROOT, opts = {}) {
  const r = spawnSync(cmd, cmdArgs, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
  return { status: r.status ?? -1, out: (r.stdout || '') + (r.stderr || ''), error: r.error };
}
function must(cmd, cmdArgs, cwd = ROOT, opts = {}) {
  const r = run(cmd, cmdArgs, cwd, opts);
  if (r.status !== 0) throw new Error(`${cmd} ${cmdArgs.join(' ')} failed (${r.status}):\n${r.out.trim().slice(-2000)}`);
  return r;
}
function clean(text) {
  let s = String(text);
  for (const p of [OUT, ROOT, os.tmpdir(), os.homedir()]) if (p) s = s.split(p).join('<path>');
  try { const u = os.userInfo().username; if (u) s = s.split(u).join('<user>'); } catch {}
  try { const h = os.hostname(); if (h) s = s.split(h).join('<host>'); } catch {}
  return s;
}


// A minimal font name-table reader: the family a font file really draws (TTF, OTF, WOFF and WOFF2).
const FONT_KNOWN_TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep',
  'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS',
  'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln',
  'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf',
  'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];
function parseNameTable(t) {
  const count = t.readUInt16BE(2), strOff = t.readUInt16BE(4);
  let family = null, typographic = null;
  for (let i = 0; i < count; i++) {
    const r = 6 + i * 12;
    const platform = t.readUInt16BE(r), lang = t.readUInt16BE(r + 4), nameID = t.readUInt16BE(r + 6);
    if (nameID !== 1 && nameID !== 16) continue;
    const raw = t.subarray(strOff + t.readUInt16BE(r + 10), strOff + t.readUInt16BE(r + 10) + t.readUInt16BE(r + 8));
    let text;
    if (platform === 3 || platform === 0) {
      const b = Buffer.from(raw);
      for (let j = 0; j + 1 < b.length; j += 2) { const x = b[j]; b[j] = b[j + 1]; b[j + 1] = x; }
      text = b.toString('utf16le');
    } else text = raw.toString('latin1');
    if (platform === 3 && lang === 0x409) {
      if (nameID === 16) typographic = text; else if (family === null) family = text;
    } else if (nameID === 16 && typographic === null) typographic = text;
    else if (nameID === 1 && family === null) family = text;
  }
  return typographic ?? family;
}
function fontFamily(data) {
  const sig = data.toString('latin1', 0, 4);
  if (sig === 'wOFF') {
    const num = data.readUInt16BE(12);
    for (let i = 0, off = 44; i < num; i++, off += 20) {
      if (data.toString('latin1', off, off + 4) !== 'name') continue;
      const offset = data.readUInt32BE(off + 4), compLen = data.readUInt32BE(off + 8), origLen = data.readUInt32BE(off + 12);
      const raw = data.subarray(offset, offset + compLen);
      return parseNameTable(compLen === origLen ? raw : zlib.inflateSync(raw));
    }
    return null;
  }
  if (sig === 'wOF2') {
    const num = data.readUInt16BE(12), totalCompressedSize = data.readUInt32BE(20);
    let dir = 48;
    const readBase = () => {
      let v = 0;
      for (let i = 0; i < 5; i++) { const b = data[dir++]; v = (v << 7) | (b & 0x7f); if (!(b & 0x80)) return v; }
      throw new Error('bad WOFF2 base-128 number');
    };
    const tables = [];
    for (let i = 0; i < num; i++) {
      const flags = data[dir++], tagIdx = flags & 0x3f, tv = (flags >> 6) & 3;
      let tag;
      if (tagIdx === 63) { tag = data.toString('latin1', dir, dir + 4); dir += 4; } else tag = FONT_KNOWN_TAGS[tagIdx];
      const origLen = readBase();
      const transformed = tag === 'glyf' || tag === 'loca' ? tv === 0 : tv !== 0;
      const len = transformed ? readBase() : origLen;
      tables.push({ tag, len });
    }
    const raw = zlib.brotliDecompressSync(data.subarray(dir, dir + totalCompressedSize));
    let pos = 0;
    for (const t of tables) {
      if (t.tag === 'name') return parseNameTable(raw.subarray(pos, pos + t.len));
      pos += t.len;
    }
    return null;
  }
  const num = data.readUInt16BE(4);
  for (let i = 0; i < num; i++) {
    const off = 12 + i * 16;
    if (data.toString('latin1', off, off + 4) !== 'name') continue;
    const offset = data.readUInt32BE(off + 8), len = data.readUInt32BE(off + 12);
    return parseNameTable(data.subarray(offset, offset + len));
  }
  return null;
}
function faceFamily(face, templateDir, cache) {
  const file = (face.weights ?? []).map((w) => w.file?.value).find(Boolean);
  if (!file) return face.family.value;
  const abs = path.join(templateDir, file);
  if (!cache.has(abs)) {
    try { cache.set(abs, fontFamily(fs.readFileSync(abs)) || ''); } catch { cache.set(abs, ''); }
  }
  return cache.get(abs) || face.family.value;
}
function firstStackFamily(value) {
  return String(value ?? '').split(',')[0].trim().replace(/^["']|["']$/g, '').replace(/\\(.)/g, '$1').trim();
}
function chooseFace(look, templateDir, role, cache, heading) {
  const m = look.material;
  const stackName = role === 'heading' ? m.parts?.title?.face?.value : 'sans';
  const first = firstStackFamily(m.stacks?.[stackName]?.value ?? m.stacks?.sans?.value);
  const weight = String(role === 'heading' ? m.parts?.title?.weight?.value : m.parts?.label?.weight?.value);
  let candidates = (m.faces ?? []).filter((f) => f.family?.value === first || faceFamily(f, templateDir, cache) === first);
  if (!candidates.length) return (m.faces ?? [])[0];
  const hasWeight = (f) => (f.weights ?? []).some((w) => String(w.weight?.value ?? w.weight) === weight);
  const withWeight = candidates.filter(hasWeight);
  if (withWeight.length) candidates = withWeight;
  if (candidates.length > 1 && role === 'text' && heading) {
    const others = candidates.filter((f) => f !== heading);
    if (others.length) candidates = others;
    candidates = [...candidates].sort((a, b) => (b.weights?.length ?? 0) - (a.weights?.length ?? 0));
  }
  return candidates[0];
}
function collectOrigins(v, into) {
  if (Array.isArray(v)) { for (const x of v) collectOrigins(x, into); return; }
  if (!v || typeof v !== 'object') return;
  if (typeof v.from === 'string' && ORIGINS.includes(v.from)) into.add(v.from);
  for (const [k, x] of Object.entries(v)) if (k !== 'from') collectOrigins(x, into);
}
function faceFact(look, templateDir, face, cache) {
  const family = faceFamily(face, templateDir, cache);
  const weightOrigins = [...new Set((face.weights ?? []).map((w) => w.weight?.from).filter((x) => ORIGINS.includes(x)))];
  const familyFrom = family !== face.family.value ? (face.weights?.[0]?.file?.from ?? 'ours') : face.family.from;
  const standsFor = face.standsFor?.value ?? null;
  const origins = new Set([familyFrom, ...weightOrigins]);
  if (standsFor !== null && face.standsFor?.from) origins.add(face.standsFor.from);
  return { from: familyFrom, ...(origins.size > 1 ? { mixed: true } : {}),
    value: { family, weights: (face.weights ?? []).length, standsFor } };
}
function factsFor(look, templateDir) {
  const cache = new Map();
  const heading = chooseFace(look, templateDir, 'heading', cache, null);
  const text = chooseFace(look, templateDir, 'text', cache, heading);
  const kindsPresent = ['cover', 'section', 'content', 'dark'].filter((k) => look.frame?.kinds && Object.hasOwn(look.frame.kinds, k));
  const kindOrigins = new Set();
  for (const k of kindsPresent) collectOrigins(look.frame.kinds[k], kindOrigins);
  const frameFrom = look.frame.kinds?.content?.body?.from ?? kindsPresent.map((k) => look.frame.kinds[k]?.body?.from).find(Boolean) ?? [...kindOrigins][0] ?? 'ours';
  const ck = look.frame.kinds.content;
  const [bx, by, bw, bh] = ck.body.box;
  let rounded = false, roundedFrom = null;
  for (const s of ck.shapes ?? []) {
    const box = s.rect?.box, radius = parseFloat(String(s.radius?.value ?? ''));
    if (!box || !(radius > 0)) continue;
    if (box[0] <= bx && box[1] <= by && box[0] + box[2] >= bx + bw && box[1] + box[3] >= by + bh) {
      rounded = true; roundedFrom = s.radius?.from ?? s.fill?.from ?? s.rect?.from ?? null; break;
    }
  }
  const areaOrigins = new Set([ck.body.from]);
  if (roundedFrom) areaOrigins.add(roundedFrom);
  const form = (id, key) => ({ id, from: look.material.forms[key].from, value: { form: look.material.forms[key].value } });
  return [
    { id: 'headingFace', ...faceFact(look, templateDir, heading, cache) },
    { id: 'textFace', ...faceFact(look, templateDir, text, cache) },
    { id: 'frames', from: frameFrom, ...(kindOrigins.size > 1 ? { mixed: true } : {}), value: { kinds: kindsPresent } },
    { id: 'contentArea', from: ck.body.from, ...(areaOrigins.size > 1 ? { mixed: true } : {}),
      value: { width: bw, height: bh, canvas: [...look.frame.canvas], rounded } },
    form('numbers', 'numbers'),
    form('table', 'table'),
  ];
}
function pptxCounts(file) {
  const buf = fs.readFileSync(file);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return { layouts: null, slides: null };
  const count = buf.readUInt16LE(eocd + 10);
  let pos = buf.readUInt32LE(eocd + 16);
  let layouts = 0, slides = 0;
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const nameLen = buf.readUInt16LE(pos + 28), extra = buf.readUInt16LE(pos + 30), comment = buf.readUInt16LE(pos + 32);
    const name = buf.toString('utf8', pos + 46, pos + 46 + nameLen);
    if (/^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(name)) layouts++;
    if (/^ppt\/slides\/slide\d+\.xml$/.test(name)) slides++;
    pos += 46 + nameLen + extra + comment;
  }
  return { layouts, slides };
}
function pagePictures(template) {
  const dir = path.join(template, 'theirs');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^page-\d+\.png$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))
    .map((f) => rel(path.join(dir, f)));
}

// A fresh temporary project with zz-deck installed from the tarball (or built and packed from this tree).
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-sample-set-')));
let PROJECT, browser;
try {
  let tarball;
  if (args.pack) {
    tarball = path.resolve(args.pack);
    if (!fs.existsSync(tarball) || !fs.statSync(tarball).isFile()) throw new Error(`--pack file not found: ${args.pack}`);
  } else {
    must('npm', ['run', 'build'], ROOT);
    must('npm', ['pack', '--ignore-scripts', '--pack-destination', TMP], path.join(ROOT, 'packages/deck'));
    const name = fs.readdirSync(TMP).find((f) => /\.tgz$/.test(f));
    if (!name) throw new Error('npm pack did not write a tarball');
    tarball = path.join(TMP, name);
  }
  PROJECT = path.join(TMP, 'project');
  fs.mkdirSync(PROJECT, { recursive: true });
  fs.writeFileSync(path.join(PROJECT, 'package.json'), '{"name":"zz-deck-sample-set","private":true}\n');
  must('npm', ['install', '--no-audit', '--no-fund', tarball], PROJECT);
  const zz = (cliArgs, opts = {}) => run('npx', ['--no-install', 'zz-deck', ...cliArgs], PROJECT, opts);
  const zzMust = (cliArgs, opts = {}) => {
    const r = zz(cliArgs, opts);
    if (r.status !== 0) throw new Error(`zz-deck ${cliArgs.join(' ')} failed (${r.status}):\n${r.out.trim().slice(-2000)}`);
    return r;
  };

  const versionOut = zzMust(['--version']).out.trim();
  const version = versionOut.split(/\s+/).pop();
  const readHelp = zz(['template', 'read', '--help']).out;
  const slidesOption = /--slides\b/.test(readHelp);
  const { readZip } = await import(pathToFileURL(path.join(PROJECT, 'node_modules/zz-deck/dist/template/zip.js')).href);
  const hanFonts = hanFontFiles(COMPANIES);

  fs.mkdirSync(OUT, { recursive: true });
  fs.rmSync(path.join(OUT, 'article'), { recursive: true, force: true });
  fs.rmSync(path.join(OUT, 'given'), { recursive: true, force: true });
  for (const dir of ['ours', ...fs.readdirSync(COMPANIES, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(COMPANIES, e.name, 'facts.md')))
    .map((e) => e.name).sort()]) {
    fs.rmSync(path.join(OUT, dir), { recursive: true, force: true });
  }

  function sampleOf(dir, id) {
    const all = fs.readdirSync(dir).sort();
    const pptx = all.find((f) => /\.pptx?$/i.test(f) || /\.potx$/i.test(f));
    const docx = all.find((f) => /\.docx$/i.test(f) || /\.dotx$/i.test(f));
    const pdf = (id === 'lumaquill' ? all.find((f) => /brand-guidelines\.pdf$/i.test(f)) : undefined)
      ?? all.find((f) => /\.pdf$/i.test(f) && f !== 'pages.pdf');
    if (pptx) return { file: pptx, kind: 'pptx' };
    if (docx) return { file: docx, kind: 'docx' };
    if (pdf) return { file: pdf, kind: 'pdf' };
    return null;
  }
  function countOrigins(look) {
    const counts = Object.fromEntries(ORIGINS.map((k) => [k, 0]));
    (function walk(v) {
      if (Array.isArray(v)) { for (const x of v) walk(x); return; }
      if (!v || typeof v !== 'object') return;
      if (typeof v.from === 'string') {
        if (v.from in counts) counts[v.from]++;
        return;
      }
      for (const x of Object.values(v)) walk(x);
    })(look);
    return counts;
  }
  const sumOrigins = (list) => {
    const out = Object.fromEntries(ORIGINS.map((k) => [k, 0]));
    for (const c of list) for (const k of ORIGINS) out[k] += c[k];
    return out;
  };

  // Every slide picture and the opening-page picture must be there. deck check itself does not fail for a missing
  // picture, so a deck passes the sample set only when it took them all; each missing picture is named.
  function missingPictures(out, shotsDir) {
    const flags = [];
    const add = (name) => {
      const flag = `Missing picture: ${name}`;
      if (!flags.includes(flag)) flags.push(flag);
    };
    const lines = out.split(/\r?\n/).map((l) => l.trim());
    const only = lines.find((l) => /^Pictures: only \d+ of \d+ could be taken\./.test(l));
    const onlyMatch = only && /^Pictures: only \d+ of \d+ could be taken\. Missing: (.+?)\. Open the file/.exec(only);
    const parsed = [];
    if (onlyMatch) for (const item of onlyMatch[1].split(/,\s*/)) if (item.trim()) parsed.push(item.trim());
    const other = lines.find((l) => /^Pictures missing: .+\.$/.test(l));
    if (other) for (const item of other.slice('Pictures missing: '.length, -1).split(/,\s*/)) if (item.trim()) parsed.push(item.trim());
    const measured = /^(\d+) slides measured at /m.exec(out);
    const slideCount = measured ? Number(measured[1]) : 0;
    const present = new Set();
    if (shotsDir && fs.existsSync(shotsDir)) {
      for (const e of fs.readdirSync(shotsDir, { withFileTypes: true })) {
        if (!e.isFile()) continue;
        const m = /^(\d+)-[A-Za-z0-9_-]+\.png$/.exec(e.name);
        if (m) present.add(Number(m[1]));
      }
    }
    const namedMissing = new Set();
    for (let n = 1; n <= slideCount; n++) {
      if (present.has(n)) continue;
      const label = `${String(n).padStart(2, '0')} `;
      const named = parsed.find((p) => p.startsWith(label));
      add(named || String(n).padStart(2, '0'));
      namedMissing.add(named || String(n).padStart(2, '0'));
      namedMissing.add(label.trim());
    }
    for (const item of parsed) {
      if (/^\d+ /.test(item)) {
        if (namedMissing.has(item)) continue;
        const num = Number(item.slice(0, item.indexOf(' ')));
        if (num >= 1 && num <= slideCount && !present.has(num)) continue;
      }
      add(item);
    }
    const docDeck = !/^Handout: this deck has no document/m.test(out);
    if (docDeck && shotsDir && !fs.existsSync(path.join(shotsDir, 'opening.png'))) add('opening.png');
    return flags;
  }

  function checkResult(out, status, shotsDir) {
    const lines = out.split(/\r?\n/);
    const flags = [];
    const notRunLine = lines.find((l) => /^Not run:/.test(l.trim()));
    if (notRunLine) flags.push(clean(notRunLine.trim()));
    const noteKinds = new Set(['Fill', 'Mark', 'Number', 'Label', 'Contrast note', 'Fit note', 'Not drawn']);
    let inNotes = false;
    for (const raw of lines) {
      const line = raw.trimEnd();
      if (/^Notes\. /.test(line)) { inNotes = true; continue; }
      if (!inNotes) {
        let m = /^\s+\d{2}\s+\S+\s+([A-Za-z][A-Za-z ]*):\s+(.*)$/.exec(line);
        if (m) {
          if (!noteKinds.has(m[1]) && !/^Their pair/.test(m[1])) flags.push(clean(`${m[1]}: ${m[2]}`));
          continue;
        }
        m = /^\s+\u00a7\s+.*?\s{2}([A-Za-z][A-Za-z ]*):\s+(.*)$/.exec(line);
        if (m) { flags.push(clean(`${m[1]}: ${m[2]}`)); continue; }
      }
      if (/^\s+The file raised a script error:/.test(line) || /^\s+A figure in the document could not be drawn:/.test(line)) {
        flags.push(clean(line.trim()));
      }
    }
    const ran = !notRunLine && /^\d+ slides measured at /m.test(out);
    if (ran) flags.push(...missingPictures(out, shotsDir));
    const pass = status === 0 && ran && flags.length === 0;
    return { result: pass ? 'pass' : (ran ? 'flagged' : 'not run'), flags: [...new Set(flags)] };
  }

  const looks = [];

  // Our look: no template folder. Its origins are counted from the installed package's general look.
  const generalLook = path.join(PROJECT, 'node_modules/zz-deck/payload/templates/general/look.json');
  let oursOrigins = Object.fromEntries(ORIGINS.map((k) => [k, 0]));
  if (fs.existsSync(generalLook)) {
    try { oursOrigins = countOrigins(JSON.parse(fs.readFileSync(generalLook, 'utf8'))); } catch {}
  }
  const ours = { id: 'ours', name: 'Ours', kind: 'ours', folder: null, origins: oursOrigins, languages: {} };
  looks.push(ours);

  // The six company looks: read their own file, their own font files given with --font (or attached for a PDF), sealed,
  // then write the archive of everything they handed over and prove the look can be read from the archive alone.
  fs.mkdirSync(path.join(OUT, 'given'), { recursive: true });
  const companyDirs = fs.readdirSync(COMPANIES, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(COMPANIES, e.name, 'facts.md')))
    .map((e) => path.join(COMPANIES, e.name)).sort();
  for (const dir of companyDirs) {
    const id = path.basename(dir);
    const sample = sampleOf(dir, id);
    if (!sample) continue;
    const lookDir = path.join(OUT, id);
    const template = path.join(lookDir, 'template');
    fs.mkdirSync(lookDir, { recursive: true });
    const readArgs = ['template', 'read', path.join(dir, sample.file), '--out', template];
    const pages = path.join(dir, 'pages.pdf');
    if (sample.kind !== 'pdf' && fs.existsSync(pages)) readArgs.push('--pages', pages);
    let logosRead = [];
    if (id === 'lumaquill') {
      const pick = (base) => ['svg', 'png'].map((ext) => path.join(dir, `${base}.${ext}`)).find((f) => fs.existsSync(f));
      const logos = [pick('logo'), pick('logo-light')].filter(Boolean);
      logosRead = logos.map((logo) => path.basename(logo));
      for (const logo of logos) readArgs.push('--logo', logo);
      // Lumaquill's brand guide shows their slides on page 6; the guide's own pages are not the slides.
      if (slidesOption) readArgs.push('--slides', '6');
    }
    if (sample.kind !== 'pdf') readArgs.push(...fontArgsFor(dir, path.join(dir, sample.file), sample.kind));
    zzMust(readArgs);
    if (sample.kind === 'pdf') attachCompanyFonts(template, dir);
    zzMust(['template', 'seal', template, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
    const checked = zzMust(['template', 'check', template]);
    if (!/passes check/.test(checked.out)) throw new Error(`${id}: template check did not pass`);
    const lookJson = JSON.parse(fs.readFileSync(path.join(template, 'look.json'), 'utf8'));
    const learned = lookJson.source?.learnedFrom?.name || '';
    const kind = /\.pptx?$|\.potx$/i.test(learned) ? 'pptx'
      : /\.docx?$|\.dotx$/i.test(learned) ? 'docx'
        : /\.pdf$/i.test(learned) ? 'pdf' : sample.kind;
    const pptx = kind === 'pptx' ? pptxCounts(path.join(dir, sample.file)) : { layouts: null, slides: null };
    const look = {
      id,
      name: lookJson.source?.name || id,
      kind,
      folder: rel(template),
      origins: countOrigins(lookJson),
      given: { file: sample.file, kind, layouts: pptx.layouts, slides: pptx.slides, pages: pagePictures(template) },
      facts: factsFor(lookJson, template),
      languages: {},
    };
    looks.push(look);

    // The given-downloads archive: one folder named for the company, with everything it handed over.
    const photoSources = fs.existsSync(path.join(dir, 'photos', 'SOURCES.md'));
    const given = buildGivenArchive({ id, dir, sample, kind, lookJson, hanFonts, logosRead, photoSources });
    const archivePath = path.join(OUT, 'given', `${id}.zip`);
    fs.writeFileSync(archivePath, given.buffer);
    look.given.archive = rel(archivePath);
    look.given.archiveBytes = given.buffer.length;

    // Proof: unpack the archive in an empty folder, read the look from those files alone with the sample set's
    // options, and compare its colours, Latin faces, logos and frames with the sample set's look.
    const proofRoot = path.join(TMP, 'given-proof', id);
    fs.rmSync(proofRoot, { recursive: true, force: true });
    const unpacked = path.join(proofRoot, 'unpacked');
    fs.mkdirSync(unpacked, { recursive: true });
    const zipRead = readZip(given.buffer);
    for (const name of zipRead.names) {
      if (!name.startsWith(`${id}/`)) throw new Error(`${id}: archive entry outside its folder: ${name}`);
      const target = path.join(unpacked, name);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, zipRead.entries.get(name));
    }
    const gdir = path.join(unpacked, id);
    const proofTemplate = path.join(proofRoot, 'template');
    const proofArgs = ['template', 'read', path.join(gdir, sample.file), '--out', proofTemplate];
    if (kind !== 'pdf') {
      if (!fs.existsSync(path.join(gdir, 'pages.pdf'))) throw new Error(`${id}: archive has no pages.pdf`);
      proofArgs.push('--pages', path.join(gdir, 'pages.pdf'));
    }
    for (const logo of logosRead) proofArgs.push('--logo', path.join(gdir, logo));
    if (id === 'lumaquill' && slidesOption) proofArgs.push('--slides', '6');
    if (kind !== 'pdf') proofArgs.push(...fontArgsFor(gdir, path.join(gdir, sample.file), sample.kind));
    zzMust(proofArgs);
    if (kind === 'pdf') attachCompanyFonts(proofTemplate, gdir);
    zzMust(['template', 'seal', proofTemplate, '--by', 'zz-deck', '--at', '2026-12-22T00:00:00.000Z']);
    const proofChecked = zzMust(['template', 'check', proofTemplate]);
    if (!/passes check/.test(proofChecked.out)) throw new Error(`${id}: the look read from its archive does not pass template check`);
    const proofLook = JSON.parse(fs.readFileSync(path.join(proofTemplate, 'look.json'), 'utf8'));
    const mismatches = compareGivenLooks({ sampleLook: lookJson, sampleDir: template, proofLook, proofDir: proofTemplate, hanFonts });
    if (mismatches.length) throw new Error(`${id}: the look read from its archive differs in ${mismatches.join(', ')}`);
    console.log(`given ${id}: ${rel(archivePath)} (${given.buffer.length} bytes), proof passes`);
  }

  // Build, check with shots and (for a company look) prove both languages of every look.
  let pass = 0, flagged = 0, notRun = 0, decks = 0;
  for (const look of looks) {
    for (const lang of LANGS) {
      const deckDir = path.join(OUT, look.id, lang);
      fs.mkdirSync(deckDir, { recursive: true });
      const talk = path.join(deckDir, 'talk.html');
      const shotsDir = path.join(deckDir, 'shots');
      const slides = path.join(SAMPLE, lang, 'slides.html');
      const article = path.join(SAMPLE, lang, 'article.md');
      const buildArgs = ['deck', 'build', slides, '--doc', article, '--lang', lang, '--out', talk];
      if (look.id !== 'ours') buildArgs.push('--template', path.join(OUT, look.folder));
      const built = zz(buildArgs);
      let result;
      if (built.status !== 0) {
        const lines = built.out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(-3).map(clean);
        result = { result: 'not run', flags: lines.length ? lines : ['the deck did not build'] };
      } else {
        const checked = zz(['deck', 'check', talk, '--shots', shotsDir], { timeout: 600000 });
        result = checkResult(checked.out, checked.status, shotsDir);
      }
      decks++;
      if (result.result === 'pass') pass++;
      else if (result.result === 'not run') notRun++;
      else flagged++;
      const entry = {};
      entry.talk = rel(talk);
      if (built.status === 0 && fs.existsSync(talk)) {
        const phone = path.join(deckDir, 'phone.png');
        if (!browser) browser = await chromium.launch();
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
        const page = await context.newPage();
        await page.goto('about:blank');
        await page.goto(pathToFileURL(talk).href + '?shot=door');
        await page.evaluate(() => window.deck?.ready);
        await page.waitForTimeout(80);
        await page.screenshot({ path: phone, type: 'png' });
        await context.close();
        entry.phone = rel(phone);
      }
      if (look.id !== 'ours') {
        const proof = path.join(deckDir, 'proof.html');
        const proved = zz(['template', 'proof', path.join(OUT, look.folder), '--lang', lang, '--out', proof], { timeout: 600000 });
        if (proved.status !== 0) throw new Error(`${look.id} ${lang}: template proof failed: ${clean(proved.out.trim().slice(-500))}`);
        entry.proof = rel(proof);
      }
      const handout = path.join(shotsDir, 'handout.pdf');
      if (fs.existsSync(handout)) {
        // Chrome stamps the PDF with the second it made it; a fixed stamp keeps every file except pictures byte-identical.
        const pdf = fs.readFileSync(handout).toString('latin1');
        const fixed = pdf.replace(/D:\d{14}[+-]\d{2}'\d{2}'/g, "D:20261222000000+00'00'");
        if (fixed !== pdf) fs.writeFileSync(handout, Buffer.from(fixed, 'latin1'));
      }
      const shots = fs.existsSync(shotsDir)
        ? fs.readdirSync(shotsDir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => rel(path.join(shotsDir, e.name))).sort()
        : [];
      entry.shots = rel(shotsDir);
      entry.shotFiles = shots;
      entry.check = result;
      look.languages[lang] = entry;
      console.log(`${look.id} ${lang}: ${result.result}${result.flags.length ? ' — ' + result.flags.join(' | ') : ''}`);
    }
  }

  // Count only what the reader sees, through the package's own document reader: its rendered HTML holds the
  // headings, paragraphs, list items, table cells, quotes, captions and code, with marks, link targets, picture
  // paths, figure data and front matter gone. Block boundaries become spaces so neighbouring cells stay apart.
  const pkgFile = (name) => pathToFileURL(path.join(PROJECT, 'node_modules/zz-deck/dist', name)).href;
  const { Document } = await import(pkgFile('markdown.js'));
  const { htmlUnescape, splitWhitespace } = await import(pkgFile('py.js'));
  const readerText = (file) => {
    const doc = new Document(file);
    if (doc.errors.length) throw new Error(`${path.basename(file)}: ${doc.errors.join('; ')}`);
    let html = doc.html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ');
    html = html.replace(/<\/?(?:p|h[1-6]|li|ul|ol|table|thead|tbody|tr|td|th|blockquote|div|figure|figcaption|pre|dl|dt|dd|br|hr)\b[^>]*>/gi, ' ');
    return htmlUnescape(html.replace(/<[^>]*>/g, ''));
  };
  const articleCount = (file, lang) => {
    const text = readerText(file);
    if (lang === 'en-US') return splitWhitespace(text).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    return [...text].filter((c) => !/\s/.test(c)).length;
  };
  const articleDir = path.join(OUT, 'article');
  fs.mkdirSync(articleDir, { recursive: true });
  const article = {};
  for (const lang of LANGS) {
    const src = path.join(SAMPLE, lang, 'article.md');
    const dst = path.join(articleDir, `${lang}.md`);
    fs.copyFileSync(src, dst);
    const count = articleCount(src, lang);
    article[lang] = { file: rel(dst), count, unit: lang === 'en-US' ? 'words' : 'characters' };
  }
  const manifest = {
    version,
    article,
    looks,
    origins: sumOrigins(looks.map((l) => l.origins)),
  };
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`total: ${looks.length} looks, ${decks} decks, ${pass} pass, ${flagged} flagged, ${notRun} not run`);
  process.exitCode = decks === looks.length * LANGS.length && pass === decks && flagged === 0 && notRun === 0 ? 0 : 1;
} catch (e) {
  console.error(`sample-set: ${clean(e instanceof Error ? e.message : String(e))}`);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
