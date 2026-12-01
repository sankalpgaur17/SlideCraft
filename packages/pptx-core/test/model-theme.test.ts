import { describe, expect, it } from 'vitest';
import { openPackage } from '../src/index.js';
import { loadDeck } from '../src/model/deck.js';
import { parseTheme } from '../src/model/theme.js';
import { buildDeck } from './helpers/deck-builder.js';
import { generateCorpus } from './helpers/corpus.js';

const NSA = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';

function deckWith(theme?: string, omitTheme = false) {
  return loadDeck(
    openPackage(
      buildDeck({
        slides: [{ xml: '<p:sld xmlns:p="x"/>' }].slice(0, 0),
        ...(theme ? { theme } : {}),
        omitTheme,
      }),
    ),
  );
}

describe('parseTheme', () => {
  it('parses the default theme', () => {
    const deck = deckWith();
    const t = deck.themeFor(deck.masterParts[0]!)!;
    expect(t.part).toBe(deck.themeParts[0]);
    expect(t.major.latin).toBe('Calibri Light');
    expect(t.minor.latin).toBe('Calibri');
    expect(t.minor.scripts.get('Deva')).toBe('Mangal');
    expect(t.colours.get('accent1')).toBe('4472C4');
    expect(t.colours.get('dk1')).toBe('000000');
    expect(t.colours.get('lt1')).toBe('FFFFFF');
    expect(t.colours.size).toBe(12);
    expect(t.fillStyles).toHaveLength(3);
    expect(t.lineStyles).toHaveLength(3);
    expect(t.bgFillStyles).toHaveLength(3);
    expect(deck.themeFor(deck.masterParts[0]!)).toBe(t); // cached
  });

  it('tolerates a theme with no sections', () => {
    const deck = deckWith(`<?xml version="1.0"?><a:theme ${NSA}/>`);
    const t = deck.themeFor(deck.masterParts[0]!)!;
    expect(t.colours.size).toBe(0);
    expect(t.major.latin).toBe('');
    expect(t.fillStyles).toEqual([]);
    expect(deck.warnings).toEqual([]);
  });

  it('skips invalid colours and empty slots', () => {
    const deck = deckWith(
      `<?xml version="1.0"?><a:theme ${NSA}><a:themeElements><a:clrScheme name="x"><a:dk1/><a:lt1><a:srgbClr val="zz"/></a:lt1><a:dk2><a:srgbClr val="abcdef"/></a:dk2></a:clrScheme></a:themeElements></a:theme>`,
    );
    const t = deck.themeFor(deck.masterParts[0]!)!;
    expect([...t.colours]).toEqual([['dk2', 'ABCDEF']]);
  });

  it('returns null without a theme part, warning once at load time', () => {
    const deck = deckWith(undefined, true);
    expect(deck.themeFor(deck.masterParts[0]!)).toBeNull();
    expect(deck.warnings.filter((w) => w.code === 'MISSING_THEME')).toHaveLength(1);
    expect(deck.warnings.filter((w) => w.code === 'BAD_REFERENCE')).toEqual([]);
    expect(deck.warnings.filter((w) => w.part === deck.masterParts[0])).toHaveLength(1);
  });

  it('parses the theme of every corpus deck', async () => {
    for (const d of await generateCorpus()) {
      const pkg = openPackage(d.bytes);
      const deck = loadDeck(pkg);
      for (const m of deck.masterParts) {
        const t = deck.themeFor(m);
        expect(t, d.name).not.toBeNull();
        expect(parseTheme(pkg, t!.part).colours.size, d.name).toBeGreaterThanOrEqual(10);
      }
    }
  });
});
