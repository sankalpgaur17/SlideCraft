import { PRICING } from '@/lib/pricing';

/** The four feature cards under the hero: one line each, AI tools marked. */
export const FEATURES = [
  {
    id: 'fix',
    title: 'Fix',
    line: 'Fonts, sizes, colours and alignment made consistent in one click.',
    href: '/tools/make-it-professional',
    ai: false,
  },
  {
    id: 'ai',
    title: 'Redesign with AI',
    line: 'Better titles, tighter text, the right tone and speaker notes.',
    href: '/tools#ai',
    ai: true,
  },
  {
    id: 'translate',
    title: 'Translate into 10 languages',
    line: 'Hindi, Arabic, Chinese, Japanese and more, layout kept.',
    href: '/tools/translate',
    ai: true,
  },
  {
    id: 'files',
    title: 'Clean and convert',
    line: 'Compress, merge, split, clean and PDF to PPT, free.',
    href: '/tools#files',
    ai: false,
  },
] as const;

export type FeatureId = (typeof FEATURES)[number]['id'];

/** How it works, three steps. */
export const STEPS = [
  { title: 'Drop your deck', line: 'Any .pptx up to 150 MB. No sign-up.' },
  { title: 'Fix or ask AI', line: 'One click to clean it up, or pick an AI tool.' },
  { title: 'Review and download', line: 'See every change, keep what you like.' },
] as const;

/** The plain line on what rules do and what AI does. */
export const RULES_AND_AI =
  'Fixes are made by rules you can check; AI writes, rewrites and translates, and can double-check a fix when you switch on the AI check.';

/** The privacy line under the steps. */
export const PRIVACY_LINE =
  'Your deck stays in your browser; AI tools send only the text they work on.';

/**
 * Home FAQ (also the page's FAQPage JSON-LD). Not repeated on the pricing page, whose questions
 * are about renewal, refunds, devices and upgrades.
 */
export const HOME_FAQ = [
  {
    q: 'Is my deck uploaded?',
    a: 'No. The fix, check and file tools run in your browser and your file never leaves your device. AI tools send only the text they work on (or the picture, for Alt text), and it is not stored.',
  },
  {
    q: 'What does the AI do?',
    a: 'AI writes: better titles, tighter text, a new tone, speaker notes, alt text, charts from tables and translations. Layout fixes are made by rules, and the optional AI check only chooses between the changes the rules planned.',
  },
  {
    q: 'Will my slides stay editable?',
    a: 'Yes. You get a normal PowerPoint file with real text, shapes and charts, never pictures of slides. Your original file is never changed.',
  },
  {
    q: 'Does it work with Google Slides and Canva?',
    a: 'Yes. Download the deck as PowerPoint (.pptx) and drop it in; Fix Canva/Google exports cleans up the usual export problems. PDFs can be turned into slides with PDF to PPT.',
  },
  {
    q: 'Which languages can it translate into?',
    a: 'English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese and Italian. Right-to-left text is set up for Arabic.',
  },
  {
    q: 'Is SlideDeck free?',
    a:
      PRICING.paywall === 'off'
        ? 'Every tool is open to use right now. The file tools (compress, merge, split, clean, extract, PDF to PPT, quality scan, find and replace) will always be free; the fix and AI tools will need a Premium or Max pass.'
        : `The file tools are free: compress, merge, split, clean, extract, PDF to PPT, quality scan and find and replace. The fix and AI tools need a Premium or Max pass, for a day, a month or a year, with up to ${PRICING.aiRunsPerDay.max} AI runs a day on Max.`,
  },
] as const;
