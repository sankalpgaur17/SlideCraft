import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { DataToChartTool } from '@/features/ai-tools/tools';
import { AI_PAGES } from '@/lib/tool-pages';

const CONTENT = AI_PAGES['data-to-chart'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function DataToChartPage() {
  return (
    <ToolPage content={CONTENT}>
      <DataToChartTool />
    </ToolPage>
  );
}
