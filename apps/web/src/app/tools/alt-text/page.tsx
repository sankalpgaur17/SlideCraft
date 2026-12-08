import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { AltTextTool } from '@/features/ai-tools/tools';
import { AI_PAGES } from '@/lib/tool-pages';

const CONTENT = AI_PAGES['alt-text'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function AltTextPage() {
  return (
    <ToolPage content={CONTENT}>
      <AltTextTool />
    </ToolPage>
  );
}
