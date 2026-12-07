'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { FindMatch, FindQuery, FindScope, FixReport } from '@slidecraft/tools';
import { DropZone } from '@/components/DropZone';
import { useWindowFileDrop } from '@/lib/use-window-file-drop';
import { checkDeck, plural } from '../file-tools/messages';
import type { Problem } from '../file-tools/messages';
import type { InFile } from '../file-tools/protocol';
import { problemOf, useStepFocus, useToolClient } from '../file-tools/SingleFileTool';
import type { Download } from '../file-tools/SingleFileTool';
import {
  Actions,
  btnPrimary,
  btnSecondary,
  btnSmall,
  Busy,
  Card,
  Checkbox,
  DoneCard,
  ErrorView,
  FileLine,
  StepHeading,
} from '../file-tools/ui';
import { deckFacts } from './common';
import { runFind } from './find-client';
import { ReportGroups } from './report';

export interface FindForm {
  text: string;
  replacement: string;
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
  scopes: Record<FindScope, boolean>;
}

export const FIND_DEFAULTS: FindForm = {
  text: '',
  replacement: '',
  matchCase: false,
  wholeWord: false,
  regex: false,
  scopes: { slides: true, tables: true, notes: true, chartTitles: true, altText: true },
};

const SCOPE_LABELS: Record<FindScope, string> = {
  slides: 'Slides',
  tables: 'Tables',
  notes: 'Speaker notes',
  chartTitles: 'Chart titles',
  altText: 'Alt text',
};

export const queryOf = (f: FindForm): FindQuery => ({
  text: f.text,
  matchCase: f.matchCase,
  wholeWord: f.wholeWord,
  regex: f.regex,
  scopes: { ...f.scopes },
});

type State =
  | { step: 'idle' }
  | { step: 'reading'; name: string }
  | { step: 'form'; problem: Problem | null }
  | { step: 'searching' }
  | { step: 'preview'; matches: FindMatch[]; truncated: boolean; selected: Set<string> }
  | { step: 'replacing' }
  | { step: 'result'; report: FixReport; replaced: number; download: Download | null }
  | { step: 'error'; problem: Problem };

const PROTECTED = {
  number: 'Part of a number - never changed',
  url: 'Part of a web address - never changed',
};

function MatchRow({
  m,
  checked,
  onChange,
}: {
  m: FindMatch;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <li className="flex items-start gap-3 py-2" data-testid="match">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={m.protected !== null}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 shrink-0 accent-brand"
      />
      <label htmlFor={id} className="min-w-0 flex-1 text-sm">
        <span className="text-muted">
          Slide {m.slide} · {SCOPE_LABELS[m.scope]}
        </span>
        <span className="block break-words text-ink">
          {m.before && <span className="text-muted">…{m.before}</span>}
          <mark className="rounded-sm bg-brand-soft px-0.5 text-ink">{m.text}</mark>
          {m.after && <span className="text-muted">{m.after}…</span>}
        </span>
        {m.protected && <span className="block text-muted">{PROTECTED[m.protected]}</span>}
      </label>
    </li>
  );
}

export function FindReplaceTool() {
  const [state, setState] = useState<State>({ step: 'idle' });
  const [file, setFile] = useState<{ in: InFile; size: number } | null>(null);
  const [form, setForm] = useState<FindForm>(FIND_DEFAULTS);
  const { urlFor, release } = useToolClient();
  const root = useStepFocus(state.step);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const textId = useId();
  const replId = useId();

  const choose = useCallback(
    async (f: File) => {
      release();
      const problem = checkDeck(f);
      if (problem) return setState({ step: 'error', problem });
      setState({ step: 'reading', name: f.name });
      const bytes = new Uint8Array(await f.arrayBuffer());
      setFile({ in: { name: f.name, bytes }, size: f.size });
      setState({ step: 'form', problem: null });
    },
    [release],
  );

  const busy = ['reading', 'searching', 'replacing'].includes(state.step);
  useWindowFileDrop(busy ? null : (f) => void choose(f));

  const search = async () => {
    if (!file) return;
    setState({ step: 'searching' });
    try {
      const r = await runFind({ type: 'find', bytes: file.in.bytes, query: queryOf(form) });
      if (!mounted.current || r.type !== 'found') return;
      const selected = new Set(r.matches.filter((m) => m.protected === null).map((m) => m.id));
      setState({ step: 'preview', matches: r.matches, truncated: r.truncated, selected });
    } catch (e) {
      if (mounted.current) setState({ step: 'form', problem: problemOf(e) });
    }
  };

  const replace = async (ids: string[]) => {
    if (!file) return;
    setState({ step: 'replacing' });
    try {
      const r = await runFind({
        type: 'replace',
        file: file.in,
        query: queryOf(form),
        ids,
        replacement: form.replacement,
      });
      if (!mounted.current || r.type !== 'replaced') return;
      setState({
        step: 'result',
        report: r.report,
        replaced: r.replaced,
        download: urlFor(r.download),
      });
    } catch (e) {
      if (mounted.current) setState({ step: 'error', problem: problemOf(e) });
    }
  };

  const reset = () => {
    release();
    setFile(null);
    setState({ step: 'idle' });
  };

  const status =
    state.step === 'searching'
      ? 'Searching…'
      : state.step === 'preview'
        ? `${plural(state.matches.length, 'match', 'matches')} found.`
        : state.step === 'result'
          ? 'Replaced. Your file is ready to download.'
          : state.step === 'error'
            ? state.problem.title
            : '';

  return (
    <div ref={root} data-testid="find-replace-tool" data-step={state.step}>
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
      {state.step === 'idle' && (
        <>
          <DropZone onFile={(f) => void choose(f)} />
          <p className="mt-2 text-sm text-muted">
            Your file never leaves your device - it is searched right here in your browser.
          </p>
        </>
      )}
      {state.step === 'reading' && <Busy label="Reading your file…" name={state.name} />}
      {state.step === 'searching' && <Busy label="Searching…" name={file?.in.name ?? ''} />}
      {state.step === 'replacing' && <Busy label="Replacing…" name={file?.in.name ?? ''} />}
      {state.step === 'form' && file && (
        <Card>
          <FileLine name={file.in.name} facts={deckFacts(file, null)} />
          <StepHeading className="mt-3 text-lg font-semibold text-ink">
            Find and replace
          </StepHeading>
          <form
            className="mt-4 flex flex-col gap-4"
            data-testid="find-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (form.text) void search();
            }}
          >
            <div className="flex flex-col gap-1">
              <label htmlFor={textId} className="font-medium text-ink">
                Find
              </label>
              <input
                id={textId}
                type="search"
                value={form.text}
                onChange={(e) => setForm({ ...form, text: e.target.value })}
                className="rounded-md border border-line bg-surface px-2 py-1.5 text-ink"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={replId} className="font-medium text-ink">
                Replace with
              </label>
              <input
                id={replId}
                type="text"
                value={form.replacement}
                onChange={(e) => setForm({ ...form, replacement: e.target.value })}
                className="rounded-md border border-line bg-surface px-2 py-1.5 text-ink"
                autoComplete="off"
              />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:gap-6">
              <Checkbox
                label="Match case"
                checked={form.matchCase}
                onChange={(matchCase) => setForm({ ...form, matchCase })}
              />
              <Checkbox
                label="Whole words"
                checked={form.wholeWord}
                onChange={(wholeWord) => setForm({ ...form, wholeWord })}
              />
              <Checkbox
                label="Regular expression"
                checked={form.regex}
                onChange={(regex) => setForm({ ...form, regex })}
              />
            </div>
            <fieldset>
              <legend className="text-sm font-medium text-ink">Look in</legend>
              <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
                {(Object.keys(SCOPE_LABELS) as FindScope[]).map((s) => (
                  <Checkbox
                    key={s}
                    label={SCOPE_LABELS[s]}
                    checked={form.scopes[s]}
                    onChange={(v) => setForm({ ...form, scopes: { ...form.scopes, [s]: v } })}
                  />
                ))}
              </div>
            </fieldset>
            {state.problem && (
              <div
                className="rounded-md border border-danger bg-danger-soft p-3 text-sm"
                role="alert"
                data-testid="find-problem"
              >
                <p className="font-semibold text-ink">{state.problem.title}</p>
                <p className="mt-0.5 text-ink">{state.problem.detail}</p>
              </div>
            )}
            <p className="text-sm text-muted">
              Numbers and web addresses are never changed unless your search covers all of them.
              Replacements keep the formatting of the text they replace.
            </p>
            <Actions>
              <button type="submit" className={btnPrimary} disabled={!form.text}>
                Find matches
              </button>
              <button type="button" onClick={reset} className={btnSecondary}>
                Choose another file
              </button>
            </Actions>
          </form>
        </Card>
      )}
      {state.step === 'preview' && (
        <Card>
          <StepHeading className="text-lg font-semibold text-ink" testId="preview-title">
            {state.matches.length === 0
              ? 'No matches'
              : `${plural(state.matches.length, 'match', 'matches')}${state.truncated ? ' (first 5,000)' : ''}`}
          </StepHeading>
          {state.matches.length > 0 && (
            <>
              <p className="mt-1 text-sm text-muted">
                “{form.text}” → “{form.replacement}”. Untick any you want to keep.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  className={btnSmall}
                  onClick={() =>
                    setState({
                      ...state,
                      selected: new Set(
                        state.matches.filter((m) => m.protected === null).map((m) => m.id),
                      ),
                    })
                  }
                >
                  Select all
                </button>
                <button
                  type="button"
                  className={btnSmall}
                  onClick={() => setState({ ...state, selected: new Set() })}
                >
                  Select none
                </button>
              </div>
              <ul
                className="mt-3 max-h-[28rem] divide-y divide-line overflow-y-auto border-y border-line"
                data-testid="match-list"
              >
                {state.matches.map((m) => (
                  <MatchRow
                    key={m.id}
                    m={m}
                    checked={state.selected.has(m.id)}
                    onChange={(v) => {
                      const selected = new Set(state.selected);
                      if (v) selected.add(m.id);
                      else selected.delete(m.id);
                      setState({ ...state, selected });
                    }}
                  />
                ))}
              </ul>
            </>
          )}
          <Actions>
            {state.matches.length > 0 && (
              <button
                type="button"
                className={btnPrimary}
                disabled={state.selected.size === 0}
                onClick={() => void replace([...state.selected])}
              >
                Replace {plural(state.selected.size, 'match', 'matches')}
              </button>
            )}
            <button
              type="button"
              className={btnSecondary}
              onClick={() => setState({ step: 'form', problem: null })}
            >
              Change search
            </button>
          </Actions>
        </Card>
      )}
      {state.step === 'result' && (
        <div className="flex flex-col gap-4">
          <DoneCard
            title={`Replaced ${plural(state.replaced, 'match', 'matches')}`}
            download={state.download}
            label="Download edited deck"
            onReset={reset}
            resetLabel="Edit another file"
          >
            Your original file is unchanged.
          </DoneCard>
          <ReportGroups report={state.report} />
        </div>
      )}
      {state.step === 'error' && <ErrorView problem={state.problem} onReset={reset} />}
    </div>
  );
}
