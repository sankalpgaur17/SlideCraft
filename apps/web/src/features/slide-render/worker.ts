import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Deck } from '@slidecraft/pptx-core';
import { renderSlideToBlob } from '@slidecraft/render';
import { createRenderEngine } from './engine';
import type { RenderRequest, RenderResponse } from './protocol';

// Typed as a minimal worker scope: the app's tsconfig uses the DOM lib, not WebWorker.
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<RenderRequest>) => void) | null;
  postMessage(message: RenderResponse): void;
};

interface Held {
  deck: Deck;
  slideCount: number;
}

const handle = createRenderEngine<Held>({
  load(bytes) {
    const deck = loadDeck(openPackage(bytes));
    return { deck, slideCount: deck.slides.length };
  },
  async render(held, slide, width, type) {
    const { blob, scene } = await renderSlideToBlob(held.deck, slide, { width, type });
    return { blob, notes: scene.notes.length };
  },
});

scope.onmessage = (e) => {
  void handle(e.data).then((r) => scope.postMessage(r));
};
