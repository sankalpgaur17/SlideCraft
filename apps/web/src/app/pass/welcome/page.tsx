import type { Metadata } from 'next';
import { WelcomeClaim } from '@/features/pass/pages';
import { pageTitle } from '@/lib/seo';

export const metadata: Metadata = {
  title: { absolute: pageTitle('Welcome') },
  description: 'Your SlideDeck pass is being set up in this browser.',
  robots: { index: false, follow: false },
};

export default function WelcomePage() {
  return (
    <article>
      <h1 className="page-title mb-6">Thank you</h1>
      <WelcomeClaim />
    </article>
  );
}
