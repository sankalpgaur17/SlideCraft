import { assertScope } from '../scope/guard.js';
import {
  assertEditOk,
  beginEdit,
  loadDeck,
  openPackage,
  PptxError,
  verifyEdit,
} from '@slidecraft/pptx-core';
import type {
  ChangeRecord,
  Deck,
  EditExpectations,
  EditReport,
  EditSession,
  Operation,
  TextFit,
} from '@slidecraft/pptx-core';
import { clip, emptyReport, partSet, shapeIdOf } from '../fixers/common.js';
import type { FixReport } from '../fixers/common.js';
import { fitRegressions, fitSnapshot } from '../fit/report.js';

/** Rounds of the fit check (each shrinks the boxes still too full by 5 %). */
const FIT_ROUNDS_MAX = 10;

/** One accepted AI proposal, as shown before/after in the review and applied by the engine. */
export type AiEdit =
  | {
      kind: 'paragraph';
      /** Slide paragraph id (also inside tables and groups). */
      id: string;
      slide: number;
      before: string;
      after: string;
      /** Language tag for the new text's runs (Translate). */
      lang?: string;
      /** Reading direction to set on the paragraph (Translate into or out of Arabic). */
      rtl?: boolean;
      /** Shrink the text box when the new text is longer (Translate). */
      fit?: boolean;
      /**
       * Replace only these parts of the paragraph (offsets into `before`, not overlapping), so a
       * typed enumerator ("1."), a trailing colon in its own run or a bold lead-in keep their
       * formatting; `after` is the whole paragraph text afterwards. Without it the whole text is
       * replaced (and takes the first text run's formatting).
       */
      ranges?: Array<{ start: number; end: number; text: string }>;
    }
  | {
      kind: 'notes';
      /** `notes:<slide>`. */
      id: string;
      slide: number;
      before: string;
      after: string;
      lang?: string;
    }
  | {
      kind: 'altText';
      /** Shape id. */
      id: string;
      slide: number;
      before: string | null;
      /** null when marked decorative. */
      after: string | null;
      decorative: boolean;
    };

/** Scope of each AI tool, by the reason code it reports. */
const SCOPE_OF_REASON: Record<string, string> = {
  tightenText: 'tightenText',
  changeTone: 'changeTone',
  betterTitles: 'betterTitles',
  translate: 'translateDeck',
  speakerNotes: 'generateSpeakerNotes',
  altText: 'generateAltText',
};

export interface ApplyOptions {
  /** Smallest font scale (%) a box may shrink to so longer text fits; default 60. */
  minFontScale?: number;
  /** Reason code for the Fixed entries (the tool's name). */
  reason: string;
}

export interface ApplyResult {
  bytes: Uint8Array;
  changes: ChangeRecord[];
  verify: EditReport;
  expectations: EditExpectations;
  report: FixReport;
  /** The edits now in the output. */
  applied: AiEdit[];
}

/** Relative width of a character for the fit estimate (full-width CJK ≈ 2 Latin letters). */
function charWidth(ch: string): number {
  if (
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303F\uFF00-\uFFEF]/u.test(
      ch,
    )
  )
    return 1.9;
  if (/\p{Script=Devanagari}/u.test(ch)) return 1.1;
  if (/\p{Script=Arabic}/u.test(ch)) return 0.95;
  if (/\s/.test(ch)) return 0.5;
  return 1;
}

/** Estimated drawn width of a text, in average Latin letters. */
export function textWidth(text: string): number {
  let w = 0;
  for (const ch of text) if (ch !== '\n') w += charWidth(ch);
  return w;
}

/**
 * Font scale (%) a box needs so `after` takes the room `before` took: text area grows with the
 * square of the size, so scale = current / sqrt(lengthRatio), rounded down to 5 % steps.
 * Null when the new text is no more than 5 % wider (no change needed).
 */
export function fitScale(before: string, after: string, current = 100): number | null {
  const b = textWidth(before);
  const ratio = b > 0 ? textWidth(after) / b : 1;
  if (ratio <= 1.05) return null;
  return Math.floor(current / Math.sqrt(ratio) / 5) * 5;
}

/** The ops of one edit, run against the deck as it is now (run ids of a rewritten paragraph). */
function applyOne(edit: EditSession, deck: Deck, e: AiEdit): ChangeRecord[] {
  if (e.kind === 'notes')
    return edit.apply([
      { op: 'setNotes', slide: e.slide, text: e.after, ...(e.lang ? { lang: e.lang } : {}) },
    ]);
  if (e.kind === 'altText')
    return edit.apply([
      e.decorative
        ? { op: 'setAltText', id: e.id, text: null, decorative: true }
        : { op: 'setAltText', id: e.id, text: e.after },
    ]);
  const recs: ChangeRecord[] = [];
  if (e.ranges?.length) {
    // right to left, one at a time, so the offsets of the parts still to do stay valid
    try {
      for (const r of [...e.ranges].sort((a, b) => b.start - a.start))
        recs.push(
          ...edit.apply([
            {
              op: 'replaceInParagraph',
              paragraphId: e.id,
              start: r.start,
              end: r.end,
              text: r.text,
            },
          ]),
        );
    } catch (err) {
      undoRecords(edit, recs);
      throw err;
    }
  } else
    recs.push(...edit.apply([{ op: 'replaceParagraphText', paragraphId: e.id, text: e.after }]));
  const more: Operation[] = [];
  if (e.lang)
    for (const r of deck.getParagraph(e.id).runs)
      if (r.kind === 'text' && r.text !== '')
        more.push({ op: 'setLang', runId: r.id, lang: e.lang });
  if (e.rtl !== undefined) more.push({ op: 'setParagraphRtl', paragraphId: e.id, rtl: e.rtl });
  if (!more.length) return recs;
  try {
    return [...recs, ...edit.apply(more)];
  } catch (err) {
    undoRecords(edit, recs);
    throw err;
  }
}

function undoRecords(edit: EditSession, recs: readonly ChangeRecord[]): void {
  const live = new Set(edit.changes().map((c) => c.id));
  for (const r of [...recs].reverse()) if (live.has(r.id)) edit.undo(r.id);
}

const refusal = (e: unknown): string =>
  e instanceof PptxError ? e.message : e instanceof Error ? e.message : String(e);

function itemOf(e: AiEdit) {
  return {
    id: e.id,
    slide: e.slide,
    text: clip(e.before || e.after || ''),
  };
}

/** Does a verifier difference (`where`: a model id, `slide N` or a part) concern this edit? */
function concerns(e: AiEdit, where: string): boolean {
  if (e.kind === 'notes')
    return where === `slide ${e.slide}` || where.toLowerCase().includes('notes');
  if (e.kind === 'altText') return where === e.id;
  return where === e.id || where.startsWith(`${e.id}/`) || where === shapeIdOf(e.id);
}

/**
 * Applies accepted AI proposals to a copy of the deck (never `input`), one at a time: an edit
 * the engine refuses is left out and listed under "Need your call". Translated text that is
 * longer shrinks its box (`setTextFit`, 5 % steps down to `minFontScale`); a box that would need
 * more is left in the original language. The output is verified against `input`; edits the
 * verifier objects to are undone and listed, the rest verified again.
 */
export function applyAiEdits(
  input: Uint8Array,
  edits: readonly AiEdit[],
  options: ApplyOptions,
): ApplyResult {
  const minScale = options.minFontScale ?? 60;
  const deck = loadDeck(openPackage(input));
  const edit = beginEdit(deck);
  const report = emptyReport();
  const done = new Map<AiEdit, ChangeRecord[]>();
  const refuse = (e: AiEdit, reason: string, detail: string): void => {
    report.unsure.push({ ...itemOf(e), reason, detail });
  };

  // shapes whose translated text needs shrinking: decided before any edit
  const fitOf = new Map<string, TextFit>();
  const tooLong = new Set<string>();
  const underBox = new Set<string>();
  const longerTables = new Set<string>();
  const byShape = new Map<string, Array<Extract<AiEdit, { kind: 'paragraph' }>>>();
  for (const e of edits)
    if (e.kind === 'paragraph' && e.fit)
      byShape.set(shapeIdOf(e.id), [...(byShape.get(shapeIdOf(e.id)) ?? []), e]);
  // the shapes' text and fit before any edit, to plan (and re-plan) their shrinking
  const original = new Map<
    string,
    {
      paras: Array<{ id: string; text: string }>;
      fit: ReturnType<typeof deck.resolveShape>['autofit']['value'];
    }
  >();
  /** The fit for a shape holding `list`'s new texts (null: no shrink needed), with its scale. */
  const planFit = (
    id: string,
    list: ReadonlyArray<Extract<AiEdit, { kind: 'paragraph' }>>,
  ): { scale: number; fit: TextFit } | null => {
    const o = original.get(id)!;
    const after = new Map(list.map((e) => [e.id, e.after]));
    const before = o.paras.map((p) => p.text).join('\n');
    const now = o.paras.map((p) => after.get(p.id) ?? p.text).join('\n');
    const scale = fitScale(before, now, currentScale(id));
    if (scale === null) return null;
    return { scale, fit: fitAt(id, scale) };
  };
  /** The shape's font scale (%) before any edit. */
  const currentScale = (id: string): number => {
    const fit = original.get(id)!.fit;
    return fit?.type === 'normal' ? Math.round(fit.fontScale * 100) : 100;
  };
  /** The fit that draws the shape's text at `scale` %. */
  const fitAt = (id: string, scale: number): TextFit => {
    const fit = original.get(id)!.fit;
    return {
      fontScale: scale,
      ...(fit?.type === 'normal' && fit.lineSpacingReduction > 0
        ? { lnSpcReduction: Math.round(fit.lineSpacingReduction * 100) }
        : scale <= 80
          ? { lnSpcReduction: 10 }
          : {}),
    };
  };
  let covered: Set<string> | undefined;
  /** Text shapes with characters under another shape's box. */
  const coveredText = (): Set<string> => {
    if (!covered) {
      covered = new Set();
      const snap = fitSnapshot(deck);
      const boxOf = (id: string) => (snap.shapes.get(id) ?? snap.obstacles?.get(id))?.box;
      for (const [k, list] of snap.covered ?? []) {
        const [a, b] = k.split('>') as [string, string];
        const [x, y] = [boxOf(a), boxOf(b)];
        // a box on the text (a card), not text spilling out of its own box onto the next
        const on =
          !!x &&
          !!y &&
          Math.min(x.x + x.w, y.x + y.w) > Math.max(x.x, y.x) &&
          Math.min(x.y + x.h, y.y + y.h) > Math.max(x.y, y.y);
        if (on && list.some((n) => n > 0.5)) covered.add(a);
      }
    }
    return covered;
  };
  for (const [id, list] of byShape) {
    const shape = deck.getShape(id);
    if (shape.kind !== 'shape') {
      // table cells cannot shrink: noted when the text gets longer
      if (list.some((e) => fitScale(e.before, e.after) !== null)) longerTables.add(id);
      continue;
    }
    original.set(id, {
      paras: shape.paragraphs.map((p) => ({ id: p.id, text: p.runs.map((r) => r.text).join('') })),
      fit: deck.resolveShape(id).autofit.value,
    });
    // text partly under another box (or a box lying on text) keeps its language: the fit
    // estimate cannot vouch for a new script's line breaks there, and a renderer that draws a
    // shrunk box at full size would run the text further under that box
    if (coveredText().has(id)) {
      underBox.add(id);
      continue;
    }
    const planned = planFit(id, list);
    if (planned === null) continue;
    if (planned.scale < minScale) tooLong.add(id);
    else fitOf.set(id, planned.fit);
  }

  for (const e of edits) {
    if (e.kind === 'paragraph' && e.fit && tooLong.has(shapeIdOf(e.id))) {
      refuse(
        e,
        'tooLongToFit',
        `The translation would need the text shrunk below ${minScale}%: left in the original language`,
      );
      continue;
    }
    if (e.kind === 'paragraph' && e.fit && underBox.has(shapeIdOf(e.id))) {
      refuse(
        e,
        'wouldOverlap',
        'This text and another box overlap, so new line breaks could run words under that box: left in the original language',
      );
      continue;
    }
    try {
      done.set(e, applyOne(edit, deck, e));
    } catch (err) {
      refuse(e, 'engineRefused', `Left unchanged: ${refusal(err)}`);
    }
  }
  const fitRecords = new Map<string, ChangeRecord[]>();
  for (const id of fitOf.keys()) {
    const mine = [...done.keys()].filter(
      (e): e is Extract<AiEdit, { kind: 'paragraph' }> =>
        e.kind === 'paragraph' && shapeIdOf(e.id) === id,
    );
    if (!mine.length) continue;
    // planned from every edit; some may have been refused: shrink only for the text it now holds
    const fit = planFit(id, mine)?.fit;
    if (!fit) continue;
    try {
      fitRecords.set(id, edit.apply([{ op: 'setTextFit', id, fit }]));
    } catch (err) {
      for (const e of mine) {
        undoRecords(edit, done.get(e)!);
        done.delete(e);
        refuse(
          e,
          'engineRefused',
          `Left unchanged: the text could not be shrunk (${refusal(err)})`,
        );
      }
    }
  }

  // the fit estimate has the last word: a box whose translated text fits worse than the
  // original (overflows, runs onto other text, or a one-line text now wraps, as the fit guard
  // judges it) shrinks further in 5 % steps; below `minScale` its text stays in the original
  // language
  const fitted = (id: string) =>
    [...done.keys()].filter(
      (e): e is Extract<AiEdit, { kind: 'paragraph' }> =>
        e.kind === 'paragraph' && e.fit === true && shapeIdOf(e.id) === id,
    );
  if (original.size && [...original.keys()].some((id) => fitted(id).length)) {
    const before = fitSnapshot(loadDeck(openPackage(input)));
    for (let round = 0; round < FIT_ROUNDS_MAX; round++) {
      const now = fitSnapshot(loadDeck(openPackage(edit.write())));
      const bad = new Set(
        fitRegressions(before, now, { textChanges: true })
          .filter((r) => original.has(r.shapeId))
          .map((r) => r.shapeId)
          .filter((id) => fitted(id).length),
      );
      if (!bad.size) break;
      const last = round === FIT_ROUNDS_MAX - 1;
      for (const id of bad) {
        const recs = fitRecords.get(id);
        const scale = (recs ? fitOf.get(id)!.fontScale : currentScale(id)) - 5;
        if (recs) undoRecords(edit, recs);
        fitRecords.delete(id);
        fitOf.delete(id);
        if (scale < minScale || last) {
          for (const e of fitted(id)) {
            undoRecords(edit, done.get(e)!);
            done.delete(e);
            refuse(
              e,
              'tooLongToFit',
              `The translation would not fit its box even at ${minScale}%: left in the original language`,
            );
          }
          continue;
        }
        const fit = fitAt(id, scale);
        try {
          fitRecords.set(id, edit.apply([{ op: 'setTextFit', id, fit }]));
          fitOf.set(id, fit);
        } catch (err) {
          for (const e of fitted(id)) {
            undoRecords(edit, done.get(e)!);
            done.delete(e);
            refuse(
              e,
              'engineRefused',
              `Left unchanged: the text could not be shrunk (${refusal(err)})`,
            );
          }
        }
      }
    }
  }

  const expectationsOf = (): EditExpectations => {
    const paragraphs = new Map<string, string>();
    const rtl = new Map<string, boolean>();
    const notes = new Map<number, string>();
    const alt = new Map<string, string | null>();
    const decorative = new Map<string, boolean>();
    for (const e of done.keys()) {
      if (e.kind === 'paragraph') {
        paragraphs.set(e.id, e.after);
        if (e.rtl !== undefined) rtl.set(e.id, e.rtl);
      } else if (e.kind === 'notes') notes.set(e.slide, e.after);
      else {
        alt.set(e.id, e.after);
        if (e.decorative) decorative.set(e.id, true);
      }
    }
    const fits = new Map([...fitRecords.keys()].map((id) => [id, fitOf.get(id)!]));
    return {
      allowedParts: partSet(deck.slides.map((s) => s.partName)),
      ...(paragraphs.size ? { expectedParagraphTexts: paragraphs } : {}),
      ...(rtl.size ? { expectedRtl: rtl } : {}),
      ...(notes.size ? { expectedNotes: notes } : {}),
      ...(alt.size ? { expectedAltText: alt } : {}),
      ...(decorative.size ? { expectedDecorative: decorative } : {}),
      ...(fits.size ? { expectedFit: fits } : {}),
    };
  };

  let expectations = expectationsOf();
  let bytes = edit.write();
  let verify = verifyEdit(input, bytes, expectations);
  if (!verify.ok) {
    // undo the edits the verifier objects to, then check again
    const bad = [...done.keys()].filter((e) =>
      verify.differences.some((d) => concerns(e, d.where)),
    );
    for (const e of bad) {
      undoRecords(edit, done.get(e)!);
      done.delete(e);
      refuse(
        e,
        'verifyFailed',
        `Left unchanged: the check of the output found a problem (${verify.differences.find((d) => concerns(e, d.where))!.detail})`,
      );
    }
    for (const [id, recs] of fitRecords)
      if (![...done.keys()].some((e) => e.kind === 'paragraph' && shapeIdOf(e.id) === id)) {
        undoRecords(edit, recs);
        fitRecords.delete(id);
      }
    expectations = expectationsOf();
    bytes = edit.write();
    verify = verifyEdit(input, bytes, expectations);
  }
  assertEditOk(verify);
  const scope = SCOPE_OF_REASON[options.reason];
  if (scope) assertScope(scope, input, bytes);

  const applied = edits.filter((e) => done.has(e));
  for (const e of applied)
    report.fixed.push({
      ...itemOf(e),
      reason: options.reason,
      detail:
        e.kind === 'altText' && e.decorative
          ? 'Marked decorative (screen readers skip it)'
          : `"${clip(e.before ?? '', 80)}" → "${clip(e.after ?? '', 80)}"`,
    });
  for (const [id] of fitRecords) {
    const f = fitOf.get(id)!;
    report.notes.push(`Shape ${id}: text shrinks to ${f.fontScale}% so the longer text fits`);
  }
  for (const id of longerTables)
    if (byShape.get(id)!.some((e) => done.has(e)))
      report.notes.push(
        `Table ${id}: translated cells are longer in places; check that they still fit`,
      );
  return { bytes, changes: [...edit.changes()], verify, expectations, report, applied };
}
