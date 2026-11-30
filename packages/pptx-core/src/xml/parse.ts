import { SaxesParser } from 'saxes';
import { ErrorCode, PptxError } from '../errors.js';
import type { XmlDocument, XmlElement, XmlNode } from './tree.js';

function malformed(reason: string): PptxError {
  return new PptxError(ErrorCode.XML_MALFORMED, `Malformed XML: ${reason}`, { reason });
}

function doctypeForbidden(): PptxError {
  return new PptxError(ErrorCode.XML_DOCTYPE_FORBIDDEN, 'XML DOCTYPE declarations are not allowed');
}

const isWs = (c: string): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r';

/** Index of the first `<` that starts an element, skipping whitespace, PIs and comments. */
function findPrologEnd(text: string): number {
  let i = 0;
  for (;;) {
    while (i < text.length && isWs(text[i] as string)) i++;
    if (text.startsWith('<?', i)) {
      const end = text.indexOf('?>', i + 2);
      if (end < 0) return i;
      i = end + 2;
    } else if (text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4);
      if (end < 0) return i;
      i = end + 3;
    } else if (text.startsWith('<!DOCTYPE', i)) {
      throw doctypeForbidden();
    } else {
      return i;
    }
  }
}

/** Index where the epilog (trailing whitespace, comments, PIs after the root) begins. */
function findEpilogStart(text: string, floor: number): number {
  let end = text.length;
  for (;;) {
    let j = end;
    while (j > floor && isWs(text[j - 1] as string)) j--;
    let start = -1;
    if (text.startsWith('-->', j - 3) && j - 3 >= floor) start = text.lastIndexOf('<!--', j - 3);
    else if (text.startsWith('?>', j - 2) && j - 2 >= floor) start = text.lastIndexOf('<?', j - 2);
    if (start < floor || start < 0) return j;
    end = start;
  }
}

export function parseXml(input: string): XmlDocument {
  const bom = input.charCodeAt(0) === 0xfeff;
  const text = bom ? input.slice(1) : input;

  const parser = new SaxesParser({ xmlns: false, position: false });
  let root: XmlElement | undefined;
  const stack: XmlElement[] = [];

  const push = (node: XmlNode): void => {
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(node);
  };

  parser.on('doctype', () => {
    throw doctypeForbidden();
  });
  parser.on('opentag', (tag) => {
    const el: XmlElement = {
      type: 'element',
      name: tag.name,
      attrs: Object.entries(tag.attributes),
      children: [],
      selfClosing: tag.isSelfClosing,
    };
    if (stack.length === 0) root = el;
    else push(el);
    stack.push(el);
  });
  parser.on('closetag', () => {
    stack.pop();
  });
  parser.on('text', (value) => {
    if (stack.length === 0) return;
    const parent = stack[stack.length - 1] as XmlElement;
    const last = parent.children[parent.children.length - 1];
    if (last && last.type === 'text') last.value += value;
    else parent.children.push({ type: 'text', value });
  });
  parser.on('cdata', (value) => push({ type: 'cdata', value }));
  parser.on('comment', (value) => push({ type: 'comment', value }));
  parser.on('processinginstruction', (pi) =>
    push({ type: 'pi', target: pi.target, body: pi.body }),
  );
  parser.on('error', (err) => {
    throw malformed(err.message);
  });

  // The prolog scan also rejects a DOCTYPE before saxes sees it.
  const prologEnd = findPrologEnd(text);
  try {
    parser.write(text).close();
  } catch (e) {
    if (e instanceof PptxError) throw e;
    throw malformed(e instanceof Error ? e.message : String(e));
  }
  if (!root) throw malformed('no root element');

  const epilogStart = findEpilogStart(text, prologEnd);
  return {
    prolog: text.slice(0, prologEnd),
    bom,
    root,
    epilog: text.slice(epilogStart),
  };
}

export function parseXmlBytes(bytes: Uint8Array): XmlDocument {
  // TextDecoder strips a leading BOM, so detect it here and re-attach it as U+FEFF.
  const hasBom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (hasBom) text = '\uFEFF' + text;
  } catch {
    throw malformed('invalid UTF-8');
  }
  return parseXml(text);
}
