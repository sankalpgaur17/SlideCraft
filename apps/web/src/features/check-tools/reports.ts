import type { BrandKit, BrandResult } from '@slidecraft/tools';

const where = (slide: number) => (slide === 0 ? 'Whole deck' : `Slide ${slide}`);

/** Brand check as Markdown: the rules used, then every deviation by slide. */
export function brandReportMarkdown(r: BrandResult, kit: BrandKit, fileName: string): string {
  const lines = [`# Brand check: ${fileName}`, ''];
  lines.push(
    r.deviations.length === 0
      ? `On brand: no deviations on ${r.slides} slides.`
      : `${r.deviations.length} deviations; ${r.slidesOnBrand} of ${r.slides} slides on brand.`,
    '',
    '## Brand rules',
    '',
  );
  if (kit.fonts.length) lines.push(`- Fonts: ${kit.fonts.join(', ')}`);
  if (kit.colours.length) lines.push(`- Colours: ${kit.colours.map((c) => `#${c}`).join(', ')}`);
  if (kit.logo) lines.push(`- Logo: ${kit.logo.name}`);
  if (kit.slideSize)
    lines.push(
      `- Slide size: ${(kit.slideSize.cx / 914400).toFixed(2)} × ${(kit.slideSize.cy / 914400).toFixed(2)} in`,
    );
  if (kit.sizes?.title) lines.push(`- Title size: ${kit.sizes.title} pt`);
  if (kit.sizes?.body) lines.push(`- Body size: ${kit.sizes.body} pt`);
  if (r.deviations.length) {
    lines.push('', '## Deviations', '');
    for (const d of r.deviations) lines.push(`- ${where(d.slide)}: ${d.detail}`);
  }
  return `${lines.join('\n')}\n`;
}
