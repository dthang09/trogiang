import { requireAccess } from '@/lib/auth';
import { splitTextForTts } from '@/lib/tts-chunks';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const MAX_TTS_TEXT_LENGTH = 2000;

export async function POST(req: Request): Promise<Response> {
  const authError = requireAccess(req);
  if (authError) return authError;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Dữ liệu JSON không hợp lệ.' }, { status: 400 });
  }

  const rawText =
    typeof body === 'object' && body !== null && typeof (body as Record<string, unknown>).text === 'string'
      ? ((body as Record<string, unknown>).text as string).trim()
      : '';

  if (!rawText) {
    return Response.json({ error: 'Thiếu nội dung lời đọc.' }, { status: 400 });
  }

  if (rawText.length > MAX_TTS_TEXT_LENGTH) {
    return Response.json(
      { error: `Lời đọc vượt quá giới hạn ${MAX_TTS_TEXT_LENGTH} ký tự.` },
      { status: 400 },
    );
  }

  const chunks = splitTextForTts(rawText, 180);
  const buffers: Buffer[] = [];

  try {
    for (const chunk of chunks) {
      if (req.signal.aborted) {
        return new Response(null, { status: 499 });
      }
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=vi&client=tw-ob&q=${encodeURIComponent(chunk)}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        },
        signal: req.signal,
      });

      if (!res.ok) {
        return Response.json(
          { error: 'Dịch vụ giọng đọc tiếng Việt tạm thời bận. Vui lòng thử lại.' },
          { status: 502 },
        );
      }

      const arrayBuf = await res.arrayBuffer();
      if (arrayBuf.byteLength > 0) {
        buffers.push(Buffer.from(arrayBuf));
      }
    }
  } catch {
    return Response.json(
      { error: 'Không thể tải giọng đọc tiếng Việt lúc này.' },
      { status: 502 },
    );
  }

  if (buffers.length === 0) {
    return Response.json({ error: 'Không tạo được âm thanh.' }, { status: 502 });
  }

  const combined = Buffer.concat(buffers);
  return new Response(combined, {
    status: 200,
    headers: {
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(combined.byteLength),
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
