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
  // the picture of a slide for the AI's last look (only when an AI check runs)
  renderSlide: async (bytes, slide) => {
    const { loadDeck, openPackage } = await import('@slidecraft/pptx-core');
    const { renderSlideToBlob } = await import('@slidecraft/render');
    const deck = loadDeck(openPackage(bytes));
    const { blob } = await renderSlideToBlob(deck, slide, {
      width: 1024,
      type: 'image/jpeg',
      quality: 0.8,
    });
    const data = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < data.length; i += 0x8000)
      bin += String.fromCharCode(...data.subarray(i, i + 0x8000));
    return { mediaType: 'image/jpeg', dataBase64: btoa(bin) };
  },
  speller: async (dictionary) => (await import('../check-tools/speller')).loadSpeller(dictionary),
};

scope.onmessage = (e) => {
  void handleRequest(e.data, deps, (msg, transfer) => scope.postMessage(msg, transfer));
};
