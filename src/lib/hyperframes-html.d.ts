import type { VideoScript } from '@/lib/video-schema';

export function escapeHtml(input: string): string;

export function buildCinematicHyperFramesHtml(
  script: VideoScript,
  opts?: { audioFiles?: Array<string | null> },
): string;
