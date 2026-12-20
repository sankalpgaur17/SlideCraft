import { pastDeadline } from '../ai/provider.js';
import type { AiImage, AiProvider, AiRequest, AiResponse } from '../ai/provider.js';
import { validateJson } from '../ai/validate-json.js';
import { SlideEditor } from './editor.js';
import type { EditorResult, EditOutcome } from './editor.js';
import type { SlideDescription } from './describe.js';
import { SLIDE_EDIT_SYSTEM } from './prompt.js';
import { checkEditOp, SLIDE_EDIT_ANSWER_SCHEMA } from './schema.js';
import type { EditOp, SlideEditAnswer } from './schema.js';

/** Draws one slide of a deck as a picture for the model (the browser renderer in the web app). */
export type RenderSlide = (
  deck: Uint8Array,
  slide: number,
) => Promise<AiImage | null> | AiImage | null;

/** The default goal of a "make it look professional" run. */
export const DEFAULT_EDIT_GOAL =
  'Make this slide look professional: readable sizes, aligned, consistent, no cut off or overlapping text, keep all words.';

export interface ProposeEditsInput {
  deck: Uint8Array;
  provider: AiProvider;
  /** Slide pictures; without it (or when it fails) the model gets the brief only. */
  render?: RenderSlide;
  goal?: string;
  /** 1-based slides; all when omitted. */
  slides?: number[];
  /** Rounds per slide (apply, redraw, ask again): 1 or 2 (default 2). */
  rounds?: number;
  /** Ask only providers that keep no data (default true). */
  sensitive?: boolean;
  /** Longest one call may take (ms, default 60 000). */
  callTimeoutMs?: number;
  /** Time for one slide or batch, both rounds (ms, default 120 000): no second round after it. */
  slideBudgetMs?: number;
  /** Time for the whole run (ms, default 600 000): slides not reached are left alone. */
  deadlineMs?: number;
  /** Most small slides asked together (default 3; slides with a long brief go alone). */
  maxSlidesPerCall?: number;
  now?: () => number;
  onProgress?: (done: number, total: number) => void;
}

/** A question for the user, with a few choices and the recommended one (nothing applied yet). */
export interface NeedsYourCall {
  slide: number;
  question: string;
  /** Apply a choice with `applyEdits(result.bytes, [{ slide, ops }])`. */
  options: Array<{ label: string; ops: EditOp[] }>;
  recommended: number;
}

/** The short result for the page: what was fixed, what needs the user, what failed. */
export interface AiEditSummary {
  fixed: { count: number; sentences: string[] };
  leftAlone: Array<{ slide: number; reason: string }>;
  failed: Array<{ slide: number; sentence: string; reason: string }>;
  needsYourCall: NeedsYourCall[];
  notes: string[];
}

export interface AiEditRunInfo {
  calls: number;
  usage: { inputTokens: number; outputTokens: number };
  models: string[];
  providers: string[];
  /** Calls that failed (error or timeout). */
  failures: number;
  /** Retries sent with `escalate: true` (the gateway may answer with the paid model). */
  escalations: number;
}

export interface ProposeEditsResult extends EditorResult {
  summary: AiEditSummary;
  ai: AiEditRunInfo;
}

/** Brief JSON below this many characters counts as a small slide (may share a call). */
const SMALL_BRIEF = 1500;
const MAX_IMAGES = 6;
const OUTPUT_PER_SLIDE = 1200;
const MAX_OUTPUT = 4000;

const timers = globalThis as unknown as {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
};

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let id: unknown;
  return Promise.race([
    p,
    new Promise<T>((_, reject) => {
      id = timers.setTimeout(() => reject(new Error('the AI call timed out')), ms);
    }),
  ]).finally(() => timers.clearTimeout(id));
}

/** Problems of an answer: schema, slides that were not asked, or every operation refused. */
function answerProblems(output: unknown, briefs: ReadonlyMap<number, SlideDescription>): string[] {
  const errs = validateJson(output, SLIDE_EDIT_ANSWER_SCHEMA);
  if (errs.length) return errs.slice(0, 8);
  const a = output as SlideEditAnswer;
  const out: string[] = [];
  let ops = 0;
  let refused = 0;
  const first: string[] = [];
  for (const [i, s] of a.slides.entries()) {
    const desc = briefs.get(s.slide);
    if (!desc) {
      out.push(`$.slides[${i}].slide: slide ${s.slide} was not asked`);
      continue;
    }
    for (const op of s.ops) {
      ops++;
      const p = checkEditOp(op, desc);
      if (p.length) {
        refused++;
        if (first.length < 5) first.push(...p);
      }
    }
  }
  if (ops > 0 && refused === ops)
    out.push(`every operation was refused: ${first.slice(0, 5).join('; ')}`);
  return out;
}

/**
 * Asks the `slideEdit` model, slide by slide (small slides a few together), for operations toward
 * `goal`, with a picture of each slide (`render`) and its brief (`describeSlide`), and applies
 * them through a `SlideEditor` (checked, gated, verified). Up to two rounds: after applying, the
 * slide is drawn again and the model sees what was applied, what was refused and what remains.
 * An answer that fails the schema (or has every operation refused) is asked once more with the
 * errors and `escalate: true`. A provider failure leaves that slide alone and the run goes on.
 * Requests are deterministic, so wrapping `provider` in a `RecordingProvider` lets a second run
 * be served from `replay()` without new calls.
 */
export async function proposeEdits(input: ProposeEditsInput): Promise<ProposeEditsResult> {
  const now = input.now ?? Date.now;
  const start = now();
  const deadline = start + (input.deadlineMs ?? 600_000);
  const rounds = Math.max(1, Math.min(2, Math.floor(input.rounds ?? 2)));
  const callTimeout = input.callTimeoutMs ?? 60_000;
  const budget = input.slideBudgetMs ?? 120_000;
  const goal = (input.goal ?? DEFAULT_EDIT_GOAL).slice(0, 500);
  const editor = new SlideEditor(input.deck);
  const count = editor.deck.slides.length;
  const slides = (input.slides ?? Array.from({ length: count }, (_, i) => i + 1)).filter(
    (n) => Number.isInteger(n) && n >= 1 && n <= count,
  );
  const ai: AiEditRunInfo = {
    calls: 0,
    usage: { inputTokens: 0, outputTokens: 0 },
    models: [],
    providers: [],
    failures: 0,
    escalations: 0,
  };
  const summary: AiEditSummary = {
    fixed: { count: 0, sentences: [] },
    leftAlone: [],
    failed: [],
    needsYourCall: [],
    notes: [],
  };
  const outOfTime = (): boolean => now() >= deadline || pastDeadline(input.provider);

  // batches: small slides together (consecutive, at most maxSlidesPerCall), big ones alone
  const per = Math.max(1, Math.min(MAX_IMAGES, input.maxSlidesPerCall ?? 3));
  const groups: Array<{ slides: number[]; small: boolean }> = [];
  for (const n of slides) {
    const small = JSON.stringify(editor.describe(n).structure).length < SMALL_BRIEF;
    const last = groups[groups.length - 1];
    if (last && small && last.small && last.slides.length < per) last.slides.push(n);
    else groups.push({ slides: [n], small });
  }
  const batches = groups.map((g) => g.slides);

  const call = async (req: AiRequest, ms: number): Promise<AiResponse> => {
    ai.calls++;
    if (req.escalate) ai.escalations++;
    try {
      const res = await withTimeout(
        Promise.resolve(input.provider.complete(req, { timeoutMs: ms })),
        ms,
      );
      const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
      ai.usage.inputTokens += n(res?.usage?.inputTokens);
      ai.usage.outputTokens += n(res?.usage?.outputTokens);
      if (typeof res?.model === 'string' && !ai.models.includes(res.model))
        ai.models.push(res.model);
      if (typeof res?.provider === 'string' && !ai.providers.includes(res.provider))
        ai.providers.push(res.provider);
      return res;
    } catch (e) {
      ai.failures++;
      throw e;
    }
  };

  const picture = async (bytes: Uint8Array, slide: number): Promise<AiImage | null> => {
    if (!input.render) return null;
    try {
      const img = await input.render(bytes, slide);
      return img && typeof img.dataBase64 === 'string' && img.dataBase64 ? img : null;
    } catch {
      return null;
    }
  };

  let done = 0;
  for (const batch of batches) {
    if (outOfTime()) {
      for (const n of batch)
        summary.leftAlone.push({ slide: n, reason: 'Ran out of time; run again for this slide' });
      continue;
    }
    const batchStart = now();
    const previous = new Map<number, { applied: string[]; refused: string[] }>();
    let open = [...batch];
    for (let round = 1; round <= rounds && open.length; round++) {
      if (round > 1 && (now() - batchStart >= budget || outOfTime())) break;
      const bytes = round > 1 && input.render ? editor.bytes() : input.deck;
      const briefs = new Map<number, SlideDescription>();
      const images: AiImage[] = [];
      for (const n of open) {
        briefs.set(n, editor.describe(n));
        const img = await picture(bytes, n);
        if (img) images.push(img);
      }
      const base = {
        goal,
        slides: open.map((n) => ({
          slide: n,
          brief: briefs.get(n)!.structure,
          ...(previous.has(n) ? { previous: previous.get(n) } : {}),
        })),
        pictures: images.length === open.length ? 'one per slide, in order' : 'none',
      };
      const req: AiRequest = {
        task: 'slideEdit',
        tier: 'strong',
        system: SLIDE_EDIT_SYSTEM,
        input: base,
        outputSchema: SLIDE_EDIT_ANSWER_SCHEMA,
        maxOutputTokens: Math.min(MAX_OUTPUT, OUTPUT_PER_SLIDE * open.length),
        ...(images.length === open.length ? { images } : {}),
        ...(input.sensitive === false ? { sensitive: false } : {}),
      };
      const remaining = Math.max(
        1,
        Math.min(callTimeout, budget - (now() - batchStart), deadline - now()),
      );
      let answer: SlideEditAnswer | null = null;
      let why = '';
      try {
        const res = await call(req, remaining);
        const problems = answerProblems(res?.output, briefs);
        if (!problems.length) answer = res.output as SlideEditAnswer;
        else if (!outOfTime()) {
          const res2 = await call(
            { ...req, input: { ...base, previousErrors: problems }, escalate: true },
            Math.max(1, Math.min(callTimeout, deadline - now())),
          );
          const p2 = answerProblems(res2?.output, briefs);
          if (!p2.length) answer = res2.output as SlideEditAnswer;
          else why = `the AI's answer could not be used (${p2.slice(0, 2).join('; ')})`;
        } else why = 'ran out of time';
      } catch (e) {
        why = `the AI could not be reached (${e instanceof Error ? e.message : String(e)})`;
      }
      if (!answer) {
        if (round === 1)
          for (const n of open)
            summary.leftAlone.push({ slide: n, reason: `Left as it was: ${why}` });
        else summary.notes.push(`Second look skipped for slides ${open.join(', ')}: ${why}`);
        break;
      }
      const next: number[] = [];
      for (const n of open) {
        const a = answer.slides.find((s) => s.slide === n);
        if (!a) continue;
        const desc = briefs.get(n)!;
        for (const c of a.needsYourCall ?? []) {
          const options = c.options.filter(
            (o) => o.ops.length > 0 && o.ops.every((op) => !checkEditOp(op, desc).length),
          );
          if (options.length >= 2)
            summary.needsYourCall.push({
              slide: n,
              question: c.question,
              options,
              recommended: Math.max(0, Math.min(options.length - 1, c.recommended)),
            });
        }
        const outcomes: EditOutcome[] = a.ops.length ? editor.apply(n, a.ops) : [];
        previous.set(n, {
          applied: outcomes.filter((o) => o.status === 'applied').map((o) => o.sentence),
          refused: outcomes
            .filter((o) => o.status === 'dropped')
            .map((o) => `${o.sentence}: ${o.why ?? 'refused'}`),
        });
        const after = editor.describe(n).structure;
        const problems = after.overflow.length + after.overlaps.length + after.offSlide.length;
        if (!a.done && (outcomes.length > 0 || problems > 0)) next.push(n);
      }
      open = next;
    }
    done += batch.length;
    input.onProgress?.(done, slides.length);
  }

  const result = editor.finish();
  for (const o of result.outcomes)
    if (o.status === 'applied') summary.fixed.sentences.push(o.sentence);
    else summary.failed.push({ slide: o.slide, sentence: o.sentence, reason: o.why ?? 'refused' });
  summary.fixed.count = summary.fixed.sentences.length;
  for (const c of summary.needsYourCall)
    if (!summary.leftAlone.some((l) => l.slide === c.slide))
      summary.leftAlone.push({
        slide: c.slide,
        reason: `This slide needs your call: ${c.question}`,
      });
  return { ...result, summary, ai };
}
