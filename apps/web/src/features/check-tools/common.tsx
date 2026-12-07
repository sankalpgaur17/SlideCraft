'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { LIVE_TOOLS, toolHref } from '@/lib/tools';

const live = new Map(LIVE_TOOLS.map((t) => [t.slug, t]));

/** "Fix with <tool>" link, only for tools that are live. */
export function FixLink({ slug }: { slug: string | undefined }) {
  const tool = slug ? live.get(slug) : undefined;
  if (!tool) return null;
  return (
    <Link
      href={toolHref(tool)}
      className="shrink-0 text-sm font-medium text-brand-text underline-offset-2 hover:underline"
    >
      Fix with {tool.name}
    </Link>
  );
}

/** One finding: where, what, and an action (link or buttons). */
export function IssueLine({
  slide,
  text,
  detail,
  fix,
  testId,
}: {
  slide: number;
  text: string;
  detail: string;
  fix?: ReactNode;
  testId?: string;
}) {
  return (
    <li
      className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:gap-3"
      data-testid={testId}
    >
      <span className="min-w-0 flex-1 text-sm">
        <span className="text-muted">{slide > 0 ? `Slide ${slide}` : 'Whole deck'} · </span>
        {text ? <span className="font-medium break-words text-ink">“{text}” - </span> : null}
        <span className="break-words text-ink">{detail}</span>
      </span>
      {fix}
    </li>
  );
}
