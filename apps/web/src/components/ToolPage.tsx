import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { JsonLd } from '@/components/JsonLd';
import { ToolPlanNote } from '@/components/ToolPlanNote';
import Link from 'next/link';
import { guidePath, guidesForTool } from '@/content/guides';
import { CATEGORIES, toolForPath } from '@/lib/tools';
import { PageHeader } from './PageHeader';
import { ToolWorkspace } from './ToolWorkspace';
import { faqJsonLd, pageMetadata, pageTitle, softwareAppJsonLd } from '@/lib/seo';

export interface ToolPageContent {
  /** H1: the phrase people search for. */
  title: string;
  /** Meta description. */
  description: string;
  path: string;
  /** One line under the H1. */
  lead: string;
  howTitle: string;
  steps: readonly string[];
  faq: readonly { q: string; a: string }[];
  /** An AI tool: no free offer in the JSON-LD (prices come later). */
  ai?: boolean;
}

export const toolMetadata = (c: ToolPageContent): Metadata =>
  pageMetadata({ title: pageTitle(c.title), description: c.description, path: c.path });

/**
 * Shared layout of every tool page: header (category, H1, plan, lead), the tool in three steps
 * (add your deck, options and review, result and download), how-to steps and questions, with
 * JSON-LD.
 */
export function ToolPage({
  content: c,
  children,
}: {
  content: ToolPageContent;
  children: ReactNode;
}) {
  const tool = toolForPath(c.path);
  const category = CATEGORIES.find((x) => x.id === tool?.category);
  const guides = tool ? guidesForTool(tool.slug) : [];
  return (
    <>
      <JsonLd
        data={softwareAppJsonLd({
          name: c.title,
          description: c.description,
          path: c.path,
          free: tool?.plan === 'free',
        })}
      />
      <JsonLd data={faqJsonLd(c.faq)} />
      <section aria-labelledby="tool-title" data-testid="tool-page">
        <PageHeader id="tool-title" title={c.title} lead={c.lead} eyebrow={category?.label}>
          <ToolPlanNote plan={tool?.plan ?? 'free'} ai={tool?.category === 'ai'} />
        </PageHeader>
        <ToolWorkspace>{children}</ToolWorkspace>
      </section>
      <section
        aria-labelledby="how-title"
        className="reveal mt-[72px] border-t border-line pt-8 sm:mt-24"
      >
        <h2 id="how-title" className="section-title">
          {c.howTitle}
        </h2>
        <ol className="mt-6 grid gap-6 sm:grid-cols-3 sm:gap-10">
          {c.steps.map((s, i) => (
            <li key={s} className="flex gap-4 text-ink sm:flex-col sm:gap-2">
              <span
                aria-hidden="true"
                className="font-display w-6 shrink-0 text-[32px] leading-none text-accent italic"
              >
                {i + 1}
              </span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="faq-title" className="reveal mt-[72px] sm:mt-24">
        <h2 id="faq-title" className="section-title">
          Questions
        </h2>
        <dl className="mt-6 divide-y divide-line border-y border-line">
          {c.faq.map((f) => (
            <div key={f.q} className="py-5">
              <dt className="font-medium text-ink">{f.q}</dt>
              <dd className="mt-1 max-w-[70ch] text-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>
      {guides.length > 0 && (
        <nav aria-labelledby="guides-title" className="reveal mt-[72px] sm:mt-24">
          <h2 id="guides-title" className="section-title">
            Guides
          </h2>
          <ul className="mt-4 space-y-2">
            {guides.map((g) => (
              <li key={g.slug}>
                <Link href={guidePath(g)} className="text-link">
                  {g.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </>
  );
}
