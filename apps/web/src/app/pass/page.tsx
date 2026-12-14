import type { Metadata } from 'next';
import { Icon } from '@/components/Icon';
import { PageHeader } from '@/components/PageHeader';
import { PassManager } from '@/features/pass/pages';
import { pageTitle } from '@/lib/seo';

export const metadata: Metadata = {
  title: { absolute: pageTitle('Your pass') },
  description: 'Your SlideDeck pass in this browser: plan, expiry, today’s use and your browsers.',
  robots: { index: false, follow: false },
  alternates: { canonical: '/pass' },
};

export default function PassPage() {
  return (
    <article>
      <PageHeader
        eyebrow={
          <>
            <Icon name="key" className="h-4 w-4 text-brand-text" />
            Pass
          </>
        }
        title="Your pass"
        lead="No account needed: this browser keeps a private key to your pass."
      />
      <div className="mt-8">
        <PassManager />
      </div>
    </article>
  );
}
