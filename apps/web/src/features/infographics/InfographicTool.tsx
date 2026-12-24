'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { drawInfographic, LAYOUT_GROUPS, LAYOUTS } from '@slidecraft/tools';
import type { FixReport, Frame, InfoItem, InfoPlan, LayoutId } from '@slidecraft/tools';
import { DropZone } from '@/components/DropZone';
import { useWindowFileDrop } from '@/lib/use-window-file-drop';
import { ComingSoon, CONSENT, AI_GROUP_TITLES } from '../ai-tools/AiTool';
import { gatewayConfig } from '../ai-tools/config';
import type { GatewayConfig } from '../ai-tools/gateway';
import { EngineError } from '../file-tools/client';
import { checkDeck, formatSize, plural, problemFor } from '../file-tools/messages';
import type { Problem } from '../file-tools/messages';
import type { InFile } from '../file-tools/protocol';
import { useStepFocus, useToolClient } from '../file-tools/SingleFileTool';
import type { Download } from '../file-tools/SingleFileTool';
import {
  Actions,
  btnPrimary,
  btnSecondary,
  btnSmall,
  Busy,
  Card,
  Choice,
  DoneCard,
  ErrorView,
  FileLine,
  StartCard,
  StepHeading,
} from '../file-tools/ui';
import { ReportGroups } from '../fix-tools/report';
import { useAccess } from '../pass/access';
import { PassNeeded, usePagePlan } from '../pass/ui';
import { InfographicPreview } from './Preview';
import type { InfoSlideDetail, InfoSlideLine, InfoSummary } from './protocol';

type Mode = 'add' | 'replace';
type Palette = 'shades' | 'accents';

interface Settings {
  mode: Mode;
  palette: Palette;
  /** Most items to show (0: as many as the style holds). */
  maxItems: number;
}

const DEFAULTS: Settings = { mode: 'add', palette: 'shades', maxItems: 0 };

/** What the AI (or our rules) suggested for one slide. */
type ChooseData = Omit<Extract<InfoSummary, { tool: 'infoChoose' }>, 'tool' | 'usage'>;
type Choice =
  | { slide: number; status: 'loading' }
  | { slide: number; status: 'done'; data: ChooseData }
  /** No AI call here (not switched on, or no pass yet): our rules rank the styles. */
  | { slide: number; status: 'off' };

/** One suggested style as the page shows it. `plan` is set when the AI already placed the text. */
interface Suggestion {
  layout: LayoutId;
  reason: string;
  by: 'ai' | 'rules';
  plan: InfoPlan | null;
  left: number;
}

type PassCode = 'PASS_REQUIRED' | 'PLAN_TOO_LOW' | 'PASS_EXPIRED';
const PASS_CODES: ReadonlySet<string> = new Set(['PASS_REQUIRED', 'PLAN_TOO_LOW', 'PASS_EXPIRED']);

type State =
  | { step: 'idle' }
  | { step: 'reading'; name: string }
  | {
      step: 'ready';
      file: InFile;
      size: number;
      slides: InfoSlideLine[];
      slide: number | null;
      detail: InfoSlideDetail | null;
      settings: Settings;
      /** The suggestions for the picked slide (null: not asked yet). */
      choice: Choice | null;
      /** The suggested style the main button builds (null: the first). */
      selected: LayoutId | null;
    }
  | { step: 'running'; name: string; label: string }
  | {
      step: 'review';
      file: InFile;
      size: number;
      slides: InfoSlideLine[];
      detail: InfoSlideDetail;
      settings: Settings;
      plan: InfoPlan;
      original: InfoPlan;
      by: 'ai' | 'rules';
      /** Who picked the style: the AI, our rules, or the user from the gallery. */
      picked: 'ai' | 'rules' | 'you';
      notes: string[];
      left: number;
      buildError: string | null;
      choice: Choice | null;
    }
  | {
      step: 'result';
      name: string;
      report: FixReport;
      slide: number;
      mode: Mode;
      /** The AI's last look at the drawn slide (null: not asked). */
      polish: { sentences: string[]; note: string | null } | null;
      download: Download | null;
      after: Uint8Array | null;
      /** The plan that was built, to try another style or edit the text. */
      from: ReviewState;
    }
  | { step: 'soon' }
  | { step: 'pass'; code: PassCode }
  | { step: 'error'; problem: Problem };

type ReviewState = Extract<State, { step: 'review' }>;

const frameOf = (d: InfoSlideDetail, mode: Mode): Frame | null =>
  (mode === 'replace' ? d.frames.replace : d.frames.add) ?? d.frames.add;

/** Who chose the style and who placed the text, in one plain sentence. */
const byLine = (by: 'ai' | 'rules', picked: 'ai' | 'rules' | 'you'): string =>
  picked === 'ai'
    ? 'Our AI chose this style and placed your slide’s text into it. '
    : picked === 'rules'
      ? by === 'ai'
        ? 'Our rules chose this style and our AI placed your slide’s text into it. '
        : 'Our rules chose this style and placed your slide’s text into it. '
      : by === 'ai'
        ? 'Our AI placed your slide’s text into the style. '
        : 'Your slide’s text was placed into the style by our rules. ';

const capItems = (items: InfoItem[], layout: LayoutId, max: number): InfoItem[] => {
  const def = LAYOUTS[layout];
  const n = Math.min(def.max, max || def.max);
  return items.slice(0, Math.max(n, def.uses.groups ? 2 : def.min));
};

/** The shapes of a plan in the slide's free area (null: it does not fit). */
function shapesOf(
  d: InfoSlideDetail,
  plan: Pick<InfoPlan, 'layout' | 'items' | 'groupTitles' | 'centre'>,
  s: Settings,
) {
  const frame = frameOf(d, s.mode);
  if (!frame) return null;
  return (
    drawInfographic({
      layout: plan.layout,
      items: plan.items,
      groupTitles: plan.groupTitles,
      centre: plan.centre,
      frame,
      style: { ...d.style, palette: s.palette },
    })?.shapes ?? null
  );
}

/** The gallery cards of a slide: every style, with its shapes when it fits (ranked order). */
function galleryCards(detail: InfoSlideDetail, settings: Settings) {
  return detail.fits.map((f) => {
    const m = detail.mappings[f.layout];
    const items = capItems(m.items, f.layout, settings.maxItems);
    const shapes = f.fits ? shapesOf(detail, { ...m, layout: f.layout, items }, settings) : null;
    const why = f.fits && !shapes ? 'Too much text for this style on this slide' : f.why;
    return { ...f, shapes, why, fits: f.fits && shapes !== null };
  });
}

/**
 * The gallery cards grouped by purpose. Groups with the best fitting style come first, and inside
 * a group the styles that fit come first in ranked order, then the ones that cannot (dimmed, with
 * their reason).
 */
export function gallerySections<T extends { layout: LayoutId; fits: boolean }>(cards: T[]) {
  const rank = new Map(cards.map((c, i) => [c.layout, i]));
  return LAYOUT_GROUPS.map((g) => ({
    ...g,
    cards: cards
      .filter((c) => LAYOUTS[c.layout].group === g.id)
      .sort((a, b) => Number(b.fits) - Number(a.fits) || rank.get(a.layout)! - rank.get(b.layout)!),
  }))
    .filter((g) => g.cards.length > 0)
    .sort((a, b) => {
      const ra = a.cards[0]!.fits ? rank.get(a.cards[0]!.layout)! : 1e6;
      const rb = b.cards[0]!.fits ? rank.get(b.cards[0]!.layout)! : 1e6;
      return ra - rb;
    });
}

/** The styles that fit the slide, best first. */
export const fittingLayouts = (detail: InfoSlideDetail, settings: Settings): LayoutId[] =>
  galleryCards(detail, settings)
    .filter((c) => c.fits)
    .map((c) => c.layout);

/**
 * Infographics: drop a deck, pick a slide (the best one is picked for you), press the button: the
 * best fitting style is chosen, the AI maps the slide's text into it (the rules do when the AI is
 * not reachable), native shapes are built on a new slide after the original (or in place of its
 * text) and checked. The result offers another style; the gallery and the text editor stay
 * under More options and Details.
 */
export function InfographicTool() {
  const [state, setState] = useState<State>({ step: 'idle' });
  const [gateway, setGateway] = useState<GatewayConfig | null | undefined>(undefined);
  const { run, urlFor, release } = useToolClient();
  const root = useStepFocus(state.step);
  useEffect(() => setGateway(gatewayConfig()), []);
  const need = usePagePlan();
  const { access } = useAccess(need);

  const fail = useCallback((e: unknown) => {
    if (e instanceof EngineError && e.code === 'AI_NOT_SWITCHED_ON') setState({ step: 'soon' });
    else if (e instanceof EngineError && e.code && PASS_CODES.has(e.code))
      setState({ step: 'pass', code: e.code as PassCode });
    else
      setState({
        step: 'error',
        problem: e instanceof EngineError ? problemFor(e.code, e.message) : problemFor(null),
      });
  }, []);

  const loadSlide = useCallback(
    async (file: InFile, slide: number) => {
      try {
        const r = await run({ tool: 'infoSlide', file, slide });
        if (r.summary.tool !== 'infoSlide') throw new EngineError(null, 'Unexpected answer');
        const detail = r.summary.detail;
        setState((s) => (s.step === 'ready' && s.slide === slide ? { ...s, detail } : s));
      } catch (e) {
        fail(e);
      }
    },
    [run, fail],
  );

  const choose = useCallback(
    async (f: File) => {
      release();
      const problem = checkDeck(f);
      if (problem) return setState({ step: 'error', problem });
      setState({ step: 'reading', name: f.name });
      try {
        const file = { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) };
        const r = await run({ tool: 'infoRead', file });
        if (r.summary.tool !== 'infoRead') throw new EngineError(null, 'Unexpected answer');
        const slides = r.summary.slides;
        const first = slides.find((s) => s.best) ?? slides.find((s) => s.paragraphs > 0) ?? null;
        setState({
          step: 'ready',
          file,
          size: f.size,
          slides,
          slide: first?.slide ?? null,
          detail: null,
          settings: DEFAULTS,
          choice: null,
          selected: null,
        });
        if (first) void loadSlide(file, first.slide);
      } catch (e) {
        fail(e);
      }
    },
    [release, run, fail, loadSlide],
  );

  const pickSlide = (slide: number) => {
    if (state.step !== 'ready') return;
    setState({ ...state, slide, detail: null, selected: null });
    void loadSlide(state.file, slide);
  };

  // The AI looks at the picked slide once and suggests styles with the text already placed.
  const ask =
    state.step === 'ready' && state.detail && state.slide !== null
      ? { file: state.file, slide: state.slide, has: state.choice?.slide === state.slide }
      : null;
  useEffect(() => {
    if (!ask || ask.has || gateway === undefined) return;
    const { file, slide } = ask;
    const set = (choice: Choice) =>
      setState((s) => (s.step === 'ready' && s.slide === slide ? { ...s, choice } : s));
    if (!gateway || access === 'locked') return set({ slide, status: 'off' });
    if (access === 'checking') return;
    set({ slide, status: 'loading' });
    void run({ tool: 'infoChoose', file, slide, maxItems: 0, ai: gateway }).then(
      (r) => {
        if (r.summary.tool !== 'infoChoose') return set({ slide, status: 'off' });
        const { tool: _tool, usage: _usage, ...data } = r.summary;
        void _tool;
        void _usage;
        set({ slide, status: 'done', data });
      },
      // not blocking: the rules rank the styles, and building shows any pass message
      () => set({ slide, status: 'off' }),
    );
  }, [ask?.file, ask?.slide, ask?.has, gateway, access, run]);

  const pickStyle = async (
    s: Extract<State, { step: 'ready' }>,
    detail: InfoSlideDetail,
    layout: LayoutId,
    picked: 'rules' | 'you' = 'you',
  ) => {
    if (gateway && access === 'locked') return setState({ step: 'pass', code: 'PASS_REQUIRED' });
    setState({ step: 'running', name: s.file.name, label: 'Fitting your text into the style…' });
    try {
      const max = s.settings.maxItems || LAYOUTS[layout].max;
      const r = await run({
        tool: 'infoPlan',
        file: s.file,
        slide: detail.slide,
        layout,
        maxItems: max,
        ai: gateway ?? null,
      });
      if (r.summary.tool !== 'infoPlan') throw new EngineError(null, 'Unexpected answer');
      const { plan, by, notes, left } = r.summary;
      await build({
        step: 'review',
        file: s.file,
        size: s.size,
        slides: s.slides,
        detail,
        settings: s.settings,
        plan,
        original: plan,
        by,
        picked,
        notes,
        left: left.length,
        buildError: null,
        choice: s.choice,
      });
    } catch (e) {
      fail(e);
    }
  };

  /** Builds a suggestion: the AI's own mapping when it has one, else the usual mapping step. */
  const buildSuggestion = async (
    s: Extract<State, { step: 'ready' }>,
    detail: InfoSlideDetail,
    sug: Suggestion,
  ) => {
    if (!sug.plan) return pickStyle(s, detail, sug.layout, 'rules');
    if (gateway && access === 'locked') return setState({ step: 'pass', code: 'PASS_REQUIRED' });
    const plan = { ...sug.plan, items: capItems(sug.plan.items, sug.layout, s.settings.maxItems) };
    await build({
      step: 'review',
      file: s.file,
      size: s.size,
      slides: s.slides,
      detail,
      settings: s.settings,
      plan,
      original: plan,
      by: sug.by,
      picked: sug.by,
      notes: [],
      left: sug.left,
      buildError: null,
      choice: s.choice,
    });
  };

  /** The next style that fits after the one just built (wraps round). */
  const anotherStyle = (r: Extract<State, { step: 'result' }>) => {
    const from = r.from;
    const order = fittingLayouts(from.detail, from.settings);
    const next = order[(order.indexOf(from.plan.layout) + 1) % order.length];
    if (!next) return;
    void pickStyle(
      {
        step: 'ready',
        file: from.file,
        size: from.size,
        slides: from.slides,
        slide: from.detail.slide,
        detail: from.detail,
        settings: from.settings,
        choice: from.choice,
        selected: next,
      },
      from.detail,
      next,
    );
  };

  const build = async (s: ReviewState) => {
    setState({ step: 'running', name: s.file.name, label: 'Building and checking…' });
    try {
      const r = await run({
        tool: 'infoApply',
        file: s.file,
        plan: s.plan,
        mode: s.settings.mode,
        palette: s.settings.palette,
        ai: gateway ?? null,
      });
      if (r.summary.tool !== 'infoApply') throw new EngineError(null, 'Unexpected answer');
      setState({
        step: 'result',
        name: s.file.name,
        report: r.summary.report,
        slide: r.summary.slide,
        polish: r.summary.polish,
        mode: s.settings.mode,
        download: urlFor(r.download),
        after: r.download?.bytes ?? null,
        from: { ...s, buildError: null },
      });
    } catch (e) {
      // a plan the checks refuse goes back to the review, with the reason
      if (e instanceof EngineError && e.code === 'INVALID_OPTION')
        setState({ ...s, buildError: e.message });
      else fail(e);
    }
  };

  const backToStyles = (s: Extract<State, { step: 'review' }>) =>
    setState({
      step: 'ready',
      file: s.file,
      size: s.size,
      slides: s.slides,
      slide: s.detail.slide,
      detail: s.detail,
      settings: s.settings,
      choice: s.choice,
      selected: null,
    });

  const reset = () => {
    release();
    setState({ step: 'idle' });
  };

  const busy = state.step === 'reading' || state.step === 'running';
  useWindowFileDrop(busy ? null : (f) => void choose(f));

  const status =
    state.step === 'reading'
      ? `Reading ${state.name}…`
      : state.step === 'running'
        ? state.label
        : state.step === 'ready'
          ? 'File ready. Pick a slide and a style.'
          : state.step === 'review'
            ? 'Check the text of each item, then build the infographic.'
            : state.step === 'result'
              ? 'Infographic added. Your file is ready to download.'
              : state.step === 'error'
                ? state.problem.title
                : '';

  return (
    <div ref={root} data-testid="infographics-tool" data-step={state.step}>
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
      {state.step === 'idle' && (
        <>
          <DropZone onFile={(f) => void choose(f)} disabled={gateway === undefined} />
          <p className="mt-2 text-sm text-muted" data-testid="ai-consent">
            {CONSENT}
          </p>
        </>
      )}
      {state.step === 'reading' && <Busy label="Reading your file…" name={state.name} />}
      {state.step === 'running' && <Busy label={state.label} name={state.name} />}
      {state.step === 'ready' && (
        <PickView
          state={state}
          setState={setState}
          pickSlide={pickSlide}
          pickStyle={(layout) => state.detail && void pickStyle(state, state.detail, layout)}
          buildSuggestion={(sug) => state.detail && void buildSuggestion(state, state.detail, sug)}
          reset={reset}
        />
      )}
      {state.step === 'review' && (
        <ReviewView
          state={state}
          setState={setState}
          build={() => void build(state)}
          back={() => backToStyles(state)}
        />
      )}
      {state.step === 'result' && (
        <ResultView
          state={state}
          reset={reset}
          another={() => anotherStyle(state)}
          edit={() => setState({ ...state.from })}
        />
      )}
      {state.step === 'soon' && <ComingSoon onReset={reset} />}
      {state.step === 'pass' && (
        <PassNeeded need={need === 'free' ? 'max' : need} code={state.code} onReset={reset} />
      )}
      {state.step === 'error' && <ErrorView problem={state.problem} onReset={reset} />}
    </div>
  );
}

function ResultView({
  state,
  reset,
  another,
  edit,
}: {
  state: Extract<State, { step: 'result' }>;
  reset: () => void;
  another: () => void;
  edit: () => void;
}) {
  const { from } = state;
  const def = LAYOUTS[from.plan.layout];
  const shapes = useMemo(
    () => shapesOf(from.detail, from.plan, from.settings),
    [from.detail, from.plan, from.settings],
  );
  const others = fittingLayouts(from.detail, from.settings).length > 1;
  return (
    <DoneCard
      title={
        state.mode === 'add'
          ? `Infographic added as slide ${state.slide}`
          : `Slide ${state.slide} rebuilt as an infographic`
      }
      download={state.download}
      label="Download deck"
      onReset={reset}
      resetLabel="Start with another file"
      preview={{ before: from.file.bytes, after: state.after }}
      details={
        <>
          <p className="text-sm text-muted" data-testid="review-by">
            {byLine(from.by, from.picked)}
            Numbers and dates were checked against your slide.
            {from.left > 0 &&
              ` ${plural(from.left, 'point is', 'points are')} left out (the style holds ${def.max}).`}
          </p>
          {state.polish && (
            <p className="text-sm text-muted" data-testid="review-polish">
              {state.polish.sentences.length
                ? `The AI looked at the finished slide and tidied it: ${state.polish.sentences.join('; ')}.`
                : 'The AI looked at the finished slide and found nothing to tidy.'}
            </p>
          )}
          <div>
            <button type="button" className={btnSecondary} onClick={edit} data-testid="edit-text">
              Edit the text
            </button>
          </div>
          <ReportGroups report={state.report} titles={AI_GROUP_TITLES} />
        </>
      }
    >
      <span className="font-medium text-ink">{def.name}.</span>{' '}
      {state.mode === 'add'
        ? 'Your original slide is kept just before it. '
        : 'Its speaker notes are kept. '}
      Every shape is native and editable, in your theme colours and fonts.
      {shapes && (
        <span className="mt-4 block" data-testid="result-preview">
          <InfographicPreview
            shapes={shapes}
            style={{ ...from.detail.style, palette: from.settings.palette }}
            slideSize={from.detail.slideSize}
            title={from.detail.title}
            label={`${def.name} preview`}
          />
        </span>
      )}
      {others && (
        <span className="mt-3 block">
          <button
            type="button"
            className={btnSecondary}
            onClick={another}
            data-testid="another-style"
          >
            Try another style
          </button>
        </span>
      )}
    </DoneCard>
  );
}

function PickView({
  state,
  setState,
  pickSlide,
  pickStyle,
  buildSuggestion,
  reset,
}: {
  state: Extract<State, { step: 'ready' }>;
  setState: (s: State) => void;
  pickSlide: (n: number) => void;
  pickStyle: (layout: LayoutId) => void;
  buildSuggestion: (sug: Suggestion) => void;
  reset: () => void;
}) {
  const { detail, settings } = state;
  const suggested = useMemo(
    () => (detail ? suggestionsOf(detail, state.choice) : []),
    [detail, state.choice],
  );
  const chosen = suggested.find((x) => x.layout === state.selected) ?? suggested[0];
  const usable = state.slides.filter((s) => s.paragraphs > 0);
  const set = (p: Partial<Settings>) => setState({ ...state, settings: { ...settings, ...p } });
  const best = chosen?.layout;
  return (
    <StartCard
      file={state.file}
      facts={`${plural(state.slides.length, 'slide')} · ${formatSize(state.size)}`}
      heading="Turn a slide into an infographic"
      startLabel={detail ? 'Make infographic' : 'Reading the slide…'}
      start={() => chosen && buildSuggestion(chosen)}
      reset={reset}
      disabled={!best}
      testId="info-options"
      footer={
        <p data-testid="ai-consent">
          <span className="font-medium text-ink">AI included.</span> {CONSENT}
        </p>
      }
      more={
        state.slide !== null && (
          <>
            <div>
              <p className="text-sm font-medium text-ink">Pick a style yourself</p>
              <p className="text-sm text-muted">
                Drawn with your slide’s own text. Styles that fit it come first.
              </p>
              {!detail ? (
                <p className="mt-3 text-muted">Reading the slide…</p>
              ) : (
                <Gallery detail={detail} settings={settings} pick={pickStyle} />
              )}
            </div>
            <label className="block">
              <span className="text-sm font-medium text-ink">Most items to show</span>
              <select
                data-testid="max-items"
                value={settings.maxItems}
                onChange={(e) => set({ maxItems: Number(e.target.value) })}
                className="mt-1 block rounded-md border border-line bg-surface px-3 py-1.5 text-ink"
              >
                <option value={0}>As many as the style holds</option>
                {[3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <Choice
              legend="Colours"
              value={settings.palette}
              onChange={(palette) => set({ palette })}
              options={[
                {
                  value: 'shades',
                  label: 'One theme colour',
                  hint: 'Shades of your first accent colour. Calm and clean.',
                },
                {
                  value: 'accents',
                  label: 'Theme accents',
                  hint: 'Each item in the next accent colour of your theme.',
                },
              ]}
            />
            <Choice
              legend="Where"
              value={settings.mode}
              onChange={(mode) => set({ mode })}
              options={[
                {
                  value: 'add',
                  label: 'Add as a new slide',
                  hint: 'After the original slide, which is kept as it is.',
                },
                {
                  value: 'replace',
                  label: 'Replace the slide',
                  hint: 'The slide’s text becomes the infographic. Title, notes and pictures stay.',
                },
              ]}
            />
          </>
        )
      }
    >
      {usable.length === 0 ? (
        <p className="text-muted" data-testid="no-text">
          No slide in this deck has text under its title to turn into an infographic.
        </p>
      ) : (
        <>
          <label className="block">
            <span className="text-sm font-medium text-ink">Slide</span>
            <select
              data-testid="slide-picker"
              value={state.slide ?? ''}
              onChange={(e) => pickSlide(Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-ink"
            >
              {usable.map((s) => (
                <option key={s.slide} value={s.slide}>
                  {`Slide ${s.slide}: ${s.title || s.first}`.slice(0, 90)}
                  {` (${plural(s.paragraphs, 'point')})`}
                </option>
              ))}
            </select>
          </label>
          {detail && (
            <Suggested
              detail={detail}
              settings={settings}
              choice={state.choice}
              items={suggested}
              selected={chosen?.layout ?? null}
              select={(layout) => setState({ ...state, selected: layout })}
            />
          )}
        </>
      )}
    </StartCard>
  );
}

/** The suggestions of a slide: the AI's when it answered, else our rules' best three. */
function suggestionsOf(detail: InfoSlideDetail, choice: Choice | null): Suggestion[] {
  if (choice?.status === 'done' && choice.data.suggestions.length)
    return choice.data.suggestions.map((x) => ({
      layout: x.layout,
      reason: x.reason,
      by: x.by,
      plan: x.plan,
      left: x.left.length,
    }));
  return detail.fits
    .filter((f) => f.fits)
    .slice(0, 3)
    .map((f) => ({ layout: f.layout, reason: f.why, by: 'rules' as const, plan: null, left: 0 }));
}

function Suggested({
  detail,
  settings,
  choice,
  items,
  selected,
  select,
}: {
  detail: InfoSlideDetail;
  settings: Settings;
  choice: Choice | null;
  items: Suggestion[];
  selected: LayoutId | null;
  select: (layout: LayoutId) => void;
}) {
  const loading = !choice || choice.status === 'loading';
  const data = choice?.status === 'done' ? choice.data : null;
  const byAi = !!data && data.by === 'ai';
  const cards = useMemo(
    () =>
      items.map((x) => {
        const m = detail.mappings[x.layout];
        const src = x.plan ?? { ...m, layout: x.layout };
        const shapes = shapesOf(
          detail,
          { ...src, items: capItems(src.items, x.layout, settings.maxItems) },
          settings,
        );
        return { ...x, shapes };
      }),
    [items, detail, settings],
  );
  if (!loading && cards.length === 0) return null;
  return (
    <section data-testid="suggested" aria-labelledby="suggested-h" className="mt-1">
      <h3 id="suggested-h" className="text-sm font-medium text-ink">
        Suggested for this slide
      </h3>
      <p className="text-sm text-muted" data-testid="chosen-by" aria-live="polite">
        {loading ? 'Looking at your slide…' : byAi ? 'Chosen by AI' : 'Chosen by our rules'}
      </p>
      {data?.noneFit && (
        <p className="mt-1 text-sm text-muted" data-testid="none-fit">
          No style suits this slide perfectly
          {data.noneReason ? `: ${data.noneReason.replace(/[.]+$/, '')}` : ''}. These are the
          closest standard styles.
        </p>
      )}
      {!loading && (
        <div
          role="radiogroup"
          aria-labelledby="suggested-h"
          className="mt-2 grid gap-3 sm:grid-cols-2"
        >
          {cards.map((c) => {
            const def = LAYOUTS[c.layout];
            const on = c.layout === selected;
            return (
              <button
                key={c.layout}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => select(c.layout)}
                data-testid={`suggest-${c.layout}`}
                className={`rounded-xl border bg-surface p-2 text-left transition hover:border-brand focus-visible:border-brand ${on ? 'border-brand ring-1 ring-brand' : 'border-line'}`}
              >
                {c.shapes ? (
                  <InfographicPreview
                    shapes={c.shapes}
                    style={{ ...detail.style, palette: settings.palette }}
                    slideSize={detail.slideSize}
                    title={detail.title}
                    label={`${def.name} suggestion`}
                  />
                ) : (
                  <div
                    className="flex items-center justify-center rounded-md border border-dashed border-line bg-bg text-sm text-muted"
                    style={{ aspectRatio: `${detail.slideSize.cx} / ${detail.slideSize.cy}` }}
                  >
                    {def.blurb}
                  </div>
                )}
                <span className="mt-2 block font-medium text-ink">{def.name}</span>
                <span className="block text-sm text-muted" data-testid="suggest-reason">
                  {c.reason}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function Gallery({
  detail,
  settings,
  pick,
}: {
  detail: InfoSlideDetail;
  settings: Settings;
  pick: (layout: LayoutId) => void;
}) {
  const cards = useMemo(() => galleryCards(detail, settings), [detail, settings]);
  const sections = useMemo(() => gallerySections(cards), [cards]);
  return (
    <div data-testid="gallery" className="mt-3 space-y-6">
      {sections.map((sec) => (
        <section key={sec.id} data-testid={`group-${sec.id}`} aria-labelledby={`g-${sec.id}`}>
          <h4 id={`g-${sec.id}`} className="text-sm font-semibold text-ink">
            {sec.name}
            <span className="ml-2 font-normal text-muted">
              {sec.cards.filter((c) => c.fits).length} of {sec.cards.length} fit this slide
            </span>
          </h4>
          <ul className="mt-2 grid gap-3 sm:grid-cols-2">
            {sec.cards.map((c) => {
              const def = LAYOUTS[c.layout];
              return (
                <li
                  key={c.layout}
                  className="[contain-intrinsic-size:auto_240px] [content-visibility:auto]"
                >
                  <button
                    type="button"
                    disabled={!c.fits}
                    onClick={() => pick(c.layout)}
                    data-testid={`style-${c.layout}`}
                    className="w-full rounded-xl border border-line bg-surface p-2 text-left transition hover:border-brand focus-visible:border-brand disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-line"
                  >
                    {c.shapes ? (
                      <InfographicPreview
                        shapes={c.shapes}
                        style={{ ...detail.style, palette: settings.palette }}
                        slideSize={detail.slideSize}
                        title={detail.title}
                        label={`${def.name} preview`}
                      />
                    ) : (
                      <div
                        className="flex items-center justify-center rounded-md border border-dashed border-line bg-bg text-sm text-muted"
                        style={{ aspectRatio: `${detail.slideSize.cx} / ${detail.slideSize.cy}` }}
                      >
                        {def.blurb}
                      </div>
                    )}
                    <span className="mt-2 block font-medium text-ink">{def.name}</span>
                    <span className="block text-sm text-muted">{c.why}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

const field =
  'mt-1 block w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-ink';

function ReviewView({
  state,
  setState,
  build,
  back,
}: {
  state: Extract<State, { step: 'review' }>;
  setState: (s: State) => void;
  build: () => void;
  back: () => void;
}) {
  const { plan, detail, settings } = state;
  const def = LAYOUTS[plan.layout];
  const min = def.uses.groups ? 2 : def.min;
  const shapes = useMemo(() => shapesOf(detail, plan, settings), [detail, plan, settings]);
  const setPlan = (p: InfoPlan) => setState({ ...state, plan: p, buildError: null });
  const editItem = (i: number, patch: Partial<InfoItem>) =>
    setPlan({
      ...plan,
      items: plan.items.map((it, k) => (k === i ? { ...it, ...patch, edited: true } : it)),
    });
  const removeItem = (i: number) =>
    setPlan({ ...plan, items: plan.items.filter((_, k) => k !== i) });
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <FileLine name={state.file.name} facts={`Slide ${plan.slide} · ${def.name}`} />
        <StepHeading className="mt-1 text-xl font-semibold text-ink" testId="review-title">
          {`${def.name} with ${plural(plan.items.length, 'item')}`}
        </StepHeading>
        <p className="mt-2 text-muted" data-testid="review-by">
          {byLine(state.by, state.picked)}
          Check each item, change or remove it, then build. Numbers and dates are checked against
          your slide.
          {state.left > 0 &&
            ` ${plural(state.left, 'point is', 'points are')} left out (the style holds ${def.max}).`}
        </p>
        {state.notes.map((n) => (
          <p key={n} className="mt-1 text-sm text-muted">
            {n}
          </p>
        ))}
        <div className="mt-4" data-testid="review-preview">
          {shapes ? (
            <InfographicPreview
              shapes={shapes}
              style={{ ...detail.style, palette: settings.palette }}
              slideSize={detail.slideSize}
              title={detail.title}
              label={`${def.name} preview`}
            />
          ) : (
            <p
              className="rounded-md border border-line bg-bg p-4 text-muted"
              data-testid="too-long"
            >
              The text is too long to fit this style. Shorten an item, remove one or pick another
              style.
            </p>
          )}
        </div>
        {(def.uses.groups || def.uses.centre) && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {def.uses.groups &&
              ([0, 1] as const).map((k) => (
                <label key={k} className="block text-sm">
                  <span className="text-muted">{k === 0 ? 'Left heading' : 'Right heading'}</span>
                  <input
                    className={field}
                    value={plan.groupTitles[k]}
                    onChange={(e) => {
                      const t: [string, string] = [...plan.groupTitles];
                      t[k] = e.target.value;
                      setPlan({ ...plan, groupTitles: t });
                    }}
                  />
                </label>
              ))}
            {def.uses.centre && (
              <label className="block text-sm">
                <span className="text-muted">Centre</span>
                <input
                  className={field}
                  value={plan.centre}
                  onChange={(e) => setPlan({ ...plan, centre: e.target.value })}
                />
              </label>
            )}
          </div>
        )}
        <ol className="mt-4 divide-y divide-line border-t border-line" data-testid="mapping">
          {plan.items.map((it, i) => (
            <li key={i} className="py-3" data-testid="mapping-item">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-ink">
                  {def.uses.groups
                    ? `${it.group === 0 ? 'Left' : 'Right'} ${i + 1}`
                    : `Item ${i + 1}`}
                </p>
                <button
                  type="button"
                  className={btnSmall}
                  disabled={plan.items.length <= min}
                  onClick={() => removeItem(i)}
                  aria-label={`Remove item ${i + 1}`}
                >
                  Remove
                </button>
              </div>
              <div
                className={`mt-1 grid gap-2 ${def.uses.value ? 'sm:grid-cols-[8rem_1fr]' : 'sm:grid-cols-[1fr]'}`}
              >
                {def.uses.value && (
                  <label className="block text-sm">
                    <span className="text-muted">
                      {def.uses.value === 'date' ? 'Date' : 'Number'}
                    </span>
                    <input
                      className={field}
                      value={it.value}
                      onChange={(e) => editItem(i, { value: e.target.value })}
                    />
                  </label>
                )}
                <label className="block text-sm">
                  <span className="text-muted">Heading</span>
                  <input
                    className={field}
                    value={it.label}
                    data-testid="item-label"
                    onChange={(e) => editItem(i, { label: e.target.value })}
                  />
                </label>
              </div>
              <label className="mt-2 block text-sm">
                <span className="text-muted">Text</span>
                <textarea
                  className={`${field} min-h-[3.5rem]`}
                  value={it.detail}
                  data-testid="item-detail"
                  onChange={(e) => editItem(i, { detail: e.target.value })}
                />
              </label>
            </li>
          ))}
        </ol>
        {state.buildError && (
          <p
            role="alert"
            className="mt-3 rounded-md border border-line bg-bg p-3 text-sm text-ink"
            data-testid="build-error"
          >
            {state.buildError}
          </p>
        )}
        <Actions>
          <button type="button" className={btnPrimary} onClick={build} disabled={!shapes}>
            Build infographic
          </button>
          <button type="button" className={btnSecondary} onClick={back}>
            Pick another style
          </button>
          {plan !== state.original && (
            <button type="button" className={btnSecondary} onClick={() => setPlan(state.original)}>
              Undo my changes
            </button>
          )}
        </Actions>
        <p className="mt-3 text-sm text-muted">
          {settings.mode === 'add'
            ? 'The infographic goes on a new slide after the original, which is kept as it is.'
            : 'The infographic takes the place of the slide’s text; title, notes and pictures stay.'}
        </p>
      </Card>
    </div>
  );
}
