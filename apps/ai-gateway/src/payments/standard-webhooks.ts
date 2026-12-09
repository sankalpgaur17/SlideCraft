// Standard Webhooks signature check (https://www.standardwebhooks.com/), the scheme Dodo
// Payments uses: headers `webhook-id`, `webhook-timestamp` (seconds) and `webhook-signature`
// (space separated `v1,<base64 HMAC-SHA256>` entries) over `<id>.<timestamp>.<raw body>`, keyed
// with the base64 secret after its `whsec_` prefix.
import { base64ToBytes, hmacSha256, timingSafeEqual } from '../pass/crypto.js';

/** Deliveries older or newer than this are refused (replay protection). */
export const WEBHOOK_TOLERANCE_S = 5 * 60;

export interface WebhookHeaders {
  id: string;
  timestamp: string;
  signature: string;
}

export function webhookHeaders(h: Headers): WebhookHeaders | null {
  const id = h.get('webhook-id');
  const timestamp = h.get('webhook-timestamp');
  const signature = h.get('webhook-signature');
  return id && timestamp && signature ? { id, timestamp, signature } : null;
}

function secretBytes(secret: string): Uint8Array<ArrayBuffer> | null {
  const s = secret.trim().replace(/^whsec_/, '');
  try {
    const b = base64ToBytes(s);
    return b.length >= 16 ? b : null;
  } catch {
    return null;
  }
}

const b64 = (bytes: Uint8Array): string => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

/** The `v1,<sig>` value for a delivery (also used by tests to sign fakes). */
export async function signWebhook(
  secret: string,
  id: string,
  timestamp: string,
  body: string,
): Promise<string> {
  const key = secretBytes(secret);
  if (!key) throw new Error('bad webhook secret');
  return `v1,${b64(await hmacSha256(key, `${id}.${timestamp}.${body}`))}`;
}

/** True when one of the signatures matches and the timestamp is within the tolerance. */
export async function verifyWebhook(
  secret: string,
  h: WebhookHeaders,
  body: string,
  nowMs: number,
): Promise<boolean> {
  if (!/^\d{1,12}$/.test(h.timestamp) || h.id.length > 200) return false;
  if (Math.abs(nowMs / 1000 - Number(h.timestamp)) > WEBHOOK_TOLERANCE_S) return false;
  if (!secretBytes(secret)) return false;
  const expected = await signWebhook(secret, h.id, h.timestamp, body);
  let ok = false;
  for (const part of h.signature.split(' ')) if (timingSafeEqual(part, expected)) ok = true;
  return ok;
}
