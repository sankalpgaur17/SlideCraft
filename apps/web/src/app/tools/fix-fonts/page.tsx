import type { Metadata } from 'next';
import { ToolPlanNote } from '@/components/ToolPlanNote';
import { JsonLd } from '@/components/JsonLd';
import { FixFontsTool } from '@/features/fix-fonts/FixFontsTool';
import { faqJsonLd, pageMetadata, pageTitle, softwareAppJsonLd } from '@/lib/seo';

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
  'Check the font report and the suggested heading and body fonts. Change them if you like.',
  'Press Fix fonts, review what changed, and download your fixed deck.',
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
    a: 'Yes. Fix fonts is free with no sign-up and no watermark.',
  },
];

export default function FixFontsPage() {
  return (
    <>
      <JsonLd data={softwareAppJsonLd({ name: TITLE, description: DESCRIPTION, path: PATH })} />
      <JsonLd data={faqJsonLd(FAQ)} />
      <section>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight text-ink sm:text-[32px]">
          {TITLE}
        </h1>
        <ToolPlanNote plan="premium" ai={false} />
        <p className="mt-2 text-muted">
          One heading font, one body font, every slide - code and symbols kept.
        </p>
        <div className="mt-6">
          <FixFontsTool />
        </div>
      </section>
      <section aria-labelledby="how-title" className="mt-14">
        <h2 id="how-title" className="text-xl font-semibold tracking-tight text-ink">
          How to fix fonts in PowerPoint
        </h2>
        <ol className="mt-3 flex list-decimal flex-col gap-2 pl-5 text-ink marker:text-muted">
          {STEPS.map((s) => (
            <li key={s} className="pl-1">
              {s}
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="faq-title" className="mt-14">
        <h2 id="faq-title" className="text-xl font-semibold tracking-tight text-ink">
          Questions
        </h2>
        <dl className="mt-3 divide-y divide-line border-y border-line">
          {FAQ.map((f) => (
            <div key={f.q} className="py-4">
              <dt className="font-medium text-ink">{f.q}</dt>
              <dd className="mt-1 text-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
