import type { RenderRequest, RenderResponse } from './protocol';

export interface RenderWorkerLike {
  postMessage(message: RenderRequest, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent<RenderResponse>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  terminate(): void;
}

export interface DeckSource {
  /** Stable id of these bytes (e.g. "before" / "after" plus a version). */
  key: string;
  bytes: Uint8Array;
}

export interface SlideImage {
  blob: Blob;
  slideCount: number;
  /** Things drawn approximately or skipped (see the renderer's notes). */
  notes: number;
}

/** Slide images take long only for huge pictures; give up after this. */
export const RENDER_TIMEOUT_MS = 30_000;

/**
 * Renders slides off the main thread. Each deck's bytes are copied and sent once; the worker
 * keeps the last two decks, and a deck it forgot is sent again. Requests run in order.
 */
export class SlideRenderClient {
  private nextId = 1;
  private worker: RenderWorkerLike | null = null;
  private readonly sent = new Set<string>();
  private readonly pending = new Map<
    number,
    { resolve: (r: RenderResponse) => void; timer: ReturnType<typeof setTimeout> }
  >();

  constructor(
    private readonly createWorker: () => RenderWorkerLike,
    private readonly timeoutMs = RENDER_TIMEOUT_MS,
  ) {}

  private ensure(): RenderWorkerLike {
    if (this.worker) return this.worker;
    const w = this.createWorker();
    w.onmessage = (e) => {
      const p = this.pending.get(e.data.id);
      if (!p) return;
      clearTimeout(p.timer);
      this.pending.delete(e.data.id);
      p.resolve(e.data);
    };
    w.onerror = (e) => this.reset(e.message || 'The renderer stopped');
    this.worker = w;
    return w;
  }

  private reset(message: string): void {
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.resolve({ id, type: 'error', code: 'FAILED', message });
    }
    this.pending.clear();
    this.sent.clear();
    this.worker?.terminate();
    this.worker = null;
  }

  private send(
    deck: DeckSource,
    slide: number,
    width: number,
    type: RenderRequest['type'],
    withBytes: boolean,
  ) {
    const w = this.ensure();
    const id = this.nextId++;
    const req: RenderRequest = { id, deckKey: deck.key, slide, width, type };
    const transfer: Transferable[] = [];
    if (withBytes) {
      const copy = deck.bytes.slice();
      req.bytes = copy;
      transfer.push(copy.buffer);
      this.sent.add(deck.key);
    }
    return new Promise<RenderResponse>((resolve) => {
      const timer = setTimeout(() => this.reset('The slide took too long to draw'), this.timeoutMs);
      this.pending.set(id, { resolve, timer });
      w.postMessage(req, transfer);
    });
  }

  async render(
    deck: DeckSource,
    slide: number,
    width = 900,
    type: RenderRequest['type'] = 'image/png',
  ): Promise<SlideImage> {
    let r = await this.send(deck, slide, width, type, !this.sent.has(deck.key));
    if (r.type === 'error' && r.code === 'NO_DECK')
      r = await this.send(deck, slide, width, type, true);
    if (r.type === 'error') {
      if (r.code === 'BAD_DECK') this.sent.delete(deck.key);
      throw new Error(r.message);
    }
    return { blob: r.blob, slideCount: r.slideCount, notes: r.notes };
  }

  terminate(): void {
    this.reset('Cancelled');
  }
}

let shared: SlideRenderClient | null = null;

/** One renderer worker for the page, started on first use. */
export function slideRenderClient(): SlideRenderClient {
  shared ??= new SlideRenderClient(
    () =>
      new Worker(new URL('./worker.ts', import.meta.url), {
        type: 'module',
      }) as unknown as RenderWorkerLike,
  );
  return shared;
}
