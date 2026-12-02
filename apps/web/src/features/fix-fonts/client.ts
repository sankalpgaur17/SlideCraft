import type { FontChoice } from '@slidecraft/tools';
import type { AnalysisSummary, FixSummary, WorkerRequest, WorkerResponse } from './protocol';

/** A failure reported by the engine, with its typed code (`PptxError` / `ToolError`) if any. */
export class EngineError extends Error {
  readonly code: string | null;
  constructor(code: string | null, message: string) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
  }
}

export interface WorkerLike {
  postMessage(message: WorkerRequest, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  onmessageerror: ((e: MessageEvent) => void) | null;
  terminate(): void;
}

/** Client-side failure codes (engine codes come from the worker). */
export const ClientErrorCode = {
  TIMEOUT: 'TIMEOUT',
  WORKER_CRASHED: 'WORKER_CRASHED',
  WORKER_MESSAGE_ERROR: 'WORKER_MESSAGE_ERROR',
  CANCELLED: 'CANCELLED',
} as const;

export const DEFAULT_TIMEOUT_MS = 120_000;

type Pending = {
  resolve: (r: WorkerResponse) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

/**
 * Promise-based client for the Fix fonts worker. A request that gets no reply within
 * `timeoutMs`, a crashed worker or an unreadable reply rejects with a typed `EngineError`;
 * the worker is then replaced, so the next file starts clean.
 */
export class FixFontsClient {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private worker: WorkerLike;
  private readonly timeoutMs: number;

  constructor(
    private readonly createWorker: () => WorkerLike,
    options: { timeoutMs?: number } = {},
  ) {
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.worker = this.start();
  }

  private start(): WorkerLike {
    const worker = this.createWorker();
    worker.onmessage = (e) => {
      const p = this.pending.get(e.data.id);
      if (!p) return;
      this.pending.delete(e.data.id);
      clearTimeout(p.timer);
      p.resolve(e.data);
    };
    worker.onerror = (e) =>
      this.fail(new EngineError(ClientErrorCode.WORKER_CRASHED, e.message || 'The worker stopped'));
    worker.onmessageerror = () =>
      this.fail(
        new EngineError(ClientErrorCode.WORKER_MESSAGE_ERROR, 'A worker reply could not be read'),
      );
    return worker;
  }

  /** Rejects every pending request and replaces the worker. */
  private fail(err: EngineError, restart = true): void {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    this.pending.clear();
    this.worker.terminate();
    if (restart) this.worker = this.start();
  }

  private send(req: WorkerRequest, transfer: Transferable[]): Promise<WorkerResponse> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () =>
          this.fail(
            new EngineError(ClientErrorCode.TIMEOUT, `No reply after ${this.timeoutMs} ms`),
          ),
        this.timeoutMs,
      );
      this.pending.set(req.id, { resolve, reject, timer });
      this.worker.postMessage(req, transfer);
    });
  }

  /** Sends a copy of `bytes`, so the caller keeps the original intact. */
  async analyse(bytes: Uint8Array): Promise<AnalysisSummary> {
    const copy = bytes.slice();
    const res = await this.send({ id: this.nextId++, type: 'analyse', bytes: copy }, [copy.buffer]);
    if (res.type === 'analysed') return res.summary;
    throw toError(res);
  }

  async fix(
    bytes: Uint8Array,
    choice: FontChoice,
  ): Promise<{ summary: FixSummary; bytes: Uint8Array }> {
    const copy = bytes.slice();
    const res = await this.send({ id: this.nextId++, type: 'fix', bytes: copy, choice }, [
      copy.buffer,
    ]);
    if (res.type === 'fixed') return { summary: res.summary, bytes: res.bytes };
    throw toError(res);
  }

  terminate(): void {
    this.fail(new EngineError(ClientErrorCode.CANCELLED, 'Cancelled'), false);
  }
}

function toError(res: WorkerResponse): EngineError {
  return res.type === 'error'
    ? new EngineError(res.code, res.message)
    : new EngineError(null, `Unexpected reply: ${res.type}`);
}

export function createFixFontsClient(): FixFontsClient {
  return new FixFontsClient(
    () =>
      new Worker(new URL('./worker.ts', import.meta.url), {
        type: 'module',
      }) as unknown as WorkerLike,
  );
}
