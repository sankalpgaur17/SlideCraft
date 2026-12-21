import { buildDeck } from '../../../pptx-core/test/helpers/deck-builder.js';
import { GP, NSDECL } from '../../../pptx-core/test/helpers/shape-deck.js';

/**
 * A generated look-alike of a real student deck that Make it professional made worse (the deck
 * itself is never in the repo; every word here is invented). 13.33 × 7.5 in (960 × 540 pt), only
 * text boxes (no placeholders), theme fonts Calibri Light / Calibri, most boxes grow with their
 * text (`spAutoFit`). It holds the faults found on the real deck:
 *
 * 1. boxes that do not wrap (`wrap="none"`): text that grows spreads sideways, past the left
 *    edge when the box grows about its centre (slides 1 and 4);
 * 2. lists of bold lead-ins and items at one size, which came out with mixed sizes (4, 5, 7, 8);
 * 3. long justified paragraphs that end just above the slide bottom (slide 3);
 * 4. a typo split across runs: "an" + "distributed" + "d" reads "andistributedd" (slide 5);
 * 6. titles at slightly different heights and left edges, justified paragraphs, body boxes
 *    with nearly the same left edge (every content slide).
 */
const PT = 12700;
const sld = (tree: string): string =>
  `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld><p:spTree>${GP}${tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const r = (t: string, pt: number, bold = false): string =>
  `<a:r><a:rPr lang="en-US" sz="${pt * 100}"${bold ? ' b="1"' : ''} dirty="0"/><a:t>${esc(t)}</a:t></a:r>`;
const xfrm = (x: number, y: number, w: number, h: number): string =>
  `<a:xfrm><a:off x="${Math.round(x * PT)}" y="${Math.round(y * PT)}"/><a:ext cx="${Math.round(w * PT)}" cy="${Math.round(h * PT)}"/></a:xfrm>`;
const BULLET = '<a:buFont typeface="Arial"/><a:buChar char="•"/>';
const pPr = (algn: string, bullet = false) =>
  `<a:pPr algn="${algn}"${bullet ? ' marL="0" indent="0"' : ''}>${bullet ? BULLET : ''}</a:pPr>`;

/** A text box at (x, y, w, h) pt growing with its text. */
const box = (
  id: number,
  x: number,
  y: number,
  w: number,
  h: number,
  paras: string,
  o: { wrap?: 'none' | 'square'; anchor?: string } = {},
) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="TextBox ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
  `<p:spPr>${xfrm(x, y, w, h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>` +
  `<p:txBody><a:bodyPr wrap="${o.wrap ?? 'square'}" rtlCol="0" anchor="${o.anchor ?? 't'}"><a:spAutoFit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;

const title = (id: number, text: string, x: number, y: number, w: number) =>
  box(id, x, y, w, 56, `<a:p>${r(text, 40, true)}</a:p>`, { wrap: 'none' });

/** Bold lead-ins, each followed by its items, every paragraph bulleted, one size. */
const list = (groups: Array<[string, string[]]>, pt: number, gap = true): string =>
  groups
    .map(
      ([head, items], i) =>
        (i && gap ? `<a:p>${pPr('l')}<a:endParaRPr lang="en-US" sz="${pt * 100}"/></a:p>` : '') +
        `<a:p>${pPr('l', true)}${r(head, pt, true)}</a:p>` +
        items.map((t) => `<a:p>${pPr('l', true)}${r(t, pt)}</a:p>`).join(''),
    )
    .join('');

export const LOOKALIKE_TITLES = [
  'Problem Statement',
  'Market Size and Numbers',
  'Proposed Solution',
  'What Makes It Different',
  'Benefits for Neighbours',
  'Growth Plan and Reach',
];

/** The split-run typo of slide 5 as the reader sees it, and what it should read. */
export const LOOKALIKE_TYPO = { wrong: 'andistributedd', right: 'and distributed' };

const LONG = [
  'Neighbours who want to borrow a ladder, a drill or a sewing machine rarely know who nearby owns one, so they buy tools they use once a year and store them for a decade. Local surveys suggest that a typical household keeps more than thirty tools it uses less than twice a year, which wastes money and space.',
  'Existing sharing groups run on chat threads and spreadsheets that nobody keeps up to date. Items go missing, bookings clash and the volunteers who run the groups give up after a few months because the paperwork grows faster than the community does.',
  'A shared booking platform with deposits, reminders and a simple condition check could serve many thousands of households in a mid sized city, and the same model works for schools, clubs and small offices that share equipment today by word of mouth.',
  'Lending also builds trust between neighbours: people who have lent a tool are more likely to help each other in other ways, and towns that run tool libraries report more repair skills shared at local events, fewer items thrown away and steady demand from families who have just moved in and do not own a full tool kit yet.',
  'Running costs stay low because the platform needs no warehouse: tools stay in the homes of the people who own them, the booking calendar and the reminders run on phones, and a small fee on each booking covers the deposit handling, the insurance cover and the support that volunteers ask for most often. Early pilots in two towns covered their costs within a year and grew mostly by word of mouth, with almost no money spent on marketing.',
];

/**
 * Builds the look-alike deck (8 slides, or the slides numbered in `only`). Slide 1: cover; 2: justified numbered points; 3: long
 * justified bullets ending near the bottom; 4: lead-in list in a centred box that does not wrap
 * and nearly spans the slide; 5: lead-in list with the split-run typo; 6 and 7: lead-in lists;
 * 8: a closing "Thank You".
 */
export function buildLookalikeDeck(only?: readonly number[]): Uint8Array {
  const s1 =
    box(3, 55, 84, 308, 32, `<a:p>${r('Club Name: Riverbend Makers Guild', 20, true)}</a:p>`, {
      wrap: 'none',
    }) +
    box(
      4,
      242,
      155,
      476,
      85,
      `<a:p><a:pPr algn="ctr"/>${r('Shared Tool Library', 32, true)}</a:p><a:p><a:pPr algn="ctr"/>${r('Booking Platform for Neighbours', 32, true)}</a:p>`,
      { wrap: 'none' },
    ) +
    box(5, 592, 330, 192, 29, `<a:p>${r('Team Details:', 18, true)}</a:p>`, { wrap: 'none' }) +
    box(
      6,
      633,
      364,
      299,
      102,
      ['Team Lead: Mira Okafor', 'Member: Tomas Lind', 'Member: Priya Rao']
        .map((t) => `<a:p>${pPr('l', true)}${r(t, 18)}</a:p>`)
        .join(''),
    ) +
    box(
      7,
      28,
      484,
      808,
      29,
      `<a:p>${r('School : Lakeside Institute of Design, Harbour City', 18, true)}</a:p>`,
    );

  const s2 =
    title(2, LOOKALIKE_TITLES[0]!, 27, 11, 340) +
    box(
      3,
      81,
      96,
      797,
      400,
      [
        `<a:p>${pPr('just')}${r('1. Finding a tool nearby: ', 20, true)}${r('People who need a tool for one afternoon cannot see who in their street already owns one, so the same tool is bought again and again and sits unused.', 20)}</a:p>`,
        `<a:p>${pPr('just')}${r('2. Keeping track of loans: Chat groups lose track of who has what, and items come back late or broken with nobody to ask.', 20)}</a:p>`,
        `<a:p>${pPr('just')}${r('3. Trust between strangers: Lenders worry about damage and borrowers worry about deposits, so many people never join.', 20)}</a:p>`,
      ].join(''),
    );

  const s3 =
    title(2, LOOKALIKE_TITLES[1]!, 27, 10, 441) +
    box(
      3,
      66,
      98,
      743,
      400,
      LONG.map((t) => `<a:p>${pPr('just', true)}${r(t, 18)}</a:p>`).join(''),
    );

  const s4 =
    title(2, LOOKALIKE_TITLES[2]!, 28, 10, 322) +
    box(
      3,
      39,
      105,
      926,
      313,
      list(
        [
          [
            'Shared Tool Library Platform:',
            [
              'One catalogue of tools across the whole neighbourhood',
              'Bookings with deposits, reminders, reviews and a quick condition check',
            ],
          ],
          ['Key Features:', ['Live availability', 'Reviews for lenders', 'Simple sign up']],
        ],
        28,
      ),
      { wrap: 'none', anchor: 'ctr' },
    );

  const s5 =
    title(2, LOOKALIKE_TITLES[3]!, 27, 16, 584) +
    box(
      3,
      71,
      80,
      708,
      380,
      `<a:p>${pPr('l', true)}${r('Safe Lending:', 28, true)}</a:p>` +
        `<a:p>${pPr('l', true)}${r('Deposits held until the tool is back', 28)}</a:p>` +
        `<a:p>${pPr('l', true)}${r('Lower cost ', 28)}${r('an', 28)}${r('distributed', 28)}${r('d', 28)}${r(' storage', 28)}</a:p>` +
        `<a:p>${pPr('l')}<a:endParaRPr lang="en-US" sz="2800"/></a:p>` +
        list(
          [
            [
              'One Shared Catalogue:',
              ['Every tool nearby in one list', 'Bookings that never clash'],
            ],
            ['Community Rules:', ['Owners decide who may borrow']],
          ],
          28,
        ),
      { wrap: 'none', anchor: 'ctr' },
    );

  const s6 =
    title(2, LOOKALIKE_TITLES[4]!, 28, 11, 549) +
    box(
      3,
      78,
      114,
      819,
      380,
      list(
        [
          ['Less Waste at Home:', ['Fewer tools bought for one job', 'More room in every garage']],
          ['Stronger Streets:', ['Neighbours meet when they lend', 'Repair skills are shared']],
          ['Lower Costs:', ['Borrowing costs a fraction of buying']],
        ],
        28,
      ),
    );

  const s7 =
    title(2, LOOKALIKE_TITLES[5]!, 28, 11, 497) +
    box(
      3,
      100,
      100,
      681,
      414,
      list(
        [
          ['First Streets:', ['Start in three pilot streets', 'Partner with local repair cafes']],
          ['Income:', ['Small fee per booking', 'Optional insurance for lenders']],
          ['Outreach Plan:', ['Flyers in libraries and schools', 'Demo days at the market']],
        ],
        28,
      ),
      { anchor: 'ctr' },
    );

  const s8 = box(2, 486, 314, 248, 73, `<a:p>${r('Thank You', 54, true)}</a:p>`, {
    wrap: 'none',
  });

  const all = [s1, s2, s3, s4, s5, s6, s7, s8];
  const picked = only ? only.map((n) => all[n - 1]!) : all;
  return buildDeck({ slides: picked.map((x) => ({ xml: sld(x) })) });
}
