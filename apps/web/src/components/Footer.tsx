import Link from 'next/link';
import { Logo } from './Logo';
import { LANG_INFO, langPath, OTHER_LANGS } from '@/content/langs';

const LINKS = [
  ['/tools', 'All tools'],
  ['/guides', 'Guides'],
  ['/compare', 'Compare'],
  ['/pricing', 'Pricing'],
  ['/facts', 'Facts'],
  ['/about', 'About'],
  ['/feedback', 'Send feedback'],
  ['/help', 'Help and contact'],
] as const;

export function Footer() {
  return (
    <footer
      data-testid="site-footer"
      className="border-t border-line px-4 pt-10 pb-28 text-sm text-muted sm:px-8 lg:px-12"
    >
      <div className="mx-auto grid max-w-[920px] gap-6 sm:grid-cols-[1fr_auto] sm:gap-10">
        <div className="max-w-[60ch]">
          <Logo className="h-6 w-auto" />
          <p className="mt-3">
            SlideDeck fixes decks with rules in your browser and writes, rewrites and translates
            them with AI. Your files stay on your device; AI tools and the AI check send only the
            text (or pictures) they work on. Buying a pass shares only your email for the receipt
            and your pass links.
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="flex flex-col gap-1.5">
            {LINKS.map(([href, label]) => (
              <li key={href}>
                <Link href={href} className="text-ink/85 hover:text-brand-text">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav
          aria-label="Languages"
          className="text-xs sm:col-span-2"
          data-testid="footer-languages"
        >
          <span>Guides in other languages: </span>
          {OTHER_LANGS.map((l, i) => (
            <span key={l}>
              {i > 0 && <span aria-hidden="true"> | </span>}
              <Link
                href={langPath(l, '/guides')}
                hrefLang={l}
                lang={l}
                className="text-ink/85 hover:text-brand-text"
              >
                {LANG_INFO[l].name}
              </Link>
            </span>
          ))}
        </nav>
        <p className="border-t border-line pt-4 text-xs sm:col-span-2">
          © {new Date().getFullYear()} SlideDeck | The AI editor for PowerPoint decks
        </p>
      </div>
    </footer>
  );
}
