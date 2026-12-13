import { FakeProvider } from '@slidecraft/tools/ai';
import type { AiRequest, AiResponse } from '@slidecraft/tools/ai';

type Item = Record<string, unknown> & { id: string };

const facts = (t: string): string =>
  (t.match(/\d[\d,.]*\d|\d|https?:\/\/\S+[^\s.]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []).join(' ');

/** Plausible answers per task, so the real tools run end to end without a network. */
export function fakeAnswer(req: AiRequest): AiResponse {
  const items = ((req.input as { items?: Item[] }).items ?? []) as Item[];
  const answer = (i: Item): Record<string, unknown> => {
    const text = String(i.text ?? i.title ?? '');
    switch (req.task) {
      case 'tightenText':
        return { id: i.id, text: text.replace(/\b(?:mainly |basically |very |really )/g, '') };
      case 'changeTone':
        return { id: i.id, text: text.replace(/^Hey folks, /, 'Please note: ') };
      case 'betterTitles':
        return { id: i.id, text: text === 'Results' ? 'Revenue up 12%' : text };
      case 'translate':
        return { id: i.id, text: `यह अनुवाद है ${facts(text)}`.trim(), keep: i.keep ?? [] };
      case 'altText':
        return { id: i.id, decorative: false, text: 'Blue bars rising over four quarters' };
      case 'speakerNotes':
        return {
          id: i.id,
          notes: 'Walk the audience through the main point of this slide and pause for questions.',
        };
      case 'dataToChart':
        return {
          id: i.id,
          suitable: true,
          chartType: 'column',
          grouping: 'clustered',
          title: '',
          categoriesIn: 'firstColumn',
          reason: 'Compares values across rows',
        };
      case 'judgeItems':
        return { id: i.id, decision: 'keep', reason: 'Looks deliberate.' };
      default:
        return { id: i.id };
    }
  };
  const output = req.task === 'reviewFix' ? { findings: [] } : { items: items.map(answer) };
  return {
    output,
    usage: { inputTokens: 100, outputTokens: 20 },
    model: 'fake-model',
    provider: 'fake',
  };
}

export const fakeModel = (): FakeProvider => new FakeProvider(fakeAnswer);
