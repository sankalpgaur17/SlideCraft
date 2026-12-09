import type { Failure, JobResult, Observation, Severity } from './types.js';

export interface RunData {
  startedAt: string;
  args: string[];
  results: JobResult[];
  extraFailures: Failure[];
  observations: Observation[];
  render?: RenderRow[];
}

export interface RenderRow {
  caseId: string;
  family: string;
  tool: string;
  origPages: number | null;
  outPages: number | null;
  origOverlaps: number;
  outOverlaps: number;
  origOffPage: number;
  outOffPage: number;
  /** Mean pixel difference over pages (0..1), when rasterised. */
  pixelDiff: number | null;
  score: number;
}

const SEV: Severity[] = ['P0', 'P1', 'P2'];

export function allFailures(d: RunData): Failure[] {
  return [...d.results.flatMap((r) => r.failures), ...d.extraFailures];
}

const pct = (xs: number[], p: number): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
};

const row = (cells: Array<string | number>): string => `| ${cells.join(' | ')} |`;

/** Groups failures by tool (without variant) + cause. */
export function groups(fs: Failure[]): Array<{ key: string; sev: Severity; items: Failure[] }> {
  const by = new Map<string, Failure[]>();
  for (const f of fs) {
    const key = `${f.tool.split(':')[0]} ${f.cause}`;
    by.set(key, [...(by.get(key) ?? []), f]);
  }
  return [...by.entries()]
    .map(([key, items]) => ({
      key,
      items,
      sev: SEV.find((s) => items.some((i) => i.severity === s)) ?? 'P2',
    }))
    .sort((a, b) => SEV.indexOf(a.sev) - SEV.indexOf(b.sev) || b.items.length - a.items.length);
}

export function markdown(d: RunData): string {
  const fs = allFailures(d);
  const out: string[] = [];
  const tools = [...new Set(d.results.map((r) => r.tool))].sort();
  const fams = [...new Set(d.results.map((r) => r.family))].sort();
  const cases = new Set(d.results.map((r) => r.caseId));
  out.push(`Run started ${d.startedAt}; args \`${d.args.join(' ') || '(all)'}\`.`);
  out.push(
    `${cases.size} decks, ${tools.length} tool variants, ${d.results.length} jobs; failures: ${SEV.map((s) => `${s} ${fs.filter((f) => f.severity === s).length}`).join(', ')}.`,
  );
  out.push('', '### Totals per tool', '');
  out.push(row(['Tool', 'Jobs', 'OK', 'Refused', 'Error', 'Timeout/crash', 'P0', 'P1', 'P2']));
  out.push(row(Array(9).fill('---')));
  for (const t of tools) {
    const rs = d.results.filter((r) => r.tool === t);
    const tf = fs.filter((f) => f.tool === t);
    out.push(
      row([
        t,
        rs.length,
        rs.filter((r) => r.status === 'ok').length,
        rs.filter((r) => r.status === 'refused').length,
        rs.filter((r) => r.status === 'error').length,
        rs.filter((r) => r.status === 'timeout' || r.status === 'crash').length,
        ...SEV.map((s) => tf.filter((f) => f.severity === s).length),
      ]),
    );
  }
  out.push('', '### Totals per family', '');
  out.push(row(['Family', 'Decks', 'Jobs', 'P0', 'P1', 'P2']));
  out.push(row(Array(6).fill('---')));
  for (const fam of fams) {
    const rs = d.results.filter((r) => r.family === fam);
    const ff = fs.filter((f) => f.family === fam);
    out.push(
      row([
        fam,
        new Set(rs.map((r) => r.caseId)).size,
        rs.length,
        ...SEV.map((s) => ff.filter((f) => f.severity === s).length),
      ]),
    );
  }
  out.push('', '### Failures grouped by tool and cause', '');
  for (const g of groups(fs)) {
    const decks = new Set(g.items.map((i) => i.caseId));
    const ex = g.items[0]!;
    out.push(
      `- **${g.sev} ${g.key}**: ${g.items.length} failures on ${decks.size} decks (${[...decks].slice(0, 5).join(', ')}${decks.size > 5 ? ' ...' : ''}). Example (${ex.caseId}, ${ex.tool}): ${ex.message.replace(/\|/g, '/').slice(0, 300)}. Repro: \`${ex.repro}\``,
    );
  }
  out.push('', '### Performance (first run, ms)', '');
  out.push(row(['Tool', 'Median', 'p95', 'Max', 'Max deck (slides)', 'Peak RSS MB']));
  out.push(row(Array(6).fill('---')));
  for (const t of tools) {
    const rs = d.results.filter(
      (r) => r.tool === t && r.status !== 'timeout' && r.status !== 'crash',
    );
    if (!rs.length) continue;
    const ms = rs.map((r) => r.ms);
    const worst = rs.reduce((a, b) => (b.ms > a.ms ? b : a));
    out.push(
      row([
        t,
        Math.round(pct(ms, 50)),
        Math.round(pct(ms, 95)),
        Math.round(worst.ms),
        `${worst.caseId} (${worst.slides})`,
        Math.max(...rs.map((r) => r.rssMb)),
      ]),
    );
  }
  if (d.render?.length) {
    out.push('', '### Render oracle (LibreOffice), worst 25 by score', '');
    out.push(
      row([
        'Deck',
        'Tool',
        'Pages in/out',
        'Overlaps in/out',
        'Off-page in/out',
        'Pixel diff',
        'Score',
      ]),
    );
    out.push(row(Array(7).fill('---')));
    for (const r of [...d.render].sort((a, b) => b.score - a.score).slice(0, 25))
      out.push(
        row([
          r.caseId,
          r.tool,
          `${r.origPages}/${r.outPages}`,
          `${r.origOverlaps}/${r.outOverlaps}`,
          `${r.origOffPage}/${r.outOffPage}`,
          r.pixelDiff === null ? '-' : r.pixelDiff.toFixed(3),
          r.score.toFixed(1),
        ]),
      );
  }
  const obs = new Map<string, Observation[]>();
  for (const o of [...d.observations, ...d.results.flatMap((r) => r.observations)]) {
    const k = `${o.tool.split(':')[0]}: ${o.note.replace(/\d+/g, 'N').slice(0, 80)}`;
    obs.set(k, [...(obs.get(k) ?? []), o]);
  }
  if (obs.size) {
    out.push('', '### Observations (not failures)', '');
    for (const [k, v] of [...obs.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 40))
      out.push(`- ${k} (${v.length}x, e.g. ${v[0]!.caseId})`);
  }
  return out.join('\n');
}
