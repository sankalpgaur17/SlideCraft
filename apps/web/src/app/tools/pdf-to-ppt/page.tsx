import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { PdfTool } from '@/features/file-tools/PdfTool';
import { TOOL_PAGES } from '@/lib/tool-pages';

const CONTENT = TOOL_PAGES['pdf-to-ppt'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function PdfToPptPage() {
  return (
    <ToolPage content={CONTENT}>
      <PdfTool />
    </ToolPage>
  );
}
