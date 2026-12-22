import { describe, expect, it } from 'vitest';
import { polishSlides, slidesNeedingALook } from '../src/index.js';
import { FakeProvider } from '../src/ai/fake-provider.js';
import { bytesOf, tbox } from './helpers.js';

const r = (t: string, sz = 1400) =>
  `<a:r><a:rPr lang="en-US" sz="${sz}"><a:latin typeface="Calibri"/></a:rPr><a:t>${t}</a:t></a:r>`;
const p = (runs: string) => `<a:p>${runs}</a:p>`;
const BODY = 'wrap="square"';

// slide 1 is fine; slide 2 has two text boxes on top of each other
const DECK = bytesOf([
  tbox(2, { x: 60, y: 60, w: 800, h: 80 }, p(r('Fine title', 3200)), BODY),
  tbox(2, { x: 60, y: 100, w: 500, h: 60 }, p(r('First box with some words')), BODY) +
    tbox(3, { x: 70, y: 110, w: 500, h: 60 }, p(r('Second box on top of it')), BODY),
]);
const render = () => ({ mediaType: 'image/png' as const, dataBase64: 'AAAA' });

describe('polishSlides', () => {
  it('looks only at slides that still show a problem', () => {
    expect(slidesNeedingALook(DECK)).toEqual([2]);
  });

  it('gives the deck back with a note when the AI cannot be reached', async () => {
    const provider = new FakeProvider(() => new Error('down'));
    const out = await polishSlides({ bytes: DECK, provider, render, goal: 'tidy' });
    expect(out.bytes).toBe(DECK);
    expect(out.applied).toBe(0);
  });

  it('asks nothing when no slide shows a problem', async () => {
    const fine = bytesOf([
      tbox(2, { x: 60, y: 60, w: 800, h: 80 }, p(r('Fine title', 3200)), BODY),
    ]);
    const provider = new FakeProvider(() => new Error('should not be called'));
    const out = await polishSlides({ bytes: fine, provider, render, goal: 'tidy' });
    expect(out.note).toBeNull();
    expect(provider.requests).toEqual([]);
  });
});
