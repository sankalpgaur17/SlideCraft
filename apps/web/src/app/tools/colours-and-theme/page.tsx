import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { ColoursTool } from '@/features/fix-tools/ColoursTool';
import { FIX_PAGES } from '@/lib/tool-pages';

const CONTENT = FIX_PAGES['colours-and-theme'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function ColoursPage() {
  return (
    <ToolPage content={CONTENT}>
      <ColoursTool />
    </ToolPage>
  );
}
