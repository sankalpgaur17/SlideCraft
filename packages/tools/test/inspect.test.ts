import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { PptxError } from '@slidecraft/pptx-core';
import { describeFileError, inspectFile, MAX_INPUT_BYTES, ToolError } from '../src/index.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
import { buildRichDeck } from '../../pptx-core/test/helpers/structure-decks.js';

const SIG = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const utf16 = (s: string): number[] => [...s].flatMap((c) => [c.charCodeAt(0), 0]);
const problem = (b: Uint8Array) => {
  const r = inspectFile(b);
  if (r.ok) throw new Error('expected a problem');
  return r.problem;
};

describe('inspectFile', () => {
  it('describes a deck that opens', () => {
    const r = inspectFile(buildRichDeck());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.info.kind).toBe('pptx');
    expect(r.info.slides).toBe(4);
    expect(r.info.hiddenSlides).toBe(1);
    expect(r.info.notes).toEqual([]);
  });

  it('turns every refusal into a plain message with a way forward', () => {
    expect(problem(new Uint8Array(0)).code).toBe('EMPTY');
    expect(problem(strToU8('%PDF-1.7 ...')).title).toBe('This is a PDF');
    expect(problem(strToU8('just some text')).title).toBe('This file looks damaged');
    const enc = new Uint8Array([...SIG, ...new Array(600).fill(7), ...utf16('EncryptionInfo'), 1]);
    expect(problem(enc).title).toBe('This file is password-protected');
    const ppt = new Uint8Array([...SIG, ...new Array(100).fill(0xee)]);
    expect(problem(ppt).detail).toMatch(/Save As/);
    const big = { length: MAX_INPUT_BYTES + 1 } as unknown as Uint8Array;
    expect(problem(big).code).toBe('TOO_LARGE');
  });

  it('names Word and Excel files', () => {
    const docx = zipSync({
      '[Content_Types].xml': strToU8(
        '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      ),
      '_rels/.rels': strToU8(
        '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      ),
      'word/document.xml': strToU8('<?xml version="1.0"?><w:document xmlns:w="urn:w"/>'),
    });
    expect(problem(docx).title).toBe('This is a Word document');
  });

  it('notes macros, templates and decks with no slides', () => {
    const files = unzipSync(buildRichDeck());
    const ct = new TextDecoder().decode(files['[Content_Types].xml']);
    files['[Content_Types].xml'] = strToU8(
      ct.replace('presentationml.presentation.main+xml', 'presentationml.template.main+xml'),
    );
    const r = inspectFile(zipSync(files));
    expect(r.ok && r.info.kind).toBe('potx');
    expect(r.ok && r.info.notes.join(' ')).toMatch(/template/);
    const pptm = patch(buildRichDeck())
      .replace(
        '[Content_Types].xml',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml',
        'application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml',
      )
      .bytes();
    const m = inspectFile(pptm);
    expect(m.ok && m.info.macros).toBe(true);
    expect(m.ok && m.info.notes[0]).toMatch(/macros/);
  });

  it('describes errors thrown by the tools', () => {
    expect(describeFileError(new PptxError('ZIP_TOO_LARGE', 'x')).title).toMatch(/too big/);
    expect(describeFileError(new PptxError('EDIT_VERIFY_FAILED', 'x')).detail).toMatch(/untouched/);
    expect(
      describeFileError(new ToolError('INVALID_OPTION', 'This deck has no sections')).detail,
    ).toBe('This deck has no sections');
    expect(describeFileError(new Error('boom')).title).toBe('Something went wrong');
    const all = JSON.stringify(
      ['ENCRYPTED', 'LEGACY_PPT', 'STRICT_OOXML', 'NOT_ZIP', 'MISSING_MAIN_PART'].map((c) =>
        describeFileError(new PptxError(c as 'NOT_ZIP', 'x')),
      ),
    );
    expect(all).not.toMatch(/[\u2013\u2014]/);
  });
});
