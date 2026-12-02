import type {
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

export type ToolJob =
  | { tool: 'inspect'; file: InFile }
  | { tool: 'clean'; file: InFile; options: CleanChoices }
  | { tool: 'split'; file: InFile; mode: SplitMode }
  | { tool: 'extract'; file: InFile; options: ExtractChoices }
  | { tool: 'compress'; file: InFile; options: CompressChoices }
  | { tool: 'merge'; files: InFile[] }
  | { tool: 'scan'; file: InFile }
  | { tool: 'pdf'; file: InFile; options: PdfChoices };

export type ToolName = ToolJob['tool'];

export type WorkerRequest = ToolJob & { id: number };

export interface DeckInfo {
  slides: number;
  hidden: number;
  sections: { name: string; slides: number }[];
  kind: string;
}

export interface PdfSummary {
  pages: number;
  notesPages: number;
  slideSize: { cx: number; cy: number };
  ppi: number;
}

export type Summary =
  | { tool: 'inspect'; info: DeckInfo }
  | { tool: 'clean'; report: CleanReport }
  | { tool: 'split'; slideCount: number; parts: SplitPart[] }
  | { tool: 'extract'; report: ExtractReport }
  | { tool: 'compress'; report: CompressReport }
  | { tool: 'merge'; report: MergeDecksReport }
  | { tool: 'scan'; result: ScanResult }
  | { tool: 'pdf'; summary: PdfSummary };

export interface ToolResult {
  summary: Summary;
  /** What the download button saves: the output file, or a ZIP of several. */
  download: OutFile | null;
  /** Every file the tool produced (inside the ZIP when there are several). */
  files: { name: string; size: number }[];
}

export type WorkerResponse =
  | { id: number; type: 'progress'; done: number; total: number; label: string }
  | { id: number; type: 'done'; result: ToolResult }
  | { id: number; type: 'error'; code: string | null; message: string };
