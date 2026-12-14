import type { Metadata } from 'next';
import { Icon } from '@/components/Icon';
import { PageHeader } from '@/components/PageHeader';
import { pageMetadata, pageTitle } from '@/lib/seo';
import { FeedbackForm } from './FeedbackForm';

export const metadata: Metadata = pageMetadata({
  title: pageTitle('Send feedback'),
  description: 'Tell us what works, what does not and what you would like.',
  path: '/feedback',
});

export default function FeedbackPage() {
  return (
    <article>
      <PageHeader
        eyebrow={
          <>
            <Icon name="chat" className="h-4 w-4 text-brand-text" />
            Feedback
          </>
        }
        title="Send feedback"
        lead="Your feedback shapes SlideDeck. What worked, what broke, what is missing? Please do not send confidential slides."
      />
      <div className="card mt-8 p-5 sm:p-6">
        <FeedbackForm />
      </div>
    </article>
  );
}
