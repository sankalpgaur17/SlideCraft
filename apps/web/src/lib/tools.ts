import type { Tier } from './pricing';

/**
 * The tool catalogue: the single source for the sidebar, the home list and the sitemap.
 * Live tools have a page at `/tools/<slug>`; the rest are shown greyed with "Soon".
 * AI tools (category `ai`) carry a small "AI" tag; they show "coming soon" until AI is on.
 */
export const CATEGORIES = [
  { id: 'fix', label: 'Fix & polish' },
  { id: 'ai', label: 'PPT Intelligence' },
  { id: 'check', label: 'Check' },
  { id: 'file', label: 'File tools' },
  { id: 'convert', label: 'Convert & extract' },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];

export interface ToolInfo {
  category: CategoryId;
  slug: string;
  name: string;
  /** One short line for lists. */
  blurb: string;
  live: boolean;
  /** The pass a tool needs (`free`: none). Tiers: docs/superpowers/specs/2026-12-09-passes-and-pricing-design-plan.md. */
  plan: Tier;
}

export type LiveTool = ToolInfo & { live: true };

/** Tools that need Max; the other non-free tools need Premium. */
const MAX: ReadonlySet<string> = new Set([
  'translate',
  'speaker-notes',
  'data-to-chart',
  'infographics',
  'brand-compliance',
  'apply-company-template',
  'add-images',
]);
/** Free tools (no pass needed). */
const FREE: ReadonlySet<string> = new Set([
  'compress',
  'merge',
  'split',
  'clean-file',
  'pdf-to-ppt',
  'ppt-to-pdf-images',
  'extract',
  'ppt-to-markdown',
  'tables-to-excel',
  'add-logo-watermark',
  'quality-scan',
  'fix-fonts',
  'font-sizes',
  'alignment-and-spacing',
  'slide-numbers-and-footer',
  '4-3-to-16-9',
]);

const t = (
  category: CategoryId,
  slug: string,
  name: string,
  blurb: string,
  live = false,
): ToolInfo => ({
  category,
  slug,
  name,
  blurb,
  live,
  plan: FREE.has(slug) ? 'free' : MAX.has(slug) ? 'max' : 'premium',
});

export const TOOLS: readonly ToolInfo[] = [
  t(
    'fix',
    'make-it-professional',
    'Make it professional',
    'One click: fonts, sizes, colours and layout.',
    true,
  ),
  t(
    'fix',
    'fix-fonts',
    'Fix fonts',
    'One heading font, one body font - code and symbols kept.',
    true,
  ),
  t('fix', 'font-sizes', 'Font sizes', 'Consistent text sizes across slides.', true),
  t('fix', 'colours-and-theme', 'Colours & theme', 'Off-palette colours moved to the theme.', true),
  t(
    'fix',
    'alignment-and-spacing',
    'Alignment & spacing',
    'Line up boxes and even out gaps.',
    true,
  ),
  t('fix', 'stretched-images', 'Stretched images', 'Restore the original aspect ratio.', true),
  t(
    'fix',
    'slide-numbers-and-footer',
    'Slide numbers & footer',
    'Add or remove slide numbers, footer and date.',
    true,
  ),
  t('fix', '4-3-to-16-9', '4:3 → 16:9', 'Widescreen without distorted slides.', true),
  t('fix', 'apply-company-template', 'Apply company template', 'Move a deck onto your template.'),
  t(
    'fix',
    'fix-canva-google-exports',
    'Fix Canva/Google exports',
    'Clean up decks exported from Canva or Google Slides.',
    true,
  ),
  t(
    'fix',
    'add-logo-watermark',
    'Add logo or watermark',
    'Put your logo or a DRAFT mark on every slide.',
    true,
  ),
  t('check', 'quality-scan', 'Quality scan', 'See what needs fixing, slide by slide.', true),
  t(
    'check',
    'spelling-and-consistency',
    'Spelling & consistency',
    'Typos and mixed spellings.',
    true,
  ),
  t(
    'check',
    'brand-compliance',
    'Brand compliance',
    'Fonts, colours and logos against your brand.',
    true,
  ),
  t('file', 'compress', 'Compress', 'Shrink big decks without visible loss.', true),
  t('file', 'merge', 'Merge', 'Combine decks into one.', true),
  t('file', 'split', 'Split', 'Break a deck into smaller ones.', true),
  t('file', 'clean-file', 'Clean file', 'Remove hidden junk, unused layouts and metadata.', true),
  t('convert', 'pdf-to-ppt', 'PDF → PPT', 'Turn every PDF page into a slide.', true),
  t('convert', 'ppt-to-pdf-images', 'PPT → PDF/images', 'Export slides as a PDF or images.'),
  t('convert', 'extract', 'Extract text, images & notes', 'Pull out text, images and notes.', true),
  t(
    'convert',
    'ppt-to-markdown',
    'PPT → Markdown',
    'Turn slides into a clean Markdown file with pictures.',
    true,
  ),
  t(
    'convert',
    'tables-to-excel',
    'Tables → Excel',
    'Every table in the deck as an Excel sheet.',
    true,
  ),
  t('ai', 'translate', 'Translate', 'Ten languages, layout kept.', true),
  t('ai', 'tighten-text', 'Tighten text', 'Shorter, clearer bullets.', true),
  t('ai', 'infographics', 'Infographics', 'Turn a slide into an editable infographic.', true),
  t('ai', 'data-to-chart', 'Make charts', 'Turn tables into clean charts.', true),
  t('ai', 'tone', 'Tone', 'Make the wording formal, friendly or persuasive.', true),
  t('ai', 'speaker-notes', 'Speaker notes', 'Draft notes for every slide.', true),
  t('ai', 'add-images', 'Add images', 'Add fitting photos to your slides.'),
];

/** AI tools send text (or pictures) to our AI; they are tagged "AI" instead of "Free". */
export const isAiTool = (tool: Pick<ToolInfo, 'category'>): boolean => tool.category === 'ai';

/** Page path of a tool (only live tools have one). */
export const toolHref = (tool: Pick<ToolInfo, 'slug'>): string => `/tools/${tool.slug}`;

export const LIVE_TOOLS: readonly LiveTool[] = TOOLS.filter((x): x is LiveTool => x.live);

/** Categories in order, each with its tools in order. */
export const TOOLS_BY_CATEGORY = CATEGORIES.map((c) => ({
  ...c,
  tools: TOOLS.filter((x) => x.category === c.id),
}));

/**
 * The /tools page's three groups: Fix (fix and check tools), AI, Files (file and convert tools),
 * live tools first in each.
 */
export const TOOL_GROUPS = (
  [
    { id: 'fix', label: 'Fix and check', categories: ['fix', 'check'] },
    { id: 'ai', label: 'AI', categories: ['ai'] },
    { id: 'files', label: 'Files', categories: ['file', 'convert'] },
  ] as const
).map((g) => ({
  id: g.id,
  label: g.label,
  tools: TOOLS.filter((x) => (g.categories as readonly CategoryId[]).includes(x.category)).sort(
    (a, b) => Number(b.live) - Number(a.live),
  ),
}));

/** Plans in order: a pass of a higher plan includes the lower ones. */
export const TIER_RANK: Record<Tier, number> = { free: 0, premium: 1, max: 2 };

/** Whether a pass of `have` (null: none) covers a tool that needs `need`. */
export const tierCovers = (have: Tier | null, need: Tier): boolean =>
  TIER_RANK[have ?? 'free'] >= TIER_RANK[need];

/** The catalogue entry of a page path such as `/tools/fix-fonts` (undefined elsewhere). */
export const toolForPath = (path: string): ToolInfo | undefined =>
  TOOLS.find((x) => toolHref(x) === path.replace(/\/+$/, ''));
