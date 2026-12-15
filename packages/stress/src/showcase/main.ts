// Builds the website's showcase images:
//   pnpm --filter @slidecraft/stress showcase [--only id,id] [--keep dir] [--sheet file.png]
// Each scenario is an original "before" deck (decks.ts) and our own tool's output on it (AI tools
// get a scripted AI answer), rendered with LibreOffice and saved as webp in
// apps/web/public/showcase. See docs/showcase.md.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { fontConfig } from '../harness/render.js';
import { SCENARIOS } from './scenarios.js';
import type { Scenario } from './scenarios.js';

const OUT = fileURLToPath(new URL('../../../../apps/web/public/showcase', import.meta.url));

const arg = (name: string): string | undefined =>
  process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;

/** Items a tool reports as fixed (Fix fonts counts runs, Make it professional totals its steps). */
function fixedCount(report: unknown): number {
  const r = report as { fixed?: number | unknown[]; totals?: { fixed: number } };
  if (r.totals) return r.totals.fixed;
  return typeof r.fixed === 'number' ? r.fixed : (r.fixed?.length ?? 0);
}

/** Rendered at 2x and scaled down: 16:9 slides become 1280 x 720, 4:3 slides 960 x 720. */
const HEIGHT = 720;
const DPI = 2 * (HEIGHT / 5.625);
const QUALITY = 82;

function render(pptx: string, dir: string, env: NodeJS.ProcessEnv, dpi: number): string {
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
  execFileSync('pdftoppm', ['-r', String(dpi), '-png', '-singlefile', pdf, prefix]);
  return `${prefix}.png`;
}

async function build(s: Scenario, work: string, env: NodeJS.ProcessEnv): Promise<string[]> {
  const before = await s.before();
  const result = await s.after(before);
  // the after must be a real fix by the tool, never a copy of the before
  if (process.env.SHOWCASE_DEBUG) console.log(JSON.stringify(result.report, null, 1));
  const fixed = fixedCount(result.report);
  if (fixed < 1) throw new Error(`${s.id}: the tool fixed nothing`);
  console.log(`${s.id}: ${fixed} fixed`);
  const files: string[] = [];
  for (const [side, bytes] of [
    ['before', before],
    ['after', result.bytes],
  ] as const) {
    const name = `${s.id}-${side}`;
    const pptx = join(work, `${name}.pptx`);
    writeFileSync(pptx, bytes);
    // 4:3 slides are 7.5 in high, 16:9 ones 5.625 in: same pixel height either way
    const four3 = side === 'before' && s.beforeAspect === '4:3';
    const png = render(pptx, work, env, four3 ? (DPI * 5.625) / 7.5 : DPI);
    const file = join(OUT, `${name}.webp`);
    const info = await sharp(png)
      .resize({
        width: four3 ? (HEIGHT * 4) / 3 : (HEIGHT * 16) / 9,
        height: HEIGHT,
        kernel: 'lanczos3',
      })
      .webp({ quality: QUALITY, smartSubsample: true })
      .toFile(file);
    console.log(`${name}.webp ${info.width}x${info.height} ${statSync(file).size} B`);
    files.push(file);
  }
  return files;
}

/** One row per scenario: before and after side by side, for checking the set by eye. */
async function contactSheet(rows: string[][], file: string): Promise<void> {
  const W = 640;
  const H = 360;
  const GAP = 16;
  const tiles = await Promise.all(
    rows
      .flat()
      .map((f) =>
        sharp(f).resize({ width: W, height: H, fit: 'contain', background: '#9a98a3' }).toBuffer(),
      ),
  );
  await sharp({
    create: {
      width: 2 * W + 3 * GAP,
      height: rows.length * (H + GAP) + GAP,
      channels: 3,
      background: '#9a98a3',
    },
  })
    .composite(
      tiles.map((input, i) => ({
        input,
        left: GAP + (i % 2) * (W + GAP),
        top: GAP + Math.floor(i / 2) * (H + GAP),
      })),
    )
    .png()
    .toFile(file);
  console.log(`contact sheet: ${file}`);
}

async function main(): Promise<void> {
  const keepAt = arg('--keep');
  const only = arg('--only')?.split(',');
  const sheet = arg('--sheet');
  const work = keepAt ?? mkdtempSync(join(tmpdir(), 'showcase-'));
  mkdirSync(work, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const env = { ...process.env, FONTCONFIG_FILE: fontConfig(work) };
  const rows: string[][] = [];
  for (const s of SCENARIOS) if (!only || only.includes(s.id)) rows.push(await build(s, work, env));
  if (sheet) await contactSheet(rows, sheet);
  if (!keepAt) rmSync(work, { recursive: true, force: true });
}

await main();
