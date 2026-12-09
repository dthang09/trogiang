export const GEMINI_TTS_VOICES: { female: string; male: string };
export const DEFAULT_GEMINI_TTS_MODEL: string;

export function pcm16ToWav(
  pcmBytes: Uint8Array,
  sampleRate?: number,
  channels?: number,
): Uint8Array;

export function synthesizeGeminiTts(params: {
  apiKey?: string;
  text: string;
  voice?: 'female' | 'male';
  model?: string;
  signal?: AbortSignal;
}): Promise<{ bytes: Uint8Array; mimeType: string; ext: 'wav' | 'mp3' } | null>;
