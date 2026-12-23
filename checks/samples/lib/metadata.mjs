// Clean and inspect the metadata of the sample pictures and documents without re-encoding a picture or redrawing a page.
// Every issue names the file and the kind of metadata, never its value.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';

const FICTIONAL_COMPANIES = new Set(['Brimmel', 'Eskerlune', 'Hadrevin', 'Tarvenby', 'Wrenholt', 'Lumaquill', 'Tessimer']);
const JPEG_META = new Set(['EXIF', 'XMP', 'XMP-EXT', 'IPTC', 'COM']);
const PNG_META = new Set(['tEXt', 'zTXt', 'iTXt', 'tIME', 'eXIf']);
const PATH_RE = /(?:\/Users\/|\/home\/|\/private\/|\/var\/folders\/|[A-Za-z]:\\|\\\\|file:\/\/|~\/|%USERPROFILE%)/i;
const MACHINE_RE = /\b(?:Macintosh|Windows NT|Linux x86|Win32|localhost|\.local\b|WORKGROUP)\b/i;

export function jpegSegments(buf) {
  const out = [];
  if (buf.length < 2 || buf.readUInt16BE(0) !== 0xffd8) return null;
  let i = 2;
  while (i + 2 <= buf.length) {
    if (buf[i] !== 0xff) break;
    let j = i + 1;
    while (j < buf.length && buf[j] === 0xff) j++;
    const m = buf[j];
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i = j + 1; continue; }
    if (m === 0xd9) { out.push({ marker: m, tag: '', start: i, end: j + 1 }); break; }
    if (j + 2 >= buf.length) break;
    const len = buf.readUInt16BE(j + 1);
    if (len < 2 || j + 1 + len > buf.length) break;
    const body = buf.subarray(j + 3, j + 1 + len);
    let tag = '';
    if (m === 0xe1) {
      if (body.subarray(0, 6).toString('latin1') === 'Exif\0\0') tag = 'EXIF';
      else if (body.subarray(0, 29).toString('latin1').startsWith('http://ns.adobe.com/xap/1.0/')) tag = 'XMP';
      else if (body.subarray(0, 35).toString('latin1').startsWith('http://ns.adobe.com/xmp/extension/')) tag = 'XMP-EXT';
    } else if (m === 0xed) tag = 'IPTC';
    else if (m === 0xfe) tag = 'COM';
    out.push({ marker: m, tag, start: i, end: j + 1 + len });
    if (m === 0xda) break;
    i = j + 1 + len;
  }
  return out;
}

export function pngChunks(buf) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(sig)) return null;
  const out = [];
  let i = 8;
  while (i + 12 <= buf.length) {
    const len = buf.readUInt32BE(i), type = buf.subarray(i + 4, i + 8).toString('latin1');
    if (i + 12 + len > buf.length) break;
    out.push({ type, start: i, end: i + 12 + len });
    i += 12 + len;
    if (type === 'IEND') break;
  }
  return out;
}

export function imageKinds(buf) {
  const segs = jpegSegments(buf);
  if (segs) {
    const kinds = [];
    for (const s of segs) if (s.tag && JPEG_META.has(s.tag)) {
      const k = s.tag === 'COM' ? 'JPEG comment' : s.tag;
      if (!kinds.includes(k)) kinds.push(k);
    }
    return kinds;
  }
  const chunks = pngChunks(buf);
  if (chunks) {
    const kinds = [];
    for (const c of chunks) if (PNG_META.has(c.type)) {
      const k = `PNG ${c.type}`;
      if (!kinds.includes(k)) kinds.push(k);
    }
    return kinds;
  }
  return [];
}

export function cleanImage(buf) {
  const segs = jpegSegments(buf);
  if (segs) {
    const drop = new Set(segs.filter((s) => s.tag && JPEG_META.has(s.tag)));
    if (!drop.size) return { buf, kinds: [] };
    const sos = segs.find((s) => s.marker === 0xda);
    const end = sos ? sos.start : (segs.find((s) => s.marker === 0xd9) || { start: buf.length }).start;
    const parts = [buf.subarray(0, 2)];
    for (const s of segs) if (!drop.has(s) && s.start < end && s.end <= end) parts.push(buf.subarray(s.start, s.end));
    parts.push(buf.subarray(end));
    return { buf: Buffer.concat(parts), kinds: imageKinds(buf) };
  }
  const chunks = pngChunks(buf);
  if (chunks) {
    const drop = new Set(chunks.filter((c) => PNG_META.has(c.type)));
    if (!drop.size) return { buf, kinds: [] };
    const parts = [buf.subarray(0, 8)];
    for (const c of chunks) if (!drop.has(c)) parts.push(buf.subarray(c.start, c.end));
    return { buf: Buffer.concat(parts), kinds: imageKinds(buf) };
  }
  return { buf, kinds: [] };
}

// OOXML parts: keep only the title and fixed dates in core.xml and the fictional company's own name in app.xml.
export function cleanCoreXml(xml) {
  const decl = /^<\?xml[\s\S]*?\?>/.exec(xml)?.[0] ?? '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const open = /<cp:coreProperties[\s\S]*?>/.exec(xml)?.[0]
    ?? '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">';
  const pick = (re) => { const m = re.exec(xml); return m ? m[0] : ''; };
  const title = pick(/<dc:title>[\s\S]*?<\/dc:title>/);
  const created = pick(/<dcterms:created[^>]*>[\s\S]*?<\/dcterms:created>/);
  const modified = pick(/<dcterms:modified[^>]*>[\s\S]*?<\/dcterms:modified>/);
  return `${decl}\n${open}${title}${created}${modified}</cp:coreProperties>`;
}

export function cleanAppXml(xml) {
  const decl = /^<\?xml[\s\S]*?\?>/.exec(xml)?.[0] ?? '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const open = /<Properties[\s\S]*?>/.exec(xml)?.[0]
    ?? '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">';
  const company = (/<Company>([\s\S]*?)<\/Company>/.exec(xml)?.[1] ?? '').trim();
  return `${decl}\n${open}${company ? `<Company>${company}</Company>` : ''}</Properties>`;
}

export function cleanOoxmlParts(parts) {
  const out = {};
  for (const [k, v] of Object.entries(parts)) {
    if (Buffer.isBuffer(v)) out[k] = cleanImage(v).buf;
    else out[k] = v;
  }
  if (out['docProps/core.xml'] !== undefined) out['docProps/core.xml'] = cleanCoreXml(String(out['docProps/core.xml']));
  if (out['docProps/app.xml'] !== undefined) out['docProps/app.xml'] = cleanAppXml(String(out['docProps/app.xml']));
  return out;
}

function skipWs(s, i) {
  while (i < s.length) {
    if (s[i] === '%') { while (i < s.length && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
    if (/\s/.test(s[i])) { i++; continue; }
    break;
  }
  return i;
}

function readPdfName(s, i) {
  i++;
  while (i < s.length && !/[\s/<>\[\]()%]/.test(s[i])) i++;
  return i;
}

function readPdfValue(s, i) {
  i = skipWs(s, i);
  if (s.startsWith('<<', i)) {
    i += 2;
    while (i < s.length) {
      i = skipWs(s, i);
      if (s.startsWith('>>', i)) return i + 2;
      if (s[i] !== '/') break;
      const k = readPdfName(s, i);
      i = readPdfValue(s, k);
    }
    return i;
  }
  if (s[i] === '(') {
    let d = 0;
    while (i < s.length) {
      const c = s[i++];
      if (c === '\\') { i++; continue; }
      if (c === '(') d++;
      else if (c === ')') { d--; if (d === 0) break; }
    }
    return i;
  }
  if (s[i] === '<') {
    const e = s.indexOf('>', i + 1);
    return e < 0 ? s.length : e + 1;
  }
  if (s[i] === '[') {
    let d = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '(') { i = readPdfValue(s, i); continue; }
      if (c === '<') { i = readPdfValue(s, i); continue; }
      if (c === '[') { d++; i++; continue; }
      if (c === ']') { d--; i++; if (d === 0) break; continue; }
      i++;
    }
    return i;
  }
  if (s[i] === '/') return readPdfName(s, i);
  const start = i;
  while (i < s.length && !/[\s/<>\[\]()%]/.test(s[i])) i++;
  return i === start ? i + 1 : i;
}

function decodePdfString(raw) {
  const t = raw.trim();
  if (t.startsWith('<') && t.endsWith('>')) {
    const hex = t.slice(1, -1).replace(/\s+/g, '');
    const bytes = [];
    for (let i = 0; i + 1 < hex.length; i += 2) bytes.push(parseInt(hex.slice(i, i + 2), 16));
    const b = Buffer.from(bytes);
    if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) {
      let out = '';
      for (let i = 2; i + 1 < b.length; i += 2) out += String.fromCharCode((b[i] << 8) | b[i + 1]);
      return out;
    }
    if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return b.subarray(2).toString('utf16le');
    return b.toString('latin1');
  }
  if (t.startsWith('(') && t.endsWith(')')) {
    let out = '', i = 1;
    while (i < t.length - 1) {
      let c = t[i++];
      if (c === '\\') {
        const n = t[i++];
        if (n === 'n') c = '\n'; else if (n === 'r') c = '\r'; else if (n === 't') c = '\t';
        else if (n === 'b') c = '\b'; else if (n === 'f') c = '\f';
        else if (n === '(' || n === ')' || n === '\\') c = n;
        else if (n === '\r' || n === '\n') { if (n === '\r' && t[i] === '\n') i++; continue; }
        else if (/[0-7]/.test(n)) { let oct = n; while (oct.length < 3 && /[0-7]/.test(t[i])) oct += t[i++]; c = String.fromCharCode(parseInt(oct, 8)); }
        else c = n;
      }
      out += c;
    }
    return out;
  }
  return t;
}

function pdfParseDict(s, dictStart) {
  const entries = [];
  let i = dictStart + 2;
  while (i < s.length) {
    i = skipWs(s, i);
    if (s.startsWith('>>', i)) return { entries, end: i + 2 };
    if (s[i] !== '/') break;
    const keyStart = i;
    const keyEnd = readPdfName(s, i);
    const key = s.slice(keyStart + 1, keyEnd);
    const valStart = skipWs(s, keyEnd);
    let valEnd = readPdfValue(s, valStart);
    if (valEnd <= valStart) break;
    if (/^\d+$/.test(s.slice(valStart, valEnd).trim())) {
      const ref = /^\s+\d+\s+R\b/.exec(s.slice(valEnd));
      if (ref) valEnd += ref[0].length;
    }
    entries.push({ key, keyStart, valStart, valEnd, raw: s.slice(valStart, valEnd), decoded: decodePdfString(s.slice(valStart, valEnd)) });
    i = valEnd;
  }
  return { entries, end: i };
}

function pdfDictName(entries, key) {
  const e = entries?.find((x) => x.key === key), t = e ? e.raw.trim() : '';
  return t.startsWith('/') ? t.slice(1).split(/[\s/<>\[\]()%]/)[0] : '';
}
function pdfFilterNames(entries) {
  const e = entries?.find((x) => x.key === 'Filter');
  if (!e) return [];
  const raw = e.raw.trim();
  if (raw.startsWith('/')) return [pdfDictName(entries, 'Filter')];
  if (raw.startsWith('[')) return [...raw.matchAll(/\/([^\s/<>\[\]()%]+)/g)].map((m) => m[1]);
  return null;
}
const FLATE_FILTERS = new Set(['FlateDecode', 'Fl']), DCT_FILTERS = new Set(['DCTDecode', 'DCT']);
function inflateBounded(raw) {
  if (raw.length > 64 * 1024 * 1024) throw new Error('size');
  const out = zlib.inflateSync(raw, { maxOutputLength: 32 * 1024 * 1024 });
  if (out.length > 32 * 1024 * 1024 || (raw.length > 0 && out.length / raw.length > 100)) throw new Error('expansion');
  return out;
}
function applyPdfFilters(raw, filters) {
  if (filters === null) throw new Error('filter');
  let data = Buffer.isBuffer(raw) ? raw : Buffer.from(raw, 'latin1');
  for (const f of filters) { if (!FLATE_FILTERS.has(f)) throw new Error('filter'); data = inflateBounded(data); }
  return data;
}
function pdfObjects(s) {
  const out = [], re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m, pos = 0;
  while ((m = re.exec(s))) {
    if (m.index < pos) continue;
    const i = skipWs(s, m.index + m[0].length), obj = { num: Number(m[1]), entries: null, dataStart: -1, dataEnd: -1 };
    if (s.startsWith('<<', i)) {
      const d = pdfParseDict(s, i);
      obj.entries = d.entries;
      const j = skipWs(s, d.end);
      if (s.startsWith('stream', j) && (s[j + 6] === '\r' || s[j + 6] === '\n')) {
        let ds = j + 6;
        if (s[ds] === '\r') ds++;
        if (s[ds] === '\n') ds++;
        const le = d.entries.find((e) => e.key === 'Length');
        let de = -1;
        if (le && /^\d+$/.test(le.raw.trim())) {
          const L = Number(le.raw.trim());
          if (L <= s.length - ds && s.startsWith('endstream', skipWs(s, ds + L))) de = ds + L;
        }
        if (de < 0) { const en = s.indexOf('endstream', ds); de = en >= 0 ? en : s.length; while (de > ds && (s[de - 1] === '\n' || s[de - 1] === '\r')) de--; }
        obj.dataStart = ds; obj.dataEnd = de;
        const eo = s.indexOf('endobj', de);
        pos = eo >= 0 ? eo + 6 : Math.min(s.length, de + 9); re.lastIndex = pos;
      }
    }
    out.push(obj);
  }
  return out;
}
const isStreamObj = (o) => !!o.entries && o.dataStart >= 0;
const isMetaStream = (o) => isStreamObj(o) && pdfDictName(o.entries, 'Type') === 'Metadata';
const isObjStmObj = (o) => isStreamObj(o) && pdfDictName(o.entries, 'Type') === 'ObjStm';
function decodeObjStm(s, o) {
  const filters = pdfFilterNames(o.entries);
  if (!filters) throw new Error('filter');
  const data = applyPdfFilters(Buffer.from(s.slice(o.dataStart, o.dataEnd), 'latin1'), filters), text = data.toString('latin1');
  const N = Number((o.entries.find((e) => e.key === 'N')?.raw ?? '').trim()), First = Number((o.entries.find((e) => e.key === 'First')?.raw ?? '').trim());
  if (!Number.isInteger(N) || !Number.isInteger(First) || N < 0 || N > 5000 || First < 0 || First > text.length) throw new Error('header');
  const head = text.slice(0, First).trim().split(/\s+/).map(Number);
  if (head.length < N * 2 || head.slice(0, N * 2).some((v) => !Number.isInteger(v))) throw new Error('index');
  const objs = [];
  for (let i = 0; i < N; i++) {
    const off = head[i * 2 + 1], next = i + 1 < N ? head[(i + 1) * 2 + 1] : text.length - First;
    if (off < 0 || next < off || First + next > text.length) throw new Error('offset');
    const bodyStart = First + off, body = text.slice(bodyStart, First + next), st = skipWs(body, 0);
    objs.push({ num: head[i * 2], bodyStart, body, entries: body.startsWith('<<', st) ? pdfParseDict(body, st).entries : null });
  }
  return { data, text, objs };
}
function findPdfInfo(buf, allObjs) {
  const s = buf.toString('latin1');
  let m, last = null;
  const re = /\/Info\s+(\d+)\s+0\s+R/g;
  while ((m = re.exec(s))) last = m;
  if (!last) return null;
  const num = Number(last[1]), objs = allObjs ?? pdfObjects(s);
  for (const o of objs) if (o.num === num && o.entries && !isStreamObj(o)) return { entries: o.entries, top: o };
  for (const o of objs) if (isObjStmObj(o)) {
    try { for (const c of decodeObjStm(s, o).objs) if (c.num === num && c.entries) return { entries: c.entries, objStm: o, inner: c }; } catch { /* scan names an object stream it cannot open */ }
  }
  return null;
}

// Normalize dates, the trailer ID and DocChecksum without changing the length of the file.
export function normalizePdfIdentity(buf, { isoDate, pdfDate, id, checksum }) {
  const before = buf.toString('latin1');
  const same = (m, rep) => { if (rep.length !== m.length) throw new Error('PDF identity replacement changes length'); return rep; };
  const s = before
    .replace(/D:\d{14}[+-]\d{2}'\d{2}'/g, (m) => same(m, pdfDate))
    .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?[+-]\d{2}:\d{2}/g, (m) => same(m, isoDate))
    .replace(/\/ID\s*\[\s*<[0-9A-Fa-f]{32}>\s*<[0-9A-Fa-f]{32}>\s*\]/g, (m) => same(m, `/ID [ <${id}>\n<${id}> ]`))
    .replace(/\/DocChecksum\s*\/[0-9A-Fa-f]{32}/g, (m) => same(m, `/DocChecksum /${checksum}`));
  return Buffer.from(s, 'latin1');
}

function xmpCleanParts(originalBytes) {
  const x = originalBytes.toString('utf8');
  if (!/<x:xmpmeta/.test(x)) return null;
  const pick = (re) => { const m = re.exec(x); return m ? m[0].trim() : ''; };
  const title = pick(/<dc:title>[\s\S]*?<\/dc:title>/);
  const date = pick(/<dc:date>[\s\S]*?<\/dc:date>/);
  const producer = pick(/<pdf:Producer>[\s\S]*?<\/pdf:Producer>/);
  const version = pick(/<pdf:PDFVersion>[\s\S]*?<\/pdf:PDFVersion>/);
  const head = [
    '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    ' <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    '  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">',
    '   <dc:format>application/pdf</dc:format>',
    ...(date ? ['   ' + date] : []),
    ...(title ? ['   ' + title] : []),
    '  </rdf:Description>',
  ];
  if (producer || version) {
    head.push('  <rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">',
      ...(producer ? ['   ' + producer] : []), ...(version ? ['   ' + version] : []), '  </rdf:Description>');
  }
  head.push(' </rdf:RDF>', '</x:xmpmeta>', '');
  const ti = x.lastIndexOf('<?xpacket end');
  return { head: Buffer.from(head.join('\n'), 'utf8'), tail: Buffer.from(ti >= 0 ? x.slice(ti) : '<?xpacket end="w"?>\n', 'utf8') };
}
function redactXmp(originalBytes) {
  let x = originalBytes.toString('latin1');
  for (const tag of ['creator', 'description', 'Keywords', 'CreatorTool', 'Producer', 'Company', 'Printer', 'Template']) {
    x = x.replace(new RegExp(`(<(?:[A-Za-z0-9]+:)?${tag}\\b[^>]*>)([\\s\\S]*?)(<\\/(?:[A-Za-z0-9]+:)?${tag}>)`, 'g'), (m, a, b, c) => a + b.replace(/[^\r\n]/g, ' ') + c);
  }
  return Buffer.from(x, 'latin1');
}
function cleanXmpBytes(originalBytes, targetLen = originalBytes.length) {
  const p = xmpCleanParts(originalBytes);
  if (!p) return originalBytes;
  if (p.head.length + p.tail.length > targetLen) return targetLen === originalBytes.length ? redactXmp(originalBytes) : null;
  return Buffer.concat([p.head, Buffer.alloc(targetLen - p.head.length - p.tail.length, 0x20), p.tail]);
}
function cleanCompressedXmp(decoded, origLen) {
  const p = xmpCleanParts(decoded);
  if (!p) return null;
  for (const xml of [Buffer.concat([p.head, p.tail]), redactXmp(decoded)]) {
    const z = zlib.deflateSync(xml);
    if (z.length <= origLen) return Buffer.concat([z, Buffer.alloc(origLen - z.length, 0x20)]);
  }
  return null;
}

export function cleanPdfMetadata(buf) {
  const out = Buffer.from(buf), s = buf.toString('latin1'), objs = pdfObjects(s);
  const info = findPdfInfo(buf, objs), keep = new Set(['Title', 'Producer', 'CreationDate', 'ModDate']);
  if (info && !info.objStm) for (const e of info.entries) if (!keep.has(e.key)) out.fill(0x20, e.keyStart, e.valEnd);
  for (const o of objs) {
    if (isObjStmObj(o)) {
      const filters = pdfFilterNames(o.entries), raw = out.subarray(o.dataStart, o.dataEnd);
      if (!filters) throw new Error('cannot open an object stream with an unreadable filter');
      let dec;
      try { dec = decodeObjStm(s, o); } catch { throw new Error('cannot open an object stream'); }
      let text = dec.text, changed = false;
      if (info?.objStm === o) {
        const c = info.inner, chars = Buffer.from(c.body, 'latin1');
        for (const e of c.entries) if (!keep.has(e.key)) chars.fill(0x20, e.keyStart, e.valEnd);
        text = text.slice(0, c.bodyStart) + chars.toString('latin1') + text.slice(c.bodyStart + c.body.length);
        changed = true;
      }
      if (/<x:xmpmeta/.test(text)) { text = redactXmp(Buffer.from(text, 'latin1')).toString('latin1'); changed = true; }
      if (!changed) continue;
      const newData = Buffer.from(text, 'latin1');
      if (!filters.length) {
        if (newData.length !== raw.length) throw new Error('cannot clean an object stream in place');
        newData.copy(out, o.dataStart);
      } else {
        const z = zlib.deflateSync(newData);
        if (z.length > raw.length) throw new Error('cannot clean an object stream in place');
        Buffer.concat([z, Buffer.alloc(raw.length - z.length, 0x20)]).copy(out, o.dataStart);
      }
    } else if (isMetaStream(o)) {
      const raw = out.subarray(o.dataStart, o.dataEnd), filters = pdfFilterNames(o.entries);
      if (!filters) throw new Error('cannot open a metadata stream with an unreadable filter');
      if (!filters.length) {
        const cleaned = cleanXmpBytes(raw);
        if (cleaned.length !== raw.length) throw new Error('cleaned XMP stream changed length');
        cleaned.copy(out, o.dataStart);
      } else {
        let decoded;
        try { decoded = applyPdfFilters(raw, filters); } catch { throw new Error('cannot open a metadata stream'); }
        const cleaned = cleanCompressedXmp(decoded, raw.length);
        if (!cleaned) { if (/<x:xmpmeta/.test(decoded.toString('utf8'))) throw new Error('cannot clean a compressed metadata stream in place'); continue; }
        if (cleaned.length !== raw.length) throw new Error('cleaned XMP stream changed length');
        cleaned.copy(out, o.dataStart);
      }
    }
  }
  return out;
}

// ---- Inspection (used by the verify.sh check and its run-time fixture) ----

const PROGRAM_RE = /^(?:Impress|Writer|Calc|Draw|LibreOffice\b|Skia\/PDF\b|Chrome\b|HeadlessChrome\b|pdf\.js\b|zz-deck\b|Microsoft\s+(?:Office\s+)?(?:PowerPoint|Word|Excel))/i;

function tagText(xml, name) {
  const re = new RegExp(`<(?:[A-Za-z0-9]+:)?${name}\\b[^>]*>([\\s\\S]*?)<\\/(?:[A-Za-z0-9]+:)?${name}>`, 'g');
  const out = [];
  let m;
  while ((m = re.exec(xml))) out.push(m[1].replace(/<[^>]+>/g, '').trim());
  return out.filter(Boolean);
}

function scanOoxmlXml(name, xml, issues, file) {
  const add = (kind) => { if (kind && !issues.some((x) => x.kind === kind)) issues.push({ file, kind }); };
  if (name.endsWith('core.xml')) {
    for (const v of tagText(xml, 'creator')) add('author');
    for (const v of tagText(xml, 'lastModifiedBy')) add('last editor');
    for (const v of tagText(xml, 'keywords')) add('keywords');
    for (const v of tagText(xml, 'subject')) add('subject');
    for (const v of tagText(xml, 'description')) add('description');
  } else if (name.endsWith('app.xml')) {
    for (const v of tagText(xml, 'Template')) add('template path');
    for (const v of tagText(xml, 'Company')) if (!FICTIONAL_COMPANIES.has(v)) add('company');
    for (const v of tagText(xml, 'Manager')) add('last editor');
    for (const v of tagText(xml, 'HyperlinkBase')) add('folder path');
    for (const v of tagText(xml, 'Printer')) add('printer');
    for (const tag of ['Application', 'ApplicationName', 'AppVersion']) for (const v of tagText(xml, tag)) {
      if (PATH_RE.test(v)) add('folder path');
      if (MACHINE_RE.test(v)) add('machine name');
    }
  } else if (name.endsWith('custom.xml')) {
    if (/<property\b/i.test(xml) && /<vt:(?:lpwstr|lpstr|b|i4)>[^<]+<\//i.test(xml)) add('custom property');
  }
  for (const tag of ['Printer', 'PrinterName', 'Machine', 'MachineName', 'Computer', 'ComputerName', 'Host', 'HostName', 'Server', 'UserName', 'User', 'Folder', 'Path', 'Directory']) {
    for (const v of tagText(xml, tag)) {
      if (tag.startsWith('Printer')) add('printer');
      else if (tag === 'Host' || tag === 'HostName' || tag === 'Computer' || tag === 'ComputerName' || tag === 'Server' || tag === 'Machine' || tag === 'MachineName') add('machine name');
      else if (tag === 'Folder' || tag === 'Path' || tag === 'Directory') add('folder path');
      else if (tag === 'User' || tag === 'UserName') add('user name');
    }
  }
}

function readZipBounded(buf) {
  if (buf.length < 22) return null;
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  const count = buf.readUInt16LE(eocd + 10), cdSize = buf.readUInt32LE(eocd + 12), cdOff = buf.readUInt32LE(eocd + 16);
  if (count > 1000 || cdOff + cdSize > buf.length) return null;
  const meta = [];
  let pos = cdOff, total = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) return null;
    const flags = buf.readUInt16LE(pos + 8), method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20), rawSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28), extraLen = buf.readUInt16LE(pos + 30), commentLen = buf.readUInt16LE(pos + 32);
    const localOff = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString(flags & 0x800 ? 'utf8' : 'latin1');
    pos += 46 + nameLen + extraLen + commentLen;
    if (rawSize > 32 * 1024 * 1024 || compSize > 64 * 1024 * 1024) return null;
    if (rawSize > 0 && compSize === 0) return null;
    if (compSize > 0 && rawSize / compSize > 100) return null;
    total += rawSize;
    if (total > 96 * 1024 * 1024) return null;
    meta.push({ name, method, compSize, rawSize, localOff });
  }
  const entries = new Map();
  for (const m of meta) {
    if (m.localOff + 30 > buf.length || buf.readUInt32LE(m.localOff) !== 0x04034b50) return null;
    const lNameLen = buf.readUInt16LE(m.localOff + 26), lExtraLen = buf.readUInt16LE(m.localOff + 28);
    const start = m.localOff + 30 + lNameLen + lExtraLen;
    if (start + m.compSize > buf.length) return null;
    const raw = buf.subarray(start, start + m.compSize);
    if (!/^docProps\/|\.(jpe?g|png|gif|webp|bmp|tiff?)$/i.test(m.name)) continue;
    let data;
    try {
      if (m.method === 0) data = Buffer.from(raw);
      else if (m.method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: 32 * 1024 * 1024 });
      else continue;
    } catch { continue; }
    if (data.length !== m.rawSize) continue;
    entries.set(m.name, data);
  }
  return entries;
}

function scanXmp(x, add) {
  if (tagText(x, 'creator').length) add('author');
  for (const v of tagText(x, 'description')) if (v) add('description');
  for (const v of tagText(x, 'Keywords')) if (v) add('keywords');
  for (const v of tagText(x, 'CreatorTool')) {
    if (PATH_RE.test(v)) add('folder path');
    if (MACHINE_RE.test(v)) add('machine name');
    if (!PROGRAM_RE.test(v.trim())) add('creator');
  }
  for (const v of tagText(x, 'Producer')) {
    if (PATH_RE.test(v)) add('folder path');
    if (MACHINE_RE.test(v)) add('machine name');
    if (!PROGRAM_RE.test(v.trim())) add('producer');
  }
  for (const v of tagText(x, 'Company')) if (v && !FICTIONAL_COMPANIES.has(v)) add('company');
  for (const v of tagText(x, 'Printer')) if (v) add('printer');
  for (const v of tagText(x, 'Template')) if (v) add('template path');
  for (const m of x.matchAll(/>([^<]+)</g)) {
    const v = m[1].trim();
    if (!v) continue;
    if (PATH_RE.test(v)) add('folder path');
    if (MACHINE_RE.test(v)) add('machine name');
  }
}

function scanPdf(buf, file, issues) {
  const add = (kind) => { if (kind && !issues.some((x) => x.kind === kind)) issues.push({ file, kind }); };
  const s = buf.toString('latin1'), objs = pdfObjects(s);
  if (/(?:^|[^A-Za-z0-9])\/Encrypt\b/.test(s)) add('encrypted PDF');
  const info = findPdfInfo(buf, objs);
  if (info) {
    for (const e of info.entries) {
      const key = e.key.toLowerCase();
      const val = e.decoded;
      if (['creationdate', 'moddate', 'trapped'].includes(key)) continue;
      if (key === 'title') {
        if (PATH_RE.test(val)) add('folder path');
        if (MACHINE_RE.test(val)) add('machine name');
        continue;
      }
      if (key === 'producer' || key === 'creator') {
        if (PATH_RE.test(val)) add('folder path');
        if (MACHINE_RE.test(val)) add('machine name');
        if (!PROGRAM_RE.test(val.trim())) add(key === 'producer' ? 'producer' : 'creator');
        continue;
      }
      if (!val || !val.trim()) continue;
      if (key === 'author') { add('author'); continue; }
      if (key === 'subject') { add('subject'); continue; }
      if (key === 'keywords') { add('keywords'); continue; }
      if (key === 'company' || key === 'organization') { add('company'); continue; }
      if (key === 'manager' || key === 'lastmodifiedby' || key === 'editor') { add('last editor'); continue; }
      if (key === 'template' || key === 'templatepath') { add('template path'); continue; }
      if (key === 'printer' || key === 'printername') { add('printer'); continue; }
      if (/path|folder|directory|file/.test(key)) { add('folder path'); continue; }
      if (/machine|computer|host|server|workstation/.test(key)) { add('machine name'); continue; }
      if (/user|owner/.test(key)) { add('user name'); continue; }
      if (PATH_RE.test(val)) add('folder path');
      if (MACHINE_RE.test(val)) add('machine name');
      add('document property');
    }
  }
  for (const o of objs) {
    if (!isStreamObj(o)) continue;
    const filters = pdfFilterNames(o.entries), raw = () => Buffer.from(s.slice(o.dataStart, o.dataEnd), 'latin1');
    if (isMetaStream(o)) {
      try { scanXmp(applyPdfFilters(raw(), filters).toString('utf8'), add); } catch { add('unopened metadata stream'); }
      continue;
    }
    if (isObjStmObj(o)) {
      try {
        const dec = decodeObjStm(s, o);
        if (/<x:xmpmeta/.test(dec.text)) scanXmp(dec.text, add);
        for (const c of dec.objs) if (c.entries && pdfDictName(c.entries, 'Type') === 'Metadata' && /<x:xmpmeta/.test(c.body)) scanXmp(c.body, add);
      } catch { add('unopened object stream'); }
      continue;
    }
    let jpeg = null;
    if (filters === null) { if (pdfDictName(o.entries, 'Subtype') === 'Image') add('unopened picture stream'); continue; }
    const dctAt = filters.findIndex((f) => DCT_FILTERS.has(f));
    if (dctAt >= 0) {
      try { jpeg = applyPdfFilters(raw(), filters.slice(0, dctAt)); } catch { add('unopened picture stream'); }
    } else if (filters.length === 1 && FLATE_FILTERS.has(filters[0]) && pdfDictName(o.entries, 'Subtype') === 'Image') {
      try { const d = inflateBounded(raw()); if (d[0] === 0xff && d[1] === 0xd8) jpeg = d; } catch { /* not a declared JPEG stream */ }
    } else if (!filters.length) { const d = raw(); if (d[0] === 0xff && d[1] === 0xd8) jpeg = d; }
    if (jpeg) for (const k of imageKinds(jpeg)) add(k);
  }
}

export function scanFile(file, buf) {
  const issues = [];
  const add = (kind) => { if (kind && !issues.some((x) => x.kind === kind)) issues.push({ file, kind }); };
  for (const k of imageKinds(buf)) add(k);
  const maybeZip = buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50;
  if (maybeZip) {
    const entries = readZipBounded(buf);
    if (entries) {
      for (const [name, data] of entries) {
        if (/\.xml$/i.test(name)) scanOoxmlXml(name, data.toString('utf8'), issues, file);
        else for (const k of imageKinds(data)) add(`${k} in ${name}`);
      }
    }
  }
  if (buf.subarray(0, 8).toString('latin1').startsWith('%PDF-')) scanPdf(buf, file, issues);
  return issues;
}

function walk(p, out) {
  const st = fs.statSync(p);
  if (st.isDirectory()) for (const e of fs.readdirSync(p).sort()) walk(path.join(p, e), out);
  else if (st.isFile()) out.push(p);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args[0] !== 'scan') {
    console.error('usage: metadata.mjs scan <file or folder>...');
    process.exit(2);
  }
  const files = [];
  for (const p of args.slice(1)) walk(p, files);
  let bad = 0;
  for (const f of files) {
    const issues = scanFile(f, fs.readFileSync(f));
    for (const x of issues) {
      console.log(`${x.file}: ${x.kind}`);
      bad++;
    }
  }
  if (bad) process.exit(1);
}
