import { AI_TASKS } from '@slidecraft/tools/ai';
import type { AiRequest, AiTask } from '@slidecraft/tools/ai';
import {
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  MAX_IMAGES,
  MAX_OUTPUT_TOKENS,
  MAX_SYSTEM_CHARS,
  TASK_MAX_OUTPUT_TOKENS,
} from './config.js';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const KEYS = new Set([
  'task',
  'system',
  'input',
  'outputSchema',
  'maxOutputTokens',
  'images',
  'tier',
  'sensitive',
  'escalate',
]);
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Checks the body of `POST /v1/complete` is an `AiRequest`; returns it or the problems. */
export function parseAiRequest(body: unknown): { request: AiRequest } | { errors: string[] } {
  if (!isRecord(body)) return { errors: ['body: expected a JSON object'] };
  const errors: string[] = [];
  for (const key of Object.keys(body)) if (!KEYS.has(key)) errors.push(`${key}: unexpected field`);
  if (!(AI_TASKS as readonly unknown[]).includes(body.task)) errors.push('task: unknown task');
  if (typeof body.system !== 'string' || !body.system.trim()) errors.push('system: expected text');
  else if (body.system.length > MAX_SYSTEM_CHARS)
    errors.push(`system: longer than ${MAX_SYSTEM_CHARS} characters`);
  if (!('input' in body)) errors.push('input: required');
  if (!isRecord(body.outputSchema) || body.outputSchema.type !== 'object')
    errors.push('outputSchema: expected a JSON Schema of type object');
  const max = body.maxOutputTokens;
  if (typeof max !== 'number' || !Number.isInteger(max) || max < 1 || max > MAX_OUTPUT_TOKENS)
    errors.push(`maxOutputTokens: expected an integer from 1 to ${MAX_OUTPUT_TOKENS}`);
  else {
    const taskMax = TASK_MAX_OUTPUT_TOKENS[body.task as AiTask];
    if (taskMax !== undefined && max > taskMax)
      errors.push(`maxOutputTokens: at most ${taskMax} for ${String(body.task)}`);
  }
  if (body.tier !== undefined && body.tier !== 'fast' && body.tier !== 'strong')
    errors.push('tier: expected "fast" or "strong"');
  if (body.sensitive !== undefined && typeof body.sensitive !== 'boolean')
    errors.push('sensitive: expected true or false');
  if (body.escalate !== undefined && typeof body.escalate !== 'boolean')
    errors.push('escalate: expected true or false');
  if (body.images !== undefined) {
    if (!Array.isArray(body.images) || body.images.length > MAX_IMAGES)
      errors.push(`images: expected at most ${MAX_IMAGES} pictures`);
    else
      body.images.forEach((img: unknown, i) => {
        if (
          !isRecord(img) ||
          Object.keys(img).some((k) => k !== 'mediaType' && k !== 'dataBase64') ||
          typeof img.mediaType !== 'string' ||
          !IMAGE_TYPES.includes(img.mediaType) ||
          typeof img.dataBase64 !== 'string' ||
          !BASE64.test(img.dataBase64)
        )
          errors.push(`images[${i}]: expected { mediaType: ${IMAGE_TYPES.join('|')}, dataBase64 }`);
        else if (Math.floor((img.dataBase64.length * 3) / 4) > MAX_IMAGE_BYTES)
          errors.push(`images[${i}]: larger than ${MAX_IMAGE_BYTES} bytes`);
      });
  }
  return errors.length ? { errors } : { request: body as unknown as AiRequest };
}
