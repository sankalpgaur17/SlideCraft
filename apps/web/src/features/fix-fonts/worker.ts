import { handleRequest } from './engine';
import type { WorkerRequest, WorkerResponse } from './protocol';

// Typed as a minimal worker scope: the app's tsconfig uses the DOM lib, not WebWorker.
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse, transfer: Transferable[]): void;
};

scope.onmessage = (e) => {
  void handleRequest(e.data).then(({ response, transfer }) =>
    scope.postMessage(response, transfer),
  );
};
