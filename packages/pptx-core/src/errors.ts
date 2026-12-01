export const ErrorCode = {
  NOT_ZIP: 'NOT_ZIP',
  ZIP_CORRUPT: 'ZIP_CORRUPT',
  ZIP_TOO_MANY_ENTRIES: 'ZIP_TOO_MANY_ENTRIES',
  ZIP_TOO_LARGE: 'ZIP_TOO_LARGE',
  ZIP_ENTRY_TOO_LARGE: 'ZIP_ENTRY_TOO_LARGE',
  ZIP_RATIO_EXCEEDED: 'ZIP_RATIO_EXCEEDED',
  ZIP_UNSAFE_PATH: 'ZIP_UNSAFE_PATH',
  ZIP_DUPLICATE_ENTRY: 'ZIP_DUPLICATE_ENTRY',
  ZIP_UNSUPPORTED_METHOD: 'ZIP_UNSUPPORTED_METHOD',
  ZIP_ENCRYPTED_ENTRY: 'ZIP_ENCRYPTED_ENTRY',
  ZIP_TOO_LARGE_TO_WRITE: 'ZIP_TOO_LARGE_TO_WRITE',
  ENCRYPTED: 'ENCRYPTED',
  LEGACY_PPT: 'LEGACY_PPT',
  STRICT_OOXML: 'STRICT_OOXML',
  MISSING_CONTENT_TYPES: 'MISSING_CONTENT_TYPES',
  MISSING_MAIN_PART: 'MISSING_MAIN_PART',
  UNSUPPORTED_FORMAT: 'UNSUPPORTED_FORMAT',
  XML_DOCTYPE_FORBIDDEN: 'XML_DOCTYPE_FORBIDDEN',
  XML_MALFORMED: 'XML_MALFORMED',
  PART_NOT_FOUND: 'PART_NOT_FOUND',
  PART_EXISTS: 'PART_EXISTS',
  PART_REACHABLE: 'PART_REACHABLE',
  CRC_MISMATCH: 'CRC_MISMATCH',
  MODEL_ID_NOT_FOUND: 'MODEL_ID_NOT_FOUND',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export class PptxError extends Error {
  readonly code: ErrorCode;
  readonly detail?: Record<string, unknown>;

  constructor(code: ErrorCode, message: string, detail?: Record<string, unknown>) {
    super(message);
    this.name = 'PptxError';
    this.code = code;
    if (detail !== undefined) this.detail = detail;
  }
}
