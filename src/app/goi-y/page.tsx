'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  EyeOff,
  HelpCircle,
  Info,
  ListChecks,
  Lock,
  RefreshCw,
  RotateCcw,
  Unlock,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { MathText } from '@/components/math-text';
import {
  ProblemInput,
  type ProblemInputSubmitData,
} from '@/components/problem-input';
import type { ModelChoice } from '@/lib/gemini';
import type { HintCollection, HintLadder } from '@/lib/phase2-schemas';

interface ToolErrorState {
  code: 'RATE_LIMITED' | 'INVALID_OUTPUT' | 'SERVER_ERROR';
  message: string;
}

interface QuestionProgress {
  revealedCount: number;
  showSolution: boolean;
}

function normalizeHintsResponse(raw: HintCollection | HintLadder): HintCollection {
  if ('items' in raw && Array.isArray(raw.items)) {
    return raw;
  }
  return {
    examTitle: undefined,
    items: [{ number: 'Câu 1', ...(raw as HintLadder) }],
  };
}

export default function HintsPage() {
  const [modelChoice, setModelChoice] = useState<ModelChoice>('fast');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<ToolErrorState | null>(null);
  const [collection, setCollection] = useState<HintCollection | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [progressByIdx, setProgressByIdx] = useState<Record<number, QuestionProgress>>({});

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const items = collection?.items ?? [];
  const activeIdx = Math.min(selectedIdx, Math.max(0, items.length - 1));
  const ladder = items[activeIdx] ?? null;
  const activeProgress = progressByIdx[activeIdx] ?? {
    revealedCount: 1,
    showSolution: false,
  };
  const revealedCount = activeProgress.revealedCount;
  const showSolution = activeProgress.showSolution;

  const setActiveProgress = (updater: (prev: QuestionProgress) => QuestionProgress) => {
    setProgressByIdx((map) => {
      const current = map[activeIdx] ?? { revealedCount: 1, showSolution: false };
      return { ...map, [activeIdx]: updater(current) };
    });
  };

  const setShowSolution = (next: boolean | ((prev: boolean) => boolean)) => {
    setActiveProgress((prev) => ({
      ...prev,
      showSolution: typeof next === 'function' ? next(prev.showSolution) : next,
    }));
  };

  const orderedHints = useMemo(() => {
    if (!ladder) return [];
    return [...ladder.hints].sort((a, b) => a.level - b.level);
  }, [ladder]);

  const totalHints = orderedHints.length;

  const handleGenerate = async (data: ProblemInputSubmitData) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    setCollection(null);
    setSelectedIdx(0);
    setProgressByIdx({});

    try {
      const response = await fetch('/api/hints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        signal: controller.signal,
      });

      if (abortRef.current !== controller) return;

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
            : 'Không thể tạo thang gợi ý. Vui lòng thử lại.';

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
          // Keep fallback error message when response body is not JSON.
        }

        setError({ code, message });
        return;
      }

      const rawResult = (await response.json()) as HintCollection | HintLadder;
      if (abortRef.current !== controller) return;

      const normalized = normalizeHintsResponse(rawResult);
      setCollection(normalized);
      setSelectedIdx(0);
      setProgressByIdx({});
    } catch (err) {
      if (abortRef.current !== controller) return;
      if (err instanceof Error && err.name === 'AbortError') return;
      setError({
        code: 'SERVER_ERROR',
        message: 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại.',
      });
    } finally {
      if (abortRef.current === controller) {
        setIsLoading(false);
        abortRef.current = null;
      }
    }
  };

  const handleSwitchModel = () => {
    setModelChoice((prev) => (prev === 'fast' ? 'alt' : 'fast'));
    setError(null);
  };

  const handleRevealNext = () => {
    setActiveProgress((prev) => ({
      ...prev,
      revealedCount: Math.min(prev.revealedCount + 1, totalHints),
    }));
  };

  const handleRevealAll = () => {
    setActiveProgress((prev) => ({ ...prev, revealedCount: totalHints }));
  };

  const handleResetReveal = () => {
    setActiveProgress((prev) => ({ ...prev, revealedCount: 1 }));
  };

  const nextStepNumber = Math.min(revealedCount + 1, totalHints);
  const allHintsRevealed = totalHints > 0 && revealedCount >= totalHints;

  return (
    <AppShell activeTool="goi-y">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <header className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Gợi ý từng bước (Thang gợi ý)
          </h1>
          <p className="mt-1 text-sm text-muted">
            Tải lên cả đề PDF/ảnh chụp hoặc nhập 1 bài toán, chọn từng câu để mở
            gợi ý từng nấc dẫn dắt học sinh tự tìm lời giải.
          </p>
        </header>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left column: Problem input */}
          <div className="lg:col-span-5 xl:col-span-4">
            <ProblemInput
              onSubmit={handleGenerate}
              submitLabel="Tạo thang gợi ý"
              isLoading={isLoading}
              modelChoice={modelChoice}
              onModelChoiceChange={setModelChoice}
            />
          </div>

          {/* Right column: Interactive progressive hint ladder */}
          <div className="space-y-4 lg:col-span-7 xl:col-span-8">
            {/* Permanent AI draft banner */}
            <div className="flex items-start gap-2.5 rounded-xl border border-border bg-surface-muted px-4 py-3 text-xs leading-relaxed text-foreground">
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-accent-text"
                aria-hidden
              />
              <p>
                Bản nháp tự động — vui lòng kiểm tra lại trước khi phát cho học sinh.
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
                        ? 'Hệ thống đang tạm chạm giới hạn tốc độ (429)'
                        : error.code === 'INVALID_OUTPUT'
                          ? 'Định dạng phản hồi chưa hợp lệ'
                          : 'Đã xảy ra lỗi khi tạo thang gợi ý'}
                    </p>
                    <p className="text-xs leading-relaxed">{error.message}</p>
                    {error.code === 'RATE_LIMITED' ? (
                      <button
                        type="button"
                        onClick={handleSwitchModel}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-900 transition-colors hover:bg-red-100 dark:border-red-800 dark:bg-red-950 dark:text-red-100 dark:hover:bg-red-900/50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                        <span>Đổi sang chế độ xử lý còn lại</span>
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
                aria-label="Đang tạo thang gợi ý từng bước"
                className="space-y-4"
              >
                <div className="animate-pulse rounded-xl border border-border bg-surface p-5">
                  <div className="h-4 w-32 rounded bg-surface-muted" />
                  <div className="mt-3 h-4 w-4/5 rounded bg-surface-muted" />
                </div>
                {[0, 1, 2].map((item) => (
                  <div
                    key={item}
                    className="animate-pulse rounded-xl border border-border bg-surface p-5"
                  >
                    <div className="flex items-center gap-2">
                      <div className="h-5 w-16 rounded bg-surface-muted" />
                      <div className="h-5 w-44 rounded bg-surface-muted" />
                    </div>
                    <div className="mt-3 h-3.5 w-full rounded bg-surface-muted" />
                    <div className="mt-2 h-3.5 w-5/6 rounded bg-surface-muted" />
                  </div>
                ))}
              </div>
            ) : null}

            {/* Empty state */}
            {!ladder && !isLoading && !error ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface px-6 py-14 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-accent-border bg-accent-soft text-accent-text">
                  <ListChecks className="h-6 w-6" aria-hidden />
                </span>
                <h2 className="mt-4 text-base font-semibold text-foreground">
                  Chưa có thang gợi ý nào
                </h2>
                <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">
                  Nhập đề bài Toán hoặc tải lên PDF/ảnh ở cột bên trái rồi bấm
                  &ldquo;Tạo thang gợi ý&rdquo;. Hệ thống sẽ mở sẵn Nấc 1 để bạn
                  dẫn dắt học sinh từng bước.
                </p>
              </div>
            ) : null}

            {/* Progressive Hint Ladder Result */}
            {ladder && !isLoading ? (
              <div className="space-y-4">
                {/* Multi-question exam selector */}
                {items.length > 1 ? (
                  <section
                    aria-label="Chọn câu hỏi trong đề"
                    className="rounded-xl border border-border bg-surface p-4 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-accent-text">
                          {collection?.examTitle || `Danh sách câu hỏi (${items.length} câu)`}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Chọn từng câu để mở thang gợi ý riêng ({items.length} câu)
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={activeIdx <= 0}
                          onClick={() => setSelectedIdx((i) => Math.max(0, i - 1))}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
                          <span>Câu trước</span>
                        </button>
                        <button
                          type="button"
                          disabled={activeIdx >= items.length - 1}
                          onClick={() =>
                            setSelectedIdx((i) => Math.min(items.length - 1, i + 1))
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <span>Câu sau</span>
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {items.map((item, idx) => {
                        const isSelected = idx === activeIdx;
                        const prog = progressByIdx[idx];
                        const hasOpened = Boolean(
                          prog && (prog.revealedCount > 1 || prog.showSolution),
                        );
                        return (
                          <button
                            key={`${item.number}-${idx}`}
                            type="button"
                            onClick={() => setSelectedIdx(idx)}
                            aria-current={isSelected ? 'true' : undefined}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                              isSelected
                                ? 'border-accent bg-accent-soft text-accent-text shadow-xs'
                                : 'border-border bg-surface-muted/60 text-foreground hover:border-accent/60 hover:bg-surface-muted'
                            }`}
                          >
                            <span>{item.number}</span>
                            {hasOpened ? (
                              <span
                                className="h-1.5 w-1.5 rounded-full bg-teal-500"
                                aria-hidden
                              />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ) : null}

                {/* Problem Summary Card */}
                <section className="rounded-xl border border-border bg-surface p-5 shadow-xs">
                  <p className="text-xs font-semibold uppercase tracking-wider text-accent-text">
                    {items.length > 1
                      ? `${ladder.number} — Tóm tắt đề bài`
                      : 'Tóm tắt đề bài'}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-foreground">
                    <MathText text={ladder.problemSummary} />
                  </p>
                </section>

                {/* Progressive Reveal Controls */}
                <section
                  aria-label="Điều khiển mở gợi ý từng nấc"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 shadow-xs"
                >
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Thang gợi ý ({Math.min(revealedCount, totalHints)}/
                      {totalHints} nấc đang mở)
                    </h2>
                    <p className="mt-0.5 text-xs text-muted">
                      Mở từng nấc theo nhịp suy nghĩ của học sinh để tránh lộ
                      lời giải quá sớm.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={allHintsRevealed}
                      onClick={handleRevealNext}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Unlock className="h-3.5 w-3.5" aria-hidden />
                      <span>
                        {allHintsRevealed
                          ? `Đã mở hết (${totalHints}/${totalHints})`
                          : `Mở nấc tiếp theo (Nấc ${nextStepNumber}/${totalHints})`}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={allHintsRevealed}
                      onClick={handleRevealAll}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden />
                      <span>Mở toàn bộ</span>
                    </button>

                    <button
                      type="button"
                      disabled={revealedCount <= 1}
                      onClick={handleResetReveal}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                      <span>Ẩn lại từ đầu</span>
                    </button>
                  </div>
                </section>

                {/* Hint Cards */}
                <div className="space-y-3">
                  {orderedHints.map((item, idx) => {
                    const isRevealed = idx < revealedCount;

                    if (isRevealed) {
                      return (
                        <article
                          key={`${item.level}-${idx}`}
                          className="rounded-xl border border-border bg-surface p-5 shadow-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center rounded-md border border-accent-border bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent-text">
                              Nấc {item.level}
                            </span>
                            <h3 className="text-sm font-semibold text-foreground">
                              <MathText text={item.title} />
                            </h3>
                          </div>

                          <p className="mt-3 text-sm leading-relaxed text-foreground">
                            <MathText text={item.hint} />
                          </p>

                          {item.guidingQuestion ? (
                            <div className="mt-3.5 flex items-start gap-2 rounded-lg border border-accent-border bg-accent-soft p-3 text-sm leading-relaxed text-foreground">
                              <HelpCircle
                                className="mt-0.5 h-4 w-4 shrink-0 text-accent-text"
                                aria-hidden
                              />
                              <div>
                                <span className="font-semibold text-accent-text">
                                  Câu hỏi gợi mở cho HS:{' '}
                                </span>
                                <MathText text={item.guidingQuestion} />
                              </div>
                            </div>
                          ) : null}
                        </article>
                      );
                    }

                    return (
                      <article
                        key={`${item.level}-${idx}`}
                        className="rounded-xl border border-dashed border-border bg-surface-muted/60 p-5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-0.5 text-xs font-semibold text-muted">
                              <Lock className="h-3 w-3" aria-hidden />
                              <span>Nấc {item.level}</span>
                            </span>
                            <span className="text-xs font-medium text-muted">
                              Chưa mở khóa
                            </span>
                          </div>
                        </div>

                        <div
                          aria-hidden="true"
                          className="mt-3 select-none space-y-2 blur-xs"
                        >
                          <div className="h-3.5 w-3/4 rounded bg-border/80" />
                          <div className="h-3.5 w-1/2 rounded bg-border/60" />
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* Collapsible Final Solution Card (Hidden by default) */}
                <section className="rounded-xl border border-border bg-surface shadow-xs">
                  <button
                    type="button"
                    aria-expanded={showSolution}
                    onClick={() => setShowSolution((prev) => !prev)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-5 py-4 text-left transition-colors hover:bg-surface-muted/60"
                  >
                    <span className="flex items-center gap-2.5">
                      {showSolution ? (
                        <EyeOff
                          className="h-4 w-4 shrink-0 text-accent-text"
                          aria-hidden
                        />
                      ) : (
                        <Eye
                          className="h-4 w-4 shrink-0 text-accent-text"
                          aria-hidden
                        />
                      )}
                      <span>
                        <span className="block text-sm font-semibold text-foreground">
                          Xem lời giải hoàn chỉnh
                        </span>
                        <span className="block text-xs text-muted">
                          {showSolution
                            ? 'Bấm để ẩn đáp án và các bước giải chi tiết'
                            : 'Mặc định ẩn để tránh vô tình làm lộ đáp án cho học sinh'}
                        </span>
                      </span>
                    </span>
                    {showSolution ? (
                      <ChevronUp
                        className="h-4 w-4 shrink-0 text-muted"
                        aria-hidden
                      />
                    ) : (
                      <ChevronDown
                        className="h-4 w-4 shrink-0 text-muted"
                        aria-hidden
                      />
                    )}
                  </button>

                  {showSolution ? (
                    <div className="space-y-4 border-t border-border px-5 py-4">
                      {/* Red answer pill */}
                      <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                        <span>Đáp án:</span>
                        <MathText text={ladder.finalSolution.answer} />
                      </div>

                      {/* Blue steps */}
                      {ladder.finalSolution.steps.length > 0 ? (
                        <ol className="space-y-2 border-l-2 border-blue-200 pl-4 text-sm leading-relaxed text-blue-900 dark:border-blue-900/70 dark:text-blue-200">
                          {ladder.finalSolution.steps.map((step, stepIdx) => (
                            <li key={stepIdx}>
                              <MathText text={step} />
                            </li>
                          ))}
                        </ol>
                      ) : null}

                      {/* Optional Casio tip */}
                      {ladder.finalSolution.casioTip ? (
                        <div className="flex items-start gap-2 rounded-lg border border-accent-border bg-accent-soft p-3.5 text-xs leading-relaxed text-foreground">
                          <Calculator
                            className="mt-0.5 h-4 w-4 shrink-0 text-accent-text"
                            aria-hidden
                          />
                          <div>
                            <span className="font-semibold text-accent-text">
                              Mẹo bấm Casio:{' '}
                            </span>
                            <MathText text={ladder.finalSolution.casioTip} />
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </section>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
