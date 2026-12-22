'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { isCautious, SPELL_RULES } from '@slidecraft/tools';
import type {
  EnglishVariant,
  FixItem,
  SpellingResult,
  SpellItem,
  SpellRule,
} from '@slidecraft/tools';
import { DropZone } from '@/components/DropZone';
import { AiCheckResult } from '../ai-check/AiCheck';
import type { AiCheckOutcome } from '../ai-check/engine';
import { aiItemNote } from '../ai-check/messages';
import { carryAi } from '../ai-check/spelling';
import { useAiCheck } from '../ai-check/state';
import { useWindowFileDrop } from '@/lib/use-window-file-drop';
import { checkDeck, plural } from '../file-tools/messages';
import type { Problem } from '../file-tools/messages';
import type { InFile, SpellingChoices } from '../file-tools/protocol';
import { problemOf, useStepFocus, useToolClient } from '../file-tools/SingleFileTool';
import type { Download } from '../file-tools/SingleFileTool';
import { btnSmall, Busy, Checkbox, DoneCard, ErrorView, Group, Lines } from '../file-tools/ui';
import { OptionsCard, SelectField } from '../fix-tools/common';
import { itemLines } from '../fix-tools/report';
import { IssueLine } from './common';

export const SPELLING_DEFAULTS: SpellingChoices = { variant: 'en-IN', dictionary: true };

export const VARIANTS: readonly { value: EnglishVariant; label: string; hint: string }[] = [
  {
    value: 'en-IN',
    label: 'Indian English',
    hint: 'Checked with the British English dictionary (colour, organise).',
  },
  { value: 'en-GB', label: 'British English', hint: 'colour, organise, centre' },
  { value: 'en-US', label: 'American English', hint: 'color, organize, center' },
];

/** Items by rule, in the order of `SPELL_RULES`. */
export function itemsByRule(items: readonly SpellItem[]): Array<[SpellRule, SpellItem[]]> {
  const by = new Map<SpellRule, SpellItem[]>();
  for (const i of items) by.set(i.rule, [...(by.get(i.rule) ?? []), i]);
  return (Object.keys(SPELL_RULES) as SpellRule[])
    .filter((r) => by.has(r))
    .map((r) => [r, by.get(r)!]);
}

/** Button text for one suggestion. */
export const applyLabel = (item: SpellItem, label: string): string =>
  item.rule === 'double-space'
    ? item.occurrences > 1
      ? `Make all ${item.occurrences} one space`
      : 'Make it one space'
    : item.occurrences > 1
      ? `Change all ${item.occurrences} to “${label}”`
      : `Change to “${label}”`;

interface Checked {
  file: InFile;
  result: SpellingResult;
  dictionary: 'en-US' | 'en-GB' | null;
  note: string | null;
  /** How the AI check of the first check went (absent: it was off). */
  aiCheck?: AiCheckOutcome;
}

type State =
  | { step: 'idle' }
  | { step: 'reading'; name: string }
  | { step: 'ready'; file: InFile; size: number }
  | { step: 'running'; name: string; label: string }
  | {
      step: 'result';
      checked: Checked;
      applied: FixItem[];
      download: Download | null;
      applying: string | null;
      problem: Problem | null;
    }
  | { step: 'error'; problem: Problem };

function ItemActions({
  item,
  disabled,
  onApply,
}: {
  item: SpellItem;
  disabled: boolean;
  onApply: (replacement: string) => void;
}) {
  if (!item.fix || item.suggestions.length === 0)
    return item.rule === 'spelling' ? null : (
      <span className="shrink-0 text-sm text-muted">Change it by hand if you want</span>
    );
  return (
    <span className="flex shrink-0 flex-wrap gap-2">
      {item.suggestions.map((s) => (
        <button
          key={s.label}
          type="button"
          className={btnSmall}
          disabled={disabled}
          data-testid="apply"
          aria-label={`${applyLabel(item, s.label)} (for “${item.text}”, slide ${item.slide})`}
          onClick={() => onApply(s.replacement)}
        >
          {applyLabel(item, s.label)}
        </button>
      ))}
    </span>
  );
}

export function SpellingTool() {
  const [state, setState] = useState<State>({ step: 'idle' });
  const [options, setOptions] = useState<SpellingChoices>(SPELLING_DEFAULTS);
  const { run, urlFor, release } = useToolClient();
  const ai = useAiCheck();
  const root = useStepFocus(state.step);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const check = useCallback(
    async (
      file: InFile,
      choices: SpellingChoices,
      gateway: ReturnType<typeof useAiCheck>['gateway'],
    ): Promise<Checked> => {
      const r = await run({
        tool: 'spelling',
        file,
        options: choices,
        ...(gateway ? { gateway } : {}),
      });
      if (r.summary.tool !== 'spelling') throw new Error('unexpected reply');
      return {
        file,
        result: r.summary.result,
        dictionary: r.summary.dictionary,
        note: r.summary.dictionaryNote ?? null,
        ...(r.aiCheck ? { aiCheck: r.aiCheck } : {}),
      };
    },
    [run],
  );

  const choose = useCallback(
    async (f: File) => {
      release();
      const problem = checkDeck(f);
      if (problem) return setState({ step: 'error', problem });
      setState({ step: 'reading', name: f.name });
      const bytes = new Uint8Array(await f.arrayBuffer());
      setState({ step: 'ready', file: { name: f.name, bytes }, size: f.size });
    },
    [release],
  );

  const start = async (file: InFile) => {
    setState({
      step: 'running',
      name: file.name,
      label: options.dictionary ? 'Loading the dictionary and checking…' : 'Checking…',
    });
    try {
      const checked = await check(file, options, ai.gateway);
      if (!mounted.current) return;
      setState({
        step: 'result',
        checked,
        applied: [],
        download: null,
        applying: null,
        problem: null,
      });
    } catch (e) {
      if (mounted.current) setState({ step: 'error', problem: problemOf(e) });
    }
  };

  const apply = async (item: SpellItem, replacement: string) => {
    if (state.step !== 'result' || !item.fix) return;
    const prev = state;
    setState({ ...prev, applying: item.id, problem: null });
    try {
      const r = await run({
        tool: 'spellFix',
        file: prev.checked.file,
        fix: item.fix,
        replacement,
      });
      if (r.summary.tool !== 'spellFix' || !r.download) throw new Error('unexpected reply');
      const next: InFile = { name: prev.checked.file.name, bytes: r.download.bytes };
      // re-checked by the rules only; the AI's views of the items still there are kept
      const again = await check(next, options, null);
      const checked: Checked = {
        ...again,
        result: carryAi(prev.checked.result, again.result),
        ...(prev.checked.aiCheck ? { aiCheck: prev.checked.aiCheck } : {}),
      };
      if (!mounted.current) return;
      release();
      setState({
        step: 'result',
        checked,
        applied: [...prev.applied, ...r.summary.report.fixed],
        download: urlFor(r.download),
        applying: null,
        problem: null,
      });
    } catch (e) {
      if (mounted.current) setState({ ...prev, applying: null, problem: problemOf(e) });
    }
  };

  // one click: only the unambiguous fixes (extra spaces, repeated words, mixed spellings, clear typos)
  const applyAll = async () => {
    if (state.step !== 'result') return;
    const prev = state;
    setState({ ...prev, applying: 'all', problem: null });
    try {
      const r = await run({
        tool: 'spellAll',
        file: prev.checked.file,
        options,
      });
      if (r.summary.tool !== 'spellAll') throw new Error('unexpected reply');
      if (!r.download) {
        if (mounted.current)
          setState({
            ...prev,
            applying: null,
            problem: {
              title: 'Nothing changed',
              detail: 'Nothing was safe to fix without asking.',
            },
          });
        return;
      }
      const next: InFile = { name: prev.checked.file.name, bytes: r.download.bytes };
      const again = await check(next, options, null);
      const checked: Checked = {
        ...again,
        result: carryAi(prev.checked.result, again.result),
        ...(prev.checked.aiCheck ? { aiCheck: prev.checked.aiCheck } : {}),
      };
      if (!mounted.current) return;
      release();
      setState({
        step: 'result',
        checked,
        applied: [...prev.applied, ...r.summary.report.fixed],
        download: urlFor(r.download),
        applying: null,
        problem: null,
      });
    } catch (e) {
      if (mounted.current) setState({ ...prev, applying: null, problem: problemOf(e) });
    }
  };

  const reset = () => {
    release();
    setState({ step: 'idle' });
  };

  const busy = state.step === 'reading' || state.step === 'running';
  useWindowFileDrop(busy ? null : (f) => void choose(f));

  const status =
    state.step === 'running'
      ? state.label
      : state.step === 'ready'
        ? 'File ready. Choose your options.'
        : state.step === 'result'
          ? state.applying
            ? 'Applying the change…'
            : `Check finished: ${plural(state.checked.result.items.length, 'item')} to look at.`
          : state.step === 'error'
            ? state.problem.title
            : '';

  return (
    <div ref={root} data-testid="spelling-tool" data-step={state.step}>
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
      {state.step === 'idle' && (
        <>
          <DropZone onFile={(f) => void choose(f)} />
          <p className="mt-2 text-sm text-muted">
            Your file never leaves your device - it is checked right here in your browser. The
            dictionary is loaded from this site.
          </p>
        </>
      )}
      {state.step === 'reading' && <Busy label="Reading your file…" name={state.name} />}
      {state.step === 'running' && <Busy label={state.label} name={state.name} />}
      {state.step === 'ready' && (
        <OptionsCard
          file={{ name: state.file.name, size: state.size }}
          info={null}
          heading="Find typos and mixed spellings"
          startLabel="Check spelling"
          start={() => void start(state.file)}
          reset={reset}
          testId="spelling-options"
          ai={ai}
          inputs={
            <SelectField
              label="English"
              value={options.variant}
              onChange={(variant) => setOptions({ ...options, variant: variant as EnglishVariant })}
              options={VARIANTS}
              testId="english-variant"
            />
          }
        >
          <Checkbox
            label="Check spelling with a dictionary"
            hint="Off: only consistency - mixed spellings, capitals, number and date formats, punctuation, double spaces and repeated words."
            checked={options.dictionary}
            onChange={(dictionary) => setOptions({ ...options, dictionary })}
          />
        </OptionsCard>
      )}
      {state.step === 'result' && (
        <SpellingResultView
          state={state}
          onApply={(item, replacement) => void apply(item, replacement)}
          onApplyAll={() => void applyAll()}
          reset={reset}
        />
      )}
      {state.step === 'error' && <ErrorView problem={state.problem} onReset={reset} />}
    </div>
  );
}

function SpellingResultView({
  state,
  onApply,
  onApplyAll,
  reset,
}: {
  state: Extract<State, { step: 'result' }>;
  onApply: (item: SpellItem, replacement: string) => void;
  onApplyAll: () => void;
  reset: () => void;
}) {
  const { result, dictionary, note } = state.checked;
  const groups = itemsByRule(result.items);
  const n = result.items.length;
  const cautious = result.items.filter((i) => isCautious(i)).length;
  return (
    <div className="flex flex-col gap-4">
      <DoneCard
        title={n === 0 ? 'No problems found' : `${plural(n, 'thing')} to check`}
        download={state.download}
        label="Download corrected deck"
        onReset={reset}
        resetLabel="Check another file"
        details={
          <>
            {state.applied.length > 0 && (
              <Group title="Fixed" count={state.applied.length} open testId="group-fixed">
                <Lines items={itemLines(state.applied)} empty="" />
              </Group>
            )}
            <AiCheckResult outcome={state.checked.aiCheck} report={result.ai} />
            {state.applied.length === 0 && !state.checked.aiCheck && (
              <p className="text-sm text-muted">Nothing changed yet.</p>
            )}
          </>
        }
      >
        {state.applied.length > 0
          ? `${plural(state.applied.length, 'change')} made. `
          : n > 0
            ? 'Press a suggestion to fix it; nothing changes until you do. '
            : ''}
        {dictionary
          ? `Spelling checked with the ${dictionary === 'en-US' ? 'American' : 'British'} English dictionary.`
          : note
            ? note
            : 'Spelling was not checked with a dictionary.'}
        {result.truncated ? ' Only the first 150 unknown words are listed.' : ''}
      </DoneCard>
      {cautious > 0 && (
        <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm">
            {cautious === 1 ? '1 fix is' : `${cautious} fixes are`} safe to apply together: extra
            spaces, repeated words, mixed spellings and clear typos. The rest stays listed.
          </p>
          <button
            type="button"
            className="btn-primary"
            disabled={state.applying !== null}
            data-testid="apply-cautious"
            onClick={onApplyAll}
          >
            Apply the safe fixes
          </button>
        </div>
      )}
      {state.problem && (
        <p className="text-sm text-danger" role="alert">
          {state.problem.title}
        </p>
      )}
      {groups.map(([rule, list], i) => (
        <Group
          key={rule}
          title={SPELL_RULES[rule].title}
          count={list.length}
          open={n <= 20 || i < 2}
          testId={`rule-${rule}`}
        >
          <ul className="divide-y divide-line">
            {list.map((item) => (
              <IssueLine
                key={item.id}
                slide={item.slide}
                text={item.text}
                detail={`${item.detail}${aiItemNote(item.ai)}`}
                testId="spell-item"
                fix={
                  <ItemActions
                    item={item}
                    disabled={state.applying !== null}
                    onApply={(r) => onApply(item, r)}
                  />
                }
              />
            ))}
          </ul>
        </Group>
      ))}
    </div>
  );
}
