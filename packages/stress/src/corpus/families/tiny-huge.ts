// Size extremes: one slide, zero slides, empty slides, 200 slides, ~100 MB of pictures,
// 5,000 shapes on a slide, a 20,000-character paragraph, a 1,000-row table.
import { caseMaker, sentence, sentences, title } from '../support/content.js';
import { base64, png } from '../support/images.js';
import { blank, emu, finish, newPres, pkgOf } from '../support/pkg.js';
import { p, pic, r, solid, sp, table, txBody } from '../support/xml.js';
import type { Family } from '../types.js';

const make = caseMaker('tiny-huge');

async function oneSlide(): Promise<Uint8Array> {
  const pres = newPres();
  pres.addSlide().addText('Just one slide', { x: 1, y: 2, w: 8, h: 1, fontSize: 36 });
  return finish(pres);
}

/** A valid package with no slides: sldIdLst removed, slide parts and rels gone. */
async function zeroSlides(): Promise<Uint8Array> {
  const pkg = await blank(1);
  for (const name of [...pkg.files.keys()])
    if (/^ppt\/(slides|notesSlides)\//.test(name)) pkg.remove(name);
  pkg.replace('ppt/presentation.xml', /<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/, '');
  pkg.replace(
    'ppt/_rels/presentation.xml.rels',
    /<Relationship [^>]*relationships\/slide" Target="slides\/slide1.xml"\/>/,
    '',
  );
  pkg.set(
    '[Content_Types].xml',
    pkg
      .text('[Content_Types].xml')
      .replace(/<Override PartName="\/ppt\/(slides|notesSlides)\/[^"]*"[^>]*\/>/g, ''),
  );
  pkg.replace('docProps/app.xml', /<Slides>\d+<\/Slides>/, '<Slides>0</Slides>');
  return pkg.bytes();
}

/** Slides with nothing at all on them, between normal ones. */
async function emptySlides(): Promise<Uint8Array> {
  const pres = newPres();
  for (let i = 0; i < 5; i++) {
    const s = pres.addSlide();
    if (i % 2 === 0) s.addText(title(i), { x: 0.5, y: 0.4, w: 9, h: 1, fontSize: 28 });
  }
  return finish(pres);
}

async function allEmpty(): Promise<Uint8Array> {
  return (await blank(3)).bytes();
}

/** 200 slides: mixed bullets, tables, shared pictures and notes. */
async function twoHundred(): Promise<Uint8Array> {
  const pres = newPres();
  const logo = `data:image/png;base64,${base64(png(64, 32, { seed: 3, noise: 0 }))}`;
  for (let i = 0; i < 200; i++) {
    const s = pres.addSlide();
    s.addText(`${i + 1}. ${title(i)}`, {
      x: 0.5,
      y: 0.3,
      w: 8.5,
      h: 0.8,
      fontSize: 26,
      bold: true,
      fontFace: i % 7 ? 'Calibri' : 'Arial',
    });
    if (i % 5 === 3)
      s.addTable(
        [
          [{ text: 'Metric' }, { text: 'Q1' }, { text: 'Q2' }],
          [
            { text: 'Revenue' },
            { text: `$${(1.2 + i / 100).toFixed(2)}M` },
            { text: `$${(1.3 + i / 100).toFixed(2)}M` },
          ],
          [{ text: 'Margin' }, { text: `${40 + (i % 9)}%` }, { text: `${41 + (i % 9)}%` }],
        ],
        { x: 0.5, y: 1.4, w: 9, fontSize: 14 },
      );
    else
      s.addText(
        sentences(i, 3 + (i % 3)).map((t) => ({
          text: t,
          options: { bullet: true, breakLine: true },
        })),
        { x: 0.5, y: 1.3, w: 9, h: 3.6, fontSize: 16 + (i % 4) },
      );
    s.addImage({ data: logo, x: 9.1, y: 0.3, w: 0.7, h: 0.35 });
    if (i % 2 === 0) s.addNotes(`Notes for slide ${i + 1}: ${sentence(i)}`);
  }
  return (await pkgOf(pres)).bytes();
}

/** ~85 MB of distinct noisy pictures (20 x ~4.8 MB, barely compressible), stored uncompressed. */
async function hugeImages(): Promise<Uint8Array> {
  const pkg = await blank(10);
  pkg.slides().forEach((s, i) => {
    const shapes: string[] = [
      sp(
        2,
        { x: emu(0.3), y: emu(0.1), cx: emu(9), cy: emu(0.5) },
        { txBox: true, text: txBody(p(r(`Photo set ${i + 1}`, ' sz="2000"'))) },
      ),
    ];
    for (let k = 0; k < 2; k++) {
      const rid = pkg.addImage(s, png(1600, 1000, { seed: 1000 + i * 2 + k, noise: 255 }));
      shapes.push(
        pic(3 + k, { x: emu(0.3 + k * 4.8), y: emu(0.8), cx: emu(4.5), cy: emu(2.81) }, rid, {
          descr: `Photo ${i * 2 + k + 1}`,
        }),
      );
    }
    pkg.appendShapes(s, shapes.join(''));
  });
  return pkg.bytes({ storeMedia: true });
}

/** 5,000 small shapes on one slide (grid of tiny squares, every 10th with a label). */
async function manyShapes(): Promise<Uint8Array> {
  const pkg = await blank(1);
  const s = pkg.slides()[0]!;
  const shapes: string[] = [];
  const cols = 100;
  const w = Math.floor(emu(10) / cols);
  for (let k = 0; k < 5000; k++) {
    const x = (k % cols) * w;
    const y = Math.floor(k / cols) * Math.floor(emu(5.625) / 50);
    shapes.push(
      sp(
        2 + k,
        { x, y, cx: w - 6000, cy: Math.floor(emu(5.625) / 50) - 6000 },
        {
          fill: solid(k % 3 ? 'BDD7EE' : '2F5597'),
          ...(k % 10 === 0 ? { text: txBody(p(r(String(k), ' sz="400"'))) } : {}),
        },
      ),
    );
  }
  pkg.appendShapes(s, shapes.join(''));
  return pkg.bytes();
}

/** One paragraph of ~20,000 characters (no line breaks) in a text box. */
async function longParagraph(): Promise<Uint8Array> {
  const pkg = await blank(1);
  let text = '';
  for (let k = 0; text.length < 20000; k++) text += `${sentence(k)} `;
  pkg.appendShapes(
    pkg.slides()[0]!,
    sp(
      2,
      { x: emu(0.3), y: emu(0.3), cx: emu(9.4), cy: emu(5) },
      {
        txBox: true,
        text: txBody(
          p(r(text.trim(), ' sz="1200"')),
          'wrap="square" rtlCol="0"',
          '<a:normAutofit fontScale="25000" lnSpcReduction="20000"/>',
        ),
      },
    ),
  );
  return pkg.bytes();
}

/** A table with 1,000 rows x 4 columns on one slide (runs far off the slide bottom). */
async function bigTable(): Promise<Uint8Array> {
  const pkg = await blank(1);
  const rows: string[][] = [['#', 'Customer', 'Amount', 'Date']];
  for (let k = 1; k <= 1000; k++)
    rows.push([
      String(k),
      `Customer ${k}`,
      `$${(k * 13.37).toFixed(2)}`,
      `2026-${String((k % 12) + 1).padStart(2, '0')}-${String((k % 28) + 1).padStart(2, '0')}`,
    ]);
  pkg.appendShapes(
    pkg.slides()[0]!,
    table(2, { x: emu(0.5), y: emu(0.5), cx: emu(9), cy: rows.length * 120000 }, rows, ' sz="600"'),
  );
  return pkg.bytes();
}

export const family: Family = {
  name: 'tiny-huge',
  cases: [
    make('one-slide', 'A single slide with one text box', ['tiny'], oneSlide),
    make(
      'zero-slides',
      'A valid package with no slides (no sldIdLst)',
      ['tiny', 'zero-slides'],
      zeroSlides,
    ),
    make(
      'empty-slides',
      '5 slides, slides 2 and 4 have no shapes at all',
      ['tiny', 'empty-slide'],
      emptySlides,
    ),
    make('all-empty', '3 slides, none has any shape', ['tiny', 'empty-slide'], allEmpty),
    make(
      'slides-200',
      '200 slides: bullets, tables every 5th, a shared logo picture, notes on half',
      ['huge', 'many-slides'],
      twoHundred,
    ),
    make(
      'images-85mb',
      '10 slides with 20 distinct 1600x1000 noisy PNGs, ~85 MB file, media stored',
      ['huge', 'images', 'big-file'],
      hugeImages,
    ),
    make(
      'shapes-5000',
      '5,000 shapes on one slide, every 10th labelled at 4 pt',
      ['huge', 'many-shapes'],
      manyShapes,
    ),
    make(
      'paragraph-20k',
      'One paragraph of ~20,000 characters, normAutofit 25%',
      ['huge', 'long-text', 'overflow'],
      longParagraph,
    ),
    make(
      'table-1000-rows',
      'A 1,000-row x 4-column table on one slide, far past the slide bottom',
      ['huge', 'table', 'off-slide'],
      bigTable,
    ),
  ],
};
