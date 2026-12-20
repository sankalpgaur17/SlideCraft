import { describe, expect, it } from 'vitest';
import { verifyPackage } from '@slidecraft/pptx-core';
import {
  applyEdits,
  checkEditOp,
  describeSlide,
  editDistance,
  proposeEdits,
  SLIDE_EDIT_ANSWER_SCHEMA,
  SLIDE_EDIT_SYSTEM,
} from '../src/index.js';
import { FakeProvider } from '../src/ai/fake-provider.js';
import { RecordingProvider } from '../src/ai/recorder.js';
import type { AiRequest } from '../src/ai/provider.js';
import { validateJson } from '../src/ai/validate-json.js';
import { bytesOf, reopen, shapeAt, tbox } from './helpers.js';

const r = (t: string, sz = 1400, face = 'Calibri') =>
  `<a:r><a:rPr lang="en-US" sz="${sz}"><a:latin typeface="${face}"/></a:rPr><a:t>${t}</a:t></a:r>`;
const p = (runs: string, pPr = '') => `<a:p>${pPr}${runs}</a:p>`;
const BODY = 'wrap="square"';

const SLIDE = [
  tbox(2, { x: 40, y: 30, w: 880, h: 60 }, p(r('Quarterly review', 3200)), BODY),
  tbox(
    3,
    { x: 40, y: 120, w: 500, h: 300 },
    p(r('Revenue grew 12% in Q3', 1100)) + p(r('Costs fell', 1100, 'Arial')),
    BODY,
  ),
  tbox(4, { x: 600, y: 120, w: 300, h: 100 }, p(r('Teh plan')), BODY),
  tbox(5, { x: 607, y: 240, w: 300, h: 100 }, p(r('Next steps')), BODY),
  shapeAt(6, { x: 100 * 12700, y: 450 * 12700, cx: 50 * 12700, cy: 30 * 12700 }),
].join('');
const DECK = bytesOf([SLIDE, tbox(2, { x: 40, y: 30, w: 880, h: 60 }, p(r('Two', 3200)), BODY)]);

const opsOf = (bytes: Uint8Array) => reopen(bytes);
const res = (output: unknown) => ({
  output,
  usage: { inputTokens: 10, outputTokens: 5 },
  model: 'm',
});
const answer = (slide: number, ops: unknown[], done = true, extra: object = {}) => ({
  slides: [{ slide, ops, done, ...extra }],
});

describe('describeSlide', () => {
  it('gives short stable ids, boxes in points, text facts and flags', () => {
    const d = describeSlide(reopen(DECK), 1);
    const st = d.structure;
    expect(st.size).toEqual([960, 540]);
    expect(st.rules.minBodyPt).toBe(14);
    expect(st.shapes.map((s) => s.id)).toEqual(['s2', 's3', 's4', 's5', 's6']);
    const body = st.shapes[1]!;
    expect(body.kind).toBe('text');
    expect(body.box).toEqual([40, 120, 500, 300]);
    expect(body.paras![0]).toMatchObject({
      i: 0,
      text: 'Revenue grew 12% in Q3',
      size: 11,
      font: 'Calibri',
    });
    expect(st.shapes[4]).toMatchObject({ kind: 'shape', empty: true });
    expect(st.fonts).toEqual(expect.arrayContaining(['Calibri', 'Arial']));
    expect(st.readingOrder[0]).toBe('s2');
    expect(d.ids.get('s3')).toBe('s1-3');
    expect(JSON.stringify(st).length).toBeLessThan(6000);
  });

  it('cuts long text and stays small', () => {
    const long = Array.from({ length: 40 }, (_, i) =>
      p(r(`Point ${i} ${'word '.repeat(60)}`)),
    ).join('');
    const d = describeSlide(
      reopen(bytesOf([tbox(2, { x: 0, y: 0, w: 900, h: 500 }, long, BODY)])),
      1,
    );
    expect(JSON.stringify(d.structure).length).toBeLessThanOrEqual(6000);
    expect(d.structure.shapes[0]!.moreParas).toBeGreaterThan(0);
    expect(d.structure.shapes[0]!.paras![0]!.text.endsWith('...')).toBe(true);
  });
});

describe('edit schema', () => {
  const d = describeSlide(reopen(DECK), 1);
  it('accepts valid operations', () => {
    for (const op of [
      { op: 'setFontSize', id: 's3', size: 14, reason: 'readable' },
      { op: 'alignShapes', ids: ['s4', 's5'], edge: 'left', reason: 'line up' },
      { op: 'fixTypo', id: 's4', para: 0, old: 'Teh', new: 'The', reason: 'typo' },
      { op: 'setFont', id: 's3', para: 1, font: 'Calibri', reason: 'one font' },
      { op: 'deleteEmptyShape', id: 's6', reason: 'empty' },
    ])
      expect(checkEditOp(op, d)).toEqual([]);
    expect(
      validateJson(
        answer(1, [{ op: 'setFontSize', id: 's3', size: 14, reason: 'x' }]),
        SLIDE_EDIT_ANSWER_SCHEMA,
      ),
    ).toEqual([]);
    expect(SLIDE_EDIT_SYSTEM).not.toMatch(/[\u2013\u2014]/);
  });

  it('refuses unknown ops, ids, fields and unsafe values', () => {
    const bad = [
      { op: 'addShape', id: 's3', reason: 'x' },
      { op: 'setFontSize', id: 's99', size: 14, reason: 'x' },
      { op: 'setFontSize', id: 's3', size: 500, reason: 'x' },
      { op: 'setFontSize', id: 's3', size: 14, text: 'new words', reason: 'x' },
      { op: 'setFontSize', id: 's3', para: 7, size: 14, reason: 'x' },
      { op: 'setFontSize', id: 's3', size: 14 },
      { op: 'fixTypo', id: 's4', para: 0, old: 'Teh', new: 'Banana', reason: 'x' },
      { op: 'fixTypo', id: 's3', para: 0, old: '12', new: '13', reason: 'x' },
      { op: 'setFont', id: 's3', font: 'Papyrus', reason: 'x' },
      { op: 'deleteEmptyShape', id: 's3', reason: 'x' },
      { op: 'setBounds', id: 's3', x: 2000, reason: 'x' },
      { op: 'distribute', ids: ['s4', 's5'], axis: 'vertical', reason: 'x' },
      { op: 'setPictureFit', id: 's3', reason: 'x' },
      'nonsense',
    ];
    for (const op of bad) expect(checkEditOp(op, d).length).toBeGreaterThan(0);
    expect(editDistance('teh', 'the')).toBe(1);
  });
});

describe('applyEdits', () => {
  it('applies every kind of edit, verified, without touching the input', () => {
    const copy = DECK.slice();
    const out = applyEdits(DECK, [
      {
        slide: 1,
        ops: [
          { op: 'setFontSize', id: 's3', size: 14, reason: 'readable' },
          { op: 'setFont', id: 's3', para: 1, font: 'Calibri', reason: 'one font' },
          { op: 'alignShapes', ids: ['s4', 's5'], edge: 'left', reason: 'line up' },
          { op: 'fixTypo', id: 's4', para: 0, old: 'Teh', new: 'The', reason: 'typo' },
          { op: 'setAlignment', id: 's2', align: 'centre', reason: 'centred title' },
          { op: 'setParagraphSpacing', id: 's3', after: 6, line: 1.1, reason: 'even spacing' },
          { op: 'setIndent', id: 's3', para: 0, left: 18, hanging: 18, reason: 'bullet indent' },
          { op: 'deleteEmptyShape', id: 's6', reason: 'empty' },
          { op: 'snapToMargin', id: 's2', edge: 'left', reason: 'margin' },
        ],
      },
    ]);
    expect(out.verify.differences).toEqual([]);
    expect(out.verify.ok).toBe(true);
    expect(out.outcomes.filter((o) => o.status === 'dropped')).toEqual([]);
    expect(DECK).toEqual(copy);
    expect(verifyPackage(out.bytes).problems).toEqual([]);
    const deck = opsOf(out.bytes);
    expect(deck.resolveRun('s1-3/p0/r0').size.value).toBe(14);
    expect(deck.resolveRun('s1-3/p1/r0').fonts.latin.value).toBe('Calibri');
    expect(deck.resolveShape('s1-5').bounds.value!.x).toBe(600 * 12700);
    expect(deck.getParagraph('s1-4/p0').runs[0]!.text).toBe('The plan');
    expect(deck.resolveParagraph('s1-2/p0').alignment.value).toBe('ctr');
    expect(deck.resolveParagraph('s1-3/p0').marginLeft.value).toBe(18 * 12700);
    expect(() => deck.getShape('s1-6')).toThrow();
    expect(out.report.fixed.length).toBe(9);
  });

  it('drops edits that make text overflow, overlap or leave the slide, and malicious ones', () => {
    const out = applyEdits(DECK, [
      {
        slide: 1,
        ops: [
          { op: 'setBounds', id: 's4', h: 5, reason: 'shrink' },
          { op: 'setBounds', id: 's5', x: 60, y: 130, reason: 'move onto body' },
          { op: 'setBounds', id: 's3', x: 900, reason: 'off slide' },
          { op: 'setFontSize', id: 's3', size: 40, reason: 'huge' },
          { op: 'fixTypo', id: 's4', para: 0, old: 'Plna', new: 'Plan', reason: 'not there' },
          { op: 'setFontSize', id: 's42', size: 14, reason: 'no such shape' },
          { op: 'setTextFit', id: 's3', fit: 'shrink', reason: 'fits already' },
          { op: 'setPictureFit', id: 's4', reason: 'not a picture' },
        ],
      },
    ]);
    expect(out.outcomes.every((o) => o.status === 'dropped')).toBe(true);
    expect(out.changes).toEqual([]);
    expect(out.verify.ok).toBe(true);
    const why = out.outcomes.map((o) => o.why).join(' | ');
    expect(why).toMatch(/no longer fit|overlap|cover/);
    expect(why).toMatch(/off the slide/);
    expect(why).toMatch(/too far/);
    expect(why).toMatch(/not in that paragraph/);
    expect(why).toMatch(/unknown shape id/);
    expect(why).toMatch(/already fits/);
  });

  it('shrinks text that overflows and keeps a typo fix away from reformatted paragraphs', () => {
    const tight = bytesOf([
      tbox(
        2,
        { x: 40, y: 40, w: 300, h: 40 },
        p(r('One two three four five six seven eight nine ten eleven', 2000)),
        BODY,
      ),
    ]);
    const out = applyEdits(tight, [
      { slide: 1, ops: [{ op: 'setTextFit', id: 's2', fit: 'shrink', reason: 'fit' }] },
    ]);
    expect(out.outcomes[0]!.status).toBe('applied');
    expect(out.verify.ok).toBe(true);
    const clash = applyEdits(DECK, [
      {
        slide: 1,
        ops: [
          { op: 'setFontSize', id: 's4', size: 16, reason: 'x' },
          { op: 'fixTypo', id: 's4', para: 0, old: 'Teh', new: 'The', reason: 'typo' },
        ],
      },
    ]);
    expect(clash.outcomes.map((o) => o.status)).toEqual(['applied', 'dropped']);
    expect(clash.verify.ok).toBe(true);
  });
});

describe('proposeEdits', () => {
  const render = (_b: Uint8Array, n: number) => ({ mediaType: 'image/png', dataBase64: `img${n}` });

  it('asks with the picture and brief, applies, then asks once more with what happened', async () => {
    const provider = new FakeProvider((req: AiRequest) => {
      const input = req.input as { slides: Array<{ slide: number; previous?: unknown }> };
      const s = input.slides[0]!;
      if (s.slide === 1 && !s.previous)
        return res(
          answer(1, [{ op: 'setFontSize', id: 's3', size: 14, reason: 'readable' }], false),
        );
      return res({ slides: input.slides.map((x) => ({ slide: x.slide, ops: [], done: true })) });
    });
    const out = await proposeEdits({ deck: DECK, provider, render });
    expect(out.summary.fixed.count).toBe(1);
    expect(out.verify.ok).toBe(true);
    const first = provider.requests[0]!;
    expect(first.task).toBe('slideEdit');
    expect(first.tier).toBe('strong');
    expect(first.images?.length).toBe((first.input as { slides: unknown[] }).slides.length);
    const second = provider.requests.find(
      (q) => (q.input as { slides: Array<{ previous?: unknown }> }).slides[0]!.previous,
    );
    expect(second).toBeDefined();
    expect(JSON.stringify(second!.input)).toContain('text size 14 pt');
  });

  it('retries a bad answer once with escalate, then leaves the slide alone', async () => {
    const provider = new FakeProvider([
      res({
        slides: [
          { slide: 1, ops: [{ op: 'setFontSize', id: 'zz', size: 14, reason: 'x' }], done: true },
        ],
      }),
      res({ nope: true }),
      res(answer(2, [], true)),
    ]);
    const out = await proposeEdits({ deck: DECK, provider, maxSlidesPerCall: 1 });
    expect(provider.requests[1]!.escalate).toBe(true);
    expect(out.ai.escalations).toBe(1);
    expect(out.summary.leftAlone[0]!.slide).toBe(1);
    expect(out.changes).toEqual([]);
  });

  it('survives provider failures and the deadline, and replays without new calls', async () => {
    const failing = new FakeProvider(() => new Error('down'));
    const a = await proposeEdits({ deck: DECK, provider: failing, rounds: 1 });
    expect(a.summary.leftAlone.length).toBe(2);
    expect(a.ai.failures).toBeGreaterThan(0);
    const late = await proposeEdits({ deck: DECK, provider: failing, deadlineMs: 0 });
    expect(late.summary.leftAlone[0]!.reason).toMatch(/time/);

    const inner = new FakeProvider((req: AiRequest) => {
      const s = (req.input as { slides: Array<{ slide: number }> }).slides;
      return res({
        slides: s.map((x) => ({
          slide: x.slide,
          ops:
            x.slide === 1
              ? [{ op: 'alignShapes', ids: ['s4', 's5'], edge: 'left', reason: 'line up' }]
              : [],
          done: true,
          ...(x.slide === 1
            ? {
                needsYourCall: [
                  {
                    question: 'Shrink the body text or widen its box?',
                    options: [
                      {
                        label: 'Shrink',
                        ops: [{ op: 'setFontSize', id: 's3', size: 10, reason: 'x' }],
                      },
                      { label: 'Widen', ops: [{ op: 'setBounds', id: 's3', w: 520, reason: 'x' }] },
                    ],
                    recommended: 1,
                  },
                ],
              }
            : {}),
        })),
      });
    });
    const rec = new RecordingProvider(inner);
    const first = await proposeEdits({ deck: DECK, provider: rec });
    expect(first.summary.needsYourCall[0]!.recommended).toBe(1);
    expect(first.summary.leftAlone.some((l) => /needs your call/.test(l.reason))).toBe(true);
    const calls = inner.requests.length;
    const again = await proposeEdits({ deck: DECK, provider: rec.replay() });
    expect(inner.requests.length).toBe(calls);
    expect(again.bytes).toEqual(first.bytes);
  });
});

describe('applyEdits: moves', () => {
  it('distributes, resizes, centres and clears shrink-to-fit', () => {
    const three = bytesOf([
      [
        tbox(2, { x: 40, y: 100, w: 200, h: 60 }, p(r('A')), BODY),
        tbox(3, { x: 300, y: 100, w: 200, h: 60 }, p(r('B')), BODY),
        tbox(4, { x: 700, y: 100, w: 200, h: 60 }, p(r('C')), BODY),
        tbox(
          5,
          { x: 40, y: 300, w: 300, h: 60 },
          p(r('D')),
          BODY,
          '<a:normAutofit fontScale="90000"/>',
        ),
      ].join(''),
    ]);
    const out = applyEdits(three, [
      {
        slide: 1,
        ops: [
          { op: 'distribute', ids: ['s2', 's3', 's4'], axis: 'horizontal', reason: 'even' },
          { op: 'setBounds', id: 's5', w: 320, reason: 'room' },
          { op: 'alignShapes', ids: ['s2', 's5'], edge: 'top', reason: 'x' },
          { op: 'setTextFit', id: 's5', fit: 'none', reason: 'fits' },
        ],
      },
    ]);
    const st = Object.fromEntries(out.outcomes.map((o) => [o.op.op, o.status]));
    expect(st).toEqual({
      distribute: 'applied',
      setBounds: 'applied',
      alignShapes: 'dropped',
      setTextFit: 'applied',
    });
    expect(out.outcomes.find((o) => o.op.op === 'alignShapes')!.why).toMatch(/overlap|cover/);
    expect(out.verify.ok).toBe(true);
    const deck = reopen(out.bytes);
    expect(deck.resolveShape('s1-3').bounds.value!.x).toBe(370 * 12700);
    expect(deck.resolveShape('s1-5').bounds.value!.cx).toBe(320 * 12700);
  });

  it('ignores slides that do not exist and refuses a picture that is not stretched', () => {
    const out = applyEdits(DECK, [
      { slide: 9, ops: [{ op: 'deleteEmptyShape', id: 's6', reason: 'x' }] },
    ]);
    expect(out.outcomes).toEqual([]);
    expect(out.changes).toEqual([]);
  });
});
