import type { Metadata } from 'next';
import { pageMetadata, pageTitle } from '@/lib/seo';
import { FeedbackForm } from './FeedbackForm';

export const metadata: Metadata = pageMetadata({
  title: pageTitle('Send feedback'),
  description: 'SlideDeck is in beta. Tell us what works, what does not and what you would like.',
  path: '/feedback',
});

export default function FeedbackPage() {
  return (
    <article>
      <h1 className="text-[28px] leading-tight font-bold tracking-tight text-ink sm:text-[32px]">
        Send feedback
      </h1>
      <p className="mt-2 text-muted">
        SlideDeck is in beta and your feedback shapes it. What worked, what broke, what is missing?
        Please do not send confidential slides.
      </p>
      <FeedbackForm />
    </article>
  );
}
