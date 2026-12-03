import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { StretchedImagesTool } from '@/features/fix-tools/StretchedImagesTool';
import { FIX_PAGES } from '@/lib/tool-pages';

const CONTENT = FIX_PAGES['stretched-images'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function StretchedImagesPage() {
  return (
    <ToolPage content={CONTENT}>
      <StretchedImagesTool />
    </ToolPage>
  );
}
