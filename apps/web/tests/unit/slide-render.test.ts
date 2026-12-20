import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import { approxMeasurer, renderSlideToSvg } from '@slidecraft/render';
import { clampSplit } from '@/components/SlidePreview';
import { SlideRenderClient } from '@/features/slide-render/client';
import type { RenderWorkerLike } from '@/features/slide-render/client';
import { createRenderEngine, KEEP_DECKS } from '@/features/slide-render/engine';
import type { RenderRequest, RenderResponse } from '@/features/slide-render/protocol';
import { buildDeck } from '../../../../packages/pptx-core/test/helpers/deck-builder.js';
import { slideXml } from '../../../../packages/pptx-core/test/helpers/shape-deck.js';

const deckBytes = (): Uint8Array =>
  buildDeck({
    slides: [
      {
        xml: slideXml(
          '<p:sp><p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="3000000" cy="600000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>' +
            '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Hello</a:t></a:r></a:p></p:txBody></p:sp>',
        ),
      },
    ],
  });

function engine() {
  const loads: number[] = [];
  const handle = createRenderEngine({
    load(bytes) {
      loads.push(bytes.length);
      const deck = loadDeck(openPackage(bytes));
      return { deck, slideCount: deck.slides.length };
    },
    async render(held, slide, width) {
      const svg = renderSlideToSvg(held.deck, slide, { width, measurer: approxMeasurer });
      return { blob: new Blob([svg], { type: 'image/svg+xml' }), notes: 0 };
    },
  });
  return { handle, loads };
}

const req = (o: Partial<RenderRequest>): RenderRequest => ({
  id: 1,
  deckKey: 'a',
  slide: 1,
  width: 300,
  type: 'image/png',
  ...o,
});

describe('slide render engine', () => {
  it('loads a deck once and renders its slides', async () => {
    const { handle, loads } = engine();
    const first = await handle(req({ bytes: deckBytes() }));
    expect(first).toMatchObject({ type: 'done', slideCount: 1 });
    if (first.type === 'done') expect(await first.blob.text()).toContain('Hello');
    expect(await handle(req({ id: 2 }))).toMatchObject({ type: 'done' });
    expect(loads).toHaveLength(1);
  });
  it('answers with error codes instead of throwing', async () => {
    const { handle } = engine();
    expect(await handle(req({}))).toMatchObject({ type: 'error', code: 'NO_DECK' });
    expect(await handle(req({ bytes: new Uint8Array([1, 2, 3]) }))).toMatchObject({
      code: 'BAD_DECK',
    });
    expect(await handle(req({ bytes: deckBytes(), slide: 5 }))).toMatchObject({ code: 'NO_SLIDE' });
  });
  it(`keeps only the last ${KEEP_DECKS} decks`, async () => {
    const { handle } = engine();
    for (const k of ['a', 'b', 'c']) await handle(req({ deckKey: k, bytes: deckBytes() }));
    expect(await handle(req({ deckKey: 'a' }))).toMatchObject({ code: 'NO_DECK' });
    expect(await handle(req({ deckKey: 'c' }))).toMatchObject({ type: 'done' });
  });
});

describe('SlideRenderClient', () => {
  function fakeWorker() {
    const { handle } = engine();
    const seen: RenderRequest[] = [];
    let forget = false;
    const w: RenderWorkerLike = {
      onmessage: null,
      onerror: null,
      terminate() {},
      postMessage(m) {
        seen.push(m);
        const r =
          forget && !m.bytes
            ? Promise.resolve<RenderResponse>({
                id: m.id,
                type: 'error',
                code: 'NO_DECK',
                message: 'x',
              })
            : handle(m);
        void r.then((data) => w.onmessage?.({ data } as MessageEvent<RenderResponse>));
      },
    };
    return { w, seen, forgetAll: () => (forget = true) };
  }
  it('sends bytes once per deck and resends when the worker forgot', async () => {
    const f = fakeWorker();
    const c = new SlideRenderClient(() => f.w);
    const deck = { key: 'k', bytes: deckBytes() };
    await c.render(deck, 1, 200);
    await c.render(deck, 1, 200);
    expect(f.seen.map((m) => !!m.bytes)).toEqual([true, false]);
    f.forgetAll();
    const img = await c.render(deck, 1, 200);
    expect(img.slideCount).toBe(1);
    expect(f.seen.slice(2).map((m) => !!m.bytes)).toEqual([false, true]);
    await expect(c.render(deck, 9, 200)).rejects.toThrow(/No slide/);
  });
  it('clamps the before and after slider', () => {
    expect(clampSplit(150)).toBe(100);
    expect(clampSplit(-5)).toBe(0);
    expect(clampSplit(Number.NaN)).toBe(50);
  });
});
