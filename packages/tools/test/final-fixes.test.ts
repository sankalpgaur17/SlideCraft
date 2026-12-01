import { loadDeck, openPackage, writePackage } from '@slidecraft/pptx-core';
import { describe, expect, it } from 'vitest';
import { analyseFonts, FakeProvider, fixFonts, planFontFix, suggestFonts } from '../src/index.js';
import type { AiRequest, AiResponse } from '../src/index.js';
import { bodyPh, box, bytesOf, DEFAULT_THEME, para, run, titlePh, words } from './helpers.js';

const SZ18 = ' sz="1800"';
const HINDI = ' नमस्ते दुनिया और भी';
const ENGLISH = words(14, 'english');
const LABEL = words(15, 'bold');
const FIELD =
  '<a:p><a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="en-US"/><a:t>1</a:t></a:fld></a:p>';
const withoutScript = (script: string): string =>
  DEFAULT_THEME.replace(new RegExp(`<a:font script="${script}"[^>]*/>`, 'g'), '');
const NO_DEVA = withoutScript('Deva');

const hindiDeck = (extra = ''): Uint8Array =>
  bytesOf(
    [
      titlePh(para(run('Hello title'))) +
        bodyPh(para(run(ENGLISH, SZ18) + run(HINDI, SZ18)) + extra),
    ],
    { theme: NO_DEVA },
  );

const reply = (output: unknown): AiResponse => ({
  output,
  usage: { inputTokens: 1, outputTokens: 1 },
  model: 'fake',
});
const keepAll = () =>
  new FakeProvider((req: AiRequest) =>
    req.task === 'classifyFontRoles'
      ? reply({
          items: (req.input as { items: { id: string }[] }).items.map((i) => ({
            id: i.id,
            role: 'keep',
            reason: 'r',
          })),
        })
      : reply({ findings: [] }),
  );

describe('undo with a theme lacking a script entry (final review item 1)', () => {
  it('planFontFix leaves the deck byte-identical', () => {
    const deck = loadDeck(openPackage(hindiDeck()));
    const before = writePackage(deck.pkg);
    const analysis = analyseFonts(deck);
    const choice = { heading: 'Georgia', body: 'Verdana', scripts: suggestFonts(analysis).scripts };
    expect(choice.scripts).toEqual({ Deva: 'Nirmala UI' });
    planFontFix(deck, analysis, choice);
    expect(writePackage(deck.pkg)).toEqual(before);
  });

  it('Hindi + slide-number field + AI answering keep passes verification', async () => {
    const input = hindiDeck(FIELD) as Uint8Array;
    const withBox = bytesOf(
      [
        titlePh(para(run('Hello title'))) +
          bodyPh(para(run(ENGLISH, SZ18) + run(HINDI, SZ18)) + FIELD) +
          box(para(run(LABEL, ' sz="2200" b="1"')), 5000000),
      ],
      { theme: NO_DEVA },
    );
    for (const bytes of [input, withBox]) {
      const r = await fixFonts(bytes, {
        choice: { heading: 'Georgia', body: 'Verdana' },
        ai: keepAll(),
      });
      expect(r.verify.ok).toBe(true);
    }
  });
});
