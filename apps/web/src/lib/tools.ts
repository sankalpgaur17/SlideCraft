export interface ToolInfo {
  slug: string;
  name: string;
  blurb: string;
  /** Live tools have a page; the rest show "Coming soon". */
  href: string | null;
}

export const TOOLS: readonly ToolInfo[] = [
  {
    slug: 'fix-fonts',
    name: 'Fix fonts',
    blurb: 'One heading font, one body font — code and symbols kept.',
    href: '/tools/fix-fonts',
  },
  {
    slug: 'quality-scan',
    name: 'Quality scan',
    blurb: 'See what needs fixing, slide by slide.',
    href: null,
  },
  {
    slug: 'compress',
    name: 'Compress',
    blurb: 'Shrink big decks without visible loss.',
    href: null,
  },
  { slug: 'merge', name: 'Merge', blurb: 'Combine decks into one.', href: null },
  { slug: 'split', name: 'Split', blurb: 'Break a deck into smaller ones.', href: null },
  {
    slug: 'clean-file',
    name: 'Clean file',
    blurb: 'Remove hidden junk, unused layouts and metadata.',
    href: null,
  },
  { slug: 'extract', name: 'Extract', blurb: 'Pull out text, images and notes.', href: null },
  { slug: 'pdf-to-ppt', name: 'PDF → PPT', blurb: 'Turn a PDF into editable slides.', href: null },
  { slug: 'translate', name: 'Translate', blurb: 'Ten languages, layout kept.', href: null },
  { slug: 'tighten-text', name: 'Tighten text', blurb: 'Shorter, clearer bullets.', href: null },
  {
    slug: 'speaker-notes',
    name: 'Speaker notes',
    blurb: 'Draft notes for every slide.',
    href: null,
  },
  { slug: 'alt-text', name: 'Alt text', blurb: 'Describe images for accessibility.', href: null },
  {
    slug: 'data-to-chart',
    name: 'Data to chart',
    blurb: 'Turn tables into clean charts.',
    href: null,
  },
  {
    slug: 'make-it-professional',
    name: 'Make it professional',
    blurb: 'One click: fonts, sizes, colours and layout.',
    href: null,
  },
];

export const LIVE_TOOLS = TOOLS.filter((t): t is ToolInfo & { href: string } => t.href !== null);
