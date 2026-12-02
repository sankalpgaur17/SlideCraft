import Link from 'next/link';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';

export function Header() {
  return (
    <header className="border-b border-line bg-surface/80">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href="/"
          aria-label="SlideDeck home"
          className="flex shrink-0 items-center rounded-md"
        >
          <Logo className="h-7 w-auto sm:h-8" />
        </Link>
        <nav aria-label="Main" className="flex items-center gap-2 sm:gap-4">
          <Link
            href="/#tools"
            className="rounded-md px-2 py-1 text-sm font-medium text-muted hover:text-ink"
          >
            Tools
          </Link>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
