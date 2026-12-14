import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { JsonLd } from '@/components/JsonLd';
import { ToolPlanNote } from '@/components/ToolPlanNote';
import { CATEGORIES, toolForPath } from '@/lib/tools';
import type { CategoryId } from '@/lib/tools';
import { Icon } from './Icon';
import type { IconName } from './Icon';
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

const CATEGORY_ICON: Record<CategoryId, IconName> = {
  fix: 'wand',
  check: 'search',
  file: 'files',
  convert: 'layers',
  ai: 'sparkle',
};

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
  return (
    <>
      <JsonLd
        data={softwareAppJsonLd({
          name: c.title,
          description: c.description,
          path: c.path,
          free: !c.ai,
        })}
      />
      <JsonLd data={faqJsonLd(c.faq)} />
      <section aria-labelledby="tool-title" data-testid="tool-page">
        <PageHeader
          id="tool-title"
          title={c.title}
          lead={c.lead}
          eyebrow={
            category && (
              <>
                <Icon name={CATEGORY_ICON[category.id]} className="h-4 w-4 text-brand-text" />
                {category.label}
              </>
            )
          }
        >
          <ToolPlanNote plan={tool?.plan ?? 'free'} ai={tool?.category === 'ai'} />
        </PageHeader>
        <ToolWorkspace>{children}</ToolWorkspace>
      </section>
      <section aria-labelledby="how-title" className="reveal mt-16">
        <h2 id="how-title" className="section-title">
          {c.howTitle}
        </h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          {c.steps.map((s, i) => (
            <li key={s} className="card flex gap-3 p-4 text-ink sm:flex-col sm:p-5">
              <span
                aria-hidden="true"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand-text"
              >
                {i + 1}
              </span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="faq-title" className="reveal mt-16">
        <h2 id="faq-title" className="section-title">
          Questions
        </h2>
        <dl className="card mt-4 divide-y divide-line px-5">
          {c.faq.map((f) => (
            <div key={f.q} className="py-4">
              <dt className="font-medium text-ink">{f.q}</dt>
              <dd className="mt-1 text-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
