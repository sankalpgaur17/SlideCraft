import type { ReactNode } from 'react';

/** Page header shared by every page: an optional eyebrow chip, the H1 and a lead line. */
export function PageHeader({
  eyebrow,
  title,
  lead,
  children,
  id,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  children?: ReactNode;
  id?: string;
}) {
  return (
    <header data-testid="page-header">
      {eyebrow && <p className="eyebrow mb-4">{eyebrow}</p>}
      <h1 id={id} className="page-title">
        {title}
      </h1>
      {children}
      {lead && <p className="lead mt-3 max-w-[62ch]">{lead}</p>}
    </header>
  );
}
