import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { MarkdownTool } from '@/features/file-tools/MarkdownTool';
import { TOOL_PAGES } from '@/lib/tool-pages';

const CONTENT = TOOL_PAGES['ppt-to-markdown'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function MarkdownPage() {
  return (
    <ToolPage content={CONTENT}>
      <MarkdownTool />
    </ToolPage>
  );
}
