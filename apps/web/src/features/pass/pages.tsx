'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Confetti } from '@/components/pricing/parts';
import { validEmail } from '@/components/pricing/BuyPanel';
import { PlanChip } from '@/components/PlanChip';
import { PLAN_LABEL } from '@/lib/pricing';
import { deviceLabel, PassError, passMessage } from './client';
import type { PassClient, PassDevice, PassState, PassStatus } from './client';
import { passClient } from './access';

const btnPrimary =
  'inline-flex min-h-11 items-center justify-center rounded-md bg-brand px-5 font-semibold text-on-brand hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60';
const btnSecondary =
  'inline-flex min-h-11 items-center justify-center rounded-md border border-line bg-surface px-5 font-medium text-ink hover:bg-surface-2 disabled:opacity-60';
const link = 'font-medium text-brand-text underline-offset-2 hover:underline';

const fmtDate = (iso: string): string => {
  const t = Date.parse(iso);
  return Number.isFinite(t)
    ? new Date(t).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'unknown';
};

function Card({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div className="relative rounded-lg border border-line bg-surface p-5" data-testid={testId}>
      {children}
    </div>
  );
}

function Problem({ problem }: { problem: { title: string; detail: string } }) {
  return (
    <div
      role="alert"
      className="rounded-md bg-danger-soft px-4 py-3 text-sm text-danger"
      data-testid="pass-problem"
    >
      <p className="font-semibold">{problem.title}</p>
      <p className="mt-0.5">{problem.detail}</p>
    </div>
  );
}

/** The gateway's pass client, read after mount (null: passes are not open on this site). */
function useClient(): PassClient | null | undefined {
  const [client, setClient] = useState<PassClient | null | undefined>(undefined);
  useEffect(() => setClient(passClient()), []);
  return client;
}

function NotOpen() {
  return (
    <Card testId="pass-not-open">
      <h2 className="text-lg font-semibold text-ink">Passes are not open yet</h2>
      <p className="mt-1 text-muted">
        During the beta every tool is free to use.{' '}
        <Link href="/pricing" className={link}>
          See the launch prices
        </Link>
        .
      </p>
    </Card>
  );
}

/** "Email me a link": always answers the same, so it never tells whether an email has a pass. */
export function RequestLink({ client, intro }: { client: PassClient; intro?: string }) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [problem, setProblem] = useState<{ title: string; detail: string } | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = email.trim();
    if (!validEmail(v))
      return setProblem({ title: 'Check your email', detail: 'Enter the email you paid with.' });
    setProblem(null);
    setState('busy');
    try {
      await client.requestLink(v);
      setState('sent');
    } catch (err) {
      setProblem(passMessage(err));
      setState('idle');
    }
  };
  if (state === 'sent')
    return (
      <p
        role="status"
        className="rounded-md bg-fixed-soft px-4 py-3 text-sm text-ink"
        data-testid="link-sent"
      >
        If there is an active pass for that email, a link is on its way. It works once and for a
        short time. Open it in the browser you want to connect.
      </p>
    );
  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      className="flex flex-col gap-3"
      data-testid="request-link"
    >
      {intro && <p className="text-sm text-muted">{intro}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor={`${id}-email`} className="sr-only">
          The email you paid with
        </label>
        <input
          id={`${id}-email`}
          type="email"
          autoComplete="email"
          placeholder="The email you paid with"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="min-h-11 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-ink placeholder:text-muted"
        />
        <button type="submit" className={btnSecondary} disabled={state === 'busy'}>
          {state === 'busy' ? 'Sending…' : 'Email me a link'}
        </button>
      </div>
      {problem && <Problem problem={problem} />}
    </form>
  );
}

/** "12 days left", "less than a day left". */
export function daysLeft(expiresAt: string, now = Date.now()): string {
  const d = Math.floor((Date.parse(expiresAt) - now) / 86_400_000);
  if (!Number.isFinite(d) || d < 1) return 'less than a day left';
  return `${d} ${d === 1 ? 'day' : 'days'} left`;
}

/**
 * "Max until <date>, then Premium until <date>" when a Max upgrade ends before the pass does;
 * null when one plan runs to the end.
 */
export function scheduleLine(status: PassStatus): string | null {
  if (status.schedule.length < 2) return null;
  return status.schedule
    .map((x, i) => `${i ? 'then ' : ''}${PLAN_LABEL[x.plan]} until ${fmtDate(x.until)}`)
    .join(', ');
}

/** One pass per browser: where to buy so a purchase extends a pass (shown on /pass). */
export const SEPARATE_PASS_NOTE =
  "A purchase from a browser that does not hold your pass creates a separate pass; to extend a pass, buy from a browser that holds it. A browser that holds someone else's pass adds the time to their pass, so buy your own from a browser of your own.";

/** Shown on /pass when this browser's pass has ended: buying here renews that same pass. */
function RenewPrompt() {
  return (
    <Card testId="pass-renew">
      <h2 className="text-lg font-semibold text-ink">Renew your pass</h2>
      <p className="mt-1 text-muted">
        Your pass has ended. Buy a new one from this browser and its time goes on this same pass,
        with your browsers still connected.
      </p>
      <p className="mt-4">
        <Link href="/pricing" className={btnPrimary}>
          Renew my pass
        </Link>
      </p>
    </Card>
  );
}

function StatusCard({ status }: { status: PassStatus }) {
  const { usage } = status;
  return (
    <Card testId="pass-status">
      {status.stale && (
        <p
          role="status"
          data-testid="pass-stale"
          className="mb-3 rounded-md bg-warn-soft px-3 py-2 text-sm text-ink"
        >
          We could not reach our server, so this is what this browser last saw. Your downloads stay
          open; try again in a few minutes for today’s numbers.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <PlanChip plan={status.plan} />
        <span className={`text-sm font-medium ${status.active ? 'text-fixed' : 'text-danger'}`}>
          {status.active ? 'Active' : 'Ended'}
        </span>
      </div>
      <h2 className="mt-2 text-xl font-semibold text-ink">{PLAN_LABEL[status.plan]} pass</h2>
      <p className="mt-1 text-muted" data-testid="pass-expiry">
        {status.active ? 'Valid until' : 'Ended on'} {fmtDate(status.expiresAt)}
        {status.active ? ` (${daysLeft(status.expiresAt)})` : ''}. No auto-renewal.
      </p>
      {status.active && scheduleLine(status) && (
        <p className="mt-1 text-sm text-ink" data-testid="pass-schedule">
          {scheduleLine(status)}.
        </p>
      )}
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted">AI runs today</dt>
          <dd className="font-semibold text-ink tabular-nums" data-testid="usage-runs">
            {usage.runs} of {usage.runsLimit}
          </dd>
        </div>
        <div>
          <dt className="text-muted">AI tokens today</dt>
          <dd className="font-semibold text-ink tabular-nums">
            {usage.tokens.toLocaleString('en-US')} of {usage.tokensLimit.toLocaleString('en-US')}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Browsers</dt>
          <dd className="font-semibold text-ink tabular-nums">
            {status.devices.used} of {status.devices.max}
          </dd>
        </div>
      </dl>
      {usage.resetsAt && (
        <p className="mt-2 text-xs text-muted">
          Today’s allowance starts again {fmtDate(usage.resetsAt)}.
        </p>
      )}
    </Card>
  );
}

function Devices({ client, onChange }: { client: PassClient; onChange: () => void }) {
  const [devices, setDevices] = useState<PassDevice[] | null>(null);
  const [problem, setProblem] = useState<{ title: string; detail: string } | null>(null);
  const load = useCallback(() => {
    client.devices().then(setDevices, (e) => setProblem(passMessage(e)));
  }, [client]);
  useEffect(load, [load]);
  const revoke = async (d: PassDevice) => {
    try {
      await client.revoke(d.id);
      if (d.current) client.forget();
      onChange();
      load();
    } catch (e) {
      setProblem(passMessage(e));
    }
  };
  return (
    <Card testId="pass-devices">
      <h2 className="text-lg font-semibold text-ink">Browsers using this pass</h2>
      {problem && (
        <div className="mt-3">
          <Problem problem={problem} />
        </div>
      )}
      {devices === null ? (
        <p className="mt-2 text-sm text-muted">Loading…</p>
      ) : (
        <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
          {devices.map((d) => (
            <li
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              data-testid="device"
            >
              <span className="min-w-0">
                <span className="font-medium text-ink">{d.label}</span>
                {d.current && <span className="ml-2 text-xs text-fixed">This browser</span>}
                <span className="block text-xs text-muted">
                  Added {fmtDate(d.createdAt)}
                  {d.lastSeenAt ? `, last used ${fmtDate(d.lastSeenAt)}` : ''}
                </span>
              </span>
              <button
                type="button"
                onClick={() => void revoke(d)}
                className="rounded-md border border-line px-3 py-1 text-sm text-ink hover:bg-surface-2"
                aria-label={`Remove ${d.label}${d.current ? ' (this browser)' : ''}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** `/pass`: this browser's pass, today's use, its browsers, and links for other devices. */
export function PassManager() {
  const client = useClient();
  const [status, setStatus] = useState<PassStatus | null | undefined>(undefined);
  const [problem, setProblem] = useState<{ title: string; detail: string } | null>(null);
  const [note, setNote] = useState('');
  const load = useCallback(
    (fresh: boolean) => {
      if (!client) return;
      client.status(fresh).then(setStatus, (e) => {
        setStatus(null);
        setProblem(passMessage(e));
      });
    },
    [client],
  );
  useEffect(() => load(true), [load]);
  // the gateway's own word on this browser's pass (`expired` asks to renew)
  const [health, setHealth] = useState<PassState | null>(null);
  useEffect(() => {
    if (!client) return;
    let live = true;
    void client.health().then((h) => live && setHealth(h.pass));
    return () => {
      live = false;
    };
  }, [client]);

  if (client === undefined) return <p className="text-muted">Loading…</p>;
  if (client === null) return <NotOpen />;
  if (status === undefined) return <p className="text-muted">Checking this browser…</p>;

  const reset = async () => {
    try {
      await client.reset();
      setNote('This browser has a new key. The old one no longer works anywhere.');
      load(true);
    } catch (e) {
      setProblem(passMessage(e));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {problem && <Problem problem={problem} />}
      {((status && !status.active) || health === 'expired') && <RenewPrompt />}
      {status ? (
        <>
          <StatusCard status={status} />
          <Devices client={client} onChange={() => load(true)} />
          <Card>
            <h2 className="text-lg font-semibold text-ink">This browser’s key</h2>
            <p className="mt-1 text-sm text-muted">
              If you think someone else has used this browser’s key, make a new one. Only this
              browser is affected.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <button type="button" onClick={() => void reset()} className={btnSecondary}>
                Make a new key for this browser
              </button>
              <button
                type="button"
                onClick={() => {
                  client.forget();
                  setStatus(null);
                }}
                className={btnSecondary}
              >
                Disconnect this browser
              </button>
            </div>
            {note && (
              <p role="status" className="mt-3 text-sm text-fixed">
                {note}
              </p>
            )}
          </Card>
          <Card>
            <h2 className="text-lg font-semibold text-ink">Use your pass on another device</h2>
            <div className="mt-2">
              <RequestLink
                client={client}
                intro="We email a one-time link to the address you paid with. Open it on the other device."
              />
            </div>
          </Card>
        </>
      ) : (
        <Card testId="no-pass">
          <h2 className="text-lg font-semibold text-ink">No pass in this browser</h2>
          <p className="mt-1 text-muted">
            Bought a pass on another device? Get a link by email to connect this browser. New here?{' '}
            <Link href="/pricing" className={link}>
              See the launch prices
            </Link>
            .
          </p>
          <div className="mt-4">
            <RequestLink client={client} />
          </div>
        </Card>
      )}
      <p className="text-sm text-muted" data-testid="pass-separate-note">
        {SEPARATE_PASS_NOTE}
      </p>
    </div>
  );
}

/** The checkout reference in the return URL (the name the payment provider uses). */
export function sessionFromQuery(search: string): string | null {
  const q = new URLSearchParams(search);
  for (const k of [
    'session',
    'session_id',
    'checkout_session_id',
    'payment_id',
    'subscription_id',
  ]) {
    const v = q.get(k);
    if (v && /^[\w-]{4,200}$/.test(v)) return v;
  }
  return null;
}

/**
 * The payment provider's own word on the payment, when it adds one to the return address
 * (`status=failed`, `cancelled`, ...). Only a clear failure is read; anything else is confirmed
 * by the claim itself (unverified against Dodo until test keys exist: docs/payments.md).
 */
export function paymentFailed(search: string): boolean {
  const v = new URLSearchParams(search).get('status')?.toLowerCase() ?? '';
  return /^(failed|failure|cancelled|canceled|declined|expired|abandoned)$/.test(v);
}

/** How often and how long the welcome page asks whether the payment arrived. */
export const CLAIM_POLL_MS = 2000;
export const CLAIM_POLL_TRIES = 30;

/**
 * The wait before ask `n + 1`: 1.5 times `base` at first, growing by half of `base` per ask up
 * to 5 times (3 s, 4 s, ... 10 s), so the asks stay well under the gateway's 20 a minute per IP
 * (shared by everyone behind one mobile network address) and go on for about 4 minutes.
 */
export const claimDelay = (n: number, base = CLAIM_POLL_MS): number =>
  Math.round(base * Math.min(5, 1.5 + n / 2));

function Success({
  status,
  connected = false,
  extended = false,
  children,
}: {
  status: PassStatus | null;
  /** The payment added its time to the pass this browser already holds. */
  extended?: boolean;
  /** Connected with an emailed link (not straight after a payment). */
  connected?: boolean;
  children?: ReactNode;
}) {
  return (
    <Card testId="pass-ready">
      <Confetti />
      <p className="inline-flex items-center gap-1.5 text-sm text-fixed">
        <span className="h-1.5 w-1.5 rounded-full bg-fixed" aria-hidden="true" />
        {connected ? 'Browser connected' : 'Payment received'}
      </p>
      <h2
        tabIndex={-1}
        className="mt-1 text-2xl font-bold text-ink focus:outline-none"
        data-focus-heading
        data-testid="pass-ready-title"
      >
        {extended
          ? 'Your pass was extended'
          : status
            ? `Your ${PLAN_LABEL[status.plan]} pass is ready`
            : 'Your pass is ready'}
      </h2>
      <p className="mt-2 text-muted">
        {extended ? (
          <>
            The new time went on the pass this browser already holds
            {status ? `, now valid until ${fmtDate(status.expiresAt)}` : ''}. Your other browsers
            stay connected.
          </>
        ) : (
          <>
            This browser is connected and remembers your pass.
            {connected
              ? ''
              : ' To use it on another device, open the link in the email we sent you.'}
            {status ? ` Valid until ${fmtDate(status.expiresAt)}.` : ''}
          </>
        )}
      </p>
      {status && scheduleLine(status) && (
        <p className="mt-2 text-sm text-ink" data-testid="pass-schedule">
          {scheduleLine(status)}.
        </p>
      )}
      {children}
      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <Link href="/tools/make-it-professional" className={btnPrimary}>
          Make a deck professional
        </Link>
        <Link href="/pass" className={btnSecondary}>
          Your pass
        </Link>
      </div>
    </Card>
  );
}

/** `/pass/welcome`: after payment, binds this browser to the pass (polls until it is paid). */
export function WelcomeClaim({ wait = CLAIM_POLL_MS }: { wait?: number }) {
  const client = useClient();
  const [state, setState] = useState<
    | { s: 'waiting' }
    | { s: 'done'; status: PassStatus | null; extended?: boolean }
    | { s: 'timeout' }
    | { s: 'missing' }
    | { s: 'notPaid' }
    | { s: 'error'; problem: { title: string; detail: string } }
  >({ s: 'waiting' });
  const [round, setRound] = useState(0);
  // read once, then taken out of the address bar (it is a secret that binds a browser)
  const session = useRef<string | null | undefined>(undefined);
  const failed = useRef(false);
  useEffect(() => {
    if (client === undefined) return;
    if (session.current === undefined) {
      failed.current = paymentFailed(location.search);
      session.current = sessionFromQuery(location.search);
      if (session.current || failed.current) history.replaceState(null, '', location.pathname);
    }
    if (failed.current) return setState({ s: 'notPaid' });
    const id = session.current;
    if (client === null || !id) return setState({ s: 'missing' });
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const label = deviceLabel(navigator.userAgent);
    const ask = async (n: number) => {
      try {
        const r = await client.claim(id, label);
        if (!live) return;
        if (!r.pending) return setState({ s: 'done', status: r.status, extended: r.extended });
        if (n + 1 >= CLAIM_POLL_TRIES) return setState({ s: 'timeout' });
        timer = setTimeout(() => void ask(n + 1), claimDelay(n, wait));
      } catch (e) {
        if (!live) return;
        // claimed already, by this very browser: show the pass
        if (e instanceof PassError && e.code === 'ALREADY_CLAIMED' && client.token()) {
          const status = await client.status(true).catch(() => null);
          if (live && status) return setState({ s: 'done', status });
        }
        // no paid checkout behind this address (failed, cancelled or never paid)
        if (e instanceof PassError && e.code === 'NOT_FOUND') return setState({ s: 'notPaid' });
        if (live)
          setState({
            s: 'error',
            problem:
              e instanceof PassError && e.code === 'DEVICE_LIMIT'
                ? {
                    title: 'This pass is already in 3 browsers',
                    detail:
                      'Your payment went through and your pass is safe. To use it here, remove a browser on the Your pass page of one of them, then open the link in the email we sent you.',
                  }
                : passMessage(e),
          });
      }
    };
    void ask(0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, wait, round]);

  return (
    <div data-testid="welcome" data-state={state.s}>
      <p className="sr-only" role="status" aria-live="polite">
        {state.s === 'waiting'
          ? 'Confirming your payment…'
          : state.s === 'done'
            ? state.extended
              ? 'Your pass was extended.'
              : 'Your pass is ready.'
            : ''}
      </p>
      {state.s === 'waiting' && (
        <Card testId="claim-waiting">
          <p className="flex items-center gap-3 text-ink">
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-brand"
              aria-hidden="true"
            />
            Confirming your payment. This usually takes a few seconds…
          </p>
        </Card>
      )}
      {state.s === 'done' && <Success status={state.status} extended={state.extended === true} />}
      {state.s === 'timeout' && (
        <Card testId="claim-timeout">
          <h2 className="text-lg font-semibold text-ink">Your payment is still being confirmed</h2>
          <p className="mt-1 text-muted">
            This can take a minute or two. Check again in a moment, or open the link in the email we
            send you once it is confirmed. You were not charged twice.
          </p>
          <p className="mt-4">
            <button
              type="button"
              onClick={() => {
                setState({ s: 'waiting' });
                setRound((r) => r + 1);
              }}
              className={btnSecondary}
            >
              Check again
            </button>
            <Link href="/pricing" className={btnSecondary}>
              Back to pricing
            </Link>
          </p>
        </Card>
      )}
      {state.s === 'notPaid' && (
        <Card testId="claim-not-paid">
          <h2 className="text-lg font-semibold text-ink">The payment was not completed</h2>
          <p className="mt-1 text-muted">
            Nothing was charged for this checkout, or it was cancelled. You can try again; if money
            left your account, write to us and we will sort it out.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Link href="/pricing" className={btnPrimary}>
              Back to pricing
            </Link>
            <Link href="/help" className={btnSecondary}>
              Write to us
            </Link>
          </div>
        </Card>
      )}
      {state.s === 'missing' && (
        <Card testId="claim-missing">
          <h2 className="text-lg font-semibold text-ink">Nothing to confirm here</h2>
          <p className="mt-1 text-muted">
            This page opens after a payment. Already paid?{' '}
            <Link href="/pass" className={link}>
              Connect this browser by email
            </Link>
            .
          </p>
        </Card>
      )}
      {state.s === 'error' && (
        <div className="flex flex-col gap-4">
          <Problem problem={state.problem} />
          <p className="text-muted">
            <Link href="/pass" className={link}>
              Get a link by email
            </Link>{' '}
            or{' '}
            <Link href="/help" className={link}>
              write to us
            </Link>
            .
          </p>
        </div>
      )}
    </div>
  );
}

/** The link token from the URL fragment (`#t=<token>`), never sent to any server. */
export function tokenFromHash(hash: string): string | null {
  const t = new URLSearchParams(hash.replace(/^#/, '')).get('t');
  return t && /^[\w-]{16,300}$/.test(t) ? t : null;
}

/** `/pass/connect#t=...`: connects this browser with an emailed link (after a click). */
export function ConnectLink() {
  const client = useClient();
  const id = useId();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [label, setLabel] = useState('');
  const [state, setState] = useState<
    | { s: 'ready' }
    | { s: 'busy' }
    | { s: 'done'; status: PassStatus | null; signedOut: number | boolean }
    | { s: 'error'; error: unknown }
  >({ s: 'ready' });
  useEffect(() => {
    const t = tokenFromHash(location.hash);
    setToken(t);
    setLabel(deviceLabel(navigator.userAgent));
    // keep the token out of the history and of anything that copies the address
    if (location.hash) history.replaceState(null, '', location.pathname);
  }, []);

  if (client === undefined || token === undefined) return <p className="text-muted">Loading…</p>;
  if (client === null) return <NotOpen />;
  if (state.s === 'done')
    return (
      <Success status={state.status} connected>
        {state.signedOut !== false && state.signedOut !== 0 && (
          <p className="mt-2 text-sm text-ink" data-testid="signed-out">
            {typeof state.signedOut === 'number'
              ? `${state.signedOut} other ${state.signedOut === 1 ? 'browser was' : 'browsers were'} signed out of your pass.`
              : 'Your other browsers were signed out of your pass.'}{' '}
            Connect them again with a new link when you need them.
          </p>
        )}
      </Success>
    );
  if (!token)
    return (
      <Card testId="connect-missing">
        <h2 className="text-lg font-semibold text-ink">This link is incomplete</h2>
        <p className="mt-1 mb-4 text-muted">
          Open the link from the email exactly as it is, or ask for a new one.
        </p>
        <RequestLink client={client} />
      </Card>
    );

  const connect = async (e: FormEvent) => {
    e.preventDefault();
    setState({ s: 'busy' });
    try {
      const r = await client.redeem(token, label.trim().slice(0, 60) || 'Browser');
      setState({ s: 'done', ...r });
    } catch (err) {
      setState({ s: 'error', error: err });
    }
  };
  const code = state.s === 'error' && state.error instanceof PassError ? state.error.code : null;
  return (
    <Card testId="connect">
      <h2 className="text-lg font-semibold text-ink">Connect this browser to your pass</h2>
      <p className="mt-1 text-muted">
        This browser will remember your pass. A pass works in up to 3 browsers; you can remove one
        at any time on the Your pass page.
      </p>
      <form onSubmit={(e) => void connect(e)} className="mt-4 flex flex-col gap-3">
        <label htmlFor={`${id}-label`} className="text-sm font-medium text-ink">
          Name for this browser
        </label>
        <input
          id={`${id}-label`}
          value={label}
          maxLength={60}
          onChange={(e) => setLabel(e.target.value)}
          className="min-h-11 rounded-md border border-line bg-surface px-3 text-ink"
        />
        <div>
          <button
            type="submit"
            className={btnPrimary}
            disabled={state.s === 'busy'}
            data-testid="connect-button"
          >
            {state.s === 'busy' ? 'Connecting…' : 'Connect this browser'}
          </button>
        </div>
      </form>
      {state.s === 'error' && (
        <div className="mt-4 flex flex-col gap-3">
          <Problem problem={passMessage(state.error)} />
          {code === 'DEVICE_LIMIT' && (
            <p className="text-sm text-muted">
              <Link href="/pass" className={link}>
                Go to Your pass
              </Link>{' '}
              on a browser that already uses it to remove one.
            </p>
          )}
          {code === 'BAD_LINK' && <RequestLink client={client} />}
        </div>
      )}
    </Card>
  );
}
