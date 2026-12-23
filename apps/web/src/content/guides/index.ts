import { AI_GUIDES } from './ai-tools';
import { FILE_GUIDES } from './file-tools';
import { FIX_GUIDES } from './fix-tools';
import { HINDI_GUIDES } from './hindi';
import { DE_GUIDES } from './de';
import { ES_GUIDES } from './es';
import { FR_GUIDES } from './fr';
import { IT_GUIDES } from './it';
import { JA_GUIDES } from './ja';
import { ZH_GUIDES } from './zh';
import { langPath } from '../langs';
import { QA } from './qa';
import type { Guide, GuideLang } from './types';

export * from './types';

export const GUIDES: readonly Guide[] = [
  ...FILE_GUIDES,
  ...FIX_GUIDES,
  ...AI_GUIDES,
  ...HINDI_GUIDES,
  ...FR_GUIDES,
  ...DE_GUIDES,
  ...ES_GUIDES,
  ...ZH_GUIDES,
  ...JA_GUIDES,
  ...IT_GUIDES,
].map((g) => {
  const qa = g.lang === 'en' ? QA[g.slug] : undefined;
  const pair = g.pair ?? (g.slug === 'translate-powerpoint-to-hindi' ? 'translate' : g.slug);
  return { ...g, pair, ...(qa ? { qa } : {}) };
});

export const guidesFor = (lang: GuideLang): Guide[] => GUIDES.filter((g) => g.lang === lang);
export const guideBySlug = (lang: GuideLang, slug: string): Guide | undefined =>
  GUIDES.find((g) => g.lang === lang && g.slug === slug);
/** The same guide in the other languages (same pair key). */
export const versions = (g: Guide): Guide[] => GUIDES.filter((x) => x.pair === g.pair && x !== g);
export const guidePath = (g: Pick<Guide, 'lang' | 'slug'>): string =>
  langPath(g.lang, `/guides/${g.slug}`);
export const guidesForTool = (tool: string): Guide[] =>
  GUIDES.filter((g) => g.lang === 'en' && g.tool === tool);
