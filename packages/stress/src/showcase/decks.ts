// Original showcase decks for the website hero: one "before" deck per pair, built with
// pptxgenjs from invented content (no real companies, logos or copied templates).
import sharp from 'sharp';
import { finish, newPres } from '../corpus/support/pkg.js';
import type { Pkg, Pres, Slide } from '../corpus/support/pkg.js';

/** Site palette (apps/web/src/app/globals.css, light theme). */
export const C = {
  ink: '1F2433',
  muted: '5F6676',
  border: 'E3E5EA',
  surface2: 'F1F2F5',
  brand: '3B4BDB',
  brandSoft: 'E6E9FC',
  fixed: '0F766E',
  fixedSoft: 'D5F5F0',
  amber: 'F2A600',
  warnSoft: 'FDF0D8',
} as const;

export const FONT = 'Inter';

/** Theme colours of every showcase deck: the site's ink, greys, brand blue and chart series. */
const SCHEME: Record<string, string> = {
  dk1: C.ink,
  lt1: 'FFFFFF',
  dk2: C.muted,
  lt2: C.surface2,
  accent1: C.brand,
  accent2: C.fixed,
  accent3: C.amber,
  accent4: '7C88F2',
  accent5: 'EE7FAC',
  accent6: '257DE0',
};

/** Puts the site palette into the theme (pptxgenjs writes the stock Office colours). */
function siteTheme(pkg: Pkg): void {
  pkg.edit('ppt/theme/theme1.xml', (xml) =>
    Object.entries(SCHEME).reduce(
      (x, [slot, rgb]) =>
        x.replace(
          new RegExp(`<a:${slot}>.*?</a:${slot}>`),
          `<a:${slot}><a:srgbClr val="${rgb}"/></a:${slot}>`,
        ),
      xml,
    ),
  );
}

const done = (pres: Pres): Promise<Uint8Array> => finish(pres, siteTheme);

/** A light master: white page, a short brand bar, title and body placeholders. */
/** Placeholders a slide gets: pptxgenjs puts every master placeholder on the slide, used or not. */
type Body = 'bullets' | 'columns' | 'none';

function master(pres: Pres, s: { w: number; h: number }, body: Body): string {
  const m = s.w * 0.06;
  const colW = (s.w - 3 * m) / 2;
  const column = (name: string, x: number) => ({
    placeholder: {
      options: {
        name,
        type: 'body' as const,
        x,
        y: s.h * 0.29,
        w: colW,
        h: s.h * 0.48,
        fontSize: 24,
        valign: 'top' as const,
      },
      text: '',
    },
  });
  pres.author = 'SlideDeck showcase';
  pres.company = '';
  pres.title = 'Showcase';
  pres.theme = { headFontFace: FONT, bodyFontFace: FONT };
  pres.defineSlideMaster({
    title: 'SHOWCASE',
    background: { color: 'FFFFFF' },
    objects: [
      { rect: { x: m, y: s.h * 0.08, w: 0.5, h: 0.06, fill: { color: C.brand } } },
      {
        placeholder: {
          options: {
            name: 'title',
            type: 'title',
            x: m,
            y: s.h * 0.1,
            w: s.w - 2 * m,
            h: s.h * 0.15,
            fontSize: 28,
            bold: true,
            align: 'left',
            valign: 'middle',
          },
          text: '',
        },
      },
      ...(body === 'bullets'
        ? [
            {
              placeholder: {
                options: {
                  name: 'body',
                  type: 'body' as const,
                  x: m,
                  y: s.h * 0.29,
                  w: s.w - 2 * m,
                  h: s.h * 0.62,
                  fontSize: 20,
                  valign: 'top' as const,
                },
                text: '',
              },
            },
          ]
        : []),
      ...(body === 'columns' ? [column('left', m), column('right', 2 * m + colW)] : []),
    ],
  });
  return 'SHOWCASE';
}

function deck(body: Body, layout = 'LAYOUT_16x9'): { pres: Pres; slide: Slide } {
  const pres = newPres(layout);
  const four3 = layout === 'LAYOUT_4x3';
  const name = master(pres, four3 ? { w: 10, h: 7.5 } : { w: 10, h: 5.625 }, body);
  return { pres, slide: pres.addSlide({ masterName: name }) };
}

type Run = { text: string; options?: Record<string, unknown> };

/** Placeholder text: pptxgenjs only keeps formatting given per run, so every run carries it. */
const title = (slide: Slide, text: string, o: Record<string, unknown> = {}) =>
  slide.addText([{ text, options: o }], { placeholder: 'title' });

const bullets = (slide: Slide, runs: Run[]) =>
  slide.addText(
    runs.map((r) => ({ text: r.text, options: { bullet: true, breakLine: true, ...r.options } })),
    { placeholder: 'body' },
  );

/** 1. Fonts: a title and bullets in unrelated faces. */
export async function fontsBefore(): Promise<Uint8Array> {
  const { pres, slide } = deck('bullets');
  title(slide, 'Q3 sales review', { fontFace: 'Times New Roman' });
  bullets(slide, [
    { text: 'Revenue grew 18% on the quarter, ahead of plan' },
    { text: 'Three new regions opened in August', options: { fontFace: 'Verdana' } },
    { text: 'Repeat orders are now 42% of all sales', options: { fontFace: 'Georgia' } },
    { text: 'Next: hire two account leads', options: { fontFace: 'Times New Roman' } },
  ]);
  return done(pres);
}

/** 2. Crowded text: big mixed sizes that run past the bottom of the slide. */
export async function crowdedBefore(): Promise<Uint8Array> {
  const { pres, slide } = deck('bullets');
  title(slide, 'Launch plan', { fontSize: 40 });
  bullets(slide, [
    { text: 'Week 1: final checks with the support team', options: { fontSize: 30 } },
    { text: 'Week 2: soft launch to the first 500 users', options: { fontSize: 26 } },
    { text: 'Week 3: press day and partner emails', options: { fontSize: 32 } },
    { text: 'Week 4: open sign up for everyone', options: { fontSize: 28 } },
    { text: 'Week 5: first feedback review and fixes', options: { fontSize: 30 } },
    { text: 'Week 6: plan the next release', options: { fontSize: 26 } },
    { text: 'Week 7: share the results with the whole team', options: { fontSize: 28 } },
  ]);
  return done(pres);
}

/** 3. Alignment: three cards with ragged tops, widths and gaps. */
export async function alignBefore(): Promise<Uint8Array> {
  const { pres, slide } = deck('none');
  title(slide, 'Our three goals');
  // tops 0.14 in and 0.19 in off: beyond the rules alone (Loose, 0.1 in), so the tool asks
  // its AI check, which approves the snaps the rules propose
  const cards = [
    { x: 0.6, y: 1.62, t: 'Faster onboarding', b: 'New users set up in one day' },
    { x: 3.42, y: 1.95, t: 'Happier customers', b: 'Every ticket answered in 4 hours' },
    { x: 6.24, y: 1.76, t: 'Leaner costs', b: 'Tooling spend down by 12%' },
  ].map((c) => ({ ...c, w: 2.6, h: 2.4 }));
  for (const c of cards)
    slide.addText(
      [
        { text: c.t, options: { bold: true, fontSize: 18, color: C.ink, breakLine: true } },
        { text: c.b, options: { fontSize: 15, color: C.muted } },
      ],
      {
        shape: 'rect',
        x: c.x,
        y: c.y,
        w: c.w,
        h: c.h,
        fill: { color: C.brandSoft },
        valign: 'top',
        margin: [14, 14, 14, 14],
        fontFace: FONT,
      },
    );
  return done(pres);
}

/** An original illustration (hills, sun) drawn as SVG, 4:3. */
export async function illustration(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6e9fc"/><stop offset="1" stop-color="#f6f7fb"/></linearGradient></defs>
  <rect width="800" height="600" fill="url(#sky)"/>
  <circle cx="400" cy="250" r="120" fill="#fdf0d8"/>
  <circle cx="400" cy="250" r="78" fill="#f2a600"/>
  <path d="M0 420 Q200 300 400 400 T800 380 V600 H0 Z" fill="#7c88f2"/>
  <path d="M0 480 Q250 380 520 470 T800 450 V600 H0 Z" fill="#3b4bdb"/>
  <path d="M0 540 Q300 470 800 530 V600 H0 Z" fill="#1f2433"/>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** 4. Stretched picture: a 4:3 picture pulled into a wide box. */
export async function stretchBefore(): Promise<Uint8Array> {
  const { pres, slide } = deck('none');
  title(slide, 'Where we grow next');
  const png = await illustration();
  slide.addImage({
    data: `image/png;base64,${png.toString('base64')}`,
    x: 0.6,
    y: 1.6,
    w: 6.0,
    h: 3.3,
  });
  slide.addText(
    [
      { text: 'Two new cities', options: { bold: true, breakLine: true } },
      { text: 'Teams in place by spring', options: { color: C.muted } },
    ],
    { x: 6.9, y: 1.6, w: 2.5, h: 1.2, fontFace: FONT, fontSize: 16, color: C.ink, valign: 'top' },
  );
  return done(pres);
}

/** 5. Numbers in a table, ready to become a native chart. */
export async function chartBefore(): Promise<Uint8Array> {
  const { pres, slide } = deck('none');
  title(slide, 'Sign ups by quarter');
  const head = (t: string) => ({
    text: t,
    options: { bold: true, color: C.ink, fill: { color: C.surface2 } },
  });
  const cell = (t: string) => ({ text: t, options: { color: C.ink } });
  slide.addTable(
    [
      [head('Quarter'), head('2025'), head('2026')],
      [cell('Q1'), cell('1,200'), cell('1,850')],
      [cell('Q2'), cell('1,450'), cell('2,300')],
      [cell('Q3'), cell('1,600'), cell('2,900')],
      [cell('Q4'), cell('1,900'), cell('3,400')],
    ],
    {
      x: 0.6,
      y: 1.65,
      w: 8.8,
      h: 3.4,
      colW: [2.8, 3, 3],
      rowH: 0.68,
      fontFace: FONT,
      fontSize: 15,
      border: { type: 'solid', pt: 1, color: C.border },
      valign: 'middle',
    },
  );
  return done(pres);
}

/** English source and the Hindi translation the scripted AI returns (pair 6). */
export const HINDI: Record<string, string> = {
  'Team update': 'टीम अपडेट',
  'We finished the new website in 6 weeks': 'हमने नई वेबसाइट 6 हफ़्तों में पूरी की',
  'Support replies now take under 2 hours': 'सहायता के जवाब अब 2 घंटे से कम में आते हैं',
  'Next month we start the mobile app': 'अगले महीने हम मोबाइल ऐप शुरू करेंगे',
};

/** 6. An English slide to translate into Hindi. */
export async function translateBefore(): Promise<Uint8Array> {
  const { pres, slide } = deck('bullets');
  const [head, ...lines] = Object.keys(HINDI);
  title(slide, head!);
  bullets(
    slide,
    lines.map((text) => ({ text })),
  );
  return done(pres);
}

/** 7. A full 4:3 slide (10 x 7.5 in): title, two columns and a band, to convert to 16:9. */
export async function wideBefore(): Promise<Uint8Array> {
  const { pres, slide } = deck('columns', 'LAYOUT_4x3');
  title(slide, 'Roadmap for next year');
  const column = (name: string, head: string, items: string[]) =>
    slide.addText(
      [
        { text: head, options: { bold: true, fontSize: 26, color: C.brand, breakLine: true } },
        ...items.map((text) => ({
          text,
          options: { fontSize: 22, bullet: true, breakLine: true },
        })),
      ],
      { placeholder: name },
    );
  column('left', 'First half', [
    'New pricing page',
    'Team workspaces',
    'Faster search',
    'Shared templates',
  ]);
  column('right', 'Second half', [
    'Offline mode',
    'Reports and exports',
    'Mobile app',
    'Admin roles',
  ]);
  // a full-width band: the tool stretches it with the slide
  slide.addText(
    [{ text: 'Goal: 10,000 teams on the new plan by December', options: { bold: true } }],
    {
      shape: 'rect',
      x: 0,
      y: 5.9,
      w: 10,
      h: 0.9,
      fill: { color: C.brandSoft },
      align: 'center',
      valign: 'middle',
      fontFace: FONT,
      fontSize: 18,
      color: C.ink,
    },
  );
  return done(pres);
}

/** 8. Clutter: off-palette shades, mixed faces and sizes on one slide. */
export async function clutterBefore(): Promise<Uint8Array> {
  const { pres, slide } = deck('bullets');
  title(slide, 'Customer survey results', { fontFace: 'Georgia', color: '2E3FC2', fontSize: 36 });
  bullets(slide, [
    {
      text: '9 in 10 would recommend us',
      options: { color: '4B5BE6', fontSize: 26, bold: true, fontFace: 'Verdana' },
    },
    { text: 'Setup is the top pain point', options: { color: '13877C', fontFace: 'Georgia' } },
    {
      text: 'Mobile use doubled this year',
      options: { color: 'D99200', fontSize: 15, italic: true },
    },
    {
      text: 'Most asked for: dark mode',
      options: { color: '333A4D', fontFace: 'Times New Roman', fontSize: 24 },
    },
  ]);
  return done(pres);
}
