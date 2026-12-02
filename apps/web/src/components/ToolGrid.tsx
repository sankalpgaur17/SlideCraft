import Link from 'next/link';
import { TOOLS } from '@/lib/tools';

export function ToolGrid() {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="tool-grid">
      {TOOLS.map((t) => {
        const body = (
          <>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-ink">{t.name}</h3>
              {t.href ? (
                <span className="rounded-full bg-fixed-soft px-2.5 py-0.5 text-xs font-semibold text-fixed">
                  Free
                </span>
              ) : (
                <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-muted">
                  Coming soon
                </span>
              )}
            </div>
            <p className="mt-2 text-sm text-muted">{t.blurb}</p>
          </>
        );
        return (
          <li key={t.slug}>
            {t.href ? (
              <Link
                href={t.href}
                className="block h-full rounded-2xl border border-brand bg-surface p-5 transition-colors hover:bg-brand-soft"
              >
                {body}
              </Link>
            ) : (
              <div
                className="h-full rounded-2xl border border-line bg-surface p-5"
                aria-disabled="true"
              >
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
