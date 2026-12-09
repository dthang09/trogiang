import { requireAccess } from '@/lib/auth';
import { synthesizeGeminiTts } from '@/lib/gemini-tts.mjs';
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

  const record =
    typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const rawText = typeof record.text === 'string' ? record.text.trim() : '';
  const voice: 'female' | 'male' = record.voice === 'male' ? 'male' : 'female';

  if (!rawText) {
    return Response.json({ error: 'Thiếu nội dung lời đọc.' }, { status: 400 });
  }

  if (rawText.length > MAX_TTS_TEXT_LENGTH) {
    return Response.json(
      { error: `Lời đọc vượt quá giới hạn ${MAX_TTS_TEXT_LENGTH} ký tự.` },
      { status: 400 },
    );
  }

  // 1) Primary: Expressive Gemini Native TTS (uses existing GEMINI_API_KEY)
  if (process.env.GEMINI_API_KEY) {
    const geminiAudio = await synthesizeGeminiTts({
      apiKey: process.env.GEMINI_API_KEY,
      text: rawText,
      voice,
      signal: req.signal,
    });
    if (geminiAudio) {
      return new Response(Buffer.from(geminiAudio.bytes), {
        status: 200,
        headers: {
          'Content-Type': geminiAudio.mimeType,
          'Content-Length': String(geminiAudio.bytes.byteLength),
          'X-TTS-Provider': 'gemini',
          'Cache-Control': 'private, max-age=3600',
        },
      });
    }
  }

  // 2) Fallback: Zero-dep Vietnamese MP3 TTS if Gemini TTS is rate-limited/unavailable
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
      'X-TTS-Provider': 'fallback',
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
