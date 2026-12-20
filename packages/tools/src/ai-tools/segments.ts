import type { Deck, Paragraph } from '@slidecraft/pptx-core';

/**
 * The parts of a paragraph the writing tools send to the AI, and what stays by rule: a typed
 * enumerator or bullet in front ("1.", "2)", "(iv)", "a.", "•"), and trailing colons and spaces.
 * The AI only sees the words, so it cannot drop, change or "fix" the enumerator, and the parts
 * kept by rule keep their own formatting.
 */
export interface Piece {
  /** UTF-16 offsets into the paragraph text. */
  start: number;
  end: number;
  text: string;
}

export interface Segmented {
  /** The paragraph text (runs joined, line breaks as `\n`). */
  text: string;
  /** Pieces to send, in order; one piece unless the paragraph has a formatted lead-in. */
  pieces: Piece[];
  /**
   * The pieces can be replaced in place (no line breaks, links or fields inside them), so the
   * runs outside them keep their formatting; else the whole paragraph is rewritten.
   */
  inPlace: boolean;
}

/**
 * Leading enumerator typed as text. Numbers are never cut out of a number ("1.5 million"
 * stays whole): an enumerator is followed by a non-digit; "3.2.1 Overview" counts as one.
 */
const LEAD =
  /^\s*(?:\(?(?:\d{1,3}(?:\.\d{1,3})*[.)](?!\d)|\d{1,3}(?:\.\d{1,3}){2,}(?=\s)|[A-Za-z][.)](?=\s)|[ivxIVX]{1,5}[.)](?=\s))|[•▪◦●■►✓✔➢➤→·*\-\u2013](?=\s))\s*/u;
const TRAIL = /[\s:：]*$/u;

/** Offsets of a piece of text without its leading and trailing white space. */
function trimmed(text: string, start: number, end: number): Piece {
  let s = start;
  let e = end;
  while (s < e && /\s/.test(text[s]!)) s++;
  while (e > s && /\s/.test(text[e - 1]!)) e--;
  return { start: s, end: e, text: text.slice(s, e) };
}

/** Enumerator in front and colons/spaces at the end of `text`, as offsets of what is left. */
export function coreOf(text: string): Piece {
  const lead = LEAD.exec(text)?.[0].length ?? 0;
  const rest = text.slice(lead);
  const trail = TRAIL.exec(rest)?.[0].length ?? 0;
  const core = trimmed(text, lead, text.length - trail);
  // nothing but an enumerator and a colon: send the paragraph as it is
  return /\p{L}/u.test(core.text) ? core : trimmed(text, 0, text.length);
}

type FormatKey = (runId: string) => string;

/**
 * The pieces of a paragraph. A paragraph whose words are in two formats, the first ending with
 * a colon or dash (a bold "Key point:" lead-in), gives two pieces so each keeps its format.
 */
export function segmentParagraph(deck: Deck, p: Paragraph, formatOf?: FormatKey): Segmented {
  const runs: Array<{ start: number; end: number; kind: string; id: string; anchor: boolean }> = [];
  let pos = 0;
  for (const r of p.runs) {
    const anchor =
      r.kind === 'field' ||
      r.kind === 'break' ||
      (r.kind === 'text' && r.text !== '' && deck.resolveRun(r.id).hyperlink !== null);
    runs.push({ start: pos, end: pos + r.text.length, kind: r.kind, id: r.id, anchor });
    pos += r.text.length;
  }
  const text = p.runs.map((r) => r.text).join('');
  const core = coreOf(text);
  const inside = (a: number, b: number) => runs.filter((r) => r.start < b && r.end > a);
  // an enumerator or colon inside a link or field run is not split off
  const cutsAnchor = runs.some(
    (r) =>
      r.anchor &&
      r.kind !== 'break' &&
      r.end > r.start &&
      (r.start < core.start || r.end > core.end) &&
      r.start < core.end &&
      r.end > core.start,
  );
  const whole = cutsAnchor ? trimmed(text, 0, text.length) : core;
  const inPlace = !inside(whole.start, whole.end).some((r) => r.anchor);
  if (!inPlace || !formatOf) return { text, pieces: [whole], inPlace };
  // lead-in: two groups of formatting within the core
  const groups: Array<{ key: string; start: number; end: number }> = [];
  for (const r of inside(whole.start, whole.end)) {
    if (r.kind !== 'text' || !/\p{L}/u.test(text.slice(r.start, r.end))) continue;
    const key = formatOf(r.id);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.end = r.end;
    else groups.push({ key, start: r.start, end: r.end });
  }
  if (groups.length === 2) {
    const cut = groups[1]!.start;
    const lead = trimmed(text, whole.start, cut);
    if (/[:\-\u2013\u2014]$/.test(lead.text)) {
      const a = coreOf(lead.text);
      const first = { start: lead.start + a.start, end: lead.start + a.end, text: a.text };
      const second = trimmed(text, cut, whole.end);
      if (/\p{L}/u.test(first.text) && /\p{L}/u.test(second.text))
        return { text, pieces: [first, second], inPlace };
    }
  }
  return { text, pieces: [whole], inPlace };
}

/** The paragraph text with each piece replaced by its new text. */
export function withPieces(
  text: string,
  pieces: readonly Piece[],
  next: readonly string[],
): string {
  let out = '';
  let pos = 0;
  pieces.forEach((pc, k) => {
    out += text.slice(pos, pc.start) + next[k]!;
    pos = pc.end;
  });
  return out + text.slice(pos);
}

/**
 * An answer for a piece, without an enumerator or colon the AI put back although the rule keeps
 * them ("1. Text" for "Text" when "1." stays in front; "Text:" when the colon stays).
 */
export function cleanAnswer(paragraph: string, piece: Piece, answer: string): string {
  let a = answer.trim();
  const before = paragraph.slice(0, piece.start);
  const after = paragraph.slice(piece.end);
  const lead = LEAD.exec(before)?.[0].trim();
  if (lead && before.trim() === lead && !LEAD.test(piece.text)) {
    const m = LEAD.exec(a);
    if (m && m[0].trim() === lead) a = a.slice(m[0].length).trim();
  }
  if (/^[\s]*[:：]/.test(after) && !/[:：]$/.test(piece.text)) a = a.replace(/\s*[:：]+$/u, '');
  return a;
}
