export function shapeId(slideIndex: number, nvId: number | string, dupOrdinal: number): string {
  return dupOrdinal >= 2 ? `s${slideIndex}-${nvId}~${dupOrdinal}` : `s${slideIndex}-${nvId}`;
}

export const paragraphId = (ownerId: string, p: number): string => `${ownerId}/p${p}`;
export const runId = (paraId: string, r: number): string => `${paraId}/r${r}`;
export const cellOwnerId = (shapeIdStr: string, row: number, col: number): string =>
  `${shapeIdStr}/c${row},${col}`;

export interface ParsedId {
  slideIndex: number;
  shapeKey: string;
  cell?: [number, number];
  paragraph?: number;
  run?: number;
}

const ID_RE = /^s(\d+)-([^/~]+(?:~\d+)?)(?:\/c(\d+),(\d+))?(?:\/p(\d+)(?:\/r(\d+))?)?$/;

export function parseId(id: string): ParsedId | null {
  const m = ID_RE.exec(id);
  if (!m) return null;
  const out: ParsedId = { slideIndex: Number(m[1]), shapeKey: m[2]! };
  if (m[3] !== undefined) out.cell = [Number(m[3]), Number(m[4])];
  if (m[5] !== undefined) out.paragraph = Number(m[5]);
  if (m[6] !== undefined) out.run = Number(m[6]);
  return out;
}
