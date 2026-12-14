'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { STAGES, stageOf } from '@/lib/tool-stage';
import { Icon } from './Icon';

/**
 * The tool area of every tool page: three steps on top (add your deck, options and review,
 * result and download) that follow the tool's own `data-step`, and the tool below.
 */
export function ToolWorkspace({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<string | null>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = () => setStep(el.querySelector('[data-step]')?.getAttribute('data-step') ?? null);
    read();
    const watch = new MutationObserver(read);
    watch.observe(el, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-step'],
    });
    return () => watch.disconnect();
  }, []);
  const stage = stageOf(step);
  const at = STAGES.findIndex((s) => s.id === stage);
  return (
    <div data-testid="tool-layout" className="mt-8">
      <ol
        aria-label="Steps"
        data-testid="tool-stages"
        data-stage={stage}
        className="grid grid-cols-3 gap-2 sm:gap-3"
      >
        {STAGES.map((s, i) => {
          const done = i < at || (i === at && step === 'result');
          const current = i === at;
          return (
            <li
              key={s.id}
              data-stage-id={s.id}
              aria-current={current ? 'step' : undefined}
              className={`flex min-w-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-sm transition-colors sm:px-3 ${
                current
                  ? 'border-brand/50 bg-brand-soft font-semibold text-ink'
                  : 'border-line bg-surface text-muted'
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  done
                    ? 'bg-fixed text-surface'
                    : current
                      ? 'bg-brand text-on-brand'
                      : 'bg-surface-2 text-muted'
                }`}
              >
                {done ? <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.6} /> : i + 1}
              </span>
              <span className="min-w-0 truncate">
                <span className="sm:hidden">{s.short}</span>
                <span className="hidden sm:inline">{s.label}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <div ref={root} data-testid="tool-workspace" className="mt-4">
        {children}
      </div>
    </div>
  );
}
