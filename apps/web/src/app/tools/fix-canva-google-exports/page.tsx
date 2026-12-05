import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { CanvaTool } from '@/features/fix-tools/CanvaTool';
import { FIX_PAGES } from '@/lib/tool-pages';

const CONTENT = FIX_PAGES['fix-canva-google-exports'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function CanvaPage() {
  return (
    <ToolPage content={CONTENT}>
      <CanvaTool />
    </ToolPage>
  );
}
