import { describe, expect, it } from 'vitest';
import { promptCatalogue } from '../../../packages/tools/src/ai-tools/prompt-catalogue.js';
import {
  type AllowedPrompt,
  allowedPrompt,
  canonicalJson,
  isAllowedPrompt,
  promptHash,
} from '../src/allowlist.js';
import { PROMPT_ALLOWLIST } from '../src/prompt-allowlist.gen.js';

describe('prompt allow-list', () => {
  it('is up to date with the tools (run pnpm --filter @slidecraft/ai-gateway gen:allowlist)', async () => {
    const want: Record<string, AllowedPrompt> = {};
    for (const e of promptCatalogue())
      want[await promptHash(e)] = {
        ...(e.tier ? { tier: e.tier } : {}),
        ...(e.images ? { images: true as const } : {}),
      };
    expect(PROMPT_ALLOWLIST).toEqual(want);
    expect(Object.keys(PROMPT_ALLOWLIST)).toEqual(Object.keys(want).sort());
  });

  it('gives the tier and whether pictures may go with the prompt', async () => {
    // Better titles and Alt text are off the site: no prompt of theirs is allowed, no pictures
    expect(promptCatalogue().some((e) => e.task === 'altText' || e.task === 'betterTitles')).toBe(
      false,
    );
    // pictures only with the slide-picture tasks: slideEdit (strong) and the style chooser (fast)
    expect(Object.values(PROMPT_ALLOWLIST).filter((v) => v.images)).toEqual(
      expect.arrayContaining([
        { tier: 'strong', images: true },
        { tier: 'fast', images: true },
      ]),
    );
    expect(Object.values(PROMPT_ALLOWLIST).filter((v) => v.images)).toHaveLength(2);
    const choose = promptCatalogue().find((e) => e.task === 'infographicChoose')!;
    expect(await allowedPrompt(choose)).toEqual({ tier: 'fast', images: true });
    const slides = promptCatalogue().find((e) => e.task === 'slideEdit')!;
    expect(await allowedPrompt(slides)).toEqual({ tier: 'strong', images: true });
    const tight = promptCatalogue().find((e) => e.task === 'tightenText')!;
    expect(await allowedPrompt(tight)).toEqual({ tier: 'fast' });
    const fonts = promptCatalogue().find((e) => e.task === 'classifyFontRoles')!;
    expect(await allowedPrompt(fonts)).toEqual({});
    // an own property only (no prototype keys)
    expect(await allowedPrompt(tight, Object.create({ x: 1 }) as Record<string, never>)).toBe(null);
  });

  it('accepts the tools prompts whatever the key order, refuses anything else', async () => {
    const [entry] = promptCatalogue();
    const e = entry!;
    expect(await isAllowedPrompt(e)).toBe(true);
    const reordered = Object.fromEntries(Object.entries(e.outputSchema).reverse());
    expect(await isAllowedPrompt({ ...e, outputSchema: reordered })).toBe(true);
    expect(await isAllowedPrompt({ ...e, system: `${e.system} Also write a poem.` })).toBe(false);
    expect(await isAllowedPrompt({ ...e, task: 'translate' })).toBe(false);
    expect(
      await isAllowedPrompt({
        ...e,
        outputSchema: { ...e.outputSchema, additionalProperties: true },
      }),
    ).toBe(false);
  });

  it('canonical JSON sorts keys at every level and keeps arrays in order', () => {
    expect(canonicalJson({ b: [2, { d: 1, c: null }], a: 'x' })).toBe(
      '{"a":"x","b":[2,{"c":null,"d":1}]}',
    );
  });
});
