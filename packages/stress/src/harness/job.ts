import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { allCases } from '../corpus/index.js';
import type { DeckCase } from '../corpus/types.js';
import { deckFacts } from './facts.js';
import type { DeckFacts } from './facts.js';
import {
  determinism,
  extractCovers,
  finding,
  honesty,
  integrity,
  preserveMapped,
  preserveSame,
  visual,
} from './oracles.js';
import type { Finding } from './oracles.js';
import { findTool, toolKey } from './tools.js';
import type { RunResult, ToolCtx, ToolSpec } from './tools.js';
import type { JobResult, JobSpec } from './types.js';

const cache = new Map<string, Uint8Array>();

/**
 * Local-only extra decks (e.g. a real user deck) from STRESS_EXTRA_DECKS (paths separated by
 * ':'); never part of the committed corpus, read from disk at run time only.
 */
export function localCases(): DeckCase[] {
  const env = process.env.STRESS_EXTRA_DECKS;
  if (!env) return [];
  return env
    .split(':')
    .filter(Boolean)
    .map((path, i) => ({
      id: `local-${i + 1}`,
      family: 'local',
      description: 'local deck (not committed)',
      tags: ['local'],
      build: () => new Uint8Array(readFileSync(path)),
    }));
}
let casesById: Map<string, DeckCase> | null = null;

export function caseById(id: string): DeckCase {
  casesById ??= new Map([...allCases(), ...localCases()].map((c) => [c.id, c]));
  const c = casesById.get(id);
  if (!c) throw new Error(`unknown case ${id}`);
  return c;
}

export async function deckBytes(id: string): Promise<Uint8Array> {
  let b = cache.get(id);
  if (!b) {
    b = await caseById(id).build();
    if (cache.size > 40) cache.clear();
    cache.set(id, b);
  }
  return b.slice();
}

/** The merge partner / brand reference: the first clean corporate deck. */
export const OTHER_CASE = 'corporate-clean-1';
const ctx: ToolCtx = { other: () => deckBytes(OTHER_CASE) };

const errInfo = (
  e: unknown,
): { name: string; code: string | undefined; message: string; stack: string } => {
  const x = e as { name?: string; code?: unknown; message?: string; stack?: string };
  return {
    name: x?.name ?? typeof e,
    code: typeof x?.code === 'string' ? x.code : undefined,
    message: String(x?.message ?? e),
    stack: (x?.stack ?? '').split('\n').slice(1, 4).join(' | '),
  };
};

const TYPED = new Set(['ToolError', 'PptxError']);
export const NORMAL_BUDGET_MS = 5000;
export const LARGE_BUDGET_MS = 60000;
const RERUN_LIMIT_MS = 20000;

async function timed(spec: ToolSpec, bytes: Uint8Array): Promise<{ r: RunResult; ms: number }> {
  const t0 = performance.now();
  const r = await spec.run(bytes, ctx);
  return { r, ms: performance.now() - t0 };
}

const eq = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((x, i) => x === b[i]);

export async function runJob(job: JobSpec): Promise<JobResult> {
  const c = caseById(job.caseId);
  const spec = findTool(job.tool);
  const repro = `pnpm --filter @slidecraft/stress stress --case ${c.id} --tool ${toolKey(spec)}`;
  const res: JobResult = {
    caseId: c.id,
    family: c.family,
    tool: job.tool,
    status: 'ok',
    ms: 0,
    rssMb: 0,
    heapMb: 0,
    slides: 0,
    inBytes: 0,
    failures: [],
    observations: [],
  };
  const fail = (xs: Finding[]) => {
    for (const x of xs)
      res.failures.push({ ...x, caseId: c.id, family: c.family, tool: job.tool, repro });
  };
  const observe = (note: string) =>
    res.observations.push({ caseId: c.id, family: c.family, tool: job.tool, note });

  const input = await deckBytes(c.id);
  const pristine = input.slice();
  res.inBytes = input.length;
  let inFacts: DeckFacts | null = null;
  try {
    inFacts = deckFacts(input);
    res.slides = inFacts.slideCount;
  } catch (e) {
    if (!c.expectRefusal) observe(`input does not open in pptx-core: ${errInfo(e).message}`);
  }
  const large = res.slides >= 150 || c.tags.includes('huge');

  let first: { r: RunResult; ms: number };
  try {
    first = await timed(spec, input);
  } catch (e) {
    const i = errInfo(e);
    if (i.code) res.code = i.code;
    if (!eq(input, pristine))
      fail([finding('O3', 'P0', 'mutated', 'input bytes changed (on the error path)')]);
    if (TYPED.has(i.name)) {
      res.status = 'refused';
      if (!c.expectRefusal && !(spec.allowedCodes ?? []).includes(i.code ?? ''))
        fail([
          finding(
            'O1',
            'P1',
            `refused-${i.code}`,
            `refused a valid deck: ${i.code}: ${i.message.slice(0, 160)}`,
          ),
        ]);
    } else {
      res.status = 'error';
      fail([
        finding(
          'O1',
          'P0',
          `throw-${i.name}`,
          `${i.name}: ${i.message.slice(0, 200)} @ ${i.stack.slice(0, 300)}`,
        ),
      ]);
    }
    return finish(res);
  }
  res.ms = Math.round(first.ms);
  res.summary = first.r.summary;
  if (!eq(input, pristine))
    fail([finding('O3', 'P0', 'mutated', 'input bytes changed by the tool')]);
  if (c.expectRefusal) observe(`hostile deck accepted (${first.r.outputs.length} outputs)`);

  // O9
  const budget = large ? LARGE_BUDGET_MS : NORMAL_BUDGET_MS;
  if (first.ms > budget)
    fail([
      finding(
        'O9',
        first.ms > 60000 ? 'P1' : 'P2',
        'slow',
        `${Math.round(first.ms)} ms (budget ${budget} ms, ${res.slides} slides)`,
      ),
    ]);

  // O2 / O4 / O5 / O10
  const outFacts: DeckFacts[] = [];
  const inCount = inFacts?.slideCount ?? 0;
  const visible = inFacts?.slides.filter((s) => !s.hidden).map((s) => s.index) ?? [];
  const slideMap =
    (k: number) =>
    (i: number): number | undefined => {
      if (spec.slides === 'split') return first.r.parts?.[k]?.[i - 1];
      if (spec.slides === 'merge') return i <= inCount ? i : undefined;
      if (spec.slides === 'fewer') return visible[i - 1];
      if (spec.slides === 'picture') return 0;
      return i;
    };
  if (inFacts) {
    for (const [k, o] of first.r.outputs.entries()) {
      // a deck merged with itself carries its own problems twice
      const base = spec.mergesSelf
        ? { ...inFacts, integrity: [...inFacts.integrity, ...inFacts.integrity] }
        : inFacts;
      const { facts, findings } = integrity(
        base,
        o.bytes,
        first.r.outputs.length > 1 ? `output ${k + 1}` : 'output',
        slideMap(k),
      );
      fail(findings);
      if (facts) outFacts.push(facts);
    }
    if (outFacts.length === first.r.outputs.length) {
      if (spec.slides === 'same' && outFacts[0]) {
        // Clean file removes ActiveX controls (and their pictures) on purpose, and says so
        const removedActiveX =
          ((first.r.summary as { report?: { activeX?: number } } | undefined)?.report?.activeX ??
            0) > 0;
        fail(
          preserveSame(
            removedActiveX ? { ...spec, mediaChange: true } : spec,
            inFacts,
            outFacts[0],
          ),
        );
        fail(visual(spec, input, first.r.outputs[0]!.bytes, inFacts, outFacts[0]));
      } else if (spec.slides === 'split' && first.r.parts) {
        fail(preserveMapped(spec, inFacts, outFacts, first.r.parts));
        const covered = first.r.parts.flat().length;
        if (spec.variant !== 'ranges' && covered !== inFacts.slideCount)
          fail([
            finding(
              'O2',
              'P1',
              'splitCoverage',
              `parts cover ${covered} of ${inFacts.slideCount} slides`,
            ),
          ]);
      } else if (spec.slides === 'merge' && outFacts[0]) {
        const other = spec.mergesSelf ? inFacts : deckFacts(await ctx.other());
        const want = inFacts.slideCount + other.slideCount;
        if (outFacts[0].slideCount !== want)
          fail([
            finding(
              'O2',
              'P0',
              'slideCount',
              `merged deck has ${outFacts[0].slideCount} slides, expected ${want}`,
            ),
          ]);
        else fail(preserveMapped(spec, inFacts, outFacts, [inFacts.slides.map((s) => s.index)]));
      } else if (spec.slides === 'fewer' && outFacts[0]) {
        const kept = inFacts.slides.filter((s) => !s.hidden).map((s) => s.index);
        if (outFacts[0].slideCount !== kept.length)
          fail([
            finding(
              'O2',
              'P1',
              'slideCount',
              `${outFacts[0].slideCount} slides, expected ${kept.length} visible`,
            ),
          ]);
        else fail(preserveMapped(spec, inFacts, outFacts, [kept]));
      } else if (spec.slides === 'picture' && outFacts[0] && first.r.parts) {
        if (outFacts[0].slideCount !== first.r.parts[0]!.length)
          fail([
            finding(
              'O2',
              'P0',
              'slideCount',
              `picture deck has ${outFacts[0].slideCount} slides, expected ${first.r.parts[0]!.length}`,
            ),
          ]);
      }
      if (spec.honest && first.r.items && first.r.outputs[0])
        try {
          fail(honesty(input, first.r.outputs[0].bytes, first.r.items, spec.kind === 'fixer'));
        } catch (e) {
          observe(`honesty check threw: ${errInfo(e).message}`);
        }
    }
    if (first.r.text !== undefined) fail(extractCovers(inFacts, first.r.text));
  }

  // O8 determinism (slow runs are not repeated: the budget finding already says enough)
  const rerun = first.ms < RERUN_LIMIT_MS;
  if (!rerun) observe(`O7/O8 skipped: first run took ${Math.round(first.ms / 1000)} s`);
  if (rerun)
    try {
      const second = await timed(spec, input);
      if (first.r.outputs.length !== second.r.outputs.length)
        fail([
          finding(
            'O8',
            'P1',
            'outputs',
            `output count ${first.r.outputs.length} vs ${second.r.outputs.length}`,
          ),
        ]);
      first.r.outputs.forEach((o, k) => {
        const p = second.r.outputs[k];
        if (p) fail(determinism(o.bytes, p.bytes));
      });
      if (first.r.digest !== second.r.digest)
        fail([finding('O8', 'P1', 'report', 'report differs between two runs on the same input')]);
    } catch (e) {
      fail([finding('O8', 'P1', 'secondRunThrew', `second run threw: ${errInfo(e).message}`)]);
    }

  // O7 idempotence
  if (rerun && spec.idempotent && first.r.outputs[0] && outFacts.length) {
    try {
      const again = await timed(spec, first.r.outputs[0].bytes.slice());
      const n1 = first.r.fixed ?? 0;
      const n2 = again.r.fixed ?? 0;
      res.summary = { ...res.summary, secondRunFixed: n2 };
      if (n2 >= Math.max(2, Math.ceil(n1 * 0.1)))
        fail([
          finding(
            'O7',
            n2 > n1 / 2 ? 'P1' : 'P2',
            'notIdempotent',
            `second run fixed ${n2} more (first ${n1})`,
          ),
        ]);
      if (
        spec.tool === 'compressDeck' &&
        again.r.outputs[0] &&
        again.r.outputs[0].bytes.length > first.r.outputs[0].bytes.length * 1.02
      )
        fail([
          finding(
            'O7',
            'P2',
            'compressGrows',
            `second compress grew ${first.r.outputs[0].bytes.length} -> ${again.r.outputs[0].bytes.length}`,
          ),
        ]);
    } catch (e) {
      const i = errInfo(e);
      fail([
        finding(
          'O7',
          TYPED.has(i.name) ? 'P1' : 'P0',
          `rerunThrew-${i.code ?? i.name}`,
          `running on its own output threw: ${i.name} ${i.code ?? ''} ${i.message.slice(0, 160)}`,
        ),
      ]);
    }
  }

  if (job.save && first.r.outputs.length) {
    const dir = join(job.save, c.id);
    mkdirSync(dir, { recursive: true });
    res.saved = first.r.outputs.slice(0, 3).map((o, k) => {
      const p = join(dir, `${job.tool.replace(/[:]/g, '__')}${k ? `-${k}` : ''}.pptx`);
      writeFileSync(p, o.bytes);
      return p;
    });
  }
  return finish(res);
}

function finish(res: JobResult): JobResult {
  const m = process.memoryUsage();
  res.rssMb = Math.round(process.resourceUsage().maxRSS / 1024);
  res.heapMb = Math.round(m.heapUsed / 1048576);
  return res;
}
