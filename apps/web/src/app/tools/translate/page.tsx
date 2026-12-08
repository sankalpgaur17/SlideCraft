import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { TranslateTool } from '@/features/ai-tools/tools';
import { AI_PAGES } from '@/lib/tool-pages';

const CONTENT = AI_PAGES['translate'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function TranslatePage() {
  return (
    <ToolPage content={CONTENT}>
      <TranslateTool />
    </ToolPage>
  );
}
