/** Largest pupil move, in the drawing's units (the face is 48 wide). */
const REACH = 1.4;

/** Pupil offset towards a point, from the face's centre (pure, for tests). */
export function pupilOffset(
  face: { x: number; y: number },
  pointer: { x: number; y: number },
): { dx: number; dy: number } {
  const vx = pointer.x - face.x;
  const vy = pointer.y - face.y;
  const d = Math.hypot(vx, vy);
  if (d < 1) return { dx: 0, dy: 0 };
  // full reach from about 200 px away, less when the pointer is close
  const k = Math.min(1, d / 200) * REACH;
  return { dx: +((vx / d) * k).toFixed(2), dy: +((vy / d) * k).toFixed(2) };
}
