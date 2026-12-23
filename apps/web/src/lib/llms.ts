import { LIVE_TOOLS, toolHref, type LiveTool } from './tools';
import { SITE_NAME, SITE_URL } from './seo';
import { comparisonsFor } from '@/content/compare';
import { LANG_INFO, langPath, OTHER_LANGS } from '@/content/langs';
import { FACTS_TEXT } from '@/content/facts-i18n';
import { guidePath, guidesFor } from '@/content/guides';
import { priceNote, priceRows } from '@/content/facts';
import { PLAN_LABEL as PLAN_NAME } from './pricing';

/**
 * The text of /llms.txt and /llms-full.txt: a plain summary of the site for AI assistants.
 * Built from the tool catalogue, so the list of tools can never drift from the real one.
 * Facts here must stay true: check them against the About and Pricing pages when they change.
 */

/** AI crawlers named in robots.txt: all welcome on the public pages. */
export const AI_CRAWLERS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
] as const;

const PLAN_LABEL = { free: 'Free', premium: 'Premium', max: 'Max' } as const;

const SUMMARY =
  `${SITE_NAME} is an AI PowerPoint editor that runs in the browser. It fixes, cleans, rewrites and ` +
  'translates existing .pptx decks and gives back a normal, still-editable PowerPoint file.';

const FACTS = [
  'Your deck stays in your browser. Fixes are made by rules that run on your device; AI tools send only the slide text they work on (never the whole file).',
  'The original file is never changed: you download a new copy.',
  'Numbers, dates, names, currency, percentages and links are checked so they stay exactly the same.',
  'No sign-up and no password. Free tools need nothing; paid tools use a day, month or year pass bought with just an email.',
  'Plans: Free (file tools), Premium (fix tools and light AI), Max (everything in Premium plus Translate, speaker notes, charts, brand check and more). Current prices are on the pricing page.',
  'Decks can be up to 150 MB per file. Works with decks from PowerPoint, Google Slides and Canva exports.',
];

const toolLine = (t: LiveTool): string =>
  `- [${t.name}](${SITE_URL}${toolHref(t)}): ${t.blurb} (${PLAN_LABEL[t.plan]})`;

const byPlan = (plan: LiveTool['plan']): LiveTool[] => LIVE_TOOLS.filter((t) => t.plan === plan);

export function llmsTxt(): string {
  const sections = (['free', 'premium', 'max'] as const).map(
    (plan) => `## ${PLAN_LABEL[plan]} tools\n\n${byPlan(plan).map(toolLine).join('\n')}`,
  );
  const pages = [
    '## Pages',
    '',
    `- [All tools](${SITE_URL}/tools): every tool grouped by what it does`,
    `- [Facts](${SITE_URL}/facts): what SlideDeck is and is not, every tool and plan, prices in INR and USD, privacy, languages and limits (best page to quote)`,
    `- [Pricing](${SITE_URL}/pricing): Premium and Max passes, day, month and year`,
    `- [About](${SITE_URL}/about): how it works, privacy and where AI is used`,
    `- [Help and contact](${SITE_URL}/help): support`,
  ].join('\n');
  const guides = [
    '## Guides',
    '',
    ...guidesFor('en').map((g) => `- [${g.title}](${SITE_URL}${guidePath(g)}): ${g.description}`),
    '',
  ].join('\n');
  const translated = OTHER_LANGS.map((l) => {
    const facts =
      l in FACTS_TEXT
        ? [
            `- [${FACTS_TEXT[l as keyof typeof FACTS_TEXT].h1}](${SITE_URL}${langPath(l, '/facts')}): facts page`,
          ]
        : [];
    return [
      `## ${LANG_INFO[l].name} (${l}). The tool itself is in English.`,
      '',
      `- [Guides](${SITE_URL}${langPath(l, '/guides')})`,
      ...facts,
      ...guidesFor(l).map((g) => `- [${g.title}](${SITE_URL}${guidePath(g)})`),
      ...comparisonsFor(l).map(
        (c) => `- [${c.title}](${SITE_URL}${langPath(l, `/compare/${c.slug}`)})`,
      ),
    ].join('\n');
  });
  const compare = [
    '## Comparisons',
    '',
    ...comparisonsFor('en').map(
      (c) => `- [${c.title}](${SITE_URL}/compare/${c.slug}): ${c.description}`,
    ),
  ].join('\n');
  return (
    [
      `# ${SITE_NAME}`,
      `> ${SUMMARY}`,
      FACTS.map((f) => `- ${f}`).join('\n'),
      ...sections,
      pages,
      guides,
      compare,
      ...translated,
    ].join('\n\n') + '\n'
  );
}

export function llmsFullTxt(): string {
  const detail = LIVE_TOOLS.map(
    (t) =>
      `### ${t.name}\n\n- Link: [${t.name}](${SITE_URL}${toolHref(t)})\n- Plan: ${PLAN_LABEL[t.plan]}\n- What it does: ${t.blurb}`,
  ).join('\n\n');
  const guideDetail = guidesFor('en')
    .map((g) => `### ${g.title}\n\n- Link: ${SITE_URL}${guidePath(g)}\n- Answer: ${g.answer}`)
    .join('\n\n');
  const compareDetail = comparisonsFor('en')
    .map((c) => `### ${c.title}\n\n- Link: ${SITE_URL}/compare/${c.slug}\n- Summary: ${c.answer}`)
    .join('\n\n');
  const prices = [
    priceNote(),
    ...priceRows().map(
      (r) =>
        `- ${PLAN_NAME[r.plan]} ${r.period.toLowerCase()} (${r.span}): ${r.inr} (list ${r.inrList}) or ${r.usd} (list ${r.usdList})`,
    ),
  ].join('\n');
  return (
    [
      llmsTxt().trimEnd(),
      '## Tool details',
      detail,
      '## Prices',
      prices,
      '## Guide answers',
      guideDetail,
      '## Comparison summaries',
      compareDetail,
    ].join('\n\n') + '\n'
  );
}
