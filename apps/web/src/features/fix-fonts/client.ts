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

interface WorkerLike {
  postMessage(message: WorkerRequest, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  terminate(): void;
}

type Pending = { resolve: (r: WorkerResponse) => void; reject: (e: Error) => void };

/** Promise-based client for the Fix fonts worker. */
export class FixFontsClient {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();

  constructor(private readonly worker: WorkerLike) {
    worker.onmessage = (e) => {
      const p = this.pending.get(e.data.id);
      if (!p) return;
      this.pending.delete(e.data.id);
      p.resolve(e.data);
    };
    worker.onerror = (e) => {
      const err = new EngineError(null, e.message || 'The worker stopped');
      for (const p of this.pending.values()) p.reject(err);
      this.pending.clear();
    };
  }

  private send(req: WorkerRequest, transfer: Transferable[]): Promise<WorkerResponse> {
    return new Promise((resolve, reject) => {
      this.pending.set(req.id, { resolve, reject });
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
    this.worker.terminate();
    const err = new EngineError(null, 'Cancelled');
    for (const p of this.pending.values()) p.reject(err);
    this.pending.clear();
  }
}

function toError(res: WorkerResponse): EngineError {
  return res.type === 'error'
    ? new EngineError(res.code, res.message)
    : new EngineError(null, `Unexpected reply: ${res.type}`);
}

export function createFixFontsClient(): FixFontsClient {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  return new FixFontsClient(worker as unknown as WorkerLike);
}
