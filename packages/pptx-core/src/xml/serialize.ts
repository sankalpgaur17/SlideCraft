import { ErrorCode, PptxError } from '../errors.js';
import type { XmlDocument, XmlElement, XmlNode } from './tree.js';

// XML 1.0 (5th ed.) productions; a qualified name is NCName (":" NCName)?
const START =
  'A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}';
const CHAR = `${START}\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040`;
const NCNAME = `[${START}][${CHAR}]*`;
// eslint-disable-next-line no-misleading-character-class -- XML NameChar legitimately lists combining marks
const QNAME = new RegExp(`^${NCNAME}(?::${NCNAME})?$`, 'u');
const XML_CHARS = /^[\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]*$/u;

function invalid(reason: string, path: string): never {
  throw new PptxError(ErrorCode.XML_INVALID_CONTENT, `Cannot serialise invalid XML: ${reason}`, {
    reason,
    path,
  });
}

function checkChars(s: string, what: string, path: string): void {
  if (!XML_CHARS.test(s)) invalid(`${what} contains a character not allowed in XML 1.0`, path);
}

function checkName(name: string, what: string, path: string): void {
  if (!QNAME.test(name))
    invalid(`${what} name is not a valid XML name: ${JSON.stringify(name)}`, path);
}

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

function writeNode(node: XmlNode, out: string[], path: string): void {
  switch (node.type) {
    case 'text':
      checkChars(node.value, 'text', path);
      out.push(escText(node.value));
      break;
    case 'comment':
      checkChars(node.value, 'comment', path);
      if (node.value.includes('--') || node.value.endsWith('-'))
        invalid('comment contains "--" or ends with "-"', path);
      out.push(`<!--${node.value}-->`);
      break;
    case 'cdata':
      checkChars(node.value, 'CDATA section', path);
      if (node.value.includes(']]>')) invalid('CDATA section contains "]]>"', path);
      out.push(`<![CDATA[${node.value}]]>`);
      break;
    case 'pi':
      checkName(node.target, 'processing-instruction target', path);
      if (node.target.toLowerCase() === 'xml' || node.target.includes(':'))
        invalid('processing-instruction target is reserved or contains ":"', path);
      checkChars(node.body, 'processing instruction', path);
      if (node.body.includes('?>')) invalid('processing instruction body contains "?>"', path);
      out.push(node.body === '' ? `<?${node.target}?>` : `<?${node.target} ${node.body}?>`);
      break;
    case 'element':
      writeElement(node, out, path);
      break;
  }
}

function writeElement(el: XmlElement, out: string[], parentPath: string): void {
  checkName(el.name, 'element', `${parentPath}/${el.name}`);
  const path = `${parentPath}/${el.name}`;
  out.push('<', el.name);
  for (const [k, v] of el.attrs) {
    checkName(k, 'attribute', path);
    checkChars(v, `attribute "${k}" value`, path);
    out.push(' ', k, '="', escAttr(v), '"');
  }
  if (el.selfClosing && el.children.length === 0) {
    out.push('/>');
    return;
  }
  out.push('>');
  for (const c of el.children) writeNode(c, out, path);
  out.push('</', el.name, '>');
}

export function serializeXml(doc: XmlDocument): string {
  const out: string[] = [];
  if (doc.bom) out.push('﻿');
  out.push(doc.prolog);
  writeElement(doc.root, out, '');
  out.push(doc.epilog);
  return out.join('');
}

export function serializeXmlBytes(doc: XmlDocument): Uint8Array {
  return new TextEncoder().encode(serializeXml(doc));
}

/** Serialises one element (no prolog; namespace declarations of ancestors are not added). */
export function serializeElement(el: XmlElement): string {
  const out: string[] = [];
  writeElement(el, out, '');
  return out.join('');
}
