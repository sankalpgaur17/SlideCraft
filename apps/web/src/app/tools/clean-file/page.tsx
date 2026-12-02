import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { CleanTool } from '@/features/file-tools/CleanTool';
import { TOOL_PAGES } from '@/lib/tool-pages';

const CONTENT = TOOL_PAGES['clean-file'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function CleanPage() {
  return (
    <ToolPage content={CONTENT}>
      <CleanTool />
    </ToolPage>
  );
}
