import Link from 'next/link';
import { SITE_TITLE } from '@/lib/seo';

export function Footer() {
  return (
    <footer
      data-testid="site-footer"
      className="border-t border-line bg-surface/60 px-4 pt-8 pb-28 text-sm text-muted sm:px-8 sm:pr-28 lg:px-12 lg:pr-28"
    >
      <div className="mx-auto flex max-w-[920px] flex-col gap-2">
        <p className="font-semibold text-ink">{SITE_TITLE}</p>
        <p>
          SlideDeck fixes decks with rules in your browser and writes, rewrites and translates them
          with AI. Your files stay on your device; AI tools and the AI check send only the text (or
          pictures) they work on. Buying a pass shares only your email for the receipt and your pass
          links.
        </p>
        <p>
          © {new Date().getFullYear()} SlideDeck ·{' '}
          <Link href="/tools" className="underline-offset-2 hover:underline">
            All tools
          </Link>{' '}
          ·{' '}
          <Link href="/pricing" className="underline-offset-2 hover:underline">
            Pricing
          </Link>{' '}
          ·{' '}
          <Link href="/about" className="underline-offset-2 hover:underline">
            About
          </Link>{' '}
          ·{' '}
          <Link href="/feedback" className="underline-offset-2 hover:underline">
            Send feedback
          </Link>{' '}
          ·{' '}
          <Link href="/help" className="underline-offset-2 hover:underline">
            Help and contact
          </Link>
        </p>
      </div>
    </footer>
  );
}
