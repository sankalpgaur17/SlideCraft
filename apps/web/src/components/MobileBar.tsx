'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { BetaBadge } from './BetaBadge';
import { Logo } from './Logo';
import { SidebarContent } from './Sidebar';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Below 1024 px: a top bar with the logo and a menu button that opens the sidebar as a
 * drawer. The drawer traps focus, closes on Esc, on the backdrop and on navigation, and gives
 * focus back to the menu button.
 */
export function MobileBar() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const [openedAt, setOpenedAt] = useState(pathname);
  const menuButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  // close on navigation (adjusting state during render, as React recommends)
  if (open && pathname !== openedAt) setOpen(false);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      panel.current?.querySelector<HTMLElement>('[data-drawer-close]')?.focus();
      const overflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = overflow;
      };
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      menuButton.current?.focus();
    }
  }, [open]);

  // the drawer is for small screens: close it if the window grows to the desktop layout
  useEffect(() => {
    if (!open) return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => mq.matches && setOpen(false);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [open]);

  const show = () => {
    setOpenedAt(pathname);
    setOpen(true);
  };
  const close = () => setOpen(false);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== 'Tab' || !panel.current) return;
    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <>
      <div
        data-testid="mobile-bar"
        className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-surface px-2 lg:hidden"
      >
        <button
          ref={menuButton}
          type="button"
          aria-label="Open menu"
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={show}
          className="inline-flex h-10 w-10 items-center justify-center rounded-md text-ink hover:bg-surface-2"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <Link href="/" aria-label="SlideDeck home" className="flex items-center rounded-md">
          <Logo className="h-6 w-auto" />
        </Link>
        <BetaBadge />
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" onKeyDown={onKeyDown}>
          <div
            data-testid="drawer-backdrop"
            className="absolute inset-0 bg-black/40"
            aria-hidden="true"
            onClick={close}
          />
          <div
            id="mobile-menu"
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col border-r border-line bg-surface"
          >
            <button
              type="button"
              data-drawer-close
              aria-label="Close menu"
              onClick={close}
              className="absolute top-2 right-2 inline-flex h-10 w-10 items-center justify-center rounded-md text-ink hover:bg-surface-2"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
            <SidebarContent onNavigate={close} />
          </div>
        </div>
      )}
    </>
  );
}
