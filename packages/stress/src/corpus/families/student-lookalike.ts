// A generated look-alike of a real student deck that Make it professional once made worse (every
// word invented; the real deck is never in the repo): text boxes only, boxes that do not wrap,
// bold lead-in lists, long justified paragraphs near the slide bottom, a typo split over runs.
import { buildLookalikeDeck } from '../../../../tools/test/helpers/lookalike-deck.js';
import { caseMaker } from '../support/content.js';
import type { Family } from '../types.js';

const make = caseMaker('student-lookalike');

export const family: Family = {
  name: 'student-lookalike',
  cases: [
    make('full', 'all eight slides', ['text-boxes', 'wrap-none', 'lists', 'typo'], () =>
      buildLookalikeDeck(),
    ),
    make('cover-closing', 'cover and closing slides, boxes that do not wrap', ['wrap-none'], () =>
      buildLookalikeDeck([1, 8]),
    ),
    make('lists', 'bold lead-in lists in boxes that do not wrap', ['lists', 'wrap-none'], () =>
      buildLookalikeDeck([4, 5, 6, 7]),
    ),
    make(
      'long-text',
      'long justified paragraphs near the slide bottom',
      ['dense', 'justified'],
      () => buildLookalikeDeck([2, 3]),
    ),
  ],
};
