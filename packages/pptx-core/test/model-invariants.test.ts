import { describe, expect, it } from 'vitest';
import { openPackage, writePackage } from '../src/index.js';
import { loadDeck } from '../src/model/deck.js';
import type { Deck } from '../src/model/deck.js';
import type { Paragraph, Shape, Source } from '../src/model/types.js';
import { generateCorpus } from './helpers/corpus.js';
import { buildFixtureDecks } from './helpers/fixture-decks.js';

const SOURCES: ReadonlySet<string> = new Set<Source>([
  'run',
  'paragraph',
  'shape',
  'shapeListStyle',
  'layout',
  'master',
  'masterTextStyle',
  'presentationDefault',
  'theme',
  'shapeStyle',
  'tableStyle',
  'builtInDefault',
  'unknown',
]);

async function allDecks(): Promise<Array<{ name: string; bytes: Uint8Array }>> {
  return [...(await generateCorpus()), ...buildFixtureDecks()];
}

/** Visits every object carrying a `source` key and checks the Resolved contract. */
function checkResolved(v: unknown, path: string, counter: { n: number }): void {
  if (Array.isArray(v)) {
    v.forEach((x, i) => checkResolved(x, `${path}[${i}]`, counter));
    return;
  }
  if (v === null || typeof v !== 'object') return;
  const o = v as Record<string, unknown>;
  if ('source' in o) {
    counter.n++;
    expect(SOURCES.has(o.source as string), `${path}: invalid source ${String(o.source)}`).toBe(
      true,
    );
    if (o.source === 'unknown') {
      expect(
        typeof o.reason === 'string' && o.reason.length > 0,
        `${path}: unknown without reason`,
      ).toBe(true);
    }
    return;
  }
  for (const [k, x] of Object.entries(o)) checkResolved(x, `${path}.${k}`, counter);
}

function walkShapes(shapes: readonly Shape[], visit: (s: Shape) => void): void {
  for (const s of shapes) {
    visit(s);
    walkShapes(s.children, visit);
  }
}

function resolveEverything(deck: Deck, name: string): { ids: string[]; resolved: number } {
  const ids: string[] = [];
  const counter = { n: 0 };
  const para = (p: Paragraph): void => {
    ids.push(p.id);
    checkResolved(deck.resolveParagraph(p.id), `${name}:${p.id}`, counter);
    for (const r of p.runs) {
      ids.push(r.id);
      checkResolved(deck.resolveRun(r.id), `${name}:${r.id}`, counter);
    }
  };
  for (const slide of deck.slides) {
    checkResolved(deck.resolveBackground(slide.index), `${name}:bg${slide.index}`, counter);
    walkShapes(slide.shapes, (s) => {
      ids.push(s.id);
      checkResolved(deck.resolveShape(s.id), `${name}:${s.id}`, counter);
      s.paragraphs.forEach(para);
      for (const c of s.table?.cells ?? []) {
        ids.push(c.id);
        checkResolved(deck.resolveCellFill(c.id), `${name}:${c.id}`, counter);
        c.paragraphs.forEach(para);
      }
    });
  }
  return { ids, resolved: counter.n };
}

describe('model invariants over the corpus and fixtures', () => {
  it('has a meaningful deck list', async () => {
    expect((await allDecks()).length).toBeGreaterThanOrEqual(20);
  });

  it('resolves everything without throwing; every Resolved has a valid source and reason', async () => {
    let total = 0;
    for (const d of await allDecks()) {
      const deck = loadDeck(openPackage(d.bytes));
      total += resolveEverything(deck, d.name).resolved;
      void deck.warnings;
      void deck.skipped;
    }
    expect(total).toBeGreaterThan(500);
  });

  it('ids are unique within a deck and stable across fresh loads', async () => {
    for (const d of await allDecks()) {
      const a = resolveEverything(loadDeck(openPackage(d.bytes)), d.name).ids;
      const b = resolveEverything(loadDeck(openPackage(d.bytes)), d.name).ids;
      expect(new Set(a).size, `${d.name}: duplicate ids`).toBe(a.length);
      expect(b, d.name).toEqual(a);
    }
  });

  it('never modifies the package: bytes identical before and after loading and resolving', async () => {
    for (const d of await allDecks()) {
      const pkg = openPackage(d.bytes);
      const before = writePackage(pkg);
      const deck = loadDeck(pkg);
      resolveEverything(deck, d.name);
      const after = writePackage(pkg);
      expect(Buffer.from(after).equals(Buffer.from(before)), `${d.name}: package changed`).toBe(
        true,
      );
      expect(
        Buffer.from(writePackage(openPackage(d.bytes))).equals(Buffer.from(before)),
        d.name,
      ).toBe(true);
    }
  });
});
