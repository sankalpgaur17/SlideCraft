import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { FindReplaceTool } from '@/features/fix-tools/FindReplaceTool';
import { FIX_PAGES } from '@/lib/tool-pages';

const CONTENT = FIX_PAGES['find-and-replace'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function FindReplacePage() {
  return (
    <ToolPage content={CONTENT}>
      <FindReplaceTool />
    </ToolPage>
  );
}
