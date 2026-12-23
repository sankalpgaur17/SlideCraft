import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { MarkTool } from '@/features/file-tools/MarkTool';
import { TOOL_PAGES } from '@/lib/tool-pages';

const CONTENT = TOOL_PAGES['add-logo-watermark'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function MarkPage() {
  return (
    <ToolPage content={CONTENT}>
      <MarkTool />
    </ToolPage>
  );
}
