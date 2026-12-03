import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { FontSizesTool } from '@/features/fix-tools/FontSizesTool';
import { FIX_PAGES } from '@/lib/tool-pages';

const CONTENT = FIX_PAGES['font-sizes'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function FontSizesPage() {
  return (
    <ToolPage content={CONTENT}>
      <FontSizesTool />
    </ToolPage>
  );
}
