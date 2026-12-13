import type { Metadata } from 'next';
import { JsonLd } from '@/components/JsonLd';
import { PRICING_FAQ } from '@/components/pricing/content';
import { PricingView } from '@/components/pricing/PricingView';
import { faqJsonLd, pageMetadata, pageTitle } from '@/lib/seo';

export const metadata: Metadata = pageMetadata({
  title: pageTitle('Pricing'),
  description:
    'SlideDeck Premium and Max passes at launch prices: every PowerPoint fix, check and AI tool for a day, a month or a year. No sign-up, no auto-renewal, files stay on your device.',
  path: '/pricing',
});

export default function PricingPage() {
  return (
    <>
      <JsonLd data={faqJsonLd(PRICING_FAQ)} />
      <PricingView />
    </>
  );
}
