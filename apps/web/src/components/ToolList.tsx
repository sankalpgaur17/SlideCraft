import Link from 'next/link';
import { isAiTool, TOOLS_BY_CATEGORY, toolHref } from '@/lib/tools';
import { PlanChip } from './PlanChip';

/** Small neutral tag on the AI tools (they send text to our AI). */
export function AiTag() {
  return (
    <span
      className="rounded border border-line px-1.5 py-px text-xs font-medium text-muted"
      title="Uses our AI"
    >
      AI
    </span>
  );
}

/** Compact list of every tool by category, for the home page. */
export function ToolList() {
  return (
    <div data-testid="tool-list" className="flex flex-col gap-8">
      {TOOLS_BY_CATEGORY.map((c) => (
        <section key={c.id} aria-labelledby={`list-${c.id}`}>
          <h3 id={`list-${c.id}`} className="text-base font-semibold text-ink">
            {c.label}
          </h3>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {c.tools.map((tool) => (
              <li key={tool.slug} className="flex items-baseline gap-3 py-2.5">
                <span className="w-36 shrink-0 sm:w-56">
                  {tool.live ? (
                    <Link
                      href={toolHref(tool)}
                      className="font-medium text-brand-text underline-offset-2 hover:underline"
                    >
                      {tool.name}
                    </Link>
                  ) : (
                    <span className="text-ink">{tool.name}</span>
                  )}
                </span>
                <span className="min-w-0 flex-1 text-sm text-muted">{tool.blurb}</span>
                <span className="flex shrink-0 items-center gap-1 text-xs text-muted">
                  {!tool.live ? (
                    'Soon'
                  ) : tool.plan === 'free' ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-fixed" aria-hidden="true" />
                      Free
                    </span>
                  ) : (
                    <>
                      {isAiTool(tool) && <AiTag />}
                      <PlanChip plan={tool.plan} />
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
