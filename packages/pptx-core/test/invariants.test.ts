import { describe, expect, it } from 'vitest';
import { openPackage, verifyPackage, writePackage } from '../src/index.js';
import { generateCorpus } from './helpers/corpus.js';

describe('corpus invariants', () => {
  it('open -> write preserves integrity and counts for every deck', async () => {
    for (const d of await generateCorpus()) {
      const baseline = verifyPackage(d.bytes);
      const report = verifyPackage(writePackage(openPackage(d.bytes)), baseline);
      expect(report.problems, d.name).toEqual([]);
      expect(report.ok).toBe(true);
    }
  });
});
