import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { AlignmentTool } from '@/features/fix-tools/AlignmentTool';
import { FIX_PAGES } from '@/lib/tool-pages';

const CONTENT = FIX_PAGES['alignment-and-spacing'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function AlignmentPage() {
  return (
    <ToolPage content={CONTENT}>
      <AlignmentTool />
    </ToolPage>
  );
}
