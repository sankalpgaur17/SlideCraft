'use client';

import Link from 'next/link';
import { maxDiscount, offerActive, PRICING } from '@/lib/pricing';
import { Icon } from './Icon';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { ToolNav } from './ToolNav';

/** A small "Early bird" link to the prices while the launch offer runs. */
function EarlyBirdPill({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  if (!offerActive(PRICING, 0)) return null;
  return (
    <div className="shrink-0 px-5 pb-3" data-pay>
      <Link
        href="/pricing"
        onClick={() => onNavigate?.()}
        data-testid="early-bird-pill"
        className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-text hover:bg-accent hover:text-[#1e1b26]"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
        Early bird: up to {maxDiscount()}% off
      </Link>
    </div>
  );
}

/** Logo, tool categories and the theme switch: the desktop sidebar and the drawer's content. */
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <>
      <div className="flex h-16 shrink-0 items-center px-5">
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
      <div className="shrink-0 border-t border-line px-3 py-3">
        <div className="flex flex-col gap-0.5">
          {(
            [
              ['/tools', 'All tools', 'layers'],
              ['/pricing', 'Pricing', 'key'],
              ['/pass', 'Your pass', 'lock'],
              ['/about', 'About SlideDeck', 'compass'],
              ['/feedback', 'Send feedback', 'chat'],
              ['/help', 'Help and contact', 'mail'],
            ] as const
          ).map(([href, label, icon]) => (
            <Link
              key={href}
              href={href}
              onClick={() => onNavigate?.()}
              className="flex items-center gap-2.5 rounded-md px-2 py-1 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <Icon name={icon} className="h-4 w-4 shrink-0" strokeWidth={1.6} />
              {label}
            </Link>
          ))}
        </div>
      </div>
      <EarlyBirdPill onNavigate={onNavigate} />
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
      className="hidden w-[248px] shrink-0 border-r border-line bg-bg lg:block"
    >
      <div className="sticky top-0 flex h-dvh flex-col">
        <SidebarContent />
      </div>
    </aside>
  );
}
