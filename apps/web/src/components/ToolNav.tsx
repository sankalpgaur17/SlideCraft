'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useId } from 'react';
import { isAiTool, TOOLS_BY_CATEGORY, toolHref } from '@/lib/tools';
import { PlanChip } from './PlanChip';
import { AiBadge } from './AiBadge';

/**
 * Tool categories with their tools, for the sidebar and the mobile drawer. Live tools are
 * links (the current page marked with `aria-current`); the rest are plain text with "Soon".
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
              className="px-3 text-xs font-semibold tracking-wide text-muted uppercase"
            >
              {c.label}
            </h2>
            <ul aria-labelledby={headingId} className="mt-1.5 flex flex-col">
              {c.tools.map((tool) => {
                if (!tool.live)
                  return (
                    <li
                      key={tool.slug}
                      className="flex items-baseline justify-between gap-2 px-3 py-1.5 text-sm text-muted"
                    >
                      <span>{tool.name}</span>
                      <span className="shrink-0 text-xs">Soon</span>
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
                      className={`relative flex items-baseline justify-between gap-2 rounded-lg px-3 py-1.5 text-sm transition-colors ${
                        active
                          ? 'bg-brand-soft font-medium text-ink before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:rounded-full before:bg-brand'
                          : 'text-ink hover:bg-surface-2'
                      }`}
                    >
                      <span>{tool.name}</span>
                      <span className="flex shrink-0 items-center gap-1">
                        {isAiTool(tool) && <AiBadge />}
                        <PlanChip plan={tool.plan} />
                      </span>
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
