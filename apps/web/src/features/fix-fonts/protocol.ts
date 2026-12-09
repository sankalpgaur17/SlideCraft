import type { AiReport, FontChoice } from '@slidecraft/tools';
import type { AiCheckOutcome } from '../ai-check/engine';
import type { GatewayConfig } from '../ai-tools/gateway';

/** Messages between the Fix fonts UI and its Web Worker. Bytes are transferred, not copied. */
export type WorkerRequest =
  | { id: number; type: 'analyse'; bytes: Uint8Array }
  /** `gateway`: the AI check decides the runs the rules are unsure about and reviews the fix. */
  | { id: number; type: 'fix'; bytes: Uint8Array; choice: FontChoice; gateway?: GatewayConfig };

export interface FontUse {
  font: string;
  chars: number;
  runs: number;
}

export interface AnalysisSummary {
  slides: number;
  textRuns: number;
  /** Fonts used, most used first. */
  fonts: FontUse[];
  /** Non-Latin scripts found (e.g. `Deva`, `Arab`). */
  scripts: string[];
  suggested: FontChoice;
  /** Fonts the visitor may pick (selectable list plus the deck's own theme fonts). */
  options: string[];
}

export interface ReportItem {
  text: string;
  slide: number;
  font: string | null;
  reason: string;
  /** The AI check's reason for this run, when it decided it. */
  ai?: string;
}

export interface FixSummary {
  /** Text runs whose font changed (the sum of `changes[].runs`). */
  fixed: number;
  /** Font changes, grouped: `from` → `to` with run counts. */
  changes: { from: string; to: string; runs: number }[];
  kept: ReportItem[];
  unsure: ReportItem[];
  choice: FontChoice;
  /** Present when the AI check was on: whether the AI decided, or rules only. */
  aiCheck?: AiCheckOutcome;
  /** What the AI check did (with `aiCheck.status` `used`). */
  ai?: AiReport;
}

export type WorkerResponse =
  | { id: number; type: 'analysed'; summary: AnalysisSummary }
  | { id: number; type: 'fixed'; summary: FixSummary; bytes: Uint8Array }
  | { id: number; type: 'error'; code: string | null; message: string };
