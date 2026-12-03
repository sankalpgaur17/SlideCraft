import { ClientErrorCode, EngineError } from '../fix-fonts/client';
import type { FindRequest, FindResponse } from '../file-tools/protocol';

export interface FindWorkerLike {
  postMessage(message: FindRequest, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent<FindResponse | { type: 'searching' }>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  terminate(): void;
}

/** The pattern itself may run this long before its worker is stopped. */
export const SEARCH_LIMIT_MS = 2000;
/** Opening the deck, and a replace (write + verify), may take this long. */
export const OPEN_LIMIT_MS = 120_000;

export const PATTERN_TOO_COMPLEX = 'PATTERN_TOO_COMPLEX';

const createFindWorker = (): FindWorkerLike =>
  new Worker(new URL('./find-worker.ts', import.meta.url), {
    type: 'module',
  }) as unknown as FindWorkerLike;

/**
 * Runs one Find & replace request in its own short-lived worker, so a runaway pattern can be
 * stopped: a search still running `searchLimitMs` after the deck opened is terminated and
 * rejects with `PATTERN_TOO_COMPLEX`. The worker is always terminated afterwards. Input bytes
 * are copied, so the caller's file stays intact.
 */
export function runFind(
  req: FindRequest,
  options: {
    createWorker?: () => FindWorkerLike;
    searchLimitMs?: number;
    openLimitMs?: number;
  } = {},
): Promise<Exclude<FindResponse, { type: 'error' }>> {
  const worker = (options.createWorker ?? createFindWorker)();
  const searchLimit = options.searchLimitMs ?? SEARCH_LIMIT_MS;
  const openLimit = options.openLimitMs ?? OPEN_LIMIT_MS;
  const copy = req.type === 'find' ? req.bytes.slice() : req.file.bytes.slice();
  const msg: FindRequest =
    req.type === 'find' ? { ...req, bytes: copy } : { ...req, file: { ...req.file, bytes: copy } };
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    const finish = (fn: () => void) => {
      clearTimeout(timer);
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
      fn();
    };
    const arm = (ms: number, err: () => EngineError) => {
      clearTimeout(timer);
      timer = setTimeout(() => finish(() => reject(err())), ms);
    };
    arm(
      openLimit,
      () => new EngineError(ClientErrorCode.TIMEOUT, `No reply after ${openLimit} ms`),
    );
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'searching') {
        // a replace also writes and verifies the deck: only a search gets the short limit
        if (req.type === 'find')
          arm(searchLimit, () => new EngineError(PATTERN_TOO_COMPLEX, 'The pattern took too long'));
        return;
      }
      if (m.type === 'error') finish(() => reject(new EngineError(m.code, m.message)));
      else finish(() => resolve(m));
    };
    worker.onerror = (e) =>
      finish(() =>
        reject(new EngineError(ClientErrorCode.WORKER_CRASHED, e.message || 'The worker stopped')),
      );
    worker.postMessage(msg, [copy.buffer]);
  });
}
