import type { Metadata } from 'next';
import Link from 'next/link';
import { AiBadge } from '@/components/AiBadge';
import { PlanChip } from '@/components/PlanChip';
import { pageMetadata, pageTitle } from '@/lib/seo';
import { PageHeader } from '@/components/PageHeader';
import { isAiTool, LIVE_TOOLS, TOOL_GROUPS, toolHref } from '@/lib/tools';

export const metadata: Metadata = pageMetadata({
  title: pageTitle('All tools'),
  description:
    'Every SlideDeck tool: AI writing and translation, one-click fixes for fonts, colours and layout, and free file tools to compress, merge, split and convert PowerPoint decks.',
  path: '/tools',
});

/** Every tool on one page, as a plain list grouped Fix / AI / Files, each with its plan. */
export default function ToolsPage() {
  return (
    <>
      <PageHeader
        eyebrow={`${LIVE_TOOLS.length} tools live`}
        title="All tools"
        lead="Fix, write with AI, or clean and convert."
      />
      <nav aria-label="Tool groups" className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {TOOL_GROUPS.map((g) => (
          <a key={g.id} href={`#${g.id}`} className="text-link">
            {g.label}
          </a>
        ))}
      </nav>
      {TOOL_GROUPS.map((g) => (
        <section
          key={g.id}
          id={g.id}
          aria-labelledby={`group-${g.id}`}
          data-testid={`group-${g.id}`}
          className="reveal mt-14 scroll-mt-20 sm:mt-20"
        >
          <h2 id={`group-${g.id}`} className="section-title flex items-center gap-3">
            {g.label}
            {g.id === 'ai' && <AiBadge />}
          </h2>
          <ul className="mt-6 grid gap-x-10 border-b border-line sm:grid-cols-2">
            {g.tools.map((tool) => {
              const body = (
                <>
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold text-ink group-hover:text-brand-text">
                      {tool.name}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {isAiTool(tool) && <AiBadge />}
                      {!tool.live ? (
                        <>
                          <PlanChip plan={tool.plan} />
                          <span className="text-xs text-muted">Soon</span>
                        </>
                      ) : tool.plan === 'free' ? (
                        <span className="text-[10.5px] font-semibold tracking-[0.06em] text-muted uppercase">
                          Free
                        </span>
                      ) : (
                        <PlanChip plan={tool.plan} />
                      )}
                    </span>
                  </span>
                  <span className="mt-1 block text-sm text-muted">{tool.blurb}</span>
                </>
              );
              return (
                <li key={tool.slug} data-testid="tool-card" className="border-t border-line">
                  {tool.live ? (
                    <Link href={toolHref(tool)} className="group block h-full py-4">
                      {body}
                    </Link>
                  ) : (
                    <div className="block h-full py-4 [&_.font-semibold]:text-muted">{body}</div>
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
