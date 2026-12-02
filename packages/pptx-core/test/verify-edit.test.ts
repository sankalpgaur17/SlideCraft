import { describe, expect, it } from 'vitest';
import {
  assertEditOk,
  beginEdit,
  ErrorCode,
  loadDeck,
  openPackage,
  PptxError,
  verifyEdit,
  writePackage,
} from '../src/index.js';
import type { EditExpectations, Operation } from '../src/index.js';
import { buildDeck, DEFAULT_THEME, sp, txBody } from './helpers/deck-builder.js';
import { slideXml } from './helpers/shape-deck.js';

const run = (t: string, rPr = '<a:rPr lang="en-US"/>'): string =>
  `<a:r>${rPr}<a:t>${t}</a:t></a:r>`;
const box = (paras: string): string =>
  sp({
    id: 4,
    name: 'Box',
    xfrm: { x: 0, y: 0, cx: 1000, cy: 1000 },
    inner: txBody(paras),
  });
const title = (t: string): string =>
  sp({ id: 2, name: 'Title', ph: { type: 'title' }, inner: txBody(`<a:p>${run(t)}</a:p>`) });

const deckBytes = (body: string, theme = DEFAULT_THEME): Uint8Array =>
  buildDeck({ theme, slides: [{ xml: slideXml(body) }] });

const BASE = title('Revenue 2026') + box(`<a:p>${run('Up 12%')}${run(' on $4.5m')}</a:p>`);
const ALL: EditExpectations = { allowedParts: () => true, expectedFonts: new Map() };
const SLIDES_ONLY: EditExpectations = {
  allowedParts: (p) => p.startsWith('/ppt/slides/'),
  expectedFonts: new Map(),
};

describe('verifyEdit', () => {
  it('accepts an unchanged round trip', () => {
    const original = deckBytes(BASE);
    const out = writePackage(openPackage(original));
    const report = verifyEdit(original, out, ALL);
    expect(report.differences).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.changedParts).toEqual([]);
    expect(report.counts).toEqual({ slides: 1, shapes: 2, runs: 3 });
    expect(() => assertEditOk(report)).not.toThrow();
  });

  it('reports a changed character as a text difference', () => {
    const original = deckBytes(BASE);
    const out = deckBytes(BASE.replace('12%', '13%'));
    const report = verifyEdit(original, out, ALL);
    expect(report.ok).toBe(false);
    expect(report.differences.map((d) => d.kind)).toContain('text');
    expect(report.differences.find((d) => d.kind === 'text')!.where).toBe('s1-4/p0/r0');
  });

  it('reports a dropped run', () => {
    const original = deckBytes(BASE);
    const out = deckBytes(title('Revenue 2026') + box(`<a:p>${run('Up 12%')}</a:p>`));
    const kinds = verifyEdit(original, out, ALL).differences.map((d) => d.kind);
    expect(kinds).toContain('runs');
  });

  it('reports dropped shapes and paragraphs', () => {
    const original = deckBytes(BASE);
    const kinds1 = verifyEdit(original, deckBytes(title('Revenue 2026')), ALL).differences.map(
      (d) => d.kind,
    );
    expect(kinds1).toContain('shapes');
    const out = deckBytes(
      title('Revenue 2026') + box(`<a:p>${run('Up 12%')}${run(' on $4.5m')}</a:p><a:p/>`),
    );
    expect(verifyEdit(original, out, ALL).differences.map((d) => d.kind)).toContain('paragraphs');
  });

  it('reports a different slide count', () => {
    const original = deckBytes(BASE);
    const out = buildDeck({ slides: [{ xml: slideXml(BASE) }, { xml: slideXml(BASE) }] });
    const kinds = verifyEdit(original, out, ALL).differences.map((d) => d.kind);
    expect(kinds).toContain('slideCount');
  });

  it('reports a size change made without an operation as a property difference', () => {
    const original = deckBytes(BASE);
    const out = deckBytes(
      BASE.replace('<a:rPr lang="en-US"/><a:t>Up', '<a:rPr lang="en-US" sz="4000"/><a:t>Up'),
    );
    const diffs = verifyEdit(original, out, SLIDES_ONLY).differences;
    expect(diffs.map((d) => [d.kind, d.where, d.detail.split(' ')[0]])).toEqual([
      ['property', 's1-4/p0/r0', 'size'],
      ['property', 's1-4/p0/r0', 'renderedSize'],
    ]);
  });

  it('reports a paragraph property change', () => {
    const original = deckBytes(BASE);
    const out = deckBytes(
      BASE.replace(
        '<a:p><a:r><a:rPr lang="en-US"/><a:t>Up',
        '<a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US"/><a:t>Up',
      ),
    );
    const diffs = verifyEdit(original, out, ALL).differences;
    expect(diffs).toEqual([expect.objectContaining({ kind: 'property', where: 's1-4/p0' })]);
  });

  it('reports a change to a part that is not allowed', () => {
    const original = deckBytes(BASE);
    const out = deckBytes(BASE, DEFAULT_THEME.replace('70AD47', '70AD48'));
    const report = verifyEdit(original, out, SLIDES_ONLY);
    expect(report.changedParts).toEqual(['/ppt/theme/theme1.xml']);
    expect(report.differences).toEqual([
      expect.objectContaining({ kind: 'part', where: '/ppt/theme/theme1.xml' }),
    ]);
  });

  it('reports a font change that is not expected, and accepts it when listed', () => {
    const original = deckBytes(BASE);
    const deck = loadDeck(openPackage(original));
    const edit = beginEdit(deck);
    const op: Operation = {
      op: 'setFontRef',
      target: { kind: 'run', id: 's1-4/p0/r1' },
      slot: 'latin',
      typeface: 'Arial',
    };
    edit.apply([op]);
    const out = edit.write();
    const report = verifyEdit(original, out, SLIDES_ONLY);
    expect(report.changedParts).toEqual(['/ppt/slides/slide1.xml']);
    expect(report.differences).toEqual([
      expect.objectContaining({ kind: 'font', where: 's1-4/p0/r1' }),
    ]);
    expect(() => assertEditOk(report)).toThrow(PptxError);
    try {
      assertEditOk(report);
    } catch (e) {
      expect((e as PptxError).code).toBe(ErrorCode.EDIT_VERIFY_FAILED);
      expect((e as PptxError).detail?.differences).toEqual(report.differences);
    }

    const listed = verifyEdit(original, out, {
      ...SLIDES_ONLY,
      expectedFonts: new Map([['s1-4/p0/r1', { latin: 'Arial' }]]),
    });
    expect(listed.ok).toBe(true);
    const wrong = verifyEdit(original, out, {
      ...SLIDES_ONLY,
      expectedFonts: new Map([['s1-4/p0/r1', { latin: 'Georgia' }]]),
    });
    expect(wrong.differences.map((d) => d.kind)).toEqual(['font']);
  });

  it('reports an output that cannot be opened as an integrity difference', () => {
    const original = deckBytes(BASE);
    const report = verifyEdit(original, new Uint8Array([1, 2, 3]), ALL);
    expect(report.ok).toBe(false);
    expect(report.differences[0]!.kind).toBe('integrity');
  });

  it('ignores integrity problems the original already had', () => {
    const original = buildDeck({ slides: [{ xml: slideXml(BASE) }], omitLayoutPart: [0] });
    const report = verifyEdit(original, writePackage(openPackage(original)), ALL);
    expect(report.differences).toEqual([]);
  });

  it('reports parts added or removed', () => {
    const original = deckBytes(BASE);
    const out = buildDeck({
      slides: [{ xml: slideXml(BASE) }],
      extraParts: [{ name: '/custom/x.xml', contentType: 'application/xml', xml: '<x/>' }],
    });
    const report = verifyEdit(original, out, ALL);
    expect(report.differences).toContainEqual(
      expect.objectContaining({ kind: 'part', where: '/custom/x.xml' }),
    );
  });
});
