import type { PDFDocumentProxy } from 'pdfjs-dist';

export const MAX_PDF_BYTES = 3 * 1024 * 1024;
export const MAX_IMAGE_COUNT = 10;

const MAX_IMAGE_EDGE_PX = 1600;
const JPEG_QUALITY = 0.82;
const MAX_PDF_PREVIEW_PAGES = 15;
const PDF_PREVIEW_SCALE = 1.3;

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export interface UploadFile {
  name: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
  dataBase64: string;
}

/**
 * Validates selected files on the client before any upload or rendering work.
 * Enforces: non-empty selection, allowed MIME types, max 1 PDF <= 3 MB or
 * max 10 images, and never mixing PDFs with images.
 */
export function validateSelectedFiles(
  files: Array<{ name: string; type: string; size: number }>,
): { ok: true; kind: 'pdf' | 'images' } | { ok: false; error: string } {
  if (files.length === 0) {
    return {
      ok: false,
      error: 'Vui lòng chọn ít nhất 1 tệp PDF hoặc ảnh đề thi.',
    };
  }

  let pdfCount = 0;
  let imageCount = 0;

  for (const file of files) {
    if (file.type === 'application/pdf') {
      pdfCount += 1;
    } else if (ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
      imageCount += 1;
    } else {
      return {
        ok: false,
        error: `Tệp "${file.name}" không đúng định dạng. Chỉ hỗ trợ PDF, JPG, PNG hoặc WEBP.`,
      };
    }
  }

  if (pdfCount > 0 && imageCount > 0) {
    return {
      ok: false,
      error: 'Không thể chọn chung tệp PDF và ảnh trong cùng một lần giải.',
    };
  }

  if (pdfCount > 1) {
    return {
      ok: false,
      error: 'Chỉ hỗ trợ tối đa 1 tệp PDF mỗi lần giải.',
    };
  }

  if (pdfCount === 1) {
    if (files[0].size > MAX_PDF_BYTES) {
      return {
        ok: false,
        error:
          'Tệp PDF vượt quá giới hạn 3 MB. Vui lòng nén PDF hoặc chụp ảnh từng trang đề.',
      };
    }
    return { ok: true, kind: 'pdf' };
  }

  if (imageCount > MAX_IMAGE_COUNT) {
    return {
      ok: false,
      error: `Chỉ hỗ trợ tối đa ${MAX_IMAGE_COUNT} ảnh mỗi lần giải.`,
    };
  }

  return { ok: true, kind: 'images' };
}

function estimateDecodedBytes(base64: string): number {
  const clean = base64.trim();
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(chunks.join(''));
}

async function loadImageSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error(`Không thể đọc ảnh "${file.name}".`));
      element.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

async function compressImageFile(file: File): Promise<{
  uploadFile: UploadFile;
  dataUrl: string;
}> {
  const loaded = await loadImageSource(file);
  try {
    const longestEdge = Math.max(loaded.width, loaded.height, 1);
    const scale = Math.min(1, MAX_IMAGE_EDGE_PX / longestEdge);
    const width = Math.max(1, Math.round(loaded.width * scale));
    const height = Math.max(1, Math.round(loaded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ xử lý ảnh trên canvas.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(loaded.source, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    const dataBase64 = dataUrl.split(',')[1] ?? '';

    return {
      uploadFile: {
        name: file.name,
        mimeType: 'image/jpeg',
        dataBase64,
      },
      dataUrl,
    };
  } finally {
    loaded.cleanup();
  }
}

async function renderPdfPagesToImages(
  file: File,
): Promise<{ previews: string[]; warning?: string }> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { previews: [] };
  }

  let pdfDocument: PDFDocumentProxy | null = null;

  try {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

    const data = new Uint8Array(await file.arrayBuffer());
    const loadingTask = pdfjs.getDocument({ data });
    pdfDocument = await loadingTask.promise;

    const totalPages = Math.min(pdfDocument.numPages, MAX_PDF_PREVIEW_PAGES);
    const previews: string[] = [];

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      const page = await pdfDocument.getPage(pageNumber);
      try {
        const viewport = page.getViewport({ scale: PDF_PREVIEW_SCALE });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));

        const context = canvas.getContext('2d');
        if (!context) {
          continue;
        }

        await page.render({ canvas, canvasContext: context, viewport }).promise;
        previews.push(canvas.toDataURL('image/jpeg', JPEG_QUALITY));
      } finally {
        page.cleanup();
      }
    }

    const warning =
      pdfDocument.numPages > MAX_PDF_PREVIEW_PAGES
        ? `Bản xem trước in chỉ hiển thị ${MAX_PDF_PREVIEW_PAGES}/${pdfDocument.numPages} trang đầu của tệp PDF (hệ thống vẫn giải toàn bộ đề).`
        : undefined;

    return { previews, warning };
  } catch {
    return {
      previews: [],
      warning:
        'Không thể tạo ảnh xem trước cho tệp PDF này. Hệ thống vẫn giải đề bình thường, nhưng bản in A4 sẽ không kèm ảnh đề gốc.',
    };
  } finally {
    try {
      await pdfDocument?.destroy();
    } catch {
      // Ignore cleanup errors during preview generation.
    }
  }
}

/**
 * Validates selected files, compresses images (or reads PDF + renders preview pages),
 * and verifies total decoded upload payload stays within the 3 MB limit.
 */
export async function prepareFilesForUpload(
  files: File[],
): Promise<{
  uploadFiles: UploadFile[];
  previewImages: string[];
  previewWarning?: string;
}> {
  const validation = validateSelectedFiles(files);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  if (validation.kind === 'pdf') {
    const pdfFile = files[0];
    const [buffer, previewResult] = await Promise.all([
      pdfFile.arrayBuffer(),
      renderPdfPagesToImages(pdfFile),
    ]);
    const dataBase64 = arrayBufferToBase64(buffer);

    if (estimateDecodedBytes(dataBase64) > MAX_PDF_BYTES) {
      throw new Error(
        'Tệp PDF vượt quá giới hạn 3 MB. Vui lòng nén PDF hoặc chụp ảnh từng trang đề.',
      );
    }

    return {
      uploadFiles: [
        {
          name: pdfFile.name,
          mimeType: 'application/pdf',
          dataBase64,
        },
      ],
      previewImages: previewResult.previews,
      previewWarning: previewResult.warning,
    };
  }

  const compressed = await Promise.all(files.map((file) => compressImageFile(file)));
  const uploadFiles = compressed.map((item) => item.uploadFile);
  const previewImages = compressed.map((item) => item.dataUrl);

  const totalBytes = uploadFiles.reduce(
    (sum, item) => sum + estimateDecodedBytes(item.dataBase64),
    0,
  );

  if (totalBytes > MAX_PDF_BYTES) {
    throw new Error(
      'Tổng dung lượng ảnh sau khi nén vượt quá giới hạn 3 MB. Vui lòng giảm số lượng ảnh.',
    );
  }

  return { uploadFiles, previewImages };
}
