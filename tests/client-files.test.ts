import { describe, it, expect } from 'vitest';
import {
  MAX_IMAGE_COUNT,
  MAX_PDF_BYTES,
  prepareFilesForUpload,
  validateSelectedFiles,
} from '@/lib/client-files';

describe('validateSelectedFiles', () => {
  it('accepts a single valid PDF at or under 3 MB', () => {
    const res = validateSelectedFiles([
      { name: 'de-toan.pdf', type: 'application/pdf', size: MAX_PDF_BYTES },
    ]);
    expect(res).toEqual({ ok: true, kind: 'pdf' });
  });

  it('rejects a PDF larger than 3 MB with a Vietnamese message mentioning 3 MB', () => {
    const res = validateSelectedFiles([
      { name: 'de-nang.pdf', type: 'application/pdf', size: MAX_PDF_BYTES + 1 },
    ]);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain('3 MB');
    }
  });

  it('rejects multiple PDF files', () => {
    const res = validateSelectedFiles([
      { name: 'a.pdf', type: 'application/pdf', size: 1024 },
      { name: 'b.pdf', type: 'application/pdf', size: 1024 },
    ]);
    expect(res.ok).toBe(false);
  });

  it('rejects mixing PDF and image files', () => {
    const res = validateSelectedFiles([
      { name: 'a.pdf', type: 'application/pdf', size: 1024 },
      { name: 'b.jpg', type: 'image/jpeg', size: 1024 },
    ]);
    expect(res.ok).toBe(false);
  });

  it('accepts up to 10 JPG, PNG, and WEBP images', () => {
    const files = Array.from({ length: MAX_IMAGE_COUNT }, (_, idx) => {
      const types = ['image/jpeg', 'image/png', 'image/webp'] as const;
      return {
        name: `page-${idx + 1}.jpg`,
        type: types[idx % types.length],
        size: 500_000,
      };
    });
    const res = validateSelectedFiles(files);
    expect(res).toEqual({ ok: true, kind: 'images' });
  });

  it('rejects more than 10 images with a Vietnamese message mentioning 10', () => {
    const files = Array.from({ length: MAX_IMAGE_COUNT + 1 }, (_, idx) => ({
      name: `page-${idx + 1}.png`,
      type: 'image/png',
      size: 100_000,
    }));
    const res = validateSelectedFiles(files);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain('10');
    }
  });

  it('rejects empty selection and unsupported MIME types', () => {
    expect(validateSelectedFiles([]).ok).toBe(false);
    const unsupported = validateSelectedFiles([
      { name: 'notes.txt', type: 'text/plain', size: 256 },
    ]);
    expect(unsupported.ok).toBe(false);
  });
});

describe('prepareFilesForUpload', () => {
  it('throws Vietnamese validation error before reading invalid files', async () => {
    const oversizedPdf = {
      name: 'big.pdf',
      type: 'application/pdf',
      size: MAX_PDF_BYTES + 100,
    } as File;

    await expect(prepareFilesForUpload([oversizedPdf])).rejects.toThrow(/3 MB/);
  });
});
