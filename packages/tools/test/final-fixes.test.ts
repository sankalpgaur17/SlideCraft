import { loadDeck, openPackage, writePackage } from '@slidecraft/pptx-core';
import { describe, expect, it } from 'vitest';
import { analyseFonts, FakeProvider, fixFonts, planFontFix, suggestFonts } from '../src/index.js';
import type { AiRequest, AiResponse } from '../src/index.js';
import { DEFAULT_LAYOUT } from '../../pptx-core/test/helpers/deck-builder.js';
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

describe('slide number fields', () => {
  const fieldRun = (input: Uint8Array) => {
    const deck = loadDeck(openPackage(input));
    return analyseFonts(deck).runs.find((r) => r.keep === 'field')!.runId;
  };
  const deckWith = (field: string) =>
    bytesOf([titlePh(para(run('Hello title'))) + bodyPh(para(run(ENGLISH, SZ18)) + field)]);

  it('a field on the theme font follows the new theme font (not pinned, not reported kept)', async () => {
    const input = deckWith(FIELD);
    const id = fieldRun(input);
    const r = await fixFonts(input, { choice: { heading: 'Georgia', body: 'Verdana' } });
    expect(r.verify.ok).toBe(true);
    expect(r.report.kept.filter((k) => k.runId === id)).toEqual([]);
    const out = loadDeck(openPackage(r.bytes)).resolveRun(id);
    expect(out.effectiveFont.value).toBe('Verdana');
    expect(out.effectiveFont.source).toBe('theme');
  });

  it('a field with its own font stays as it is and is reported kept', async () => {
    const input = deckWith(
      FIELD.replace(
        '<a:rPr lang="en-US"/>',
        '<a:rPr lang="en-US"><a:latin typeface="Arial"/></a:rPr>',
      ),
    );
    const id = fieldRun(input);
    const r = await fixFonts(input, { choice: { heading: 'Georgia', body: 'Verdana' } });
    expect(r.verify.ok).toBe(true);
    expect(r.report.kept).toContainEqual({ runId: id, reason: 'field' });
    expect(loadDeck(openPackage(r.bytes)).resolveRun(id).effectiveFont.value).toBe('Arial');
  });
});

describe('runs whose font goes from undefined to defined (final review item 2)', () => {
  const JAPANESE = 'こんにちは世界、今日はいい天気ですね';
  const NO_JPAN = withoutScript('Jpan');
  const jpDeck = (planned: boolean) =>
    loadDeck(
      openPackage(
        bytesOf(
          [
            titlePh(para(run('Hello title'))) +
              bodyPh(
                para(run(ENGLISH, SZ18)) +
                  para(run(JAPANESE, SZ18)) +
                  (planned ? para(run(`${JAPANESE}。`, SZ18)) : ''),
              ),
          ],
          { theme: NO_JPAN },
        ),
      ),
    );
  const idOf = (deck: ReturnType<typeof jpDeck>, text: string): string =>
    analyseFonts(deck).runs.find((r) => r.text === text)!.runId;

  it('a kept Japanese run: no Jpan entry is added and its font stays undefined', () => {
    const deck = jpDeck(false);
    const analysis = analyseFonts(deck);
    const kept = idOf(deck, JAPANESE);
    expect(analysis.runs.find((r) => r.runId === kept)!.script).toBe('Jpan');
    const choice = suggestFonts(analysis);
    expect(choice.scripts.Jpan).toBe('Yu Gothic');
    const plan = planFontFix(deck, analysis, choice, new Map([[kept, 'keep']]));
    expect(plan.ops.filter((o) => o.op === 'setThemeScriptFont')).toEqual([]);
    expect(plan.expectedFonts.has(kept)).toBe(false);
    expect(plan.fontNowDefined).toEqual([]);
  });

  it('a kept Japanese run next to a planned one is reported in fontNowDefined', async () => {
    const deck = jpDeck(true);
    const analysis = analyseFonts(deck);
    const kept = idOf(deck, JAPANESE);
    const plan = planFontFix(deck, analysis, suggestFonts(analysis), new Map([[kept, 'keep']]));
    expect(plan.ops).toContainEqual(
      expect.objectContaining({ op: 'setThemeScriptFont', script: 'Jpan' }),
    );
    expect(plan.fontNowDefined).toEqual([kept]);
  });

  it('fixFonts reports fontNowDefined', async () => {
    const r = await fixFonts(hindiDeck());
    expect(r.report.fontNowDefined).toEqual([]);
  });
});

describe('spec §8 fixtures (final review item 3)', () => {
  const CHOICE = { heading: 'Georgia', body: 'Verdana' };
  const BODY = `${words(20, 'alpha')}.`;
  const fontOf = (bytes: Uint8Array, text: string) => {
    const deck = loadDeck(openPackage(bytes));
    const info = analyseFonts(deck).runs.find((r) => r.text === text)!;
    return deck.resolveRun(info.runId);
  };
  const xmlOf = (bytes: Uint8Array, part: string): string =>
    new TextDecoder().decode(openPackage(bytes).getBytes(part));

  it('Arabic text gets the Arabic script font through a new theme entry', async () => {
    const ARABIC = ' مرحبا بالعالم وهذا نص عربي';
    const input = bytesOf(
      [titlePh(para(run('Hello title'))) + bodyPh(para(run(BODY, SZ18) + run(ARABIC, SZ18)))],
      { theme: withoutScript('Arab') },
    );
    const r = await fixFonts(input, { choice: CHOICE });
    expect(r.verify.ok).toBe(true);
    const ar = fontOf(r.bytes, ARABIC);
    expect(ar.script).toBe('Arab');
    expect(ar.effectiveFont.value).toBe('Arial');
    expect(fontOf(r.bytes, BODY).effectiveFont.value).toBe('Verdana');
  });

  it('Japanese text with a theme without any script entries', async () => {
    const JAPANESE = 'こんにちは世界、今日はいい天気ですね';
    const theme = DEFAULT_THEME.replace(/<a:font script="[^"]*"[^>]*\/>/g, '');
    const input = bytesOf(
      [
        titlePh(para(run('Hello title'))) +
          bodyPh(para(run(BODY, SZ18)) + para(run(JAPANESE, SZ18))),
      ],
      { theme },
    );
    const r = await fixFonts(input, { choice: CHOICE });
    expect(r.verify.ok).toBe(true);
    const jp = fontOf(r.bytes, JAPANESE);
    expect(jp.script).toBe('Jpan');
    expect(jp.effectiveFont.value).toBe('Yu Gothic');
    expect(r.report.fontNowDefined).toEqual([]);
  });

  it('a layout overriding the master title font gets the heading font', async () => {
    const layout = DEFAULT_LAYOUT.replace(
      '<a:lstStyle/>',
      '<a:lstStyle><a:lvl1pPr><a:defRPr><a:latin typeface="Impact"/></a:defRPr></a:lvl1pPr></a:lstStyle>',
    );
    const input = bytesOf(
      [titlePh(para(run('Quarterly results'))) + bodyPh(para(run(BODY, SZ18)))],
      {
        layouts: [layout],
      },
    );
    expect(fontOf(input, 'Quarterly results').effectiveFont.value).toBe('Impact');
    const r = await fixFonts(input, { choice: CHOICE });
    expect(r.verify.ok).toBe(true);
    expect(fontOf(r.bytes, 'Quarterly results').effectiveFont.value).toBe('Georgia');
  });

  it('Wingdings bullets stay Wingdings in a planned deck', async () => {
    const bullet = '<a:pPr><a:buFont typeface="Wingdings"/><a:buChar char="§"/></a:pPr>';
    const input = bytesOf([
      titlePh(para(run('Agenda'))) +
        bodyPh(para(run(BODY, SZ18, '<a:latin typeface="Arial"/>'), bullet)),
    ]);
    const r = await fixFonts(input, { choice: CHOICE });
    expect(r.verify.ok).toBe(true);
    expect(fontOf(r.bytes, BODY).effectiveFont.value).toBe('Verdana');
    expect(xmlOf(r.bytes, '/ppt/slides/slide1.xml')).toContain(
      '<a:buFont typeface="Wingdings"/><a:buChar char="§"/>',
    );
  });

  it('idempotent with scripts present: a second fix changes nothing', async () => {
    const first = await fixFonts(hindiDeck(), { choice: CHOICE });
    expect(first.changes.some((c) => c.op.op === 'setThemeScriptFont')).toBe(true);
    const second = await fixFonts(first.bytes);
    expect(second.changes).toEqual([]);
    expect(second.bytes).toEqual(first.bytes);
  });
});

describe('AI timeout (final review item 4)', () => {
  it('a provider that never answers times out: rules-only result with a note', async () => {
    const ai = { requests: 0, complete: () => (ai.requests++, new Promise<AiResponse>(() => {})) };
    const input = bytesOf([
      titlePh(para(run('Hello title'))) +
        bodyPh(para(run(ENGLISH, SZ18))) +
        box(para(run(LABEL, ' sz="2200" b="1"')), 5000000),
    ]);
    const choice = { heading: 'Georgia', body: 'Verdana' };
    const result = await fixFonts(input, { choice, ai, aiTimeoutMs: 20 });
    const rulesOnly = await fixFonts(input, { choice });
    expect(result.bytes).toEqual(rulesOnly.bytes);
    expect(ai.requests).toBe(2);
    expect(result.report.aiNotes.join(' ')).toMatch(/timed out after 20 ms/);
  });

  it('rejects an invalid timeout', async () => {
    await expect(fixFonts(hindiDeck(), { aiTimeoutMs: 0 })).rejects.toMatchObject({
      code: 'INVALID_OPTION',
    });
  });
});

describe('AI provider throwing synchronously', () => {
  it('gives the rules-only result with a note and no unhandled rejection', async () => {
    const ai = {
      complete: (): Promise<AiResponse> => {
        throw new Error('sync boom');
      },
    };
    const input = bytesOf([
      titlePh(para(run('Hello title'))) +
        bodyPh(para(run(ENGLISH, SZ18))) +
        box(para(run(LABEL, ' sz="2200" b="1"')), 5000000),
    ]);
    const choice = { heading: 'Georgia', body: 'Verdana' };
    const result = await fixFonts(input, { choice, ai, aiTimeoutMs: 30 });
    const rulesOnly = await fixFonts(input, { choice });
    expect(result.bytes).toEqual(rulesOnly.bytes);
    expect(result.report.aiNotes.join(' ')).toContain('sync boom');
    // let any leaked timer fire before the test ends
    await new Promise((r) => setTimeout(r, 60));
  });
});
