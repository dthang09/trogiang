/**
 * Splits Vietnamese narration text into short chunks (<= maxLen characters)
 * along sentence, clause, or word boundaries for TTS synthesis.
 */
export function splitTextForTts(text: string, maxLen = 180): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  if (normalized.length <= maxLen) return [normalized];

  const chunks: string[] = [];
  let remaining = normalized;

  while (remaining.length > maxLen) {
    const slice = remaining.slice(0, maxLen + 1);
    let cut = -1;

    // Prefer sentence or clause punctuation near the end of the window
    for (const sep of ['. ', '! ', '? ', '; ', ': ', ', ']) {
      const idx = slice.lastIndexOf(sep);
      if (idx >= Math.floor(maxLen * 0.4)) {
        cut = Math.max(cut, idx + 1);
      }
    }

    // Fallback to last word space
    if (cut === -1) {
      const spaceIdx = slice.lastIndexOf(' ');
      cut = spaceIdx > 0 ? spaceIdx : maxLen;
    }

    const piece = remaining.slice(0, cut).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(cut).trim();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
}
