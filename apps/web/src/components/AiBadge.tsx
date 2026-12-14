/** Small "AI" badge with a sparkle, on every tool that uses our AI. */
export function AiBadge({ className = '' }: { className?: string }) {
  return (
    <span
      data-testid="ai-badge"
      title="Uses AI"
      className={`inline-flex shrink-0 items-center gap-0.5 rounded border border-brand/40 bg-brand-soft px-1 py-px text-[11px] leading-4 font-semibold text-brand-text ${className}`}
    >
      <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" fill="currentColor" aria-hidden="true">
        <path d="M8 0l1.8 5.2L15 7l-5.2 1.8L8 14l-1.8-5.2L1 7l5.2-1.8z" />
      </svg>
      AI
    </span>
  );
}
