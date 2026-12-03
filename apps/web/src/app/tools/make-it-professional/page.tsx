import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { ProfessionalTool } from '@/features/fix-tools/ProfessionalTool';
import { FIX_PAGES } from '@/lib/tool-pages';

const CONTENT = FIX_PAGES['make-it-professional'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function ProfessionalPage() {
  return (
    <ToolPage content={CONTENT}>
      <ProfessionalTool />
    </ToolPage>
  );
}
