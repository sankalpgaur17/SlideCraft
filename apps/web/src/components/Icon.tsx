import type { ReactNode } from 'react';

/** One icon style for the whole site: 24 px line icons, round caps, drawn in currentColor. */
const PATHS = {
  wand: <path d="M4 20 15 9m2-5v2m0 4v2m-4-4h2m4 0h2M14 10l-1-1" />,
  sparkle: (
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />
  ),
  translate: <path d="M4 5h9M8.5 3v2m3 0c-1 4-4 7-7 8m2-4c1 2 3 3.5 5 4M13 21l4-9 4 9m-6.5-3h5" />,
  files: (
    <path d="M8 3h7l4 4v11a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm7 0v4h4M4 7v13a1 1 0 0 0 1 1h10" />
  ),
  upload: <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />,
  sliders: <path d="M4 7h9m4 0h3M4 17h3m4 0h9M15 5v4M9 15v4" />,
  download: <path d="M12 4v12M7 11l5 5 5-5M4 20h16" />,
  shield: <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  search: <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4" />,
  mail: <path d="M4 6h16v12H4zm0 0 8 7 8-7" />,
  chat: <path d="M5 5h14v10H9l-4 4z" />,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  key: <path d="M15 4a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11.5 12.5 4 20m3-3 2 2m-4 0 2 2" />,
  compass: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm3.5 5.5-2 5-5 2 2-5z" />,
  layers: <path d="M12 3 3 8l9 5 9-5zM3 13l9 5 9-5" />,
  lock: <path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  className = 'h-5 w-5',
  strokeWidth = 1.8,
}: {
  name: IconName;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
