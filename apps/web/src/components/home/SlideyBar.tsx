'use client';

import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { openSlidey } from '@/components/slidey/bus';
import { EXAMPLES } from '@/components/slidey/chat';
import { SlideyFace } from '@/components/slidey/SlideyFace';
import { MAX_INPUT } from '@/lib/slidey-client';

/** The home chat bar: whatever is typed (or an example) opens the Slidey panel with it. */
export function SlideyBar() {
  const id = useId();
  const [text, setText] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const message = text.trim();
    if (!message) {
      openSlidey();
      return;
    }
    setText('');
    openSlidey(message);
  };
  return (
    <section aria-label="Ask Slidey" data-testid="slidey-bar" className="card p-3 sm:p-4">
      <form onSubmit={submit} className="flex items-center gap-2 sm:gap-3">
        <SlideyFace className="hidden h-10 w-10 shrink-0 sm:block xl:hidden 2xl:block" />
        <label htmlFor={id} className="sr-only">
          Tell Slidey what you want to change in your slide
        </label>
        <input
          id={id}
          type="text"
          autoComplete="off"
          maxLength={MAX_INPUT}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Tell Slidey what to change in your slide"
          className="min-h-11 min-w-0 flex-1 rounded-[10px] border border-line-strong bg-bg px-3.5 text-sm text-ink placeholder:text-muted"
        />
        <button type="submit" className="btn btn-primary shrink-0 text-sm">
          Ask
        </button>
      </form>
      <div className="mt-3 flex flex-wrap gap-1.5 pl-0 sm:pl-[52px] xl:pl-0 2xl:pl-[52px]">
        {EXAMPLES.map((x) => (
          <button
            key={x}
            type="button"
            onClick={() => openSlidey(x)}
            className="rounded-full border border-line px-3 py-1 text-xs text-ink transition-colors hover:border-accent hover:text-brand-text"
          >
            {x}
          </button>
        ))}
      </div>
    </section>
  );
}
