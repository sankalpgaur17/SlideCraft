'use client';

import { useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { MERGE_MAX_FILES, MERGE_MIN_FILES } from '@slidecraft/tools';
import type { MergeNoteCode } from '@slidecraft/tools';
import { ACCEPT, DropZone } from '@/components/DropZone';
import { useWindowFileDrop } from '@/lib/use-window-file-drop';
import { checkDeck, formatSize, plural } from './messages';
import type { Problem } from './messages';
import type { ToolResult } from './protocol';
import { problemOf, useStepFocus, useToolClient } from './SingleFileTool';
import type { Download } from './SingleFileTool';
import type { Progress } from './client';
import {
  btnPrimary,
  btnQuiet,
  btnSecondary,
  btnSmall,
  Busy,
  Card,
  DoneCard,
  ErrorView,
  Group,
  Lines,
  StepHeading,
} from './ui';

interface Item {
  id: number;
  file: File;
}

type State =
  | { step: 'pick' }
  | { step: 'running'; progress: Progress | null }
  | { step: 'result'; result: ToolResult; download: Download | null }
  | { step: 'error'; problem: Problem };

const NOTES: Record<MergeNoteCode, string> = {
  MACROS_REMOVED: 'macros and ActiveX controls removed (the merged deck is a .pptx)',
  ACTIVEX_REMOVED: 'ActiveX controls removed (they can run code)',
  SLIDE_SIZE_DIFFERS:
    'different slide size - its slides keep their layout on the first deck’s size',
  CUSTOM_SHOWS_DROPPED: 'custom shows not copied',
  EMBEDDED_FONTS_DROPPED: 'embedded fonts not copied',
  TEXT_DEFAULTS_DIFFER:
    'different default text settings - some text boxes may look slightly different',
  DANGLING_RELATIONSHIP: 'broken internal links kept as they were',
  NO_SLIDES: 'no slides',
};

let nextId = 1;

export function MergeTool() {
  const [items, setItems] = useState<Item[]>([]);
  const [state, setState] = useState<State>({ step: 'pick' });
  const [rejected, setRejected] = useState<string[]>([]);
  const [announce, setAnnounce] = useState('');
  const [dragging, setDragging] = useState<number | null>(null);
  const [focusAfter, setFocusAfter] = useState<string | null>(null);
  const more = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const { run, urlFor, release } = useToolClient();
  const root = useStepFocus(state.step === 'pick' && items.length > 0 ? 'list' : state.step);

  useEffect(() => {
    if (!focusAfter) return;
    const [id, which] = focusAfter.split(':');
    const q = (k: string) =>
      list.current?.querySelector<HTMLButtonElement>(`[data-focus-key="${id}:${k}"]`);
    const other = which === 'up' ? 'down' : 'up';
    [q(which!), q(other), q('remove')].find((b) => b && !b.disabled)?.focus();
    setFocusAfter(null);
  }, [focusAfter, items]);

  const add = (files: File[]) => {
    const bad: string[] = [];
    const ok: Item[] = [];
    for (const f of files) {
      const p = checkDeck(f);
      if (p) bad.push(`${f.name}: ${p.title}`);
      else ok.push({ id: nextId++, file: f });
    }
    const room = Math.max(0, MERGE_MAX_FILES - items.length);
    if (ok.length > room)
      bad.push(
        `Only ${MERGE_MAX_FILES} files can be merged at a time - ${plural(ok.length - room, 'file')} not added.`,
      );
    setRejected(bad);
    setItems([...items, ...ok.slice(0, room)]);
    if (ok.length) setAnnounce(`${plural(ok.length, 'file')} added.`);
  };

  const move = (from: number, to: number, focus?: string) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it!);
    setItems(next);
    setAnnounce(`${it!.file.name} moved to position ${to + 1} of ${next.length}.`);
    if (focus) setFocusAfter(`${it!.id}:${focus}`);
  };

  const remove = (i: number) => {
    const it = items[i]!;
    setItems(items.filter((_, j) => j !== i));
    setAnnounce(`${it.file.name} removed.`);
    const neighbour = items[i + 1] ?? items[i - 1];
    if (neighbour) setFocusAfter(`${neighbour.id}:remove`);
  };

  const merge = async () => {
    setState({ step: 'running', progress: null });
    try {
      const files = await Promise.all(
        items.map(async (it) => ({
          name: it.file.name,
          bytes: new Uint8Array(await it.file.arrayBuffer()),
        })),
      );
      const result = await run({ tool: 'merge', files }, (progress) =>
        setState((s) => (s.step === 'running' ? { ...s, progress } : s)),
      );
      setState({ step: 'result', result, download: urlFor(result.download) });
    } catch (e) {
      setState({ step: 'error', problem: problemOf(e) });
    }
  };

  const reset = (keep: boolean) => {
    release();
    if (!keep) setItems([]);
    setRejected([]);
    setState({ step: 'pick' });
  };

  useWindowFileDrop(state.step === 'pick' ? (_f, all) => add(all) : null);

  const onDragOver = (e: DragEvent, i: number) => {
    if (dragging === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragging !== i) {
      move(dragging, i);
      setDragging(i);
    }
  };

  const status =
    state.step === 'running'
      ? 'Merging your decks…'
      : state.step === 'result'
        ? 'Decks merged. Your file is ready to download.'
        : state.step === 'error'
          ? state.problem.title
          : announce;

  return (
    <div ref={root} data-testid="merge-tool" data-step={state.step}>
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
      {state.step === 'pick' && items.length === 0 && (
        <>
          <DropZone
            onFile={() => {}}
            onFiles={add}
            multiple
            title="Drop your PowerPoint files here"
            hint={`.pptx, ${MERGE_MIN_FILES}-${MERGE_MAX_FILES} files`}
            button="Choose PowerPoint files"
          />
          <p className="mt-2 text-sm text-muted">
            Your files never leave your device - they are merged right here in your browser.
          </p>
        </>
      )}
      {state.step === 'pick' && items.length > 0 && (
        <Card>
          <StepHeading className="font-display text-2xl font-medium text-ink">
            Put them in order
          </StepHeading>
          <p className="mt-1 text-sm text-muted">
            Drag to change the order, or use the arrows. Each deck keeps its own design.
          </p>
          <ol
            ref={list}
            className="mt-4 divide-y divide-line border-y border-line"
            data-testid="merge-list"
          >
            {items.map((it, i) => (
              <li
                key={it.id}
                draggable
                onDragStart={(e) => {
                  setDragging(i);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(it.id));
                }}
                onDragOver={(e) => onDragOver(e, i)}
                onDrop={(e) => {
                  if (dragging !== null) e.preventDefault();
                  setDragging(null);
                }}
                onDragEnd={() => setDragging(null)}
                data-testid="merge-item"
                className={`flex items-center gap-3 py-2.5 ${dragging === i ? 'opacity-50' : ''}`}
              >
                <span
                  className="cursor-grab text-muted select-none"
                  aria-hidden="true"
                  title="Drag to reorder"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <circle cx="9" cy="6" r="1.5" />
                    <circle cx="15" cy="6" r="1.5" />
                    <circle cx="9" cy="12" r="1.5" />
                    <circle cx="15" cy="12" r="1.5" />
                    <circle cx="9" cy="18" r="1.5" />
                    <circle cx="15" cy="18" r="1.5" />
                  </svg>
                </span>
                <span className="w-5 shrink-0 text-sm text-muted tabular-nums">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink" data-testid="merge-name">
                    {it.file.name}
                  </span>
                  <span className="text-sm text-muted">{formatSize(it.file.size)}</span>
                </span>
                <span className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    className={btnSmall}
                    aria-label={`Move ${it.file.name} up`}
                    data-focus-key={`${it.id}:up`}
                    disabled={i === 0}
                    onClick={() => move(i, i - 1, 'up')}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={btnSmall}
                    aria-label={`Move ${it.file.name} down`}
                    data-focus-key={`${it.id}:down`}
                    disabled={i === items.length - 1}
                    onClick={() => move(i, i + 1, 'down')}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className={btnSmall}
                    aria-label={`Remove ${it.file.name}`}
                    data-focus-key={`${it.id}:remove`}
                    onClick={() => remove(i)}
                  >
                    ✕
                  </button>
                </span>
              </li>
            ))}
          </ol>
          {rejected.length > 0 && (
            <ul className="mt-3 text-sm text-danger" data-testid="merge-rejected">
              {rejected.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          {items.length < MERGE_MIN_FILES && (
            <p className="mt-3 text-sm text-muted">Add at least one more file to merge.</p>
          )}
          <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              className={`${btnPrimary} btn-lg w-full sm:w-auto`}
              disabled={items.length < MERGE_MIN_FILES}
              onClick={() => void merge()}
              data-testid="start"
            >
              Merge {plural(items.length, 'file')}
            </button>
            <button
              type="button"
              className={btnSecondary}
              disabled={items.length >= MERGE_MAX_FILES}
              onClick={() => more.current?.click()}
            >
              Add files
            </button>
            <button type="button" className={btnQuiet} onClick={() => reset(false)}>
              Clear
            </button>
          </div>
          <p className="mt-4 text-sm text-muted">
            You get a new file; your original files are never changed.
          </p>
          <input
            ref={more}
            type="file"
            accept={ACCEPT}
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            data-testid="add-files-input"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              add(files);
            }}
          />
        </Card>
      )}
      {state.step === 'running' && (
        <Busy
          label="Merging your decks…"
          name={plural(items.length, 'file')}
          progress={state.progress}
        />
      )}
      {state.step === 'result' && state.result.summary.tool === 'merge' && (
        <MergeResult
          result={state.result}
          download={state.download}
          onAgain={() => reset(true)}
          onReset={() => reset(false)}
        />
      )}
      {state.step === 'error' && <ErrorView problem={state.problem} onReset={() => reset(true)} />}
    </div>
  );
}

function MergeResult({
  result,
  download,
  onAgain,
  onReset,
}: {
  result: ToolResult;
  download: Download | null;
  onAgain: () => void;
  onReset: () => void;
}) {
  if (result.summary.tool !== 'merge') return null;
  const r = result.summary.report;
  const notes = r.notes.map(
    (n) => `${r.files[n.file]?.name ?? `File ${n.file + 1}`}: ${NOTES[n.code]}`,
  );
  if (r.duplicatesRemoved)
    notes.push(`${plural(r.duplicatesRemoved, 'identical picture')} stored once`);
  return (
    <DoneCard
      title={`Merged ${plural(r.files.length, 'file')} into ${plural(r.slideCount, 'slide')}`}
      download={download}
      label="Download merged deck"
      onReset={onReset}
      resetLabel="Merge other files"
      details={
        <>
          <Group title="Sections" count={r.files.length} open testId="group-sections">
            <Lines
              items={r.files.map((f) => (
                <>
                  <span className="font-medium">{f.section}</span>
                  <span className="text-muted">
                    {' '}
                    ·{' '}
                    {f.range
                      ? f.range[0] === f.range[1]
                        ? `slide ${f.range[0]}`
                        : `slides ${f.range[0]}-${f.range[1]}`
                      : 'no slides'}
                  </span>
                </>
              ))}
              empty="No files."
            />
          </Group>
          <Group title="Notes" count={notes.length} testId="group-notes">
            <Lines items={notes} empty="Everything came across as it was." />
          </Group>
          <div>
            <button type="button" className={btnSecondary} onClick={onAgain}>
              Change the order and merge again
            </button>
          </div>
        </>
      }
    >
      Each deck keeps its own design and is one section. Your original files are unchanged.
    </DoneCard>
  );
}
