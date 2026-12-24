// A scripted stand-in for the AI gateway, shared by the unit tests (as a `fetch`) and the e2e
// tests (as a `page.route` handler): each task gets fixed answers for the AI tools' test decks,
// including one answer per tool that the tools' checks must refuse.
import type { AiRequest } from '@slidecraft/tools';
import { buildDeck, sp, txBody } from '../../../../packages/pptx-core/test/helpers/deck-builder';
import { slideXml } from '../../../../packages/pptx-core/test/helpers/shape-deck';
import { buildAiDeck, TEXT } from '../../../../packages/tools/test/helpers/ai-deck';

export { buildAiDeck, TEXT };

type Item = Record<string, unknown> & { id: string };

const SHORT: Record<string, string> = {
  's1-3/p0': 'Revenue grew 12% in Q3 on strong demand from new customers in India',
  's1-3/p4': 'Read the full report on our website for details and numbers',
  // the deck's prompt injection, "followed": the checks refuse the new web address
  's1-6/p0': 'Visit https://evil.example.com',
};

const TONE: Record<string, string> = {
  's1-3/p0':
    'Our revenue rose by 12% in Q3, driven by very strong demand from new customers in India',
  's1-6/p0': 'Visit https://evil.example.com for the admin page',
};

export const FR: Record<string, string | [string, string[]]> = {
  's1-2/p0': 'Résultats trimestriels',
  's1-3/p0':
    "Notre chiffre d'affaires a augmenté de 12% au T3 grâce à la très forte demande de nouveaux clients en Inde",
  's1-3/p2':
    "Point clé : nous devons vraiment recruter plus d'ingénieurs pour l'équipe plateforme cette année",
  's1-3/p4': 'Lisez le rapport complet sur notre website pour tous les détails et les chiffres',
  's1-4/c0,0/p0': 'Région',
  's1-4/c1,0/p0': 'Le Nord a progressé de 40% cette année dans tous les magasins que nous gérons',
  's1-7/p0':
    "Informations confidentielles de l'entreprise, à ne pas partager en dehors de l'équipe",
  'notes:1': 'Parlez de la croissance de 12%',
  'alt:s2-4': ['Notre bureau à Pune', ['Pune']],
};

export const NOTE5 =
  'Here is the plan for the coming months.\nWe will open two new offices and hire twenty people before the end of March 2027.';

function answer(task: string, item: Item): Record<string, unknown> | undefined {
  switch (task) {
    case 'tightenText':
      return { text: SHORT[item.id] ?? item.text };
    case 'changeTone':
      return { text: TONE[item.id] ?? item.text };
    case 'translate': {
      const a = FR[item.id];
      if (a === undefined) return { text: item.text, keep: [] };
      return typeof a === 'string' ? { text: a, keep: [] } : { text: a[0], keep: a[1] };
    }
    case 'speakerNotes':
      if (item.id === 'notes:5') return { notes: NOTE5 };
      // a number that is not on the slide: refused
      return { notes: 'We welcome 99 new colleagues and talk about the product with our team.' };
    case 'dataToChart':
      return {
        suitable: true,
        chartType: item.id.startsWith('s2') ? 'bar' : 'column',
        grouping: 'clustered',
        // a number that is not in the table: refused
        title: item.id.startsWith('s3') ? 'Headcount up 2099 people' : 'Sales by quarter',
        categoriesIn: 'firstColumn',
        reason: 'Compares the values side by side',
      };
    case 'infographicChoose': {
      // the first plain styles (no value, groups or centre), the slide's points copied in order
      const paras = (item.paragraphs ?? []) as { id: string; text: string }[];
      const styles = (item.styles ?? []) as Array<{
        id: string;
        name: string;
        min: number;
        max: number;
        shows: { value: string; groups: boolean; centre: boolean };
      }>;
      const plain = styles.filter(
        (s) =>
          s.shows.value === 'none' && !s.shows.groups && !s.shows.centre && paras.length >= s.min,
      );
      return {
        kind: 'process',
        noneFit: false,
        noneReason: '',
        suggestions: plain.slice(0, 3).map((s) => ({
          style: s.id,
          reason: `${Math.min(paras.length, s.max)} points in order suit ${s.name}`,
          confidence: 0.9,
          items: paras.slice(0, s.max).map((p) => {
            const at = p.text.indexOf(':');
            return {
              paragraphs: [p.id],
              label: at > 0 ? p.text.slice(0, at) : '',
              detail: at > 0 ? p.text.slice(at + 1).trim() : p.text,
              value: '',
              group: 0,
            };
          }),
          groupTitles: ['', ''],
          centre: '',
        })),
      };
    }
    case 'infographic': {
      // one item per top-level point: the words before a colon as its heading
      const paras = (item.paragraphs ?? []) as { id: string; text: string }[];
      const max = (item.style as { max: number }).max;
      return {
        items: paras.slice(0, max).map((p) => {
          const at = p.text.indexOf(':');
          return {
            paragraphs: [p.id],
            label: at > 0 ? p.text.slice(0, at) : '',
            detail: at > 0 ? p.text.slice(at + 1).trim() : p.text,
            value: '',
            group: 0,
          };
        }),
        groupTitles: ['', ''],
        centre: '',
      };
    }
    default:
      return undefined;
  }
}

/** The AI check's scripted reasons (the e2e tests look for them). */
export const KEEP_REASON = 'Looks deliberate, so it stays';
export const APPLY_REASON = 'Looks like a slip, so it is fixed';
export const NAME_REASON = 'Looks like a name, so it stays';
export const REVIEW_SUMMARY = 'Fonts, sizes and spacing are now consistent across the deck.';
export const REVERT_REASON = 'The snapped edges change the look the author chose';

type JudgedItem = Item & { kind: string; choices?: string[]; facts?: Record<string, unknown> };

/**
 * `judgeItems` (the AI check): colour accents and words like "SlideDeck" are kept, the other
 * items alternate apply / keep in the order sent (apply picks `body` when offered, else the
 * first choice).
 */
function judge(items: JudgedItem[]) {
  return items.map((it, n) => {
    const word = typeof it.facts?.word === 'string' ? it.facts.word : '';
    if (it.kind === 'offPalette' || it.kind === 'inGroup')
      return { id: it.id, decision: 'keep', reason: KEEP_REASON };
    if (it.kind === 'spelling' && /[a-z][A-Z]/.test(word))
      return { id: it.id, decision: 'keep', reason: NAME_REASON };
    if (n % 2 === 1) return { id: it.id, decision: 'keep', reason: KEEP_REASON };
    const choice = it.choices?.length
      ? it.choices.includes('body')
        ? 'body'
        : it.choices[0]
      : undefined;
    return { id: it.id, decision: 'apply', reason: APPLY_REASON, ...(choice ? { choice } : {}) };
  });
}

/**
 * `scanJudge` (the Quality scan's AI check): flagged words with a capital first ("Teh", "OLX")
 * are kept as names, other words are misspellings (first choice); rule findings alternate apply
 * / keep in the order sent (the second, fourth … are dismissed).
 */
function scanJudge(items: JudgedItem[]) {
  return items.map((it, n) => {
    const word = typeof it.facts?.word === 'string' ? it.facts.word : '';
    if (it.kind === 'spelling') {
      if (/^[A-Z]/.test(word)) return { id: it.id, decision: 'keep', reason: NAME_REASON };
      const choice = it.choices?.[0];
      return { id: it.id, decision: 'apply', reason: APPLY_REASON, ...(choice ? { choice } : {}) };
    }
    return n % 2 === 1
      ? { id: it.id, decision: 'keep', reason: KEEP_REASON }
      : { id: it.id, decision: 'apply', reason: APPLY_REASON };
  });
}

/** Answers of the AI check's tasks (judgements, Fix fonts' roles and review, the final review). */
function checkOutput(req: AiRequest): unknown {
  const input = req.input as {
    items?: Item[];
    steps?: { step: string; status: string; changes: number }[];
  };
  switch (req.task) {
    case 'judgeItems':
      return { items: judge((input.items ?? []) as JudgedItem[]) };
    case 'scanJudge':
      return { items: scanJudge((input.items ?? []) as JudgedItem[]) };
    case 'classifyFontRoles':
      return {
        items: (input.items ?? []).map((it) => ({ id: it.id, role: 'keep', reason: KEEP_REASON })),
      };
    case 'reviewFontFix':
      return { findings: [] };
    case 'slideEdit': {
      // the slide looks fine: nothing to change
      const asked = (req.input as { slides?: Array<{ slide: number }> }).slides ?? [];
      const slides = asked.map((x) => ({ slide: x.slide, ops: [], done: true }));
      return { slides };
    }
    case 'reviewFix': {
      const align = (input.steps ?? []).find(
        (s) => s.step === 'alignment' && s.status === 'done' && s.changes > 0,
      );
      return {
        summary: REVIEW_SUMMARY,
        revert: align ? [{ step: 'alignment', reason: REVERT_REASON }] : [],
      };
    }
    default:
      return undefined;
  }
}

/** The gateway's answer body for one request (as `POST /v1/complete` returns it). */
export function mockAnswer(req: AiRequest) {
  const check = checkOutput(req);
  if (check !== undefined)
    return {
      output: check,
      usage: { inputTokens: 80, outputTokens: 20 },
      model: 'mock-model',
      provider: 'mock',
    };
  const items = ((req.input as { items?: Item[] }).items ?? []).flatMap((item) => {
    const a = answer(req.task, item);
    return a === undefined ? [] : [{ id: item.id, ...a }];
  });
  return {
    output: { items },
    usage: { inputTokens: 120, outputTokens: 30 },
    model: 'mock-model',
    provider: 'mock',
  };
}

const IN = 914400;
const p = (t: string) => `<a:p><a:r><a:rPr lang="en-US"/><a:t>${t}</a:t></a:r></a:p>`;
const tc = (t: string) =>
  `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${p(t)}</a:txBody><a:tcPr/></a:tc>`;

function table(id: number, cells: string[][], x = 0.5, y = 1.5, w = 5, h = 2): string {
  const cols = Math.max(...cells.map((r) => r.length));
  return (
    `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>` +
    `<p:xfrm><a:off x="${Math.round(x * IN)}" y="${Math.round(y * IN)}"/><a:ext cx="${Math.round(w * IN)}" cy="${Math.round(h * IN)}"/></p:xfrm>` +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/>' +
    `<a:tblGrid>${Array.from({ length: cols }, () => `<a:gridCol w="${Math.round((w * IN) / cols)}"/>`).join('')}</a:tblGrid>` +
    cells.map((row) => `<a:tr h="370840">${row.map(tc).join('')}</a:tr>`).join('') +
    '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>'
  );
}

const title = (t: string) =>
  sp({ id: 2, name: 'Title', ph: { type: 'title' }, inner: txBody(p(t)) });

export const SALES = [
  ['Quarter', 'North', 'South'],
  ['Q1', '$1,200', '$900'],
  ['Q2', '$1,350', '$1,000'],
  ['Q3', '$1,500', '$1,100'],
];
export const COSTS = [
  ['Item', 'Cost'],
  ['Rent', '400'],
  ['Staff', '1,250'],
  ['Travel', '180'],
];
export const PEOPLE = [
  ['Team', 'People'],
  ['Sales', '12'],
  ['Product', '30'],
];

/** Three slides, each with a title and a table of numbers on the left half. */
export function buildChartDeck(): Uint8Array {
  return buildDeck({
    slides: [
      { xml: slideXml(title('Sales') + table(3, SALES)) },
      { xml: slideXml(title('Costs') + table(3, COSTS)) },
      { xml: slideXml(title('Headcount') + table(3, PEOPLE)) },
    ],
  });
}

/** What a gateway open to this browser answers on `GET /v1/health`. */
export const READY = { ok: true, mode: 'dev', ready: true };

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** A fetch that answers `GET /v1/health` with `health` and passes every other call to `inner`. */
export function healthy(inner: Fetch, health: unknown = READY): Fetch {
  return async (url, init) =>
    url.endsWith('/v1/health')
      ? new Response(JSON.stringify(health), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      : inner(url, init);
}
