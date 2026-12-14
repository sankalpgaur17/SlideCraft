/** One message in a Slidey chat. */
export type SlideyTurn = { role: 'user' | 'assistant'; text: string };

/** A tool Slidey recommends, with an optional short reason. */
export interface SlideyToolPick {
  slug: string;
  name: string;
  plan: string;
  why?: string;
}

/** Slidey's answer: a short reply and up to three tools; `source` says who wrote it. */
export type SlideyAnswer = {
  reply: string;
  tools: SlideyToolPick[];
  source: 'ai' | 'rules';
};
