import { describe, expect, it } from 'vitest';
import { beginEdit, loadDeck, openPackage, verifyPackage } from '../src/index.js';
import { buildEditDeck, rect } from './helpers/edit-decks.js';

// Ops confined to one run's or one shape's properties keep the deck's shape trees and only drop
// resolved values; the model must still see every change at once, also in new `a:rPr` elements.
const plain = '<a:p><a:r><a:t>Plain</a:t></a:r><a:r><a:t>Two</a:t></a:r></a:p>';
const input = buildEditDeck({ slide2: rect(20, 0, 0, 2000000, 800000, '', plain) });

describe('edits confined to a run or a shape', () => {
  it('see new run properties at once, also in an rPr the edit created', () => {
    const deck = loadDeck(openPackage(input));
    const edit = beginEdit(deck);
    const shape = deck.getShape('s2-20');
    const [a, b] = shape.paragraphs[0]!.runs;
    edit.apply([{ op: 'setFontSize', target: { kind: 'run', id: a!.id }, size: 31 }]);
    // the same model objects: no re-parse of the slide
    expect(deck.getShape('s2-20')).toBe(shape);
    expect(deck.resolveRun(a!.id).size.value).toBe(31);
    edit.apply([
      { op: 'setColour', target: { kind: 'runText', id: a!.id }, colour: { srgb: 'FF0000' } },
      { op: 'setLang', runId: a!.id, lang: 'fr-FR' },
      { op: 'setRunStyle', runId: b!.id, bold: true },
      { op: 'setFontRef', target: { kind: 'run', id: b!.id }, slot: 'latin', typeface: 'Arial' },
    ]);
    expect(deck.resolveRun(a!.id).size.value).toBe(31);
    expect(deck.resolveRun(a!.id).colour.value?.rgb).toBe('FF0000');
    expect(deck.resolveRun(a!.id).lang.value).toBe('fr-FR');
    expect(deck.resolveRun(b!.id).bold.value).toBe(true);
    expect(deck.resolveRun(b!.id).effectiveFont.value).toBe('Arial');

    const out = loadDeck(openPackage(edit.write()));
    expect(out.resolveRun(a!.id).size.value).toBe(31);
    expect(out.resolveRun(b!.id).effectiveFont.value).toBe('Arial');
    expect(verifyPackage(edit.write()).ok).toBe(true);
  });

  it('see a paragraph with new runs at once, keeping the rest of the slide model', () => {
    const deck = loadDeck(openPackage(input));
    const edit = beginEdit(deck);
    const shape = deck.getShape('s2-20');
    const pid = shape.paragraphs[0]!.id;
    const [rec] = edit.apply([
      { op: 'replaceParagraphText', paragraphId: pid, text: 'One\nTwo three' },
    ]);
    expect(deck.getShape('s2-20')).toBe(shape);
    const para = deck.getParagraph(pid);
    expect(para.runs.map((r) => [r.kind, r.text])).toEqual([
      ['text', 'One'],
      ['break', '\n'],
      ['text', 'Two three'],
    ]);
    expect(deck.getRun(para.runs[2]!.id).text).toBe('Two three');
    expect(() => deck.getRun(`${pid}/r3`)).toThrow();
    edit.apply([{ op: 'setLang', runId: para.runs[2]!.id, lang: 'de-DE' }]);
    expect(deck.resolveRun(para.runs[2]!.id).lang.value).toBe('de-DE');
    edit.undo(rec!.id);
    expect(deck.getParagraph(pid).runs.map((r) => r.text)).toEqual(['Plain', 'Two']);
    const out = loadDeck(openPackage(edit.write()));
    expect(out.getParagraph(pid).runs.map((r) => r.text)).toEqual(['Plain', 'Two']);
  });

  it('see moved shapes and new fills at once, and after undo', () => {
    const deck = loadDeck(openPackage(input));
    const edit = beginEdit(deck);
    const [move] = edit.apply([{ op: 'setShapeBounds', id: 's2-20', x: 100000, y: 200000 }]);
    expect(deck.resolveShape('s2-20').bounds.value).toMatchObject({ x: 100000, y: 200000 });
    edit.apply([
      { op: 'setColour', target: { kind: 'shapeFill', id: 's2-20' }, colour: { srgb: '00FF00' } },
    ]);
    const fill = deck.resolveShape('s2-20').fill.value;
    expect(fill?.type === 'solid' ? fill.colour.rgb : null).toBe('00FF00');
    edit.undo(move!.id);
    expect(deck.resolveShape('s2-20').bounds.value).toMatchObject({ x: 0, y: 0 });
  });
});
