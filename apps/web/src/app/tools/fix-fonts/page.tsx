import type { Metadata } from 'next';
import { ToolPage } from '@/components/ToolPage';
import type { ToolPageContent } from '@/components/ToolPage';
import { FixFontsTool } from '@/features/fix-fonts/FixFontsTool';
import { pageMetadata, pageTitle } from '@/lib/seo';

const TITLE = 'Fix fonts in PowerPoint';
const DESCRIPTION =
  'Make every slide use one heading font and one body font in seconds. Free, no sign-up, and your PowerPoint file never leaves your device.';
const PATH = '/tools/fix-fonts';

export const metadata: Metadata = pageMetadata({
  title: pageTitle(TITLE),
  description: DESCRIPTION,
  path: PATH,
});

const STEPS = [
  'Drop your .pptx file above, or choose it with the button.',
  'Press Fix fonts. The heading and body fonts are picked from your deck; change them under More options.',
  'Download your fixed deck. What changed is listed under Details.',
];

const FAQ = [
  {
    q: 'Is my PowerPoint file uploaded anywhere?',
    a: 'No. Fix fonts runs entirely in your browser, so your file never leaves your device and nothing is stored.',
  },
  {
    q: 'Will my deck still be editable?',
    a: 'Yes. You get a normal, fully editable .pptx file. Your original file is never changed.',
  },
  {
    q: 'Which fonts does it change?',
    a: 'Headings get one heading font and body text gets one body font, set through the deck’s theme. Code, symbol and icon fonts, WordArt and fields are kept on purpose.',
  },
  {
    q: 'Does it work with Hindi, Arabic, Chinese and other languages?',
    a: 'Yes. Text in other scripts gets a suitable font for that script, which you can change before fixing.',
  },
  {
    q: 'Is it free?',
    a: 'No. Fix fonts comes with a Premium pass, for a day, a month or a year, with no sign-up and no watermark. The file tools and the Quality scan are free.',
  },
];

const CONTENT: ToolPageContent = {
  title: TITLE,
  description: DESCRIPTION,
  path: PATH,
  lead: 'One heading font, one body font, every slide - code and symbols kept.',
  howTitle: 'How to fix fonts in PowerPoint',
  steps: STEPS,
  faq: FAQ,
};

export default function FixFontsPage() {
  return (
    <ToolPage content={CONTENT}>
      <FixFontsTool />
    </ToolPage>
  );
}
