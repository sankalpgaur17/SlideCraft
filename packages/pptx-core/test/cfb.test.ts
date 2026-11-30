import { describe, expect, it } from 'vitest';
import { detectCfb } from '../src/zip/cfb.js';
import { buildZip } from './helpers/zip-builder.js';

const SIG = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function utf16(s: string): number[] {
  return [...s].flatMap((c) => [c.charCodeAt(0), 0]);
}

describe('detectCfb', () => {
  it('detects encrypted packages', () => {
    const bytes = new Uint8Array([
      ...SIG,
      ...new Array(600).fill(7),
      ...utf16('EncryptionInfo'),
      1,
      2,
    ]);
    expect(detectCfb(bytes)).toBe('encrypted');
  });
  it('detects legacy ppt', () => {
    const bytes = new Uint8Array([...SIG, ...new Array(100).fill(0xee), ...utf16('EncryptionInf')]);
    expect(detectCfb(bytes)).toBe('legacy-ppt');
  });
  it('returns null for zip and short input', () => {
    expect(detectCfb(buildZip([{ name: 'a', data: new Uint8Array(1) }]))).toBeNull();
    expect(detectCfb(new Uint8Array(3))).toBeNull();
  });
});
