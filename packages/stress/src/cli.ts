// Stress harness CLI: pnpm --filter @slidecraft/stress stress [--family x] [--tool y] [--case id]
//   [--limit n] [--jobs n] [--render] [--render-tools a,b] [--render-sample n] [--out dir]
import { cpus, tmpdir } from 'node:os';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILIES } from './corpus/index.js';
import type { DeckCase } from './corpus/types.js';
import { localCases } from './harness/job.js';
import { Pool } from './harness/pool.js';
import { markdown } from './harness/report.js';
import type { RenderRow, RunData } from './harness/report.js';
import { renderPass } from './harness/render-pass.js';
import { webWorkerSafety } from './harness/static-check.js';
import { findTool, TOOLS, toolKey } from './harness/tools.js';
import type { JobResult, JobSpec } from './harness/types.js';

const argv = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const has = (name: string): boolean => argv.includes(`--${name}`);
const list = (name: string): string[] | undefined => opt(name)?.split(',').filter(Boolean);

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const OUT = resolve(opt('out') ?? fileURLToPath(new URL('../out', import.meta.url)));
mkdirSync(OUT, { recursive: true });

const families = list('family');
const toolsWanted = list('tool');
const caseIds = list('case');
const limit = Number(opt('limit') ?? 0);
const jobs = Number(opt('jobs') ?? Math.max(1, cpus().length));
const render = has('render');
const renderTools = list('render-tools');
const renderSample = Number(opt('render-sample') ?? 0);
const resume = has('resume');

const matches = (key: string, want: string[] | undefined): boolean =>
  !want || want.some((w) => key === w || key.startsWith(`${w}:`) || key.split(':')[0] === w);

const cases: DeckCase[] = [];
for (const f of [...FAMILIES, { name: 'local', cases: localCases() }]) {
  if (families && !families.includes(f.name)) continue;
  let cs = f.cases.filter((c) => !caseIds || caseIds.includes(c.id));
  if (limit) cs = cs.slice(0, limit);
  cases.push(...cs);
}
const tools = TOOLS.filter((t) => matches(toolKey(t), toolsWanted));
if (!cases.length || !tools.length) {
  console.error(`nothing to run (${cases.length} decks, ${tools.length} tools)`);
  process.exit(1);
}

const huge = (c: DeckCase) => c.tags.includes('huge');
/** Which outputs the render pass looks at. */
const renderPick = (c: DeckCase, key: string, i: number): boolean => {
  if (!render) return false;
  if (renderTools) return matches(key, renderTools);
  if (key.startsWith('makeProfessional:')) return true;
  return renderSample ? i % renderSample === 0 : true;
};

const filesDir = join(OUT, 'files');
const todo: JobSpec[] = [];
let n = 0;
for (const c of cases)
  for (const t of tools) {
    const key = toolKey(t);
    todo.push({ caseId: c.id, tool: key, ...(renderPick(c, key, n++) ? { save: filesDir } : {}) });
  }

const jsonl = join(OUT, 'results.jsonl');
const done = new Set<string>();
const results: JobResult[] = [];
if (resume && existsSync(jsonl))
  for (const line of readFileSync(jsonl, 'utf8').split('\n').filter(Boolean)) {
    const r = JSON.parse(line) as JobResult;
    results.push(r);
    done.add(`${r.caseId}|${r.tool}`);
  }
else writeFileSync(jsonl, '');

const caseOf = new Map(cases.map((c) => [c.id, c]));
const pool = new Pool({
  size: jobs,
  timeoutMs: (j) => findTool(j.tool).timeoutMs ?? (huge(caseOf.get(j.caseId)!) ? 900_000 : 180_000),
  heapMb: 4096,
});

const started = new Date().toISOString();
const t0 = Date.now();
let finished = 0;
const pending = todo.filter((j) => !done.has(`${j.caseId}|${j.tool}`));
console.log(
  `stress: ${cases.length} decks x ${tools.length} tool variants = ${todo.length} jobs (${pending.length} to run), ${jobs} workers`,
);

async function one(j: JobSpec): Promise<void> {
  const c = caseOf.get(j.caseId)!;
  const o = await pool.run(j);
  let r: JobResult;
  if (o.kind === 'result') r = o.result;
  else {
    const repro = `pnpm --filter @slidecraft/stress stress --case ${c.id} --tool ${j.tool}`;
    r = {
      caseId: c.id,
      family: c.family,
      tool: j.tool,
      status: o.kind,
      ms: o.kind === 'timeout' ? o.ms : 0,
      rssMb: 0,
      heapMb: 0,
      slides: 0,
      inBytes: 0,
      failures: [
        {
          caseId: c.id,
          family: c.family,
          tool: j.tool,
          oracle: 'O1',
          severity: o.kind === 'timeout' ? 'P1' : 'P0',
          cause: o.kind === 'timeout' ? 'O1:timeout' : 'O1:crash',
          message:
            o.kind === 'timeout' ? `no answer within ${o.ms} ms (killed)` : o.detail.slice(0, 400),
          repro,
        },
      ],
      observations: [],
    };
  }
  results.push(r);
  appendFileSync(jsonl, `${JSON.stringify(r)}\n`);
  finished++;
  if (finished % 50 === 0 || finished === pending.length) {
    const fails = results.reduce((s, x) => s + x.failures.length, 0);
    console.log(
      `  ${finished}/${pending.length} jobs, ${fails} failures, ${Math.round((Date.now() - t0) / 1000)} s`,
    );
  }
}

// interleave tools so slow decks spread over workers
const queue = [...pending];
await Promise.all(
  Array.from({ length: jobs }, async () => {
    for (;;) {
      const j = queue.shift();
      if (!j) return;
      await one(j);
    }
  }),
);
pool.close();

let renderRows: RenderRow[] | undefined;
const extra = webWorkerSafety(ROOT);
if (render) {
  console.log('render pass ...');
  const rp = await renderPass(results, {
    out: OUT,
    tmp: mkdtempSync(join(tmpdir(), 'stress-lo-')),
    parallel: Math.max(1, Math.min(4, jobs)),
    build: async (id) => caseOf.get(id)!.build(),
    nearIdentical: new Set(TOOLS.filter((t) => t.nearIdentical).map(toolKey)),
    sameSlides: new Set(TOOLS.filter((t) => t.slides === 'same').map(toolKey)),
  });
  renderRows = rp.rows;
  extra.push(...rp.failures);
}

const data: RunData = {
  startedAt: started,
  args: argv,
  results,
  extraFailures: extra,
  observations: [],
  ...(renderRows ? { render: renderRows } : {}),
};
writeFileSync(join(OUT, 'run.json'), JSON.stringify(data));
const md = markdown(data);
writeFileSync(join(OUT, 'report.md'), md);
console.log(`done in ${Math.round((Date.now() - t0) / 1000)} s; ${join(OUT, 'report.md')}`);
console.log(md.split('\n').slice(0, 2).join('\n'));
