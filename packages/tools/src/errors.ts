export const ToolErrorCode = {
  INVALID_CHOICE: 'INVALID_CHOICE',
  NO_FONT_TARGET: 'NO_FONT_TARGET',
  INVALID_OPTION: 'INVALID_OPTION',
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
