import { describe, expect, it } from 'vitest';
import {
  checkNumberWords,
  generateAltText,
  generateSpeakerNotes,
  MAX_ALT_TEXT,
  NOTES_LIMITS,
} from '../src/index.js';
import { FakeProvider } from '../src/ai/fake-provider.js';
import { base64, sniffImage } from '../src/ai-tools/alt-text.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
import { REL } from '../../pptx-core/test/helpers/structure-decks.js';
import { answering, buildAiDeck, PHOTO, pic, TEXT } from './helpers/ai-deck.js';
import { bytesOf, reopen } from './helpers.js';
import { nodeCodec } from './helpers/node-codec.js';

const input = buildAiDeck();
const copy = input.slice();
const ids = (list: { id: string }[]) => list.map((i) => i.id);
const reasons = (list: { id: string; reason: string }[]) =>
  Object.fromEntries(list.map((i) => [i.id, i.reason]));

const CT = 'application/vnd.openxmlformats-officedocument';
const C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const CHART =
  `<?xml version="1.0" encoding="UTF-8"?><c:chartSpace xmlns:c="${C}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><c:chart><c:plotArea><c:barChart><c:barDir val="col"/>` +
  '<c:ser><c:idx val="0"/><c:tx><c:strRef><c:strCache><c:pt idx="0"><c:v>Revenue &amp; sales</c:v></c:pt></c:strCache></c:strRef></c:tx>' +
  '<c:cat><c:strRef><c:strCache><c:pt idx="0"><c:v>Q1</c:v></c:pt><c:pt idx="1"><c:v>Q2</c:v></c:pt></c:strCache></c:strRef></c:cat>' +
  '<c:val><c:numRef><c:numCache><c:pt idx="0"><c:v>10</c:v></c:pt><c:pt idx="1"><c:v>12</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser>' +
  '</c:barChart></c:plotArea></c:chart></c:chartSpace>';
const DGM_DATA =
  '<?xml version="1.0" encoding="UTF-8"?><dgm:dataModel xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><dgm:ptLst>' +
  '<dgm:pt modelId="1"><dgm:t><a:p><a:r><a:t>Plan</a:t></a:r></a:p></dgm:t></dgm:pt><dgm:pt modelId="2"><dgm:t><a:p><a:r><a:t>Build</a:t></a:r></a:p></dgm:t></dgm:pt>' +
  '</dgm:ptLst></dgm:dataModel>';
const frame = (id: number, uri: string, inner: string) =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Frame ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
  `<p:xfrm><a:off x="0" y="0"/><a:ext cx="3000000" cy="2000000"/></p:xfrm><a:graphic><a:graphicData uri="${uri}">${inner}</a:graphicData></a:graphic></p:graphicFrame>`;

function chartDeck(): Uint8Array {
  const base = bytesOf([
    frame(2, C, `<c:chart xmlns:c="${C}" r:id="rIdChart"/>`) +
      frame(
        3,
        'http://schemas.openxmlformats.org/drawingml/2006/diagram',
        '<dgm:relIds xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" r:dm="rIdDm" r:lo="rIdLo" r:qs="rIdQs" r:cs="rIdCs"/>',
      ) +
      frame(
        4,
        'http://schemas.openxmlformats.org/drawingml/2006/diagram',
        '<dgm:relIds xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" r:dm="rIdNone"/>',
      ) +
      pic(5, 'rIdEmf', 2, 2) +
      pic(6, 'rIdLinked', 2, 2),
  ]);
  return patch(base)
    .add('ppt/charts/chart1.xml', CHART, `${CT}.drawingml.chart+xml`)
    .add('ppt/diagrams/data1.xml', DGM_DATA, `${CT}.drawingml.diagramData+xml`)
    .add('ppt/media/image1.emf', new Uint8Array([1, 0, 0, 0, 0, 0, 0, 0]))
    .defaultType('emf', 'image/x-emf')
    .rel('ppt/slides/slide1.xml', 'rIdChart', REL.chart, '../charts/chart1.xml')
    .rel(
      'ppt/slides/slide1.xml',
      'rIdDm',
      'http://schemas.openxmlformats.org/officeDocument/2006/relationships/diagramData',
      '../diagrams/data1.xml',
    )
    .rel('ppt/slides/slide1.xml', 'rIdEmf', REL.image, '../media/image1.emf')
    .rel('ppt/slides/slide1.xml', 'rIdLinked', REL.image, 'https://example.com/a.png', true)
    .bytes();
}

describe('generateAltText', () => {
  it('describes pictures it can see and marks tiny ones decorative', async () => {
    const provider = answering((item) =>
      item.id === 's2-2'
        ? { decorative: false, text: 'Colourful noise pattern used as a placeholder photo' }
        : { decorative: true, text: '' },
    );
    const res = await generateAltText({ deck: input, provider });
    expect(input).toEqual(copy);
    expect(res.verify.ok).toBe(true);
    expect(ids(res.report.fixed)).toEqual(['s2-2', 's2-3']);
    expect(reasons(res.report.kept)).toEqual({ 's2-4': 'hasAltText' });
    const out = reopen(res.bytes);
    expect(out.getShape('s2-2').altText).toBe(
      'Colourful noise pattern used as a placeholder photo',
    );
    expect(out.getShape('s2-3').decorative).toBe(true);
    expect(out.getShape('s2-5').decorative).toBe(true);
    const req = provider.requests[0]!;
    expect(req).toMatchObject({ task: 'altText', tier: 'fast' });
    expect(req.images).toEqual([{ mediaType: 'image/png', dataBase64: base64(PHOTO) }]);
    const sent = (req.input as { items: Record<string, unknown>[] }).items;
    expect(sent[0]).toMatchObject({
      id: 's2-2',
      kind: 'picture',
      image: 0,
      widthIn: 2,
      heightIn: 1.5,
    });
    expect(sent[1]).toMatchObject({ id: 's2-3', seen: false });
    expect(sent[1]).not.toHaveProperty('image');
    expect(res.report.fixed[1]!.detail).toBe('Marked decorative (screen readers skip it)');
  });

  it('treats a file name or the shape name as missing alt text (pptxgenjs, exports)', async () => {
    // pptxgenjs writes the picture's file name ("preencoded.png") as alt text; Accessibility
    // reports such alt text as a file name, so Alt text must replace it without `overwrite`
    const deck = patch(
      bytesOf([
        pic(2, 'rIdPhoto', 2, 1.5, { descr: 'preencoded.png' }) +
          pic(3, 'rIdPhoto', 2, 1.5, { descr: 'Picture 3' }) +
          pic(4, 'rIdPhoto', 2, 1.5, { descr: 'Our office in Pune' }),
      ]),
    )
      .add('ppt/media/photo.png', PHOTO)
      .defaultType('png', 'image/png')
      .rel('ppt/slides/slide1.xml', 'rIdPhoto', REL.image, '../media/photo.png')
      .bytes();
    const provider = answering(() => ({ decorative: false, text: 'Colourful abstract pattern' }));
    const res = await generateAltText({ deck, provider });
    expect(ids(res.report.fixed)).toEqual(['s1-2', 's1-3']);
    expect(reasons(res.report.kept)).toEqual({ 's1-4': 'hasAltText' });
    expect(reopen(res.bytes).getShape('s1-2').altText).toBe('Colourful abstract pattern');
    expect(res.edits.map((e) => e.before)).toEqual(['preencoded.png', 'Picture 3']);
  });

  it('replaces existing alt text with overwrite, never touching decorative marks', async () => {
    const provider = answering((item) => ({
      decorative: item.id === 's2-3',
      text: item.id === 's2-3' ? '' : 'Bright abstract pattern beside the office photo',
    }));
    const res = await generateAltText({ deck: input, provider, options: { overwrite: true } });
    expect(ids(res.report.fixed)).toEqual(['s2-2', 's2-3', 's2-4']);
    expect(reopen(res.bytes).getShape('s2-4').altText).toBe(
      'Bright abstract pattern beside the office photo',
    );
  });

  it.each([
    ['generic text', { decorative: false, text: 'Image of a pattern' }, 'genericAltText'],
    ['a file name', { decorative: false, text: 'photo.png' }, 'genericAltText'],
    ['too long text', { decorative: false, text: 'A'.repeat(MAX_ALT_TEXT + 1) }, 'tooLong'],
    ['empty text', { decorative: false, text: '' }, 'empty'],
  ])('refuses %s', async (_, answer, reason) => {
    const provider = answering((item) =>
      item.id === 's2-2' ? answer : { decorative: true, text: '' },
    );
    const res = await generateAltText({ deck: input, provider });
    expect(res.report.unsure).toEqual([expect.objectContaining({ id: 's2-2', reason })]);
  });

  it('refuses a description of a picture it did not see, and text in the wrong script', async () => {
    const provider = answering(() => ({ decorative: false, text: 'A small blue square icon' }));
    const res = await generateAltText({ deck: input, provider, options: { language: 'hi' } });
    expect(reasons(res.report.unsure)).toEqual({ 's2-2': 'wrongScript', 's2-3': 'notAllowed' });
  });

  it('shrinks big pictures with the codec, or lists them without one; caps the count', async () => {
    const provider = answering((item) =>
      item.id === 's2-2'
        ? { decorative: false, text: 'Colourful noise pattern used as a placeholder photo' }
        : { decorative: true, text: '' },
    );
    const small = await generateAltText({
      deck: input,
      provider,
      options: { maxImageBytes: 100, codec: nodeCodec },
    });
    const img = provider.requests[0]!.images![0]!;
    expect(img.mediaType).toBe('image/jpeg');
    expect(small.verify.ok).toBe(true);
    const none = await generateAltText({ deck: input, provider, options: { maxImageBytes: 100 } });
    expect(reasons(none.report.unsure)).toEqual({ 's2-2': 'imageTooLarge' });
    const capped = await generateAltText({ deck: input, provider, options: { maxImages: 0 } });
    expect(reasons(capped.report.unsure)).toEqual({ 's2-2': 'overLimit' });
  });

  it('describes charts from their data and SmartArt from its text; lists what it cannot read', async () => {
    const deck = chartDeck();
    const provider = answering((item) =>
      item.id === 's1-2'
        ? { decorative: false, text: 'Column chart: revenue rose from 10 in Q1 to 12 in Q2' }
        : { decorative: false, text: 'Two-step process: plan, then build' },
    );
    const res = await generateAltText({ deck, provider });
    expect(res.verify.ok).toBe(true);
    expect(ids(res.report.fixed)).toEqual(['s1-2', 's1-3']);
    expect(reasons(res.report.unsure)).toEqual({
      's1-4': 'noDiagramText',
      's1-5': 'unsupportedImage',
      's1-6': 'noImage',
    });
    const sent = (provider.requests[0]!.input as { items: Record<string, unknown>[] }).items;
    expect(sent[0]).toMatchObject({
      kind: 'chart',
      data: {
        chartTypes: ['barChart'],
        series: [{ name: 'Revenue & sales', categories: ['Q1', 'Q2'], values: ['10', '12'] }],
      },
    });
    expect(sent[1]).toMatchObject({ kind: 'diagram', text: 'Plan | Build' });
    expect(provider.requests[0]!.images).toBeUndefined();
  });

  it('refuses invented chart numbers and decorative charts', async () => {
    const provider = answering((item) =>
      item.id === 's1-2'
        ? { decorative: false, text: 'Column chart: revenue rose from 10 to 15' }
        : { decorative: true, text: '' },
    );
    const res = await generateAltText({ deck: chartDeck(), provider });
    expect(reasons(res.report.unsure)).toMatchObject({
      's1-2': 'numbersChanged',
      's1-3': 'notAllowed',
    });
  });

  it('a provider error leaves the deck unchanged', async () => {
    const res = await generateAltText({
      deck: input,
      provider: new FakeProvider([new Error('down')]),
    });
    expect(res.changes).toEqual([]);
    expect(res.report.unsure.map((u) => u.reason)).toEqual(['aiUnavailable', 'aiUnavailable']);
  });

  it('sniffs image types and encodes base64', () => {
    expect(sniffImage(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39]))).toBe('image/gif');
    expect(
      sniffImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])),
    ).toBe('image/webp');
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImage(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(base64(new TextEncoder().encode('Man'))).toBe('TWFu');
    expect(base64(new TextEncoder().encode('Ma'))).toBe('TWE=');
    expect(base64(new TextEncoder().encode('M'))).toBe('TQ==');
  });
});

describe('generateSpeakerNotes', () => {
  const NOTE5 =
    'Here is the plan for the coming months.\nWe will open two new offices and hire twenty people before the end of March 2027.';
  it('writes notes for slides with text, keeps existing notes and empty slides', async () => {
    const provider = answering((item) => ({
      notes:
        item.id === 'notes:5'
          ? NOTE5
          : item.id === 'notes:4'
            ? 'We welcome everyone and talk about improving the product every day with our big team.'
            : 'This slide is about our pictures and what they show to the audience.',
    }));
    const res = await generateSpeakerNotes({ deck: input, provider, options: { length: 'short' } });
    expect(input).toEqual(copy);
    expect(res.verify.ok).toBe(true);
    expect(ids(res.report.fixed)).toEqual(['notes:4', 'notes:5']);
    expect(reasons(res.report.kept)).toEqual({
      'notes:1': 'hasNotes',
      'notes:2': 'noText',
      'notes:3': 'noText',
    });
    const out = reopen(res.bytes);
    expect(out.notesParagraphs(5).map((p) => p.text)).toEqual(NOTE5.split('\n'));
    expect(out.notesParagraphs(1).map((p) => p.text)).toEqual([TEXT.notes]);
    const sent = (provider.requests[0]!.input as { items: Record<string, unknown>[] }).items;
    expect(sent.find((i) => i.id === 'notes:5')).toMatchObject({
      title: TEXT.s5title,
      previousTitle: TEXT.arabicTitle,
      of: 5,
    });
    expect(provider.requests[0]).toMatchObject({ task: 'speakerNotes', tier: 'fast' });
    expect(provider.requests[0]!.system).toContain('2-3 sentences');
  });

  it('overwrites existing notes when asked, in the chosen language', async () => {
    const provider = answering(() => ({
      notes:
        'Commencez par les résultats trimestriels et la croissance de 12% au troisième trimestre.',
    }));
    const res = await generateSpeakerNotes({
      deck: input,
      provider,
      options: { slides: [1], overwrite: true, language: 'fr', length: 'short' },
    });
    expect(res.verify.ok).toBe(true);
    const out = reopen(res.bytes);
    expect(out.notesParagraphs(1)[0]!.text).toContain('12%');
    expect(res.edits[0]).toMatchObject({ kind: 'notes', before: TEXT.notes, lang: 'fr-FR' });
  });

  it('refuses invented numbers, markup, wrong lengths and scripts', async () => {
    const cases: Array<[string, string]> = [
      [
        'We will open two offices and hire 25 people by March 2027 across the company.',
        'numbersChanged',
      ],
      ['- Open two offices\n- Hire twenty people before the end of March 2027 in total', 'markup'],
      ['Too short.', 'tooShort'],
      ['x'.repeat(NOTES_LIMITS.short[1] + 1), 'tooLong'],
    ];
    cases.push([
      'We will open two offices and hire twenty people, and we expect ten thousand visitors by March 2027.',
      'numbersChanged',
    ]);
    for (const [notes, reason] of cases) {
      const provider = answering(() => ({ notes }));
      const res = await generateSpeakerNotes({
        deck: input,
        provider,
        options: { slides: [5], length: 'short' },
      });
      expect(res.report.unsure).toEqual([expect.objectContaining({ id: 'notes:5', reason })]);
    }
    const hi = await generateSpeakerNotes({
      deck: input,
      provider: answering(() => ({ notes: NOTE5 })),
      options: { slides: [5], language: 'hi' },
    });
    expect(hi.report.unsure[0]!.reason).toBe('wrongScript');
  });

  it('creates notes in a deck without a notes master; checks options', async () => {
    const deck = bytesOf([
      '<p:sp><p:nvSpPr><p:cNvPr id="2" name="B"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Launch the beta to all users in June</a:t></a:r></a:p></p:txBody></p:sp>',
    ]);
    const provider = answering(() => ({
      notes: 'We launch the beta to all users in June, so please share feedback early and often.',
    }));
    const res = await generateSpeakerNotes({ deck, provider, options: { length: 'short' } });
    expect(res.verify.ok).toBe(true);
    expect(reopen(res.bytes).notesParagraphs(1)).toHaveLength(1);
    await expect(
      generateSpeakerNotes({ deck, provider, options: { length: 'huge' as 'short' } }),
    ).rejects.toThrow('length must be one of');
    await expect(
      generateSpeakerNotes({ deck, provider, options: { language: 'xx' as 'en' } }),
    ).rejects.toThrow('language must be one of');
  });

  it('a provider error leaves the deck unchanged', async () => {
    const res = await generateSpeakerNotes({
      deck: input,
      provider: new FakeProvider([new Error('quota')]),
    });
    expect(res.changes).toEqual([]);
    expect(res.ai.failed).toBe(true);
  });
});

describe('checkNumberWords', () => {
  it('accepts words that match slide digits or words and refuses invented ones', () => {
    const ctx = 'Open 2 new offices, hire 20 people, revenue 1,200,000, 25 cities, five steps';
    expect(
      checkNumberWords('We open two offices and hire twenty people in twenty-five cities.', ctx),
    ).toBeNull();
    expect(checkNumberWords('Over a million in revenue and five steps.', ctx)).toBeNull();
    expect(checkNumberWords('We have one goal.', ctx)).toBeNull();
    expect(checkNumberWords('We serve thirty clients.', ctx)?.reason).toBe('numbersChanged');
    expect(checkNumberWords('A hundred partners joined.', 'Plan for June')?.reason).toBe(
      'numbersChanged',
    );
  });
});
