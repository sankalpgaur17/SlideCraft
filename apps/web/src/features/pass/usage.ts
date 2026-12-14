// AI usage of a pass: a window of some hours (pricing.json `aiWindowHours`) that starts with the
// first AI use and renews when it ends. Shown as a percentage, never as run counts.

/** "renews in 2 h 10 min" until `endsAt`; null when no window runs (or the time is unreadable). */
export function renewsIn(endsAt: string | null | undefined, now = Date.now()): string | null {
  const t = endsAt ? Date.parse(endsAt) : NaN;
  if (!Number.isFinite(t)) return null;
  const min = Math.ceil((t - now) / 60_000);
  if (t <= now) return 'renews now';
  if (t - now < 60_000) return 'renews in less than a minute';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `renews in ${[h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ')}`;
}

/** "3:40 pm" (with " on 12 Dec" when not today), in the viewer's time zone; null when unknown. */
export function renewsAt(iso: string | null | undefined, now = Date.now()): string | null {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  const time = d
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    .replace(/\s?([AP])M$/i, (_, x: string) => ` ${x.toLowerCase()}m`);
  const sameDay = d.toDateString() === new Date(now).toDateString();
  return sameDay
    ? time
    : `${time} on ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
}

/** A date like "14 Jan" (for the 30 day cap); null when unknown. */
export function shortDate(iso: string | null | undefined): string | null {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t)
    ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
    : null;
}

/** The plain message of a used-up AI allowance (the 6 hour window or the 30 day cap). */
export function limitMessage(
  limit: string | undefined,
  resetsAt: string | undefined,
  windowHours: number,
): { title: string; detail: string } {
  if (limit === 'MONTHLY_CAP' || limit === 'monthly') {
    const on = shortDate(resetsAt);
    return {
      title: 'You have reached the 30 day AI limit',
      detail: `Month and year passes have a fair-use cap on AI over 30 days. It frees up again${on ? ` on ${on}` : ' within 30 days'}.`,
    };
  }
  const at = renewsAt(resetsAt);
  return {
    title: 'Your AI usage is used up for now',
    detail: at
      ? `Your AI usage renews at ${at} (it renews every ${windowHours} hours).`
      : `Your AI usage renews within ${windowHours} hours.`,
  };
}
