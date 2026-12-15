'use client';

import Link from 'next/link';
import { useCallback, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import { Icon } from '@/components/Icon';
import { SHOWCASE } from '@/lib/showcase';
import type { ShowcasePair } from '@/lib/showcase';

const clamp = (v: number) => Math.min(100, Math.max(0, v));
/** Keyboard steps of the divider (percent of the width). */
const STEP = 5;
const PAGE = 20;

/** Where a pointer is across the picture, in percent. */
const at = (el: HTMLElement, clientX: number) => {
  const r = el.getBoundingClientRect();
  return r.width ? clamp(((clientX - r.left) / r.width) * 100) : 50;
};

/** The next divider position for a key, or null when the key is not ours. */
export function keyStep(key: string, pos: number): number | null {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return clamp(pos - STEP);
    case 'ArrowRight':
    case 'ArrowUp':
      return clamp(pos + STEP);
    case 'PageDown':
      return clamp(pos - PAGE);
    case 'PageUp':
      return clamp(pos + PAGE);
    case 'Home':
      return 0;
    case 'End':
      return 100;
    default:
      return null;
  }
}

function Picture({
  slide,
  side,
  eager,
}: {
  slide: ShowcasePair;
  side: 'before' | 'after';
  eager: boolean;
}) {
  const before = side === 'before';
  const w = before ? slide.beforeWidth : slide.width;
  const h = before ? slide.beforeHeight : slide.height;
  // a 4:3 "before" sits whole inside the 16:9 frame, on white
  const letterbox = w * slide.height !== h * slide.width;
  return (
    <img
      src={before ? slide.before : slide.after}
      alt={before ? `Slide before ${slide.tool}` : `Same slide after ${slide.tool}`}
      width={w}
      height={h}
      draggable={false}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : 'auto'}
      decoding="async"
      className={`absolute inset-0 h-full w-full bg-white select-none ${
        letterbox ? 'object-contain' : 'object-cover'
      }`}
    />
  );
}

/**
 * One large before/after slide with a draggable divider (pointer anywhere on the picture, or
 * the keyboard on the handle: arrows, Page Up/Down, Home/End), thumbnails to switch between the
 * showcase pairs and a chip that opens the tool used.
 */
export function BeforeAfter() {
  const [index, setIndex] = useState(0);
  const [pos, setPos] = useState(50);
  const [loaded, setLoaded] = useState<ReadonlySet<number>>(() => new Set([0]));
  const frame = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const slide = SHOWCASE[index]!;

  const choose = (i: number) => {
    setIndex(i);
    setPos(50);
    setLoaded((s) => (s.has(i) ? s : new Set(s).add(i)));
  };

  const onPointerDown = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setPos(at(e.currentTarget, e.clientX));
  }, []);
  const onPointerMove = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) setPos(at(e.currentTarget, e.clientX));
  }, []);
  const stop = useCallback(() => {
    dragging.current = false;
  }, []);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = keyStep(e.key, pos);
    if (next === null) return;
    e.preventDefault();
    setPos(next);
  };

  const rounded = Math.round(pos);
  return (
    <figure data-testid="before-after" className="min-w-0">
      <div
        ref={frame}
        data-testid="ba-frame"
        className="relative touch-pan-y overflow-hidden rounded-[14px] border border-line-strong bg-white select-none"
        style={
          { aspectRatio: `${slide.width} / ${slide.height}`, '--pos': `${pos}%` } as CSSProperties
        }
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={stop}
        onPointerCancel={stop}
      >
        {SHOWCASE.map((s, i) =>
          loaded.has(i) ? (
            <div key={s.id} className={i === index ? '' : 'hidden'} aria-hidden={i !== index}>
              <Picture slide={s} side="after" eager={i === 0} />
              <div className="ba-before absolute inset-0">
                <Picture slide={s} side="before" eager={i === 0} />
              </div>
            </div>
          ) : null,
        )}
        <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-ink/85 px-2 py-0.5 text-[11px] font-semibold tracking-[0.08em] text-bg uppercase">
          Before
        </span>
        <span className="pointer-events-none absolute top-2.5 right-2.5 rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold tracking-[0.08em] text-on-brand uppercase">
          After
        </span>
        <div
          className="ba-handle absolute inset-y-0 -ml-5 w-10 cursor-ew-resize"
          role="slider"
          tabIndex={0}
          data-testid="ba-slider"
          aria-label={`Before and after: ${slide.tool}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={rounded}
          aria-valuetext={`${rounded}% before, ${100 - rounded}% after`}
          aria-orientation="horizontal"
          onKeyDown={onKeyDown}
        >
          <span className="absolute inset-y-0 left-[19px] w-0.5 bg-white" aria-hidden="true" />
          <span
            aria-hidden="true"
            className="ba-knob absolute top-1/2 left-0 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong bg-surface text-ink"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 7l-5 5 5 5M15 7l5 5-5 5" />
            </svg>
          </span>
        </div>
      </div>
      <figcaption className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/tools/${slide.toolSlug}`}
          data-testid="ba-chip"
          className="inline-flex items-center gap-1.5 rounded-full border border-line-strong px-3 py-1 text-sm text-ink transition-colors hover:border-accent hover:text-brand-text"
        >
          <Icon name="check" className="h-3.5 w-3.5 text-brand-text" strokeWidth={2.4} />
          <span className="font-semibold">{slide.label}</span>
          <span className="text-muted">with {slide.tool}</span>
          <Icon name="arrow" className="h-3.5 w-3.5" />
        </Link>
        <span className="text-xs text-muted">Drag the divider</span>
      </figcaption>
      <ul
        aria-label="More examples"
        data-testid="ba-thumbs"
        className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-8"
      >
        {SHOWCASE.map((s, i) => (
          <li key={s.id}>
            <button
              type="button"
              aria-pressed={i === index}
              aria-label={`${s.label} (${s.tool})`}
              onClick={() => choose(i)}
              className={`block w-full overflow-hidden rounded-md border-2 transition-colors ${
                i === index ? 'border-accent' : 'border-transparent hover:border-line-strong'
              }`}
            >
              <img
                src={s.after}
                alt=""
                width={s.width}
                height={s.height}
                loading="lazy"
                decoding="async"
                className="block aspect-video w-full bg-white object-cover"
              />
            </button>
          </li>
        ))}
      </ul>
    </figure>
  );
}
