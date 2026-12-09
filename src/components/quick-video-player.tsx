'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { VideoScript, VideoSlide, VideoSlideKind } from '@/lib/video-schema';
import { MathText } from '@/components/math-text';

function formatLatexForCanvas(input: string): string {
  return input
    .replace(/\$\$/g, '')
    .replace(/\$/g, '')
    .replace(/\\lim_\{([^}]+)\}/g, 'lim($1)')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^}]+)\}/g, '√($1)')
    .replace(/\\to\b|\\rightarrow\b/g, '→')
    .replace(/\\infty\b/g, '∞')
    .replace(/\\cdot\b/g, '·')
    .replace(/\\times\b/g, '×')
    .replace(/\\le\b|\\leq\b/g, '≤')
    .replace(/\\ge\b|\\geq\b/g, '≥')
    .replace(/\\ne\b|\\neq\b/g, '≠')
    .replace(/\\pm\b/g, '±')
    .replace(/\\Delta\b/g, 'Δ')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\alpha\b/g, 'α')
    .replace(/\\beta\b/g, 'β')
    .replace(/\\dots\b|\\ldots\b/g, '…')
    .replace(/\^2\b/g, '²')
    .replace(/\^3\b/g, '³')
    .replace(/\\left|\\right/g, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface QuickVideoPlayerProps {
  script: VideoScript;
  voice?: 'female' | 'male';
}

const CANVAS_WIDTH = 1280;
const CANVAS_HEIGHT = 720;
const FONT_FAMILY = "'Be Vietnam Pro', system-ui, -apple-system, sans-serif";

const KIND_LABELS: Record<VideoSlideKind, string> = {
  intro: 'Mở bài',
  problem: 'Đề bài',
  step: 'Từng bước',
  tip: 'Mẹo nhớ',
  recap: 'Tổng kết',
};

function formatGradeLabel(grade: string): string {
  const trimmed = grade.trim();
  if (/^lớp\s+/i.test(trimmed) || /^thcs$/i.test(trimmed)) {
    return trimmed;
  }
  return `Lớp ${trimmed}`;
}

function formatTime(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function sanitizeFileSlug(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'trogiang-video';
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  const pushLine = (line: string): boolean => {
    if (lines.length < maxLines) {
      lines.push(line);
      return true;
    }
    return false;
  };

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!;
    const candidate = current ? `${current} ${word}` : word;

    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current) {
      if (lines.length === maxLines - 1) {
        // Truncate the last line cleanly with an ellipsis.
        let clipped = current;
        while (
          clipped.length > 1 &&
          ctx.measureText(`${clipped}…`).width > maxWidth
        ) {
          clipped = clipped.slice(0, -1).trimEnd();
        }
        lines.push(`${clipped}…`);
        return lines;
      }
      pushLine(current);
      current = word;
    } else {
      // Single long token wider than maxWidth: break by character.
      let chunk = '';
      for (const ch of word) {
        if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
          if (lines.length === maxLines - 1) {
            lines.push(`${chunk.slice(0, -1)}…`);
            return lines;
          }
          pushLine(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      current = chunk;
    }
  }

  if (current) {
    if (lines.length < maxLines) {
      lines.push(current);
    } else if (lines.length > 0) {
      let last = lines[lines.length - 1]!;
      while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
        last = last.slice(0, -1).trimEnd();
      }
      lines[lines.length - 1] = `${last}…`;
    }
  }

  return lines;
}

function drawSlideCanvas(
  ctx: CanvasRenderingContext2D,
  script: VideoScript,
  slide: VideoSlide,
  slideIndex: number,
  overallProgress: number,
): void {
  const w = CANVAS_WIDTH;
  const h = CANVAS_HEIGHT;

  // 1. Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, '#0f172a');
  bgGrad.addColorStop(0.55, '#111c33');
  bgGrad.addColorStop(1, '#0b292e');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle decorative grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.lineWidth = 1;
  for (let gx = 48; gx < w; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = 48; gy < h; gy += 48) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  // 2. Dark slate header bar
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.fillRect(0, 0, w, 74);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.fillRect(0, 74, w, 1);

  // Brand dot + label
  ctx.fillStyle = '#14b8a6';
  ctx.beginPath();
  ctx.arc(64, 37, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 18px ${FONT_FAMILY}`;
  const brandLabel = `Trợ Giảng AI · ${formatGradeLabel(script.grade)}`;
  ctx.fillText(brandLabel, 84, 37);

  // Right side: slide counter badge
  const counterText = `Slide ${slideIndex + 1} / ${script.slides.length}`;
  ctx.font = `600 16px ${FONT_FAMILY}`;
  const counterWidth = ctx.measureText(counterText).width;
  const counterPillW = counterWidth + 28;
  const counterPillX = w - 56 - counterPillW;
  drawRoundedRect(ctx, counterPillX, 20, counterPillW, 34, 17);
  ctx.fillStyle = 'rgba(20, 184, 166, 0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#5eead4';
  ctx.textAlign = 'center';
  ctx.fillText(counterText, counterPillX + counterPillW / 2, 37);

  // Video title between brand and counter
  const brandWidth = ctx.measureText(brandLabel).width;
  const titleStartX = Math.max(320, 84 + brandWidth + 32);
  const titleMaxWidth = counterPillX - titleStartX - 24;
  if (titleMaxWidth > 120) {
    ctx.font = `500 16px ${FONT_FAMILY}`;
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'left';
    const titleLines = wrapText(ctx, script.title, titleMaxWidth, 1);
    if (titleLines[0]) {
      ctx.fillText(titleLines[0], titleStartX, 37);
    }
  }

  // 3. Kind badge
  const kindText = (KIND_LABELS[slide.kind] ?? slide.kind).toUpperCase();
  ctx.font = `700 14px ${FONT_FAMILY}`;
  const kindW = ctx.measureText(kindText).width + 28;
  drawRoundedRect(ctx, 56, 98, kindW, 32, 8);
  ctx.fillStyle = 'rgba(13, 148, 136, 0.28)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.42)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#99f6e4';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(kindText, 70, 114);

  // 4. Slide heading (wrapped up to 2 lines)
  ctx.font = `800 38px ${FONT_FAMILY}`;
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'top';
  const headingLines = wrapText(ctx, formatLatexForCanvas(slide.heading), w - 112, 2);
  let cursorY = 148;
  for (const line of headingLines) {
    ctx.fillText(line, 56, cursorY);
    cursorY += 48;
  }
  cursorY += 12;

  // Reserve bottom caption bar zone
  const captionTop = 582;
  const captionHeight = 110;
  const hasFormula = Boolean(slide.mathFormula?.trim());
  const formulaReserve = hasFormula ? 104 : 0;
  const bulletsMaxBottom = captionTop - 16 - formulaReserve;

  // 5. Bullets
  const bullets = slide.bullets.filter((b) => b.trim().length > 0);
  if (bullets.length > 0) {
    ctx.font = `500 23px ${FONT_FAMILY}`;
    const bulletTextWidth = w - 112 - 58;
    const lineHeight = 32;

    for (const bullet of bullets) {
      const lines = wrapText(ctx, formatLatexForCanvas(bullet), bulletTextWidth, 2);
      const cardHeight = Math.max(54, lines.length * lineHeight + 24);
      if (cursorY + cardHeight > bulletsMaxBottom) {
        break;
      }

      drawRoundedRect(ctx, 56, cursorY, w - 112, cardHeight, 14);
      ctx.fillStyle = 'rgba(30, 41, 59, 0.84)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Teal bullet dot
      ctx.fillStyle = '#2dd4bf';
      ctx.beginPath();
      ctx.arc(82, cursorY + cardHeight / 2, 5, 0, Math.PI * 2);
      ctx.fill();

      // Bullet text
      ctx.fillStyle = '#f1f5f9';
      ctx.textBaseline = 'top';
      const textStartY = cursorY + (cardHeight - lines.length * lineHeight) / 2 + 2;
      lines.forEach((line, idx) => {
        ctx.fillText(line, 102, textStartY + idx * lineHeight);
      });

      cursorY += cardHeight + 12;
    }
  }

  // 6. Optional highlighted formula box
  if (hasFormula && slide.mathFormula) {
    const formulaBoxH = 88;
    const formulaBoxY = Math.min(
      Math.max(cursorY + 4, captionTop - 16 - formulaBoxH),
      captionTop - 16 - formulaBoxH,
    );
    drawRoundedRect(ctx, 56, formulaBoxY, w - 112, formulaBoxH, 14);
    const fGrad = ctx.createLinearGradient(56, formulaBoxY, w - 56, formulaBoxY + formulaBoxH);
    fGrad.addColorStop(0, 'rgba(19, 78, 74, 0.78)');
    fGrad.addColorStop(1, 'rgba(15, 23, 42, 0.92)');
    ctx.fillStyle = fGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `700 13px ${FONT_FAMILY}`;
    ctx.fillStyle = '#5eead4';
    ctx.textBaseline = 'top';
    ctx.fillText('CÔNG THỨC TRỌNG TÂM', 80, formulaBoxY + 14);

    ctx.font = `700 26px ${FONT_FAMILY}`;
    ctx.fillStyle = '#f0fdfa';
    const formulaLines = wrapText(ctx, formatLatexForCanvas(slide.mathFormula), w - 160, 1);
    if (formulaLines[0]) {
      ctx.fillText(formulaLines[0], 80, formulaBoxY + 40);
    }
  }

  // 7. Bottom caption bar (narration)
  drawRoundedRect(ctx, 56, captionTop, w - 112, captionHeight, 12);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.32)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Caption tag pill
  drawRoundedRect(ctx, 74, captionTop + 16, 92, 26, 6);
  ctx.fillStyle = '#0d9488';
  ctx.fill();
  ctx.font = `700 12px ${FONT_FAMILY}`;
  ctx.fillStyle = '#f0fdfa';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LỜI GIẢNG', 74 + 46, captionTop + 29);

  // Caption text
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `500 19px ${FONT_FAMILY}`;
  ctx.fillStyle = '#e2e8f0';
  const captionLines = wrapText(ctx, slide.narration, w - 112 - 134, 3);
  captionLines.forEach((line, idx) => {
    ctx.fillText(line, 182, captionTop + 16 + idx * 27);
  });

  // 8. Smooth progress bar along bottom edge
  const barHeight = 8;
  const barY = h - barHeight;
  ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.fillRect(0, barY, w, barHeight);

  const clampedProgress = Math.max(0, Math.min(1, overallProgress));
  if (clampedProgress > 0) {
    const pGrad = ctx.createLinearGradient(0, barY, w * clampedProgress, barY);
    pGrad.addColorStop(0, '#0d9488');
    pGrad.addColorStop(1, '#2dd4bf');
    ctx.fillStyle = pGrad;
    ctx.fillRect(0, barY, w * clampedProgress, barHeight);
  }
}

export function QuickVideoPlayer({ script, voice = 'female' }: QuickVideoPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Playback state for UI rendering
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsedTotalSec, setElapsedTotalSec] = useState(0);

  // Feature support (detected after mount for SSR safety)
  const [speechSupported, setSpeechSupported] = useState(false);
  const [recordSupported, setRecordSupported] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);

  // Mutable refs for smooth RAF loop without stale closures
  const scriptRef = useRef(script);
  const slideIndexRef = useRef(0);
  const slideElapsedRef = useRef(0);
  const isPlayingRef = useRef(false);
  const voiceEnabledRef = useRef(true);
  const voiceChoiceRef = useRef<'female' | 'male'>(voice);
  const speechSupportedRef = useRef(false);
  const viVoiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const ttsAbortRef = useRef<AbortController | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameMsRef = useRef<number | null>(null);
  const lastUiSyncMsRef = useRef<number>(0);

  // Recording refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const discardRecordingRef = useRef(false);

  const slideStartOffsets = useMemo(() => {
    const offsets: number[] = [];
    let acc = 0;
    for (const slide of script.slides) {
      offsets.push(acc);
      acc += slide.durationSec;
    }
    return { offsets, total: Math.max(1, acc) };
  }, [script.slides]);

  const slideStartOffsetsRef = useRef(slideStartOffsets);
  useEffect(() => {
    scriptRef.current = script;
    slideStartOffsetsRef.current = slideStartOffsets;
  }, [script, slideStartOffsets]);

  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
  }, [voiceEnabled]);

  useEffect(() => {
    voiceChoiceRef.current = voice;
  }, [voice]);

  const cancelSpeech = useCallback(() => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // Ignore audio element pause errors.
      }
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore browser speechSynthesis errors on unsupported platforms.
    }
  }, []);

  const speakWithViBrowserVoice = useCallback((trimmed: string) => {
    // Only use browser speechSynthesis when an actual Vietnamese voice exists;
    // never let an English system voice butcher Vietnamese text.
    if (
      !viVoiceRef.current ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return;
    }
    try {
      const utterance = new SpeechSynthesisUtterance(trimmed);
      utterance.lang = 'vi-VN';
      utterance.rate = 1;
      utterance.voice = viVoiceRef.current;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Never interrupt visual playback if TTS fails.
    }
  }, []);

  const speakText = useCallback(
    (text: string) => {
      if (!voiceEnabledRef.current || typeof window === 'undefined') {
        return;
      }
      cancelSpeech();
      const trimmed = text.trim();
      if (!trimmed) return;

      const playBlobUrl = (blobUrl: string) => {
        if (!voiceEnabledRef.current) return;
        try {
          if (!audioRef.current) {
            audioRef.current = new Audio();
          }
          audioRef.current.src = blobUrl;
          void audioRef.current.play().catch(() => {
            speakWithViBrowserVoice(trimmed);
          });
        } catch {
          speakWithViBrowserVoice(trimmed);
        }
      };

      const currentVoice = voiceChoiceRef.current;
      const cacheKey = `${currentVoice}:${trimmed}`;
      const cached = ttsCacheRef.current.get(cacheKey);
      if (cached) {
        playBlobUrl(cached);
        return;
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;

      void (async () => {
        try {
          const res = await fetch('/api/video/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: trimmed, voice: currentVoice }),
            signal: controller.signal,
          });
          if (!res.ok) {
            throw new Error(`TTS HTTP ${res.status}`);
          }
          const blob = await res.blob();
          if (controller.signal.aborted || ttsAbortRef.current !== controller) {
            return;
          }
          const url = URL.createObjectURL(blob);
          ttsCacheRef.current.set(cacheKey, url);
          playBlobUrl(url);
        } catch {
          if (controller.signal.aborted) return;
          speakWithViBrowserVoice(trimmed);
        }
      })();
    },
    [cancelSpeech, speakWithViBrowserVoice],
  );

  const renderCurrentFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const currentScript = scriptRef.current;
    const slides = currentScript.slides;
    if (slides.length === 0) return;

    const idx = Math.min(slideIndexRef.current, slides.length - 1);
    const slide = slides[idx]!;
    const { offsets, total } = slideStartOffsetsRef.current;
    const elapsed = (offsets[idx] ?? 0) + slideElapsedRef.current;
    const progress = total > 0 ? elapsed / total : 0;

    drawSlideCanvas(ctx, currentScript, slide, idx, progress);
  }, []);

  const stopRecorder = useCallback((discard: boolean) => {
    discardRecordingRef.current = discard;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Ignore if already stopped.
      }
    }
    if (discard && recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
      mediaRecorderRef.current = null;
      setIsRecording(false);
    }
  }, []);

  // Detect browser capabilities on mount (SSR-safe)
  useEffect(() => {
    // Server Vietnamese TTS (/api/video/tts) works on every browser, so voice is always available.
    speechSupportedRef.current = true;
    setSpeechSupported(true);

    const hasSpeech =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined';

    if (hasSpeech) {
      const pickViVoice = () => {
        try {
          const voices = window.speechSynthesis.getVoices();
          const viVoice =
            voices.find((v) => v.lang.toLowerCase() === 'vi-vn') ??
            voices.find((v) => v.lang.toLowerCase().startsWith('vi')) ??
            null;
          viVoiceRef.current = viVoice;
        } catch {
          viVoiceRef.current = null;
        }
      };
      pickViVoice();
      window.speechSynthesis.addEventListener?.('voiceschanged', pickViVoice);

      const canvas = canvasRef.current;
      const canRecord =
        typeof MediaRecorder !== 'undefined' &&
        Boolean(canvas && typeof canvas.captureStream === 'function');
      setRecordSupported(canRecord);

      return () => {
        window.speechSynthesis.removeEventListener?.(
          'voiceschanged',
          pickViVoice,
        );
      };
    }

    const canvas = canvasRef.current;
    const canRecord =
      typeof window !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      Boolean(canvas && typeof canvas.captureStream === 'function');
    setRecordSupported(canRecord);
    return undefined;
  }, []);

  // Redraw whenever script edits or slide index changes
  useEffect(() => {
    const maxIdx = Math.max(0, script.slides.length - 1);
    if (slideIndexRef.current > maxIdx) {
      slideIndexRef.current = maxIdx;
      slideElapsedRef.current = 0;
      setCurrentIndex(maxIdx);
    }
    renderCurrentFrame();
  }, [script, currentIndex, renderCurrentFrame]);

  // Cleanup RAF, speech, cached audio URLs, and recorder on unmount
  useEffect(() => {
    const cache = ttsCacheRef.current;
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      cancelSpeech();
      stopRecorder(true);
      for (const url of cache.values()) {
        URL.revokeObjectURL(url);
      }
      cache.clear();
    };
  }, [cancelSpeech, stopRecorder]);

  // Playback loop
  useEffect(() => {
    isPlayingRef.current = isPlaying;

    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastFrameMsRef.current = null;
      return;
    }

    lastFrameMsRef.current = performance.now();

    const tick = (now: number) => {
      if (!isPlayingRef.current) return;

      const prev = lastFrameMsRef.current ?? now;
      const deltaSec = Math.min(0.25, Math.max(0, (now - prev) / 1000));
      lastFrameMsRef.current = now;

      const slides = scriptRef.current.slides;
      if (slides.length === 0) {
        setIsPlaying(false);
        return;
      }

      const idx = Math.min(slideIndexRef.current, slides.length - 1);
      const currentSlide = slides[idx]!;
      slideElapsedRef.current += deltaSec;

      if (slideElapsedRef.current >= currentSlide.durationSec) {
        if (idx < slides.length - 1) {
          slideIndexRef.current = idx + 1;
          slideElapsedRef.current = 0;
          setCurrentIndex(idx + 1);
          const nextSlide = slides[idx + 1]!;
          speakText(nextSlide.narration);
        } else {
          // Reached the end of the final slide
          slideElapsedRef.current = currentSlide.durationSec;
          renderCurrentFrame();
          setElapsedTotalSec(slideStartOffsetsRef.current.total);
          isPlayingRef.current = false;
          setIsPlaying(false);
          cancelSpeech();
          if (mediaRecorderRef.current?.state === 'recording') {
            stopRecorder(false);
          }
          return;
        }
      }

      renderCurrentFrame();

      if (now - lastUiSyncMsRef.current >= 150) {
        lastUiSyncMsRef.current = now;
        const { offsets } = slideStartOffsetsRef.current;
        setElapsedTotalSec(
          (offsets[slideIndexRef.current] ?? 0) + slideElapsedRef.current,
        );
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying, renderCurrentFrame, speakText, cancelSpeech, stopRecorder]);

  const jumpToSlide = (targetIndex: number) => {
    const slides = script.slides;
    if (slides.length === 0) return;
    const clamped = Math.max(0, Math.min(targetIndex, slides.length - 1));
    slideIndexRef.current = clamped;
    slideElapsedRef.current = 0;
    setCurrentIndex(clamped);
    setElapsedTotalSec(slideStartOffsets.offsets[clamped] ?? 0);
    cancelSpeech();
    renderCurrentFrame();

    if (isPlayingRef.current) {
      speakText(slides[clamped]!.narration);
    }
  };

  const handleTogglePlay = () => {
    const slides = script.slides;
    if (slides.length === 0) return;

    if (isPlaying) {
      setIsPlaying(false);
      cancelSpeech();
      return;
    }

    // If at the very end, restart from slide 0
    const lastIdx = slides.length - 1;
    if (
      slideIndexRef.current >= lastIdx &&
      slideElapsedRef.current >= slides[lastIdx]!.durationSec
    ) {
      slideIndexRef.current = 0;
      slideElapsedRef.current = 0;
      setCurrentIndex(0);
      setElapsedTotalSec(0);
    }

    setIsPlaying(true);
    speakText(slides[slideIndexRef.current]!.narration);
  };

  const handleRestart = () => {
    const slides = script.slides;
    if (slides.length === 0) return;
    slideIndexRef.current = 0;
    slideElapsedRef.current = 0;
    setCurrentIndex(0);
    setElapsedTotalSec(0);
    cancelSpeech();
    renderCurrentFrame();
    setIsPlaying(true);
    speakText(slides[0]!.narration);
  };

  const handleToggleVoice = () => {
    setVoiceEnabled((prev) => {
      const next = !prev;
      voiceEnabledRef.current = next;
      if (!next) {
        cancelSpeech();
      } else if (isPlayingRef.current && script.slides[slideIndexRef.current]) {
        speakText(script.slides[slideIndexRef.current]!.narration);
      }
      return next;
    });
  };

  const handleStartRecording = () => {
    setRecordError(null);
    const canvas = canvasRef.current;
    if (
      !canvas ||
      typeof MediaRecorder === 'undefined' ||
      typeof canvas.captureStream !== 'function'
    ) {
      setRecordError(
        'Trình duyệt hiện tại không hỗ trợ ghi video .webm. Vui lòng dùng Chế độ HyperFrames (.mp4).',
      );
      return;
    }

    try {
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recordedChunksRef.current = [];
      discardRecordingRef.current = false;
      recordStreamRef.current = stream;
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        setRecordError(
          'Không thể ghi tệp .webm trên trình duyệt này. Vui lòng thử Chế độ HyperFrames (.mp4).',
        );
        stream.getTracks().forEach((t) => t.stop());
        recordStreamRef.current = null;
        mediaRecorderRef.current = null;
        setIsRecording(false);
        setIsPlaying(false);
        cancelSpeech();
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        recordStreamRef.current = null;
        mediaRecorderRef.current = null;
        setIsRecording(false);

        if (discardRecordingRef.current || recordedChunksRef.current.length === 0) {
          recordedChunksRef.current = [];
          return;
        }

        const blob = new Blob(recordedChunksRef.current, {
          type: mimeType || 'video/webm',
        });
        recordedChunksRef.current = [];
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `${sanitizeFileSlug(scriptRef.current.title)}.webm`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      };

      // Reset to slide 0 and play through to the end
      slideIndexRef.current = 0;
      slideElapsedRef.current = 0;
      setCurrentIndex(0);
      setElapsedTotalSec(0);
      renderCurrentFrame();

      recorder.start(250);
      setIsRecording(true);
      setIsPlaying(true);
      if (script.slides[0]) {
        speakText(script.slides[0].narration);
      }
    } catch {
      setRecordError(
        'Trình duyệt không hỗ trợ ghi trực tiếp .webm. Hãy dùng Chế độ HyperFrames (.mp4) để xuất video.',
      );
      setIsRecording(false);
    }
  };

  const handleStopRecording = () => {
    setIsPlaying(false);
    cancelSpeech();
    stopRecorder(false);
  };

  const totalSlides = script.slides.length;
  const safeIndex = Math.min(currentIndex, Math.max(0, totalSlides - 1));

  return (
    <div className="space-y-3">
      {/* 1280x720 responsive canvas */}
      <div className="relative overflow-hidden rounded-xl border border-border bg-slate-950 shadow-xs">
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          aria-label={`Trình phát nhanh video bài giảng: ${script.title}`}
          className="block aspect-video w-full"
        />
        {isRecording ? (
          <div
            role="status"
            className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-red-700 px-3 py-1 text-xs font-semibold text-white shadow-xs"
          >
            <span className="h-2 w-2 rounded-full bg-white" aria-hidden />
            <span>Đang ghi .webm...</span>
          </div>
        ) : null}
      </div>

      {/* Crisp KaTeX formula spotlight for active slide */}
      {script.slides[safeIndex]?.mathFormula?.trim() ? (
        <div className="rounded-xl border border-accent-border bg-accent-soft px-4 py-2.5 text-sm text-foreground">
          <span className="mr-2 text-[11px] font-bold uppercase tracking-wider text-accent-text">
            Công thức chuẩn:
          </span>
          <MathText
            text={(() => {
              const raw = script.slides[safeIndex]!.mathFormula!.trim();
              return raw.includes('$') ? raw : `$${raw}$`;
            })()}
          />
        </div>
      ) : null}

      {/* Controls bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={isRecording || totalSlides === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden />
                <span>Tạm dừng</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden />
                <span>Phát</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => jumpToSlide(safeIndex - 1)}
            disabled={isRecording || safeIndex <= 0}
            aria-label="Slide trước"
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            <SkipBack className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden sm:inline">Slide trước</span>
          </button>

          <button
            type="button"
            onClick={() => jumpToSlide(safeIndex + 1)}
            disabled={isRecording || safeIndex >= totalSlides - 1}
            aria-label="Slide sau"
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            <SkipForward className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden sm:inline">Slide sau</span>
          </button>

          <button
            type="button"
            onClick={handleRestart}
            disabled={isRecording || totalSlides === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden sm:inline">Phát lại từ đầu</span>
          </button>

          <button
            type="button"
            onClick={handleToggleVoice}
            disabled={!speechSupported}
            aria-pressed={speechSupported && voiceEnabled}
            title={
              speechSupported
                ? 'Bật hoặc tắt giọng đọc trình duyệt'
                : 'Trình duyệt không hỗ trợ giọng đọc tự động'
            }
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            {speechSupported && voiceEnabled ? (
              <>
                <Volume2 className="h-3.5 w-3.5 text-accent-text" aria-hidden />
                <span>Giọng đọc: Bật</span>
              </>
            ) : (
              <>
                <VolumeX className="h-3.5 w-3.5 text-muted" aria-hidden />
                <span>
                  {speechSupported ? 'Giọng đọc: Tắt' : 'Không có TTS'}
                </span>
              </>
            )}
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-medium tabular-nums text-muted">
            Slide {safeIndex + 1}/{totalSlides} · {formatTime(elapsedTotalSec)} /{' '}
            {formatTime(slideStartOffsets.total)}
          </span>

          {isRecording ? (
            <button
              type="button"
              onClick={handleStopRecording}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-800"
            >
              <Square className="h-3.5 w-3.5" aria-hidden />
              <span>Dừng ghi</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStartRecording}
              disabled={!recordSupported || totalSlides === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-accent-border bg-accent-soft px-3 py-2 text-xs font-semibold text-accent-text transition-colors hover:bg-teal-100 dark:hover:bg-teal-950/60 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden />
              <span>Tải video (.webm)</span>
            </button>
          )}
        </div>
      </div>

      {/* Helpful browser capability & quality notes */}
      {!recordSupported ? (
        <div
          role="note"
          className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-100"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"
            aria-hidden
          />
          <p>
            Trình duyệt hiện tại không hỗ trợ ghi video <code>.webm</code>{' '}
            (thiếu <code>MediaRecorder</code> hoặc <code>captureStream</code>).
            Bạn vẫn có thể xem trước từng slide ở đây, hoặc chuyển sang tab{' '}
            <strong>Chế độ HyperFrames (.mp4 / .zip)</strong> để xuất video{' '}
            <code>.mp4</code> có giọng đọc tiếng Việt đầy đủ.
          </p>
        </div>
      ) : (
        <p className="text-xs leading-relaxed text-muted">
          Ghi <code>.webm</code> trên trình duyệt xuất phần hình ảnh slide mượt
          mà ngay lập tức; để có tệp <code>.mp4</code> kèm giọng đọc tiếng Việt
          chuẩn phòng thu (Edge TTS), hãy dùng tab{' '}
          <strong className="font-medium text-foreground">
            Chế độ HyperFrames (.mp4 / .zip)
          </strong>
          .
        </p>
      )}

      {recordError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-100"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p>{recordError}</p>
        </div>
      ) : null}
    </div>
  );
}
