'use client';

import { useEffect, useState } from 'react';
import { slideRenderClient } from './client';
import type { DeckSource } from './client';

export interface SlideImageState {
  url: string | null;
  loading: boolean;
  error: string | null;
  slideCount: number | null;
}

/**
 * An object URL of one slide drawn by the browser renderer (in a worker), or null while it
 * draws. Nothing is drawn until `enabled` (e.g. when the preview scrolls into view).
 */
export function useSlideImage(
  deck: DeckSource | null,
  slide: number,
  width = 900,
  enabled = true,
): SlideImageState {
  const [state, setState] = useState<SlideImageState>({
    url: null,
    loading: false,
    error: null,
    slideCount: null,
  });
  const key = deck?.key;
  useEffect(() => {
    if (!deck || !enabled) return;
    let url: string | null = null;
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    slideRenderClient()
      .render(deck, slide, width)
      .then((img) => {
        if (!live) return;
        url = URL.createObjectURL(img.blob);
        setState({ url, loading: false, error: null, slideCount: img.slideCount });
      })
      .catch((e: unknown) => {
        if (live)
          setState({
            url: null,
            loading: false,
            error: e instanceof Error ? e.message : String(e),
            slideCount: null,
          });
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
    // the deck is identified by its key
  }, [key, slide, width, enabled]);
  return state;
}
