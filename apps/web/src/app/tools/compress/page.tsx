import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { CompressTool } from '@/features/file-tools/CompressTool';
import { TOOL_PAGES } from '@/lib/tool-pages';

const CONTENT = TOOL_PAGES['compress'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function CompressPage() {
  return (
    <ToolPage content={CONTENT}>
      <CompressTool />
    </ToolPage>
  );
}
