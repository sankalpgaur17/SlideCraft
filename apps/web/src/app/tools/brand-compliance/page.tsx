import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { BrandTool } from '@/features/check-tools/BrandTool';
import { CHECK_PAGES } from '@/lib/tool-pages';

const CONTENT = CHECK_PAGES['brand-compliance'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function BrandPage() {
  return (
    <ToolPage content={CONTENT}>
      <BrandTool />
    </ToolPage>
  );
}
