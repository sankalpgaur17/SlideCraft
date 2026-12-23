import type {
  AddMarkOptions,
  AddMarkReport,
  MarkdownReport,
  TablesToExcelReport,
  BrandKit,
  BrandResult,
  EnglishVariant,
  SpellFix,
  SpellingResult,
  SlideAspect,
  FixReport,
  FontChoice,
  MakeProfessionalReport,
  ProStep,
  CleanReport,
  CompressLevel,
  CompressReport,
  ExtractReport,
  MergeDecksReport,
  ScanResult,
  SplitMode,
  SplitPart,
  TextFormat,
} from '@slidecraft/tools';
import type { AiCheckOutcome } from '../ai-check/engine';
import type { GatewayConfig } from '../ai-tools/gateway';
import type { AiJob, AiSummary } from '../ai-tools/protocol';
import type { InfoJob, InfoSummary } from '../infographics/protocol';

/** Messages between the file-tool pages and their Web Worker. Bytes are transferred, not copied. */
export interface InFile {
  name: string;
  bytes: Uint8Array;
}

export interface OutFile {
  name: string;
  mime: string;
  bytes: Uint8Array;
}

export interface CleanChoices {
  notes: boolean;
  comments: boolean;
  metadata: boolean;
  customProperties: boolean;
  thumbnail: boolean;
  hiddenSlides: boolean;
  hyperlinks: boolean;
  keepSlideJumps: boolean;
  macros: boolean;
}

export interface ExtractChoices {
  images: boolean;
  text: boolean;
  notes: boolean;
  textFormat: TextFormat;
}

export interface MarkdownChoices {
  slideNumbers: boolean;
  notes: boolean;
  hiddenSlides: boolean;
  images: boolean;
}

export interface ExcelChoices {
  charts: boolean;
}

/** Everything but the file name of `addMark` (the name comes from the file). */
export type MarkJobOptions = Omit<AddMarkOptions, 'fileName'>;

export interface CompressChoices {
  level: CompressLevel;
  removeUnused: boolean;
  pngToJpeg: boolean;
}

export type PdfSlideSize = 'match' | '16:9' | '4:3';
export type PdfQuality = 'balanced' | 'high';

export interface PdfChoices {
  slideSize: PdfSlideSize;
  quality: PdfQuality;
  notes: boolean;
  /** Small-memory device (phone): fewer pages are converted at once. */
  lowMemory?: boolean;
}

export interface FontSizeChoices {
  title: number;
  subtitle: number;
  body: number;
  caption: number;
  floor: number;
}

/** `keep`: no palette swap; a preset id; or six custom accents (RRGGBB). */
export type PaletteChoice = 'keep' | string | { accents: string[] };

export interface ColourChoices {
  map: boolean;
  palette: PaletteChoice;
}

export interface AlignmentChoices {
  /** Inches. */
  tolerance: number;
}

export interface StretchChoices {
  flagLowResolution: boolean;
}

/** `keep`: leave as is; `add` / `remove` on every slide. */
export type FooterAction = 'keep' | 'add' | 'remove';

export interface FooterChoices {
  slideNumber: FooterAction;
  date: FooterAction;
  /** `keep`, `remove` or set to `footerText`. */
  footer: FooterAction;
  footerText: string;
  skipTitleSlides: boolean;
}

export interface SlideSizeChoices {
  to: SlideAspect;
}

export interface CanvaChoices {
  fontNames: boolean;
  mergeLines: boolean;
  titles: boolean;
}

export interface ProChoices {
  steps: Record<ProStep, boolean>;
  /** Heading/body fonts; empty strings use the suggestion. */
  heading: string;
  body: string;
}

export interface SpellingChoices {
  variant: EnglishVariant;
  /** Check spelling with a dictionary (loaded from the site); off: consistency only. */
  dictionary: boolean;
}

/** Extra facts the options of some tools show. */
export type InspectExtra = 'fonts' | 'footer' | 'slideSize';

/** Tools that take the optional AI check (`gateway` set: the AI decides the unclear items). */
export const AI_CHECK_TOOLS = [
  'fontSizes',
  'colours',
  'alignment',
  'stretched',
  'footer',
  'slideSize',
  'canva',
  'pro',
  'brand',
  'spelling',
] as const;

export type AiCheckTool = (typeof AI_CHECK_TOOLS)[number];

type BaseJob =
  | { tool: 'inspect'; file: InFile; extras?: InspectExtra[] }
  | { tool: 'fontSizes'; file: InFile; options: FontSizeChoices }
  | { tool: 'colours'; file: InFile; options: ColourChoices }
  | { tool: 'alignment'; file: InFile; options: AlignmentChoices }
  | { tool: 'stretched'; file: InFile; options: StretchChoices }
  | { tool: 'footer'; file: InFile; options: FooterChoices }
  | { tool: 'slideSize'; file: InFile; options: SlideSizeChoices }
  | { tool: 'canva'; file: InFile; options: CanvaChoices }
  | { tool: 'pro'; file: InFile; options: ProChoices }
  | { tool: 'brand'; file: InFile; kit: BrandKit | null; reference?: InFile }
  | { tool: 'spelling'; file: InFile; options: SpellingChoices }
  | { tool: 'spellFix'; file: InFile; fix: SpellFix; replacement: string }
  | { tool: 'spellAll'; file: InFile; options: SpellingChoices }
  | { tool: 'clean'; file: InFile; options: CleanChoices }
  | { tool: 'split'; file: InFile; mode: SplitMode }
  | { tool: 'extract'; file: InFile; options: ExtractChoices }
  | { tool: 'markdown'; file: InFile; options: MarkdownChoices }
  | { tool: 'tables'; file: InFile; options: ExcelChoices }
  | { tool: 'mark'; file: InFile; options: MarkJobOptions }
  | { tool: 'compress'; file: InFile; options: CompressChoices }
  | { tool: 'merge'; files: InFile[] }
  | { tool: 'scan'; file: InFile }
  | { tool: 'pdf'; file: InFile; options: PdfChoices }
  | AiJob
  | InfoJob;

/**
 * One job for the worker. `gateway` switches the AI check on for the tools in `AI_CHECK_TOOLS`
 * and the Quality scan's free AI check (`scan`); ignored by the others; required by the AI
 * tools' own `ai` job.
 */
export type ToolJob = BaseJob & { gateway?: GatewayConfig };

export type ToolName = ToolJob['tool'];

export type WorkerRequest = ToolJob & { id: number };

export interface DeckInfo {
  slides: number;
  hidden: number;
  sections: { name: string; slides: number }[];
  kind: string;
  /** With the `fonts` extra: the suggested fonts and the fonts to choose from. */
  fonts?: { suggested: FontChoice; options: string[] };
  /** With the `footer` extra: slides showing each element, and the first footer text. */
  footer?: { slideNumber: number; footer: number; date: number; footerText: string | null };
  /** With the `slideSize` extra: the slide size (EMU) and its shape. */
  slideSize?: { cx: number; cy: number; aspect: SlideAspect | 'other' };
}

export interface PdfSummary {
  pages: number;
  notesPages: number;
  slideSize: { cx: number; cy: number };
  ppi: number;
}

export type FixerName =
  'fontSizes' | 'colours' | 'alignment' | 'stretched' | 'footer' | 'slideSize' | 'canva';

export type Summary =
  | { tool: 'inspect'; info: DeckInfo }
  | {
      tool: 'fix';
      fixer: FixerName;
      report: FixReport;
      /** Fix Canva/Google exports: fonts outside the theme (handed to Fix fonts). */
      offThemeFonts?: string[];
    }
  | { tool: 'pro'; report: MakeProfessionalReport }
  | {
      tool: 'brand';
      result: BrandResult;
      /** The rules used (read from the reference deck, or the kit given). */
      kit: BrandKit;
      from: 'reference' | 'kit';
    }
  | {
      tool: 'spelling';
      result: SpellingResult;
      /** Dictionary file used (en-IN uses the British one), or null. */
      dictionary: 'en-US' | 'en-GB' | null;
      /** Why no dictionary was used although one was asked for. */
      dictionaryNote?: string;
    }
  | { tool: 'spellFix'; report: FixReport; replaced: number }
  | { tool: 'spellAll'; report: FixReport; applied: number; remaining: number }
  | { tool: 'clean'; report: CleanReport }
  | { tool: 'split'; slideCount: number; parts: SplitPart[] }
  | { tool: 'extract'; report: ExtractReport }
  | { tool: 'markdown'; report: MarkdownReport }
  | { tool: 'tables'; report: TablesToExcelReport }
  | { tool: 'mark'; report: AddMarkReport }
  | { tool: 'compress'; report: CompressReport }
  | { tool: 'merge'; report: MergeDecksReport }
  | {
      tool: 'scan';
      result: ScanResult;
      /** Spelling dictionary used (null: none could be loaded, so no spelling findings). */
      dictionary?: 'en-US' | 'en-GB' | null;
      /** With a gateway: whether the AI checked the findings, or the rules-only report. */
      aiCheck?: AiCheckOutcome;
    }
  | { tool: 'pdf'; summary: PdfSummary }
  | AiSummary
  | InfoSummary;

export interface ToolResult {
  summary: Summary;
  /** What the download button saves: the output file, or a ZIP of several. */
  download: OutFile | null;
  /** Every file the tool produced (inside the ZIP when there are several). */
  files: { name: string; size: number }[];
  /** Present when the AI check was switched on: whether the AI decided, or rules only. */
  aiCheck?: AiCheckOutcome;
}

export type WorkerResponse =
  | { id: number; type: 'progress'; done: number; total: number; label: string }
  | { id: number; type: 'done'; result: ToolResult }
  | { id: number; type: 'error'; code: string | null; message: string };
