import {
  CURRENCIES,
  endsLabel,
  formatPrice,
  PERIODS,
  PERIOD_LABEL,
  PERIOD_SPAN,
  PLANS,
  PLAN_LABEL,
  PRICING,
  type Currency,
  type Period,
  type Plan,
} from '@/lib/pricing';
import { SUPPORT_EMAIL } from '@/lib/contact';
import { absoluteUrl, SITE_NAME, SITE_URL } from '@/lib/seo';
import { isAiTool, LIVE_TOOLS, toolHref } from '@/lib/tools';

/**
 * Entity facts for people and AI assistants. Everything that can change (tools, plans, prices,
 * windows, device count) is read from the same sources the site uses, so this page cannot drift.
 */

export const TRANSLATE_LANGUAGES = [
  'English',
  'Hindi',
  'Arabic',
  'Chinese (Simplified)',
  'Japanese',
  'French',
  'Spanish',
  'German',
  'Portuguese',
  'Italian',
] as const;

export const FACT_LIMITS = {
  maxFileMb: 150,
  mergeFiles: '2 to 20 files at a time',
  pdfPages: 'up to 300 pages per PDF (100 on devices with little memory)',
} as const;

export const WHAT_IT_IS = `${SITE_NAME} is an AI PowerPoint editor that runs in the browser. It fixes, cleans, rewrites and translates existing .pptx decks and gives back a normal, still-editable PowerPoint file.`;

export const WHO_FOR = [
  'People who already have a PowerPoint deck that looks inconsistent, is too large or needs a different language or tone.',
  'Teams that merge slides from many authors, or receive decks exported from Canva or Google Slides.',
  'Students, consultants, sales and operations teams in India and elsewhere who need a deck cleaned up quickly without learning a new design tool.',
];

export const DOES = [
  'Fixes existing decks: fonts, text sizes, colours, alignment, stretched pictures, slide numbers, slide size (4:3 and 16:9) and Canva or Google Slides export problems.',
  'Cleans and converts files: compress, merge, split, remove hidden data, extract pictures, text and notes, turn a deck into Markdown, save tables as Excel sheets, add a logo or watermark, and turn a PDF into slides.',
  'Uses AI for judgement and writing: shorten text, change tone, translate, write speaker notes, make charts from numbers on a slide, and build infographics from a slide.',
  'Checks its work: every change is verified against the original file before download, and numbers, dates, names, currency, percentages and links are kept exactly.',
  'Never changes your original file. You download a new copy that opens as a normal PowerPoint file.',
];

export const DOES_NOT = [
  'It does not design a deck from scratch or generate a deck from a prompt.',
  'It does not turn a PDF into editable slides yet: each PDF page becomes a picture, with the page text in the speaker notes.',
  'It does not compress audio or video in a deck.',
  'It does not read text that is part of a picture.',
  'It does not need an account: there is no sign-up or login.',
];

export const PRIVACY = [
  'File tools and fixes run in your browser. Your deck is not uploaded.',
  'AI tools send only the slide text, or the labels and numbers, they work on to the AI. They do not send the file.',
  'We do not store what is sent to the AI, but the free AI models we use first may keep what they receive.',
  'Buying a pass shares only your email, which is used for the receipt and your pass links.',
];

export interface PriceRow {
  plan: Plan;
  period: string;
  span: string;
  inr: string;
  inrList: string;
  usd: string;
  usdList: string;
}

/** Prices for the facts table, formatted from pricing.json. */
export function priceRows(): PriceRow[] {
  const f = (c: Currency, plan: Plan, i: number) => {
    const p = PRICING.prices[c][plan][PERIODS[i] as Period];
    return [formatPrice(p.price, c), formatPrice(p.list, c)] as const;
  };
  return PLANS.flatMap((plan) =>
    PERIODS.map((period, i) => {
      const [inr, inrList] = f('INR', plan, i);
      const [usd, usdList] = f('USD', plan, i);
      return {
        plan,
        period: PERIOD_LABEL[period],
        span: PERIOD_SPAN[period],
        inr,
        inrList,
        usd,
        usdList,
      };
    }),
  );
}

export const priceNote = (): string =>
  PRICING.earlyBirdEndsAt
    ? `Launch prices. ${endsLabel(PRICING.earlyBirdEndsAt)}; after that the list prices apply.`
    : 'Launch prices, shown against the list prices that apply after the launch offer.';

export const planSummary: Record<Plan, string> = {
  premium: 'Fix and check tools, plus light AI (shorten text, change tone).',
  max: 'Everything in Premium, plus Translate, Speaker notes, Make charts, Infographics and Brand compliance, with more AI use.',
};

export const FACTS_FAQ = [
  {
    q: 'What is SlideDeck?',
    a: WHAT_IT_IS,
  },
  {
    q: 'Is SlideDeck free?',
    a: 'The file tools (Compress, Merge, Split, Clean file, PDF to PPT, Extract, PPT to Markdown, Tables to Excel), the Quality scan, Add logo or watermark and five fix tools (Fix fonts, Font sizes, Alignment & spacing, Slide numbers & footer, 4:3 to 16:9) are free with no sign-up. The other fix tools and light AI (shorten text, change tone) need a Premium pass. Translate, Speaker notes, Make charts, Infographics and Brand compliance need a Max pass. Passes last a day, a month or a year.',
  },
  {
    q: 'Does SlideDeck upload my PowerPoint file?',
    a: 'No. File tools and fixes run in your browser. AI tools send only the slide text they work on, not the file, and the free AI models we use first may keep what they receive.',
  },
  {
    q: 'Do I need an account?',
    a:
      'No. There is no sign-up or login. A pass is bought with an email address and opened with a link, and works in up to ' +
      `${PRICING.devices} browsers.`,
  },
  {
    q: 'Which languages can SlideDeck translate a PowerPoint into?',
    a: `${TRANSLATE_LANGUAGES.join(', ')}.`,
  },
  {
    q: 'How large a file can I use?',
    a: `Up to ${FACT_LIMITS.maxFileMb} MB per file.`,
  },
];

/** The tools grouped by plan, for the facts list and the JSON-LD feature list. */
export const toolsByPlan = (plan: 'free' | Plan) => LIVE_TOOLS.filter((t) => t.plan === plan);

export const toolFactLine = (t: (typeof LIVE_TOOLS)[number]) => ({
  name: t.name,
  url: absoluteUrl(toolHref(t)),
  blurb: t.blurb,
  ai: isAiTool(t),
});

/** WebApplication with offers (free, then each plan, period and currency), from pricing.json. */
export function factsJsonLd() {
  const offers = [
    {
      '@type': 'Offer',
      name: 'Free tools',
      description: 'File tools and the Quality scan',
      price: '0',
      priceCurrency: 'INR',
    },
    ...PLANS.flatMap((plan) =>
      PERIODS.flatMap((period) =>
        CURRENCIES.map((c) => ({
          '@type': 'Offer',
          name: `${PLAN_LABEL[plan]} ${PERIOD_LABEL[period].toLowerCase()} pass`,
          description: planSummary[plan],
          price: String(PRICING.prices[c][plan][period].price),
          priceCurrency: c,
          ...(PRICING.earlyBirdEndsAt
            ? { priceValidUntil: PRICING.earlyBirdEndsAt.slice(0, 10) }
            : {}),
          url: absoluteUrl('/pricing'),
        })),
      ),
    ),
  ];
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: SITE_NAME,
    url: SITE_URL,
    description: WHAT_IT_IS,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Any (web browser)',
    inLanguage: 'en',
    featureList: LIVE_TOOLS.map((t) => t.name),
    offers,
    publisher: { '@id': `${SITE_URL}/#organization` },
  };
}

export const factsOrganizationJsonLd = () => ({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  '@id': `${SITE_URL}/#organization`,
  name: SITE_NAME,
  url: SITE_URL,
  logo: absoluteUrl('/icon-app-512.png'),
  description: WHAT_IT_IS,
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer support',
    email: SUPPORT_EMAIL,
    availableLanguage: ['English'],
  },
});
