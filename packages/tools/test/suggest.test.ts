import { describe, expect, it } from 'vitest';
import { analyseFonts, isSelectable, suggestFonts } from '../src/index.js';
import { bodyPh, box, DEFAULT_THEME, deckOf, latin, para, run, titlePh, words } from './helpers.js';

const slideWith = (face: string | null): string => {
  const inner = face ? latin(face) : '';
  return (
    titlePh(para(run('Heading text here', '', inner))) +
    bodyPh(para(run(`${words(25, 'body')}.`, ' sz="1800"', inner)))
  );
};

describe('suggestFonts', () => {
  it('suggests the theme fonts when they already dominate', () => {
    const a = analyseFonts(deckOf([slideWith(null)]));
    expect(suggestFonts(a)).toEqual({ heading: 'Calibri Light', body: 'Calibri', scripts: {} });
  });

  it('suggests the most-used fonts when the theme does not dominate', () => {
    const a = analyseFonts(deckOf([slideWith('Arial'), slideWith('Arial')]));
    expect(suggestFonts(a)).toEqual({ heading: 'Arial', body: 'Arial', scripts: {} });
  });

  it('replaces a non-selectable dominant font with the theme font, else Calibri', () => {
    const theme = DEFAULT_THEME.replace('"Calibri Light"', '"Georgia"').replace(
      '<a:latin typeface="Calibri"/>',
      '<a:latin typeface="Verdana"/>',
    );
    const a = analyseFonts(deckOf([slideWith('Comic Neue')], { theme }));
    expect(isSelectable('Comic Neue', a)).toBe(false);
    expect(isSelectable('verdana', a)).toBe(true);
    expect(suggestFonts(a)).toMatchObject({ heading: 'Georgia', body: 'Verdana' });

    const noTheme = analyseFonts(deckOf([slideWith('Comic Neue')], { omitTheme: true }));
    expect(suggestFonts(noTheme)).toMatchObject({ heading: 'Calibri Light', body: 'Calibri' });
  });

  it('a theme without fonts falls back to Calibri Light / Calibri', () => {
    const a = analyseFonts(deckOf([slideWith(null)], { omitTheme: true }));
    expect(suggestFonts(a)).toMatchObject({ heading: 'Calibri Light', body: 'Calibri' });
  });

  it('suggests a script font for Hindi text: Nirmala UI unless the theme Deva font is selectable', () => {
    const hindi = box(para(run('नमस्ते दुनिया')));
    const a = analyseFonts(deckOf([slideWith(null) + hindi]));
    expect(suggestFonts(a).scripts).toEqual({ Deva: 'Nirmala UI' });

    const theme = DEFAULT_THEME.replaceAll(
      'script="Deva" typeface="Mangal"',
      'script="Deva" typeface="Arial"',
    );
    const b = analyseFonts(deckOf([slideWith(null) + hindi], { theme }));
    expect(suggestFonts(b).scripts).toEqual({ Deva: 'Arial' });
  });
});
