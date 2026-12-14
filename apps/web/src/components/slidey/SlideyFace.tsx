'use client';

import { useEffect, useRef } from 'react';
import { pupilOffset } from './face';

const reducedMotion = (): boolean => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return true;
  }
};

/**
 * Slidey, the SlideDeck helper: the logo mark with two eyes and a smile. The eyes follow the
 * pointer a little and blink now and then; both stop under reduced motion. With `label` it is an
 * image with that name, without it is decorative (the button around it carries the name).
 */
export function SlideyFace({
  className = 'h-10 w-10',
  label,
  track = true,
}: {
  className?: string;
  label?: string;
  track?: boolean;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const pupils = useRef<SVGGElement>(null);

  useEffect(() => {
    if (!track || reducedMotion()) return;
    let raf = 0;
    let last: PointerEvent | null = null;
    const move = () => {
      raf = 0;
      const el = svg.current;
      if (!el || !last) return;
      const r = el.getBoundingClientRect();
      const { dx, dy } = pupilOffset(
        { x: r.left + r.width / 2, y: r.top + r.height / 2 },
        { x: last.clientX, y: last.clientY },
      );
      pupils.current?.setAttribute('transform', `translate(${dx} ${dy})`);
    };
    const onMove = (e: PointerEvent) => {
      last = e;
      if (!raf) raf = requestAnimationFrame(move);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(raf);
    };
  }, [track]);

  return (
    <svg
      ref={svg}
      viewBox="0 0 48 48"
      className={className}
      data-testid="slidey-face"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <rect
        x="9"
        y="6"
        width="32"
        height="21"
        rx="4.5"
        className="fill-brand"
        fillOpacity="0.35"
        transform="rotate(-10 25 16.5)"
      />
      <rect x="6" y="16" width="36" height="24" rx="4.5" className="fill-brand" />
      <g className="slidey-eyes">
        <ellipse cx="17.5" cy="25" rx="3.6" ry="4" fill="#fff" />
        <ellipse cx="30.5" cy="25" rx="3.6" ry="4" fill="#fff" />
        <g ref={pupils}>
          <circle cx="17.5" cy="25.4" r="1.9" fill="#1f2433" />
          <circle cx="30.5" cy="25.4" r="1.9" fill="#1f2433" />
        </g>
      </g>
      <path
        d="M19 33.2q5 3.6 10 0"
        fill="none"
        className="stroke-on-brand"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
