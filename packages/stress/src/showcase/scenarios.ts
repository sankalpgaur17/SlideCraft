// The showcase scenarios, in the order the home page hero plays them (strongest first; the same
// tool never twice in a row, also across the loop). Adding one (e.g. Infographics or Add images,
// see docs/showcase.md) is one entry here, one before deck in decks.ts and one manifest line in
// apps/web/src/lib/showcase.ts.
import {
  buildInfographic,
  convertSlideSize,
  dataToChart,
  FakeProvider,
  fixAlignment,
  fixColours,
  fixFonts,
  fixStretchedImages,
  makeProfessional,
  proposeInfographic,
  tightenText,
  translateDeck,
} from '@slidecraft/tools';
import type { AiRequest, AiResponse } from '@slidecraft/tools';
import {
  alignBefore,
  BRAND_ACCENTS,
  chartBefore,
  clutterBefore,
  coloursBefore,
  crowdedBefore,
  fontsBefore,
  HINDI,
  processBefore,
  stretchBefore,
  TIGHTEN,
  tightenBefore,
  translateBefore,
  wideBefore,
} from './decks.js';

export interface ToolOutput {
  bytes: Uint8Array;
  report: unknown;
}

export interface Scenario {
  /** File name stem and manifest id (stable: the site links thumbnails by it). */
  id: string;
  /** `fix`: rules only; `ai`: an AI tool run with a scripted AI answer. */
  kind: 'fix' | 'ai';
  /** Aspect of the before slide (only 4:3 to 16:9 starts from 4:3). */
  beforeAspect?: '4:3';
  before: () => Promise<Uint8Array>;
  /** Our own tool's output on the before deck. */
  after: (before: Uint8Array) => Promise<ToolOutput> | ToolOutput;
}

/** Scripted AI answers: fixed rewrites, a Hindi text, a column chart and AI check approvals. */
function scriptedAi(): FakeProvider {
  return new FakeProvider((req: AiRequest): AiResponse => {
    if (req.task === 'reviewFix')
      return {
        output: { summary: 'Fonts, sizes and colours are now consistent', revert: [] },
        usage: { inputTokens: 0, outputTokens: 0 },
        model: 'scripted',
      };
    const items = ((req.input as { items?: Array<{ id: string; text?: string }> }).items ??
      []) as Array<{ id: string; text?: string }>;
    const out = items.flatMap((it): Array<Record<string, unknown>> => {
      if (req.task === 'translate') {
        const text = HINDI[it.text ?? ''];
        if (!text) throw new Error(`no Hindi text for "${it.text}"`);
        return [{ id: it.id, text, keep: [] }];
      }
      if (req.task === 'infographic') {
        // one item per "Step: what happens" bullet: the words before the colon are the label,
        // the rest is copied as the detail
        const paras = (it as unknown as { paragraphs: Array<{ id: string; text: string }> })
          .paragraphs;
        return [
          {
            id: it.id,
            items: paras.map((p) => {
              const [label, ...rest] = p.text.split(': ');
              return { paragraphs: [p.id], label, detail: rest.join(': '), value: '', group: 0 };
            }),
            groupTitles: [],
            centre: '',
          },
        ];
      }
      if (req.task === 'tightenText') {
        // the card's short caption is already tight: the AI returns it unchanged
        return [{ id: it.id, text: TIGHTEN[it.text ?? ''] ?? it.text }];
      }
      // AI check: approve every action the rules planned and asked about
      if (req.task === 'judgeItems')
        return [{ id: it.id, decision: 'apply', reason: 'Looks like an accident' }];
      if (req.task === 'dataToChart')
        return [
          {
            id: it.id,
            suitable: true,
            chartType: 'column',
            grouping: 'clustered',
            title: '',
            categoriesIn: 'firstColumn',
            reason: 'Two years compared by quarter',
          },
        ];
      return [];
    });
    return {
      output: { items: out },
      usage: { inputTokens: 0, outputTokens: 0 },
      model: 'scripted',
    };
  });
}

/** The fonts picked in the tool (the page lets people change the suggested pair). */
const INTER = { heading: 'Inter', body: 'Inter' };

/** Infographics: the AI maps the slide's bullets into process steps; the engine builds them. */
async function infographic(b: Uint8Array): Promise<ToolOutput> {
  const proposal = await proposeInfographic(b, 1, 'process', scriptedAi());
  if (proposal.by !== 'ai') throw new Error(`infographic: AI answer refused (${proposal.notes})`);
  return buildInfographic(b, proposal.plan, { mode: 'replace' });
}

export const SCENARIOS: readonly Scenario[] = [
  {
    id: '11-infographic',
    kind: 'ai',
    before: processBefore,
    after: infographic,
  },
  {
    id: '02-crowded',
    kind: 'fix',
    before: crowdedBefore,
    after: (b) => makeProfessional(b, { fonts: INTER }),
  },
  {
    id: '10-colours',
    kind: 'fix',
    before: coloursBefore,
    after: (b) => fixColours(b, { palette: { accents: BRAND_ACCENTS } }),
  },
  {
    id: '05-chart',
    kind: 'ai',
    before: chartBefore,
    after: (b) => dataToChart({ deck: b, provider: scriptedAi(), options: { replaceTable: true } }),
  },
  {
    id: '01-fonts',
    kind: 'fix',
    before: fontsBefore,
    after: (b) => fixFonts(b, { choice: INTER }),
  },
  {
    id: '06-translate',
    kind: 'ai',
    before: translateBefore,
    after: (b) => translateDeck({ deck: b, provider: scriptedAi(), options: { to: 'hi' } }),
  },
  {
    id: '04-stretched',
    kind: 'fix',
    before: stretchBefore,
    after: (b) => fixStretchedImages(b, {}),
  },
  {
    id: '08-cleanup',
    kind: 'fix',
    before: clutterBefore,
    // AI check on (scripted approvals): the cards are further off than the rules snap alone
    after: (b) => makeProfessional(b, { fonts: INTER, provider: scriptedAi() }),
  },
  {
    id: '09-tighten',
    kind: 'ai',
    before: tightenBefore,
    after: (b) => tightenText({ deck: b, provider: scriptedAi(), options: { strength: 'strong' } }),
  },
  {
    id: '03-alignment',
    kind: 'fix',
    before: alignBefore,
    after: (b) => fixAlignment(b, { tolerance: Math.round(0.1 * 914400), provider: scriptedAi() }),
  },
  {
    id: '07-widescreen',
    kind: 'fix',
    beforeAspect: '4:3',
    before: wideBefore,
    after: (b) => convertSlideSize(b, { to: '16:9' }),
  },
];
