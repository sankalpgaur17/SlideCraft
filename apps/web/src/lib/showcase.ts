/**
 * Before/after slide images for the home page hero, in the order it plays them (strongest first;
 * the same tool never twice in a row, also across the loop). Every slide is original: built with
 * pptxgenjs from invented content and fixed by our own tools (the AI tools get a scripted AI
 * answer), then rendered with LibreOffice. Regenerate with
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
  /** One plain sentence shown under the slide. */
  caption?: string;
  /** `fix`: a rules tool; `ai`: an AI tool (shown with a scripted AI answer). */
  kind?: 'fix' | 'ai';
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
export const SHOWCASE_MAX_BYTES = 90 * 1024;

const WIDE = { width: 1280, height: 720 };

const pair = (
  id: string,
  tool: string,
  toolSlug: string,
  kind: 'fix' | 'ai',
  label: string,
  caption: string,
  before = WIDE,
): ShowcasePair => ({
  id,
  tool,
  toolSlug,
  label,
  caption,
  kind,
  before: `/showcase/${id}-before.webp`,
  after: `/showcase/${id}-after.webp`,
  width: WIDE.width,
  height: WIDE.height,
  beforeWidth: before.width,
  beforeHeight: before.height,
});

export const SHOWCASE: readonly ShowcasePair[] = [
  pair(
    '11-infographic',
    'Infographics',
    'infographics',
    'ai',
    'Bullets to process',
    'Plain bullets turned into editable process steps',
  ),
  pair(
    '02-crowded',
    'Make it professional',
    'make-it-professional',
    'fix',
    'Text fits again',
    'Seven crowded bullets resized to fit the slide',
  ),
  pair(
    '10-colours',
    'Colours & theme',
    'colours-and-theme',
    'fix',
    'On-brand colours',
    'Clashing colours swapped for one theme palette',
  ),
  pair(
    '05-chart',
    'Make charts',
    'data-to-chart',
    'ai',
    'Table to chart',
    'A table of numbers turned into a native, editable chart',
  ),
  pair(
    '01-fonts',
    'Fix fonts',
    'fix-fonts',
    'fix',
    'Fonts fixed',
    'Five mixed fonts unified to one heading and body font',
  ),
  pair(
    '06-translate',
    'Translate',
    'translate',
    'ai',
    'Now in Hindi',
    'An English slide translated to Hindi, layout kept',
  ),
  pair(
    '04-stretched',
    'Stretched images',
    'stretched-images',
    'fix',
    'Picture unstretched',
    'A squashed round picture back to its true shape',
  ),
  pair(
    '08-cleanup',
    'Make it professional',
    'make-it-professional',
    'fix',
    'Cleaned up',
    'Mixed fonts, sizes and shades made consistent',
  ),
  pair(
    '09-tighten',
    'Tighten text',
    'tighten-text',
    'ai',
    'Text tightened',
    'A wall of text cut to three crisp bullets',
  ),
  pair(
    '03-alignment',
    'Alignment & spacing',
    'alignment-and-spacing',
    'fix',
    'Boxes lined up',
    'Ragged cards aligned and evenly spaced',
  ),
  pair(
    '07-widescreen',
    '4:3 → 16:9',
    '4-3-to-16-9',
    'fix',
    'Now widescreen',
    'A 4:3 slide refitted to 16:9 without distortion',
    { width: 960, height: 720 },
  ),
];
