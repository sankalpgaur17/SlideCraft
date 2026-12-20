// Compares our renders with LibreOffice renders of the generated stress decks (not CI-blocking).
//   pnpm --filter @slidecraft/render compare [--family a,b] [--case id] [--limit n] [--out dir]
// Needs soffice, pdftoppm and pdftotext. For each slide it checks that every word LibreOffice
// drew lies inside one of our text blocks (with a tolerance) and writes a side-by-side PNG
// (ours left, LibreOffice right) to look at. See docs/testing/renderer.md.
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import { approxMeasurer, buildScene, sceneToSvg } from '../src/index.js';
import { FAMILIES } from '../../stress/src/corpus/index.js';
import { pdfWords, rasterise, toPdf } from '../../stress/src/harness/render.js';

const argv = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const families = opt('family')?.split(',');
const caseIds = opt('case')?.split(',');
const limit = Number(opt('limit') ?? 1);
const out = resolve(opt('out') ?? join(tmpdir(), 'render-compare'));
const WIDTH = 480;
/** Tolerance around our text blocks, as a share of the slide width. */
const TOL = 0.03;

mkdirSync(out, { recursive: true });
const rows: string[] = ['case\tslide\tLO words\tinside ours\tshare'];
let total = 0;
let inside = 0;

for (const f of FAMILIES) {
  if (families && !families.includes(f.name)) continue;
  const cases = f.cases.filter((c) => !c.expectRefusal && (!caseIds || caseIds.includes(c.id)));
  for (const c of caseIds ? cases : cases.slice(0, limit)) {
    const dir = join(out, c.id);
    mkdirSync(dir, { recursive: true });
    const bytes = await c.build();
    const file = join(dir, 'deck.pptx');
    writeFileSync(file, bytes);
    let deck;
    try {
      deck = loadDeck(openPackage(bytes));
    } catch {
      continue;
    }
    const pdf = (await toPdf([file], { parallel: 1, batch: 1, timeoutMs: 120000, tmp: dir })).get(
      file,
    );
    if (!pdf) {
      console.log(`${c.id}: LibreOffice gave no PDF`);
      continue;
    }
    const pngs = await rasterise(pdf, 50, join(dir, 'lo'));
    const words = (await pdfWords(pdf)).pages;
    const visible = deck.slides.filter((s) => !s.hidden);
    for (let i = 0; i < visible.length && i < 8; i++) {
      const slide = visible[i]!;
      const scene = buildScene(deck, slide.index, { measurer: approxMeasurer });
      const ours = await sharp(Buffer.from(sceneToSvg(scene, { width: WIDTH })))
        .png()
        .toBuffer();
      const page = words[i];
      if (page) {
        const k = scene.width / page.width;
        const tol = scene.width * TOL;
        let n = 0;
        for (const w of page.words) {
          const cx = ((w.x0 + w.x1) / 2) * k;
          const cy = ((w.y0 + w.y1) / 2) * k;
          if (
            scene.textBlocks.some(
              (b) =>
                cx >= b.x - tol &&
                cx <= b.x + b.w + tol &&
                cy >= b.y - tol &&
                cy <= b.y + b.h + tol,
            )
          )
            n++;
        }
        total += page.words.length;
        inside += n;
        rows.push(
          `${c.id}\t${slide.index}\t${page.words.length}\t${n}\t${page.words.length ? (n / page.words.length).toFixed(2) : '-'}`,
        );
      }
      const lo = pngs[i];
      if (lo) {
        const meta = await sharp(ours).metadata();
        const right = await sharp(lo).resize(WIDTH, meta.height, { fit: 'fill' }).png().toBuffer();
        await sharp({
          create: { width: WIDTH * 2 + 8, height: meta.height!, channels: 3, background: '#888' },
        })
          .composite([
            { input: ours, left: 0, top: 0 },
            { input: right, left: WIDTH + 8, top: 0 },
          ])
          .png()
          .toFile(join(dir, `side-${slide.index}.png`));
      }
    }
    if (scene0Notes(deck)) console.log(`${c.id}: ${scene0Notes(deck)}`);
  }
}

function scene0Notes(deck: ReturnType<typeof loadDeck>): string {
  const notes = deck.slides.flatMap(
    (s) => buildScene(deck, s.index, { measurer: approxMeasurer }).notes,
  );
  const kinds = new Map<string, number>();
  for (const n of notes) kinds.set(n.reason, (kinds.get(n.reason) ?? 0) + 1);
  return [...kinds].map(([r, k]) => `${k}x ${r}`).join('; ');
}

writeFileSync(join(out, 'report.tsv'), rows.join('\n'));
console.log(rows.join('\n'));
console.log(
  `\nLibreOffice words inside our text blocks: ${inside}/${total} (${total ? ((100 * inside) / total).toFixed(1) : 0}%)`,
);
console.log(`side-by-side images in ${out}`);
