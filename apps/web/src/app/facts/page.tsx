import type { Metadata } from 'next';
import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { PageHeader } from '@/components/PageHeader';
import { PlanChip } from '@/components/PlanChip';
import {
  DOES,
  DOES_NOT,
  FACT_LIMITS,
  FACTS_FAQ,
  factsJsonLd,
  factsOrganizationJsonLd,
  planSummary,
  priceNote,
  priceRows,
  PRIVACY,
  toolsByPlan,
  TRANSLATE_LANGUAGES,
  WHAT_IT_IS,
  WHO_FOR,
} from '@/content/facts';
import { FACTS_LANGS } from '@/components/guides/FactsTranslated';
import { SUPPORT_EMAIL } from '@/lib/contact';
import { PLAN_LABEL, PRICING } from '@/lib/pricing';
import { breadcrumbJsonLd, faqJsonLd, pageMetadata, pageTitle, SITE_URL } from '@/lib/seo';
import { toolHref } from '@/lib/tools';

export const metadata: Metadata = pageMetadata({
  title: pageTitle('Facts: what SlideDeck is, what it does and costs'),
  description:
    'Plain facts about SlideDeck, an AI PowerPoint editor: what it does and does not do, every tool and its plan, prices in INR and USD, privacy, languages and limits.',
  path: '/facts',
  languages: {
    en: '/facts',
    ...Object.fromEntries(FACTS_LANGS.map((l) => [l, `/${l}/facts`])),
    'x-default': '/facts',
  },
});

const List = ({ items }: { items: readonly string[] }) => (
  <ul className="mt-4 max-w-[70ch] list-disc space-y-2 pl-5 text-muted">
    {items.map((i) => (
      <li key={i}>{i}</li>
    ))}
  </ul>
);

export default function FactsPage() {
  const rows = priceRows();
  const groups = [
    ['free', 'Free tools'],
    ['premium', 'Premium tools'],
    ['max', 'Max tools'],
  ] as const;
  return (
    <article data-testid="facts">
      <JsonLd data={factsJsonLd()} />
      <JsonLd data={factsOrganizationJsonLd()} />
      <JsonLd data={faqJsonLd(FACTS_FAQ)} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Facts', path: '/facts' },
        ])}
      />
      <PageHeader eyebrow="Facts" title="SlideDeck facts" lead={WHAT_IT_IS} />

      <section aria-labelledby="f-summary" className="mt-12">
        <h2 id="f-summary" className="section-title">
          Summary
        </h2>
        <dl className="mt-5 divide-y divide-line border-y border-line text-sm">
          {[
            ['Name', 'SlideDeck'],
            ['Category', 'AI PowerPoint editor (web application)'],
            ['Website', SITE_URL],
            ['Works on', 'PowerPoint .pptx files (and PDF as input for PDF to PPT)'],
            ['Sign-up', 'None. No account, no login.'],
            ['Output', 'A native, editable PowerPoint file. The original is never changed.'],
            ['Interface language', 'English'],
            ['Translate targets', TRANSLATE_LANGUAGES.join(', ')],
            ['File limit', `${FACT_LIMITS.maxFileMb} MB per file`],
            ['Merge', FACT_LIMITS.mergeFiles],
            ['PDF to PPT', FACT_LIMITS.pdfPages],
            ['Currencies', 'INR and USD'],
            ['Support', `${SUPPORT_EMAIL} (also on the Help page)`],
          ].map(([k, v]) => (
            <div key={k} className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr] sm:gap-6">
              <dt className="font-medium text-ink">{k}</dt>
              <dd className="text-muted">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="f-who" className="mt-12">
        <h2 id="f-who" className="section-title">
          Who it is for
        </h2>
        <List items={WHO_FOR} />
      </section>

      <section aria-labelledby="f-does" className="mt-12">
        <h2 id="f-does" className="section-title">
          What it does
        </h2>
        <List items={DOES} />
        <h3 className="mt-8 font-medium text-ink">What SlideDeck cannot do</h3>
        <List items={DOES_NOT} />
      </section>

      <section aria-labelledby="f-tools" className="mt-12">
        <h2 id="f-tools" className="section-title">
          Tools and plans
        </h2>
        {groups.map(([plan, label]) => (
          <div key={plan} className="mt-6">
            <h3 className="flex items-center gap-2 font-medium text-ink">
              {label}
              <PlanChip plan={plan} />
            </h3>
            {plan !== 'free' && <p className="mt-1 text-sm text-muted">{planSummary[plan]}</p>}
            <dl className="mt-3 divide-y divide-line border-y border-line text-sm">
              {toolsByPlan(plan).map((t) => (
                <div key={t.slug} className="grid gap-1 py-3 sm:grid-cols-[14rem_1fr] sm:gap-6">
                  <dt className="font-medium">
                    <Link href={toolHref(t)} className="text-link">
                      {t.name}
                    </Link>
                  </dt>
                  <dd className="text-muted">{t.blurb}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </section>

      <section aria-labelledby="f-prices" className="mt-12">
        <h2 id="f-prices" className="section-title">
          Prices
        </h2>
        <p className="mt-3 max-w-[70ch] text-muted">
          {priceNote()} Indian prices include taxes. A pass lasts 24 hours, 30 days or 365 days,
          does not renew by itself and works in up to {PRICING.devices} browsers. AI use renews
          every {PRICING.aiWindowHours} hours.
        </p>
        <div className="mt-5 overflow-x-auto">
          <table
            className="w-full min-w-[34rem] border-collapse text-left text-sm"
            data-testid="facts-prices"
          >
            <caption className="sr-only">Pass prices in INR and USD</caption>
            <thead>
              <tr className="border-b border-line-strong">
                <th scope="col" className="py-2 pr-4 font-semibold text-ink">
                  Plan and period
                </th>
                <th scope="col" className="py-2 pr-4 font-semibold text-ink">
                  Launch price (INR)
                </th>
                <th scope="col" className="py-2 pr-4 font-semibold text-ink">
                  List price (INR)
                </th>
                <th scope="col" className="py-2 pr-4 font-semibold text-ink">
                  Launch price (USD)
                </th>
                <th scope="col" className="py-2 font-semibold text-ink">
                  List price (USD)
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.plan + r.period} className="border-b border-line">
                  <th scope="row" className="py-3 pr-4 font-medium text-ink">
                    {PLAN_LABEL[r.plan]} {r.period.toLowerCase()} ({r.span})
                  </th>
                  <td className="py-3 pr-4 text-muted">{r.inr}</td>
                  <td className="py-3 pr-4 text-muted">{r.inrList}</td>
                  <td className="py-3 pr-4 text-muted">{r.usd}</td>
                  <td className="py-3 text-muted">{r.usdList}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-muted">
          Current offers and checkout are on the{' '}
          <Link href="/pricing" className="text-link">
            pricing page
          </Link>
          .
        </p>
      </section>

      <section aria-labelledby="f-privacy" className="mt-12">
        <h2 id="f-privacy" className="section-title">
          Privacy
        </h2>
        <List items={PRIVACY} />
        <p className="mt-3 text-sm text-muted">
          More on the{' '}
          <Link href="/about" className="text-link">
            About page
          </Link>
          .
        </p>
      </section>

      <section aria-labelledby="f-faq" className="mt-12">
        <h2 id="f-faq" className="section-title">
          Questions
        </h2>
        <dl className="mt-5 divide-y divide-line border-y border-line">
          {FACTS_FAQ.map((f) => (
            <div key={f.q} className="py-4">
              <dt className="font-medium text-ink">{f.q}</dt>
              <dd className="mt-1 max-w-[68ch] text-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>

      <p className="mt-10 text-sm text-muted">
        Also see the{' '}
        <Link href="/guides" className="text-link">
          guides
        </Link>{' '}
        and{' '}
        <Link href="/compare" className="text-link">
          comparisons
        </Link>
        .
      </p>
    </article>
  );
}
