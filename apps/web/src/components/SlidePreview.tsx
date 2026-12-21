'use client';

import { useEffect, useRef, useState } from 'react';
import type { DeckSource } from '@/features/slide-render/client';
import { useSlideImage } from '@/features/slide-render/use-slide-image';

/** True once the element has come near the viewport (then stays true). */
function useNearViewport<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: '200px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  return [ref, near];
}

/** Box with the slide's shape while its picture draws. */
function Frame({
  children,
  aspect,
  busy,
}: {
  children?: React.ReactNode;
  aspect: number;
  busy: boolean;
}) {
  return (
    <div
      className="relative w-full overflow-hidden rounded-md border border-line bg-surface-2"
      style={{ aspectRatio: String(aspect) }}
      aria-busy={busy}
    >
      {children}
    </div>
  );
}

export interface SlidePreviewProps {
  deck: DeckSource | null;
  /** 1-based slide. */
  slide: number;
  /** Width of the drawn picture in pixels (default 900). */
  width?: number;
  /** Width / height of the slide while it loads (default 16:9). */
  aspect?: number;
  alt?: string;
}

/**
 * One slide of a deck, drawn in the browser by our renderer (in a worker, only once the preview
 * is near the screen). An approximation of PowerPoint, not a pixel-exact copy.
 */
export function SlidePreview({
  deck,
  slide,
  width = 900,
  aspect = 16 / 9,
  alt,
}: SlidePreviewProps) {
  const [ref, near] = useNearViewport<HTMLDivElement>();
  const img = useSlideImage(deck, slide, width, near);
  return (
    <div ref={ref}>
      <Frame aspect={aspect} busy={img.loading}>
        {img.url ? (
          <img src={img.url} alt={alt ?? `Slide ${slide}`} className="block h-full w-full" />
        ) : (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-muted">
            {img.error ? 'This slide could not be drawn' : 'Drawing slide...'}
          </p>
        )}
      </Frame>
    </div>
  );
}

/** Clamps a slider value to 0 to 100. */
export const clampSplit = (v: number): number =>
  Math.min(100, Math.max(0, Number.isFinite(v) ? v : 50));

export interface BeforeAfterSlideProps {
  before: DeckSource | null;
  after: DeckSource | null;
  slide: number;
  width?: number;
  aspect?: number;
}

/**
 * The same slide before and after a fix: drag the slider (or use the arrow keys) to wipe
 * between them, or press the buttons to show one side.
 */
export function BeforeAfterSlide({
  before,
  after,
  slide,
  width = 900,
  aspect = 16 / 9,
}: BeforeAfterSlideProps) {
  const [ref, near] = useNearViewport<HTMLDivElement>();
  const a = useSlideImage(before, slide, width, near);
  const b = useSlideImage(after, slide, width, near);
  const [split, setSplit] = useState(50);
  const busy = a.loading || b.loading;
  const failed = a.error || b.error;
  return (
    <div ref={ref} className="space-y-2">
      <Frame aspect={aspect} busy={busy}>
        {a.url && b.url ? (
          <>
            <img
              src={b.url}
              alt={`Slide ${slide} after`}
              className="absolute inset-0 h-full w-full"
            />
            <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
              <img src={a.url} alt={`Slide ${slide} before`} className="h-full w-full" />
            </div>
            <div
              aria-hidden="true"
              className="absolute inset-y-0 w-0.5 bg-brand"
              style={{ left: `calc(${split}% - 1px)` }}
            />
          </>
        ) : (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-muted">
            {failed ? 'This slide could not be drawn' : 'Drawing before and after...'}
          </p>
        )}
      </Frame>
      <div className="flex items-center gap-3 text-sm">
        <button type="button" className="btn-quiet" onClick={() => setSplit(100)}>
          Before
        </button>
        <input
          type="range"
          min={0}
          max={100}
          value={split}
          onChange={(e) => setSplit(clampSplit(Number(e.target.value)))}
          aria-label="Wipe between before and after"
          className="flex-1 accent-brand"
        />
        <button type="button" className="btn-quiet" onClick={() => setSplit(0)}>
          After
        </button>
      </div>
    </div>
  );
}
