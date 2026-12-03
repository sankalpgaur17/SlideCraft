import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { SpellingTool } from '@/features/check-tools/SpellingTool';
import { CHECK_PAGES } from '@/lib/tool-pages';

const CONTENT = CHECK_PAGES['spelling-and-consistency'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function SpellingPage() {
  return (
    <ToolPage content={CONTENT}>
      <SpellingTool />
    </ToolPage>
  );
}
