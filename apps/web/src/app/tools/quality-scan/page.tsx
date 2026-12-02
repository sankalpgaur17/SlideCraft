import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { ScanTool } from '@/features/file-tools/ScanTool';
import { TOOL_PAGES } from '@/lib/tool-pages';

const CONTENT = TOOL_PAGES['quality-scan'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function QualityScanPage() {
  return (
    <ToolPage content={CONTENT}>
      <ScanTool />
    </ToolPage>
  );
}
