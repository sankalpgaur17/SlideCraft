import { createBrowserCodec } from './codec';
import { handleRequest } from './engine';
import type { EngineDeps } from './engine';
import type { WorkerRequest, WorkerResponse } from './protocol';

// Typed as a minimal worker scope: the app's tsconfig uses the DOM lib, not WebWorker.
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse, transfer: Transferable[]): void;
};

const deps: EngineDeps = {
  codec: createBrowserCodec,
  // pdf.js is loaded only when a PDF is converted
  renderPdf: async (...args) => (await import('./pdf-render')).renderPdf(...args),
  // the dictionary (about 0.5 MB) is loaded only when spelling is checked
  speller: async (dictionary) => (await import('../check-tools/speller')).loadSpeller(dictionary),
};

scope.onmessage = (e) => {
  void handleRequest(e.data, deps, (msg, transfer) => scope.postMessage(msg, transfer));
};
