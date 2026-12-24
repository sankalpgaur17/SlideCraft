// Scope guard of Infographics: building an infographic may change nothing in the deck except the
// intended new (or replaced) shapes on the chosen slide. A structural diff of the two packages
// checks every part: themes, masters, layouts, fonts, slide size, other slides, notes and the
// slide's other shapes must be identical, and the only new shapes are one group "Infographic".
import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { PptxPackage } from '@slidecraft/pptx-core';
import {
  buildInfographic,
  LAYOUTS,
  planOfMapping,
  readSlideContent,
  rulesMapping,
} from '../src/index.js';
import type { LayoutId } from '../src/index.js';
import {
  DEFAULT_LAYOUT,
  DEFAULT_MASTER,
  DEFAULT_THEME,
} from '../../pptx-core/test/helpers/deck-builder.js';
import { buildInfoDeck, COMPARE, KPI, PROCESS, PROS, TIMELINE } from './helpers/info-deck.js';
import type { InfoSlide } from './helpers/info-deck.js';

const text = (b: Uint8Array): string => new TextDecoder().decode(b);

/** The top-level children of `<p:spTree>`, as their exact XML text, after the group properties. */
function topShapes(xml: string): string[] {
  const start = xml.indexOf('<p:spTree>') + '<p:spTree>'.length;
  const end = xml.lastIndexOf('</p:spTree>');
  const body = xml.slice(start, end);
  const out: string[] = [];
  const tag = /<(\/?)([A-Za-z0-9:]+)\b[^>]*?(\/?)>/g;
  let depth = 0;
  let from = -1;
  for (let m = tag.exec(body); m; m = tag.exec(body)) {
    const closing = m[1] === '/';
    const selfClosing = m[3] === '/';
    if (!closing && depth === 0) from = m.index;
    if (!closing && !selfClosing) depth++;
    if (closing) depth--;
    if (depth === 0) out.push(body.slice(from, m.index + m[0].length));
  }
  // the first two are the tree's own properties
  return out.filter((x) => !x.startsWith('<p:nvGrpSpPr') && !x.startsWith('<p:grpSpPr'));
}

const idOf = (shapeXml: string): string => /<p:cNvPr id="(\d+)"/.exec(shapeXml)![1]!;
const nameOf = (shapeXml: string): string => /<p:cNvPr id="\d+" name="([^"]*)"/.exec(shapeXml)![1]!;
const withoutSpTree = (xml: string): string => xml.replace(/<p:spTree>[\s\S]*<\/p:spTree>/, '');
const withoutSlideList = (xml: string): string =>
  xml.replace(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/, '');

const slidePartOf = (pkg: PptxPackage, n: number): string => {
  const deck = loadDeck(pkg);
  return deck.slides[n - 1]!.partName.replace(/^\//, '');
};

/** Every part name of the package. */
const parts = (pkg: PptxPackage): string[] => pkg.listParts().map((p) => p.replace(/^\//, ''));

interface Case {
  name: string;
  deck: Uint8Array;
  slide: number;
  layout: LayoutId;
}

const CUSTOM_THEME = DEFAULT_THEME.replace('4472C4', '0B6E4F')
  .replace('ED7D31', 'C1121F')
  .replace(/typeface="Calibri Light"/, 'typeface="Georgia"')
  .replace(/<a:latin typeface="Calibri"\/>/, '<a:latin typeface="Verdana"/>')
  .replace('name="Office Theme"', 'name="Brand Theme"');
const CUSTOM_MASTER = DEFAULT_MASTER.replace(/<p:cSld>/, '<p:cSld name="Brand master">');
const CUSTOM_LAYOUT_A = DEFAULT_LAYOUT.replace(
  /<p:cSld( name="[^"]*")?>/,
  '<p:cSld name="Brand content">',
);
const CUSTOM_LAYOUT_B = DEFAULT_LAYOUT.replace(
  /<p:cSld( name="[^"]*")?>/,
  '<p:cSld name="Brand closing">',
);

const ARABIC: InfoSlide = {
  title: 'خطوات التسجيل',
  lang: 'ar-SA',
  body: ['الخطوة الأولى: افتح الحساب', 'الخطوة الثانية: أكد البريد', 'الخطوة الثالثة: ابدأ العمل'],
};

const deckOf = (...slides: InfoSlide[]) => buildInfoDeck(slides);

const CASES: Case[] = [
  { name: 'plain 16:9, process', deck: deckOf(KPI, PROCESS, COMPARE), slide: 2, layout: 'process' },
  {
    name: 'plain 16:9, chevrons first slide',
    deck: deckOf(PROCESS, KPI),
    slide: 1,
    layout: 'chevrons',
  },
  { name: 'KPI on the last slide', deck: deckOf(PROCESS, KPI), slide: 2, layout: 'kpi' },
  { name: 'comparison', deck: deckOf(PROCESS, COMPARE), slide: 2, layout: 'comparison' },
  { name: 'pros and cons', deck: deckOf(PROS, PROCESS), slide: 1, layout: 'prosCons' },
  { name: 'timeline', deck: deckOf(TIMELINE), slide: 1, layout: 'timeline' },
  { name: 'right to left', deck: deckOf(KPI, ARABIC), slide: 2, layout: 'process' },
  {
    name: '4:3',
    deck: buildInfoDeck([PROCESS, KPI], 'standard'),
    slide: 1,
    layout: 'zigzag',
  },
  {
    name: 'custom theme, fonts, master and two layouts',
    deck: buildInfoDeck([KPI, PROCESS, TIMELINE], 'wide', {
      theme: CUSTOM_THEME,
      master: CUSTOM_MASTER,
      layouts: [CUSTOM_LAYOUT_A, CUSTOM_LAYOUT_B],
    }),
    slide: 2,
    layout: 'chevrons',
  },
  {
    name: 'body placeholder with a picture-like shape on the slide',
    deck: deckOf({ ...PROCESS, bodyAs: 'placeholder' as const, blocker: true }, KPI),
    slide: 1,
    layout: 'process',
  },
];

/** The text of every notes part, to see that none was touched. */
const notesOf = (pkg: PptxPackage): Record<string, string> =>
  Object.fromEntries(
    parts(pkg)
      .filter((p) => p.startsWith('ppt/notes'))
      .map((p) => [p, text(pkg.getBytes(p))]),
  );

function planFor(c: Case) {
  const content = readSlideContent(loadDeck(openPackage(c.deck)), c.slide);
  return planOfMapping(c.slide, c.layout, rulesMapping(content, c.layout));
}

describe('Infographics change nothing but the intended shapes', () => {
  describe('add as a new slide', () => {
    for (const c of CASES) {
      it(c.name, () => {
        const plan = planFor(c);
        const out = buildInfographic(c.deck, plan, { mode: 'add' });
        expect(out.verify.ok).toBe(true);
        const before = openPackage(c.deck);
        const after = openPackage(out.bytes);
        const newParts = parts(after).filter((p) => !before.hasPart(p));
        const changed = parts(before).filter(
          (p) => !after.hasPart(p) || text(before.getBytes(p)) !== text(after.getBytes(p)),
        );
        // only the slide list of the presentation changes; nothing is removed
        expect(changed.sort()).toEqual(
          ['ppt/_rels/presentation.xml.rels', 'ppt/presentation.xml'].sort(),
        );
        for (const p of newParts)
          expect(p).toMatch(
            /^ppt\/(slides|notesSlides)\/(_rels\/)?(slide|notesSlide)\d+\.xml(\.rels)?$/,
          );
        // slide size, master list and every other setting of the presentation are the same
        expect(withoutSlideList(text(after.getBytes('ppt/presentation.xml')))).toBe(
          withoutSlideList(text(before.getBytes('ppt/presentation.xml'))),
        );
        // every existing part keeps its content type; new ones are slides and their notes
        for (const p of parts(before)) expect(after.contentType(p)).toBe(before.contentType(p));
        // slide order: the original stays, the copy follows it, the rest keep their parts
        const b = loadDeck(before);
        const a = loadDeck(after);
        expect(a.slides).toHaveLength(b.slides.length + 1);
        const order = a.slides.map((s) => s.partName.replace(/^\//, ''));
        const old = b.slides.map((s) => s.partName.replace(/^\//, ''));
        expect(order.filter((p) => old.includes(p))).toEqual(old);
        expect(order.indexOf(slidePartOf(after, c.slide + 1))).toBe(c.slide);
        // the original slide is the same bytes; all other notes the same text
        const orig = old[c.slide - 1]!;
        expect(text(after.getBytes(orig))).toBe(text(before.getBytes(orig)));
        for (const [name, xml] of Object.entries(notesOf(before)))
          expect(text(after.getBytes(name))).toBe(xml);
        // the new slide: the original's title and footer, one new group, nothing else
        const fresh = topShapes(text(after.getBytes(slidePartOf(after, c.slide + 1))));
        const source = topShapes(text(before.getBytes(orig)));
        const added = fresh.filter((x) => nameOf(x) === 'Infographic');
        expect(added).toHaveLength(1);
        const kept = fresh.filter((x) => nameOf(x) !== 'Infographic');
        expect(kept.map(nameOf).sort()).toEqual(
          source
            .map(nameOf)
            .filter((n) => /^(Title|Footer)/.test(n))
            .sort(),
        );
        for (const k of kept) expect(source).toContain(k);
        // its notes keep the original's text
        expect(a.notesParagraphs(c.slide + 1).map((p) => p.text)).toEqual(
          b.notesParagraphs(c.slide).map((p) => p.text),
        );
        // the drawing uses the theme's colours, not fixed ones
        expect(added[0]).not.toMatch(/srgbClr/);
      });
    }
  });

  describe('replace the slide text', () => {
    for (const c of CASES.filter(
      (x) => x.name !== 'body placeholder with a picture-like shape on the slide',
    )) {
      it(c.name, () => {
        const plan = planFor(c);
        const out = buildInfographic(c.deck, plan, { mode: 'replace' });
        expect(out.verify.ok).toBe(true);
        const before = openPackage(c.deck);
        const after = openPackage(out.bytes);
        const target = slidePartOf(before, c.slide);
        // only the slide's own part changes: no part added or removed
        expect(parts(after).sort()).toEqual(parts(before).sort());
        const changed = parts(before).filter(
          (p) => text(before.getBytes(p)) !== text(after.getBytes(p)),
        );
        expect(changed).toEqual([target]);
        // outside its shape tree the slide is the same (background, colour map, timing, extensions)
        expect(withoutSpTree(text(after.getBytes(target)))).toBe(
          withoutSpTree(text(before.getBytes(target))),
        );
        // the shape tree: the removed shapes are the slide's text boxes, the added one is a group
        const was = topShapes(text(before.getBytes(target)));
        const now = topShapes(text(after.getBytes(target)));
        const content = readSlideContent(loadDeck(before), c.slide);
        const removed = was.filter((x) => !now.includes(x));
        const added = now.filter((x) => !was.includes(x));
        expect(removed.map(idOf).sort()).toEqual(
          content.sourceShapes.map((id) => id.split('-').pop()!).sort(),
        );
        expect(added.map(nameOf)).toEqual(['Infographic']);
        // everything else is identical and keeps its order
        expect(now.filter((x) => was.includes(x))).toEqual(was.filter((x) => now.includes(x)));
        expect(LAYOUTS[c.layout].name.length).toBeGreaterThan(0);
      });
    }
  });

  it('keeps a custom design byte for byte: theme, master, layouts and fonts', () => {
    const c = CASES.find((x) => x.name.startsWith('custom theme'))!;
    for (const mode of ['add', 'replace'] as const) {
      const out = buildInfographic(c.deck, planFor(c), { mode });
      const before = openPackage(c.deck);
      const after = openPackage(out.bytes);
      const design = parts(before).filter((p) =>
        /^ppt\/(theme|slideMasters|slideLayouts|fonts|media|tableStyles|presProps|viewProps)/.test(
          p,
        ),
      );
      expect(design.length).toBeGreaterThan(3);
      for (const p of design) expect(text(after.getBytes(p))).toBe(text(before.getBytes(p)));
      expect(text(after.getBytes('ppt/theme/theme1.xml'))).toContain('Georgia');
      expect(text(after.getBytes('ppt/theme/theme1.xml'))).toContain('0B6E4F');
    }
  });
});
