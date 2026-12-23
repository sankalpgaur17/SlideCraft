export const ToolErrorCode = {
  INVALID_CHOICE: 'INVALID_CHOICE',
  NO_FONT_TARGET: 'NO_FONT_TARGET',
  INVALID_OPTION: 'INVALID_OPTION',
  /** An output re-check found a planned change missing. */
  RECHECK_FAILED: 'RECHECK_FAILED',
  /** The output changed something the tool is not meant to change (scope guard). */
  OUT_OF_SCOPE: 'OUT_OF_SCOPE',
  /** Find & replace: the search text or pattern is not usable. */
  INVALID_QUERY: 'INVALID_QUERY',
  /** Find & replace: the regular expression does not compile (with the `u` flag). */
  INVALID_PATTERN: 'INVALID_PATTERN',
  /** Find & replace: the pattern took longer than its time budget. */
  SEARCH_TIMEOUT: 'SEARCH_TIMEOUT',
} as const;

export type ToolErrorCode = (typeof ToolErrorCode)[keyof typeof ToolErrorCode];

/** A typed failure raised by a tool (pptx-core failures stay `PptxError`). */
export class ToolError extends Error {
  readonly code: ToolErrorCode;
  readonly detail?: Record<string, unknown>;

  constructor(code: ToolErrorCode, message: string, detail?: Record<string, unknown>) {
    super(message);
    this.name = 'ToolError';
    this.code = code;
    if (detail !== undefined) this.detail = detail;
  }
}
