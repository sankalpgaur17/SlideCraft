import { describe, expect, it } from 'vitest';
import {
  checkFile,
  fixedName,
  keptReason,
  MAX_FILE_BYTES,
  messageFor,
  mimeFor,
  unsureReason,
} from '@/features/fix-fonts/messages';

describe('file checks', () => {
  it('accepts PowerPoint files within the limit', () => {
    expect(checkFile({ name: 'deck.pptx', size: 1000 })).toBeNull();
    expect(checkFile({ name: 'DECK.PPTX', size: MAX_FILE_BYTES })).toBeNull();
    expect(checkFile({ name: 'template.potx', size: 10 })).toBeNull();
  });

  it('refuses other files with a plain message', () => {
    expect(checkFile({ name: 'notes.docx', size: 10 })?.title).toBe('This isn’t a PowerPoint file');
    expect(checkFile({ name: 'old.ppt', size: 10 })?.title).toMatch(/Old \.ppt/);
    expect(checkFile({ name: 'big.pptx', size: MAX_FILE_BYTES + 1 })?.title).toMatch(/too large/);
    expect(checkFile({ name: 'empty.pptx', size: 0 })?.title).toMatch(/empty/);
  });
});

describe('error messages', () => {
  it('maps engine codes to plain language', () => {
    expect(messageFor('ENCRYPTED').title).toMatch(/password/);
    expect(messageFor('LEGACY_PPT').title).toMatch(/\.ppt/);
    expect(messageFor('NOT_ZIP').title).toMatch(/damaged/);
    expect(messageFor('ZIP_CORRUPT').title).toMatch(/damaged/);
    expect(messageFor('ZIP_TOO_LARGE').title).toMatch(/too big/);
    expect(messageFor('EDIT_VERIFY_FAILED').detail).toMatch(/untouched/);
    expect(messageFor('TIMEOUT').title).toBe('This file took too long');
    expect(messageFor('TIMEOUT').detail).toMatch(/smaller deck/);
    expect(messageFor('WORKER_MESSAGE_ERROR').detail).toMatch(/untouched/);
    expect(messageFor(null).title).toBe('Something went wrong');
    expect(messageFor('SOMETHING_NEW').title).toBe('Something went wrong');
  });

  it('never shows raw codes', () => {
    for (const code of [
      'ENCRYPTED',
      'NOT_ZIP',
      'STRICT_OOXML',
      'UNSUPPORTED_FORMAT',
      'TIMEOUT',
      null,
    ]) {
      const m = messageFor(code);
      expect(`${m.title} ${m.detail}`).not.toMatch(/[A-Z]{3,}_[A-Z]/);
    }
  });
});

describe('labels', () => {
  it('names the download after the original', () => {
    expect(fixedName('Q3 review.pptx')).toBe('Q3 review-fixed.pptx');
    expect(fixedName('a.b.potx')).toBe('a.b-fixed.potx');
    expect(fixedName('noext')).toBe('noext-fixed.pptx');
  });

  it('gives each PowerPoint type its official MIME type', () => {
    expect(mimeFor('a.pptx')).toBe(
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    );
    expect(mimeFor('a.PPTM')).toBe('application/vnd.ms-powerpoint.presentation.macroEnabled.12');
    expect(mimeFor('a.potx')).toBe(
      'application/vnd.openxmlformats-officedocument.presentationml.template',
    );
    expect(mimeFor('a.ppsx')).toBe(
      'application/vnd.openxmlformats-officedocument.presentationml.slideshow',
    );
    expect(mimeFor('noext')).toBe(mimeFor('a.pptx'));
  });

  it('describes kept and unsure reasons', () => {
    expect(keptReason('monospace')).toBe('Code or data font');
    expect(keptReason('whatever')).toBe('Kept on purpose');
    expect(unsureReason('role')).toMatch(/heading or body/);
    expect(unsureReason('x')).toBe('Needs your call');
  });
});
