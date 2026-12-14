'use client';

import { useId, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { Icon } from './Icon';

export const ACCEPT =
  '.pptx,.potx,.ppsx,.pptm,application/vnd.openxmlformats-officedocument.presentationml.presentation';

interface Props {
  /** First file chosen or dropped. */
  onFile: (file: File) => void;
  /** Every file chosen or dropped (with `multiple`); called instead of `onFile`. */
  onFiles?: (files: File[]) => void;
  multiple?: boolean;
  accept?: string;
  title?: string;
  hint?: string;
  button?: string;
  disabled?: boolean;
}

/** Drop a file or press the button; keyboard-operable (button + hidden file input). */
export function DropZone({
  onFile,
  onFiles,
  multiple = false,
  accept = ACCEPT,
  title = 'Drop your PowerPoint here',
  hint = '.pptx up to 150 MB',
  button = 'Choose PowerPoint file',
  disabled = false,
}: Props) {
  const deliver = (list: Iterable<File>) => {
    const files = [...list];
    if (files.length === 0) return;
    if (onFiles) onFiles(files);
    else onFile(files[0]!);
  };
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const hintId = useId();

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    // handled here; keeps a page-level drop handler from receiving the same file again
    e.stopPropagation();
    setOver(false);
    if (!disabled) deliver(e.dataTransfer.files);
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
      className={`flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-9 text-center shadow-sm transition-colors sm:py-11 ${
        over ? 'border-brand bg-brand-soft' : 'border-muted/40 bg-surface hover:border-brand/70'
      }`}
    >
      <span className="icon-tile">
        <Icon name="upload" className="h-6 w-6" />
      </span>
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
        className="btn btn-primary mt-1"
      >
        {button}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="file-input"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          deliver(files);
        }}
      />
    </div>
  );
}
