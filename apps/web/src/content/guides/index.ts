import { AI_GUIDES } from './ai-tools';
import { FILE_GUIDES } from './file-tools';
import { FIX_GUIDES } from './fix-tools';
import { HINDI_GUIDES } from './hindi';
import type { Guide, GuideGroup, GuideLang } from './types';

export * from './types';

export const GUIDES: readonly Guide[] = [
  ...FILE_GUIDES,
  ...FIX_GUIDES,
  ...AI_GUIDES,
  ...HINDI_GUIDES,
];

export const guidesFor = (lang: GuideLang): Guide[] => GUIDES.filter((g) => g.lang === lang);
export const guideBySlug = (lang: GuideLang, slug: string): Guide | undefined =>
  GUIDES.find((g) => g.lang === lang && g.slug === slug);
/** The same guide in the other language, if there is one. */
export const counterpart = (g: Guide): Guide | undefined =>
  GUIDES.find((x) => x.slug === g.slug && x.lang !== g.lang);
export const guidePath = (g: Pick<Guide, 'lang' | 'slug'>): string =>
  g.lang === 'hi' ? `/hi/guides/${g.slug}` : `/guides/${g.slug}`;
export const guidesForTool = (tool: string): Guide[] =>
  GUIDES.filter((g) => g.lang === 'en' && g.tool === tool);

export const GROUP_LABEL: Record<GuideGroup, string> = {
  file: 'File tools',
  fix: 'Fix and check',
  ai: 'AI tools',
};
