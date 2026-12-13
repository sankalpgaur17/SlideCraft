// Decks shaped like Google Slides exports: 10 x 5.625 in, Arial everywhere, placeholders carrying
// explicit overrides, odd autofit, unusual list markers, notes on every slide.
import { caseMaker, sentence, sentences, title } from '../support/content.js';
import { newPres, pkgOf, type Pres, type Slide } from '../support/pkg.js';
import type { Family } from '../types.js';

const make = caseMaker('google-slides-export');

function master(pres: Pres, font: string): void {
  pres.defineSlideMaster({
    title: 'GS_TITLE_BODY',
    background: { color: 'FFFFFF' },
    objects: [
      {
        placeholder: {
          options: {
            name: 'title',
            type: 'title',
            x: 0.34,
            y: 0.49,
            w: 9.32,
            h: 0.63,
            fontFace: font,
            fontSize: 28,
          },
          text: '',
        },
      },
      {
        placeholder: {
          options: {
            name: 'body',
            type: 'body',
            x: 0.34,
            y: 1.26,
            w: 9.32,
            h: 3.74,
            fontFace: font,
            fontSize: 18,
          },
          text: '',
        },
      },
    ],
    slideNumber: {
      x: 9.27,
      y: 5.1,
      w: 0.6,
      h: 0.43,
      fontFace: font,
      fontSize: 10,
      color: '595959',
    },
  });
}

function addSlide(pres: Pres, i: number, font: string, bullets: number, notes: string): Slide {
  const s = pres.addSlide({ masterName: 'GS_TITLE_BODY' });
  s.addText(title(i), { placeholder: 'title', fontFace: font, fontSize: 28 });
  s.addText(
    sentences(i, bullets).map((t, k) => ({
      text: t,
      options: {
        bullet: true,
        indentLevel: k % 3 === 2 ? 1 : 0,
        breakLine: true,
        fontFace: font,
        fontSize: 18,
      },
    })),
    { placeholder: 'body' },
  );
  s.addNotes(notes);
  return s;
}

async function deck(
  seed: number,
  n: number,
  o: { font?: string; bullets?: number; notes?: (i: number) => string } = {},
  edit?: (xml: string, i: number) => string,
): Promise<Uint8Array> {
  const font = o.font ?? 'Arial';
  const pres = newPres();
  master(pres, font);
  for (let i = 0; i < n; i++)
    addSlide(
      pres,
      seed + i,
      font,
      o.bullets ?? 4,
      o.notes?.(i) ?? `Speaker notes ${i + 1}: ${sentence(seed + i)}`,
    );
  const pkg = await pkgOf(pres);
  if (edit) pkg.slides().forEach((s, i) => pkg.set(s, edit(pkg.text(s), i)));
  return pkg.bytes();
}

/** Body placeholder bodyPr gets the given autofit child. */
const bodyFit =
  (fit: string) =>
  (xml: string): string =>
    xml.replace(
      /(type="body"[\s\S]*?<a:bodyPr[^>]*?)(?:\/>|><\/a:bodyPr>)/,
      `$1>${fit}</a:bodyPr>`,
    );

const MARKERS = [
  '<a:buClr><a:srgbClr val="1A73E8"/></a:buClr><a:buSzPct val="75000"/><a:buFont typeface="Arial"/><a:buChar char="●"/>',
  '<a:buSzPct val="100000"/><a:buFont typeface="Courier New"/><a:buChar char="○"/>',
  '<a:buSzPts val="1400"/><a:buFont typeface="Wingdings"/><a:buChar char="§"/>',
  '<a:buFont typeface="Arial"/><a:buAutoNum type="alphaLcParenR"/>',
  '<a:buFont typeface="Arial"/><a:buAutoNum type="romanUcPeriod" startAt="4"/>',
  '<a:buFont typeface="Arial"/><a:buChar char="■"/>',
  '<a:buFont typeface="Arial"/><a:buChar char="➢"/>',
];

function markers(xml: string): string {
  let k = 0;
  return xml.replace(
    /<a:buSzPct val="100000"\/><a:buChar char="&#x2022;"\/>/g,
    () => MARKERS[k++ % MARKERS.length]!,
  );
}

/** Google writes every run with explicit sz/latin even when it matches the placeholder. */
function explicitOverrides(xml: string): string {
  return xml.replace(
    /<a:rPr lang="en-US" sz="(\d+)" dirty="0">/g,
    '<a:rPr lang="en-GB" sz="$1" b="0" i="0" u="none" strike="noStrike" cap="none" dirty="0">',
  );
}

export const family: Family = {
  name: 'google-slides-export',
  cases: [
    make(
      'basic',
      'Title + body placeholders, Arial, slide number, notes on all 6 slides',
      ['google', 'placeholders', 'notes'],
      () => deck(1, 6),
    ),
    make(
      'overrides',
      'Every run repeats sz/b/i/u/cap explicitly, lang en-GB',
      ['google', 'overrides'],
      () => deck(2, 4, {}, explicitOverrides),
    ),
    make(
      'norm-autofit',
      'Overfull body with normAutofit fontScale 62.5% lnSpcReduction 20%',
      ['google', 'autofit', 'overflow'],
      () =>
        deck(
          3,
          4,
          { bullets: 11 },
          bodyFit('<a:normAutofit fontScale="62500" lnSpcReduction="20000"/>'),
        ),
    ),
    make(
      'no-autofit-overflow',
      'Overfull body with noAutofit (text runs past the box)',
      ['google', 'autofit', 'overflow'],
      () => deck(4, 3, { bullets: 12 }, bodyFit('<a:noAutofit/>')),
    ),
    make(
      'sp-autofit',
      'Body with spAutoFit (shape grows) and few bullets',
      ['google', 'autofit'],
      () => deck(5, 3, { bullets: 2 }, bodyFit('<a:spAutoFit/>')),
    ),
    make(
      'markers',
      'Unusual list markers: ●○§■➢, buAutoNum alphaLcParenR / romanUcPeriod startAt 4, coloured and scaled bullets',
      ['google', 'bullets'],
      () => deck(6, 4, { bullets: 7 }, markers),
    ),
    make(
      'google-fonts',
      'Fonts not installed locally: Google Sans / Roboto',
      ['google', 'odd-font'],
      () =>
        deck(7, 4, { font: 'Google Sans' }, (x, i) =>
          i % 2 ? x.replace(/Google Sans/g, 'Roboto') : x,
        ),
    ),
    make(
      'heavy-notes',
      'Long notes (2,000+ chars) with numbers, URLs and emails',
      ['google', 'notes'],
      () => deck(8, 5, { notes: (i) => sentences(i, 30).join(' ') }),
    ),
  ],
};
