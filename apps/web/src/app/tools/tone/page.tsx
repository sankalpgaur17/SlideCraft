import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { ToneTool } from '@/features/ai-tools/tools';
import { AI_PAGES } from '@/lib/tool-pages';

const CONTENT = AI_PAGES['tone'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function TonePage() {
  return (
    <ToolPage content={CONTENT}>
      <ToneTool />
    </ToolPage>
  );
}
