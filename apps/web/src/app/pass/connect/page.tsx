import type { Metadata } from 'next';
import { ConnectLink } from '@/features/pass/pages';
import { pageTitle } from '@/lib/seo';

export const metadata: Metadata = {
  title: { absolute: pageTitle('Connect this browser') },
  description: 'Connect this browser to your SlideDeck pass with the link we emailed you.',
  robots: { index: false, follow: false },
};

export default function ConnectPage() {
  return (
    <article>
      <h1 className="page-title mb-6">Connect this browser</h1>
      <ConnectLink />
    </article>
  );
}
