import { buildDeck, sp, txBody } from '../../../pptx-core/test/helpers/deck-builder.js';
import type { DeckSpec } from '../../../pptx-core/test/helpers/deck-builder.js';
import { slideXml } from '../../../pptx-core/test/helpers/shape-deck.js';
import { notesXml } from '../../../pptx-core/test/helpers/structure-decks.js';
import { presentation } from './slide-size-deck.js';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const run = (t: string, lang = 'en-US'): string =>
  `<a:r><a:rPr lang="${lang}" dirty="0"/><a:t>${esc(t)}</a:t></a:r>`;

/** One paragraph: text, optional level (indent) and right-to-left. */
export interface P {
  text: string;
  level?: number;
  rtl?: boolean;
}

const para = (p: P | string, lang?: string): string => {
  const x = typeof p === 'string' ? { text: p } : p;
  const attrs = [x.level ? ` lvl="${x.level}"` : '', x.rtl ? ' rtl="1" algn="r"' : ''].join('');
  return `<a:p>${attrs ? `<a:pPr${attrs}/>` : ''}${run(x.text, lang)}</a:p>`;
};

export interface InfoSlide {
  title: string;
  /** One body text box, or two side by side. */
  body: Array<P | string> | [Array<P | string>, Array<P | string>];
  notes?: string;
  lang?: string;
  /** A picture-like rectangle on the right half (replace mode must avoid it). */
  blocker?: boolean;
  /** How the body is drawn: a text box (default), a body placeholder, or text boxes in a group. */
  bodyAs?: 'box' | 'placeholder' | 'group';
  /**
   * Where the body sits in the shape tree: after the title (default), first, or last with the
   * highest shape ids of the slide.
   */
  bodyAt?: 'first' | 'middle' | 'last';
}

export const SIZES = {
  wide: [12192000, 6858000],
  standard: [9144000, 6858000],
  portrait: [6858000, 12192000],
} as const;

/**
 * Decks for the infographic tests: each slide has a title placeholder at the top, a footer
 * placeholder at the bottom and its body as one text box (or two side by side).
 */
export function buildInfoDeck(
  slides: InfoSlide[],
  size: keyof typeof SIZES = 'wide',
  /** Theme, master, layouts and the like (a deck with its own design). */
  design: Partial<Pick<DeckSpec, 'theme' | 'master' | 'layouts'>> = {},
): Uint8Array {
  const [cx, cy] = SIZES[size];
  const m = Math.round(cx * 0.06);
  const xml = (s: InfoSlide): string => {
    const two = Array.isArray(s.body[0]);
    const cols = (two ? s.body : [s.body]) as Array<Array<P | string>>;
    const w = Math.round((cx - 2 * m - (cols.length - 1) * m * 0.5) / cols.length);
    const first = s.bodyAt === 'last' ? 20 : 3;
    const as = s.bodyAs ?? 'box';
    const id0 = as === 'group' ? first + 1 : first;
    const xfrmOf = (k: number) => ({
      x: Math.round(m + k * (w + m * 0.5)),
      y: Math.round(cy * 0.22),
      cx: w,
      cy: Math.round(cy * 0.6),
    });
    const boxes = cols
      .map((ps, k) =>
        sp({
          id: id0 + k,
          name: `${as === 'placeholder' ? 'Content' : 'TextBox'} ${id0 + k}`,
          ...(as === 'placeholder' ? { ph: { type: 'body', idx: 1 + k } } : {}),
          xfrm: xfrmOf(k),
          inner: txBody(ps.map((p) => para(p, s.lang)).join(''), { bodyPr: 'wrap="square"' }),
        }),
      )
      .join('');
    const gx = xfrmOf(0);
    const gw = xfrmOf(cols.length - 1).x + w - gx.x;
    const ext = `<a:off x="${gx.x}" y="${gx.y}"/><a:ext cx="${gw}" cy="${gx.cy}"/>`;
    const bodies =
      as === 'group'
        ? `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${first}" name="Group ${first}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
          `<p:grpSpPr><a:xfrm>${ext}${ext.replace('<a:off', '<a:chOff').replace('<a:ext', '<a:chExt')}</a:xfrm></p:grpSpPr>${boxes}</p:grpSp>`
        : boxes;
    const blocker = s.blocker
      ? `<p:sp><p:nvSpPr><p:cNvPr id="9" name="Picture box"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${Math.round(cx * 0.55)}" y="${Math.round(cy * 0.3)}"/><a:ext cx="${Math.round(cx * 0.35)}" cy="${Math.round(cy * 0.4)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:schemeClr val="accent2"/></a:solidFill></p:spPr></p:sp>`
      : '';
    const title = sp({
      id: 2,
      name: 'Title 1',
      ph: { type: 'title' },
      xfrm: { x: m, y: Math.round(cy * 0.05), cx: cx - 2 * m, cy: Math.round(cy * 0.12) },
      inner: txBody(para({ text: s.title, rtl: s.lang?.startsWith('ar') ?? false }, s.lang)),
    });
    const footer = sp({
      id: 8,
      name: 'Footer 7',
      ph: { type: 'ftr', idx: 11 },
      xfrm: {
        x: m,
        y: Math.round(cy * 0.92),
        cx: Math.round(cx * 0.4),
        cy: Math.round(cy * 0.05),
      },
      inner: txBody(para('Acme Corp')),
    });
    const order =
      s.bodyAt === 'first'
        ? [bodies, title, blocker, footer]
        : s.bodyAt === 'last'
          ? [title, blocker, footer, bodies]
          : [title, bodies, blocker, footer];
    return slideXml(order.join(''));
  };
  return buildDeck({
    ...design,
    presentation: presentation(cx, cy),
    slides: slides.map((s) => ({
      xml: xml(s),
      ...(s.notes ? { notes: notesXml(s.notes) } : {}),
    })),
  });
}

export const PROCESS: InfoSlide = {
  title: 'How we onboard a customer',
  body: [
    'Discover: we learn the goals in a 30 minute call',
    'Design: a plan is drafted within 5 days',
    'Build: the team sets everything up',
    'Launch: go live and review after 2 weeks',
  ],
  notes: 'Mention the 30 minute call',
};

export const TIMELINE: InfoSlide = {
  title: 'Our history',
  body: [
    '2019: founded in Pune',
    '2021: first 100 customers',
    '2023: opened the London office',
    '2025: revenue passed $12.5m',
  ],
};

export const KPI: InfoSlide = {
  title: 'Results this year',
  body: ['Revenue grew 42%', '1,200 new customers', 'Churn down to 3.1%'],
};

export const COMPARE: InfoSlide = {
  title: 'Old way vs new way',
  body: [
    ['Before', 'Manual reports every week', 'Errors in 8% of decks'],
    ['After', 'Reports build themselves', 'Errors in under 1% of decks'],
  ],
};

export const LONG: InfoSlide = {
  title: 'What the programme covers',
  body: [
    'Leadership: weekly sessions on giving feedback, running meetings that end on time and setting goals that people actually remember',
    'Finance: reading a profit and loss statement, building a simple budget and explaining the numbers to a non-finance audience',
    'Product: talking to customers every week, writing short problem statements and testing ideas before building them',
    'People: hiring for attitude, onboarding new joiners in their first 90 days and keeping good people for longer',
    'Operations: mapping how work flows, removing steps nobody needs and measuring what matters each month',
  ],
};

export const PCT: InfoSlide = {
  title: 'Where we are',
  body: ['Design: 80% done', 'Build: 55% done', 'Launch: 20% done'],
};

export const SWOT: InfoSlide = {
  title: 'Where we stand',
  body: [
    'Strengths: a loyal base of 5,000 customers',
    'Weaknesses: one office and a small team',
    'Opportunities: new markets in the south',
    'Threats: two larger rivals cutting prices',
  ],
};

export const QUOTE: InfoSlide = {
  title: 'Our promise',
  body: ['“We build tools that get out of the way, so your team can think about the work.”'],
};

export const AGENDA: InfoSlide = {
  title: 'Agenda for today',
  body: ['Welcome and goals', 'Results of the pilot', 'What we learned', 'Next steps and owners'],
};

export const PROS: InfoSlide = {
  title: 'Pros and cons of moving to the cloud',
  body: [
    ['Pros', 'Lower upfront cost', 'Scales in minutes'],
    ['Cons', 'Ongoing fees', 'Needs new skills'],
  ],
};
