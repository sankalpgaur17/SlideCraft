import type { Metadata } from 'next';
import Link from 'next/link';
import { AiBadge } from '@/components/AiBadge';
import { PlanChip } from '@/components/PlanChip';
import { pageMetadata, pageTitle } from '@/lib/seo';
import { isAiTool, TOOL_GROUPS, toolHref } from '@/lib/tools';

export const metadata: Metadata = pageMetadata({
  title: pageTitle('All tools'),
  description:
    'Every SlideDeck tool: AI writing and translation, one-click fixes for fonts, colours and layout, and free file tools to compress, merge, split and convert PowerPoint decks.',
  path: '/tools',
});

/** Every tool on one page, as a grid grouped Fix / AI / Files, each with its plan. */
export default function ToolsPage() {
  return (
    <>
      <h1 className="text-[28px] leading-tight font-bold tracking-tight text-ink sm:text-[32px]">
        All tools
      </h1>
      <p className="mt-2 text-muted">Fix, write with AI, or clean and convert.</p>
      {TOOL_GROUPS.map((g) => (
        <section
          key={g.id}
          id={g.id}
          aria-labelledby={`group-${g.id}`}
          data-testid={`group-${g.id}`}
          className="mt-10 scroll-mt-20"
        >
          <h2
            id={`group-${g.id}`}
            className="flex items-center gap-2 text-xl font-semibold tracking-tight text-ink"
          >
            {g.label}
            {g.id === 'ai' && <AiBadge />}
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {g.tools.map((tool) => {
              const body = (
                <>
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-ink">{tool.name}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {isAiTool(tool) && <AiBadge />}
                      {!tool.live ? (
                        <span className="text-xs text-muted">Soon</span>
                      ) : tool.plan === 'free' ? (
                        <span className="text-[11px] font-semibold text-fixed">Free</span>
                      ) : (
                        <PlanChip plan={tool.plan} />
                      )}
                    </span>
                  </span>
                  <span className="mt-1 block text-sm text-muted">{tool.blurb}</span>
                </>
              );
              return (
                <li key={tool.slug} data-testid="tool-card">
                  {tool.live ? (
                    <Link
                      href={toolHref(tool)}
                      className="tilt block h-full rounded-xl border border-line bg-surface p-4 hover:border-brand"
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className="block h-full rounded-xl border border-dashed border-line p-4 opacity-70">
                      {body}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
