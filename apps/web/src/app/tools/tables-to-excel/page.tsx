import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { ExcelTool } from '@/features/file-tools/ExcelTool';
import { TOOL_PAGES } from '@/lib/tool-pages';

const CONTENT = TOOL_PAGES['tables-to-excel'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function ExcelPage() {
  return (
    <ToolPage content={CONTENT}>
      <ExcelTool />
    </ToolPage>
  );
}
