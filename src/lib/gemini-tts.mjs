/**
 * Shared Gemini Native TTS helper (plain ESM, zero external dependencies).
 * Used by both Next.js `/api/video/tts` (Quick Mode) and GitHub Actions
 * `scripts/build-hyperframes-composition.mjs` (HyperFrames Mode).
 */

export const GEMINI_TTS_VOICES = {
  female: 'Kore',
  male: 'Puck',
};

export const DEFAULT_GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';
export const FALLBACK_GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts';

/**
 * Wraps raw signed 16-bit little-endian PCM bytes in a standard 44-byte RIFF/WAVE header.
 */
export function pcm16ToWav(pcmBytes, sampleRate = 24000, channels = 1) {
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;
  const dataSize = pcmBytes.byteLength;
  const wav = new Uint8Array(44 + dataSize);
  const view = new DataView(wav.buffer);

  // "RIFF"
  wav.set([0x52, 0x49, 0x46, 0x46], 0);
  view.setUint32(4, 36 + dataSize, true);
  // "WAVE"
  wav.set([0x57, 0x41, 0x56, 0x45], 8);
  // "fmt "
  wav.set([0x66, 0x6d, 0x74, 0x20], 12);
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample
  // "data"
  wav.set([0x64, 0x61, 0x74, 0x61], 36);
  view.setUint32(40, dataSize, true);
  wav.set(pcmBytes, 44);

  return wav;
}

function parseSampleRate(mimeType) {
  const match = /rate=(\d+)/i.exec(String(mimeType || ''));
  const parsed = match ? Number.parseInt(match[1], 10) : 24000;
  return Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000 ? parsed : 24000;
}

/**
 * Synthesizes expressive Vietnamese teacher speech using Gemini Native TTS.
 * Returns `{ bytes, mimeType, ext }` on success, or `null` if unavailable / rate-limited
 * so callers can fall back cleanly without failing the video.
 */
async function callSingleGeminiTts({ apiKey, prompt, voiceName, model, signal }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      }),
      signal,
    });

    if (!res.ok) return null;

    const json = await res.json();
    const parts = json?.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) return null;

    const audioPart = parts.find((p) => p?.inlineData?.data);
    if (!audioPart?.inlineData?.data) return null;

    const rawBytes = Uint8Array.from(Buffer.from(audioPart.inlineData.data, 'base64'));
    if (rawBytes.byteLength === 0) return null;

    const mime = String(audioPart.inlineData.mimeType || 'audio/L16;rate=24000');
    if (/audio\/(l16|pcm)/i.test(mime)) {
      const rate = parseSampleRate(mime);
      return {
        bytes: pcm16ToWav(rawBytes, rate, 1),
        mimeType: 'audio/wav',
        ext: 'wav',
      };
    }

    if (/audio\/mpeg|audio\/mp3/i.test(mime)) {
      return { bytes: rawBytes, mimeType: 'audio/mpeg', ext: 'mp3' };
    }

    return { bytes: rawBytes, mimeType: 'audio/wav', ext: 'wav' };
  } catch {
    return null;
  }
}

export async function synthesizeGeminiTts({
  apiKey,
  text,
  voice = 'female',
  model = process.env.GEMINI_TTS_MODEL || DEFAULT_GEMINI_TTS_MODEL,
  signal,
}) {
  const trimmedKey = String(apiKey || '').trim();
  const trimmedText = String(text || '').trim();
  if (!trimmedKey || !trimmedText) return null;

  const voiceName = GEMINI_TTS_VOICES[voice] || GEMINI_TTS_VOICES.female;
  const prompt =
    'Hãy đọc đoạn giảng bài Toán sau bằng giọng giáo viên tiếng Việt thật tự nhiên, ấm áp, thân thiện, có nhấn nhá rõ ràng vào từ khóa quan trọng và ngắt nghỉ nhẹ theo dấu câu như đang giảng trực tiếp cho học sinh. Chỉ đọc đúng nội dung bên dưới, không thêm lời mở đầu hay giải thích:\n\n' +
    trimmedText;

  const modelsToTry =
    model === FALLBACK_GEMINI_TTS_MODEL
      ? [model]
      : [model, FALLBACK_GEMINI_TTS_MODEL];

  for (const m of modelsToTry) {
    if (signal?.aborted) return null;
    const result = await callSingleGeminiTts({
      apiKey: trimmedKey,
      prompt,
      voiceName,
      model: m,
      signal,
    });
    if (result) return result;
  }

  return null;
}
