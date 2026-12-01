import {
  assertEditOk,
  beginEdit,
  fontView,
  loadDeck,
  openPackage,
  verifyEdit,
} from '@slidecraft/pptx-core';
import type { ChangeRecord, Deck, EditReport, EditSession, FontSlot } from '@slidecraft/pptx-core';
import type { AiProvider, Usage } from '../ai/provider.js';
import type { ReviewFinding } from '../ai/review.js';
import { ToolError, ToolErrorCode } from '../errors.js';
import { analyseFonts } from './analyse.js';
import { planWith } from './plan.js';
import type { FontFixPlan, UnsureItem } from './plan.js';
import { suggestFonts } from './suggest.js';
import type { FontChoice } from './suggest.js';

export interface FontFixResult {
  bytes: Uint8Array;
  changes: ChangeRecord[];
  report: {
    fixed: number;
    kept: { runId: string; reason: string }[];
    unsure: UnsureItem[];
    aiNotes: string[];
    findings: ReviewFinding[];
    usage: Usage & { calls: number };
  };
  verify: EditReport;
}

export interface FixFontsOptions {
  choice?: Partial<FontChoice>;
  /** AI provider for the unsure items and the final review (step 3 task 8); rules-only without. */
  ai?: AiProvider;
}

const MAX_ATTEMPTS = 3;

function checkChoice(choice: Partial<FontChoice> | undefined): void {
  const faces = [choice?.heading, choice?.body, ...Object.values(choice?.scripts ?? {})];
  for (const f of faces)
    if (f !== undefined && (typeof f !== 'string' || f.trim() === '' || f.length > 128))
      throw new ToolError(ToolErrorCode.INVALID_CHOICE, 'A chosen font name is empty or too long', {
        font: f,
      });
}

/** Parts the font fixer may change: slides, layouts, masters, themes and presentation.xml. */
function allowedPartsOf(deck: Deck, mainPart: string): (part: string) => boolean {
  const allowed = new Set(
    [
      ...deck.slides.map((s) => s.partName),
      ...deck.layoutParts,
      ...deck.masterParts,
      ...deck.themeParts,
      mainPart,
    ].map((p) => p.toLowerCase()),
  );
  return (part) => allowed.has(part.toLowerCase());
}

const atTarget = (deck: Deck, id: string, want: Partial<Record<FontSlot, string>>): boolean => {
  const now = fontView(deck.resolveRun(id));
  return (Object.keys(want) as FontSlot[]).every((s) => now[s] === want[s]);
};

/**
 * Fixes the fonts of a deck (rules only until the AI steps land): open → analyse → suggest
 * (merged with `options.choice`) → plan → apply → re-check every planned run (any not at its
 * target is left unchanged and reported as unsure, then the plan is recomputed) → write →
 * verify against the original bytes. Never mutates `input`; a failed verification throws
 * `PptxError(EDIT_VERIFY_FAILED)`.
 */
export async function fixFonts(
  input: Uint8Array,
  options: FixFontsOptions = {},
): Promise<FontFixResult> {
  checkChoice(options.choice);
  const pkg = openPackage(input);
  const deck = loadDeck(pkg);
  const analysis = analyseFonts(deck);
  const suggested = suggestFonts(analysis);
  const choice: FontChoice = {
    heading: options.choice?.heading ?? suggested.heading,
    body: options.choice?.body ?? suggested.body,
    scripts: { ...suggested.scripts, ...options.choice?.scripts },
  };

  const demoted = new Set<string>();
  let plan: FontFixPlan;
  let edit: EditSession;
  for (let attempt = 1; ; attempt++) {
    plan = planWith(deck, analysis, choice, undefined, demoted);
    edit = beginEdit(deck);
    if (plan.ops.length) edit.apply(plan.ops);
    const missed = [...plan.expectedFonts]
      .filter(([id, want]) => !atTarget(deck, id, want))
      .map(([id]) => id);
    if (!missed.length || attempt === MAX_ATTEMPTS) break;
    edit.undoAll();
    for (const id of missed) demoted.add(id);
  }

  const bytes = edit.write();
  const verify = verifyEdit(input, bytes, {
    allowedParts: allowedPartsOf(deck, pkg.mainPart),
    expectedFonts: plan.expectedFonts,
  });
  assertEditOk(verify);
  return {
    bytes,
    changes: [...edit.changes()],
    report: {
      fixed: plan.fixedRuns.length,
      kept: plan.kept,
      unsure: plan.unsure,
      aiNotes: [],
      findings: [],
      usage: { inputTokens: 0, outputTokens: 0, calls: 0 },
    },
    verify,
  };
}
