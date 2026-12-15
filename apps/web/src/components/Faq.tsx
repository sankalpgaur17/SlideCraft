/** Questions as an accordion (`<details>`): closed by default, keyboard and no-JS friendly. */
export function Faq({
  items,
  testId,
}: {
  items: readonly { q: string; a: string }[];
  testId?: string;
}) {
  return (
    <div className="mt-6 divide-y divide-line border-y border-line" data-testid={testId}>
      {items.map((f) => (
        <details key={f.q} className="group py-5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium text-ink hover:text-brand-text [&::-webkit-details-marker]:hidden">
            {f.q}
            <svg
              viewBox="0 0 20 20"
              className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <p className="mt-2 max-w-[70ch] text-muted">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
