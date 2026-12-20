import { FAMILIES } from './corpus/index.js';
import { splitDeck } from '@slidecraft/tools';
const c = FAMILIES.flatMap((f) => f.cases).find((x) => x.id === 'tiny-huge-slides-200')!;
const b = await c.build();
const t = Date.now();
const r = splitDeck(b, { mode: { by: 'each' } });
console.log(Date.now() - t, 'ms', r.files.length, b.length);
