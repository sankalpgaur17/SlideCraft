import { describe, expect, it } from 'vitest';
import { openPackage, writePackage } from '../src/index.js';
import { loadDeck } from '../src/model/deck.js';
import { serializeXmlBytes } from '../src/xml/serialize.js';
import { buildDeck, sp, txBody } from './helpers/deck-builder.js';
import { slideXml } from './helpers/shape-deck.js';
import type { Deck } from '../src/model/deck.js';
import type {
  Fill,
  Paragraph,
  Resolved,
  ResolvedRun,
  ResolvedShape,
  Shape,
  Source,
} from '../src/model/types.js';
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
function checkResolved(v: unknown, path: string, counter: { n: number }, top = true): void {
  if (top) expect(v !== null && typeof v === 'object', `${path}: top-level result`).toBe(true);
  if (Array.isArray(v)) {
    v.forEach((x, i) => checkResolved(x, `${path}[${i}]`, counter, false));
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
  for (const [k, x] of Object.entries(o)) checkResolved(x, `${path}.${k}`, counter, false);
}

function walkShapes(shapes: readonly Shape[], visit: (s: Shape) => void): void {
  for (const s of shapes) {
    visit(s);
    walkShapes(s.children, visit);
  }
}

interface Facts {
  ids: string[];
  resolved: number;
  shapes: Shape[];
  rshapes: ResolvedShape[];
  runs: ResolvedRun[];
  cellFills: Array<Resolved<Fill>>;
  bgs: Array<Resolved<Fill>>;
}

function resolveEverything(deck: Deck, name: string): Facts {
  const ids: string[] = [];
  const facts: Facts = {
    ids,
    resolved: 0,
    shapes: [],
    rshapes: [],
    runs: [],
    cellFills: [],
    bgs: [],
  };
  const counter = { n: 0 };
  const para = (p: Paragraph): void => {
    ids.push(p.id);
    checkResolved(deck.resolveParagraph(p.id), `${name}:${p.id}`, counter);
    for (const r of p.runs) {
      ids.push(r.id);
      const rr = deck.resolveRun(r.id);
      facts.runs.push(rr);
      checkResolved(rr, `${name}:${r.id}`, counter);
    }
  };
  for (const slide of deck.slides) {
    const bg = deck.resolveBackground(slide.index);
    facts.bgs.push(bg);
    checkResolved(bg, `${name}:bg${slide.index}`, counter);
    walkShapes(slide.shapes, (s) => {
      ids.push(s.id);
      const rs = deck.resolveShape(s.id);
      facts.shapes.push(s);
      facts.rshapes.push(rs);
      checkResolved(rs, `${name}:${s.id}`, counter);
      s.paragraphs.forEach(para);
      for (const c of s.table?.cells ?? []) {
        ids.push(c.id);
        const cf = deck.resolveCellFill(c.id);
        facts.cellFills.push(cf);
        checkResolved(cf, `${name}:${c.id}`, counter);
        c.paragraphs.forEach(para);
      }
    });
  }
  facts.resolved = counter.n;
  return facts;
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

  it('never modifies the package: parsed trees and bytes unchanged by loading and resolving', async () => {
    for (const d of await allDecks()) {
      const pkg = openPackage(d.bytes);
      const before = writePackage(pkg);
      const snap = snapshotXml(pkg);
      const deck = loadDeck(pkg);
      resolveEverything(deck, d.name);
      expect(changedParts(pkg, snap), `${d.name}: cached XML trees mutated`).toEqual([]);
      expect(pkg.dirty.size, `${d.name}: dirty parts`).toBe(0);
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

  it('self-test: the tree checker detects an in-place mutation of a cached tree', async () => {
    const d = buildFixtureDecks().find((x) => x.name === 'default-title-body-box')!;
    const pkg = openPackage(d.bytes);
    const snap = snapshotXml(pkg);
    const deck = loadDeck(pkg);
    resolveEverything(deck, d.name);
    expect(changedParts(pkg, snap)).toEqual([]);
    const slidePart = deck.slides[0]!.partName;
    pkg.getXml(slidePart).root.attrs.push(['x-mutated', '1']);
    expect(changedParts(pkg, snap)).toEqual([slidePart]);
    // the byte comparison alone would miss it: the part is not marked dirty
    expect(pkg.dirty.size).toBe(0);
  });
});

type Snapshot = Map<string, Uint8Array>;

function xmlParts(pkg: ReturnType<typeof openPackage>): string[] {
  return pkg
    .listParts()
    .filter((n) => /xml$/.test(pkg.contentType(n) ?? '') && !n.endsWith('.rels'));
}

function snapshotXml(pkg: ReturnType<typeof openPackage>): Snapshot {
  return new Map(xmlParts(pkg).map((n) => [n, serializeXmlBytes(pkg.getXml(n))]));
}

function changedParts(pkg: ReturnType<typeof openPackage>, snap: Snapshot): string[] {
  const out: string[] = [];
  for (const [n, bytes] of snap) {
    if (!Buffer.from(serializeXmlBytes(pkg.getXml(n))).equals(Buffer.from(bytes))) out.push(n);
  }
  return out;
}

describe('fixtures exercise their feature', () => {
  const facts = (name: string): { deck: Deck; f: Facts } => {
    const d = buildFixtureDecks().find((x) => x.name === name)!;
    const deck = loadDeck(openPackage(d.bytes));
    return { deck, f: resolveEverything(deck, name) };
  };
  const codes = (deck: Deck): string[] => deck.warnings.map((w) => w.code);

  it('missing layout / theme / unmatched placeholder warn', () => {
    expect(codes(facts('missing-layout').deck)).toContain('MISSING_LAYOUT');
    expect(codes(facts('missing-theme').deck)).toContain('MISSING_THEME');
    expect(codes(facts('unmatched-placeholder').deck)).toContain('PLACEHOLDER_UNMATCHED');
    expect(codes(facts('table-style-missing-part').deck)).toContain('TABLE_STYLE_MISSING');
  });

  it('styled table takes values from the table style', () => {
    const { f, deck } = facts('table-style');
    expect(f.cellFills.some((c) => c.source === 'tableStyle')).toBe(true);
    expect(
      f.runs.some((r) => r.bold.source === 'tableStyle' || r.colour.source === 'tableStyle'),
    ).toBe(true);
    expect(deck.warnings).toEqual([]);
  });

  it('nested groups have parented children', () => {
    const { f } = facts('nested-groups');
    expect(f.shapes.some((s) => s.kind === 'group')).toBe(true);
    expect(f.shapes.some((s) => s.parentId !== null)).toBe(true);
    expect(
      f.shapes.some(
        (s) => s.parentId !== null && f.shapes.find((g) => g.id === s.parentId)?.parentId != null,
      ),
    ).toBe(true);
  });

  it('Hindi and Arabic runs are detected', () => {
    const scripts = new Set(facts('scripts-hindi-arabic').f.runs.map((r) => r.script));
    expect(scripts.has('Deva')).toBe(true);
    expect(scripts.has('Arab')).toBe(true);
  });

  it('autofit shrinks the rendered size', () => {
    const { f } = facts('autofit');
    expect(
      f.runs.some(
        (r) =>
          r.renderedSize !== undefined &&
          r.size.value !== undefined &&
          r.renderedSize < r.size.value,
      ),
    ).toBe(true);
    expect(new Set(f.rshapes.map((r) => r.autofit.value?.type))).toEqual(
      new Set(['normal', 'shape', 'none']),
    );
  });

  it('gradient fill resolves to a gradient', () => {
    expect(facts('gradient-fill').f.rshapes.some((r) => r.fill.value?.type === 'gradient')).toBe(
      true,
    );
  });

  it('bgRef backgrounds resolve with a source and a fill', () => {
    const { f } = facts('bgref-background');
    expect(f.bgs).toHaveLength(4);
    expect(f.bgs[0]!.value?.type).toBe('solid');
    expect(f.bgs[0]!.source).toBe('shape');
    expect(['master', 'layout']).toContain(f.bgs[3]!.source);
    expect(f.bgs[3]!.value).toBeDefined();
    expect(f.bgs[1]!.value).toMatchObject({ type: 'solid', colour: { rgb: '123456' } });
    expect(f.bgs[2]!.source).toBe('unknown');
  });

  it('non-standard prefixes parse like their conventional twin', () => {
    const twin = buildDeck({
      slides: [
        {
          xml: slideXml(
            sp({
              id: 2,
              name: 'T',
              ph: { type: 'title' },
              inner: txBody('<a:p><a:r><a:rPr sz="2400" b="1"/><a:t>Prefixed</a:t></a:r></a:p>'),
            }),
          ),
        },
      ],
    });
    const a = facts('non-standard-prefixes');
    const b = resolveEverything(loadDeck(openPackage(twin)), 'twin');
    expect(a.f.shapes.length).toBe(b.shapes.length);
    expect(a.f.shapes.length).toBeGreaterThan(0);
    expect(a.f.runs[0]!.size.value).toBe(24);
    expect(a.f.runs.map((r) => [r.size.value, r.bold.value])).toEqual(
      b.runs.map((r) => [r.size.value, r.bold.value]),
    );
  });

  it('AlternateContent is flagged', () => {
    expect(facts('alternate-content').f.shapes.some((s) => s.alternateContent)).toBe(true);
  });

  it('hidden slide, notes and sections are read', () => {
    const { deck } = facts('hidden-notes-sections');
    expect(deck.slides.some((s) => s.hidden)).toBe(true);
    expect(deck.slides.some((s) => s.notesText !== null && s.notesText.includes('Note one'))).toBe(
      true,
    );
    expect(deck.sections.length).toBeGreaterThan(0);
  });
});
