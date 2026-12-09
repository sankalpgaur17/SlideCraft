import type { Metadata } from 'next';
import { DevAccess } from './DevAccess';

export const metadata: Metadata = {
  title: 'Test access | SlideDeck',
  robots: { index: false, follow: false },
};

export default function DevAiPage() {
  return (
    <article>
      <h1 className="text-[28px] leading-tight font-bold tracking-tight text-ink sm:text-[32px]">
        Test access
      </h1>
      <p className="mt-2 text-muted">
        Beta testers only. Paste the test token once; then the AI tools work in this browser.
      </p>
      <DevAccess />
    </article>
  );
}
