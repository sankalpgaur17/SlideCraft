/** A JSON Schema document describing an expected AI output. */
export type JsonSchema = { [key: string]: unknown };

/** Tokens used by one AI call. */
export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

/** One provider-neutral AI call: deck content travels as JSON data, never as instructions. */
export interface AiRequest {
  task: 'classifyFontRoles' | 'reviewFontFix';
  system: string;
  /** JSON data. */
  input: unknown;
  outputSchema: JsonSchema;
  maxOutputTokens: number;
}

export interface AiResponse {
  /** Parsed JSON output. */
  output: unknown;
  usage: Usage;
  model: string;
}

/** A vendor adapter (configured later); tests use a scripted fake. */
export interface AiProvider {
  complete(req: AiRequest): Promise<AiResponse>;
}
