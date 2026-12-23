import type { Metadata } from 'next';
import { GuideIndex } from '@/components/guides/GuideIndex';
import { pageMetadata, pageTitle } from '@/lib/seo';

export const metadata: Metadata = pageMetadata({
  title: pageTitle('PowerPoint गाइड हिंदी में'),
  description:
    'PowerPoint के लिए हिंदी गाइड: फ़ाइल छोटी करना, फ़ॉन्ट ठीक करना, PDF को PowerPoint में बदलना और डेक का अनुवाद करना।',
  path: '/hi/guides',
  locale: 'hi_IN',
  languages: { en: '/guides', hi: '/hi/guides', 'x-default': '/guides' },
});

export default function HindiGuidesPage() {
  return <GuideIndex lang="hi" />;
}
