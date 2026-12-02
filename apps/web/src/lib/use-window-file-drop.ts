'use client';

import { useEffect, useRef } from 'react';

/**
 * Accepts a file dropped anywhere on the page, so a drop outside the drop zone never makes the
 * browser open the file and leave the site. `onFile` null: drops are swallowed (e.g. while busy).
 */
export function useWindowFileDrop(onFile: ((file: File, all: File[]) => void) | null): void {
  const handler = useRef(onFile);
  useEffect(() => {
    handler.current = onFile;
  });
  useEffect(() => {
    const isFileDrag = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;
    const onDragOver = (e: DragEvent) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = handler.current ? 'copy' : 'none';
    };
    const onDrop = (e: DragEvent) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      const all = [...(e.dataTransfer?.files ?? [])];
      if (all[0]) handler.current?.(all[0], all);
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);
}
