import PptxGenJSModule from 'pptxgenjs';

// pptxgenjs ships CJS typings; under NodeNext the default import is typed as the module namespace.
export type Pres = InstanceType<typeof PptxGenJSModule.default>;
export type Slide = ReturnType<Pres['addSlide']>;
// Vite (vitest) hands us the class; plain Node ESM hands us `{ default: class }`.
const mod = PptxGenJSModule as unknown as { default?: new () => Pres };
const NewPres = (typeof mod === 'function' ? mod : mod.default) as new () => Pres;

/** pptxgenjs presentation with fixed metadata so output is stable across runs. */
export function newPres(layout = 'LAYOUT_16x9'): Pres {
  const pres = new NewPres();
  pres.layout = layout;
  pres.author = 'Stress corpus';
  pres.company = 'SlideDeck tests';
  pres.title = 'Stress deck';
  return pres;
}

export async function writePres(pres: Pres): Promise<Uint8Array> {
  return (await pres.write({ outputType: 'uint8array', compression: true })) as Uint8Array;
}
