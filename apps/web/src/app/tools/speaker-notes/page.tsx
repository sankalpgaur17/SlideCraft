import type { Metadata } from 'next';
import { ToolPage, toolMetadata } from '@/components/ToolPage';
import { SpeakerNotesTool } from '@/features/ai-tools/tools';
import { AI_PAGES } from '@/lib/tool-pages';

const CONTENT = AI_PAGES['speaker-notes'];

export const metadata: Metadata = toolMetadata(CONTENT);

export default function SpeakerNotesPage() {
  return (
    <ToolPage content={CONTENT}>
      <SpeakerNotesTool />
    </ToolPage>
  );
}
