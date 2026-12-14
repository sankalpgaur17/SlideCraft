import {
  beginEdit,
  loadDeck,
  openPackage,
  PptxError,
  sniffPicture,
  toBase64,
  verifyEdit,
} from '@slidecraft/pptx-core';
import type {
  Bounds,
  Deck,
  EditExpectations,
  EditReport,
  Operation,
  PictureExpect,
} from '@slidecraft/pptx-core';
import type { JsonSchema } from '../ai/provider.js';
import { analyseEmptyPlaceholders } from '../fixers/empty-placeholders.js';
import { clip, partSet, relsPartOf } from '../fixers/common.js';
import type { FixItem, FixReport, UnsureFixItem } from '../fixers/common.js';
import { imageSize } from '../file-tools/image-info.js';
import {
  checkTimeout,
  invalidOption,
  openDeck,
  slideFilter,
  slideText,
  SYSTEM_DATA_RULE,
  titleOf,
} from './common.js';
import type { AiCommonOptions, AiToolInput } from './common.js';
import { coverCrop, findImageRoom, IMAGE_PLACEMENTS, slideObstacles } from './image-placement.js';
import type { ImagePlacement } from './image-placement.js';
import { askItems, newRunInfo, ProviderFailed } from './run.js';
import type { AiRunInfo, AskItem } from './run.js';
import type { Rejection } from './validate.js';

// ── image sources ─────────────────────────────────────────────────────────

/** One photo a source offers for a query. */
export interface ImageCandidate {
  /** The source's id of the photo. */
  id: string;
  /** Pixel size of the full photo. */
  width: number;
  height: number;
  /** Who made it (credited in the slide's speaker notes). */
  photographer: string;
  /** The source's description of the photo ('' when none). */
  alt: string;
  /** A small preview as a `data:` URL (no third-party request from the page). */
  thumb: string;
  /** What the source needs to fetch the photo itself (opaque to the tools). */
  ref: string;
}

export type ImageOrientation = 'landscape' | 'portrait' | 'square';

/**
 * Where pictures come from. v1: free stock photos (Pexels) through our gateway; an AI image
 * generator can be added later as another source with the same shape.
 */
export interface ImageSource {
  /** Shown in the credit line: `Photo: <photographer> on <name>`. */
  readonly name: string;
  search(query: string, o?: { orientation?: ImageOrientation }): Promise<ImageCandidate[]>;
  fetch(candidate: ImageCandidate): Promise<{ bytes: Uint8Array; contentType: string }>;
}

/** The orientation of photos that suit a box. */
export const orientationOf = (b: Pick<Bounds, 'cx' | 'cy'>): ImageOrientation =>
  b.cx / b.cy > 1.2 ? 'landscape' : b.cx / b.cy < 0.83 ? 'portrait' : 'square';

// ── the AI step ───────────────────────────────────────────────────────────

export interface AddImagesOptions extends AiCommonOptions {
  /** What the deck is about, the style wanted (the user's words; at most 300 characters). */
  context?: string;
  /** Pictures per slide, 1 (default) or 2. */
  perSlide?: number;
}

/** One picture to add: where, what to search for, and its alt text. */
export interface ImagePlan {
  /** `img:<slide>:<n>`. */
  id: string;
  slide: number;
  /** The slide's title (for the review). */
  title: string;
  placement: ImagePlacement;
  bounds: Bounds;
  /** 1 to 3 short search queries, best first. */
  queries: string[];
  /** Alt text the AI wrote for the picture it had in mind. */
  alt: string;
  /** Why a picture helps (shown in the review). */
  reason: string;
}

export interface ImagePlanResult {
  plans: ImagePlan[];
  /** Slides kept (no topic, no room, a picture already, the AI said no) and refused answers. */
  report: FixReport;
  ai: AiRunInfo;
}

interface ImageAnswer {
  id: string;
  useImage: boolean;
  queries: string[];
  placement: ImagePlacement;
  alt: string;
  reason: string;
}

export const MAX_CONTEXT = 300;
export const IMAGES_BATCH_ITEMS = 6;
const MAX_SLIDE_TEXT = 800;
const MAX_QUERY_WORDS = 6;

export const IMAGES_ITEM_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    useImage: { type: 'boolean' },
    queries: { type: 'array', maxItems: 3, items: { type: 'string', maxLength: 60 } },
    placement: { type: 'string', enum: [...IMAGE_PLACEMENTS] },
    alt: { type: 'string', maxLength: 180 },
    reason: { type: 'string', maxLength: 160 },
  },
  required: ['id', 'useImage', 'queries', 'placement', 'alt', 'reason'],
  additionalProperties: false,
};

export const ADD_IMAGES_SYSTEM = [
  'You choose stock photos for PowerPoint slides.',
  SYSTEM_DATA_RULE,
  'settings.context is what the user told you about the deck and the style they want; follow it. Each item is one slide: its title, its text and the places a photo fits (places).',
  'Decide whether a real photo would help the slide (useImage). Say no for slides that are only numbers, tables, agendas, quotes, legal text or thank-you slides, or when no photo would fit the message.',
  'When yes, write 1 to 3 search queries for a stock photo library, best first: 2 to 5 plain English words each, concrete and visual (for example "solar panels on roof", "team meeting office"). Never put names of people, companies, brands or products, numbers, dates or anything confidential from the slide in a query: describe a generic scene instead.',
  'Choose placement from the item\'s places. Write alt (one sentence, at most 150 characters, describing the photo you want, without "image of" or "picture of") and reason (why the photo helps, at most 100 characters).',
  'When useImage is false, give queries [] and alt "", with placement set to the first of places.',
  'Reply with JSON only: {"items":[{"id":"<an id from the input>","useImage":true,"queries":["..."],"placement":"right","alt":"...","reason":"..."}]}, one entry per input item.',
  'If previousErrors is present, fix those errors.',
].join(' ');

/** Words of the slide that must not travel in a query: acronyms, brand-like and digit words. */
function privateWords(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []) {
    const acronym = w.length >= 2 && w === w.toUpperCase() && /\p{Lu}/u.test(w);
    const inner = /\p{Ll}\p{Lu}/u.test(w);
    if (acronym || inner) out.add(w.toLowerCase());
  }
  return out;
}

/** Why a query cannot be sent to the photo library, or null. */
export function queryProblem(q: string, slideWords: ReadonlySet<string>): string | null {
  const t = q.trim();
  if (t.length < 2) return 'is empty';
  if (/\d/.test(t)) return 'has a number';
  if (/[@/\\:]|https?|www\./i.test(t)) return 'has a web or e-mail address';
  if (!/^[\p{L}][\p{L}\p{M}\s'’-]*$/u.test(t)) return 'must be plain words';
  const words = t.split(/\s+/);
  if (words.length > MAX_QUERY_WORDS) return `has more than ${MAX_QUERY_WORDS} words`;
  const named = words.find((w) => slideWords.has(w.toLowerCase()));
  if (named) return `copies "${named}" from the slide; describe a generic scene instead`;
  return null;
}

/** Alt text as the AI wrote it, without "image of" and the like. */
export const tidyAlt = (s: string): string =>
  s
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:an?\s+)?(?:image|picture|photo|photograph)\s+of\s+/i, '')
    .replace(/^\p{Ll}/u, (c) => c.toUpperCase());

function checkAnswer(
  a: ImageAnswer,
  places: readonly string[],
  words: Set<string>,
): Rejection | null {
  if (!a.useImage) return null;
  const qs = a.queries.map((q) => q.trim()).filter(Boolean);
  if (qs.length === 0)
    return { reason: 'noQuery', detail: 'The AI gave no search words for the photo' };
  for (const q of qs) {
    const why = queryProblem(q, words);
    if (why) return { reason: 'badQuery', detail: `The search words "${clip(q, 40)}" ${why}` };
  }
  if (!places.includes(a.placement))
    return {
      reason: 'badPlacement',
      detail: `The place "${a.placement}" does not fit; choose one of ${places.join(', ')}`,
    };
  const alt = tidyAlt(a.alt);
  if (alt.length < 5 || alt.length > 180 || /[<>{}]/.test(alt))
    return {
      reason: 'badAlt',
      detail: 'The alt text must be one plain sentence of 5 to 180 characters',
    };
  return null;
}

const KEPT_DETAIL = {
  noTopic: 'The slide has no text to choose a picture from',
  notHelpful: 'The AI judged that a photo would not help this slide',
} as const;

/**
 * Add images, step 1: for each chosen slide, the rules find where a picture fits (never over
 * text or shapes, text never moved or resized) and skip slides without room, with a large
 * picture already or without text; the AI (text only, the slide's text and the user's context)
 * says whether a photo helps, with search words, the place and alt text. Nothing is changed:
 * the result is the plan, one entry per picture. A second picture per slide takes the next
 * free place. A provider failure keeps what was answered; the rest is listed.
 */
export async function planImages(args: AiToolInput<AddImagesOptions>): Promise<ImagePlanResult> {
  const o = args.options ?? {};
  const perSlide = o.perSlide ?? 1;
  if (perSlide !== 1 && perSlide !== 2)
    throw invalidOption('perSlide', o.perSlide, 'perSlide must be 1 or 2');
  if (o.context !== undefined && typeof o.context !== 'string')
    throw invalidOption('context', o.context, 'context must be text');
  const context = (o.context ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_CONTEXT);
  const timeoutMs = checkTimeout(o.aiTimeoutMs);
  const deck = openDeck(args.deck);
  const want = slideFilter(deck, o.slides);
  const invisible = new Set(
    analyseEmptyPlaceholders(deck)
      .filter((e) => e.status === 'remove')
      .map((e) => e.shapeId),
  );
  const kept: FixItem[] = [];
  const unsure: UnsureFixItem[] = [];
  const items: AskItem[] = [];
  const places = new Map<string, ImagePlacement[]>();
  const words = new Map<string, Set<string>>();
  const label = (n: number) => titleOf(deck, n) || `Slide ${n}`;
  for (const slide of deck.slides) {
    if (!want(slide.index) || slide.hidden) continue;
    const id = `slide:${slide.index}`;
    const text = slideText(deck, slide.index, MAX_SLIDE_TEXT);
    if (text.trim() === '') {
      kept.push({
        id,
        slide: slide.index,
        text: label(slide.index),
        reason: 'noTopic',
        detail: KEPT_DETAIL.noTopic,
      });
      continue;
    }
    const room = findImageRoom(deck, slide.index, { invisible });
    if (room.skip) {
      kept.push({ id, slide: slide.index, text: clip(label(slide.index)), ...room.skip });
      continue;
    }
    const offered = IMAGE_PLACEMENTS.filter((p) => room.slots[p]);
    places.set(id, offered);
    words.set(id, privateWords(text));
    items.push({
      id,
      slide: slide.index,
      payload: {
        id,
        slide: slide.index,
        of: deck.slides.length,
        title: titleOf(deck, slide.index),
        text,
        places: offered,
      },
    });
  }
  const info = newRunInfo();
  let answers = new Map<string, ImageAnswer>();
  let rejected = new Map<string, Rejection>();
  let failed = false;
  if (items.length) {
    try {
      const res = await askItems<ImageAnswer>(
        args.provider,
        items,
        {
          task: 'addImages',
          tier: 'fast',
          system: ADD_IMAGES_SYSTEM,
          settings: { context, perSlide },
          itemSchema: IMAGES_ITEM_SCHEMA,
          maxItems: IMAGES_BATCH_ITEMS,
          maxChars: 9000,
          outputTokens: (list) => 100 + list.length * 160,
          check: (item, a) => checkAnswer(a, places.get(item.id)!, words.get(item.id)!),
          timeoutMs,
          keepGoing: true,
          ...(o.onProgress ? { onProgress: o.onProgress } : {}),
        },
        info,
      );
      answers = res.answers;
      rejected = res.rejected;
    } catch (e) {
      if (!(e instanceof ProviderFailed)) throw e;
      answers = e.partial.answers as Map<string, ImageAnswer>;
      rejected = e.partial.rejected;
      failed = true;
    }
  }
  const plans: ImagePlan[] = [];
  for (const item of items) {
    const a = answers.get(item.id);
    const n = item.slide;
    if (!a) {
      const r = rejected.get(item.id) ?? {
        reason: failed ? 'aiUnavailable' : 'missing',
        detail: failed ? 'the AI could not be reached' : 'The AI gave no answer for this slide',
      };
      if (r.reason === 'aiUnavailable') info.unanswered++;
      unsure.push({
        id: item.id,
        slide: n,
        text: clip(label(n)),
        reason: r.reason,
        detail: `No picture added: ${r.detail}`,
      });
      continue;
    }
    if (!a.useImage) {
      kept.push({
        id: item.id,
        slide: n,
        text: clip(label(n)),
        reason: 'notHelpful',
        detail: a.reason.trim()
          ? `${KEPT_DETAIL.notHelpful}: ${clip(a.reason, 120)}`
          : KEPT_DETAIL.notHelpful,
      });
      continue;
    }
    const queries = a.queries.map((q) => q.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const taken: Bounds[] = [];
    let room = findImageRoom(deck, n, { invisible });
    for (let k = 0; k < perSlide; k++) {
      const order = [a.placement, ...IMAGE_PLACEMENTS.filter((p) => p !== a.placement)];
      const placement = order.find((p) => room.slots[p]);
      if (!placement) {
        if (k > 0)
          kept.push({
            id: `img:${n}:${k + 1}`,
            slide: n,
            text: clip(label(n)),
            reason: 'noRoom',
            detail: 'No room for a second picture without covering text or shapes',
          });
        break;
      }
      const bounds = room.slots[placement]!;
      plans.push({
        id: `img:${n}:${k + 1}`,
        slide: n,
        title: titleOf(deck, n),
        placement,
        bounds,
        queries: k === 0 ? queries : [...queries.slice(k), ...queries.slice(0, k)],
        alt: tidyAlt(a.alt),
        reason: a.reason.trim(),
      });
      taken.push(bounds);
      room = findImageRoom(deck, n, { invisible, taken });
    }
  }
  if (failed && answers.size > 0) info.failed = false;
  return { plans, report: { fixed: [], kept, unsure, notes: [...info.notes] }, ai: info };
}

/**
 * Finds photos for each plan: its queries in order until one gives results (at most `limit`
 * candidates). Plans whose queries find nothing get an empty list. Searches one plan at a time.
 */
export async function findCandidates(
  plans: readonly ImagePlan[],
  source: ImageSource,
  o: { onProgress?: (done: number, total: number) => void } = {},
): Promise<Map<string, { query: string; candidates: ImageCandidate[] }>> {
  const out = new Map<string, { query: string; candidates: ImageCandidate[] }>();
  let done = 0;
  o.onProgress?.(0, plans.length);
  for (const p of plans) {
    let found: { query: string; candidates: ImageCandidate[] } = {
      query: p.queries[0] ?? '',
      candidates: [],
    };
    for (const q of p.queries) {
      const candidates = await source.search(q, { orientation: orientationOf(p.bounds) });
      if (candidates.length) {
        found = { query: q, candidates };
        break;
      }
    }
    out.set(p.id, found);
    o.onProgress?.(++done, plans.length);
  }
  return out;
}

// ── inserting the chosen photos ───────────────────────────────────────────

/** One chosen photo for one plan. */
export interface ImagePick {
  id: string;
  slide: number;
  bounds: Bounds;
  bytes: Uint8Array;
  /** Alt text of the picture. */
  alt: string;
  /** `Photo: <photographer> on <source>`, appended to the slide's speaker notes. */
  credit?: { photographer: string; source: string };
}

export interface AddImagesResult {
  bytes: Uint8Array;
  report: FixReport;
  verify: EditReport;
  /** Plan ids that were added. */
  added: string[];
}

/** Text that may go into a notes line or alt text: one line, no control characters. */
const oneLine = (s: string, max: number): string =>
  s
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

export const creditLine = (c: NonNullable<ImagePick['credit']>): string =>
  `Photo: ${oneLine(c.photographer, 80) || 'Unknown'} on ${oneLine(c.source, 40)}`;

const meets = (a: Bounds, b: { x0: number; y0: number; x1: number; y1: number }): boolean =>
  a.x < b.x1 && b.x0 < a.x + a.cx && a.y < b.y1 && b.y0 < a.y + a.cy;

/** Why a pick cannot go where it says, or null. */
function pickProblem(deck: Deck, p: ImagePick, invisible: ReadonlySet<string>): string | null {
  const { cx, cy } = deck.slideSize;
  const b = p.bounds;
  if (!deck.slides[p.slide - 1]) return 'the slide does not exist';
  if (b.cx <= 0 || b.cy <= 0 || b.x < 0 || b.y < 0 || b.x + b.cx > cx || b.y + b.cy > cy)
    return 'the place is outside the slide';
  if (slideObstacles(deck, p.slide, invisible).obstacles.some((o) => meets(b, o)))
    return 'the picture would cover text or a shape';
  return null;
}

/**
 * Add images, step 2: puts each chosen photo on its slide at the planned place, cropped evenly
 * to fill it without distortion, with alt text, and appends `Photo: <name> on <source>` to the
 * slide's speaker notes (existing notes kept). Original shapes and text never change. The
 * output is verified against the input (only these pictures and notes lines added); a slide
 * whose picture cannot be added or checked is left unchanged and listed under Need your call.
 */
export function addImagesToDeck(input: Uint8Array, picks: readonly ImagePick[]): AddImagesResult {
  const report: FixReport = { fixed: [], kept: [], unsure: [], notes: [] };
  const deck = loadDeck(openPackage(input));
  const invisible = new Set(
    analyseEmptyPlaceholders(deck)
      .filter((e) => e.status === 'remove')
      .map((e) => e.shapeId),
  );
  const label = (n: number) =>
    clip((deck.slides[n - 1] ? titleOf(deck, n) : '') || `Slide ${n}`);
  const refuse = (p: ImagePick, reason: string, why: string) =>
    report.unsure.push({
      id: p.id,
      slide: p.slide,
      text: label(p.slide),
      reason,
      detail: `No picture added: ${why}`,
    });
  type Ready = ImagePick & {
    contentType: 'image/jpeg' | 'image/png';
    crop: PictureExpect['srcRect'];
  };
  const bySlide = new Map<number, Ready[]>();
  for (const p of picks) {
    const type = sniffPicture(p.bytes);
    const size = imageSize(p.bytes);
    if (!type || !size) {
      refuse(p, 'badImage', 'the photo is not a JPEG or PNG image');
      continue;
    }
    const problem = pickProblem(deck, p, invisible);
    if (problem) {
      refuse(p, 'wouldOverlap', problem);
      continue;
    }
    const crop = coverCrop(size.width, size.height, p.bounds);
    const list = bySlide.get(p.slide) ?? [];
    if (
      list.some((q) =>
        meets(p.bounds, {
          x0: q.bounds.x,
          y0: q.bounds.y,
          x1: q.bounds.x + q.bounds.cx,
          y1: q.bounds.y + q.bounds.cy,
        }),
      )
    ) {
      refuse(p, 'wouldOverlap', 'the picture would cover another new picture');
      continue;
    }
    list.push({ ...p, contentType: type, crop });
    bySlide.set(p.slide, list);
  }

  const notesNow = (n: number): string =>
    deck
      .notesParagraphs(n)
      .map((x) => x.text)
      .join('\n');
  const build = (slides: readonly number[]) => {
    const d = loadDeck(openPackage(input));
    const edit = beginEdit(d);
    const ok: number[] = [];
    const refused: Array<{ n: number; message: string }> = [];
    for (const n of slides) {
      const list = bySlide.get(n)!;
      const credits = [...new Set(list.filter((p) => p.credit).map((p) => creditLine(p.credit!)))];
      const ops: Operation[] = list.map((p) => ({
        op: 'addPicture',
        slide: n,
        bounds: p.bounds,
        image: { data: toBase64(p.bytes), contentType: p.contentType },
        ...(isCropped(p.crop) ? { srcRect: p.crop! } : {}),
        altText: oneLine(p.alt, 180) || 'Photo',
      }));
      if (credits.length)
        ops.push({ op: 'setNotes', slide: n, text: credits.join('\n'), append: true });
      try {
        edit.apply(ops);
        ok.push(n);
      } catch (e) {
        if (!(e instanceof PptxError)) throw e;
        refused.push({ n, message: e.message });
      }
    }
    const pictures = new Map<number, PictureExpect[]>();
    const notes = new Map<number, string>();
    for (const n of ok) {
      const list = bySlide.get(n)!;
      pictures.set(
        n,
        list.map((p) => ({
          bounds: p.bounds,
          bytes: p.bytes,
          contentType: p.contentType,
          ...(isCropped(p.crop) ? { srcRect: p.crop! } : {}),
          altText: oneLine(p.alt, 180) || 'Photo',
        })),
      );
      const credits = [...new Set(list.filter((p) => p.credit).map((p) => creditLine(p.credit!)))];
      if (credits.length) {
        const before = notesNow(n);
        notes.set(n, before.trim() ? `${before}\n${credits.join('\n')}` : credits.join('\n'));
      }
    }
    const parts = ok.map((n) => deck.slides[n - 1]!.partName);
    const expectations: EditExpectations = {
      allowedParts: partSet([...parts, ...parts.map(relsPartOf)]),
      expectedPictures: pictures,
      ...(notes.size ? { expectedNotes: notes } : {}),
    };
    const bytes = edit.write();
    return { bytes, ok, refused, verify: verifyEdit(input, bytes, expectations) };
  };

  const slides = [...bySlide.keys()].sort((a, b) => a - b);
  const unchanged = (): AddImagesResult => ({
    bytes: input.slice(),
    report,
    verify: verifyEdit(input, input, { allowedParts: () => false }),
    added: [],
  });
  if (!slides.length) return unchanged();
  let run = build(slides);
  for (const r of run.refused)
    for (const p of bySlide.get(r.n)!)
      refuse(p, 'applyFailed', `the picture could not be added (${r.message})`);
  if (!run.ok.length) return unchanged();
  if (!run.verify.ok) {
    // find the slides that fail on their own; keep the others
    const good: number[] = [];
    for (const n of run.ok) {
      const one = build([n]);
      if (one.verify.ok) good.push(n);
      else {
        const first = one.verify.differences[0];
        for (const p of bySlide.get(n)!)
          refuse(
            p,
            'verifyFailed',
            `the check after the change failed${first ? ` (${first.where}: ${first.detail})` : ''}`,
          );
      }
    }
    if (!good.length) return unchanged();
    run = build(good);
    if (!run.verify.ok) {
      for (const n of good)
        for (const p of bySlide.get(n)!)
          refuse(p, 'verifyFailed', 'the check after the change failed');
      return unchanged();
    }
  }
  const added: string[] = [];
  for (const n of run.ok)
    for (const p of bySlide.get(n)!) {
      added.push(p.id);
      report.fixed.push({
        id: p.id,
        slide: n,
        text: label(n),
        reason: 'addImages',
        detail: `Picture added${p.credit ? ` (${creditLine(p.credit)})` : ''}, cropped to fit without covering text`,
      });
    }
  return { bytes: run.bytes, report, verify: run.verify, added };
}

const isCropped = (c: PictureExpect['srcRect']): boolean =>
  !!c && (c.l !== 0 || c.t !== 0 || c.r !== 0 || c.b !== 0);
