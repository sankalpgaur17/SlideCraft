import type { AiProvider, AiRequest, JsonSchema, Usage } from './provider.js';

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Validates a value against the JSON Schema subset the AI steps use (`type`, `properties`,
 * `required`, `additionalProperties: false`, `items`, `enum`, `maxItems`, `maxLength`).
 * Returns error messages prefixed with the JSON path (`$.items[0].role: …`); empty when valid.
 */
export function validateJson(value: unknown, schema: JsonSchema, path = '$'): string[] {
  const errors: string[] = [];
  switch (schema.type) {
    case 'object': {
      if (!isObject(value)) return [`${path}: expected object`];
      const props = (schema.properties ?? {}) as Record<string, JsonSchema>;
      for (const key of (schema.required ?? []) as string[])
        if (!(key in value)) errors.push(`${path}.${key}: required`);
      for (const [key, v] of Object.entries(value)) {
        const sub = props[key];
        if (sub) errors.push(...validateJson(v, sub, `${path}.${key}`));
        else if (schema.additionalProperties === false)
          errors.push(`${path}.${key}: unexpected property`);
      }
      return errors;
    }
    case 'array': {
      if (!Array.isArray(value)) return [`${path}: expected array`];
      const max = schema.maxItems as number | undefined;
      if (max !== undefined && value.length > max) errors.push(`${path}: more than ${max} items`);
      const items = schema.items as JsonSchema | undefined;
      if (items) value.forEach((v, i) => errors.push(...validateJson(v, items, `${path}[${i}]`)));
      return errors;
    }
    case 'string': {
      if (typeof value !== 'string') return [`${path}: expected string`];
      const max = schema.maxLength as number | undefined;
      if (max !== undefined && value.length > max)
        errors.push(`${path}: longer than ${max} characters`);
      break;
    }
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) return [`${path}: expected number`];
      break;
    case 'integer':
      if (!Number.isInteger(value)) return [`${path}: expected integer`];
      break;
    case 'boolean':
      if (typeof value !== 'boolean') return [`${path}: expected boolean`];
      break;
  }
  const allowed = schema.enum as unknown[] | undefined;
  if (allowed && !allowed.includes(value)) errors.push(`${path}: not one of ${allowed.join(', ')}`);
  return errors;
}

/** Result of one validated AI step: `output` is null when no valid answer was obtained. */
export interface StepResult<T> {
  output: T | null;
  notes: string[];
  usage: Usage;
  calls: number;
}

const tokens = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? n : 0);

/**
 * Calls the provider, validates the output against the schema plus `check` (extra rules such as
 * known ids), retries once with `previousErrors` added to the input (and `escalate: true`, so the
 * gateway asks the paid model), and never throws: a provider
 * error or a second invalid answer gives `output: null` and a note.
 */
export async function callValidated<T>(
  provider: AiProvider,
  req: AiRequest & { input: Record<string, unknown> },
  check: (output: T) => string[],
  label: string,
): Promise<StepResult<T>> {
  const usage: Usage = { inputTokens: 0, outputTokens: 0 };
  let calls = 0;
  let input = req.input;
  for (let attempt = 1; ; attempt++) {
    calls++;
    let output: unknown;
    try {
      // the second ask follows an answer that failed the checks: the gateway skips the free models
      const res = await provider.complete({
        ...req,
        input,
        ...(attempt > 1 ? { escalate: true } : {}),
      });
      usage.inputTokens += tokens(res?.usage?.inputTokens);
      usage.outputTokens += tokens(res?.usage?.outputTokens);
      output = res?.output;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { output: null, notes: [`${label}: AI provider failed (${msg})`], usage, calls };
    }
    let errors = validateJson(output, req.outputSchema);
    if (!errors.length) errors = check(output as T);
    if (!errors.length) return { output: output as T, notes: [], usage, calls };
    if (attempt === 2)
      return {
        output: null,
        notes: [`${label}: AI output invalid twice (${errors.slice(0, 5).join('; ')})`],
        usage,
        calls,
      };
    input = { ...req.input, previousErrors: errors };
  }
}

/** Errors for ids at `path` that were not sent, or (when `unique`) repeated. */
export function idErrors(
  entries: readonly { id: string | undefined; path: string }[],
  known: ReadonlySet<string>,
  unique = true,
): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const { id, path } of entries) {
    if (id === undefined) continue;
    if (!known.has(id)) errors.push(`${path}: unknown id "${id}"`);
    else if (unique && seen.has(id)) errors.push(`${path}: duplicate id "${id}"`);
    seen.add(id);
  }
  return errors;
}
