import { SLIDEY_TOOLS, type SlideyTool } from './catalogue.js';

/** One recommended tool: its slug, how strongly it matched and why it fits. */
export interface Recommendation {
  slug: string;
  score: number;
  why: string;
}

/** Small words that carry no meaning for matching (dropped from both sides). */
const STOPWORDS = new Set(
  (
    'a an the my our your their his her its i me we you it this that these those is are was were ' +
    'be been am to of for in on at by with from into out and or so do does did can could would ' +
    'should will please just some any him them us'
  ).split(' '),
);

const SUFFIXES = ['ing', 'ed', 'es', 's', 'e'];

/** A crude stem: drops one common ending when at least four letters remain. */
function stem(word: string): string {
  for (const s of SUFFIXES)
    if (word.endsWith(s) && word.length - s.length >= 4) return word.slice(0, -s.length);
  return word;
}

/** Lower case, apostrophes dropped, anything but letters and digits as spaces, stemmed words. */
export function slideyTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['\u2019]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((w) => w && !STOPWORDS.has(w))
    .map(stem);
}

interface Phrase {
  words: string[];
  weight: number;
}

/** Each tool's keywords (and its name) as stemmed word lists, duplicates dropped. */
const PHRASES: ReadonlyMap<SlideyTool, Phrase[]> = new Map(
  SLIDEY_TOOLS.map((tool) => {
    const seen = new Set<string>();
    const phrases: Phrase[] = [];
    for (const raw of [...tool.keywords, tool.name.toLowerCase()]) {
      const weak = raw.startsWith('~');
      const words = slideyTokens(weak ? raw.slice(1) : raw);
      const key = words.join(' ');
      if (!words.length || seen.has(key)) continue;
      seen.add(key);
      phrases.push({ words, weight: weak ? words.length / 2 : words.length });
    }
    return [tool, phrases];
  }),
);

const contains = (hay: readonly string[], needle: readonly string[]): boolean => {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
};

/**
 * Ranks the tools for a visitor's message by keyword and synonym matches (no AI, so it is
 * Slidey's offline fallback). Longer phrases weigh more; weak generic words count half; ties keep
 * the catalogue order. Returns at most `max` tools, none when nothing matched.
 */
export function recommendTools(text: string, max = 3): Recommendation[] {
  const words = slideyTokens(text);
  if (!words.length) return [];
  const scored: Recommendation[] = [];
  for (const tool of SLIDEY_TOOLS) {
    let score = 0;
    for (const p of PHRASES.get(tool) ?? []) if (contains(words, p.words)) score += p.weight;
    if (score > 0) scored.push({ slug: tool.slug, score, why: tool.summary });
  }
  // Array.prototype.sort is stable, so equal scores keep the catalogue order
  return scored.sort((a, b) => b.score - a.score).slice(0, Math.max(0, max));
}
