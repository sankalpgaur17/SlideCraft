'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useId } from 'react';
import { TOOLS_BY_CATEGORY, toolHref } from '@/lib/tools';
import { PlanChip } from './PlanChip';

/**
 * Tool categories with their tools, for the sidebar and the mobile drawer. Live tools are
 * links (the current page marked with `aria-current` and a terracotta bar); the rest are plain
 * text with "Soon". Every paid tool carries its plan next to its name ("Premium" or "Max"); a
 * category whose tools are all free is marked "Free".
 */
export function ToolNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  // the sidebar and the drawer can both be in the page: keep their ids distinct
  const uid = useId();
  return (
    <nav aria-label="Tools" data-testid="tool-nav" className="flex flex-col gap-5">
      {TOOLS_BY_CATEGORY.map((c) => {
        const headingId = `${uid}-${c.id}`;
        return (
          <div key={c.id} data-category={c.id}>
            <h2
              id={headingId}
              className="flex items-baseline justify-between gap-2 px-3 text-[11px] font-semibold tracking-[0.14em] text-muted uppercase"
            >
              {c.label}
              {c.tools.every((t) => t.plan === 'free') && (
                <span className="font-medium tracking-[0.08em] text-brand-text">Free</span>
              )}
            </h2>
            <ul aria-labelledby={headingId} className="mt-1 flex flex-col">
              {c.tools.map((tool) => {
                if (!tool.live)
                  return (
                    <li
                      key={tool.slug}
                      className="flex items-baseline justify-between gap-2 px-3 py-1 text-sm text-muted"
                    >
                      <span>{tool.name}</span>
                      <span className="flex shrink-0 items-center gap-1.5 text-xs">
                        <PlanChip plan={tool.plan} />
                        <span>Soon</span>
                      </span>
                    </li>
                  );
                const href = toolHref(tool);
                const active = pathname === href;
                return (
                  <li key={tool.slug}>
                    <Link
                      href={href}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => onNavigate?.()}
                      className={`relative flex items-center justify-between gap-2 rounded-md px-3 py-1 text-sm transition-colors ${
                        active
                          ? 'font-semibold text-brand-text before:absolute before:inset-y-1 before:left-0 before:w-[3px] before:rounded-full before:bg-accent'
                          : 'text-ink/85 hover:bg-surface-2 hover:text-ink'
                      }`}
                    >
                      <span>{tool.name}</span>
                      <PlanChip plan={tool.plan} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
