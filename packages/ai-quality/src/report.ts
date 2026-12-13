import { failures } from './checks.js';
import type { CallRecord } from './paced.js';
import type { ItemRecord, RunRecord, ToolName } from './runner.js';

export const TOOL_TITLES: Record<ToolName, string> = {
  tighten: 'Tighten text',
  tone: 'Tone',
  titles: 'Better titles',
  translate: 'Translate',
  altText: 'Alt text',
  notes: 'Speaker notes',
  dataToChart: 'Data to chart',
  aiCheck: 'AI check (fix and check tools)',
};

export interface ReportMeta {
  startedAt: string;
  /** Models configured (the gateway's free set). */
  models: Record<string, string>;
  maxCalls: number;
  stopped: string | null;
  commit?: string;
}

/** A table cell: one line, pipes escaped, clipped. */
export function cell(text: string, max = 300): string {
  const t = text.length > max ? `${text.slice(0, max - 1)}…` : text;
  return t.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

const median = (xs: readonly number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

const secs = (ms: number): string => (ms / 1000).toFixed(1);

const problemsOf = (x: ItemRecord): string =>
  x.checks
    .filter((c) => !c.ok)
    .map(
      (c) =>
        `${c.severity === 'fail' ? 'FAIL' : 'warn'} ${c.name}${c.detail ? `: ${c.detail}` : ''}`,
    )
    .join('; ');

/** Items ordered worst first: hard failures, then warnings. */
export function worstItems(
  runs: readonly RunRecord[],
  limit: number,
): Array<{ run: RunRecord; item: ItemRecord }> {
  const all = runs.flatMap((run) => run.items.map((item) => ({ run, item })));
  const score = (x: ItemRecord): number =>
    failures(x.checks, 'fail').length * 10 + failures(x.checks, 'warn').length;
  return all
    .filter((x) => score(x.item) > 0)
    .sort((a, b) => score(b.item) - score(a.item))
    .slice(0, limit);
}

export interface ToolSummary {
  tool: ToolName;
  runs: number;
  byStatus: Record<string, number>;
  changed: number;
  forReview: number;
  itemFails: number;
  itemWarns: number;
  deckFails: number;
  calls: number;
  failedCalls: number;
  inputTokens: number;
  outputTokens: number;
}

export function summarise(runs: readonly RunRecord[]): ToolSummary[] {
  const tools = [...new Set(runs.map((r) => r.tool))];
  return tools.map((tool) => {
    const rs = runs.filter((r) => r.tool === tool);
    const byStatus: Record<string, number> = {};
    for (const r of rs) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    return {
      tool,
      runs: rs.length,
      byStatus,
      changed: rs.reduce((n, r) => n + r.items.length, 0),
      forReview: rs.reduce((n, r) => n + r.unsure.length, 0),
      itemFails: rs.reduce(
        (n, r) => n + r.items.filter((x) => failures(x.checks, 'fail').length).length,
        0,
      ),
      itemWarns: rs.reduce(
        (n, r) =>
          n +
          r.items.filter(
            (x) => !failures(x.checks, 'fail').length && failures(x.checks, 'warn').length,
          ).length,
        0,
      ),
      deckFails: rs.reduce((n, r) => n + failures(r.deckChecks, 'fail').length, 0),
      calls: rs.reduce((n, r) => n + r.calls, 0),
      failedCalls: rs.reduce((n, r) => n + r.failedCalls, 0),
      inputTokens: rs.reduce((n, r) => n + r.inputTokens, 0),
      outputTokens: rs.reduce((n, r) => n + r.outputTokens, 0),
    };
  });
}

const STATUSES = ['ok', 'partial', 'refused', 'noop', 'error', 'skipped'] as const;

/** The summary table alone (also written to the job summary). */
export function summaryTable(runs: readonly RunRecord[]): string {
  const lines = [
    '| Tool | Runs | ok | partial | refused | no-op | error | skipped | AI changes | Changes failing a check | Changes with warnings | Deck check failures | Left for review | Calls (failed) | Tokens in / out |',
    '| --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |',
  ];
  for (const s of summarise(runs))
    lines.push(
      `| ${TOOL_TITLES[s.tool]} | ${s.runs} | ${STATUSES.map((k) => s.byStatus[k] ?? 0).join(' | ')} | ${s.changed} | ${s.itemFails} | ${s.itemWarns} | ${s.deckFails} | ${s.forReview} | ${s.calls} (${s.failedCalls}) | ${s.inputTokens} / ${s.outputTokens} |`,
    );
  return lines.join('\n');
}

/** The whole report, for people to read. */
export function renderReport(
  runs: readonly RunRecord[],
  calls: readonly CallRecord[],
  meta: ReportMeta,
): string {
  const out: string[] = [];
  const ok = calls.filter((c) => c.ok);
  out.push('# AI quality run on free models', '');
  out.push(
    `Started ${meta.startedAt}${meta.commit ? ` at commit ${meta.commit.slice(0, 7)}` : ''}. Free models (gateway beta chain \`openrouter-free\`): ${Object.entries(
      meta.models,
    )
      .map(([k, v]) => `${k} \`${v}\``)
      .join(', ')}.`,
  );
  out.push(
    `${calls.length} AI calls (cap ${meta.maxCalls}), ${calls.length - ok.length} failed; median latency of answered calls ${secs(median(ok.map((c) => c.ms)))} s (slowest ${secs(Math.max(0, ...ok.map((c) => c.ms)))} s).${meta.stopped ? ` Calls stopped early: ${meta.stopped}.` : ''}`,
  );
  const models = [...new Set(ok.flatMap((c) => (c.model ? [c.model] : [])))];
  if (models.length) out.push(`Models that answered: ${models.map((m) => `\`${m}\``).join(', ')}.`);
  out.push(
    '',
    'Translate runs send one or two slides only: on free models a full batch (15 paragraphs) takes longer than the gateway deadline of 50 s and fails, so big decks cannot be translated there in one go.',
    '',
    'Checks are rules, not an AI judge. FAIL = a hard rule broken (numbers, addresses, script, empty, refusal text, file-name alt text, chart numbers not from the table, invalid output, fit regression). warn = worth a human look (names dropped, length, title style).',
    '',
    '## Summary',
    '',
    summaryTable(runs),
    '',
  );

  const failedCalls = calls.filter((c) => !c.ok);
  if (failedCalls.length) {
    out.push(
      '## Failed calls',
      '',
      '| Task | Attempt | Kind | Time s | Error |',
      '| --- | --: | --- | --: | --- |',
    );
    for (const c of failedCalls.slice(0, 40))
      out.push(
        `| ${c.task} | ${c.attempt} | ${c.errorKind ?? ''} | ${secs(c.ms)} | ${cell(c.error ?? '', 240)} |`,
      );
    out.push('');
  }

  for (const tool of [...new Set(runs.map((r) => r.tool))]) {
    const rs = runs.filter((r) => r.tool === tool);
    out.push(`## ${TOOL_TITLES[tool]}`, '');
    out.push(
      '| Deck | Options | Status | Changed | For review | Failing | Calls | Time s | Deck checks |',
      '| --- | --- | --- | --: | --: | --: | --: | --: | --- |',
    );
    for (const r of rs) {
      const deckFails = failures(r.deckChecks, 'fail');
      out.push(
        `| ${r.deck} | ${cell(r.label)} | ${r.status}${r.error ? `: ${cell(r.error, 160)}` : ''} | ${r.items.length} | ${r.unsure.length} | ${r.items.filter((x) => failures(x.checks, 'fail').length).length} | ${r.calls} | ${secs(r.ms)} | ${deckFails.length ? cell(deckFails.map((c) => `${c.name}: ${c.detail ?? ''}`).join('; '), 240) : 'all passed'} |`,
      );
    }
    out.push('');
    const ai = rs.filter((r) => r.aiCheck);
    if (ai.length) {
      out.push(
        '| Deck | Tool | AI used | AI decided | Rules default | apply / keep | Fixed with AI | Fixed rules-only |',
        '| --- | --- | --- | --: | --: | --- | --: | --: |',
      );
      for (const r of ai) {
        const a = r.aiCheck!;
        out.push(
          `| ${r.deck} | ${cell(r.label)} | ${a.failed ? 'failed' : a.used ? 'yes' : 'no call needed'} | ${a.decisions.ai} | ${a.decisions.default} | ${a.decisions.apply} / ${a.decisions.keep} | ${a.fixedWithAi} | ${a.fixedRulesOnly} |`,
        );
      }
      out.push('');
    }
    const reasons = new Map<string, { n: number; detail: string; text: string }>();
    for (const r of rs)
      for (const u of r.unsure) {
        const x = reasons.get(u.reason) ?? { n: 0, detail: u.detail, text: u.text };
        x.n++;
        reasons.set(u.reason, x);
      }
    if (reasons.size) {
      out.push('Left for review (the tool refused the AI answer or did not ask), by reason:', '');
      out.push('| Reason | Count | Example detail | Example text |', '| --- | --: | --- | --- |');
      for (const [reason, x] of [...reasons].sort((a, b) => b[1].n - a[1].n))
        out.push(`| ${reason} | ${x.n} | ${cell(x.detail, 200)} | ${cell(x.text, 120)} |`);
      out.push('');
    }
    const worst = worstItems(rs, 10);
    if (worst.length) {
      out.push(
        'Worst examples:',
        '',
        '| Deck / item | Before | After | Problems |',
        '| --- | --- | --- | --- |',
      );
      for (const { run, item } of worst)
        out.push(
          `| ${run.deck} s${item.slide} ${cell(item.id, 40)} | ${cell(item.before)} | ${cell(item.after)} | ${cell(problemsOf(item), 300)} |`,
        );
      out.push('');
    }
    const good = rs.flatMap((r) =>
      r.items.filter((x) => x.checks.every((c) => c.ok)).map((item) => ({ run: r, item })),
    );
    if (good.length) {
      out.push(
        'Sample of changes that passed every check (for a human read):',
        '',
        '| Deck / item | Before | After |',
        '| --- | --- | --- |',
      );
      // spread over runs: first item of each run, then the next ones
      const picked: typeof good = [];
      for (let i = 0; picked.length < 8 && i < 10; i++)
        for (const r of rs) {
          const list = good.filter((g) => g.run === r);
          if (list[i] && picked.length < 8) picked.push(list[i]!);
        }
      for (const { run, item } of picked)
        out.push(`| ${run.deck} s${item.slide} | ${cell(item.before)} | ${cell(item.after)} |`);
      out.push('');
    }
  }
  return out.join('\n');
}
