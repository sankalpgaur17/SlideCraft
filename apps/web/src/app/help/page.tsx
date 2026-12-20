import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { PageHeader } from '@/components/PageHeader';
import { SUPPORT_EMAIL } from '@/lib/contact';
import { pageMetadata, pageTitle } from '@/lib/seo';

export const metadata: Metadata = pageMetadata({
  title: pageTitle('Help and contact'),
  description:
    'Help for SlideDeck: how your files are handled, common questions and how to reach us if something goes wrong.',
  path: '/help',
});

const FAQ = [
  {
    q: 'Is my file uploaded?',
    a: 'No. Every tool runs inside your browser, so your presentation stays on your device. The AI tools (marked AI) send only the text they work on to our AI. We do not store it, but the free AI models we use first may keep what they receive. The optional AI check on the fix and check tools works the same way: it sends short pieces of slide text and you can switch it off.',
  },
  {
    q: 'How do passes work?',
    a: 'There is no account. When you buy Premium or Max, this browser keeps a private key to your pass, and we email a link to the address you paid with. Open that link on another device to use your pass there too (up to 3 browsers). Your pass page shows the plan, its end date and today’s use. We store only your email, the plan and its dates, never your slides.',
  },
  {
    q: 'Is the original file changed?',
    a: 'Never. You always get a new file to download. The one you dropped stays exactly as it was.',
  },
  {
    q: 'A tool says it cannot open my file.',
    a: 'Use a .pptx file (PowerPoint 2007 or newer) under 150 MB. Old .ppt files: open them in PowerPoint and choose Save As, .pptx. Password-protected files must be unlocked first.',
  },
  {
    q: 'The result looks different from what I expected.',
    a: 'Each tool lists what it fixed, what it kept on purpose and what it left for you to check. If something still looks wrong, write to us and attach the file if you can.',
  },
] as const;

export default function HelpPage() {
  return (
    <article>
      <PageHeader
        eyebrow="Help"
        title="Help and contact"
        lead="If you experience any problems, reach out and we will help."
      />
      <div className="mt-10 border-y border-line py-6">
        <p className="eyebrow">Email us</p>
        <p className="font-display mt-2 text-2xl font-medium sm:text-3xl">
          <a href={`mailto:${SUPPORT_EMAIL}`} className="text-link break-all">
            {SUPPORT_EMAIL}
          </a>
        </p>
        <p className="mt-2 max-w-[62ch] text-sm text-muted">
          To help us fix it quickly, tell us which tool you used, what you expected and what
          happened instead. Please do not send files with confidential content.
        </p>
      </div>

      <h2 className="section-title reveal mt-16">Common questions</h2>
      <dl className="reveal mt-6 divide-y divide-line border-y border-line">
        {FAQ.map((f) => (
          <div key={f.q} className="py-5">
            <dt className="font-medium text-ink">{f.q}</dt>
            <dd className="mt-1 max-w-[70ch] text-muted">{f.a}</dd>
          </div>
        ))}
      </dl>

      <section className="reveal mt-16 flex gap-3">
        <Icon name="shield" className="mt-1.5 h-5 w-5 shrink-0 text-ink" />
        <div>
          <h2 className="section-title">Privacy</h2>
          <p className="mt-2 text-muted">
            Your files stay on your device. Every tool runs in your browser and nothing is uploaded.
          </p>
        </div>
      </section>

      <p className="mt-10">
        <Link href="/" className="text-link inline-flex items-center gap-1">
          Back to all tools <Icon name="arrow" className="h-4 w-4" />
        </Link>
      </p>
    </article>
  );
}
