import type { ReactNode } from 'react';

/**
 * The tool area of every tool page. No step header: the drop zone, the one button and the
 * result already say where the user is. Each tool marks its root with `data-step` for tests.
 */
export function ToolWorkspace({ children }: { children: ReactNode }) {
  return (
    <div data-testid="tool-layout" className="mt-10">
      <div data-testid="tool-workspace">{children}</div>
    </div>
  );
}
