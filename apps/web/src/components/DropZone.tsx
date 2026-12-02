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
      className={`flex flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors sm:py-14 ${
        over ? 'border-brand bg-brand-soft' : 'border-line bg-surface'
      }`}
    >
      <svg
        width="40"
        height="40"
        viewBox="0 0 48 48"
        aria-hidden="true"
        className="text-brand"
        fill="currentColor"
      >
        <rect
          x="9"
          y="5"
          width="32"
          height="22"
          rx="6"
          opacity="0.35"
          transform="rotate(-10 25 16)"
        />
        <rect x="5" y="15" width="38" height="27" rx="6" />
      </svg>
      <div>
        <p className="text-lg font-semibold text-ink">{title}</p>
        <p id={hintId} className="mt-1 text-sm text-muted">
          or choose a file · {hint}
        </p>
      </div>
      <button
        type="button"
        disabled={disabled}
        aria-describedby={hintId}
        onClick={() => input.current?.click()}
        className="rounded-xl bg-brand px-5 py-3 text-base font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-60"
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
