import { SITE_TITLE } from '@/lib/seo';

export function Footer() {
  return (
    <footer className="mt-20 border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-muted sm:px-6">
        <p className="font-medium text-ink">{SITE_TITLE}</p>
        <p>Fix fonts runs in your browser — your file never leaves your device.</p>
        <p>© {new Date().getFullYear()} SlideDeck</p>
      </div>
    </footer>
  );
}
