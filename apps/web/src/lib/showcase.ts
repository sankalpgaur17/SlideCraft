/**
 * Before/after slide images for the home page hero. Every slide is original: built with
 * pptxgenjs from invented content and fixed by our own tools (the two AI pairs use scripted AI
 * answers), then rendered with LibreOffice. Regenerate with
 * `pnpm --filter @slidecraft/stress showcase` (see docs/showcase.md).
 */
export interface ShowcasePair {
  id: string;
  /** Tool name, as in the catalogue (`TOOLS`). */
  tool: string;
  /** A live tool's slug: the card links to `/tools/<toolSlug>`. */
  toolSlug: string;
  /** Short chip text for the after side. */
  label: string;
  before: string;
  after: string;
  /** Size of the after image (px). */
  width: number;
  height: number;
  /** Size of the before image (px); differs from the after only for 4:3 to 16:9. */
  beforeWidth: number;
  beforeHeight: number;
}

/** Largest size of one showcase image (bytes). */
export const SHOWCASE_MAX_BYTES = 60 * 1024;

const pair = (
  id: string,
  tool: string,
  toolSlug: string,
  label: string,
  before = { width: 960, height: 540 },
): ShowcasePair => ({
  id,
  tool,
  toolSlug,
  label,
  before: `/showcase/${id}-before.webp`,
  after: `/showcase/${id}-after.webp`,
  width: 960,
  height: 540,
  beforeWidth: before.width,
  beforeHeight: before.height,
});

export const SHOWCASE: readonly ShowcasePair[] = [
  pair('01-fonts', 'Fix fonts', 'fix-fonts', 'Fonts fixed'),
  pair('02-crowded', 'Make it professional', 'make-it-professional', 'Text fits again'),
  pair('03-alignment', 'Alignment & spacing', 'alignment-and-spacing', 'Boxes lined up'),
  pair('04-stretched', 'Stretched images', 'stretched-images', 'Picture unstretched'),
  pair('05-chart', 'Make charts', 'data-to-chart', 'Table to chart'),
  pair('06-translate', 'Translate', 'translate', 'Now in Hindi'),
  pair('07-widescreen', '4:3 → 16:9', '4-3-to-16-9', 'Now widescreen', {
    width: 720,
    height: 540,
  }),
  pair('08-cleanup', 'Make it professional', 'make-it-professional', 'Cleaned up'),
];
