/** WCAG relative luminance of an `RRGGBB` colour. */
export function luminance(rgb: string): number {
  const ch = (i: number): number => {
    const c = parseInt(rgb.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(0) + 0.7152 * ch(2) + 0.0722 * ch(4);
}

/** WCAG contrast ratio (1…21) of two `RRGGBB` colours. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** `fg` drawn with opacity `alpha` (0…1) over `bg`, as `RRGGBB`. */
export function blend(fg: string, alpha: number, bg: string): string {
  if (alpha >= 1) return fg;
  let out = '';
  for (let i = 0; i < 6; i += 2) {
    const f = parseInt(fg.slice(i, i + 2), 16);
    const b = parseInt(bg.slice(i, i + 2), 16);
    out += Math.round(f * alpha + b * (1 - alpha))
      .toString(16)
      .padStart(2, '0');
  }
  return out.toUpperCase();
}
