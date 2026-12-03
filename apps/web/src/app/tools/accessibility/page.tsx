import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { AccessibilityTool } from '@/features/check-tools/AccessibilityTool';
import { CHECK_PAGES } from '@/lib/tool-pages';

const CONTENT = CHECK_PAGES['accessibility'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function AccessibilityPage() {
  return (
    <ToolPage content={CONTENT}>
      <AccessibilityTool />
    </ToolPage>
  );
}
