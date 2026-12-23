export type GuideGroup = 'file' | 'fix' | 'ai';
export type GuideLang = 'en' | 'hi';

/** One how-to page. Written by hand, rendered by one template (`GuidePage`). */
export interface Guide {
  slug: string;
  lang: GuideLang;
  group: GuideGroup;
  /** H1 and the page title (the brand is added to the title). */
  title: string;
  /** Meta description. */
  description: string;
  /** The slug of the tool the guide leads into (a live tool). */
  tool: string;
  /** Label of the main button. */
  cta: string;
  /** The direct answer, two sentences. */
  answer: string;
  /** Short background paragraphs (why it happens, what to know first). */
  why: readonly string[];
  steps: readonly string[];
  problems: readonly { problem: string; fix: string }[];
  faq: readonly { q: string; a: string }[];
  /** What to check once it is done (3 to 4 short items). */
  check?: readonly string[];
  /** Slugs of other guides of the same language. */
  related: readonly string[];
}

/** Date the guides were first published and last reviewed (ISO). */
export const GUIDES_PUBLISHED = '2026-12-23';
export const GUIDES_MODIFIED = '2026-12-23';
