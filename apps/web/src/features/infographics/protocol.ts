import type {
  ChooseSuggestion,
  ContentKind,
  FixReport,
  Frame,
  InfoPlan,
  InfoStyle,
  LayoutFit,
  LayoutId,
  Mapping,
  SourceParagraph,
} from '@slidecraft/tools';
import type { GatewayConfig } from '../ai-tools/gateway';

type InFile = { name: string; bytes: Uint8Array };

/** A slide of the deck as the slide picker lists it. */
export interface InfoSlideLine {
  slide: number;
  title: string;
  /** Paragraphs of text under the title. */
  paragraphs: number;
  /** The first of them, for the list. */
  first: string;
  /** Best style for it (null: no text to use). */
  best: LayoutId | null;
}

/** One slide, read for the style gallery. */
export interface InfoSlideDetail {
  slide: number;
  title: string;
  paragraphs: SourceParagraph[];
  /** Every style, best first, each with whether it fits and why. */
  fits: LayoutFit[];
  /** The rules' mapping per style (the gallery draws these). */
  mappings: Record<LayoutId, Mapping>;
  /** Free area for a new slide and for replacing the text (null: none). */
  frames: { add: Frame | null; replace: Frame | null };
  style: InfoStyle;
  slideSize: { cx: number; cy: number };
}

export type InfoJob =
  | { tool: 'infoRead'; file: InFile }
  | { tool: 'infoSlide'; file: InFile; slide: number }
  | {
      tool: 'infoChoose';
      file: InFile;
      slide: number;
      maxItems: number;
      /** Null: no AI here, the page uses the rules' ranking and no call is made. */
      ai: GatewayConfig | null;
    }
  | {
      tool: 'infoPlan';
      file: InFile;
      slide: number;
      layout: LayoutId;
      maxItems: number;
      /** Null: the rules map the text (AI not switched on here). */
      ai: GatewayConfig | null;
    }
  | {
      tool: 'infoApply';
      file: InFile;
      plan: InfoPlan;
      mode: 'add' | 'replace';
      palette: 'shades' | 'accents';
      /** Set: the AI looks at the built slide once more and may polish it (safe edits only). */
      ai?: GatewayConfig | null;
    };

export type InfoSummary =
  | { tool: 'infoRead'; slides: InfoSlideLine[] }
  | { tool: 'infoSlide'; detail: InfoSlideDetail }
  | {
      tool: 'infoChoose';
      by: 'ai' | 'rules';
      kind: ContentKind | null;
      noneFit: boolean;
      noneReason: string;
      suggestions: ChooseSuggestion[];
      notes: string[];
      usage: { calls: number; tokens: number };
    }
  | {
      tool: 'infoPlan';
      plan: InfoPlan;
      by: 'ai' | 'rules';
      left: string[];
      notes: string[];
      usage: { calls: number; tokens: number };
    }
  | {
      tool: 'infoApply';
      report: FixReport;
      slide: number;
      /** The AI's last look: what it changed (empty: nothing needed), or null when not asked. */
      polish: { sentences: string[]; note: string | null } | null;
    };
