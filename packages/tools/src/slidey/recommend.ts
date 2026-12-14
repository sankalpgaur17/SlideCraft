/** One recommended tool: its slug and why it was picked. */
export interface Recommendation {
  slug: string;
  score: number;
  why: string;
}

/** Ranked tool slugs for a visitor's message (stub). */
export function recommendTools(_text: string, _max = 3): Recommendation[] {
  return [];
}
