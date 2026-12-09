import Link from 'next/link';
import { SITE_TITLE } from '@/lib/seo';

export function Footer() {
  return (
    <footer className="border-t border-line px-4 py-6 text-sm text-muted sm:px-8 lg:px-12">
      <div className="flex max-w-[820px] flex-col gap-1">
        <p className="text-ink">{SITE_TITLE}</p>
        <p>
          Every tool runs in your browser and your files stay on your device. AI tools and the AI
          check send only the text (or pictures) they work on.
        </p>
        <p>
          © {new Date().getFullYear()} SlideDeck ·{' '}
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
