import type { Metadata } from 'next';
import Link from 'next/link';
import { AiBadge } from '@/components/AiBadge';
import { PlanChip } from '@/components/PlanChip';
import { pageMetadata, pageTitle } from '@/lib/seo';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/Icon';
import { PageHeader } from '@/components/PageHeader';
import { isAiTool, LIVE_TOOLS, TOOL_GROUPS, toolHref } from '@/lib/tools';

const GROUP_ICON: Record<(typeof TOOL_GROUPS)[number]['id'], IconName> = {
  fix: 'wand',
  ai: 'sparkle',
  files: 'files',
};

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
      <PageHeader
        eyebrow={
          <>
            <Icon name="layers" className="h-4 w-4 text-brand-text" />
            {LIVE_TOOLS.length} tools live
          </>
        }
        title="All tools"
        lead="Fix, write with AI, or clean and convert."
      />
      <nav aria-label="Tool groups" className="mt-6 flex flex-wrap gap-2">
        {TOOL_GROUPS.map((g) => (
          <a
            key={g.id}
            href={`#${g.id}`}
            className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-medium text-ink shadow-sm transition-colors hover:border-brand"
          >
            <Icon name={GROUP_ICON[g.id]} className="h-4 w-4 text-brand-text" />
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
          className="reveal mt-12 scroll-mt-20"
        >
          <h2 id={`group-${g.id}`} className="section-title flex items-center gap-2.5">
            <span className="icon-tile h-9 w-9 rounded-xl">
              <Icon name={GROUP_ICON[g.id]} className="h-5 w-5" />
            </span>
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
                    <Link href={toolHref(tool)} className="card card-link block h-full p-4 sm:p-5">
                      {body}
                    </Link>
                  ) : (
                    <div className="block h-full rounded-2xl border border-dashed border-line p-4 opacity-70 sm:p-5">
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
