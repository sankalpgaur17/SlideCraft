import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { BetterTitlesTool } from '@/features/ai-tools/tools';
import { AI_PAGES } from '@/lib/tool-pages';

const CONTENT = AI_PAGES['better-titles'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function BetterTitlesPage() {
  return (
    <ToolPage content={CONTENT}>
      <BetterTitlesTool />
    </ToolPage>
  );
}
