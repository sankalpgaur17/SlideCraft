import type { Metadata } from 'next';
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
      <h1 className="text-[28px] leading-tight font-bold tracking-tight text-ink sm:text-[32px]">
        Your pass
      </h1>
      <p className="mt-2 mb-6 text-muted">
        No account needed: this browser keeps a private key to your pass.
      </p>
      <PassManager />
    </article>
  );
}
