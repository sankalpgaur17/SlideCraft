import { PRICING } from '@/lib/pricing';
import type { Plan, Tier } from '@/lib/pricing';
import { LIVE_TOOLS } from '@/lib/tools';

/** Live tools that need exactly this tier, by name. */
export const toolsOf = (tier: Tier): string[] =>
  LIVE_TOOLS.filter((t) => t.plan === tier).map((t) => t.name);

export const PLAN_COPY: Record<Plan, { tagline: string; features: string[] }> = {
  premium: {
    tagline: 'Clean, professional decks',
    features: [
      'Every fix and check tool, downloads included',
      'Make it professional in one click',
      'AI writing: Tighten text, Tone, Better titles, Alt text',
      'AI check on the fix tools',
      `Generous AI usage that renews every ${PRICING.aiWindowHours} hours`,
      `Up to ${PRICING.devices} browsers`,
    ],
  },
  max: {
    tagline: 'Everything, with the heavy AI',
    features: [
      'Everything in Premium',
      'Translate into 10 languages',
      'Speaker notes and Data to chart',
      'Brand compliance',
      `The most AI usage, renews every ${PRICING.aiWindowHours} hours`,
      `Up to ${PRICING.devices} browsers`,
    ],
  },
};

/** One row of the comparison table: what each tier gets (true, false or a short word). */
export interface CompareRow {
  label: string;
  detail?: string;
  free: boolean | string;
  premium: boolean | string;
  max: boolean | string;
}

export const COMPARE: CompareRow[] = [
  {
    label: 'Free file tools',
    detail: toolsOf('free').join(', '),
    free: true,
    premium: true,
    max: true,
  },
  {
    label: 'Fix and check tools',
    detail: LIVE_TOOLS.filter((t) => t.plan === 'premium' && t.category !== 'ai')
      .map((t) => t.name)
      .join(', '),
    free: 'Preview',
    premium: true,
    max: true,
  },
  {
    label: 'AI writing',
    detail: LIVE_TOOLS.filter((t) => t.plan === 'premium' && t.category === 'ai')
      .map((t) => t.name)
      .join(', '),
    free: false,
    premium: true,
    max: true,
  },
  { label: 'AI check on the fix tools', free: false, premium: true, max: true },
  { label: 'Translate, Speaker notes, Data to chart', free: false, premium: false, max: true },
  { label: 'Brand compliance', free: 'Preview', premium: 'Preview', max: true },
  {
    label: `AI usage, renews every ${PRICING.aiWindowHours} hours`,
    free: false,
    premium: 'Generous',
    max: 'Most',
  },
  {
    label: 'Browsers per pass',
    free: false,
    premium: String(PRICING.devices),
    max: String(PRICING.devices),
  },
  { label: 'Your files stay on your device', free: true, premium: true, max: true },
];

export const PRICING_FAQ = [
  {
    q: 'Is my file uploaded?',
    a: 'No. Every tool runs in your browser and your deck stays on your device. The AI tools send only the text they work on (or the pictures, for Alt text) to our AI, and it is not stored. Paying changes nothing about this.',
  },
  {
    q: 'Do I need an account?',
    a: 'No. There is no sign-up and no password. Your pass is tied to the email you enter at checkout, and this browser keeps a private key to it.',
  },
  {
    q: 'Can I use my pass on other devices?',
    a: `Yes, in up to ${PRICING.devices} browsers. Ask for a link on the Your pass page: we email it to the address you paid with, and opening it connects that browser. You can remove a browser at any time.`,
  },
  {
    q: 'Does it renew on its own?',
    a: 'No. Every pass is a one-time payment for a fixed time (24 hours, 30 days or 365 days). Nothing is charged again unless you buy again. A purchase from a browser that does not hold your pass creates a separate pass; to extend a pass, buy from a browser that holds it.',
  },
  {
    q: 'How much AI can I use?',
    a: `Generous AI usage that renews every ${PRICING.aiWindowHours} hours: the time starts with your first AI use, and when it ends your usage starts again from zero. Max allows about two and a half times as much as Premium. Your pass page and the AI tools show how much you have used as a percentage, and when it renews. Month and year passes also have a fair-use cap over 30 days.`,
  },
  {
    q: 'How do I upgrade from Premium to Max?',
    a: 'Buy Max from a browser that holds your Premium pass. A Max day or month pass is a temporary upgrade: you get Max for that time, then your pass is Premium again until its own end. A Max year pass makes the pass Max from now on, for a year. Buying the same plan again adds its time after the time you already have, and buying Premium on a Max pass starts when the Max time ends, so none of it is lost.',
  },
  {
    q: 'What about refunds?',
    a: 'Our refund policy will be published here before payments open. If anything goes wrong with a payment, write to us and we will help.',
  },
  {
    q: 'Are taxes included?',
    a: 'Yes. Prices include taxes such as GST. Payments are handled by Dodo Payments, our merchant of record, who sends your receipt.',
  },
  {
    q: 'What is the launch offer?',
    a: 'Early-bird prices for our first customers, shown against the regular price. If the offer gets an end date, a countdown on this page shows it.',
  },
] as const;
