// Builds the website's showcase images: pnpm --filter @slidecraft/stress showcase [--keep dir]
// Each pair is an original "before" deck (decks.ts) and our own tool's output on it, rendered
// with LibreOffice and saved as webp in apps/web/public/showcase. See docs/showcase.md.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import {
  convertSlideSize,
  dataToChart,
  FakeProvider,
  fixAlignment,
  fixFonts,
  fixStretchedImages,
  makeProfessional,
  translateDeck,
} from '@slidecraft/tools';
import type { AiRequest, AiResponse } from '@slidecraft/tools';
import { fontConfig } from '../harness/render.js';
import {
  alignBefore,
  chartBefore,
  clutterBefore,
  crowdedBefore,
  fontsBefore,
  HINDI,
  stretchBefore,
  translateBefore,
  wideBefore,
} from './decks.js';

const OUT = fileURLToPath(new URL('../../../../apps/web/public/showcase', import.meta.url));
const keepAt = process.argv.includes('--keep')
  ? process.argv[process.argv.indexOf('--keep') + 1]
  : undefined;

/** Scripted AI answers: a fixed Hindi text, a column chart and approvals for the AI check. */
function scriptedAi(): FakeProvider {
  return new FakeProvider((req: AiRequest): AiResponse => {
    const items = ((req.input as { items?: Array<{ id: string; text?: string }> }).items ??
      []) as Array<{ id: string; text?: string }>;
    const out = items.flatMap((it): Array<Record<string, unknown>> => {
      if (req.task === 'translate') {
        const text = HINDI[it.text ?? ''];
        if (!text) throw new Error(`no Hindi text for "${it.text}"`);
        return [{ id: it.id, text, keep: [] }];
      }
      // AI check: approve every action the rules planned and asked about
      if (req.task === 'judgeItems')
        return [{ id: it.id, decision: 'apply', reason: 'Looks like an accident' }];
      if (req.task === 'dataToChart')
        return [
          {
            id: it.id,
            suitable: true,
            chartType: 'column',
            grouping: 'clustered',
            title: '',
            categoriesIn: 'firstColumn',
            reason: 'Two years compared by quarter',
          },
        ];
      return [];
    });
    return {
      output: { items: out },
      usage: { inputTokens: 0, outputTokens: 0 },
      model: 'scripted',
    };
  });
}

/** The fonts picked in the tool (the page lets people change the suggested pair). */
const INTER = { heading: 'Inter', body: 'Inter' };

interface Output {
  bytes: Uint8Array;
  report: unknown;
}

interface Pair {
  id: string;
  before: () => Promise<Uint8Array>;
  after: (b: Uint8Array) => Promise<Output> | Output;
}

const PAIRS: Pair[] = [
  { id: '01-fonts', before: fontsBefore, after: (b) => fixFonts(b, { choice: INTER }) },
  { id: '02-crowded', before: crowdedBefore, after: (b) => makeProfessional(b, { fonts: INTER }) },
  {
    id: '03-alignment',
    before: alignBefore,
    after: (b) => fixAlignment(b, { tolerance: Math.round(0.1 * 914400), provider: scriptedAi() }),
  },
  { id: '04-stretched', before: stretchBefore, after: (b) => fixStretchedImages(b, {}) },
  {
    id: '05-chart',
    before: chartBefore,
    after: (b) => dataToChart({ deck: b, provider: scriptedAi(), options: { replaceTable: true } }),
  },
  {
    id: '06-translate',
    before: translateBefore,
    after: (b) => translateDeck({ deck: b, provider: scriptedAi(), options: { to: 'hi' } }),
  },
  { id: '07-widescreen', before: wideBefore, after: (b) => convertSlideSize(b, { to: '16:9' }) },
  {
    id: '08-cleanup',
    before: clutterBefore,
    after: (b) => makeProfessional(b, { fonts: INTER }),
  },
];

/** Items a tool reports as fixed (Fix fonts counts runs, Make it professional totals its steps). */
function fixedCount(report: unknown): number {
  const r = report as { fixed?: number | unknown[]; totals?: { fixed: number } };
  if (r.totals) return r.totals.fixed;
  return typeof r.fixed === 'number' ? r.fixed : (r.fixed?.length ?? 0);
}

/** Longest side 960 px: 16:9 slides become 960 x 540, 4:3 slides 720 x 540. */
const HEIGHT = 540;

function render(pptx: string, dir: string, env: NodeJS.ProcessEnv): string {
  execFileSync(
    'soffice',
    [
      `-env:UserInstallation=file://${join(dir, 'lo-profile')}`,
      '--headless',
      '--norestore',
      '--convert-to',
      'pdf',
      '--outdir',
      dir,
      pptx,
    ],
    { env, stdio: 'ignore', timeout: 120_000 },
  );
  const pdf = pptx.replace(/\.pptx$/, '.pdf');
  const prefix = pptx.replace(/\.pptx$/, '');
  execFileSync('pdftoppm', ['-r', '110', '-png', '-singlefile', pdf, prefix]);
  return `${prefix}.png`;
}

async function main(): Promise<void> {
  const work = keepAt ?? mkdtempSync(join(tmpdir(), 'showcase-'));
  mkdirSync(work, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const env = { ...process.env, FONTCONFIG_FILE: fontConfig(work) };
  for (const f of readdirSync(OUT)) if (f.endsWith('.webp')) rmSync(join(OUT, f));
  for (const p of PAIRS) {
    const before = await p.before();
    const result = await p.after(before);
    const after = result.bytes;
    // the after must be a real fix by the tool, never a copy of the before
    const fixed = fixedCount(result.report);
    if (fixed < 1) throw new Error(`${p.id}: the tool fixed nothing`);
    console.log(`${p.id}: ${fixed} fixed`);
    if (process.env.SHOWCASE_DEBUG) console.log(JSON.stringify(result.report));
    for (const [side, bytes] of [
      ['before', before],
      ['after', after],
    ] as const) {
      const name = `${p.id}-${side}`;
      const pptx = join(work, `${name}.pptx`);
      writeFileSync(pptx, bytes);
      const png = render(pptx, work, env);
      const file = join(OUT, `${name}.webp`);
      const info = await sharp(png).resize({ height: HEIGHT }).webp({ quality: 80 }).toFile(file);
      console.log(`${name}.webp ${info.width}x${info.height} ${statSync(file).size} B`);
    }
  }
  if (!keepAt) rmSync(work, { recursive: true, force: true });
}

await main();
