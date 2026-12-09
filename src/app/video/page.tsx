'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudCog,
  Download,
  ExternalLink,
  FileArchive,
  Film,
  Info,
  Loader2,
  MonitorPlay,
  RefreshCw,
  SlidersHorizontal,
  Video,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { MathText } from '@/components/math-text';
import {
  ProblemInput,
  type ProblemInputSubmitData,
} from '@/components/problem-input';
import { QuickVideoPlayer } from '@/components/quick-video-player';
import type { ModelChoice } from '@/lib/gemini';
import { buildHyperFramesHtml, createZipBytes } from '@/lib/hyperframes-template';
import type { VideoScript, VideoSlide, VideoSlideKind } from '@/lib/video-schema';

interface ToolErrorState {
  code: 'RATE_LIMITED' | 'INVALID_OUTPUT' | 'SERVER_ERROR';
  message: string;
}

type PlayerMode = 'quick' | 'hyperframes';
type VoiceChoice = 'female' | 'male';

interface RenderJobState {
  jobId: string;
  status: 'queued' | 'in_progress' | 'completed' | 'failed';
  downloadUrl?: string;
  fileName?: string;
  runUrl?: string;
  error?: string;
}

interface RenderErrorState {
  status: number;
  message: string;
}

const POLL_INTERVAL_MS = 10_000;

const SLIDE_KIND_LABELS: Record<VideoSlideKind, string> = {
  intro: 'Mở bài',
  problem: 'Đề bài',
  step: 'Từng bước',
  tip: 'Mẹo nhớ',
  recap: 'Tổng kết',
};

function formatDuration(seconds: number): string {
  const clamped = Math.max(0, Math.round(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function buildHyperFramesReadme(script: VideoScript): string {
  return [
    `# ${script.title}`,
    '',
    'Project HyperFrames được xuất từ **Trợ Giảng AI**.',
    '',
    '## Cách render ra video `.mp4` trên máy cá nhân',
    '',
    '1. Giải nén tệp `hyperframes-video.zip` vào một thư mục.',
    '2. Mở Terminal / PowerShell tại thư mục vừa giải nén (cần có Node.js 22+).',
    '3. Chạy lệnh:',
    '',
    '```bash',
    'npx hyperframes render --quality delivery -o out.mp4',
    '```',
    '',
    '- `index.html`: bố cục slide 1280×720 kèm timeline GSAP cho HyperFrames.',
    '- `script.json`: dữ liệu kịch bản (tiêu đề, gạch đầu dòng, công thức, lời đọc từng slide).',
    '',
  ].join('\n');
}

export default function VideoPage() {
  const [modelChoice, setModelChoice] = useState<ModelChoice>('fast');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<ToolErrorState | null>(null);
  const [script, setScript] = useState<VideoScript | null>(null);

  const [mode, setMode] = useState<PlayerMode>('quick');
  const [voice, setVoice] = useState<VoiceChoice>('female');
  const [expandedSlideId, setExpandedSlideId] = useState<string | null>(null);

  // GitHub Actions HyperFrames render state
  const [isDispatching, setIsDispatching] = useState(false);
  const [renderJob, setRenderJob] = useState<RenderJobState | null>(null);
  const [renderError, setRenderError] = useState<RenderErrorState | null>(null);

  const scriptAbortRef = useRef<AbortController | null>(null);
  const renderAbortRef = useRef<AbortController | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearPollTimer = useCallback(() => {
    if (pollIntervalRef.current !== null) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      scriptAbortRef.current?.abort();
      renderAbortRef.current?.abort();
      pollAbortRef.current?.abort();
      activeJobIdRef.current = null;
      clearPollTimer();
    };
  }, [clearPollTimer]);

  const pollRenderStatus = useCallback(
    async (jobId: string) => {
      if (activeJobIdRef.current !== jobId) return;

      pollAbortRef.current?.abort();
      const controller = new AbortController();
      pollAbortRef.current = controller;

      try {
        const res = await fetch(
          `/api/video/render?jobId=${encodeURIComponent(jobId)}`,
          { cache: 'no-store', signal: controller.signal },
        );

        if (activeJobIdRef.current !== jobId) return;

        if (!res.ok) {
          let message = 'Không thể kiểm tra tiến độ render trên GitHub Actions.';
          try {
            const errBody = (await res.json()) as { error?: string };
            if (typeof errBody.error === 'string' && errBody.error.trim()) {
              message = errBody.error;
            }
          } catch {
            // Keep fallback error message.
          }

          if (activeJobIdRef.current !== jobId) return;

          setRenderError({ status: res.status, message });
          if (res.status === 401 || res.status === 503 || res.status === 400) {
            clearPollTimer();
            activeJobIdRef.current = null;
            setRenderJob({ jobId, status: 'failed' });
          }
          return;
        }

        const data = (await res.json()) as {
          jobId: string;
          status: RenderJobState['status'];
          downloadUrl?: string;
          fileName?: string;
          runUrl?: string;
          error?: string;
        };

        if (activeJobIdRef.current !== jobId) return;

        setRenderError(null);
        setRenderJob({
          jobId: data.jobId,
          status: data.status,
          downloadUrl: data.downloadUrl,
          fileName: data.fileName,
          runUrl: data.runUrl,
          error: data.error,
        });

        if (data.status === 'completed' || data.status === 'failed') {
          clearPollTimer();
          activeJobIdRef.current = null;
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (activeJobIdRef.current !== jobId) return;
        setRenderError({
          status: 502,
          message:
            'Mất kết nối tạm thời khi kiểm tra tiến độ render. Hệ thống sẽ thử lại sau 10 giây.',
        });
      } finally {
        if (pollAbortRef.current === controller) {
          pollAbortRef.current = null;
        }
      }
    },
    [clearPollTimer],
  );

  // Start / stop 10s polling whenever an active jobId is queued or in_progress
  const activePollJobId =
    renderJob &&
    (renderJob.status === 'queued' || renderJob.status === 'in_progress')
      ? renderJob.jobId
      : null;

  useEffect(() => {
    clearPollTimer();
    if (!activePollJobId) return;

    pollIntervalRef.current = setInterval(() => {
      void pollRenderStatus(activePollJobId);
    }, POLL_INTERVAL_MS);

    return () => {
      clearPollTimer();
      pollAbortRef.current?.abort();
    };
  }, [activePollJobId, clearPollTimer, pollRenderStatus]);

  const handleGenerate = async (data: ProblemInputSubmitData) => {
    scriptAbortRef.current?.abort();
    const controller = new AbortController();
    scriptAbortRef.current = controller;

    clearPollTimer();
    activeJobIdRef.current = null;
    pollAbortRef.current?.abort();
    pollAbortRef.current = null;
    renderAbortRef.current?.abort();
    setRenderJob(null);
    setRenderError(null);
    setIsLoading(true);
    setError(null);
    setScript(null);
    setExpandedSlideId(null);

    try {
      const response = await fetch('/api/video/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        signal: controller.signal,
      });

      if (scriptAbortRef.current !== controller) return;

      if (!response.ok) {
        if (response.status === 413) {
          setError({
            code: 'SERVER_ERROR',
            message:
              'Dung lượng tệp vượt quá giới hạn máy chủ (3 MB). Vui lòng nén PDF hoặc giảm số ảnh.',
          });
          return;
        }

        let code: ToolErrorState['code'] =
          response.status === 429 ? 'RATE_LIMITED' : 'SERVER_ERROR';
        let message =
          response.status === 401
            ? 'Phiên truy cập đã hết hạn. Vui lòng tải lại trang và nhập mã truy cập.'
            : 'Không thể tạo kịch bản video. Vui lòng thử lại.';

        try {
          const errBody = (await response.json()) as {
            code?: string;
            error?: string;
          };
          if (
            errBody.code === 'RATE_LIMITED' ||
            errBody.code === 'INVALID_OUTPUT' ||
            errBody.code === 'SERVER_ERROR'
          ) {
            code = errBody.code;
          }
          if (typeof errBody.error === 'string' && errBody.error.trim()) {
            message = errBody.error;
          }
        } catch {
          // Keep fallback message when body is not JSON.
        }

        setError({ code, message });
        return;
      }

      const result = (await response.json()) as VideoScript;
      if (scriptAbortRef.current !== controller) return;

      setScript(result);
      setExpandedSlideId(result.slides[0]?.id ?? null);
    } catch (err) {
      if (scriptAbortRef.current !== controller) return;
      if (err instanceof Error && err.name === 'AbortError') return;
      setError({
        code: 'SERVER_ERROR',
        message:
          'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại.',
      });
    } finally {
      if (scriptAbortRef.current === controller) {
        setIsLoading(false);
        scriptAbortRef.current = null;
      }
    }
  };

  const handleSwitchModel = () => {
    setModelChoice((prev) => (prev === 'fast' ? 'alt' : 'fast'));
    setError(null);
  };

  const buildCleanScript = (source: VideoScript): VideoScript => {
    const slides = source.slides.map((slide) => ({
      ...slide,
      heading: slide.heading.trim() || 'Slide bài giảng',
      bullets: slide.bullets.map((b) => b.trim()).filter(Boolean),
      mathFormula: slide.mathFormula?.trim() || undefined,
      narration: slide.narration.trim() || slide.heading.trim() || 'Lời giảng',
    }));
    const totalDurationSec = slides.reduce((sum, s) => sum + s.durationSec, 0);
    return {
      ...source,
      slides,
      totalDurationSec,
    };
  };

  const handleTriggerRender = async () => {
    if (!script || isDispatching) return;

    const cleanScript = buildCleanScript(script);
    renderAbortRef.current?.abort();
    const controller = new AbortController();
    renderAbortRef.current = controller;

    clearPollTimer();
    activeJobIdRef.current = null;
    pollAbortRef.current?.abort();
    pollAbortRef.current = null;
    setIsDispatching(true);
    setRenderError(null);
    setRenderJob(null);

    try {
      const response = await fetch('/api/video/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ script: cleanScript, voice }),
        signal: controller.signal,
      });

      if (renderAbortRef.current !== controller) return;

      if (!response.ok) {
        let message =
          response.status === 401
            ? 'Phiên truy cập đã hết hạn. Vui lòng tải lại trang và nhập mã truy cập.'
            : 'Không thể gửi lệnh render video lên GitHub Actions.';
        try {
          const errBody = (await response.json()) as { error?: string };
          if (typeof errBody.error === 'string' && errBody.error.trim()) {
            message = errBody.error;
          }
        } catch {
          // Keep fallback message.
        }
        setRenderError({ status: response.status, message });
        return;
      }

      const data = (await response.json()) as {
        jobId: string;
        status: 'queued';
      };
      if (renderAbortRef.current !== controller) return;

      activeJobIdRef.current = data.jobId;
      setRenderJob({
        jobId: data.jobId,
        status: data.status,
      });
    } catch (err) {
      if (renderAbortRef.current !== controller) return;
      if (err instanceof Error && err.name === 'AbortError') return;
      setRenderError({
        status: 502,
        message: 'Không thể kết nối đến máy chủ để gửi lệnh render.',
      });
    } finally {
      if (renderAbortRef.current === controller) {
        setIsDispatching(false);
        renderAbortRef.current = null;
      }
    }
  };

  const handleDownloadZip = () => {
    if (!script) return;
    const cleanScript = buildCleanScript(script);
    const html = buildHyperFramesHtml(cleanScript);
    const scriptJson = JSON.stringify(cleanScript, null, 2);
    const readme = buildHyperFramesReadme(cleanScript);

    const zipBytes = createZipBytes([
      { name: 'index.html', content: html },
      { name: 'script.json', content: scriptJson },
      { name: 'README.md', content: readme },
    ]);

    const blob = new Blob([zipBytes.slice().buffer], {
      type: 'application/zip',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'hyperframes-video.zip';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const updateSlide = (index: number, patch: Partial<VideoSlide>) => {
    setScript((prev) => {
      if (!prev) return prev;
      const nextSlides = prev.slides.map((slide, i) =>
        i === index ? { ...slide, ...patch } : slide,
      );
      const nextTotal = nextSlides.reduce((sum, s) => sum + s.durationSec, 0);
      return {
        ...prev,
        slides: nextSlides,
        totalDurationSec: nextTotal,
      };
    });
  };

  const isRenderActive =
    renderJob?.status === 'queued' || renderJob?.status === 'in_progress';

  return (
    <AppShell activeTool="video">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <header className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Video giảng bài
          </h1>
          <p className="mt-1 text-sm text-muted">
            Chuyển 1 câu toán thành kịch bản trình chiếu ngắn (1–3 phút), xem
            nhanh trên trình duyệt hoặc xuất video <code>.mp4</code> bằng
            HyperFrames.
          </p>
        </header>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left column: Problem input */}
          <div className="space-y-3 lg:col-span-5 xl:col-span-4">
            <ProblemInput
              onSubmit={handleGenerate}
              submitLabel="Tạo kịch bản video (1–3 phút)"
              textareaLabel="Nội dung 1 câu toán cần làm video"
              textareaPlaceholder="Dán 1 câu toán (hoặc tải ảnh chụp câu đó)..."
              isLoading={isLoading}
              modelChoice={modelChoice}
              onModelChoiceChange={setModelChoice}
            />

            <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-muted px-3.5 py-2.5 text-xs leading-relaxed text-muted">
              <Clock
                className="mt-0.5 h-4 w-4 shrink-0 text-accent-text"
                aria-hidden
              />
              <p>
                Mẹo: Nên làm mỗi video 1 câu (1–3 phút) để học sinh dễ theo dõi
                và render nhanh.
              </p>
            </div>
          </div>

          {/* Right column: Video player, HyperFrames export, and slide editor */}
          <div className="space-y-4 lg:col-span-7 xl:col-span-8">
            {/* Permanent AI draft banner */}
            <div className="flex items-start gap-2.5 rounded-xl border border-border bg-surface-muted px-4 py-3 text-xs leading-relaxed text-foreground">
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-accent-text"
                aria-hidden
              />
              <p>
                Bản nháp AI — vui lòng kiểm tra lại trước khi phát cho học sinh.
              </p>
            </div>

            {/* Error banner */}
            {error ? (
              <div
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-100"
              >
                <div className="flex items-start gap-2.5">
                  <XCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-300"
                    aria-hidden
                  />
                  <div className="space-y-2">
                    <p className="font-semibold">
                      {error.code === 'RATE_LIMITED'
                        ? 'API Gemini tạm chạm giới hạn tốc độ (429)'
                        : error.code === 'INVALID_OUTPUT'
                          ? 'Định dạng phản hồi AI chưa hợp lệ'
                          : 'Đã xảy ra lỗi khi tạo kịch bản video'}
                    </p>
                    <p className="text-xs leading-relaxed">{error.message}</p>
                    {error.code === 'RATE_LIMITED' ? (
                      <button
                        type="button"
                        onClick={handleSwitchModel}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-900 transition-colors hover:bg-red-100 dark:border-red-800 dark:bg-red-950 dark:text-red-100 dark:hover:bg-red-900/50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                        <span>Chuyển sang model còn lại</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {/* Loading skeleton */}
            {isLoading ? (
              <div
                aria-live="polite"
                aria-label="Đang tạo kịch bản video bài giảng"
                className="space-y-4"
              >
                <div className="animate-pulse rounded-xl border border-border bg-surface p-5">
                  <div className="aspect-video w-full rounded-lg bg-surface-muted" />
                  <div className="mt-4 flex gap-2">
                    <div className="h-8 w-24 rounded bg-surface-muted" />
                    <div className="h-8 w-24 rounded bg-surface-muted" />
                    <div className="h-8 w-32 rounded bg-surface-muted" />
                  </div>
                </div>
                <div className="animate-pulse rounded-xl border border-border bg-surface p-5">
                  <div className="h-4 w-44 rounded bg-surface-muted" />
                  <div className="mt-3 h-10 w-full rounded bg-surface-muted" />
                  <div className="mt-2 h-10 w-full rounded bg-surface-muted" />
                </div>
              </div>
            ) : null}

            {/* Empty state */}
            {!script && !isLoading && !error ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface px-6 py-14 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-accent-border bg-accent-soft text-accent-text">
                  <Video className="h-6 w-6" aria-hidden />
                </span>
                <h2 className="mt-4 text-base font-semibold text-foreground">
                  Chưa có kịch bản video nào
                </h2>
                <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">
                  Dán 1 câu toán hoặc tải ảnh chụp câu đó ở cột bên trái rồi bấm
                  &ldquo;Tạo kịch bản video (1–3 phút)&rdquo;. Bạn có thể phát
                  ngay trên trình duyệt hoặc xuất <code>.mp4</code> bằng
                  HyperFrames.
                </p>
              </div>
            ) : null}

            {/* Script workspace */}
            {script && !isLoading ? (
              <div className="space-y-4">
                {/* Summary + Mode Tabs */}
                <section className="rounded-xl border border-border bg-surface p-4 shadow-xs sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-foreground">
                        {script.title}
                      </h2>
                      <p className="mt-0.5 text-xs text-muted">
                        {script.slides.length} slide · Tổng thời lượng{' '}
                        {formatDuration(script.totalDurationSec)}
                      </p>
                    </div>

                    {/* Mode Tabs */}
                    <div
                      role="tablist"
                      aria-label="Chế độ xuất video"
                      className="inline-flex rounded-lg border border-border bg-surface-muted p-1"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mode === 'quick'}
                        onClick={() => setMode('quick')}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                          mode === 'quick'
                            ? 'bg-surface text-accent-text shadow-xs'
                            : 'text-muted hover:text-foreground'
                        }`}
                      >
                        <MonitorPlay className="h-3.5 w-3.5" aria-hidden />
                        <span>Chế độ Nhanh (Trình duyệt)</span>
                      </button>

                      <button
                        type="button"
                        role="tab"
                        aria-selected={mode === 'hyperframes'}
                        onClick={() => setMode('hyperframes')}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                          mode === 'hyperframes'
                            ? 'bg-surface text-accent-text shadow-xs'
                            : 'text-muted hover:text-foreground'
                        }`}
                      >
                        <Film className="h-3.5 w-3.5" aria-hidden />
                        <span>Chế độ HyperFrames (.mp4 / .zip)</span>
                      </button>
                    </div>
                  </div>

                  {/* Tab 1: Quick Browser Player */}
                  {mode === 'quick' ? (
                    <div className="mt-4">
                      <QuickVideoPlayer script={script} voice={voice} />
                    </div>
                  ) : null}

                  {/* Tab 2: HyperFrames (.mp4 / .zip) */}
                  {mode === 'hyperframes' ? (
                    <div className="mt-4 space-y-4">
                      <div className="rounded-lg border border-border bg-surface-muted/60 p-4">
                        <h3 className="text-sm font-semibold text-foreground">
                          Xuất video Full HD 1080p bằng HyperFrames
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-muted">
                          HyperFrames kết xuất từng khung hình 1920×1080 kèm hiệu
                          ứng chuyển cảnh, KaTeX và giọng đọc tiếng Việt cảm xúc
                          (Gemini Native TTS, tự fallback Edge TTS) thành tệp{' '}
                          <code>.mp4</code>. Bạn có thể render tự động trên
                          GitHub Actions hoặc tải gói project <code>.zip</code>{' '}
                          để tự render trên máy.
                        </p>

                        {/* Voice selector */}
                        <div className="mt-4 max-w-xs">
                          <label
                            htmlFor="hf-voice-select"
                            className="block text-xs font-medium text-foreground"
                          >
                            Giọng đọc tiếng Việt (Gemini Native TTS)
                          </label>
                          <select
                            id="hf-voice-select"
                            disabled={isDispatching || isRenderActive}
                            value={voice}
                            onChange={(e) =>
                              setVoice(e.target.value as VoiceChoice)
                            }
                            className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
                          >
                            <option value="female">
                              Nữ — Ấm áp, truyền cảm (Gemini Kore)
                            </option>
                            <option value="male">
                              Nam — Thân thiện, rõ ràng (Gemini Puck)
                            </option>
                          </select>
                        </div>

                        {/* Action buttons */}
                        <div className="mt-4 flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={handleTriggerRender}
                            disabled={isDispatching || isRenderActive}
                            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isDispatching || isRenderActive ? (
                              <Loader2
                                className="h-4 w-4 animate-spin"
                                aria-hidden
                              />
                            ) : (
                              <CloudCog className="h-4 w-4" aria-hidden />
                            )}
                            <span>
                              {isDispatching
                                ? 'Đang gửi lệnh render...'
                                : isRenderActive
                                  ? 'Đang chờ GitHub Actions...'
                                  : 'Render .mp4 qua GitHub Actions'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={handleDownloadZip}
                            className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-muted"
                          >
                            <FileArchive
                              className="h-4 w-4 text-accent-text"
                              aria-hidden
                            />
                            <span>Tải project HyperFrames (.zip)</span>
                          </button>
                        </div>
                      </div>

                      {/* Live render job status */}
                      {renderJob ? (
                        <div
                          role="status"
                          className={`rounded-xl border p-4 text-xs ${
                            renderJob.status === 'completed'
                              ? 'border-accent-border bg-accent-soft text-foreground'
                              : renderJob.status === 'failed'
                                ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-100'
                                : 'border-border bg-surface text-foreground'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-start gap-2.5">
                              {renderJob.status === 'completed' ? (
                                <CheckCircle2
                                  className="mt-0.5 h-4 w-4 shrink-0 text-accent-text"
                                  aria-hidden
                                />
                              ) : renderJob.status === 'failed' ? (
                                <XCircle
                                  className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-300"
                                  aria-hidden
                                />
                              ) : (
                                <Loader2
                                  className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-accent-text"
                                  aria-hidden
                                />
                              )}

                              <div>
                                <p className="font-semibold">
                                  {renderJob.status === 'queued'
                                    ? 'Đang xếp hàng...'
                                    : renderJob.status === 'in_progress'
                                      ? 'Đang render trên GitHub Actions (2–5 phút)...'
                                      : renderJob.status === 'completed'
                                        ? 'Hoàn tất! Video .mp4 đã sẵn sàng.'
                                        : (renderJob.error ??
                                          'Quá trình render trên GitHub Actions gặp lỗi.')}
                                </p>
                                <p className="mt-0.5 text-muted">
                                  Mã tác vụ: <code>{renderJob.jobId}</code>
                                  {isRenderActive
                                    ? ' · Tự động cập nhật mỗi 10 giây'
                                    : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {renderJob.status === 'completed' &&
                              renderJob.downloadUrl ? (
                                <a
                                  href={renderJob.downloadUrl}
                                  download={
                                    renderJob.fileName ?? 'trogiang-video.mp4'
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
                                >
                                  <Download
                                    className="h-3.5 w-3.5"
                                    aria-hidden
                                  />
                                  <span>Tải video .mp4</span>
                                </a>
                              ) : null}

                              {renderJob.runUrl ? (
                                <a
                                  href={renderJob.runUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted"
                                >
                                  <span>Xem tiến độ GitHub</span>
                                  <ExternalLink
                                    className="h-3.5 w-3.5"
                                    aria-hidden
                                  />
                                </a>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {/* Render error / 503 setup instructions */}
                      {renderError ? (
                        <div
                          role="alert"
                          className={`rounded-xl border p-4 text-xs leading-relaxed ${
                            renderError.status === 503
                              ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-100'
                              : 'border-red-300 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-100'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <AlertCircle
                              className="mt-0.5 h-4 w-4 shrink-0"
                              aria-hidden
                            />
                            <div className="space-y-1.5">
                              <p className="font-semibold">
                                {renderError.status === 503
                                  ? 'Chưa cấu hình GitHub Actions để render .mp4'
                                  : 'Không thể hoàn tất yêu cầu render'}
                              </p>
                              <p>{renderError.message}</p>
                              {renderError.status === 503 ? (
                                <p>
                                  Để bật render <code>.mp4</code> tự động, hãy
                                  thêm biến môi trường <code>GITHUB_TOKEN</code>{' '}
                                  (quyền <code>actions:write</code> và{' '}
                                  <code>contents:write</code>) cùng{' '}
                                  <code>GITHUB_REPO</code> (dạng{' '}
                                  <code>owner/repo</code>) trong phần cài đặt
                                  Vercel. Trong lúc chờ cấu hình, bạn vẫn có thể
                                  bấm{' '}
                                  <strong>Tải project HyperFrames (.zip)</strong>{' '}
                                  ở trên để chạy <code>npx hyperframes render</code>{' '}
                                  trên máy.
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </section>

                {/* Collapsible Per-Slide Script Editor */}
                <section
                  aria-label="Chỉnh sửa kịch bản từng slide"
                  className="rounded-xl border border-border bg-surface p-4 shadow-xs sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal
                        className="h-4 w-4 text-accent-text"
                        aria-hidden
                      />
                      <h3 className="text-sm font-semibold text-foreground">
                        Chỉnh sửa kịch bản từng slide ({script.slides.length}{' '}
                        slide)
                      </h3>
                    </div>
                    <p className="text-xs text-muted">
                      Mọi thay đổi được cập nhật ngay cho cả Trình phát nhanh và
                      HyperFrames.
                    </p>
                  </div>

                  <div className="space-y-2">
                    {script.slides.map((slide, index) => {
                      const isExpanded = expandedSlideId === slide.id;
                      return (
                        <div
                          key={slide.id}
                          className="rounded-lg border border-border bg-surface-muted/40"
                        >
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() =>
                              setExpandedSlideId((prev) =>
                                prev === slide.id ? null : slide.id,
                              )
                            }
                            className="flex w-full items-center justify-between gap-3 rounded-lg px-3.5 py-3 text-left transition-colors hover:bg-surface-muted"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="shrink-0 rounded-md border border-accent-border bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-text">
                                {index + 1}. {SLIDE_KIND_LABELS[slide.kind]}
                              </span>
                              <span className="truncate text-sm font-medium text-foreground">
                                {slide.heading}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-2 text-xs text-muted">
                              <span className="tabular-nums">
                                {slide.durationSec}s
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="h-4 w-4" aria-hidden />
                              ) : (
                                <ChevronDown className="h-4 w-4" aria-hidden />
                              )}
                            </div>
                          </button>

                          {isExpanded ? (
                            <div className="space-y-3 border-t border-border bg-surface p-4">
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                                <div className="sm:col-span-3">
                                  <label
                                    htmlFor={`slide-heading-${slide.id}`}
                                    className="block text-xs font-medium text-foreground"
                                  >
                                    Tiêu đề slide
                                  </label>
                                  <input
                                    id={`slide-heading-${slide.id}`}
                                    type="text"
                                    value={slide.heading}
                                    onChange={(e) =>
                                      updateSlide(index, {
                                        heading: e.target.value,
                                      })
                                    }
                                    className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-foreground focus:border-accent focus:outline-none"
                                  />
                                </div>

                                <div>
                                  <label
                                    htmlFor={`slide-duration-${slide.id}`}
                                    className="block text-xs font-medium text-foreground"
                                  >
                                    Thời lượng (giây)
                                  </label>
                                  <input
                                    id={`slide-duration-${slide.id}`}
                                    type="number"
                                    min={4}
                                    max={60}
                                    value={slide.durationSec}
                                    onChange={(e) => {
                                      const raw = Number(e.target.value);
                                      if (!Number.isFinite(raw)) return;
                                      const clamped = Math.min(
                                        60,
                                        Math.max(4, Math.round(raw)),
                                      );
                                      updateSlide(index, {
                                        durationSec: clamped,
                                      });
                                    }}
                                    className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-foreground focus:border-accent focus:outline-none"
                                  />
                                </div>
                              </div>

                              <div>
                                <label
                                  htmlFor={`slide-bullets-${slide.id}`}
                                  className="block text-xs font-medium text-foreground"
                                >
                                  Các ý chính (mỗi dòng 1 gạch đầu dòng)
                                </label>
                                <textarea
                                  id={`slide-bullets-${slide.id}`}
                                  rows={3}
                                  value={slide.bullets.join('\n')}
                                  onChange={(e) =>
                                    updateSlide(index, {
                                      bullets: e.target.value.split('\n'),
                                    })
                                  }
                                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none"
                                />
                              </div>

                              <div>
                                <label
                                  htmlFor={`slide-formula-${slide.id}`}
                                  className="block text-xs font-medium text-foreground"
                                >
                                  Công thức trọng tâm (không bắt buộc)
                                </label>
                                <input
                                  id={`slide-formula-${slide.id}`}
                                  type="text"
                                  value={slide.mathFormula ?? ''}
                                  onChange={(e) =>
                                    updateSlide(index, {
                                      mathFormula: e.target.value || undefined,
                                    })
                                  }
                                  placeholder="Ví dụ: Δ = b² - 4ac"
                                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-foreground focus:border-accent focus:outline-none"
                                />
                                {slide.mathFormula ? (
                                  <p className="mt-1.5 rounded-md border border-accent-border bg-accent-soft px-2.5 py-1 text-xs text-foreground">
                                    <span className="font-medium text-accent-text">
                                      Xem nhanh:{' '}
                                    </span>
                                    <MathText text={slide.mathFormula} />
                                  </p>
                                ) : null}
                              </div>

                              <div>
                                <label
                                  htmlFor={`slide-narration-${slide.id}`}
                                  className="block text-xs font-medium text-foreground"
                                >
                                  Lời giảng (đọc bằng giọng nói tiếng Việt)
                                </label>
                                <textarea
                                  id={`slide-narration-${slide.id}`}
                                  rows={3}
                                  value={slide.narration}
                                  onChange={(e) =>
                                    updateSlide(index, {
                                      narration: e.target.value,
                                    })
                                  }
                                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none"
                                />
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
