import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { FooterTool } from '@/features/fix-tools/FooterTool';
import { FIX_PAGES } from '@/lib/tool-pages';

const CONTENT = FIX_PAGES['slide-numbers-and-footer'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function FooterPage() {
  return (
    <ToolPage content={CONTENT}>
      <FooterTool />
    </ToolPage>
  );
}
