'use client';

import { useEffect } from 'react';

/**
 * Site-wide: a file dropped on a page without a drop target must never make the browser open
 * the file and leave the site. Pages that accept files (`useWindowFileDrop`) handle the drop
 * themselves; this only catches what nobody else handled.
 */
export function DropGuard() {
  useEffect(() => {
    const guard = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', guard);
    window.addEventListener('drop', guard);
    return () => {
      window.removeEventListener('dragover', guard);
      window.removeEventListener('drop', guard);
    };
  }, []);
  return null;
}
