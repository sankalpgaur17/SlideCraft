import type { RenderRequest, RenderResponse } from './protocol';

export interface LoadedDeck {
  slideCount: number;
}

export interface RenderDeps<D extends LoadedDeck> {
  load(bytes: Uint8Array): D;
  render(
    deck: D,
    slide: number,
    width: number,
    type: RenderRequest['type'],
  ): Promise<{ blob: Blob; notes: number }>;
}

/** Decks kept in the worker (the before and after of one view). */
export const KEEP_DECKS = 2;

/**
 * The worker's logic, kept apart from the worker scope so it can be tested: decks are loaded
 * once per key and the last `KEEP_DECKS` are kept; every failure becomes an error reply.
 */
export function createRenderEngine<D extends LoadedDeck>(deps: RenderDeps<D>) {
  const decks = new Map<string, D>();
  return async function handle(req: RenderRequest): Promise<RenderResponse> {
    let deck = decks.get(req.deckKey);
    if (req.bytes) {
      try {
        deck = deps.load(req.bytes);
      } catch (e) {
        return {
          id: req.id,
          type: 'error',
          code: 'BAD_DECK',
          message: e instanceof Error ? e.message : String(e),
        };
      }
      decks.delete(req.deckKey);
      decks.set(req.deckKey, deck);
      while (decks.size > KEEP_DECKS) decks.delete(decks.keys().next().value!);
    }
    if (!deck) return { id: req.id, type: 'error', code: 'NO_DECK', message: 'Deck not loaded' };
    if (req.slide < 1 || req.slide > deck.slideCount)
      return { id: req.id, type: 'error', code: 'NO_SLIDE', message: `No slide ${req.slide}` };
    try {
      const { blob, notes } = await deps.render(deck, req.slide, req.width, req.type);
      return { id: req.id, type: 'done', blob, slideCount: deck.slideCount, notes };
    } catch (e) {
      return {
        id: req.id,
        type: 'error',
        code: 'FAILED',
        message: e instanceof Error ? e.message : String(e),
      };
    }
  };
}
