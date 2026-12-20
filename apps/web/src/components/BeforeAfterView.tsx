'use client';

import type { ComponentType } from 'react';

/** What the slide renderer gets: the deck as it was, and the fixed copy. */
export interface SlidePreviewProps {
  beforeBytes: Uint8Array;
  afterBytes: Uint8Array;
}

/**
 * The slide renderer's before and after component. Null until the browser renderer
 * (`packages/render`) lands: the page then draws nothing here, so the result stays short.
 */
export const SlidePreview: ComponentType<SlidePreviewProps> | null = null;

/**
 * Before and after view of a tool's result. Takes the original deck and the output deck (null
 * for tools whose output is not a deck, such as a ZIP or a report: then nothing is shown).
 */
export function BeforeAfterView({
  beforeBytes,
  afterBytes,
}: {
  beforeBytes: Uint8Array | null;
  afterBytes: Uint8Array | null;
}) {
  if (!beforeBytes || !afterBytes) return null;
  const Preview = SlidePreview;
  if (!Preview)
    return (
      <div
        hidden
        data-testid="before-after"
        data-ready="false"
        data-before={beforeBytes.byteLength}
        data-after={afterBytes.byteLength}
      />
    );
  return (
    <div className="mt-5" data-testid="before-after" data-ready="true">
      <Preview beforeBytes={beforeBytes} afterBytes={afterBytes} />
    </div>
  );
}
