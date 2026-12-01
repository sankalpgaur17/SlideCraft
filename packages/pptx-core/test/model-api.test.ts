import { describe, expect, it } from 'vitest';
import * as index from '../src/index.js';
import * as internal from '../src/internal.js';
import { generateCorpus } from './helpers/corpus.js';

describe('public model API', () => {
  it('loadDeck works end-to-end on text-basic', async () => {
    const bytes = (await generateCorpus()).find((d) => d.name === 'text-basic')!.bytes;
    const deck = index.loadDeck(index.openPackage(bytes));
    expect(deck).toBeInstanceOf(index.Deck);
    const shape = deck.slides[0]!.shapes.find((s) => s.paragraphs.some((p) => p.runs.length > 0))!;
    const run = deck.resolveRun(shape.paragraphs[0]!.runs[0]!.id);
    expect(run.size.value).toBeGreaterThan(0);
    expect(typeof run.effectiveFont.value === 'string' || run.effectiveFont.value === null).toBe(
      true,
    );
  });

  it('keeps model internals out of the public entry point', () => {
    expect('elementOf' in index).toBe(false);
    expect('nsView' in index).toBe(false);
    expect('NS' in index).toBe(false);
  });

  it('exposes model internals on the internal entry point', () => {
    expect(typeof internal.elementOf.get).toBe('function');
    expect(typeof internal.nsView).toBe('function');
    expect(internal.NS).toBeDefined();
  });
});

describe('public edit API', () => {
  it('exports the edit engine: session, validation and verifier', async () => {
    for (const name of ['beginEdit', 'validateOperation', 'verifyEdit', 'assertEditOk'] as const)
      expect(typeof index[name], name).toBe('function');
    const bytes = (await generateCorpus()).find((d) => d.name === 'text-basic')!.bytes;
    const deck = index.loadDeck(index.openPackage(bytes));
    const edit: index.EditSession = index.beginEdit(deck);
    const op: index.Operation = {
      op: 'setThemeFont',
      theme: deck.themeParts[0]!,
      collection: 'minor',
      slot: 'latin',
      typeface: 'Verdana',
    };
    expect(index.validateOperation(op).ok).toBe(true);
    const [change]: index.ChangeRecord[] = edit.apply([op]);
    expect(edit.undo(change!.id)).toEqual([change!.id]);
    const report: index.EditReport = index.verifyEdit(bytes, edit.write(), {
      allowedParts: () => false,
      expectedFonts: new Map(),
    } satisfies index.EditExpectations);
    expect(report.ok).toBe(true);
    expect(() => index.assertEditOk(report)).not.toThrow();
  });

  it('keeps edit internals out of the public entry point', () => {
    expect('applyOperation' in index).toBe(false);
    expect('restoreElement' in index).toBe(false);
    expect('commit' in index).toBe(false);
    const none: index.EditDifference[] = [];
    expect(none).toEqual([]);
  });
});
