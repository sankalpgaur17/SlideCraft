'use client';

import { useId, useRef, useState } from 'react';
import type { DragEvent } from 'react';

export const ACCEPT =
  '.pptx,.potx,.ppsx,.pptm,application/vnd.openxmlformats-officedocument.presentationml.presentation';

interface Props {
  onFile: (file: File) => void;
  title?: string;
  hint?: string;
  disabled?: boolean;
}

/** Drop a file or press the button; keyboard-operable (button + hidden file input). */
export function DropZone({
  onFile,
  title = 'Drop your PowerPoint here',
  hint = '.pptx up to 150 MB',
  disabled = false,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const hintId = useId();

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    // handled here; keeps a page-level drop handler from receiving the same file again
    e.stopPropagation();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (file && !disabled) onFile(file);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      data-testid="dropzone"
      className={`flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-6 py-10 text-center sm:py-12 ${
        over ? 'border-brand bg-brand-soft' : 'border-muted/50 bg-surface'
      }`}
    >
      <svg
        width="28"
        height="28"
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="text-muted"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
      </svg>
      <div>
        <p className="font-medium text-ink">{title}</p>
        <p id={hintId} className="mt-1 text-sm text-muted">
          or choose a file · {hint}
        </p>
      </div>
      <button
        type="button"
        disabled={disabled}
        aria-describedby={hintId}
        onClick={() => input.current?.click()}
        className="mt-1 rounded-md bg-brand px-4 py-2 font-medium text-on-brand hover:bg-brand-hover disabled:opacity-60"
      >
        Choose PowerPoint file
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="file-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
    </div>
  );
}
