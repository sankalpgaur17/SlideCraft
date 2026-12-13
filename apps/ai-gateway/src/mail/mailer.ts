import type { FetchLike } from '@slidecraft/ai-providers';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Sends e-mail (Resend today). Failures throw; callers never log the address or the body. */
export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** Keeps mails in memory (tests). */
export class FakeMailer implements Mailer {
  readonly sent: Mail[] = [];
  fail = false;
  send(mail: Mail): Promise<void> {
    if (this.fail) return Promise.reject(new Error('mail down'));
    this.sent.push(mail);
    return Promise.resolve();
  }
}

/** Resend (https://resend.com/docs/api-reference/emails/send-email). */
export class ResendMailer implements Mailer {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetchFn: FetchLike = (input, init) => fetch(input, init),
  ) {}

  async send(mail: Mail): Promise<void> {
    const res = await this.fetchFn('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: this.from,
        to: [mail.to],
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      }),
    });
    if (!res.ok) throw new Error(`mail failed (${res.status})`);
  }
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const page = (title: string, paras: string[], link?: { href: string; label: string }): string =>
  `<!doctype html><html><body style="font-family:Arial,sans-serif;line-height:1.5;color:#111;max-width:560px;margin:auto;padding:16px">` +
  `<h1 style="font-size:20px">${esc(title)}</h1>` +
  paras.map((p) => `<p>${esc(p)}</p>`).join('') +
  (link
    ? `<p><a href="${esc(link.href)}" style="display:inline-block;background:#111;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">${esc(link.label)}</a></p>` +
      `<p style="font-size:13px;color:#555">Or paste this address into your browser: ${esc(link.href)}</p>`
    : '') +
  `<p style="font-size:13px;color:#555">SlideDeck, slidedeck.in. You get this e-mail because this address bought a SlideDeck pass. Never forward it: the link works once.</p>` +
  `</body></html>`;

const PLAN_NAMES = { premium: 'Premium', max: 'Max' } as const;

/** The receipt after a payment, with a link to connect a browser. */
export function receiptMail(a: {
  to: string;
  plan: 'premium' | 'max';
  expiresAt: number;
  connectUrl: string;
  /** When the time bought starts, if later than now (Premium bought while Max runs). */
  startsAt?: number;
}): Mail {
  const until = new Date(a.expiresAt).toUTCString();
  const plan = PLAN_NAMES[a.plan];
  const paras = [
    a.startsAt !== undefined
      ? `Thank you. Your SlideDeck ${plan} time starts ${new Date(a.startsAt).toUTCString()} and lasts until ${until}, after the higher plan you have now. It does not renew by itself.`
      : `Thank you. Your SlideDeck ${plan} pass is active until ${until}. It does not renew by itself.`,
    'The browser you paid in is connected already. To use the pass in another browser (up to 3), open the link below there. It works once, for 24 hours; you can ask for a new one on slidedeck.in/pass.',
  ];
  return {
    to: a.to,
    subject: `Your SlideDeck ${plan} pass`,
    text: `${paras.join('\n\n')}\n\nConnect a browser: ${a.connectUrl}\n`,
    html: page(`Your SlideDeck ${plan} pass`, paras, {
      href: a.connectUrl,
      label: 'Connect a browser',
    }),
  };
}

/**
 * To the owner (`OWNER_ALERT_EMAIL`): a payment was taken but made no pass, so it should be
 * refunded. Only the payment id and the facts the provider sent, never the buyer's address.
 */
export function alertMail(a: {
  to: string;
  paymentRef: string;
  reason: string;
  productId?: string | undefined;
  currency?: string | undefined;
  amount?: number | undefined;
}): Mail {
  const paras = [
    `A payment was taken but made no pass (${a.reason}). Find it in the Dodo dashboard and refund it (docs/payments.md, "Payments the gateway refuses").`,
    `Payment: ${a.paymentRef}. Product: ${a.productId ?? 'unknown'}. Amount: ${a.amount ?? 'unknown'} ${a.currency ?? ''} (minor units).`,
  ];
  return {
    to: a.to,
    subject: 'SlideDeck: a payment made no pass',
    text: `${paras.join('\n\n')}\n`,
    html: page('A payment made no pass', paras),
  };
}

/** Links asked for on the site: connect this browser, or start over (manage). */
export function linksMail(a: { to: string; connectUrl: string; manageUrl: string }): Mail {
  const paras = [
    'Someone (we hope you) asked for a link to use your SlideDeck pass in another browser. Open the first link in that browser. Both links work once, for 30 minutes.',
    'All 3 browsers in use and none of them at hand? The second link connects this browser and signs out all the others.',
    'Did not ask? Ignore this e-mail; nothing changes.',
  ];
  return {
    to: a.to,
    subject: 'Your SlideDeck pass link',
    text: `${paras.join('\n\n')}\n\nConnect this browser: ${a.connectUrl}\n\nSign out the others and connect this browser: ${a.manageUrl}\n`,
    html: page('Your SlideDeck pass link', paras, {
      href: a.connectUrl,
      label: 'Connect this browser',
    }).replace(
      '</body>',
      `<p><a href="${esc(a.manageUrl)}">Sign out the others and connect this browser</a></p></body>`,
    ),
  };
}
