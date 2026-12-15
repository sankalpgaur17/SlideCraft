import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { PageHeader } from '@/components/PageHeader';
import { isAiTool, LIVE_TOOLS } from '@/lib/tools';
import { pageMetadata, pageTitle } from '@/lib/seo';

export const metadata: Metadata = pageMetadata({
  title: pageTitle('About SlideDeck'),
  description:
    'SlideDeck is an AI PowerPoint editor for the decks you already have: AI writing and translation, one-click fixes and free file tools, right in your browser. No sign-up.',
  path: '/about',
});

const H2 = 'section-title flex items-center gap-3';

export default function AboutPage() {
  const free = LIVE_TOOLS.filter((t) => !isAiTool(t)).length;
  const ai = LIVE_TOOLS.filter(isAiTool).length;
  return (
    <article>
      <PageHeader
        eyebrow={
          <>
            <Icon name="heart" className="h-4 w-4 text-brand-text" />
            About
          </>
        }
        title="About SlideDeck"
        lead="SlideDeck is an AI PowerPoint editor for the decks you already have: fix what looks wrong, rewrite and translate with AI, clean what is messy, and get a normal, editable .pptx back."
      />
      <div className="mt-8 grid gap-4">
        <section className="card reveal p-5 sm:p-6">
          <h2 className={H2}>
            <span className="icon-tile h-9 w-9 rounded-xl">
              <Icon name="wand" className="h-5 w-5" />
            </span>
            What it does
          </h2>
          <p className="mt-3 text-muted">
            Most decks are not built from scratch: they are copied, merged, exported from Canva or
            Google Slides and passed around until fonts, sizes, colours and spacing drift apart.
            SlideDeck reads your deck, finds those problems and fixes them, keeping your content and
            your own choices. There are {LIVE_TOOLS.length} tools live today: {free} that run
            entirely in your browser and {ai} AI tools for writing and data.
          </p>
        </section>
        <section className="card reveal p-5 sm:p-6">
          <h2 className={H2}>
            <span className="icon-tile h-9 w-9 rounded-xl">
              <Icon name="layers" className="h-5 w-5" />
            </span>
            How it works
          </h2>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-muted">
            <li>You drop in a .pptx file. Your original is never changed; you get a new file.</li>
            <li>
              A rule-based engine measures the deck and applies safe changes. Every change is
              checked against the original before you can download it.
            </li>
            <li>
              Each tool tells you what it fixed, what it kept on purpose and what it left for you to
              look at. If it is not sure, it leaves things as they are.
            </li>
            <li>
              Numbers, dates, names, currency and links are always kept. The result is a native,
              editable PowerPoint file.
            </li>
          </ul>
        </section>
        <section className="card reveal p-5 sm:p-6">
          <h2 className={H2}>
            <span className="icon-tile h-9 w-9 rounded-xl">
              <Icon name="sparkle" className="h-5 w-5" />
            </span>
            Where AI is used
          </h2>
          <p className="mt-3 text-muted">
            AI does the writing: Tighten text, Tone, Speaker notes, Make charts and Translate, and
            places a slide&apos;s text into an Infographics style (it never rewrites it). The fix
            tools work by rules; their optional AI check only chooses between changes the rules
            planned, and every change is still verified. Slidey, the helper in the corner of every
            page, uses AI to point you to the right tool and sees only what you type to it.
          </p>
        </section>
        <section className="card reveal p-5 sm:p-6">
          <h2 className={H2}>
            <span className="icon-tile h-9 w-9 rounded-xl">
              <Icon name="shield" className="h-5 w-5" />
            </span>
            Your files and privacy
          </h2>
          <p className="mt-3 text-muted">
            The fix, check and file tools run inside your browser: your file is not uploaded. The AI
            tools send only the text they work on to our AI, and nothing is stored by us, and the AI
            providers we use are asked not to keep it or train on it. There is no sign-up and no
            tracking of your slides.
          </p>
        </section>
        <section className="card reveal p-5 sm:p-6">
          <h2 className={H2}>
            <span className="icon-tile h-9 w-9 rounded-xl">
              <Icon name="key" className="h-5 w-5" />
            </span>
            Plans
          </h2>
          <p className="mt-3 text-muted">
            The file tools stay free. Premium and Max passes unlock the fix, check and AI tools for
            a day, a month or a year, with no sign-up and no auto-renewal: you pay once and your
            email is used only for the receipt and the links to your pass.{' '}
            <Link href="/pricing" className="text-link">
              See pricing
            </Link>
            .
          </p>
        </section>
        <section className="card reveal p-5 sm:p-6">
          <h2 className={H2}>
            <span className="icon-tile h-9 w-9 rounded-xl">
              <Icon name="lock" className="h-5 w-5" />
            </span>
            No sign-up, your browser is your account
          </h2>
          <p className="mt-3 text-muted">
            There is nothing to sign up for and no password to remember. Everything stays in your
            browser. When the paid plans (Premium and Max) launch, you pay with just an email
            address. The plan is linked to the browser you bought it in, and we email you a link
            that connects up to 2 more browsers or devices (3 in all) to the same plan. We do not
            keep your slides, and we do not collect a profile of what you do on the site.
          </p>
        </section>
        <section className="card reveal p-5 sm:p-6">
          <h2 className={H2}>
            <span className="icon-tile h-9 w-9 rounded-xl">
              <Icon name="chat" className="h-5 w-5" />
            </span>
            Feedback
          </h2>
          <p className="mt-3 text-muted">
            We test on many kinds of decks, but real decks are full of surprises. If a tool breaks
            something, looks wrong or misses something obvious, please tell us. Every report helps.
          </p>
          <p className="mt-4">
            <Link href="/feedback" className="text-link">
              Send feedback
            </Link>
            {' · '}
            <Link href="/tools" className="text-link">
              All tools
            </Link>
          </p>
        </section>
      </div>
    </article>
  );
}
