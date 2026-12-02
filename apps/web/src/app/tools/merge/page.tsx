import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { MergeTool } from '@/features/file-tools/MergeTool';
import { TOOL_PAGES } from '@/lib/tool-pages';

const CONTENT = TOOL_PAGES['merge'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function MergePage() {
  return (
    <ToolPage content={CONTENT}>
      <MergeTool />
    </ToolPage>
  );
}
