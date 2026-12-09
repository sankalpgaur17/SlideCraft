import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { JsonLd } from '@/components/JsonLd';
import { ToolPlanNote } from '@/components/ToolPlanNote';
import { toolForPath } from '@/lib/tools';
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

/** Shared layout of a tool page: H1, the tool, how-to steps and questions, with JSON-LD. */
export function ToolPage({
  content: c,
  children,
}: {
  content: ToolPageContent;
  children: ReactNode;
}) {
  const tool = toolForPath(c.path);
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
      <section>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight text-ink sm:text-[32px]">
          {c.title}
        </h1>
        <ToolPlanNote plan={tool?.plan ?? 'free'} ai={tool?.category === 'ai'} />
        <p className="mt-2 text-muted">{c.lead}</p>
        <div className="mt-6">{children}</div>
      </section>
      <section aria-labelledby="how-title" className="mt-14">
        <h2 id="how-title" className="text-xl font-semibold tracking-tight text-ink">
          {c.howTitle}
        </h2>
        <ol className="mt-3 flex list-decimal flex-col gap-2 pl-5 text-ink marker:text-muted">
          {c.steps.map((s) => (
            <li key={s} className="pl-1">
              {s}
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="faq-title" className="mt-14">
        <h2 id="faq-title" className="text-xl font-semibold tracking-tight text-ink">
          Questions
        </h2>
        <dl className="mt-3 divide-y divide-line border-y border-line">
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
