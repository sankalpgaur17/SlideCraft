import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { SplitTool } from '@/features/file-tools/SplitTool';
import { TOOL_PAGES } from '@/lib/tool-pages';

const CONTENT = TOOL_PAGES['split'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function SplitPage() {
  return (
    <ToolPage content={CONTENT}>
      <SplitTool />
    </ToolPage>
  );
}
