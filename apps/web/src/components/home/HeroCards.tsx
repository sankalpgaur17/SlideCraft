'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, FocusEvent } from 'react';
import { Icon } from '@/components/Icon';
import { SHOWCASE } from '@/lib/showcase';
import type { ShowcasePair } from '@/lib/showcase';

/**
 * Where each card floats around the hero from 1280 px (left edge as a length, top as a share
 * of the hero), its tilt, drift loop and parallax depth. Below 1280 px the first three sit in a
 * row under the drop zone and the rest are hidden.
 */
const PLACES = [
  { x: '0px', y: '2%', tilt: -6, dur: 7, delay: 0, depth: 1.2 },
  { x: 'calc(100% - 160px)', y: '1%', tilt: 5, dur: 7.6, delay: -2.1, depth: 0.8 },
  { x: '22px', y: '27%', tilt: 4, dur: 6.4, delay: -3.4, depth: 0.7 },
  { x: 'calc(100% - 182px)', y: '28%', tilt: -4, dur: 8, delay: -1.2, depth: 1.3 },
  { x: '0px', y: '53%', tilt: -3, dur: 7.3, delay: -4.6, depth: 1 },
  { x: 'calc(100% - 160px)', y: '54%', tilt: 6, dur: 6.8, delay: -0.6, depth: 0.9 },
  { x: '26px', y: '79%', tilt: 5, dur: 7.8, delay: -2.8, depth: 1.1 },
  { x: 'calc(100% - 186px)', y: '80%', tilt: -5, dur: 6.6, delay: -5.2, depth: 0.75 },
] as const;

/** The first pairs of the showcase loop, one per place. */
export const HERO_CARDS = SHOWCASE.slice(0, PLACES.length);

function HeroCard({ slide, index }: { slide: ShowcasePair; index: number }) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [tapped, setTapped] = useState(false);
  const touch = useRef(false);
  const flipped = hover || focus || tapped;
  const place = PLACES[index % PLACES.length]!;
  const eager = index < 2;
  const style = {
    '--x': place.x,
    '--y': place.y,
    '--tilt': `${place.tilt}deg`,
    '--dur': `${place.dur}s`,
    '--delay': `${place.delay}s`,
    '--depth': place.depth,
  } as CSSProperties;
  const img = (src: string, alt: string, w: number, h: number) => (
    <img
      src={src}
      alt={alt}
      width={w}
      height={h}
      // a 4:3 "before" sits whole inside the 16:9 card, on the card's surface
      className={w * slide.height !== h * slide.width ? 'bg-white !object-contain' : undefined}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : 'low'}
      decoding="async"
    />
  );
  const onBlur = (e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocus(false);
  };
  return (
    <li
      className={`hero-card pointer-events-auto w-[30%] max-w-[190px] min-w-0 xl:absolute xl:top-(--y) xl:left-(--x) xl:w-[160px] ${
        index >= 3 ? 'hidden xl:block' : ''
      }`}
      style={style}
      data-testid="hero-card-item"
    >
      <div className="hero-card-move">
        <div className="hero-card-drift">
          <figure
            tabIndex={0}
            data-testid="hero-card"
            data-flipped={flipped ? 'true' : 'false'}
            aria-label={`${slide.tool}: a slide before and after. ${slide.label}.`}
            className="card-flip"
            onPointerDown={(e) => (touch.current = e.pointerType !== 'mouse')}
            onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(true)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(false)}
            onFocus={() => setFocus(true)}
            onBlur={onBlur}
            onClick={(e) => {
              if (!touch.current || (e.target as HTMLElement).closest('a')) return;
              setTapped((t) => !t);
            }}
          >
            <div
              className="card-flip-inner"
              style={{ aspectRatio: `${slide.width} / ${slide.height}` }}
            >
              <div className="card-face card-front">
                {img(
                  slide.before,
                  `Slide before ${slide.tool}`,
                  slide.beforeWidth,
                  slide.beforeHeight,
                )}
                <span className="absolute top-1 left-1 rounded-full bg-surface/90 px-1.5 py-px text-[9px] font-semibold text-muted shadow-sm sm:top-1.5 sm:left-1.5 sm:px-2 sm:py-0.5 sm:text-[11px]">
                  Before
                </span>
              </div>
              <div className="card-face card-back" aria-hidden={!flipped}>
                {img(slide.after, `Same slide after ${slide.tool}`, slide.width, slide.height)}
                <Link
                  href={`/tools/${slide.toolSlug}`}
                  tabIndex={flipped ? 0 : -1}
                  data-testid="hero-card-chip"
                  aria-label={`${slide.label}: open ${slide.tool}`}
                  className="absolute bottom-1.5 left-1.5 inline-flex max-w-[calc(100%-12px)] items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap text-on-brand shadow-md hover:bg-brand-hover sm:text-[11px]"
                >
                  <Icon name="check" className="h-3 w-3 shrink-0" strokeWidth={2.4} />
                  <span className="truncate">{slide.label}</span>
                </Link>
              </div>
            </div>
          </figure>
        </div>
      </div>
    </li>
  );
}

/**
 * Original slide cards floating around the home hero: they drift slowly, follow the pointer a
 * little (large screens with a mouse), and turn from before to after on hover, focus or tap,
 * with a chip that opens the tool. Reduced motion: still cards, the after side shows without
 * turning.
 */
export function HeroCards() {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const ul = list.current;
    const stage = ul?.parentElement;
    if (!ul || !stage) return;
    const mq = window.matchMedia('(min-width: 1280px) and (prefers-reduced-motion: no-preference)');
    let frame = 0;
    const set = (x: number, y: number) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        ul.style.setProperty('--px', x.toFixed(2));
        ul.style.setProperty('--py', y.toFixed(2));
      });
    };
    const onMove = (e: PointerEvent) => {
      if (!mq.matches || e.pointerType !== 'mouse') return;
      const r = stage.getBoundingClientRect();
      set(
        ((e.clientX - r.left) / r.width - 0.5) * -14,
        ((e.clientY - r.top) / r.height - 0.5) * -10,
      );
    };
    const onLeave = () => set(0, 0);
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(frame);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerleave', onLeave);
    };
  }, []);
  return (
    <ul
      ref={list}
      aria-label="Before and after examples"
      data-testid="hero-cards"
      className="pointer-events-none relative z-0 mx-auto mt-10 flex max-w-[640px] justify-center gap-3 sm:gap-5 xl:absolute xl:inset-0 xl:mt-0 xl:block xl:max-w-none"
    >
      {HERO_CARDS.map((s, i) => (
        <HeroCard key={s.id} slide={s} index={i} />
      ))}
    </ul>
  );
}
