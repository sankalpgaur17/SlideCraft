import { describe, expect, it } from 'vitest';
import { tokensOf } from '../src/harness/facts.js';
import { runJob } from '../src/harness/job.js';
import { dedupe, determinism, missing } from '../src/harness/oracles.js';
import { pseudoTranslate } from '../src/harness/providers.js';
import { TOOLS, toolKey } from '../src/harness/tools.js';

describe('oracle helpers', () => {
  it('tokens keep numbers, symbols, links and mail, ignoring separators', () => {
    expect(tokensOf('Revenue ₹1,20,000 (12.5%) see www.acme.com or a@b.co').sort()).toEqual(
      ['mail:a@b.co', 'n:120000', 'n:125', 's:%', 's:₹', 'url:www.acme.com'].sort(),
    );
  });
  it('missing is a multiset difference', () => {
    expect(missing(['a', 'a', 'b'], ['a', 'c'])).toEqual(['a', 'b']);
  });
  it('dedupe keeps one finding per cause with a count', () => {
    const x = { oracle: 'O4' as const, severity: 'P1' as const, cause: 'O4:x', message: 'm' };
    expect(dedupe([x, x, x])).toEqual([{ ...x, message: 'm [x3]' }]);
  });
  it('identical outputs are deterministic', () => {
    const b = new Uint8Array([1, 2, 3]);
    expect(determinism(b, b.slice())).toEqual([]);
  });
  it('pseudo translation keeps digits, links and keep strings', () => {
    const t = pseudoTranslate('Sales grew 12% at Acme, see www.acme.com', 'ar', ['Acme']);
    expect(tokensOf(t).sort()).toEqual(tokensOf('Sales grew 12% at Acme, see www.acme.com').sort());
    expect(t).toContain('Acme');
    expect(t).not.toContain('Sales');
  });
});

describe('registry', () => {
  it('has unique tool keys and covers every live tool', () => {
    const keys = TOOLS.map(toolKey);
    expect(new Set(keys).size).toBe(keys.length);
    const names = new Set(TOOLS.map((t) => t.tool));
    for (const n of [
      'makeProfessional',
      'fixFonts',
      'translateDeck',
      'mergeDecks',
      'createPictureDeck',
      'dataToChart',
    ])
      expect(names.has(n)).toBe(true);
  });
});

// Smoke: a handful of tool runs on one clean deck, in process (the CLI runs the full matrix).
describe('smoke', () => {
  it.each([
    'makeProfessional:rules',
    'fixFontSizes:rules',
    'splitDeck:each',
    'scanDeck:default',
    'tightenText:hostile',
    'mergeDecks:withClean',
  ])('%s runs through every oracle', async (tool) => {
    const r = await runJob({ caseId: 'corporate-clean-1', tool });
    expect(r.status).toBe('ok');
    expect(r.failures.filter((f) => f.severity === 'P0')).toEqual([]);
  });
});
