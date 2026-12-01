import PptxGenJSModule from 'pptxgenjs';
import { JPEG_DATA_URI, PNG_DATA_URI } from './fixtures.js';

// pptxgenjs ships CJS typings; under NodeNext the default import is typed as the module namespace.
type Pres = InstanceType<typeof PptxGenJSModule.default>;
const NewPres = PptxGenJSModule as unknown as new () => Pres;

export interface CorpusDeck {
  name: string;
  bytes: Uint8Array;
}

async function write(pres: Pres): Promise<Uint8Array> {
  const out = await pres.write({ outputType: 'uint8array' });
  return out as Uint8Array;
}

async function build(): Promise<CorpusDeck[]> {
  const decks: CorpusDeck[] = [];
  const add = async (name: string, pres: Pres): Promise<void> => {
    decks.push({ name, bytes: await write(pres) });
  };

  {
    const pres = new NewPres();
    pres.layout = 'LAYOUT_16x9';
    const s = pres.addSlide();
    s.addText('Quarterly review', { x: 0.5, y: 0.4, w: 9, h: 1, fontSize: 32, bold: true });
    s.addText(
      ['First point', 'Second point', 'Third point'].map((t) => ({
        text: t,
        options: { bullet: true, breakLine: true },
      })),
      { x: 0.5, y: 1.6, w: 9, h: 3 },
    );
    await add('text-basic', pres);
  }
  {
    const pres = new NewPres();
    for (let i = 1; i <= 10; i++) {
      const s = pres.addSlide();
      s.addText(`Slide ${i}`, { x: 1, y: 1, w: 6, h: 1 });
      s.addNotes(`Speaker notes for slide ${i}`);
    }
    await add('notes-10', pres);
  }
  {
    const pres = new NewPres();
    const s = pres.addSlide();
    const rows = Array.from({ length: 4 }, (_, r) =>
      Array.from({ length: 5 }, (_, c) => ({ text: `r${r}c${c}` })),
    );
    s.addTable(rows, { x: 0.5, y: 0.5, w: 9 });
    await add('table', pres);
  }
  {
    const pres = new NewPres();
    const data = [{ name: 'Sales', labels: ['A', 'B', 'C'], values: [10, 20, 30] }];
    pres.addSlide().addChart(pres.ChartType.bar, data, { x: 0.5, y: 0.5, w: 8, h: 4 });
    pres.addSlide().addChart(pres.ChartType.pie, data, { x: 0.5, y: 0.5, w: 8, h: 4 });
    await add('charts', pres);
  }
  {
    const pres = new NewPres();
    const s = pres.addSlide();
    s.addImage({ data: PNG_DATA_URI, x: 1, y: 1, w: 2, h: 2 });
    s.addImage({ data: JPEG_DATA_URI, x: 4, y: 1, w: 2, h: 2 });
    await add('images', pres);
  }
  {
    const pres = new NewPres();
    pres.layout = 'LAYOUT_4x3';
    pres.addSlide().addText('Four by three', { x: 1, y: 1, w: 6, h: 1 });
    await add('layout-4x3', pres);
  }
  {
    const pres = new NewPres();
    const s = pres.addSlide();
    s.addText('नमस्ते दुनिया', { x: 1, y: 1, w: 6, h: 1 });
    s.addText('مرحبا بالعالم', { x: 1, y: 2.5, w: 6, h: 1, rtlMode: true });
    await add('scripts', pres);
  }
  {
    const pres = new NewPres();
    pres.defineSlideMaster({
      title: 'BRANDED',
      objects: [
        { image: { x: 0.2, y: 0.2, w: 1, h: 1, data: PNG_DATA_URI } },
        { placeholder: { options: { name: 'body', type: 'body', x: 1, y: 1.5, w: 8, h: 3 } } },
      ],
    });
    pres.addSlide({ masterName: 'BRANDED' }).addText('On master', { placeholder: 'body' });
    await add('master', pres);
  }
  return decks;
}

let memo: Promise<CorpusDeck[]> | undefined;

/** Generates the pptxgenjs-based sample decks once per process. */
export function generateCorpus(): Promise<CorpusDeck[]> {
  memo ??= build();
  return memo;
}

/** A deck of `slides` slides, each with a title, six bullets and one text box (performance fixture). */
export async function generateLargeDeck(slides: number): Promise<Uint8Array> {
  const pres = new NewPres();
  pres.layout = 'LAYOUT_16x9';
  for (let i = 1; i <= slides; i++) {
    const s = pres.addSlide();
    s.addText(`Slide ${i} title`, { x: 0.5, y: 0.3, w: 9, h: 0.8, fontSize: 28, bold: true });
    s.addText(
      Array.from({ length: 6 }, (_, b) => ({
        text: `Bullet ${b + 1} of slide ${i}`,
        options: { bullet: true, breakLine: true },
      })),
      { x: 0.5, y: 1.2, w: 9, h: 3 },
    );
    s.addText(`Footer note ${i}`, { x: 0.5, y: 4.8, w: 5, h: 0.5, fontSize: 12 });
  }
  return write(pres);
}
