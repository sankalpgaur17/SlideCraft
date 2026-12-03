import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { SlideSizeTool } from '@/features/fix-tools/SlideSizeTool';
import { FIX_PAGES } from '@/lib/tool-pages';

const CONTENT = FIX_PAGES['4-3-to-16-9'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function SlideSizePage() {
  return (
    <ToolPage content={CONTENT}>
      <SlideSizeTool />
    </ToolPage>
  );
}
