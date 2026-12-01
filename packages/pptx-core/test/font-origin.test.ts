import { describe, expect, it } from 'vitest';
import { openPackage } from '../src/index.js';
import { loadDeck } from '../src/model/deck.js';
import type { Deck } from '../src/model/deck.js';
import { allRunIds, elementAtPath, pathOf } from '../src/model/font-origin.js';
import { NS, nsView } from '../src/model/ns.js';
import { elementOf } from '../src/model/shapes.js';
import type { FontSlot, FontTarget } from '../src/ops/types.js';
import { generateCorpus } from './helpers/corpus.js';
import { buildFixtureDecks } from './helpers/fixture-decks.js';
import { buildDeck, sp, txBody } from './helpers/deck-builder.js';
import type { DeckSpec } from './helpers/deck-builder.js';

const NSDECL =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const GP =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
const GUID = '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}';
const slideXml = (body: string): string =>
  `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld><p:spTree>${GP}${body}</p:spTree></p:cSld></p:sld>`;
const deckOf = (body: string, spec: Partial<DeckSpec> = {}): Deck =>
  loadDeck(openPackage(buildDeck({ slides: [{ xml: slideXml(body) }], ...spec })));
const run = (t: string, rPr = ''): string => `<a:r>${rPr}<a:t>${t}</a:t></a:r>`;
const bodyPh = (runs: string, more = ''): string =>
  sp({ id: 3, name: 'Content 2', ph: { idx: 1 }, inner: txBody(`<a:p>${runs}</a:p>${more}`) });
const MASTER = '/ppt/slideMasters/slideMaster1.xml';

describe('fontOrigin', () => {
  it('finds the run itself', () => {
    const deck = deckOf(bodyPh(run('x', '<a:rPr><a:latin typeface="Arial"/></a:rPr>')));
    expect(deck.fontOrigin('s1-3/p0/r0', 'latin')).toEqual({ kind: 'run', id: 's1-3/p0/r0' });
    // the run defines only latin; ea comes from the master level
    expect(deck.fontOrigin('s1-3/p0/r0', 'eastAsian')).toMatchObject({ owner: 'masterTextStyle' });
  });

  it('finds the master body style level and its holder element', () => {
    const deck = deckOf(bodyPh(run('x')));
    const t = deck.fontOrigin('s1-3/p0/r0', 'latin');
    expect(t).toMatchObject({ kind: 'level', part: MASTER, owner: 'masterTextStyle', level: 0 });
    if (t?.kind !== 'level') throw new Error('level expected');
    const el = elementAtPath(deck.pkg.getXml(MASTER), t.path)!;
    expect(el.name).toBe('a:defRPr');
    expect(el.children.some((c) => c.type === 'element' && c.name === 'a:latin')).toBe(true);
    expect(pathOf(deck.pkg.getXml(MASTER), el)).toEqual(t.path);
  });

  it('reports the shape list-style level index', () => {
    const lst = '<a:lvl2pPr><a:defRPr><a:latin typeface="Georgia"/></a:defRPr></a:lvl2pPr>';
    const xml = sp({
      id: 3,
      name: 'Content 2',
      ph: { idx: 1 },
      inner: txBody(`<a:p><a:pPr lvl="1"/>${run('x')}</a:p>`, { lstStyle: lst }),
    });
    const t = deckOf(xml).fontOrigin('s1-3/p0/r0', 'latin');
    expect(t).toMatchObject({ owner: 'shapeListStyle', level: 1 });
  });

  it('treats p:style/a:fontRef as shapeStyle', () => {
    const box =
      '<p:sp><p:nvSpPr><p:cNvPr id="4" name="T"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr/>' +
      '<p:style><a:lnRef idx="0"/><a:fillRef idx="0"/><a:effectRef idx="0"/><a:fontRef idx="major"/></p:style>' +
      txBody(`<a:p>${run('x')}</a:p>`) +
      '</p:sp>';
    const deck = deckOf(box);
    const t = deck.fontOrigin('s1-4/p0/r0', 'latin');
    expect(t).toMatchObject({ kind: 'level', owner: 'shapeStyle', level: null });
    if (t?.kind !== 'level') throw new Error('level expected');
    expect(elementAtPath(deck.pkg.getXml(t.part), t.path)!.name).toBe('a:fontRef');
  });

  it('finds the table style font', () => {
    const styles =
      `<?xml version="1.0"?><a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="${GUID}">` +
      `<a:tblStyle styleId="${GUID}" styleName="S"><a:wholeTbl><a:tcTxStyle><a:font><a:latin typeface="Verdana"/></a:font></a:tcTxStyle></a:wholeTbl></a:tblStyle></a:tblStyleLst>`;
    const tbl =
      '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="2" name="Table 1"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>' +
      '<p:xfrm><a:off x="0" y="0"/><a:ext cx="3000000" cy="1500000"/></p:xfrm>' +
      '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>' +
      `<a:tblPr><a:tableStyleId>${GUID}</a:tableStyleId></a:tblPr><a:tblGrid><a:gridCol w="1000000"/></a:tblGrid>` +
      `<a:tr h="370840"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>${run('c')}</a:p></a:txBody></a:tc></a:tr>` +
      '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>';
    const deck = deckOf(tbl, { tableStyles: styles });
    const t = deck.fontOrigin('s1-2/c0,0/p0/r0', 'latin');
    expect(t).toMatchObject({ kind: 'level', owner: 'tableStyle', level: null });
    if (t?.kind !== 'level') throw new Error('level expected');
    expect(elementAtPath(deck.pkg.getXml(t.part), t.path)!.name).toBe('a:font');
  });

  it('returns null behind a missing table style barrier', () => {
    const tbl =
      '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="2" name="Table 1"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>' +
      '<p:xfrm><a:off x="0" y="0"/><a:ext cx="3000000" cy="1500000"/></p:xfrm>' +
      '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>' +
      '<a:tblPr><a:tableStyleId>{00000000-0000-0000-0000-000000000000}</a:tableStyleId></a:tblPr><a:tblGrid><a:gridCol w="1000000"/></a:tblGrid>' +
      `<a:tr h="370840"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>${run('c')}</a:p></a:txBody></a:tc></a:tr>` +
      '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>';
    expect(deckOf(tbl).fontOrigin('s1-2/c0,0/p0/r0', 'latin')).toBeNull();
  });

  it('returns null when only the theme defines the font; empty typeface falls through', () => {
    const box = `<p:sp><p:nvSpPr><p:cNvPr id="4" name="T"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr/>${txBody(`<a:p>${run('x', '<a:rPr><a:latin typeface=""/></a:rPr>')}</a:p>`)}</p:sp>`;
    const deck = deckOf(box, {
      presentation: (ids) =>
        `<?xml version="1.0"?><p:presentation ${NSDECL}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>${ids}<p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    });
    expect(deck.fontOrigin('s1-4/p0/r0', 'latin')).toBeNull();
  });
});

describe('fontInheritors', () => {
  const xml =
    bodyPh(
      run('a') + run('b', '<a:rPr><a:latin typeface="Arial"/></a:rPr>'),
      `<a:p>${run('d')}</a:p>`,
    ) +
    `<p:sp><p:nvSpPr><p:cNvPr id="5" name="T2"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr/>${txBody(`<a:p>${run('c')}</a:p>`)}</p:sp>`;

  it('lists runs inheriting a level, excluding runs with their own font', () => {
    const deck = deckOf(xml);
    const t = deck.fontOrigin('s1-3/p0/r0', 'latin')!;
    expect(deck.fontInheritors(t, 'latin')).toEqual(['s1-3/p0/r0', 's1-3/p1/r0']);
    const own = deck.fontOrigin('s1-3/p0/r1', 'latin')!;
    expect(deck.fontInheritors(own, 'latin')).toEqual(['s1-3/p0/r1']);
    expect(deck.fontInheritors({ kind: 'run', id: 's1-3/p0/r0' }, 'latin')).toEqual([]);
  });

  it('groups all text boxes on the presentation default level, caches, and invalidates', () => {
    const deck = deckOf(xml);
    const t = deck.fontOrigin('s1-5/p0/r0', 'latin')!;
    expect(t).toMatchObject({ owner: 'presentationDefault', level: 0 });
    const a = deck.fontInheritors(t, 'latin');
    expect(a).toEqual(['s1-5/p0/r0']);
    a.push('mutated');
    expect(deck.fontInheritors(t, 'latin')).toEqual(['s1-5/p0/r0']);
    deck.invalidate();
    expect(deck.fontInheritors(t, 'latin')).toEqual(['s1-5/p0/r0']);
  });

  it('returns [] for a path that no longer exists or a missing part', () => {
    const deck = deckOf(xml);
    expect(
      deck.fontInheritors(
        { kind: 'level', part: MASTER, path: [99, 99], owner: 'masterTextStyle', level: 0 },
        'latin',
      ),
    ).toEqual([]);
    expect(
      deck.fontInheritors(
        { kind: 'level', part: '/ppt/nope.xml', path: [0], owner: 'master', level: 0 },
        'latin',
      ),
    ).toEqual([]);
  });

  it('elementAtPath rejects text-node steps and pathOf returns null for foreign elements', () => {
    const deck = deckOf(xml);
    const doc = deck.pkg.getXml(MASTER);
    expect(elementAtPath(doc, [])).toBe(doc.root);
    const bad = doc.root.children.findIndex((c) => c.type !== 'element');
    if (bad >= 0) expect(elementAtPath(doc, [bad])).toBeUndefined();
    expect(pathOf(doc, deck.pkg.getXml('/ppt/presentation.xml').root)).toBeNull();
  });
});

describe('fontOrigin agrees with resolveRun (differential)', () => {
  const SLOT_KEY = {
    latin: 'latin',
    eastAsian: 'eastAsian',
    complexScript: 'complexScript',
  } as const;
  const SLOT_LOCAL = { latin: 'latin', eastAsian: 'ea', complexScript: 'cs' } as const;
  const THEMEISH = new Set(['theme', 'builtInDefault', 'unknown']);
  const THEME_REF = /^\+(mj|mn)-(lt|ea|cs)$/;

  /** True when the origin holder points the slot at the theme (`+mn-lt` …) or is a fontRef. */
  function refersToTheme(deck: Deck, origin: FontTarget, runId: string, slot: FontSlot): boolean {
    let holder;
    let ns;
    if (origin.kind === 'run') {
      const doc = deck.pkg.getXml(deck.slides[Number(/^s(\d+)/.exec(runId)![1]) - 1]!.partName);
      ns = nsView(doc);
      holder = ns.child(elementOf.get(deck.getRun(runId))!, NS.A, 'rPr');
    } else {
      const doc = deck.pkg.getXml(origin.part);
      ns = nsView(doc);
      holder = elementAtPath(doc, origin.path);
    }
    if (!holder) return false;
    if (ns.local(holder) === 'fontRef') return true;
    const c = ns.child(holder, NS.A, SLOT_LOCAL[slot]);
    return THEME_REF.test((c && ns.attr(c, 'typeface')) ?? '');
  }

  async function allDecks(): Promise<Array<{ name: string; bytes: Uint8Array }>> {
    return [...buildFixtureDecks(), ...(await generateCorpus())];
  }

  it('origin is null exactly when the font comes from the theme/default/unknown', async () => {
    let checked = 0;
    for (const { name, bytes } of await allDecks()) {
      const deck = loadDeck(openPackage(bytes));
      for (const id of allRunIds(deck)) {
        const r = deck.resolveRun(id);
        for (const slot of ['latin', 'eastAsian', 'complexScript'] as const) {
          const src = r.fonts[SLOT_KEY[slot]].source;
          const origin = deck.fontOrigin(id, slot);
          const where = `${name} ${id} ${slot} (${src})`;
          checked++;
          if (origin === null) {
            expect(THEMEISH.has(src), where).toBe(true);
          } else if (THEMEISH.has(src)) {
            // a level holding "+mn-lt" (or a fontRef to an empty theme slot) still defines the font
            expect(refersToTheme(deck, origin, id, slot), where).toBe(true);
          } else {
            expect(origin.kind === 'run' ? 'run' : origin.owner, where).toBe(src);
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});
