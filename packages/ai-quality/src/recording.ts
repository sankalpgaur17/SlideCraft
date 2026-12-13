import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AiCallOptions, AiProvider, AiRequest, AiResponse } from '@slidecraft/tools/ai';
import type { RunSpec } from './runner.js';

/** One recorded model answer (or failure) of a live call. */
export interface RecordedCall {
  task: string;
  /** sha256 of task, system prompt and input: replay finds the answer by it. */
  promptHash: string;
  output?: unknown;
  error?: string;
  model?: string;
}

/** The recorded calls of one run: replayed offline by the unit tests (no network). */
export interface Fixture {
  runId: string;
  spec: RunSpec;
  recordedAt: string;
  calls: RecordedCall[];
}

/** Largest fixture file written (bytes); a bigger one is not kept. */
export const MAX_FIXTURE_BYTES = 64 * 1024;

export function promptHash(req: Pick<AiRequest, 'task' | 'system' | 'input'>): string {
  return createHash('sha256')
    .update(JSON.stringify([req.task, req.system, req.input]))
    .digest('hex')
    .slice(0, 16);
}

/** File name of a run's fixture. */
export const fixtureName = (id: string): string =>
  `${id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}.json`;

/**
 * Wraps the live provider and records every answer of the current run (task, prompt hash,
 * output or error; never the key, the system prompt or the deck itself).
 */
export class RecordingProvider implements AiProvider {
  private current: RecordedCall[] = [];
  constructor(private readonly inner: AiProvider) {}

  /** Starts a new run's recording and returns the calls recorded for the one before. */
  begin(): RecordedCall[] {
    const done = this.current;
    this.current = [];
    return done;
  }

  async complete(req: AiRequest, opts?: AiCallOptions): Promise<AiResponse> {
    const base = { task: req.task, promptHash: promptHash(req) };
    try {
      const res = await this.inner.complete(req, opts);
      this.current.push({ ...base, output: res.output, model: res.model });
      return res;
    } catch (e) {
      this.current.push({ ...base, error: e instanceof Error ? e.message : String(e) });
      throw e;
    }
  }
}

/**
 * Answers from a fixture: by prompt hash, else the next unused answer of the same task (a
 * repair prompt differs); a recorded failure is thrown again; nothing left throws.
 */
export class ReplayProvider implements AiProvider {
  private readonly used = new Set<number>();
  constructor(private readonly calls: readonly RecordedCall[]) {}

  complete(req: AiRequest): Promise<AiResponse> {
    const hash = promptHash(req);
    let i = this.calls.findIndex((c, n) => !this.used.has(n) && c.promptHash === hash);
    if (i < 0) i = this.calls.findIndex((c, n) => !this.used.has(n) && c.task === req.task);
    if (i < 0) return Promise.reject(new Error(`replay: no recorded answer for ${req.task}`));
    this.used.add(i);
    const c = this.calls[i]!;
    if (c.error !== undefined) return Promise.reject(new Error(c.error));
    return Promise.resolve({
      output: c.output,
      usage: { inputTokens: 0, outputTokens: 0 },
      model: c.model ?? 'replay',
      provider: 'replay',
    });
  }
}

/** Writes a fixture unless it is too big; returns the file path, or null when skipped. */
export function writeFixture(dir: string, f: Fixture): string | null {
  const text = `${JSON.stringify(f, null, 2)}\n`;
  if (Buffer.byteLength(text) > MAX_FIXTURE_BYTES) return null;
  mkdirSync(dir, { recursive: true });
  const path = join(dir, fixtureName(f.runId));
  writeFileSync(path, text);
  return path;
}

export function readFixtures(dir: string): Fixture[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.endsWith('.json'))
    .sort()
    .map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')) as Fixture);
}
