'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Lightbulb,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { MathText } from '@/components/math-text';
import {
  ProblemInput,
  type ProblemInputSubmitData,
} from '@/components/problem-input';
import type { ModelChoice } from '@/lib/gemini';
import type { ErrorAnalysis } from '@/lib/phase2-schemas';

interface ToolErrorState {
  code: 'RATE_LIMITED' | 'INVALID_OUTPUT' | 'SERVER_ERROR';
  message: string;
}

const ERROR_CATEGORY_META: Record<
  ErrorAnalysis['errors'][number]['category'],
  { label: string; badgeClass: string }
> = {
  concept: {
    label: 'Hiểu sai khái niệm',
    badgeClass:
      'border-purple-200 bg-purple-50 text-purple-800 dark:border-purple-900/60 dark:bg-purple-950/40 dark:text-purple-200',
  },
  calculation: {
    label: 'Sai tính toán',
    badgeClass:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200',
  },
  misread: {
    label: 'Đọc nhầm đề',
    badgeClass:
      'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200',
  },
  foundation: {
    label: 'Hổng kiến thức nền',
    badgeClass:
      'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200',
  },
};

export default function ErrorAnalysisPage() {
  const [modelChoice, setModelChoice] = useState<ModelChoice>('fast');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<ToolErrorState | null>(null);
  const [analysis, setAnalysis] = useState<ErrorAnalysis | null>(null);
  const [revealedAnswers, setRevealedAnswers] = useState<Record<number, boolean>>({});

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleAnalyze = async (data: ProblemInputSubmitData) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    setAnalysis(null);
    setRevealedAnswers({});

    try {
      const response = await fetch('/api/analyze-errors', {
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
            : 'Không thể phân tích bài làm. Vui lòng thử lại.';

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

      const result = (await response.json()) as ErrorAnalysis;
      if (abortRef.current !== controller) return;

      setAnalysis(result);
      setRevealedAnswers({});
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

  const toggleAnswer = (index: number) => {
    setRevealedAnswers((prev) => ({
      ...prev,
      [index]: !prev[index],
    }));
  };

  return (
    <AppShell activeTool="phan-tich-loi">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <header className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Phân tích lỗi bài làm học sinh
          </h1>
          <p className="mt-1 text-sm text-muted">
            Chẩn đoán nguyên nhân sai từ ảnh hoặc PDF bài làm, gợi ý cách
            giảng lại dễ hiểu cho học sinh yếu và tạo 2–3 bài luyện bù đúng
            trọng tâm.
          </p>
        </header>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left column: Student work upload + privacy check */}
          <div className="lg:col-span-5 xl:col-span-4">
            <ProblemInput
              onSubmit={handleAnalyze}
              submitLabel="Phân tích lỗi bài làm"
              isLoading={isLoading}
              requireFiles={true}
              requirePrivacy={true}
              textareaLabel="Đề bài gốc (không bắt buộc — dán thêm nếu đề không rõ trong ảnh)"
              textareaPlaceholder="Ví dụ: Đề yêu cầu giải phương trình bậc hai, học sinh hay quên điều kiện..."
              modelChoice={modelChoice}
              onModelChoiceChange={setModelChoice}
            />
          </div>

          {/* Right column: Diagnostic summary, strengths, errors & remedial practice */}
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
                          : 'Đã xảy ra lỗi khi phân tích bài làm'}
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
                aria-label="Đang phân tích lỗi bài làm học sinh"
                className="space-y-4"
              >
                <div className="animate-pulse rounded-xl border border-border bg-surface p-5">
                  <div className="h-4 w-40 rounded bg-surface-muted" />
                  <div className="mt-3 h-3.5 w-full rounded bg-surface-muted" />
                  <div className="mt-2 h-3.5 w-4/5 rounded bg-surface-muted" />
                </div>
                {[0, 1].map((item) => (
                  <div
                    key={item}
                    className="animate-pulse rounded-xl border border-border bg-surface p-5"
                  >
                    <div className="flex items-center gap-2">
                      <div className="h-5 w-28 rounded bg-surface-muted" />
                      <div className="h-5 w-36 rounded bg-surface-muted" />
                    </div>
                    <div className="mt-3 h-3.5 w-full rounded bg-surface-muted" />
                    <div className="mt-2 h-3.5 w-5/6 rounded bg-surface-muted" />
                  </div>
                ))}
              </div>
            ) : null}

            {/* Empty state */}
            {!analysis && !isLoading && !error ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface px-6 py-14 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-accent-border bg-accent-soft text-accent-text">
                  <BarChart3 className="h-6 w-6" aria-hidden />
                </span>
                <h2 className="mt-4 text-base font-semibold text-foreground">
                  Chưa có kết quả phân tích nào
                </h2>
                <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">
                  Tải lên ảnh hoặc PDF bài làm học sinh (đã che thông tin cá
                  nhân), tích vào ô xác nhận bảo mật rồi bấm &ldquo;Phân tích
                  lỗi bài làm&rdquo;.
                </p>
              </div>
            ) : null}

            {/* Analysis Results */}
            {analysis && !isLoading ? (
              <div className="space-y-4">
                {/* Summary Card */}
                <section className="rounded-xl border border-border bg-surface p-5 shadow-xs">
                  <p className="text-xs font-semibold uppercase tracking-wider text-accent-text">
                    Tổng quan bài làm học sinh
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-foreground">
                    <MathText text={analysis.studentWorkSummary} />
                  </p>
                </section>

                {/* Strengths (soft emerald list) */}
                {analysis.strengths.length > 0 ? (
                  <section className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
                    <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300"
                        aria-hidden
                      />
                      <h2>Điểm HS làm tốt</h2>
                    </div>
                    <ul className="mt-3 space-y-2 text-sm leading-relaxed text-emerald-950 dark:text-emerald-100">
                      {analysis.strengths.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span
                            aria-hidden
                            className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400"
                          />
                          <span>
                            <MathText text={item} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {/* Errors to fix */}
                <section className="space-y-3">
                  <div className="flex items-center gap-2 px-1">
                    <AlertTriangle
                      className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                      aria-hidden
                    />
                    <h2 className="text-sm font-semibold text-foreground">
                      Các lỗi cần sửa ({analysis.errors.length})
                    </h2>
                  </div>

                  {analysis.errors.length === 0 ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100">
                      Không phát hiện lỗi sai rõ rệt trong bài làm đã tải lên.
                    </div>
                  ) : (
                    analysis.errors.map((errItem, idx) => {
                      const categoryMeta = ERROR_CATEGORY_META[errItem.category];
                      return (
                        <article
                          key={idx}
                          className="rounded-xl border border-border bg-surface p-5 shadow-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${categoryMeta.badgeClass}`}
                            >
                              {categoryMeta.label}
                            </span>
                            <span className="inline-flex items-center rounded-md border border-border bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-foreground">
                              {errItem.location}
                            </span>
                          </div>

                          <p className="mt-3 text-sm leading-relaxed text-foreground">
                            <MathText text={errItem.whatWentWrong} />
                          </p>

                          <div className="mt-3.5 flex items-start gap-2.5 rounded-lg border border-accent-border bg-accent-soft p-3.5 text-sm leading-relaxed text-foreground">
                            <Lightbulb
                              className="mt-0.5 h-4 w-4 shrink-0 text-accent-text"
                              aria-hidden
                            />
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wide text-accent-text">
                                Cách giải thích sửa lỗi cho HS yếu
                              </p>
                              <p className="mt-1 text-sm leading-relaxed text-foreground">
                                <MathText text={errItem.howToExplain} />
                              </p>
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </section>

                {/* Remedial Practice Problems */}
                {analysis.remedialProblems.length > 0 ? (
                  <section className="space-y-3">
                    <div className="flex items-center gap-2 px-1">
                      <BookOpenCheck
                        className="h-4 w-4 shrink-0 text-accent-text"
                        aria-hidden
                      />
                      <h2 className="text-sm font-semibold text-foreground">
                        Bài tập luyện bù ({analysis.remedialProblems.length} câu)
                      </h2>
                    </div>

                    {analysis.remedialProblems.map((item, idx) => {
                      const isAnswerVisible = Boolean(revealedAnswers[idx]);
                      return (
                        <article
                          key={idx}
                          className="rounded-xl border border-border bg-surface p-5 shadow-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-foreground">
                                Câu {idx + 1}
                              </span>
                              <span className="inline-flex items-center rounded-md border border-accent-border bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent-text">
                                <MathText text={item.focus} />
                              </span>
                            </div>

                            <button
                              type="button"
                              aria-expanded={isAnswerVisible}
                              onClick={() => toggleAnswer(idx)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted"
                            >
                              {isAnswerVisible ? (
                                <>
                                  <EyeOff
                                    className="h-3.5 w-3.5 text-accent-text"
                                    aria-hidden
                                  />
                                  <span>Ẩn đáp án</span>
                                </>
                              ) : (
                                <>
                                  <Eye
                                    className="h-3.5 w-3.5 text-accent-text"
                                    aria-hidden
                                  />
                                  <span>Hiện đáp án</span>
                                </>
                              )}
                            </button>
                          </div>

                          <p className="mt-3 text-sm leading-relaxed text-foreground">
                            <MathText text={item.problem} />
                          </p>

                          {isAnswerVisible ? (
                            <div className="mt-3 inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                              <span>Đáp án:</span>
                              <MathText text={item.answer} />
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </section>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
