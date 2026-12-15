'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { BuyPanel } from '@/components/pricing/BuyPanel';
import { CurrencySwitch, PeriodTabs } from '@/components/pricing/parts';
import { usePricing } from '@/components/pricing/use-pricing';
import { currentPrice, discountPercent, formatPrice, PLAN_LABEL, PLANS } from '@/lib/pricing';
import type { Period, Plan, Tier } from '@/lib/pricing';
import { tierCovers, toolForPath } from '@/lib/tools';
import { passClient, useAccess } from './access';
import type { PassStatus } from './client';
import { renewsIn } from './usage';

/**
 * The AI usage of a pass in its window: a percentage bar and when it renews (never run counts).
 * `compact`: the small one next to an AI tool's Run button.
 */
export function UsageMeter({
  usage,
  compact = false,
}: {
  usage: PassStatus['usage'];
  compact?: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const renew = renewsIn(usage.windowEndsAt, now);
  const full = usage.percent >= 100;
  const bar = full ? 'bg-danger' : usage.percent >= 80 ? 'bg-warn' : 'bg-brand';
  const line = renew
    ? `${full ? 'Used up for now, ' : ''}${full ? renew : renew[0]!.toUpperCase() + renew.slice(1)}.`
    : `Nothing used. It renews every ${usage.windowHours} hours, counted from your first AI use.`;
  return (
    <div
      data-testid="ai-usage"
      data-percent={usage.percent}
      className={compact ? 'w-full max-w-xs text-xs' : 'text-sm'}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-muted">AI usage</span>
        <span className="font-semibold text-ink tabular-nums">{usage.percent}% used</span>
      </div>
      <div
        role="progressbar"
        aria-label="AI usage"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={usage.percent}
        aria-valuetext={`${usage.percent}% used, ${renew ?? 'nothing used'}`}
        className={`mt-1 overflow-hidden rounded-full bg-surface-2 ${compact ? 'h-1.5' : 'h-2'}`}
      >
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${usage.percent}%` }} />
      </div>
      <p className="mt-1 text-muted" data-testid="ai-usage-renews">
        {line}
      </p>
    </div>
  );
}

/**
 * This browser's AI usage (null without an active pass): read once, and again (from the gateway,
 * not the session cache) each time `key` changes, for example after an AI run.
 */
export function usePassUsage(key: unknown): {
  usage: PassStatus['usage'] | null;
  plan: Plan | null;
} {
  const [state, setState] = useState<{ usage: PassStatus['usage'] | null; plan: Plan | null }>({
    usage: null,
    plan: null,
  });
  const first = useRef(true);
  useEffect(() => {
    const c = passClient();
    if (!c?.token()) return;
    let live = true;
    const fresh = !first.current;
    first.current = false;
    c.status(fresh).then(
      (s) =>
        live &&
        setState(s?.active ? { usage: s.usage, plan: s.plan } : { usage: null, plan: null }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [key]);
  return state;
}

/** The plan the current tool page needs (free outside tool pages). */
export function usePagePlan(): Tier {
  const path = usePathname();
  return toolForPath(path ?? '')?.plan ?? 'free';
}

/**
 * The upgrade dialog: both plans (or only Max when the tool needs it) with the early-bird price,
 * the pass length, the currency, and the email + Buy form. A native modal `<dialog>` (focus kept
 * inside, Esc closes).
 */
export function UpgradeDialog({
  open,
  onClose,
  need,
  title,
  lead,
  usage,
}: {
  open: boolean;
  onClose: () => void;
  need: Plan;
  title: string;
  lead: string;
  /** This pass's AI usage: shown when it is used up (100%). */
  usage?: PassStatus['usage'] | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { pricing, currency, setCurrency, now } = usePricing();
  const [period, setPeriod] = useState<Period>('month');
  const [plan, setPlan] = useState<Plan>(need === 'max' ? 'max' : 'premium');
  // a pass that ended in this browser: buying here renews it (the checkout sends its key)
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!open) return;
    const c = passClient();
    if (!c?.token()) return;
    let live = true;
    void c.health().then((h) => live && setExpired(h.pass === 'expired'));
    return () => {
      live = false;
    };
  }, [open]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal?.();
    if (!open && d.open) d.close();
  }, [open]);
  const plans = PLANS.filter((p) => tierCovers(p, need));
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="upgrade-title"
      data-testid="upgrade-dialog"
      className="m-auto w-[min(560px,calc(100vw-24px))] rounded-[18px] border border-line-strong bg-surface p-0 text-ink shadow-(--shadow-lg) backdrop:bg-ink/40"
    >
      <div className="relative p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 inline-flex h-9 w-9 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-ink"
        >
          <svg
            width="16"
            height="16"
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
        <p className="inline-flex items-center gap-2 text-sm font-medium text-ink">
          <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
          Launch offer
        </p>
        <h2 id="upgrade-title" className="font-display mt-1 pr-8 text-2xl font-medium text-ink">
          {title}
        </h2>
        <p className="mt-1 text-sm text-muted">{lead}</p>
        {usage && usage.percent >= 100 && (
          <div className="mt-3 rounded-md bg-surface-2 px-3 py-2">
            <UsageMeter usage={usage} compact />
          </div>
        )}
        {expired && (
          <p
            className="mt-3 rounded-md bg-warn-soft px-3 py-2 text-sm text-ink"
            data-testid="upgrade-renew"
          >
            Your pass has ended. Buy here to renew it: the new time goes on the pass in this
            browser.
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <PeriodTabs value={period} onChange={setPeriod} compact />
          <CurrencySwitch value={currency} onChange={setCurrency} />
        </div>
        <div
          className="mt-4 grid gap-3 sm:grid-cols-2"
          role="radiogroup"
          aria-label="Plan"
          data-pay
        >
          {plans.map((p) => {
            const price = currentPrice(pricing.prices[currency][p][period], pricing, now);
            const off = discountPercent(price);
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={plan === p}
                onClick={() => setPlan(p)}
                className={`flex flex-col items-start rounded-xl border-2 p-4 text-left ${
                  plan === p ? 'border-accent bg-brand-soft/50' : 'border-line hover:bg-surface-2'
                }`}
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="font-bold text-ink">{PLAN_LABEL[p]}</span>
                  {off > 0 && (
                    <span className="rounded-full bg-brand-soft px-2 py-px text-[11px] font-semibold text-brand-text">
                      {off}% off
                    </span>
                  )}
                </span>
                <span className="font-display mt-1 text-3xl font-medium text-ink tabular-nums">
                  {formatPrice(price.price, currency)}
                </span>
                {price.list > price.price && (
                  <s className="text-sm text-muted tabular-nums">
                    {formatPrice(price.list, currency)}
                  </s>
                )}
              </button>
            );
          })}
        </div>
        <div className="mt-4">
          <BuyPanel plan={plan} period={period} currency={currency} pricing={pricing} now={now} />
        </div>
        <p className="mt-3 text-sm text-muted">
          <Link
            href="/pricing"
            className="font-medium text-brand-text underline-offset-2 hover:underline"
          >
            Compare plans
          </Link>{' '}
          ·{' '}
          <Link
            href="/pass"
            className="font-medium text-brand-text underline-offset-2 hover:underline"
          >
            I already have a pass
          </Link>
        </p>
      </div>
    </dialog>
  );
}

/**
 * The download button of a tool's result. On a paid tool without the right pass (paywall on) it
 * becomes "Unlock download" and opens the upgrade dialog; the report above stays fully visible.
 */
export function DownloadAction({
  download,
  label,
  className,
}: {
  download: { url: string; name: string };
  label: string;
  className: string;
}) {
  const need = usePagePlan();
  const { access, unchecked } = useAccess(need);
  const [open, setOpen] = useState(false);
  if (access === 'open' || need === 'free')
    return (
      <>
        <a
          href={download.url}
          download={download.name}
          className={className}
          data-testid="download"
          data-cta
          aria-describedby="download-name"
        >
          {label}
        </a>
        {unchecked && need !== 'free' && (
          <p role="status" data-testid="pass-unchecked" className="self-center text-sm text-muted">
            We could not reach our server to check your pass, so your download stays open.
          </p>
        )}
      </>
    );
  return (
    <>
      <button
        type="button"
        className={className}
        data-testid="unlock-download"
        data-cta
        disabled={access === 'checking'}
        onClick={() => setOpen(true)}
      >
        {access === 'checking' ? 'Checking your pass…' : 'Unlock download'}
      </button>
      {access === 'locked' && (
        <UpgradeDialog
          open={open}
          onClose={() => setOpen(false)}
          need={need}
          title="Unlock your download"
          lead={`Your deck is ready and the report is yours to keep. Downloading it needs ${PLAN_LABEL[need]}${need === 'premium' ? ' or Max' : ''}. After paying, run the tool again here to download: your file never leaves your device.`}
        />
      )}
    </>
  );
}

/** Shown on an AI tool when this browser's pass does not allow it (or has none). */
export function PassNeeded({
  need,
  code,
  onReset,
}: {
  need: Plan;
  code: 'PASS_REQUIRED' | 'PLAN_TOO_LOW' | 'PASS_EXPIRED';
  onReset?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const title =
    code === 'PASS_EXPIRED' ? 'Your pass has ended' : `This tool is part of ${PLAN_LABEL[need]}`;
  const lead =
    code === 'PASS_EXPIRED'
      ? 'Get a new pass to keep using the AI tools. Nothing renews on its own.'
      : code === 'PLAN_TOO_LOW'
        ? 'Your pass does not include this tool. Max includes every tool.'
        : `Get ${PLAN_LABEL[need]}${need === 'premium' ? ' or Max' : ''} to use it. Nothing was sent to our AI.`;
  return (
    <div
      className="rounded-[14px] border border-line bg-surface p-5"
      data-testid="pass-needed"
      data-code={code}
    >
      <p className="inline-flex items-center gap-1.5 text-sm text-muted">
        <span className="rounded bg-brand-soft px-1.5 text-xs font-semibold text-brand-text">
          {PLAN_LABEL[need]}
        </span>
        Pass needed
      </p>
      <h2
        tabIndex={-1}
        data-focus-heading
        className="mt-1 text-xl font-semibold text-ink focus:outline-none"
      >
        {title}
      </h2>
      <p className="mt-2 text-muted">{lead}</p>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center justify-center rounded-md bg-brand px-5 font-semibold text-on-brand hover:bg-brand-hover"
        >
          Get {PLAN_LABEL[need]}
        </button>
        <Link
          href="/pass"
          className="inline-flex min-h-11 items-center justify-center rounded-md border border-line bg-surface px-5 font-medium text-ink hover:bg-surface-2"
        >
          I already have a pass
        </Link>
        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex min-h-11 items-center justify-center rounded-md px-5 font-medium text-muted hover:text-ink"
          >
            Start over
          </button>
        )}
      </div>
      <UpgradeDialog
        open={open}
        onClose={() => setOpen(false)}
        need={need}
        title={title}
        lead="Your file stays on your device. Only the text the tool works on goes to our AI."
      />
    </div>
  );
}
