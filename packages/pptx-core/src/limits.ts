export interface Limits {
  /** Maximum number of ZIP entries. */
  maxEntries: number;
  /** Maximum total uncompressed bytes across all entries. */
  maxTotalUncompressed: number;
  /** Maximum uncompressed bytes for a single entry. */
  maxEntryUncompressed: number;
  /** Maximum uncompressed:compressed ratio for an entry. */
  maxRatio: number;
  /** Entries smaller than this (uncompressed bytes) skip the ratio check. */
  ratioCheckMinSize: number;
}

export const DEFAULT_LIMITS: Readonly<Limits> = Object.freeze({
  maxEntries: 10_000,
  maxTotalUncompressed: 500 * 1024 * 1024,
  maxEntryUncompressed: 100 * 1024 * 1024,
  maxRatio: 200,
  ratioCheckMinSize: 1_048_576,
});
