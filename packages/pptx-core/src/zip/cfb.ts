const CFB_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
// "EncryptionInfo" as UTF-16LE
const ENCRYPTION_INFO = new TextEncoder().encode('EncryptionInfo');

function containsUtf16(haystack: Uint8Array, ascii: Uint8Array): boolean {
  const n = ascii.length;
  const last = haystack.length - (2 * n - 1);
  outer: for (let i = 0; i < last; i++) {
    if (haystack[i] !== ascii[0]) continue;
    for (let k = 0; k < n; k++) {
      if (haystack[i + 2 * k] !== ascii[k] || haystack[i + 2 * k + 1] !== 0) continue outer;
    }
    return true;
  }
  return false;
}

/**
 * Detects OLE2 / Compound File Binary containers. Password-protected OOXML packages are stored
 * as CFB with an `EncryptionInfo` stream; anything else CFB is treated as a legacy .ppt.
 */
export function detectCfb(bytes: Uint8Array): 'encrypted' | 'legacy-ppt' | null {
  if (bytes.length < 8) return null;
  for (let i = 0; i < 8; i++) if (bytes[i] !== CFB_SIGNATURE[i]) return null;
  return containsUtf16(bytes, ENCRYPTION_INFO) ? 'encrypted' : 'legacy-ppt';
}
