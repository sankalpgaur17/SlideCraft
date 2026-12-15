/** The hand-drawn highlighter stroke behind key words of a title (draws in once; still under reduced motion). */
export function Marker({ children, testId }: { children: string; testId?: string }) {
  return (
    <span className="marker" data-testid={testId}>
      <svg viewBox="0 0 200 30" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path
          d="M3 19 C 46 12, 118 24, 197 14"
          pathLength={1}
          fill="none"
          strokeWidth="22"
          strokeLinecap="round"
        />
      </svg>
      {children}
    </span>
  );
}
