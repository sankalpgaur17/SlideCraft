import PptxGenJS from 'pptxgenjs';
// Generated test decks, built with the engine's own test helpers (never a committed corpus).
import {
  bodyPh,
  box,
  bytesOf,
  latin,
  para,
  run,
  titlePh,
  words,
} from '../../../../packages/tools/test/helpers';

export const BODY_A = `${words(20, 'alpha')}.`;
export const BODY_B = `${words(20, 'beta')}.`;
export const CODE = 'const x = 1;';

const SZ18 = ' sz="1800"';

/** Two slides: Arial titles, Times + Arial body, a Consolas code box. */
export const mixedDeck = (): Uint8Array =>
  bytesOf([
    titlePh(para(run('Annual review', '', latin('Arial')))) +
      bodyPh(
        para(run(BODY_A, SZ18, latin('Times New Roman'))) + para(run(BODY_B, SZ18, latin('Arial'))),
      ) +
      box(para(run(CODE, SZ18, latin('Consolas'))), 6000000),
    titlePh(para(run('Next steps', '', latin('Arial')))) +
      bodyPh(para(run(`${words(20, 'delta')}.`, SZ18, latin('Arial')))),
  ]);

/** Compound File (OLE) header: an old binary .ppt. */
export const legacyPpt = (): Uint8Array => {
  const b = new Uint8Array(512);
  b.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  return b;
};

/** A pptxgenjs deck (as PowerPoint-like tools write them): title, bullets, table, Hindi text. */
export async function pptxgenDeck(): Promise<Uint8Array> {
  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_16x9';
  const s1 = pres.addSlide();
  s1.addText('Quarterly review', {
    x: 0.5,
    y: 0.4,
    w: 9,
    h: 1,
    fontSize: 32,
    bold: true,
    fontFace: 'Georgia',
  });
  s1.addText(
    ['First point', 'Second point', 'Third point'].map((t) => ({
      text: t,
      options: { bullet: true, breakLine: true },
    })),
    { x: 0.5, y: 1.6, w: 9, h: 3, fontFace: 'Times New Roman' },
  );
  const s2 = pres.addSlide();
  s2.addTable(
    [
      [{ text: 'Region' }, { text: 'Sales' }],
      [{ text: 'North' }, { text: '₹1,200' }],
    ],
    { x: 0.5, y: 0.5, w: 9 },
  );
  s2.addText('नमस्ते दुनिया', { x: 1, y: 3, w: 6, h: 1 });
  return (await pres.write({ outputType: 'uint8array' })) as Uint8Array;
}
