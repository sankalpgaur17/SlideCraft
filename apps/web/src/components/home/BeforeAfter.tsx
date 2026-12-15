'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import { Icon } from '@/components/Icon';
import { SHOWCASE } from '@/lib/showcase';
import type { ShowcasePair } from '@/lib/showcase';

/** One autoplay round (ms): the bad slide, the sweep that reveals the fixed one, the fixed one. */
export const TIMING = { before: 2500, sweep: 1200, after: 3000 } as const;

type Phase = 'before' | 'sweep' | 'after';

const clamp = (v: number) => Math.min(100, Math.max(0, v));
/** Keyboard steps of the divider (percent of the width). */
const STEP = 5;
const PAGE = 20;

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

/** Caption of a scenario: its own caption when the manifest has one, else the chip label. */
export const captionOf = (s: ShowcasePair & { caption?: string }): string => s.caption || s.label;

/** Where a pointer is across the picture, in percent. */
const at = (el: HTMLElement, clientX: number) => {
  const r = el.getBoundingClientRect();
  return r.width ? clamp(((clientX - r.left) / r.width) * 100) : 50;
};

const reducedMotion = (): boolean => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return true;
  }
};

/** Warms the browser cache for a scenario's two pictures. */
const preload = (s: ShowcasePair | undefined) => {
  if (!s) return;
  for (const src of [s.before, s.after]) {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
  }
};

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
 * The home hero's showcase: one large slide that plays by itself. The bad slide shows, a thin
 * terracotta scan line sweeps across and reveals the fixed slide, the fixed slide holds, then
 * the next scenario slides in, forever. It pauses while the pointer is over it, while anything
 * in the hero has focus, while it is off-screen and while the tab is hidden. Reduced motion: no
 * autoplay, the fixed slide shows and the dots (or arrow keys on them) switch scenarios. The
 * divider can also be dragged, or moved with the keyboard (`role="slider"`).
 */
export function BeforeAfter() {
  const count = Math.max(1, SHOWCASE.length);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('before');
  /** Set while the user drags or keys the divider: the shown split; autoplay stops. */
  const [manual, setManual] = useState<number | null>(null);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [visible, setVisible] = useState(true);
  const [still, setStill] = useState(false);
  const root = useRef<HTMLElement>(null);
  const dragging = useRef(false);
  const slide = SHOWCASE[index % count]!;

  // reduced motion: no autoplay, the fixed slide
  useEffect(() => {
    if (!reducedMotion()) return;
    setStill(true);
    setPhase('after');
  }, []);

  // pause off-screen, in a hidden tab, and while anything in the hero has focus
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const hero = el.closest('[data-testid="hero"]') ?? el;
    let onScreen = true;
    const update = () => setVisible(onScreen && document.visibilityState !== 'hidden');
    const io =
      'IntersectionObserver' in window
        ? new IntersectionObserver((e) => {
            onScreen = e.some((x) => x.isIntersecting);
            update();
          })
        : null;
    io?.observe(el);
    const onFocusIn = () => setFocus(true);
    const onFocusOut = (e: Event) => {
      if (!hero.contains((e as FocusEvent).relatedTarget as Node | null)) setFocus(false);
    };
    hero.addEventListener('focusin', onFocusIn);
    hero.addEventListener('focusout', onFocusOut);
    document.addEventListener('visibilitychange', update);
    return () => {
      io?.disconnect();
      hero.removeEventListener('focusin', onFocusIn);
      hero.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  const paused = still || hover || focus || !visible || manual !== null;

  // the autoplay loop: one timer per phase
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => {
      if (phase === 'before') setPhase('sweep');
      else if (phase === 'sweep') setPhase('after');
      else if (count > 1) {
        setIndex((i) => (i + 1) % count);
        setPhase('before');
      } else setPhase('before');
    }, TIMING[phase]);
    return () => clearTimeout(t);
  }, [paused, phase, count, index]);

  // fetch only the next scenario's pictures, once this one is under way
  useEffect(() => {
    if (phase !== 'before' && count > 1) preload(SHOWCASE[(index + 1) % count]);
  }, [phase, index, count]);

  const choose = (i: number) => {
    setIndex(((i % count) + count) % count);
    setManual(null);
    setPhase(still ? 'after' : 'before');
  };

  const onPointerDown = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setManual(at(e.currentTarget, e.clientX));
  }, []);
  const onPointerMove = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) setManual(at(e.currentTarget, e.clientX));
  }, []);
  const stop = useCallback(() => {
    dragging.current = false;
  }, []);

  // the fixed (after) picture shows to the left of `pos`
  const pos = manual ?? (phase === 'before' ? 0 : 100);
  const onSliderKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = keyStep(e.key, pos);
    if (next === null) return;
    e.preventDefault();
    setManual(next);
  };
  const onDotsKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const i = (index + d + count) % count;
    choose(i);
    e.currentTarget.querySelectorAll<HTMLButtonElement>('button')[i]?.focus();
  };

  const rounded = Math.round(pos);
  const sweeping = manual === null && phase === 'sweep';
  const fixed = pos >= 50;
  return (
    <figure
      ref={root}
      data-testid="before-after"
      data-index={index}
      data-phase={phase}
      data-paused={paused ? 'true' : 'false'}
      className="min-w-0"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(false)}
    >
      <div
        data-testid="ba-frame"
        data-sweeping={sweeping ? 'true' : undefined}
        data-manual={manual !== null ? 'true' : undefined}
        className="ba-frame relative touch-pan-y overflow-hidden rounded-[14px] border border-line-strong bg-white select-none"
        style={
          {
            aspectRatio: `${slide.width} / ${slide.height}`,
            '--pos': `${pos}%`,
            '--sweep': `${TIMING.sweep}ms`,
          } as CSSProperties
        }
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={stop}
        onPointerCancel={stop}
      >
        <div key={slide.id} className="ba-scene absolute inset-0" data-testid="ba-scene">
          <Picture slide={slide} side="before" eager={index === 0} />
          <div className="ba-after absolute inset-0" data-testid="ba-after">
            <Picture slide={slide} side="after" eager={index === 0} />
          </div>
        </div>
        <span
          data-testid="ba-state"
          className={`pointer-events-none absolute top-2.5 left-2.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-[0.08em] uppercase ${
            fixed ? 'bg-brand text-on-brand' : 'bg-ink/85 text-bg'
          }`}
        >
          {fixed ? 'After' : 'Before'}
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
          aria-valuetext={`${rounded}% fixed`}
          aria-orientation="horizontal"
          onKeyDown={onSliderKey}
        >
          <span className="ba-line absolute inset-y-0 left-[19px] w-0.5" aria-hidden="true" />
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
      <figcaption className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <Link
          href={`/tools/${slide.toolSlug}`}
          data-testid="ba-chip"
          className="group inline-flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-ink"
        >
          <Icon name="check" className="h-4 w-4 shrink-0 text-brand-text" strokeWidth={2.2} />
          <span className="font-semibold" data-testid="ba-caption">
            {captionOf(slide)}
          </span>
          <span className="text-muted group-hover:text-brand-text">
            with {slide.tool}
            <Icon name="arrow" className="ml-1 inline h-3.5 w-3.5 align-[-2px]" />
          </span>
        </Link>
        {count > 1 && (
          <ul
            aria-label="Examples"
            data-testid="ba-dots"
            className="flex items-center gap-1"
            onKeyDown={onDotsKey}
          >
            {SHOWCASE.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={i === index}
                  aria-label={`${captionOf(s)} (${s.tool})`}
                  onClick={() => choose(i)}
                  className="group flex h-6 items-center px-0.5"
                >
                  <span
                    className={`block h-1 overflow-hidden rounded-full ${
                      i === index ? 'w-7 bg-line-strong' : 'w-3 bg-line-strong group-hover:bg-muted'
                    }`}
                  >
                    {i === index && (
                      <span
                        key={index}
                        className="ba-progress block h-full bg-accent"
                        data-run={paused ? undefined : 'true'}
                        data-full={still ? 'true' : undefined}
                        style={
                          {
                            '--cycle': `${TIMING.before + TIMING.sweep + TIMING.after}ms`,
                          } as CSSProperties
                        }
                      />
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </figcaption>
    </figure>
  );
}
