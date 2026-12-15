// Original showcase decks for the website hero: one "before" deck per scenario, built with
// pptxgenjs from invented content (no real companies, logos or copied templates). Every deck
// shares one look: the site's brand palette (terracotta and lavender grey, with derived tints),
// dark ink text, Inter, generous margins and a small invented "Larkmoor" mark drawn with shapes.
import sharp from 'sharp';
import { finish, newPres } from '../corpus/support/pkg.js';
import type { Pkg, Pres, Slide } from '../corpus/support/pkg.js';

/** Brand palette (terracotta #D96846, lavender grey #CDCBD6) and tints derived from it. */
export const C = {
  ink: '26232E',
  muted: '5F5B6B',
  line: 'E4E2EA',
  terracotta: 'D96846',
  terraDeep: 'B4512F',
  terraTint: 'F5D9CE',
  terraWash: 'FBEFEA',
  lavender: 'CDCBD6',
  lavDeep: '8E8AA3',
  lavTint: 'ECEBF1',
  lavWash: 'F6F5F9',
  white: 'FFFFFF',
} as const;

export const FONT = 'Inter';

/** Theme colours of every showcase deck: ink, greys and the brand accents (charts use 1 and 2). */
export const BRAND_SCHEME: Record<string, string> = {
  dk1: C.ink,
  lt1: C.white,
  dk2: C.muted,
  lt2: C.lavWash,
  accent1: C.terracotta,
  accent2: C.lavDeep,
  accent3: C.terraDeep,
  accent4: C.lavender,
  accent5: C.terraTint,
  accent6: C.muted,
};

/** The six brand accents, as a custom palette for the Colours tool. */
export const BRAND_ACCENTS = [
  C.terracotta,
  C.lavDeep,
  C.terraDeep,
  C.lavender,
  C.terraTint,
  C.muted,
] as const;

/** Puts a colour scheme into the theme (pptxgenjs writes the stock Office colours). */
function theme(scheme: Record<string, string>): (pkg: Pkg) => void {
  return (pkg) =>
    pkg.edit('ppt/theme/theme1.xml', (xml) =>
      Object.entries(scheme).reduce(
        (x, [slot, rgb]) =>
          x.replace(
            new RegExp(`<a:${slot}>.*?</a:${slot}>`),
            `<a:${slot}><a:srgbClr val="${rgb}"/></a:${slot}>`,
          ),
        xml,
      ),
    );
}

/**
 * pptxgenjs writes every run's face as latin, east Asian and complex script font; decks made in
 * PowerPoint carry only the latin one (LibreOffice draws digits with the east Asian face).
 */
function latinOnly(pkg: Pkg): void {
  for (const name of [...pkg.files.keys()].filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)))
    pkg.set(name, pkg.text(name).replace(/<a:(ea|cs) typeface="[^"]*"[^>]*\/>/g, ''));
}

const done = (pres: Pres, scheme = BRAND_SCHEME): Promise<Uint8Array> =>
  finish(pres, (pkg) => {
    theme(scheme)(pkg);
    latinOnly(pkg);
  });

/** Placeholders a slide gets: pptxgenjs puts every master placeholder on the slide, used or not. */
type Body = 'bullets' | 'left' | 'columns' | 'none';

interface Size {
  w: number;
  h: number;
}

const M = 0.7;

const image = (png: Buffer) => `image/png;base64,${png.toString('base64')}`;

/** Vertical layout of every slide (inches from the top). */
const Y = { logo: 0.36, eyebrow: 0.8, title: 1.05, titleH: 0.7, body: 2.0 } as const;
/** The 4:3 slide's taller page: more room above the body. */
const Y43 = { logo: 0.5, eyebrow: 1.0, title: 1.3, titleH: 0.9, body: 2.5 } as const;
const yOf = (s: Size) => (s.h > 6 ? Y43 : Y);

/** The invented Larkmoor mark: a terracotta tile and a lavender disc (square, clear corners). */
export async function logoMark(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <rect x="0" y="0" width="68" height="68" rx="14" fill="#${C.terracotta}"/>
  <circle cx="62" cy="62" r="30" fill="#${C.lavender}" fill-opacity="0.92"/>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** The mark, the name and the bottom rule (master shapes of the 16:9 decks). */
function markObjects(s: Size, logo: Buffer) {
  const Y = yOf(s);
  return [
    { image: { data: image(logo), x: M, y: Y.logo, w: 0.26, h: 0.26 } },
    {
      text: {
        text: 'Larkmoor',
        options: {
          x: M + 0.36,
          y: Y.logo - 0.03,
          w: 2,
          h: 0.32,
          fontFace: FONT,
          fontSize: 12,
          bold: true,
          color: C.ink,
          margin: 0,
          valign: 'middle' as const,
        },
      },
    },
    {
      line: {
        x: M,
        y: s.h - 0.42,
        w: s.w - 2 * M,
        h: 0,
        line: { color: C.lavender, width: 0.75 },
      },
    },
  ];
}

function master(pres: Pres, s: Size, body: Body, logo: Buffer): string {
  const Y = yOf(s);
  const colW = (s.w - 2 * M - 0.5) / 2;
  // a full-width bullet body runs down to just above the bottom rule
  const bodyH = s.h - Y.body - (body === 'bullets' ? 0.62 : 0.95);
  // the 4:3 deck has no mark and rule: 4:3 to 16:9 re-centres small master shapes while the
  // placeholders stretch, so the mark would no longer line up with the title
  const brand = s.h < 6;
  const ph = (name: string, x: number, w: number, fontSize: number) => ({
    placeholder: {
      options: {
        name,
        type: 'body' as const,
        x,
        y: Y.body,
        w,
        h: bodyH,
        fontSize,
        color: C.ink,
        valign: 'top' as const,
        paraSpaceAfter: 6,
      },
      text: '',
    },
  });
  pres.author = 'SlideDeck showcase';
  pres.company = '';
  pres.title = 'Showcase';
  pres.theme = { headFontFace: FONT, bodyFontFace: FONT };
  pres.defineSlideMaster({
    title: 'LARKMOOR',
    background: { color: C.white },
    objects: [
      ...(brand ? markObjects(s, logo) : []),
      {
        placeholder: {
          options: {
            name: 'title',
            type: 'title',
            x: M,
            y: Y.title,
            w: s.w - 2 * M,
            h: Y.titleH,
            fontSize: 30,
            bold: true,
            color: C.ink,
            align: 'left',
            valign: 'middle',
            margin: 0,
          },
          text: '',
        },
      },
      ...(body === 'bullets' ? [ph('body', M, s.w - 2 * M, 20)] : []),
      ...(body === 'left' ? [ph('body', M, s.w * 0.55 - M, 18)] : []),
      ...(body === 'columns'
        ? [ph('left', M, colW, 22), ph('right', M + colW + 0.5, colW, 22)]
        : []),
    ],
  });
  return 'LARKMOOR';
}

export const WIDE: Size = { w: 10, h: 5.625 };
export const FOUR3: Size = { w: 10, h: 7.5 };

async function deck(body: Body, size: Size = WIDE): Promise<{ pres: Pres; slide: Slide }> {
  const pres = newPres(size === FOUR3 ? 'LAYOUT_4x3' : 'LAYOUT_16x9');
  const name = master(pres, size, body, await logoMark());
  return { pres, slide: pres.addSlide({ masterName: name }) };
}

type Run = { text: string; options?: Record<string, unknown> };
type Opts = Record<string, unknown>;

/** Placeholder text: pptxgenjs only keeps formatting given per run, so every run carries it. */
const title = (slide: Slide, text: string, o: Opts = {}) =>
  slide.addText([{ text, options: o }], { placeholder: 'title' });

const bullets = (slide: Slide, runs: Run[], placeholder = 'body') =>
  slide.addText(
    runs.map((r) => ({
      text: r.text,
      options: { bullet: { indent: 18 }, breakLine: true, ...r.options },
    })),
    { placeholder },
  );

/** A small terracotta label above the title. */
const eyebrow = (slide: Slide, text: string, color: string = C.terraDeep, size: Size = WIDE) =>
  slide.addText([{ text: text.toUpperCase(), options: { bold: true } }], {
    x: M,
    y: yOf(size).eyebrow,
    w: size.w - 2 * M,
    h: 0.25,
    fontFace: FONT,
    fontSize: 12,
    color,
    charSpacing: 1.5,
    margin: 0,
    valign: 'bottom',
  });

/** A filled card with a heading and a line of text. */
function card(
  slide: Slide,
  b: { x: number; y: number; w: number; h: number },
  runs: Run[],
  o: Opts = {},
): void {
  slide.addText(
    runs.map((r, i) => ({
      text: r.text,
      options: { breakLine: i < runs.length - 1, ...r.options },
    })),
    {
      shape: 'rect',
      ...b,
      fill: { color: C.terraWash },
      valign: 'top',
      margin: [16, 16, 16, 16],
      fontFace: FONT,
      color: C.ink,
      ...o,
    },
  );
}

// ── Pictures (SVG drawn here, in the palette) ──────────────────────────────────

/** A landscape: lavender sky, a terracotta sun and layered hills (4:3). */
export async function landscape(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <rect width="800" height="600" fill="#${C.lavWash}"/>
  <circle cx="540" cy="230" r="110" fill="#${C.terraTint}"/>
  <circle cx="540" cy="230" r="72" fill="#${C.terracotta}"/>
  <path d="M0 400 Q180 300 380 380 T800 350 V600 H0 Z" fill="#${C.lavender}"/>
  <path d="M0 470 Q260 380 520 460 T800 430 V600 H0 Z" fill="#${C.lavDeep}"/>
  <path d="M0 540 Q320 470 800 530 V600 H0 Z" fill="#${C.ink}"/>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** A round emblem (a studio badge): rings, a sun over hills, square canvas, clear corners. */
export async function emblem(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
  <defs><clipPath id="c"><circle cx="300" cy="300" r="250"/></clipPath></defs>
  <circle cx="300" cy="300" r="290" fill="#${C.terraTint}"/>
  <circle cx="300" cy="300" r="262" fill="none" stroke="#${C.terracotta}" stroke-width="10"/>
  <g clip-path="url(#c)">
    <rect width="600" height="600" fill="#${C.lavWash}"/>
    <circle cx="300" cy="250" r="96" fill="#${C.terracotta}"/>
    <path d="M40 380 Q170 300 300 370 T560 350 V600 H40 Z" fill="#${C.lavender}"/>
    <path d="M40 430 Q200 360 340 420 T560 410 V600 H40 Z" fill="#${C.lavDeep}"/>
    <path d="M40 480 Q300 430 560 470 V600 H40 Z" fill="#${C.ink}"/>
  </g>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

// ── Scenarios ───────────────────────────────────────────────────────────────

/** Make it professional: seven bullets in mixed large sizes running off the slide. */
export async function crowdedBefore(): Promise<Uint8Array> {
  const { pres, slide } = await deck('bullets');
  eyebrow(slide, 'Spring launch');
  title(slide, 'Six weeks to launch', { fontSize: 40 });
  bullets(slide, [
    { text: 'Week 1: final checks with the support team', options: { fontSize: 28 } },
    { text: 'Week 2: soft launch to the first 500 users', options: { fontSize: 26 } },
    { text: 'Week 3: press day and partner emails', options: { fontSize: 32 } },
    { text: 'Week 4: open sign up for everyone', options: { fontSize: 28 } },
    { text: 'Week 5: first feedback review and fixes', options: { fontSize: 30 } },
    { text: 'Week 6: plan the next release', options: { fontSize: 26 } },
    { text: 'After launch: share the results with the whole team', options: { fontSize: 28 } },
  ]);
  return done(pres);
}

/** Fix fonts: a title, bullets and a stat card in five unrelated faces. */
export async function fontsBefore(): Promise<Uint8Array> {
  const { pres, slide } = await deck('left');
  eyebrow(slide, 'Q3 review');
  title(slide, 'Sales are ahead of plan', { fontFace: 'Cambria' });
  bullets(slide, [
    { text: 'Revenue grew 18% on the quarter' },
    { text: 'Three new regions opened in August', options: { fontFace: 'Georgia' } },
    { text: 'Average order value is up to £64', options: { fontFace: 'Arial' } },
    { text: 'Next: hire two account leads', options: { fontFace: 'Times New Roman' } },
  ]);
  card(slide, { x: 6.1, y: 2.0, w: 3.2, h: 2.6 }, [
    { text: '42%', options: { fontSize: 54, bold: true, color: C.terraDeep, fontFace: 'Georgia' } },
    {
      text: 'of all sales are now repeat orders',
      options: { fontSize: 18, color: C.ink, fontFace: 'Calibri' },
    },
  ]);
  return done(pres);
}

/** Tighten text (AI): three long paragraphs and the short bullets the scripted AI returns. */
export const TIGHTEN: Record<string, string> = {
  'Customers who finish setup in their first week are far more likely to stay with us, so our team will spend the next quarter making the first week simpler and faster for every new account.':
    'Simpler first week: setup done in days',
  'In our survey of 1,200 customers, the most common reason given for leaving was that it took too long to get an answer from support when something went wrong.':
    'Leavers named slow support (1,200 surveyed)',
  'We will therefore aim to answer every support request within 4 hours, and we will report on how we are doing against that target at every monthly review meeting.':
    'Every request answered within 4 hours',
};

export async function tightenBefore(): Promise<Uint8Array> {
  const { pres, slide } = await deck('left');
  eyebrow(slide, 'Retention');
  title(slide, 'Why customers stay');
  bullets(
    slide,
    Object.keys(TIGHTEN).map((text) => ({ text, options: { fontSize: 15 } })),
  );
  card(slide, { x: 6.1, y: 2.0, w: 3.2, h: 2.6 }, [
    { text: '91%', options: { fontSize: 54, bold: true, color: C.terraDeep } },
    { text: 'of customers who finish setup stay a year', options: { fontSize: 18 } },
  ]);
  return done(pres);
}

/** English source and the Hindi translation the scripted AI returns. */
export const HINDI: Record<string, string> = {
  'Team update': 'टीम अपडेट',
  'New website finished in 6 weeks': 'नई वेबसाइट 6 हफ़्तों में पूरी हुई',
  'Support replies now take under 2 hours': 'सहायता के जवाब अब 2 घंटे से कम में',
  'Next month we start the mobile app': 'अगले महीने हम मोबाइल ऐप शुरू करेंगे',
  SPRING: 'वसंत',
  'Hills at sunset': 'सूर्यास्त के समय पहाड़ियाँ',
};

/** Translate (AI): an English slide with a picture, translated into Hindi. */
export async function translateBefore(): Promise<Uint8Array> {
  const { pres, slide } = await deck('left');
  const [head, ...lines] = Object.keys(HINDI);
  const alt = lines.pop()!;
  eyebrow(slide, lines.pop()!);
  title(slide, head!);
  bullets(
    slide,
    lines.map((text) => ({ text, options: { fontSize: 20 } })),
  );
  slide.addImage({ data: image(await landscape()), altText: alt, x: 6.1, y: 2.0, w: 3.2, h: 2.4 });
  return done(pres);
}

/** Make charts (AI): a table of quarterly numbers. */
export async function chartBefore(): Promise<Uint8Array> {
  const { pres, slide } = await deck('none');
  eyebrow(slide, 'Growth');
  title(slide, 'Sign ups by quarter');
  const head = (t: string, align: 'left' | 'right' = 'left') => ({
    text: t,
    options: { bold: true, color: C.ink, fill: { color: C.terraWash }, align },
  });
  const cell = (t: string, align: 'left' | 'right' = 'left') => ({
    text: t,
    options: { color: C.ink, align },
  });
  const rows: Array<[string, string, string]> = [
    ['Q1', '1,200', '1,850'],
    ['Q2', '1,450', '2,300'],
    ['Q3', '1,600', '2,900'],
    ['Q4', '1,900', '3,400'],
  ];
  slide.addTable(
    [
      [head('Quarter'), head('2025', 'right'), head('2026', 'right')],
      ...rows.map(([q, a, b]) => [cell(q), cell(a, 'right'), cell(b, 'right')]),
    ],
    {
      x: M,
      y: 2.0,
      w: 8.6,
      h: 2.8,
      colW: [2.8, 2.9, 2.9],
      rowH: 0.56,
      fontFace: FONT,
      fontSize: 16,
      border: { type: 'solid', pt: 0.75, color: C.line },
      valign: 'middle',
    },
  );
  // this deck's theme leads with the lavender accent, so the latest year gets terracotta
  return done(pres, { ...BRAND_SCHEME, accent1: C.lavDeep, accent2: C.terracotta });
}

/** Alignment & spacing: three cards whose tops, widths and gaps are off by 0.15 to 0.3 in. */
export async function alignBefore(): Promise<Uint8Array> {
  const { pres, slide } = await deck('none');
  eyebrow(slide, 'Next year');
  title(slide, 'Three goals for 2027');
  const cards = [
    { x: 0.7, y: 2.0, n: '01', t: 'Faster onboarding', b: 'New teams set up in one day' },
    { x: 3.62, y: 2.28, n: '02', t: 'Happier customers', b: 'Every ticket answered in 4 hours' },
    { x: 6.42, y: 2.12, n: '03', t: 'Leaner costs', b: 'Tooling spend down by 12%' },
  ];
  for (const c of cards)
    card(slide, { x: c.x, y: c.y, w: 2.66, h: 2.45 }, [
      { text: c.n, options: { fontSize: 14, bold: true, color: C.terraDeep } },
      { text: c.t, options: { fontSize: 20, bold: true, color: C.ink } },
      { text: c.b, options: { fontSize: 15, color: C.muted } },
    ]);
  return done(pres);
}

/** Stretched images: a round emblem pulled into a wide box (an oval). */
export async function stretchBefore(): Promise<Uint8Array> {
  const { pres, slide } = await deck('none');
  eyebrow(slide, 'New studio');
  title(slide, 'Larkmoor opens in Elmbridge');
  slide.addImage({ data: image(await emblem()), x: M, y: 1.95, w: 3.75, h: 2.8 });
  slide.addText(
    [
      { text: 'Opening in March', options: { bold: true, fontSize: 20, breakLine: true } },
      {
        text: 'A studio for 40 people, with two client rooms and a workshop.',
        options: { color: C.muted, fontSize: 16 },
      },
    ],
    { x: 5.4, y: 2.6, w: 3.9, h: 1.6, fontFace: FONT, color: C.ink, valign: 'top', margin: 0 },
  );
  return done(pres);
}

/** 4:3 to 16:9: a full 4:3 slide (title, two columns, a full-width band). */
export async function wideBefore(): Promise<Uint8Array> {
  const { pres, slide } = await deck('columns', FOUR3);
  // a terracotta band across the top: it spans the slide, so the tool stretches it
  slide.addShape('rect', { x: 0, y: 0, w: 10, h: 0.14, fill: { color: C.terracotta } });
  title(slide, 'What we ship next year', { fontSize: 34 });
  const column = (name: string, head: string, items: string[]) =>
    slide.addText(
      [
        { text: head, options: { bold: true, fontSize: 24, color: C.terraDeep, breakLine: true } },
        ...items.map((text) => ({
          text,
          options: { fontSize: 22, color: C.ink, bullet: { indent: 18 }, breakLine: true },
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
      y: 5.95,
      w: 10,
      h: 0.8,
      fill: { color: C.terraWash },
      align: 'center',
      valign: 'middle',
      fontFace: FONT,
      fontSize: 18,
      color: C.terraDeep,
    },
  );
  return done(pres);
}

/** The clashing theme of the Colours deck (swapped for the brand accents by the tool). */
export const CLASH_SCHEME: Record<string, string> = {
  ...BRAND_SCHEME,
  accent1: 'E63946',
  accent2: 'F4A300',
  accent3: 'D81E5B',
  accent4: 'FFD166',
  accent5: 'EF476F',
  accent6: '8D5524',
};

/** Colours & theme: four tiles in clashing theme colours. */
export async function coloursBefore(): Promise<Uint8Array> {
  const { pres, slide } = await deck('none');
  eyebrow(slide, 'Customer survey', 'accent3');
  title(slide, 'What customers told us');
  const tiles = [
    { fill: 'accent1', n: '90%', t: 'would recommend us' },
    { fill: 'accent2', n: '2x', t: 'more mobile use this year' },
    { fill: 'accent3', n: '#1', t: 'request: a dark mode' },
    { fill: 'accent6', n: '4.6', t: 'average score out of 5' },
  ];
  const w = (10 - 2 * M - 3 * 0.25) / 4;
  tiles.forEach((tile, i) =>
    card(
      slide,
      { x: M + i * (w + 0.25), y: 2.05, w, h: 2.45 },
      [
        { text: tile.n, options: { fontSize: 36, bold: true, color: C.white } },
        { text: tile.t, options: { fontSize: 17, bold: true, color: C.white } },
      ],
      { fill: { color: tile.fill } },
    ),
  );
  return done(pres, CLASH_SCHEME);
}

/** Clean-up: a busy survey slide with mixed faces, sizes and off-palette shades. */
export async function clutterBefore(): Promise<Uint8Array> {
  const { pres, slide } = await deck('none');
  title(slide, 'Customer survey results', { fontFace: 'Georgia', color: 'C2552F', fontSize: 36 });
  const cards = [
    {
      y: 2.0,
      n: '90%',
      t: 'would recommend us',
      font: 'Arial',
      n0: 30,
      t0: 16,
      rgb: 'E0764F',
      fill: 'F2CBBB',
    },
    {
      y: 2.03,
      n: '2x',
      t: 'more mobile use this year',
      font: 'Times New Roman',
      n0: 26,
      t0: 18,
      rgb: 'CF6040',
      fill: 'F8D2C0',
    },
    {
      y: 2.0,
      n: '#1',
      t: 'request: a dark mode',
      font: 'Calibri',
      n0: 28,
      t0: 17,
      rgb: 'D47050',
      fill: 'EFD0C2',
    },
  ];
  const w = (10 - 2 * M - 2 * 0.3) / 3;
  cards.forEach((c, i) =>
    card(
      slide,
      { x: M + i * (w + 0.3), y: c.y, w, h: 2.2 },
      [
        { text: c.n, options: { fontSize: c.n0, bold: true, color: c.rgb, fontFace: c.font } },
        { text: c.t, options: { fontSize: c.t0, color: '3A3540', fontFace: c.font } },
      ],
      { fill: { color: c.fill } },
    ),
  );
  slide.addText([{ text: 'Survey of 1,200 customers, October 2026', options: { italic: true } }], {
    x: M,
    y: 4.4,
    w: 6,
    h: 0.3,
    fontFace: FONT,
    fontSize: 11,
    color: '6A6475',
    margin: 0,
  });
  return done(pres);
}

/** Infographics (AI): four plain bullets that describe a process, as "Step: what happens". */
export const PROCESS_STEPS = [
  'Brief: agree goals, budget and dates with the client',
  'Design: sketch two directions and choose one together',
  'Build: make the pages and test them on every device',
  'Launch: go live and review the numbers after 30 days',
] as const;

export async function processBefore(): Promise<Uint8Array> {
  const { pres, slide } = await deck('bullets');
  title(slide, 'From brief to launch');
  bullets(
    slide,
    PROCESS_STEPS.map((text) => ({ text })),
  );
  // a short accent bar above the title, drawn last (see docs/showcase.md: Infographics' replace
  // mode needs the replaced text not to be the slide's last shape)
  slide.addShape('rect', { x: M, y: 0.88, w: 0.5, h: 0.06, fill: { color: C.terracotta } });
  return done(pres);
}
