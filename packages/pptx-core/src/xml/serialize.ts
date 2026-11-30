import type { XmlDocument, XmlElement, XmlNode } from './tree.js';

const escAttr = (s: string): string =>
  s.replace(/[&<"\t\n\r]/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '"':
        return '&quot;';
      case '\t':
        return '&#x9;';
      case '\n':
        return '&#xA;';
      default:
        return '&#xD;';
    }
  });

const escText = (s: string): string =>
  s.replace(/[&<>\r]/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&#xD;',
  );

function writeNode(node: XmlNode, out: string[]): void {
  switch (node.type) {
    case 'text':
      out.push(escText(node.value));
      break;
    case 'comment':
      out.push(`<!--${node.value}-->`);
      break;
    case 'cdata':
      out.push(`<![CDATA[${node.value}]]>`);
      break;
    case 'pi':
      out.push(node.body === '' ? `<?${node.target}?>` : `<?${node.target} ${node.body}?>`);
      break;
    case 'element':
      writeElement(node, out);
      break;
  }
}

function writeElement(el: XmlElement, out: string[]): void {
  out.push('<', el.name);
  for (const [k, v] of el.attrs) out.push(' ', k, '="', escAttr(v), '"');
  if (el.selfClosing && el.children.length === 0) {
    out.push('/>');
    return;
  }
  out.push('>');
  for (const c of el.children) writeNode(c, out);
  out.push('</', el.name, '>');
}

export function serializeXml(doc: XmlDocument): string {
  const out: string[] = [];
  if (doc.bom) out.push('﻿');
  out.push(doc.prolog);
  writeElement(doc.root, out);
  out.push(doc.epilog);
  return out.join('');
}

export function serializeXmlBytes(doc: XmlDocument): Uint8Array {
  return new TextEncoder().encode(serializeXml(doc));
}
