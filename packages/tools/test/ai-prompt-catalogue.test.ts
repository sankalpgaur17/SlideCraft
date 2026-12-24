import { describe, expect, it } from 'vitest';
import {
  changeTone,
  dataToChart,
  FakeProvider,
  fixFonts,
  generateSpeakerNotes,
  makeProfessional,
  promptCatalogue,
  tightenText,
  translateDeck,
} from '../src/index.js';
import type { AiRequest } from '../src/index.js';
import { buildDeck, sp, txBody } from '../../pptx-core/test/helpers/deck-builder.js';
import { slideXml } from '../../pptx-core/test/helpers/shape-deck.js';
import { buildAiDeck } from './helpers/ai-deck.js';
import { judgeProvider } from './helpers/judge.js';
import { buildMessyDeck } from './helpers/messy-deck.js';
import { bodyPh, box, bytesOf, latin, para, run, titlePh, words } from './helpers.js';

/** Sorted-key JSON, so key order never changes a match. */
const canon = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(canon).join(',')}]`
    : v !== null && typeof v === 'object'
      ? `{${Object.keys(v)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`)
          .join(',')}}`
      : JSON.stringify(v);
const keyOf = (r: { task: string; system: string; outputSchema: unknown }) =>
  `${r.task}\n${r.system}\n${canon(r.outputSchema)}`;

const catalogue = new Map(promptCatalogue().map((e) => [keyOf(e), e]));
/** Requests not in the catalogue, or sent with another tier or with pictures not allowed. */
const notListed = (p: FakeProvider) =>
  p.requests.filter((r) => {
    const e = catalogue.get(keyOf(r));
    return !e || e.tier !== r.tier || (!e.images && (r.images?.length ?? 0) > 0);
  });

/** Records every request and answers nothing useful (the tools then stop or keep the items). */
const recorder = () =>
  new FakeProvider((req: AiRequest) => ({
    output:
      req.task === 'reviewFix'
        ? { summary: 'ok', revert: [] }
        : req.task === 'reviewFontFix'
          ? { findings: [] }
          : { items: [] },
    usage: { inputTokens: 1, outputTokens: 1 },
    model: 'fake',
  }));

describe('promptCatalogue', () => {
  it('lists each prompt once, for every task, with a JSON object schema', () => {
    const list = promptCatalogue();
    expect(new Set(list.map((e) => e.task)).size).toBe(14);
    // Better titles and Alt text are off the site: the gateway must refuse their prompts
    expect(list.filter((e) => e.task === 'betterTitles' || e.task === 'altText')).toEqual([]);
    // only the slide-picture tasks may send pictures: the style chooser (fast) and slideEdit
    expect(list.filter((e) => e.images).map((e) => [e.task, e.tier])).toEqual([
      ['infographicChoose', 'fast'],
      ['slideEdit', 'strong'],
    ]);
    expect(new Set(list.map((e) => `${e.task}\n${e.system}`)).size).toBe(list.length);
    for (const e of list) expect(e.outputSchema.type).toBe('object');
    // 3 strengths + keep length, 4 tones, 30 notes, 110 translate, 5 fixed, Slidey (+ infographic and its style chooser),
    // the Quality scan's AI check, the slide-picture task (placeholder prompt)
    expect(list).toHaveLength(4 + 4 + 30 + 110 + 5 + 1 + 1 + 1 + 1 + 1);
  });

  it('holds every prompt the writing tools really send', { timeout: 60_000 }, async () => {
    const deck = buildAiDeck();
    const p = recorder();
    await tightenText({ deck, provider: p, options: { strength: 'light' } });
    await tightenText({ deck, provider: p, options: { keepLength: true } });
    await changeTone({ deck, provider: p, options: { tone: 'persuasive' } });
    await generateSpeakerNotes({ deck, provider: p, options: { length: 'detailed' } });
    await translateDeck({ deck, provider: p, options: { to: 'fr' } });
    await translateDeck({ deck, provider: p, options: { to: 'ja', from: 'en' } });
    const tasks = new Set(p.requests.map((r) => r.task));
    expect([...tasks].sort()).toEqual(
      ['changeTone', 'speakerNotes', 'tightenText', 'translate'].sort(),
    );
    expect(notListed(p)).toEqual([]);
  });

  it('holds the fixers and Data to chart prompts', { timeout: 60_000 }, async () => {
    // font fixer: classify + review
    const fonts = bytesOf([
      titlePh(para(run('Annual review', '', latin('Arial')))) +
        bodyPh(para(run(`${words(20, 'alpha')}.`, ' sz="1800"', latin('Times New Roman')))) +
        box(para(run(words(15, 'bold'), ' sz="2200" b="1"')), 5000000),
    ]);
    const p = recorder();
    await fixFonts(fonts, { choice: { heading: 'Georgia', body: 'Verdana' }, ai: p });
    // Make it professional: judge items + the final review
    const j = judgeProvider(
      () => ({ decision: 'keep', reason: 'r' }),
      (req) =>
        req.task === 'reviewFix'
          ? { summary: 's', revert: [] }
          : req.task === 'reviewFontFix'
            ? { findings: [] }
            : { items: [] },
    );
    await makeProfessional(buildMessyDeck(), { provider: j });
    // Data to chart on a small numeric table
    const IN = 914400;
    const tc = (t: string) =>
      `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>${t}</a:t></a:r></a:p></a:txBody><a:tcPr/></a:tc>`;
    const rows = [
      ['Quarter', 'North', 'South'],
      ['Q1', '1200', '900'],
      ['Q2', '1350', '950'],
      ['Q3', '1500', '1100'],
    ];
    const table =
      `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="Table 4"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
      `<p:xfrm><a:off x="${IN / 2}" y="${IN * 2}"/><a:ext cx="${IN * 5}" cy="${IN * 2}"/></p:xfrm>` +
      '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/>' +
      `<a:tblGrid>${'<a:gridCol w="1524000"/>'.repeat(3)}</a:tblGrid>` +
      rows.map((r) => `<a:tr h="370840">${r.map(tc).join('')}</a:tr>`).join('') +
      '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>';
    const title = sp({
      id: 2,
      name: 'Title',
      ph: { type: 'title' },
      inner: txBody('<a:p><a:r><a:rPr lang="en-US"/><a:t>Sales</a:t></a:r></a:p>'),
    });
    const chartDeck = buildDeck({ slides: [{ xml: slideXml(title + table) }] });
    await dataToChart({ deck: chartDeck, provider: p });
    const tasks = new Set([...p.requests, ...j.requests].map((r) => r.task));
    for (const t of [
      'classifyFontRoles',
      'reviewFontFix',
      'judgeItems',
      'reviewFix',
      'dataToChart',
    ])
      expect(tasks.has(t as AiRequest['task']), t).toBe(true);
    expect(notListed(p)).toEqual([]);
    expect(notListed(j)).toEqual([]);
  });
});
