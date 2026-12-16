import { PRICING } from '@/lib/pricing';
import type { Plan, Tier } from '@/lib/pricing';
import { LIVE_TOOLS } from '@/lib/tools';

/** Live tools that need exactly this tier, by name. */
export const toolsOf = (tier: Tier): string[] =>
  LIVE_TOOLS.filter((t) => t.plan === tier).map((t) => t.name);

/** Each plan card: one tagline and five short bullets. */
export const PLAN_COPY: Record<Plan, { tagline: string; features: string[] }> = {
  premium: {
    tagline: 'Clean, professional decks with AI writing',
    features: [
      'Make it professional in one click',
      'Every fix and check tool, with downloads',
      'AI writing: Tighten text, Tone',
      'AI check on the fix tools',
      'Generous AI usage that renews every 6 hours',
    ],
  },
  max: {
    tagline: 'Includes everything in Premium, with even more AI usage that renews every 6 hours',
    features: [
      'Translate into 10 languages',
      'Speaker notes',
      'Make charts',
      'Brand compliance',
      'Infographics',
    ],
  },
};

/** "How a pass works", three steps. */
export const PASS_STEPS = [
  { title: 'Buy with just an email', line: 'No account, no password.' },
  { title: 'Your browser is linked', line: 'The pass works here at once.' },
  {
    title: `Up to ${PRICING.devices} devices`,
    line: 'Add more with a link we email you.',
  },
] as const;

/** The pricing page's questions (also its FAQPage JSON-LD); not repeated on the home page. */
export const PRICING_FAQ = [
  {
    q: 'Does it renew on its own?',
    a: 'No. A pass is a one-time payment for 24 hours, 30 days or 365 days, taxes included, and nothing is charged again unless you buy again. A purchase from a browser that does not hold your pass creates a separate pass; to extend a pass, buy from a browser that holds it.',
  },
  {
    q: 'What if there is a payment problem?',
    a: 'If you were charged twice, charged without getting a pass, or something went wrong with your payment, write to us at the support email on the Help page and we will sort it out. Passes are digital and start working at once. Payments are handled by Dodo Payments, our merchant of record, who sends your receipt.',
  },
  {
    q: 'Can I use my pass on other devices?',
    a: `Yes, in up to ${PRICING.devices} browsers. On the Your pass page, ask for a link: we email it to the address you paid with, and opening it connects that browser. You can remove a browser at any time.`,
  },
  {
    q: 'How do I upgrade from Premium to Max?',
    a: 'Buy Max from a browser that holds your Premium pass. A Max day or month pass is a temporary upgrade: Max for that time, then your Premium time carries on. A Max year pass makes the pass Max from now on, for a year. Buying Premium on a Max pass starts when the Max time ends, so no time you paid for is lost.',
  },
] as const;
