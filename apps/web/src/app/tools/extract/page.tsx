import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { ExtractTool } from '@/features/file-tools/ExtractTool';
import { TOOL_PAGES } from '@/lib/tool-pages';

const CONTENT = TOOL_PAGES['extract'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function ExtractPage() {
  return (
    <ToolPage content={CONTENT}>
      <ExtractTool />
    </ToolPage>
  );
}
