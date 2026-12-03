'use client';

import { useRouter } from 'next/navigation';
import { setPendingFile } from '@/lib/pending-file';
import { useWindowFileDrop } from '@/lib/use-window-file-drop';
import { DropZone } from './DropZone';

/** Home drop zone: hands the file to Make it professional and opens it. */
export function HomeDropZone() {
  const router = useRouter();
  const open = (file: File) => {
    setPendingFile(file);
    router.push('/tools/make-it-professional');
  };
  useWindowFileDrop(open);
  return <DropZone onFile={open} />;
}
