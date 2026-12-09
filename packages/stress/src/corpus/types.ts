/** One generated test deck. Built in code (seeded, deterministic); never committed as a binary. */
export interface DeckCase {
  id: string;
  family: string;
  description: string;
  tags: string[];
  build(): Promise<Uint8Array> | Uint8Array;
  /** true when tools are expected to refuse it with a ToolError (hostile/broken files) */
  expectRefusal?: boolean;
}

export interface Family {
  name: string;
  cases: DeckCase[];
}
