import type { Metadata } from 'next';
import { JsonLd } from '@/components/JsonLd';
import { FixFontsTool } from '@/features/fix-fonts/FixFontsTool';
import { faqJsonLd, OG_IMAGE, softwareAppJsonLd } from '@/lib/seo';

const TITLE = 'Fix fonts in PowerPoint';
const DESCRIPTION =
  'Make every slide use one heading font and one body font in seconds. Free, no sign-up, and your PowerPoint file never leaves your device.';
const PATH = '/tools/fix-fonts';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: {
    title: `${TITLE} — SlideDeck`,
    description: DESCRIPTION,
    url: PATH,
    images: [{ url: OG_IMAGE, width: 1200, height: 630 }],
  },
};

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
      <section className="mx-auto max-w-3xl px-4 pt-10 sm:px-6 sm:pt-16">
        <h1 className="text-center text-3xl font-extrabold tracking-tight text-balance text-ink sm:text-4xl">
          {TITLE}
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-center text-lg text-pretty text-muted">
          One heading font, one body font, every slide — code and symbols kept.
        </p>
        <div className="mt-8">
          <FixFontsTool />
        </div>
      </section>
      <section aria-labelledby="how-title" className="mx-auto mt-16 max-w-3xl px-4 sm:px-6">
        <h2 id="how-title" className="text-2xl font-bold tracking-tight text-ink">
          How to fix fonts in PowerPoint
        </h2>
        <ol className="mt-4 flex flex-col gap-3">
          {STEPS.map((s, i) => (
            <li key={s} className="flex gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand-text">
                {i + 1}
              </span>
              <span className="pt-0.5 text-ink">{s}</span>
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="faq-title" className="mx-auto mt-16 max-w-3xl px-4 sm:px-6">
        <h2 id="faq-title" className="text-2xl font-bold tracking-tight text-ink">
          Questions
        </h2>
        <dl className="mt-4 divide-y divide-line rounded-2xl border border-line bg-surface">
          {FAQ.map((f) => (
            <div key={f.q} className="p-5">
              <dt className="font-semibold text-ink">{f.q}</dt>
              <dd className="mt-1 text-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
