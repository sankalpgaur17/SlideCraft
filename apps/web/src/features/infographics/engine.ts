import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import {
  buildInfographic,
  chooseInfographics,
  frameFor,
  LAYOUT_IDS,
  polishInfographic,
  proposeInfographic,
  rankLayoutsFitted,
  readSlideContent,
  rulesMapping,
  styleFor,
} from '@slidecraft/tools';
import type { AiImage, LayoutId, Mapping } from '@slidecraft/tools';
import { renderSlideToBlob } from '@slidecraft/render';
import { GatewayProvider, runDeadline } from '../ai-tools/gateway';
import type { InfoJob, InfoSlideLine, InfoSummary } from './protocol';

/** AI failures the page must show (no pass, plan too low, AI off); others fall back to rules. */
const SHOWN = new Set([
  'AI_NOT_SWITCHED_ON',
  'PASS_REQUIRED',
  'PLAN_TOO_LOW',
  'PASS_EXPIRED',
  'LIMIT_REACHED',
]);

export interface InfoDeps {
  fetch?: (input: string, init: RequestInit) => Promise<Response>;
  now?: () => number;
}

/** A slide of a deck as a small JPEG for the AI (null where the browser cannot draw it). */
async function pictureOf(bytes: Uint8Array, slide: number): Promise<AiImage | null> {
  const deck = loadDeck(openPackage(bytes));
  const { blob } = await renderSlideToBlob(deck, slide, {
    width: 900,
    type: 'image/jpeg',
    quality: 0.8,
  });
  const data = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < data.length; i += 0x8000)
    bin += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return { mediaType: 'image/jpeg', dataBase64: btoa(bin) };
}

/** Runs one Infographics job in the worker. */
export async function runInfoJob(
  job: InfoJob,
  deps: InfoDeps,
): Promise<{ summary: InfoSummary; bytes: Uint8Array | null }> {
  switch (job.tool) {
    case 'infoRead': {
      const deck = loadDeck(openPackage(job.file.bytes));
      const slides: InfoSlideLine[] = deck.slides.map((_, i) => {
        const c = readSlideContent(deck, i + 1);
        return {
          slide: i + 1,
          title: c.title,
          paragraphs: c.paragraphs.length,
          first: c.paragraphs[0]?.text ?? '',
          best:
            c.paragraphs.length >= 2
              ? (rankLayoutsFitted(deck, c).find((f) => f.fits)?.layout ?? null)
              : null,
        };
      });
      return { summary: { tool: 'infoRead', slides }, bytes: null };
    }
    case 'infoSlide': {
      const deck = loadDeck(openPackage(job.file.bytes));
      const c = readSlideContent(deck, job.slide);
      const mappings = Object.fromEntries(LAYOUT_IDS.map((l) => [l, rulesMapping(c, l)])) as Record<
        LayoutId,
        Mapping
      >;
      return {
        summary: {
          tool: 'infoSlide',
          detail: {
            slide: job.slide,
            title: c.title,
            paragraphs: c.paragraphs,
            fits: rankLayoutsFitted(deck, c),
            mappings,
            frames: { add: frameFor(deck, c, 'add'), replace: frameFor(deck, c, 'replace') },
            style: styleFor(deck, c),
            slideSize: deck.slideSize,
          },
        },
        bytes: null,
      };
    }
    case 'infoChoose': {
      const provider = job.ai
        ? new GatewayProvider(job.ai, deps.fetch, runDeadline(deps.now))
        : null;
      const c = await chooseInfographics(job.file.bytes, job.slide, provider, {
        ...(job.maxItems ? { maxItems: job.maxItems } : {}),
        render: pictureOf,
      });
      if (c.ai.failed && provider?.lastError && SHOWN.has(provider.lastError.code))
        throw provider.lastError;
      return {
        summary: {
          tool: 'infoChoose',
          by: c.by,
          kind: c.kind,
          noneFit: c.noneFit,
          noneReason: c.noneReason,
          suggestions: c.suggestions,
          notes: c.notes,
          usage: {
            calls: c.ai.usage.calls,
            tokens: c.ai.usage.inputTokens + c.ai.usage.outputTokens,
          },
        },
        bytes: null,
      };
    }
    case 'infoPlan': {
      const provider = job.ai
        ? new GatewayProvider(job.ai, deps.fetch, runDeadline(deps.now))
        : null;
      const p = await proposeInfographic(job.file.bytes, job.slide, job.layout, provider, {
        maxItems: job.maxItems,
      });
      if (p.ai.failed && provider?.lastError && SHOWN.has(provider.lastError.code))
        throw provider.lastError;
      return {
        summary: {
          tool: 'infoPlan',
          plan: p.plan,
          by: p.by,
          left: p.left,
          notes: p.notes,
          usage: {
            calls: p.ai.usage.calls,
            tokens: p.ai.usage.inputTokens + p.ai.usage.outputTokens,
          },
        },
        bytes: null,
      };
    }
    case 'infoApply': {
      const r = buildInfographic(job.file.bytes, job.plan, {
        mode: job.mode,
        palette: job.palette,
      });
      let bytes = r.bytes;
      let polish: { sentences: string[]; note: string | null } | null = null;
      if (job.ai) {
        // the AI's last look at the drawn slide: safe edits only, never a failure for the user
        const provider = new GatewayProvider(job.ai, deps.fetch, runDeadline(deps.now));
        const p = await polishInfographic(bytes, r.slide, provider, { render: pictureOf });
        bytes = p.bytes;
        polish = { sentences: p.sentences, note: p.note };
        if (provider.lastError && SHOWN.has(provider.lastError.code) && !p.changed) polish = null;
      }
      return {
        summary: { tool: 'infoApply', report: r.report, slide: r.slide, polish },
        bytes,
      };
    }
  }
}
