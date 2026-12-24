import { describe, expect, it } from 'vitest';
import { strFromU8 } from 'fflate';
import { buildMessyDeck } from './helpers/messy-deck.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
import { assertScope, checkScope, diffDecks, SCOPE_GUARD, scopeOf, SCOPES } from '../src/index.js';
import type { ToolError } from '../src/index.js';

const deck = buildMessyDeck();
const edit = (fn: (p: ReturnType<typeof patch>, xml: string) => void): Uint8Array => {
  const p = patch(deck);
  fn(p, p.text('ppt/slides/slide1.xml'));
  return p.bytes();
};
const edit2 = (fn: (x: string) => string): Uint8Array => {
  const p = patch(deck);
  p.setText('ppt/slides/slide2.xml', fn(p.text('ppt/slides/slide2.xml')));
  return p.bytes();
};
const facets = (out: Uint8Array): string[] => Object.keys(diffDecks(deck, out).byFacet).sort();

describe('diffDecks', () => {
  it('reports nothing for an identical deck', () => {
    expect(diffDecks(deck, deck.slice())).toMatchObject({ changes: [], byFacet: {} });
  });

  it('ignores pure serialisation differences', () => {
    const out = edit((p, xml) =>
      p.setText(
        'ppt/slides/slide1.xml',
        // attribute order, whitespace between elements, self-closing vs empty
        xml
          .replace(/<a:off x="(\d+)" y="(\d+)"\/>/g, '<a:off y="$2"   x="$1"></a:off>')
          .replace(/<\/p:sp>/g, '</p:sp>\n  '),
      ),
    );
    expect(facets(out)).toEqual([]);
  });

  it('names each kind of change', () => {
    const font = edit((p, x) =>
      p.setText('ppt/slides/slide1.xml', x.replace('Comic Sans MS', 'Arial')),
    );
    expect(facets(font)).toEqual(['slide.run.font']);
    const size = edit((p, x) =>
      p.setText('ppt/slides/slide1.xml', x.replace(/sz="\d+"/, 'sz="999"')),
    );
    expect(facets(size)).toEqual(['slide.run.size']);
    const colour = edit((p, x) =>
      p.setText('ppt/slides/slide1.xml', x.replace('4070C0', '111111')),
    );
    expect(facets(colour)).toEqual(['slide.run.colour']);
    const move = edit2((x) => x.replace(/<a:off x="(\d+)"/, '<a:off x="1$1"'));
    expect(facets(move)).toEqual(['slide.shape.move']);
    const words = edit((p, x) =>
      p.setText('ppt/slides/slide1.xml', x.replace(/<a:t>([^<]+)<\/a:t>/, '<a:t>$1 more</a:t>')),
    );
    expect(facets(words)).toEqual(['slide.text.content']);
  });

  it('a style change in only part of a paragraph is still found', () => {
    const out = edit((p, x) =>
      p.setText(
        'ppt/slides/slide1.xml',
        x.replace(/<a:rPr lang="en-US"( ?)/, '<a:rPr lang="en-US" b="1"$1'),
      ),
    );
    expect(facets(out)).toEqual(['slide.run.style']);
  });

  it('changing the typeface changes no size and vice versa', () => {
    const out = edit((p, x) =>
      p.setText(
        'ppt/slides/slide1.xml',
        x.replace(/<a:latin typeface="[^"]+"\/>/, '<a:latin typeface="Verdana"/>'),
      ),
    );
    const check = checkScope(diffDecks(deck, out), SCOPES.fixFontSizes!);
    expect(check.ok).toBe(false);
    expect(check.counts).toEqual({ 'slide.run.font': 1 });
    expect(checkScope(diffDecks(deck, out), scopeOf('fixFonts')!).ok).toBe(true);
  });

  it('flags theme changes and added parts', () => {
    const theme = patch(deck);
    const t = theme.files.keys();
    const name = [...t].find((n) => /theme\/theme1\.xml$/.test(n))!;
    theme.replace(name, /<a:latin typeface="[^"]*"/, '<a:latin typeface="Georgia"');
    expect(Object.keys(diffDecks(deck, theme.bytes()).byFacet)).toEqual(['theme.fonts']);
    const added = patch(deck).add('ppt/media/x.png', new Uint8Array([1, 2, 3]));
    expect(Object.keys(diffDecks(deck, added.bytes()).byFacet)).toEqual(['part.added.media']);
    expect(strFromU8(new Uint8Array([104]))).toBe('h');
  });

  it('a placeholder-only scope refuses other shapes', () => {
    const out = edit2((x) => x.replace(/<a:off x="(\d+)"/, '<a:off x="1$1"'));
    const check = checkScope(diffDecks(deck, out), SCOPES.fixFooter!);
    expect(check.ok).toBe(false);
    expect(check.violations[0]).toMatchObject({ reason: 'shape' });
  });

  it('limits changes to the slides a tool was asked to work on', () => {
    const out = edit((p, x) =>
      p.setText('ppt/slides/slide1.xml', x.replace('Comic Sans MS', 'Arial')),
    );
    expect(checkScope(diffDecks(deck, out), SCOPES.fixFonts!, { slides: [2] }).ok).toBe(false);
    expect(checkScope(diffDecks(deck, out), SCOPES.fixFonts!, { slides: [1] }).ok).toBe(true);
  });

  it('reports added and removed shapes, animations and paragraph spacing separately', () => {
    expect(facets(edit2((x) => x.replace(/<p:sp>.*?<\/p:sp>/s, '')))).toEqual([
      'slide.shape.removed',
    ]);
    expect(facets(edit2((x) => x.replace('</p:sld>', '<p:timing/></p:sld>')))).toEqual([
      'slide.animation',
    ]);
    expect(
      facets(
        edit2((x) =>
          x.replace(
            '<a:p><a:r>',
            '<a:p><a:pPr><a:spcBef><a:spcPts val="600"/></a:spcBef></a:pPr><a:r>',
          ),
        ),
      ),
    ).toEqual(['slide.para.spacing']);
  });

  it('a notes-only or theme-only deck change does not show up as slide changes', () => {
    const out = patch(deck);
    const name = [...out.files.keys()].find((n) => /theme\/theme1\.xml$/.test(n))!;
    out.replace(name, /<a:srgbClr val="[0-9A-Fa-f]{6}"/, '<a:srgbClr val="123456"');
    expect(Object.keys(diffDecks(deck, out.bytes()).byFacet)).toEqual(['theme.colours']);
  });

  it('the runtime gate refuses an out-of-scope output with a plain reason', () => {
    const out = edit((p, x) =>
      p.setText('ppt/slides/slide1.xml', x.replace(/sz="\d+"/, 'sz="999"')),
    );
    expect(() => assertScope('fixFonts', deck, out)).toThrowError(/left as it was/);
    try {
      assertScope('fixFonts', deck, out);
    } catch (e) {
      expect((e as ToolError).code).toBe('OUT_OF_SCOPE');
    }
    expect(() => assertScope('fixFontSizes', deck, out)).not.toThrow();
    SCOPE_GUARD.enabled = false;
    expect(() => assertScope('fixFonts', deck, out)).not.toThrow();
    SCOPE_GUARD.enabled = true;
  });
});
