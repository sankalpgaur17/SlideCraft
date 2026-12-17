import { describe, expect, it } from 'vitest';
import {
  beginEdit,
  ErrorCode,
  loadDeck,
  openPackage,
  PptxError,
  validateOperation,
  verifyEdit,
  verifyPackage,
} from '../src/index.js';
import type { Deck, Operation } from '../src/index.js';
import { serializeXml } from '../src/xml/serialize.js';
import { buildDeck, sp, txBody } from './helpers/deck-builder.js';
import { slideXml } from './helpers/shape-deck.js';

const SLIDE1 = '/ppt/slides/slide1.xml';
const reopen = (bytes: Uint8Array): Deck => loadDeck(openPackage(bytes));
const xmlOf = (deck: Deck, part: string): string => serializeXml(deck.pkg.getXml(part));

const R = (t: string) => `<a:r><a:rPr lang="en-US" sz="2000"/><a:t>${t}</a:t></a:r>`;
const DECK = buildDeck({
  slides: [
    {
      xml: slideXml(
        sp({
          id: 3,
          name: 'Box',
          xfrm: { x: 500000, y: 500000, cx: 6000000, cy: 2000000 },
          inner: txBody(
            `<a:p><a:pPr algn="ctr"><a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:buNone/></a:pPr>${R('One')}</a:p>` +
              `<a:p>${R('Two')}</a:p>`,
          ),
        }),
      ),
    },
  ],
});

function snapshot(deck: Deck): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of deck.pkg.listParts())
    if (p.endsWith('.xml') || p.endsWith('.rels')) out.set(p, serializeXml(deck.pkg.getXml(p)));
  return out;
}

describe('setParagraphFormat', () => {
  it('validates its fields and needs at least one property', () => {
    const ok = validateOperation({
      op: 'setParagraphFormat',
      paragraphId: 's1-3/p0',
      alignment: 'l',
      marginLeft: 0,
      indent: -228600,
      lineSpacing: 100,
      spaceBefore: 6,
      spaceAfter: 0,
    });
    expect(ok.ok).toBe(true);
    for (const bad of [
      { op: 'setParagraphFormat', paragraphId: 's1-3/p0' },
      { op: 'setParagraphFormat', paragraphId: 's1-3/p0', alignment: 'centre' },
      { op: 'setParagraphFormat', paragraphId: 's1-3/p0', lineSpacing: 20 },
      { op: 'setParagraphFormat', paragraphId: 's1-3/p0', spaceBefore: -1 },
      { op: 'setParagraphFormat', paragraphId: 's1-3/p0', marginLeft: 1.5 },
      { op: 'setParagraphFormat', paragraphId: 's1-3/p0', indent: 9e9 },
      { op: 'setParagraphFormat', paragraphId: 's1-3/p0', alignment: 'l', extra: 1 },
    ])
      expect(validateOperation(bad).ok).toBe(false);
  });

  it('sets properties on an existing pPr in schema order and on a paragraph without one', () => {
    const deck = reopen(DECK);
    const before = snapshot(deck);
    const edit = beginEdit(deck);
    const ops: Operation[] = [
      {
        op: 'setParagraphFormat',
        paragraphId: 's1-3/p0',
        alignment: 'l',
        lineSpacing: 100,
        spaceBefore: 6,
        spaceAfter: 3,
      },
      {
        op: 'setParagraphFormat',
        paragraphId: 's1-3/p1',
        marginLeft: 228600,
        indent: -228600,
      },
    ];
    const records = edit.apply(ops);
    expect(records[0]!.summary).toBe(
      'Slide 1 paragraph s1-3/p0: alignment left, line spacing 100%, space before 6 pt, space after 3 pt',
    );
    const out = edit.write();
    expect(verifyPackage(out).problems).toEqual([]);
    const after = reopen(out);
    const x = xmlOf(after, SLIDE1);
    expect(x).toContain(
      '<a:pPr algn="l"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:spcBef><a:spcPts val="600"/></a:spcBef><a:spcAft><a:spcPts val="300"/></a:spcAft><a:buNone/></a:pPr>',
    );
    expect(x).toContain('<a:pPr marL="228600" indent="-228600"/>');
    const p0 = after.resolveParagraph('s1-3/p0');
    expect(p0.alignment.value).toBe('l');
    expect(p0.lineSpacing.value).toEqual({ unit: 'pct', value: 1 });
    expect(p0.spaceBefore.value).toEqual({ unit: 'pt', value: 6 });
    expect(after.resolveParagraph('s1-3/p1').marginLeft.value).toBe(228600);
    // the verifier sees the paragraph changes (callers allow them explicitly)
    const v = verifyEdit(DECK, out, { allowedParts: (p) => p === SLIDE1 });
    expect(v.differences.every((d) => d.kind === 'property')).toBe(true);
    expect(v.differences.length).toBeGreaterThan(0);
    edit.undoAll();
    expect(snapshot(deck)).toEqual(before);
  });

  it('refuses unknown paragraphs', () => {
    try {
      beginEdit(reopen(DECK)).apply([
        { op: 'setParagraphFormat', paragraphId: 's1-3/p9', alignment: 'r' },
      ]);
      throw new Error('expected a PptxError');
    } catch (e) {
      expect(e).toBeInstanceOf(PptxError);
      expect((e as PptxError).code).toBe(ErrorCode.OP_TARGET_NOT_FOUND);
    }
  });
});
