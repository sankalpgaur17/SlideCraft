import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/structure/verify.js', async (orig) => ({
  ...(await orig<typeof import('../src/structure/verify.js')>()),
  structuralProblems: () => ['SLIDE_ID|/ppt/presentation.xml|Slide id 1 is used twice'],
}));

const { createPictureDeck, ErrorCode } = await import('../src/index.js');
const { JPEG_BASE64 } = await import('./helpers/fixtures.js');

describe('createPictureDeck structural check', () => {
  it('refuses its own output when the structural check finds a problem', () => {
    const bytes = Uint8Array.from(Buffer.from(JPEG_BASE64, 'base64'));
    expect(() =>
      createPictureDeck({
        slideSize: { cx: 12192000, cy: 6858000 },
        pages: [{ image: { bytes, contentType: 'image/jpeg', widthPx: 1, heightPx: 1 } }],
      }),
    ).toThrow(expect.objectContaining({ code: ErrorCode.EDIT_VERIFY_FAILED }));
  });
});
