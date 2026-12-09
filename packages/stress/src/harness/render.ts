import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { PNG } from 'pngjs';

const run = promisify(execFile);

export interface PageWords {
  width: number;
  height: number;
  words: Array<{ x0: number; y0: number; x1: number; y1: number; t: string }>;
}

export interface PdfFacts {
  pages: PageWords[];
}

/** Converts pptx files to PDF with LibreOffice, in parallel batches with separate profiles. */
export async function toPdf(
  files: string[],
  o: { parallel: number; batch: number; timeoutMs: number; tmp: string },
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const queue: string[][] = [];
  // a batch shares one output folder per source folder, so group by folder
  const byDir = new Map<string, string[]>();
  for (const f of files) byDir.set(dirname(f), [...(byDir.get(dirname(f)) ?? []), f]);
  for (const list of byDir.values())
    for (let i = 0; i < list.length; i += o.batch) queue.push(list.slice(i, i + o.batch));
  let slot = 0;
  const worker = async (n: number) => {
    const profile = `file://${join(o.tmp, `lo-profile-${n}`)}`;
    for (;;) {
      const b = queue.shift();
      if (!b) return;
      slot++;
      const dir = dirname(b[0]!);
      const todo = b.filter((f) => !existsSync(f.replace(/\.pptx$/, '.pdf')));
      if (todo.length)
        try {
          await run(
            'soffice',
            [
              `-env:UserInstallation=${profile}`,
              '--headless',
              '--norestore',
              '--convert-to',
              'pdf',
              '--outdir',
              dir,
              ...todo,
            ],
            {
              timeout: o.timeoutMs * todo.length,
              killSignal: 'SIGKILL',
            },
          );
        } catch {
          // per-file success is checked below
        }
      // soffice.bin can outlive a killed or finished wrapper: never leave one spinning
      await run('pkill', ['-9', '-f', `lo-profile-${n}`]).catch(() => undefined);
      for (const f of b) {
        const pdf = f.replace(/\.pptx$/, '.pdf');
        out.set(f, existsSync(pdf) ? pdf : null);
      }
    }
  };
  await Promise.all(Array.from({ length: o.parallel }, (_, n) => worker(n)));
  void slot;
  return out;
}

const num = (s: string, k: string): number =>
  Number(new RegExp(`${k}="([-\\d.]+)"`).exec(s)?.[1] ?? 0);

/** Word boxes per page from `pdftotext -bbox-layout`. */
export async function pdfWords(pdf: string): Promise<PdfFacts> {
  const { stdout } = await run('pdftotext', ['-bbox-layout', pdf, '-'], {
    maxBuffer: 256 * 1024 * 1024,
    timeout: 120000,
  });
  const pages: PageWords[] = [];
  for (const m of stdout.matchAll(/<page ([^>]*)>([\s\S]*?)<\/page>/g)) {
    const words = [...m[2]!.matchAll(/<word ([^>]*)>([^<]*)<\/word>/g)].map((w) => ({
      x0: num(w[1]!, 'xMin'),
      y0: num(w[1]!, 'yMin'),
      x1: num(w[1]!, 'xMax'),
      y1: num(w[1]!, 'yMax'),
      t: w[2]!,
    }));
    pages.push({ width: num(m[1]!, 'width'), height: num(m[1]!, 'height'), words });
  }
  return { pages };
}

/** Word pairs whose boxes overlap by more than 30% of the smaller box (text drawn over text). */
export function overlapsOf(p: PageWords): number {
  let n = 0;
  const w = p.words.filter((x) => x.x1 > x.x0 && x.y1 > x.y0 && x.t.trim());
  for (let i = 0; i < w.length; i++)
    for (let j = i + 1; j < w.length; j++) {
      const a = w[i]!;
      const b = w[j]!;
      const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (ix <= 0 || iy <= 0) continue;
      const small = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0));
      if (ix * iy > 0.3 * small) n++;
    }
  return n;
}

export function offPageOf(p: PageWords): number {
  return p.words.filter((w) => w.x0 < -1 || w.y0 < -1 || w.x1 > p.width + 1 || w.y1 > p.height + 1)
    .length;
}

/** Low-dpi page images; returns the png paths in page order. */
export async function rasterise(pdf: string, dpi: number, prefix: string): Promise<string[]> {
  mkdirSync(dirname(prefix), { recursive: true });
  await run('pdftoppm', ['-r', String(dpi), '-png', pdf, prefix], { timeout: 180000 });
  const dir = dirname(prefix);
  const stem = basename(prefix);
  return readdirSync(dir)
    .filter((f) => f.startsWith(`${stem}-`) && f.endsWith('.png'))
    .sort((a, b) => Number(/-(\d+)\.png$/.exec(a)?.[1]) - Number(/-(\d+)\.png$/.exec(b)?.[1]))
    .map((f) => join(dir, f));
}

/** Mean absolute RGB difference (0..1) of two page images (compared at the smaller size). */
export function pixelDiff(a: string, b: string): number {
  const pa = PNG.sync.read(readFileSync(a));
  const pb = PNG.sync.read(readFileSync(b));
  const w = Math.min(pa.width, pb.width);
  const h = Math.min(pa.height, pb.height);
  if (!w || !h) return 1;
  let sum = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const ia = (y * pa.width + x) * 4;
      const ib = (y * pb.width + x) * 4;
      for (let c = 0; c < 3; c++) sum += Math.abs(pa.data[ia + c]! - pb.data[ib + c]!);
    }
  const sizePenalty = pa.width !== pb.width || pa.height !== pb.height ? 0.05 : 0;
  return sum / (w * h * 3 * 255) + sizePenalty;
}
