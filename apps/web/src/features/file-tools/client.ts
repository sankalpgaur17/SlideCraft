import { ClientErrorCode, EngineError } from '../fix-fonts/client';
import type { ToolJob, ToolResult, WorkerRequest, WorkerResponse } from './protocol';

export { EngineError };

export interface ToolWorkerLike {
  postMessage(message: WorkerRequest, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  onmessageerror: ((e: MessageEvent) => void) | null;
  terminate(): void;
}

export interface Progress {
  done: number;
  total: number;
  label: string;
}

/** Long jobs (big PDFs, image-heavy decks) may take minutes; progress resets the clock. */
export const TOOL_TIMEOUT_MS = 180_000;

interface Pending {
  resolve: (r: ToolResult) => void;
  reject: (e: Error) => void;
  onProgress?: ((p: Progress) => void) | undefined;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Promise-based client for the file-tools worker. Input bytes are copied before they are sent,
 * so the caller's file stays intact. A job that goes silent for `timeoutMs`, a crashed worker
 * or an unreadable reply rejects with a typed `EngineError`; the worker is then replaced.
 */
export class ToolClient {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private worker: ToolWorkerLike;
  private readonly timeoutMs: number;

  constructor(
    private readonly createWorker: () => ToolWorkerLike,
    options: { timeoutMs?: number } = {},
  ) {
    this.timeoutMs = options.timeoutMs ?? TOOL_TIMEOUT_MS;
    this.worker = this.start();
  }

  private start(): ToolWorkerLike {
    const worker = this.createWorker();
    worker.onmessage = (e) => {
      const msg = e.data;
      const p = this.pending.get(msg.id);
      if (!p) return;
      clearTimeout(p.timer);
      if (msg.type === 'progress') {
        p.timer = this.arm();
        p.onProgress?.({ done: msg.done, total: msg.total, label: msg.label });
        return;
      }
      this.pending.delete(msg.id);
      if (msg.type === 'done') p.resolve(msg.result);
      else p.reject(new EngineError(msg.code, msg.message));
    };
    worker.onerror = (e) =>
      this.fail(new EngineError(ClientErrorCode.WORKER_CRASHED, e.message || 'The worker stopped'));
    worker.onmessageerror = () =>
      this.fail(
        new EngineError(ClientErrorCode.WORKER_MESSAGE_ERROR, 'A worker reply could not be read'),
      );
    return worker;
  }

  private arm(): ReturnType<typeof setTimeout> {
    return setTimeout(
      () =>
        this.fail(new EngineError(ClientErrorCode.TIMEOUT, `No reply after ${this.timeoutMs} ms`)),
      this.timeoutMs,
    );
  }

  private fail(err: EngineError, restart = true): void {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    this.pending.clear();
    this.worker.terminate();
    if (restart) this.worker = this.start();
  }

  run(job: ToolJob, onProgress?: (p: Progress) => void): Promise<ToolResult> {
    const transfer: ArrayBuffer[] = [];
    const copy = (f: { name: string; bytes: Uint8Array }) => {
      const bytes = f.bytes.slice();
      transfer.push(bytes.buffer);
      return { name: f.name, bytes };
    };
    const req: WorkerRequest =
      job.tool === 'merge'
        ? { ...job, id: this.nextId++, files: job.files.map(copy) }
        : job.tool === 'brand' && job.reference
          ? { ...job, id: this.nextId++, file: copy(job.file), reference: copy(job.reference) }
          : { ...job, id: this.nextId++, file: copy(job.file) };
    return new Promise((resolve, reject) => {
      this.pending.set(req.id, { resolve, reject, onProgress, timer: this.arm() });
      this.worker.postMessage(req, transfer);
    });
  }

  terminate(): void {
    this.fail(new EngineError(ClientErrorCode.CANCELLED, 'Cancelled'), false);
  }
}

export function createToolClient(): ToolClient {
  return new ToolClient(
    () =>
      new Worker(new URL('./worker.ts', import.meta.url), {
        type: 'module',
      }) as unknown as ToolWorkerLike,
  );
}
