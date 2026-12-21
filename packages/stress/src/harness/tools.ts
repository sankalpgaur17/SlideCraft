import { createHash } from 'node:crypto';
import { createPictureDeck, loadDeck, openPackage } from '@slidecraft/pptx-core';
import {
  applySpellingFix,
  betterTitles,
  brandKitFromDeck,
  changeTone,
  checkAccessibility,
  checkBrand,
  checkSpelling,
  cleanFile,
  compressDeck,
  convertSlideSize,
  dataToChart,
  extractContent,
  findInDeck,
  fixAlignment,
  fixCanvaExport,
  fixColours,
  fixFontSizes,
  fixFonts,
  fixFooter,
  fixStretchedImages,
  generateAltText,
  generateSpeakerNotes,
  makeProfessional,
  mergeDecks,
  replaceMatches,
  scanDeck,
  splitDeck,
  tightenText,
  translateDeck,
} from '@slidecraft/tools';
import type { AiProvider, FindQuery, FixItem, FixReport } from '@slidecraft/tools';
import { nodeCodec } from '../../../tools/test/helpers/node-codec.js';
import { enGB } from '../../../tools/test/helpers/speller.js';
import { fakeProvider } from './providers.js';

export interface OutFile {
  name: string;
  bytes: Uint8Array;
}

export interface ReportItems {
  fixed: FixItem[];
  kept: FixItem[];
  unsure: FixItem[];
}

export interface RunResult {
  /** PowerPoint outputs (empty for report-only tools). */
  outputs: OutFile[];
  /** Small JSON summary (counts, notes) for the report. */
  summary: Record<string, unknown>;
  /** Number of items the tool says it fixed (O7, O10). */
  fixed?: number;
  /** Report items for the honesty oracle (single fixers only). */
  items?: ReportItems;
  /** Extracted text (extract tool). */
  text?: string;
  /** Slide numbers each output holds, in order (split); null = all slides in order. */
  parts?: number[][];
  /** Determinism key for report-only tools. */
  digest?: string;
}

export interface ToolCtx {
  /** A second clean deck (merge partner, brand reference). */
  other(): Promise<Uint8Array>;
}

/** What a tool may legitimately change (the oracles relax accordingly). */
export interface ToolSpec {
  tool: string;
  variant: string;
  kind: 'fixer' | 'ai' | 'check' | 'file';
  run(bytes: Uint8Array, ctx: ToolCtx): Promise<RunResult>;
  /** same: one output with the input's slides; split / merge / picture / none: see the runner. */
  slides: 'same' | 'split' | 'merge' | 'picture' | 'none' | 'fewer';
  /** Tokens (numbers, links …) may change on purpose. */
  tokensChange?: boolean;
  /** Paragraph and table cell texts may change. */
  textChange?: boolean;
  notesChange?: boolean;
  mediaChange?: boolean;
  /** Pictures may change proportions (Stretched images restores them). */
  reshapesPictures?: boolean;
  /** Shapes may be added or removed (merged boxes, removed empty placeholders, new charts). */
  shapesChange?: boolean;
  /** Animations may go (clean file removing hidden slides changes counts per index). */
  animationsChange?: boolean;
  /** O7 applies (fixers). */
  idempotent?: boolean;
  /** O10 applies: report items are checked against the diff. */
  honest?: boolean;
  /** ToolError / PptxError codes that are a fair refusal for a valid deck. */
  allowedCodes?: string[];
  /** Job timeout override in ms (all runs of the job). */
  timeoutMs?: number;
  /** Visually near-identical output expected (O6 pixel diff). */
  nearIdentical?: boolean;
  /** Merge of the deck with itself (the slide count doubles). */
  mergesSelf?: boolean;
}

const items = (r: FixReport): ReportItems => ({ fixed: r.fixed, kept: r.kept, unsure: r.unsure });

const fixRun = async (
  p:
    | Promise<{ bytes: Uint8Array; report: FixReport; changes: unknown[] }>
    | { bytes: Uint8Array; report: FixReport; changes: unknown[] },
): Promise<RunResult> => {
  const r = await p;
  return {
    outputs: [{ name: 'out.pptx', bytes: r.bytes }],
    summary: {
      fixed: r.report.fixed.length,
      kept: r.report.kept.length,
      unsure: r.report.unsure.length,
      changes: r.changes.length,
      notes: r.report.notes.slice(0, 5),
      ...(r.report.ai ? { ai: summariseAi(r.report.ai) } : {}),
    },
    fixed: r.report.fixed.length,
    items: items(r.report),
  };
};

const summariseAi = (ai: unknown): unknown => {
  const a = ai as { decisions?: unknown[]; notes?: string[]; status?: string };
  return {
    decisions: a.decisions?.length ?? 0,
    notes: (a.notes ?? []).slice(0, 3),
    status: a.status,
  };
};

/** Options with the provider key always present, so the MaybeProvider overloads apply. */
const withAi = <T extends object>(
  o: T,
  p: AiProvider | undefined,
): T & { provider: AiProvider | undefined } =>
  p ? { ...o, provider: p, sensitive: true } : { ...o, provider: undefined };

const PLAIN = (): AiProvider | undefined => undefined;
const GOOD = (): AiProvider => fakeProvider('plausible');
const BAD = (): AiProvider => fakeProvider('hostile');

type Mk = () => AiProvider | undefined;

const FIXER = { kind: 'fixer', slides: 'same', idempotent: true, honest: true } as const;

function fixerSpecs(): ToolSpec[] {
  const out: ToolSpec[] = [];
  const add = (tool: string, variant: string, extra: Partial<ToolSpec>, run: ToolSpec['run']) =>
    out.push({ ...FIXER, tool, variant, run, ...extra });
  const each = (variants: Array<[string, Mk]>, fn: (v: string, mk: Mk) => void) =>
    variants.forEach(([v, mk]) => fn(v, mk));
  const RULES_AI: Array<[string, Mk]> = [
    ['rules', PLAIN],
    ['ai', GOOD],
  ];

  each(
    [
      ['rules', PLAIN],
      ['ai', GOOD],
      ['ai-hostile', BAD],
    ],
    (v, mk) =>
      add(
        'makeProfessional',
        v,
        { honest: false, shapesChange: true, reshapesPictures: true },
        async (b) => {
          const p = mk();
          const r = await makeProfessional(b, p ? { provider: p, sensitive: true } : {});
          const t = r.report.totals;
          return {
            outputs: [{ name: 'out.pptx', bytes: r.bytes }],
            summary: {
              totals: t,
              steps: r.report.steps.map((s) => `${s.tool}:${s.status}:${s.fixed.length}`),
              failedNotes: r.report.steps
                .filter((s) => s.status === 'failed')
                .flatMap((s) => s.notes),
              fitExcluded: (r as { fit?: { excluded?: unknown[] } }).fit?.excluded?.length ?? 0,
              ...(r.report.ai ? { ai: summariseAi(r.report.ai) } : {}),
            },
            fixed: t.fixed,
            items: {
              fixed: r.report.steps.flatMap((s) => s.fixed),
              kept: [],
              unsure: [],
            },
          };
        },
      ),
  );
  each(RULES_AI, (v, mk) =>
    add('fixFonts', v, { allowedCodes: ['NO_FONT_TARGET'] }, async (b) => {
      const p = mk();
      const r = await fixFonts(b, p ? { provider: p, sensitive: true } : {});
      const rep = r.report;
      const item = (id: string, reason: string): FixItem => ({
        id,
        slide: 0,
        text: '',
        reason,
        detail: '',
      });
      return {
        outputs: [{ name: 'out.pptx', bytes: r.bytes }],
        summary: {
          fixed: rep.fixed,
          kept: rep.kept.length,
          unsure: rep.unsure.length,
          changes: r.changes.length,
          findings: rep.findings.length,
        },
        fixed: rep.fixed,
        // Fix fonts reports a count only; kept / unsure runs must still be unchanged
        items: {
          fixed: [],
          kept: rep.kept.map((k) => item(k.runId, k.reason)),
          unsure: rep.unsure.map((u) => item(u.id, u.reason)),
        },
      };
    }),
  );
  each(RULES_AI, (v, mk) =>
    add('fixFontSizes', v, {}, (b) => fixRun(fixFontSizes(b, withAi({}, mk())))),
  );
  each(
    [
      ['map', PLAIN],
      ['palette', PLAIN],
      ['ai', GOOD],
    ],
    (v, mk) =>
      add('fixColours', v, {}, (b) =>
        fixRun(
          fixColours(
            b,
            withAi(v === 'palette' ? { map: true, palette: 'ocean' } : { map: true }, mk()),
          ),
        ),
      ),
  );
  each(RULES_AI, (v, mk) =>
    add('fixAlignment', v, {}, (b) => fixRun(fixAlignment(b, withAi({}, mk())))),
  );
  each(
    [
      ['rules', PLAIN],
      ['noPpi', PLAIN],
      ['ai', GOOD],
    ],
    (v, mk) =>
      add('fixStretchedImages', v, { reshapesPictures: true }, (b) =>
        fixRun(fixStretchedImages(b, withAi(v === 'noPpi' ? { minPpi: 1 } : {}, mk()))),
      ),
  );
  const footer = {
    add: { slideNumber: true, skipTitleSlides: true },
    all: {
      slideNumber: true,
      date: true,
      footerText: 'Company confidential',
      skipTitleSlides: true,
    },
    remove: { slideNumber: false, date: false, footerText: null },
  } as const;
  for (const [v, o] of Object.entries(footer))
    add('fixFooter', v, { shapesChange: true }, (b) =>
      fixRun(fixFooter(b, withAi({ ...o }, undefined))),
    );
  add('fixFooter', 'ai', { shapesChange: true }, (b) =>
    fixRun(fixFooter(b, withAi({ ...footer.add }, GOOD()))),
  );
  for (const [v, to, mk] of [
    ['to16x9', '16:9', PLAIN],
    ['to4x3', '4:3', PLAIN],
    ['ai', '16:9', GOOD],
  ] as const)
    add('convertSlideSize', v, { idempotent: true }, (b) =>
      fixRun(convertSlideSize(b, withAi({ to }, mk()))),
    );
  each(RULES_AI, (v, mk) =>
    add('fixCanvaExport', v, { shapesChange: true }, (b) =>
      fixRun(fixCanvaExport(b, withAi({}, mk()))),
    ),
  );
  each(RULES_AI, (v, mk) =>
    add('checkAccessibility', v, {}, async (b) => {
      const r = await checkAccessibility(b, withAi({}, mk()));
      const base = await fixRun(r);
      return { ...base, summary: { ...base.summary, issues: r.issues.length } };
    }),
  );
  // Find & replace: plain word, a regex that changes numbers on purpose, a runaway pattern
  const queries: Array<[string, FindQuery, string]> = [
    ['plain', { text: 'the', wholeWord: true }, 'THE'],
    ['regex', { text: '(\\d+)%', regex: true }, '$1 per cent'],
    ['runaway', { text: '(\\w+\\s?)+$', regex: true }, 'x'],
  ];
  for (const [v, q, rep] of queries)
    add(
      'findReplace',
      v,
      {
        tokensChange: true,
        textChange: true,
        notesChange: true,
        idempotent: false,
        allowedCodes: ['SEARCH_TIMEOUT', 'INVALID_QUERY'],
        // the runaway pattern is expected to hit the engine budget; a hang is reported at 30 s
        ...(v === 'runaway' ? { timeoutMs: 30_000 } : {}),
      },
      async (b) => {
        const deck = loadDeck(openPackage(b));
        const found = findInDeck(deck, q);
        const r = replaceMatches(
          b,
          q,
          found.matches.map((m) => m.id),
          rep,
        );
        return {
          outputs: [{ name: 'out.pptx', bytes: r.bytes }],
          summary: {
            matches: found.matches.length,
            truncated: found.truncated,
            replaced: r.replaced,
          },
          fixed: r.replaced,
          items: items(r.report),
        };
      },
    );
  add(
    'spellFix',
    'first',
    { textChange: true, notesChange: true, idempotent: false },
    async (b) => {
      const check = checkSpelling(b, { speller: enGB, variant: 'en-GB' });
      const item = check.items.find((i) => i.fix && i.suggestions.length);
      if (!item)
        return {
          outputs: [{ name: 'out.pptx', bytes: b.slice() }],
          summary: { items: check.items.length, applied: false },
          fixed: 0,
        };
      const r = applySpellingFix(b, item.fix!, item.suggestions[0]!.replacement);
      return {
        outputs: [{ name: 'out.pptx', bytes: r.bytes }],
        summary: { items: check.items.length, applied: item.id, replaced: r.replaced },
        fixed: r.replaced,
        items: items(r.report),
      };
    },
  );
  return out;
}

const AI = { kind: 'ai', slides: 'same', textChange: true, honest: true } as const;

function aiSpecs(): ToolSpec[] {
  const out: ToolSpec[] = [];
  const add = (tool: string, variant: string, extra: Partial<ToolSpec>, run: ToolSpec['run']) =>
    out.push({ ...AI, tool, variant, run, ...extra });
  for (const [v, mk] of [
    ['plausible', GOOD],
    ['hostile', BAD],
  ] as const) {
    add('tightenText', v, {}, (b) => fixRun(tightenText({ deck: b, provider: mk() })));
    add('changeTone', v, {}, (b) =>
      fixRun(changeTone({ deck: b, provider: mk(), options: { tone: 'formal' } })),
    );
    add('betterTitles', v, {}, (b) => fixRun(betterTitles({ deck: b, provider: mk() })));
    add('generateAltText', v, { textChange: false }, (b) =>
      fixRun(generateAltText({ deck: b, provider: mk() })),
    );
    add('generateSpeakerNotes', v, { textChange: false, notesChange: true }, (b) =>
      fixRun(generateSpeakerNotes({ deck: b, provider: mk() })),
    );
    // the fixed item is the source table, which stays as it is (the chart is new)
    add('dataToChart', v, { textChange: false, shapesChange: true, honest: false }, (b) =>
      fixRun(dataToChart({ deck: b, provider: mk() })),
    );
  }
  for (const to of ['fr', 'de', 'ar', 'hi', 'ja'] as const)
    add('translateDeck', to, { notesChange: true }, (b) =>
      fixRun(translateDeck({ deck: b, provider: GOOD(), options: { to } })),
    );
  add('translateDeck', 'fr-hostile', { notesChange: true }, (b) =>
    fixRun(translateDeck({ deck: b, provider: BAD(), options: { to: 'fr' } })),
  );
  return out;
}

/** Hash of a report, streamed per key so very large reports do not exceed the string limit. */
const digestOf = (x: unknown): string => {
  const h = createHash('sha1');
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) {
      h.update('[');
      for (const e of v) walk(e);
      h.update(']');
    } else if (v && typeof v === 'object') {
      for (const [k, e] of Object.entries(v)) {
        h.update(k);
        walk(e);
      }
    } else h.update(`${typeof v}:${String(v)};`);
  };
  walk(x);
  return h.digest('hex');
};

function checkSpecs(): ToolSpec[] {
  const C = { kind: 'check', slides: 'none' } as const;
  return [
    {
      ...C,
      tool: 'scanDeck',
      variant: 'default',
      run: async (b) => {
        const r = scanDeck(b);
        return {
          outputs: [],
          summary: { score: r.score, issues: r.issues.length },
          digest: digestOf(r),
        };
      },
    },
    ...(
      [
        ['self', PLAIN],
        ['other', PLAIN],
        ['ai', GOOD],
      ] as const
    ).map(([v, mk]): ToolSpec => ({
      ...C,
      tool: 'checkBrand',
      variant: v,
      run: async (b, ctx) => {
        const kit = brandKitFromDeck(v === 'other' ? await ctx.other() : b);
        const r = await checkBrand(b, kit, withAi({}, mk()));
        return {
          outputs: [],
          summary: { deviations: r.deviations.length },
          digest: digestOf(r.deviations),
        };
      },
    })),
    ...(
      [
        ['dict', PLAIN],
        ['ai', GOOD],
      ] as const
    ).map(([v, mk]): ToolSpec => ({
      ...C,
      tool: 'checkSpelling',
      variant: v,
      run: async (b) => {
        const r = await checkSpelling(
          b,
          withAi({ speller: enGB, variant: 'en-GB' as const }, mk()),
        );
        return {
          outputs: [],
          summary: { items: r.items.length, truncated: r.truncated, words: r.words },
          digest: digestOf(r.items.map((i) => [i.id, i.occurrences, i.ai?.decision])),
        };
      },
    })),
  ];
}

function fileSpecs(): ToolSpec[] {
  const F = { kind: 'file', nearIdentical: true } as const;
  const out: ToolSpec[] = [];
  for (const [v, o] of [
    ['default', {}],
    ['all', { notes: true, title: true, hiddenSlides: true, hyperlinks: true }],
  ] as const)
    out.push({
      ...F,
      tool: 'cleanFile',
      variant: v,
      slides: v === 'all' ? 'fewer' : 'same',
      notesChange: v === 'all',
      animationsChange: v === 'all',
      idempotent: true,
      run: async (b) => {
        const r = cleanFile(b, { fileName: 'deck.pptx', ...o });
        return { outputs: [{ name: r.fileName, bytes: r.bytes }], summary: { report: r.report } };
      },
    });
  const modes = {
    every3: { by: 'every', size: 3 },
    ranges: { by: 'ranges', ranges: '1-2, 3' },
    sections: { by: 'sections' },
    each: { by: 'each' },
  } as const;
  for (const [v, mode] of Object.entries(modes))
    out.push({
      ...F,
      tool: 'splitDeck',
      variant: v,
      slides: 'split',
      allowedCodes: ['INVALID_OPTION'],
      run: async (b) => {
        const r = splitDeck(b, { fileName: 'deck.pptx', mode });
        return {
          outputs: r.files.map((f) => ({ name: f.name, bytes: f.bytes })),
          summary: { parts: r.report.parts.length },
          parts: r.report.parts.map((p) => p.slides),
        };
      },
    });
  out.push({
    ...F,
    tool: 'mergeDecks',
    variant: 'withClean',
    slides: 'merge',
    run: async (b, ctx) => {
      const r = mergeDecks([
        { name: 'deck.pptx', bytes: b },
        { name: 'other.pptx', bytes: await ctx.other() },
      ]);
      return {
        outputs: [{ name: r.fileName, bytes: r.bytes }],
        summary: { notes: r.report.notes?.map((n: { code: string }) => n.code) },
      };
    },
  });
  out.push({
    ...F,
    tool: 'mergeDecks',
    variant: 'self',
    slides: 'merge',
    mergesSelf: true,
    allowedCodes: ['INVALID_OPTION'], // a deck with no slides, twice
    run: async (b) => {
      // the same deck twice: one shared design, every slide verified
      const r = mergeDecks([
        { name: 'deck.pptx', bytes: b },
        { name: 'again.pptx', bytes: b },
      ]);
      return {
        outputs: [{ name: r.fileName, bytes: r.bytes }],
        summary: {
          sharedDesigns: r.report.sharedDesigns,
          notes: r.report.notes.map((n) => n.code),
        },
      };
    },
  });
  out.push({
    ...F,
    tool: 'extractContent',
    variant: 'markdown',
    slides: 'none',
    run: async (b) => {
      const r = extractContent(b, { fileName: 'deck.pptx' });
      const text = r.files
        .filter((f) => /text|markdown/.test(f.contentType))
        .map((f) => new TextDecoder().decode(f.bytes))
        .join('\n');
      return {
        outputs: [],
        summary: { files: r.files.length },
        text,
        digest: r.files.map((f) => `${f.name}:${f.bytes.length}`).join(','),
      };
    },
  });
  for (const level of ['balanced', 'smaller', 'best'] as const)
    out.push({
      ...F,
      tool: 'compressDeck',
      variant: level,
      slides: 'same',
      mediaChange: true,
      idempotent: true,
      run: async (b) => {
        const r = await compressDeck(b, { fileName: 'deck.pptx', level }, nodeCodec);
        return {
          outputs: [{ name: r.fileName, bytes: r.bytes }],
          summary: {
            before: b.length,
            after: r.bytes.length,
            images: r.report.images?.length,
            skipped: r.report.skipped?.length,
          },
        };
      },
    });
  out.push({
    ...F,
    tool: 'createPictureDeck',
    variant: 'media',
    slides: 'picture',
    nearIdentical: false,
    allowedCodes: ['INVALID_OPTION', 'OP_INVALID'],
    run: async (b) => {
      const r = extractContent(b, { fileName: 'deck.pptx', text: false, notes: false });
      const pages = [];
      for (const f of r.files) {
        if (f.contentType !== 'image/png' && f.contentType !== 'image/jpeg') continue;
        try {
          const img = nodeCodec.decode(f.bytes, f.contentType) as { width: number; height: number };
          pages.push({
            image: {
              bytes: f.bytes,
              contentType: f.contentType as 'image/png' | 'image/jpeg',
              widthPx: img.width,
              heightPx: img.height,
            },
            notes: `From ${f.name}`,
          });
        } catch {
          // images the Node codec cannot read are skipped (the web codec differs)
        }
      }
      if (!pages.length) return { outputs: [], summary: { pages: 0 } };
      const bytes = createPictureDeck({
        slideSize: { cx: 12192000, cy: 6858000 },
        pages,
        title: 'Pictures',
      });
      return {
        outputs: [{ name: 'pictures.pptx', bytes }],
        summary: { pages: pages.length },
        parts: [pages.map((_, i) => i + 1)],
      };
    },
  });
  return out;
}

export const TOOLS: ToolSpec[] = [...fixerSpecs(), ...aiSpecs(), ...checkSpecs(), ...fileSpecs()];

export const toolKey = (t: Pick<ToolSpec, 'tool' | 'variant'>): string => `${t.tool}:${t.variant}`;

export function findTool(key: string): ToolSpec {
  const t = TOOLS.find((x) => toolKey(x) === key);
  if (!t) throw new Error(`unknown tool ${key}`);
  return t;
}
