'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { AiBadge } from '@/components/AiBadge';
import { PlanChip } from '@/components/PlanChip';
import { MAX_INPUT } from '@/lib/slidey-client';
import type { SlideyToolPick } from '@/lib/slidey-client';
import { isAiTool, TOOLS } from '@/lib/tools';
import type { Tier } from '@/lib/pricing';
import { OPEN_EVENT } from './bus';
import type { OpenDetail } from './bus';
import { addUser, EXAMPLES, GREETING, PRIVACY, reply } from './chat';
import type { ChatMessage } from './chat';
import { SlideyFace } from './SlideyFace';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const tierOf = (plan: string): Tier => (plan === 'max' || plan === 'premium' ? plan : 'free');

/** One recommended tool: name, plan chip (or Free), AI badge, and a link to its page. */
function ToolCard({ tool, onOpen }: { tool: SlideyToolPick; onOpen: () => void }) {
  const info = TOOLS.find((t) => t.slug === tool.slug);
  const tier = tierOf(tool.plan);
  return (
    <li>
      <Link
        href={`/tools/${tool.slug}`}
        onClick={onOpen}
        data-testid="slidey-tool"
        className="flex items-center gap-2 rounded-[10px] border border-line bg-surface px-3 py-2 transition-colors hover:border-accent"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-ink">{tool.name}</span>
          {tool.why && <span className="block text-xs text-muted">{tool.why}</span>}
        </span>
        {info && isAiTool(info) && <AiBadge />}
        {tier === 'free' ? (
          <span className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
            Free
          </span>
        ) : (
          <PlanChip plan={tier} />
        )}
      </Link>
    </li>
  );
}

/** The launcher's corner, with a little room around it (px). */
const launcherRect = (el: HTMLElement) => {
  const gap = window.innerWidth >= 640 ? 16 : 12;
  const pad = 8;
  const right = window.innerWidth - gap + pad;
  const bottom = window.innerHeight - gap + pad;
  return {
    left: right - el.offsetWidth - 2 * pad,
    top: bottom - el.offsetHeight - 2 * pad,
    right,
    bottom,
  };
};

/**
 * True while a primary call to action (`[data-cta]`: Buy, Download) sits under the launcher's
 * corner: the launcher then slides out of the way, so it never covers the button.
 */
function useTuckAway(launcher: { current: HTMLElement | null }): boolean {
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const el = launcher.current;
      if (!el) return;
      if (document.activeElement === el) return setTucked(false);
      const r = launcherRect(el);
      const hit = [...document.querySelectorAll<HTMLElement>('[data-cta]')].some((c) => {
        const b = c.getBoundingClientRect();
        return (
          b.width > 0 &&
          b.left < r.right &&
          b.right > r.left &&
          b.top < r.bottom &&
          b.bottom > r.top
        );
      });
      setTucked(hit);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const watch = new MutationObserver(schedule);
    watch.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      watch.disconnect();
    };
  }, [launcher]);
  return tucked;
}

/**
 * Slidey on every page: a launcher in the bottom-right corner that opens the chat panel. The
 * panel is a modal dialog (focus kept inside, Esc closes, focus goes back to the launcher),
 * full width on phones. Other parts of the page open it with `openSlidey(message)`.
 */
export function Slidey() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const launcher = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const busyRef = useRef(false);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const pathname = usePathname();
  const titleId = useId();
  const tucked = useTuckAway(launcher);

  const send = useCallback(async (text: string) => {
    if (busyRef.current) return;
    const added = addUser(messagesRef.current, text);
    if (!added) return;
    busyRef.current = true;
    setBusy(true);
    setDraft('');
    setMessages(added.messages);
    try {
      setMessages(await reply(added.messages));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  // opened from elsewhere on the page (the home chat bar), with or without a message
  useEffect(() => {
    const onOpen = (e: Event) => {
      setOpen(true);
      const message = (e as CustomEvent<OpenDetail>).detail?.message;
      if (message) void send(message);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, [send]);

  // close on navigation (a tool card was followed)
  const [openedAt, setOpenedAt] = useState(pathname);
  if (open && pathname !== openedAt) setOpen(false);
  if (!open && openedAt !== pathname) setOpenedAt(pathname);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      input.current?.focus();
      return;
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      launcher.current?.focus();
    }
  }, [open]);

  // keep the newest message in view
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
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

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(draft);
  };

  return (
    <>
      <button
        ref={launcher}
        type="button"
        data-testid="slidey-launcher"
        aria-label="Ask Slidey, AI assistant"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        data-tucked={tucked ? 'true' : undefined}
        className="slidey-launcher fixed right-3 bottom-3 z-30 inline-flex h-12 items-center gap-2 rounded-full border border-line-strong bg-surface p-1 text-sm font-semibold text-ink shadow-(--shadow-sm) transition-[border-color,transform,opacity] duration-200 hover:border-accent sm:right-4 sm:bottom-4 2xl:pr-4"
      >
        <SlideyFace className="h-10 w-10" />
        <span className="hidden 2xl:inline" aria-hidden="true">
          Ask Slidey
        </span>
      </button>
      {open && (
        <div className="fixed inset-0 z-40" onKeyDown={onKeyDown}>
          <div
            className="absolute inset-0 bg-ink/25"
            aria-hidden="true"
            data-testid="slidey-backdrop"
            onClick={() => setOpen(false)}
          />
          <div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            data-testid="slidey-panel"
            className="slidey-panel absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col overflow-hidden rounded-t-[18px] border border-line-strong bg-bg shadow-(--shadow-lg) sm:inset-x-auto sm:right-4 sm:bottom-[72px] sm:max-h-[min(620px,80dvh)] sm:w-[392px] sm:rounded-[18px]"
          >
            <div className="flex items-center gap-3 border-b border-line bg-surface px-4 py-3">
              <SlideyFace className="h-10 w-10 shrink-0" label="Slidey, AI assistant" />
              <div className="min-w-0 flex-1">
                <h2
                  id={titleId}
                  className="font-display flex items-center gap-1.5 text-lg font-medium text-ink"
                >
                  Slidey <AiBadge />
                </h2>
                <p className="text-xs text-muted">{PRIVACY}</p>
              </div>
              <button
                type="button"
                aria-label="Close Slidey"
                onClick={() => setOpen(false)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-ink hover:bg-surface-2"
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
            </div>
            <div
              ref={list}
              className="min-h-0 flex-1 overflow-y-auto px-4 py-4"
              data-testid="slidey-messages"
              aria-live="polite"
            >
              <ul className="flex flex-col gap-3">
                <li className="max-w-[90%] rounded-2xl rounded-bl-sm bg-surface px-3 py-2 text-sm text-ink">
                  {GREETING}
                </li>
                {messages.map((m) =>
                  m.role === 'user' ? (
                    <li
                      key={m.id}
                      data-testid="slidey-user"
                      className="max-w-[85%] self-end rounded-2xl rounded-br-sm bg-brand px-3 py-2 text-sm text-on-brand"
                    >
                      {m.text}
                    </li>
                  ) : (
                    <li key={m.id} data-testid="slidey-answer" data-source={m.source}>
                      <p className="max-w-[90%] rounded-2xl rounded-bl-sm bg-surface px-3 py-2 text-sm text-ink">
                        {m.text}
                      </p>
                      {m.tools && m.tools.length > 0 && (
                        <ul className="mt-2 flex flex-col gap-1.5">
                          {m.tools.map((t) => (
                            <ToolCard key={t.slug} tool={t} onOpen={() => setOpen(false)} />
                          ))}
                        </ul>
                      )}
                    </li>
                  ),
                )}
                {busy && (
                  <li
                    className="inline-flex w-fit items-center gap-1 rounded-2xl bg-surface px-3 py-2.5"
                    data-testid="slidey-thinking"
                  >
                    <span className="sr-only">Slidey is thinking</span>
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className="slidey-dot h-1.5 w-1.5 rounded-full bg-muted"
                        aria-hidden="true"
                      />
                    ))}
                  </li>
                )}
              </ul>
            </div>
            <div className="border-t border-line px-4 pt-3 pb-4">
              {messages.length === 0 && (
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {EXAMPLES.map((x) => (
                    <button
                      key={x}
                      type="button"
                      onClick={() => void send(x)}
                      className="rounded-full border border-line bg-surface px-3 py-1 text-xs text-ink hover:border-accent"
                    >
                      {x}
                    </button>
                  ))}
                </div>
              )}
              <form onSubmit={submit} className="flex gap-2">
                <label htmlFor={`${titleId}-input`} className="sr-only">
                  Message to Slidey
                </label>
                <input
                  ref={input}
                  id={`${titleId}-input`}
                  type="text"
                  autoComplete="off"
                  maxLength={MAX_INPUT}
                  placeholder="What do you want to change?"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  className="min-h-11 min-w-0 flex-1 rounded-[10px] border border-line-strong bg-surface px-3.5 text-sm text-ink placeholder:text-muted"
                />
                <button
                  type="submit"
                  disabled={busy || draft.trim() === ''}
                  aria-label="Send"
                  className="inline-flex min-h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-brand text-on-brand hover:bg-brand-hover disabled:opacity-50"
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
