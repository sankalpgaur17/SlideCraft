export type Severity = 'P0' | 'P1' | 'P2';

export type OracleId = 'O1' | 'O2' | 'O3' | 'O4' | 'O5' | 'O6' | 'O7' | 'O8' | 'O9' | 'O10' | 'O11';

export interface Failure {
  caseId: string;
  family: string;
  tool: string;
  oracle: OracleId;
  severity: Severity;
  /** Short root-cause key used to group failures (e.g. `O5:overflow`). */
  cause: string;
  message: string;
  repro: string;
}

export interface Observation {
  caseId: string;
  family: string;
  tool: string;
  note: string;
}

export interface JobSpec {
  caseId: string;
  tool: string;
  /** Keep the output on disk for the render pass. */
  save?: string;
}

export interface JobResult {
  caseId: string;
  family: string;
  tool: string;
  status: 'ok' | 'refused' | 'error' | 'timeout' | 'crash';
  code?: string;
  ms: number;
  rssMb: number;
  heapMb: number;
  slides: number;
  inBytes: number;
  summary?: Record<string, unknown>;
  failures: Failure[];
  observations: Observation[];
  saved?: string[];
}
