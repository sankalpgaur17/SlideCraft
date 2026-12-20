/** Messages between `SlideRenderClient` and the slide-render worker. */
export interface RenderRequest {
  id: number;
  /** Identifies a deck; its bytes are sent once and kept in the worker. */
  deckKey: string;
  /** Present the first time a deck is sent (or after the worker forgot it). */
  bytes?: Uint8Array;
  /** 1-based slide. */
  slide: number;
  /** Pixels. */
  width: number;
  type: 'image/png' | 'image/jpeg';
}

export type RenderResponse =
  | { id: number; type: 'done'; blob: Blob; slideCount: number; notes: number }
  | {
      id: number;
      type: 'error';
      code: 'NO_DECK' | 'BAD_DECK' | 'NO_SLIDE' | 'FAILED';
      message: string;
    };
