import { SITE_TITLE } from '@/lib/seo';

export function Footer() {
  return (
    <footer className="border-t border-line px-4 py-6 text-sm text-muted sm:px-8 lg:px-12">
      <div className="flex max-w-[820px] flex-col gap-1">
        <p className="text-ink">{SITE_TITLE}</p>
        <p>Every tool runs in your browser — your files never leave your device.</p>
        <p>© {new Date().getFullYear()} SlideDeck</p>
      </div>
    </footer>
  );
}
