import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import { findInDeck, replaceMatches } from '@slidecraft/tools';
import { PPTX_MIME, outName } from '../file-tools/engine';
import type { FindRequest, FindResponse } from '../file-tools/protocol';

/** Matches sent to the page at most (the engine stops at 5 000 anyway). */
export const MAX_PREVIEW = 5000;

const errorCode = (e: unknown): string | null =>
  e && typeof e === 'object' && 'code' in e && typeof e.code === 'string' ? e.code : null;

/**
 * Handles one Find & replace request. `searching` is posted once the deck is open, right
 * before the pattern runs, so the page can time the search alone. Never throws.
 */
export function handleFind(
  req: FindRequest,
  post: (msg: FindResponse | { type: 'searching' }, transfer?: ArrayBuffer[]) => void,
): void {
  try {
    if (req.type === 'find') {
      const deck = loadDeck(openPackage(req.bytes));
      post({ type: 'searching' });
      const r = findInDeck(deck, req.query);
      post({
        type: 'found',
        matches: r.matches.slice(0, MAX_PREVIEW),
        truncated: r.truncated || r.matches.length > MAX_PREVIEW,
      });
      return;
    }
    post({ type: 'searching' });
    const r = replaceMatches(req.file.bytes, req.query, req.ids, req.replacement);
    const download = { name: outName(req.file.name, 'replaced'), mime: PPTX_MIME, bytes: r.bytes };
    const buf = r.bytes.buffer;
    post(
      { type: 'replaced', report: r.report, replaced: r.replaced, download },
      buf instanceof ArrayBuffer ? [buf] : [],
    );
  } catch (e) {
    post({
      type: 'error',
      code: errorCode(e),
      message: e instanceof Error ? e.message : String(e),
    });
  }
}
