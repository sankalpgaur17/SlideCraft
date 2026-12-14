'use client';

import Link from 'next/link';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { ToolNav } from './ToolNav';

/** Logo, tool categories and the theme switch: the desktop sidebar and the drawer's content. */
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <>
      <div className="flex h-14 shrink-0 items-center px-5">
        <Link
          href="/"
          aria-label="SlideDeck home"
          onClick={() => onNavigate?.()}
          className="flex items-center rounded-md"
        >
          <Logo className="h-6 w-auto" />
        </Link>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pt-2 pb-6">
        <ToolNav {...(onNavigate ? { onNavigate } : {})} />
      </div>
      <div className="shrink-0 border-t border-line px-5 py-3">
        <div className="flex flex-col gap-1.5">
          {[
            ['/tools', 'All tools'],
            ['/pricing', 'Pricing'],
            ['/pass', 'Your pass'],
            ['/about', 'About SlideDeck'],
            ['/feedback', 'Send feedback'],
            ['/help', 'Help and contact'],
          ].map(([href, label]) => (
            <Link
              key={href}
              href={href!}
              onClick={() => onNavigate?.()}
              className="text-sm text-muted hover:text-ink"
            >
              {label}
            </Link>
          ))}
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-5 py-3">
        <span className="text-sm text-muted">Theme</span>
        <ThemeToggle />
      </div>
    </>
  );
}

/**
 * Left sidebar from 1024 px: a full-height column whose content sticks to the viewport. Below
 * that the top bar's menu opens the same content in a drawer.
 */
export function Sidebar() {
  return (
    <aside
      data-testid="sidebar"
      className="hidden w-[248px] shrink-0 border-r border-line bg-surface lg:block"
    >
      <div className="sticky top-0 flex h-dvh flex-col">
        <SidebarContent />
        {/* room for the Slidey launcher, fixed in the bottom-left corner */}
        <div className="h-20 shrink-0" aria-hidden="true" />
      </div>
    </aside>
  );
}
