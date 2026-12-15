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
    <div data-testid="tool-layout" className="mt-10">
      <ol
        aria-label="Steps"
        data-testid="tool-stages"
        data-stage={stage}
        className="grid grid-cols-3 gap-3 sm:gap-5"
      >
        {STAGES.map((s, i) => {
          const done = i < at || (i === at && step === 'result');
          const current = i === at;
          return (
            <li
              key={s.id}
              data-stage-id={s.id}
              aria-current={current ? 'step' : undefined}
              className={`flex min-w-0 items-center gap-2 border-b-2 pb-2.5 text-sm transition-colors ${
                current
                  ? 'border-accent font-semibold text-ink'
                  : done
                    ? 'border-ink/60 text-ink'
                    : 'border-line text-muted'
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  done
                    ? 'bg-ink text-bg'
                    : current
                      ? 'bg-brand text-on-brand'
                      : 'border border-line-strong text-muted'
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
      <div ref={root} data-testid="tool-workspace" className="mt-6">
        {children}
      </div>
    </div>
  );
}
