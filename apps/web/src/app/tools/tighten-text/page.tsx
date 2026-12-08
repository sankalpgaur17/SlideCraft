import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { TightenTextTool } from '@/features/ai-tools/tools';
import { AI_PAGES } from '@/lib/tool-pages';

const CONTENT = AI_PAGES['tighten-text'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function TightenTextPage() {
  return (
    <ToolPage content={CONTENT}>
      <TightenTextTool />
    </ToolPage>
  );
}
