import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { InfographicTool } from '@/features/infographics/InfographicTool';
import { AI_PAGES } from '@/lib/tool-pages';

const CONTENT = AI_PAGES.infographics;

export const metadata: Metadata = toolMetadata(CONTENT);

export default function InfographicsPage() {
  return (
    <ToolPage content={CONTENT}>
      <InfographicTool />
    </ToolPage>
  );
}
