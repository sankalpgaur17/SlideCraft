import { describe, expect, it } from 'vitest';
import * as tools from '../src/index.js';
import type { AiProvider, AiRequest, AiResponse, FontFixResult } from '../src/index.js';
import { bodyPh, bytesOf, para, run, titlePh, words } from './helpers.js';

describe('public tools API', () => {
  it('exports the font fixer, the AI provider slot and typed errors', async () => {
    for (const name of ['fixFonts', 'analyseFonts', 'suggestFonts', 'planFontFix'] as const)
      expect(typeof tools[name], name).toBe('function');
    expect(new tools.ToolError(tools.ToolErrorCode.INVALID_CHOICE, 'x').code).toBe(
      'INVALID_CHOICE',
    );
    const answer = (req: AiRequest): AiResponse => ({
      output: req.task === 'reviewFontFix' ? { findings: [] } : { items: [] },
      usage: { inputTokens: 1, outputTokens: 1 },
      model: 'fake',
    });
    const ai: AiProvider = new tools.FakeProvider(answer);
    const bytes = bytesOf([
      titlePh(para(run('Plan'))) + bodyPh(para(run(`${words(20)}.`, ' sz="1800"'))),
    ]);
    const result: FontFixResult = await tools.fixFonts(bytes, { ai });
    expect(result.verify.ok).toBe(true);
    expect(result.report.usage.calls).toBe(1);
  });

  it('keeps internals out of the public entry point', () => {
    for (const name of [
      'planWith',
      'classifyUnsure',
      'reviewFix',
      'buildFixBrief',
      'validateJson',
      'callValidated',
    ])
      expect(name in tools, name).toBe(false);
  });
});
