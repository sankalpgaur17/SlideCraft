import type {
  AiEdit,
  AiLanguage,
  AiRunInfo,
  ChartPlan,
  FixReport,
  NotesLength,
  Tone,
  TightenStrength,
} from '@slidecraft/tools';
import type { GatewayConfig } from './gateway';

/** The AI tools, by the name the worker knows them. */
export type AiToolName =
  'tighten' | 'tone' | 'titles' | 'translate' | 'altText' | 'notes' | 'chart';

/** Slides to work on: all, or a range (1-based, inclusive). */
export type SlideRange = { all: true } | { all: false; from: number; to: number };

export type AiChoices =
  | { tool: 'tighten'; slides: SlideRange; strength: TightenStrength; keepLength: boolean }
  | { tool: 'tone'; slides: SlideRange; tone: Tone }
  | { tool: 'titles'; slides: SlideRange }
  | {
      tool: 'translate';
      slides: SlideRange;
      to: AiLanguage;
      /** '' = detect. */
      from: AiLanguage | '';
      notes: boolean;
      altText: boolean;
    }
  | { tool: 'altText'; slides: SlideRange; language: AiLanguage; overwrite: boolean }
  | {
      tool: 'notes';
      slides: SlideRange;
      length: NotesLength;
      language: AiLanguage;
      overwrite: boolean;
    }
  | { tool: 'chart'; slides: SlideRange; replaceTable: boolean };

export type AiJob =
  /** Ask the AI and return its checked proposals (nothing is downloaded yet). */
  | {
      tool: 'ai';
      file: { name: string; bytes: Uint8Array };
      choices: AiChoices;
      gateway: GatewayConfig;
    }
  /** Apply the accepted proposals to a copy of the deck, verified against the original. */
  | {
      tool: 'aiApply';
      file: { name: string; bytes: Uint8Array };
      aiTool: Exclude<AiToolName, 'chart'>;
      edits: AiEdit[];
    }
  | { tool: 'chartApply'; file: { name: string; bytes: Uint8Array }; plans: ChartPlan[] };

export type AiSummary =
  | {
      tool: 'ai';
      aiTool: AiToolName;
      /** The run's report: what was kept and what the checks refused (`unsure`). */
      report: FixReport;
      /** Proposals that passed every check, for the review (paragraph, notes, alt text tools). */
      edits: AiEdit[];
      /** Proposed charts (Data to chart). */
      charts: ChartPlan[];
      ai: AiRunInfo;
    }
  | { tool: 'aiApply'; aiTool: AiToolName; report: FixReport; applied: number };
