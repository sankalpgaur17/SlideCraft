import { buildDeck, sp, txBody } from '../../../pptx-core/test/helpers/deck-builder.js';
import { slideXml } from '../../../pptx-core/test/helpers/shape-deck.js';
import { notesXml } from '../../../pptx-core/test/helpers/structure-decks.js';
import { para, run } from '../helpers.js';

const title = (id: number, t: string) =>
  sp({ id, name: 'Title', ph: { type: 'title' }, inner: txBody(para(run(t))) });
const body = (id: number, lines: string[]) =>
  sp({ id, name: 'Body', ph: { idx: 1 }, inner: txBody(lines.map((l) => para(run(l))).join('')) });

/**
 * A deck with consistency and spelling problems (body paragraphs are bullets of the master):
 * 1 "Colour plan": "the the", colour ×2 vs color ×1, Indian grouping ×2, a double space,
 *   "powerpoint" (once, mid-sentence); notes with "recieve".
 * 2 "Numbers": international grouping ×1, a numeric date ×1 and written dates ×2, "Teh",
 *   "PowerPoint" ×2 mid-sentence, "Rs. 500" next to ₹ amounts.
 * 3 "Steps": three bullets, two with a full stop and one without.
 * 4 "French": a text box in fr-FR: French text is not spell-checked.
 */
export function buildSpellingDeck(): Uint8Array {
  return buildDeck({
    slides: [
      {
        xml: slideXml(
          title(2, 'Colour plan') +
            body(3, [
              'Our colour palette uses the the brand colours.',
              'The color of the logo is fixed.',
              'Budget is ₹1,00,000 for Q1 and ₹2,50,000 for Q2.',
              'Revenue  grew fast.',
              'We use powerpoint for decks.',
            ]),
        ),
        notes: notesXml('Remember the recieve step.'),
      },
      {
        xml: slideXml(
          title(2, 'Numbers') +
            body(3, [
              'Total ₹100,000 spent on 1/2/2026.',
              'Launch on 2 Jan 2026 and review on 3 Feb 2026.',
              'Teh team uses PowerPoint daily.',
              'Our PowerPoint templates are shared.',
              'Fees are ₹2,000 and ₹3,000 but Rs. 500 for students.',
            ]),
        ),
      },
      {
        xml: slideXml(
          title(2, 'Steps') + body(3, ['First point.', 'Second point.', 'Third point']),
        ),
      },
      {
        xml: slideXml(
          title(2, 'French') +
            sp({
              id: 3,
              name: 'Texte',
              xfrm: { x: 600000, y: 2000000, cx: 6000000, cy: 600000 },
              inner: txBody(
                para('<a:r><a:rPr lang="fr-FR"/><a:t>Le coleur est trés belle</a:t></a:r>'),
              ),
            }),
        ),
      },
    ],
  });
}
