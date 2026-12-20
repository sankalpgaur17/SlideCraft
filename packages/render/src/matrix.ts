import type { Matrix } from './types.js';

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** m × n (apply n first, then m). */
export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export const translate = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
export const scale = (sx: number, sy: number): Matrix => [sx, 0, 0, sy, 0, 0];
export function rotate(deg: number): Matrix {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c, s, -s, c, 0, 0];
}

/**
 * Places a shape's own box (0,0 to w,h) at (x, y) in its parent's frame, rotated clockwise by
 * `deg` about its centre and flipped as asked.
 */
export function boxTransform(
  x: number,
  y: number,
  w: number,
  h: number,
  deg: number,
  flipH: boolean,
  flipV: boolean,
): Matrix {
  return [
    translate(x + w / 2, y + h / 2),
    rotate(deg),
    scale(flipH ? -1 : 1, flipV ? -1 : 1),
    translate(-w / 2, -h / 2),
  ].reduce(multiply);
}

export function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export const isIdentity = (m: Matrix): boolean =>
  m.every((v, i) => Math.abs(v - IDENTITY[i]!) < 1e-9);
