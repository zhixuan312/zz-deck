// A strict XML reader for their file: no DTD, no entity declarations, no external lookups.
import { ZipRefusal } from './zip.ts';

export interface XmlNode { tag: string; attrs: Record<string, string>; children: XmlNode[]; text: string }

function local(tag: string): string { const i = tag.indexOf(':'); return i < 0 ? tag : tag.slice(i + 1); }

export function parseXml(text: string, part: string): XmlNode {
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(text)) throw new ZipRefusal(`${part}: XML with a DTD or entity declarations is refused`);
  const root: XmlNode = { tag: '#root', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];
  let pos = 0;
  const decode = (s: string): string => s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, e: string) => {
    if (e === 'amp') return '&'; if (e === 'lt') return '<'; if (e === 'gt') return '>'; if (e === 'quot') return '"'; if (e === 'apos') return "'";
    const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) ? String.fromCodePoint(n) : '';
  });
  while (pos < text.length) {
    const lt = text.indexOf('<', pos);
    if (lt < 0) { stack[stack.length - 1]!.text += decode(text.slice(pos)); break; }
    if (lt > pos) stack[stack.length - 1]!.text += decode(text.slice(pos, lt));
    if (text.startsWith('<!--', lt)) {
      const end = text.indexOf('-->', lt + 4);
      if (end < 0) throw new ZipRefusal(`${part}: an XML comment is not closed`);
      pos = end + 3; continue;
    }
    if (text.startsWith('<![CDATA[', lt)) {
      const end = text.indexOf(']]>', lt + 9);
      if (end < 0) throw new ZipRefusal(`${part}: an XML CDATA block is not closed`);
      stack[stack.length - 1]!.text += text.slice(lt + 9, end);
      pos = end + 3; continue;
    }
    if (text.startsWith('<?', lt)) {
      const end = text.indexOf('?>', lt + 2);
      if (end < 0) throw new ZipRefusal(`${part}: an XML instruction is not closed`);
      pos = end + 2; continue;
    }
    const gt = text.indexOf('>', lt + 1);
    if (gt < 0) throw new ZipRefusal(`${part}: an XML tag is not closed`);
    const raw = text.slice(lt + 1, gt).trim();
    pos = gt + 1;
    if (raw.startsWith('/')) {
      const tag = raw.slice(1).trim();
      const top = stack.pop();
      if (!top || top.tag !== tag) throw new ZipRefusal(`${part}: an XML closing tag </${tag}> does not match`);
      if (!stack.length) throw new ZipRefusal(`${part}: XML has text after the root`);
      continue;
    }
    if (!raw || /[<>]/.test(raw)) throw new ZipRefusal(`${part}: malformed XML tag`);
    const selfClose = raw.endsWith('/');
    const body = selfClose ? raw.slice(0, -1).trim() : raw;
    const m = /^([A-Za-z_][\w:.-]*)/.exec(body);
    if (!m) throw new ZipRefusal(`${part}: malformed XML tag`);
    const tag = m[1]!;
    const attrs: Record<string, string> = {};
    let rest = body.slice(tag.length);
    while (rest.trim()) {
      const am = /^\s+([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/.exec(rest);
      if (!am) throw new ZipRefusal(`${part}: malformed attribute in <${tag}>`);
      attrs[am[1]!] = decode(am[3] ?? am[4] ?? '');
      rest = rest.slice(am[0].length);
    }
    const node: XmlNode = { tag, attrs, children: [], text: '' };
    stack[stack.length - 1]!.children.push(node);
    if (!selfClose) stack.push(node);
  }
  if (stack.length !== 1) throw new ZipRefusal(`${part}: an XML element is not closed`);
  const roots = root.children;
  if (roots.length !== 1) throw new ZipRefusal(`${part}: XML must have one root element`);
  return roots[0]!;
}

export function kids(n: XmlNode | undefined | null, name: string): XmlNode[] {
  if (!n) return [];
  return n.children.filter((c) => local(c.tag) === name);
}

export function child(n: XmlNode | undefined | null, name: string): XmlNode | undefined {
  if (!n) return undefined;
  return n.children.find((c) => local(c.tag) === name);
}

export function descendants(n: XmlNode | undefined | null, name: string): XmlNode[] {
  const out: XmlNode[] = [];
  const walk = (x: XmlNode): void => { for (const c of x.children) { if (local(c.tag) === name) out.push(c); walk(c); } };
  if (n) walk(n);
  return out;
}

export function descendant(n: XmlNode | undefined | null, name: string): XmlNode | undefined {
  return descendants(n, name)[0];
}

export function attr(n: XmlNode | undefined | null, name: string): string | undefined {
  if (!n) return undefined;
  if (name in n.attrs) return n.attrs[name];
  const k = Object.keys(n.attrs).find((x) => local(x) === name);
  return k === undefined ? undefined : n.attrs[k];
}

export function nodeText(n: XmlNode): string {
  return n.text + n.children.map((c) => nodeText(c)).join('');
}
