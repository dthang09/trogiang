'use client';

import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ClipboardList,
  FileCheck2,
  Info,
  PenLine,
  Printer,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { MathText } from '@/components/math-text';
import { PrintablePractice } from '@/components/printable-practice';
import {
  ProblemInput,
  type GradeOption,
  type ProblemInputSubmitData,
} from '@/components/problem-input';
import type { ModelChoice } from '@/lib/gemini';
import type { PracticeSheet } from '@/lib/phase2-schemas';

type ProblemCountOption = 3 | 5 | 8;
type PracticeTab = 'student' | 'answer';

interface ToolErrorState {
  code: 'RATE_LIMITED' | 'INVALID_OUTPUT' | 'SERVER_ERROR';
  message: string;
}

const PROBLEM_COUNT_OPTIONS: readonly ProblemCountOption[] = [3, 5, 8];

const DIFFICULTY_META: Record<
  PracticeSheet['problems'][number]['difficulty'],
  { label: string; badgeClass: string }
> = {
  easy: {
    label: 'Cơ bản',
    badgeClass:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200',
  },
  medium: {
    label: 'Trung bình',
    badgeClass:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200',
  },
  stretch: {
    label: 'Mở rộng',
    badgeClass:
      'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-900/60 dark:bg-teal-950/40 dark:text-teal-200',
  },
};

export default function PracticeWorksheetPage() {
  const [modelChoice, setModelChoice] = useState<ModelChoice>('fast');
  const [problemCount, setProblemCount] = useState<ProblemCountOption>(5);
  const [includeWorkedExample, setIncludeWorkedExample] = useState(true);
  const [activeGrade, setActiveGrade] = useState<GradeOption>('11');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<ToolErrorState | null>(null);
  const [sheet, setSheet] = useState<PracticeSheet | null>(null);
  const [activeTab, setActiveTab] = useState<PracticeTab>('student');

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleGenerate = async (data: ProblemInputSubmitData) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    setSheet(null);
    setActiveTab('student');
    setActiveGrade(data.grade);

    try {
      const response = await fetch('/api/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data,
          problemCount,
          includeWorkedExample,
        }),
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
            : 'Không thể tạo phiếu luyện tập. Vui lòng thử lại.';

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

      const result = (await response.json()) as PracticeSheet;
      if (abortRef.current !== controller) return;

      setSheet(result);
      setActiveTab('student');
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

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <AppShell activeTool="luyen-tap">
      <div className="no-print mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <header className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Phiếu luyện tập tương tự (Tăng dần tự lực)
          </h1>
          <p className="mt-1 text-sm text-muted">
            Tạo phiếu bài tập theo lộ trình Bài mẫu → Bài làm dở → Tự luyện
            tăng dần độ khó, tự động tách trang phiếu học sinh và đáp án khi in
            A4.
          </p>
        </header>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left column: Problem input + worksheet controls */}
          <div className="lg:col-span-5 xl:col-span-4">
            <ProblemInput
              onSubmit={handleGenerate}
              submitLabel="Tạo phiếu luyện tập"
              isLoading={isLoading}
              modelChoice={modelChoice}
              onModelChoiceChange={setModelChoice}
            >
              <div className="space-y-3 border-t border-border pt-3">
                <div>
                  <span className="block text-xs font-medium text-foreground">
                    Số câu tự luyện
                  </span>
                  <div
                    role="group"
                    aria-label="Số câu tự luyện"
                    className="mt-1.5 grid grid-cols-3 gap-2"
                  >
                    {PROBLEM_COUNT_OPTIONS.map((count) => {
                      const isSelected = problemCount === count;
                      return (
                        <button
                          key={count}
                          type="button"
                          disabled={isLoading}
                          aria-pressed={isSelected}
                          onClick={() => setProblemCount(count)}
                          className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                            isSelected
                              ? 'border-accent-border bg-accent-soft text-accent-text'
                              : 'border-border bg-surface text-foreground hover:bg-surface-muted'
                          }`}
                        >
                          {count} câu
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-surface-muted/60 px-3 py-2.5 text-xs leading-relaxed text-foreground">
                  <input
                    type="checkbox"
                    disabled={isLoading}
                    checked={includeWorkedExample}
                    onChange={(event) =>
                      setIncludeWorkedExample(event.target.checked)
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-teal-700"
                  />
                  <span>
                    Kèm bài mẫu + bài làm dở (tăng dần tự lực)
                  </span>
                </label>
              </div>
            </ProblemInput>
          </div>

          {/* Right column: Worksheet & Answer Key */}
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
                          : 'Đã xảy ra lỗi khi tạo phiếu luyện tập'}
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
                aria-label="Đang tạo phiếu luyện tập"
                className="space-y-4"
              >
                <div className="animate-pulse rounded-xl border border-border bg-surface p-5">
                  <div className="h-5 w-2/3 rounded bg-surface-muted" />
                  <div className="mt-2 h-3.5 w-1/3 rounded bg-surface-muted" />
                </div>
                {[0, 1, 2].map((item) => (
                  <div
                    key={item}
                    className="animate-pulse rounded-xl border border-border bg-surface p-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="h-4 w-20 rounded bg-surface-muted" />
                      <div className="h-5 w-20 rounded bg-surface-muted" />
                    </div>
                    <div className="mt-3 h-3.5 w-full rounded bg-surface-muted" />
                    <div className="mt-2 h-3.5 w-4/5 rounded bg-surface-muted" />
                  </div>
                ))}
              </div>
            ) : null}

            {/* Empty state */}
            {!sheet && !isLoading && !error ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface px-6 py-14 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-accent-border bg-accent-soft text-accent-text">
                  <ClipboardList className="h-6 w-6" aria-hidden />
                </span>
                <h2 className="mt-4 text-base font-semibold text-foreground">
                  Chưa có phiếu luyện tập nào
                </h2>
                <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">
                  Nhập đề bài mẫu hoặc tải lên PDF/ảnh ở cột bên trái, chọn số
                  câu tự luyện rồi bấm &ldquo;Tạo phiếu luyện tập&rdquo;.
                </p>
              </div>
            ) : null}

            {/* Worksheet Action Bar & Tabs */}
            {sheet && !isLoading ? (
              <div className="space-y-4">
                <section className="rounded-xl border border-border bg-surface p-4 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div
                      role="tablist"
                      aria-label="Chế độ xem phiếu luyện tập"
                      className="inline-flex rounded-lg border border-border bg-surface-muted p-1"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'student'}
                        onClick={() => setActiveTab('student')}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                          activeTab === 'student'
                            ? 'bg-surface text-accent-text shadow-xs'
                            : 'text-muted hover:text-foreground'
                        }`}
                      >
                        <PenLine className="h-3.5 w-3.5" aria-hidden />
                        <span>Phiếu phát HS</span>
                      </button>

                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'answer'}
                        onClick={() => setActiveTab('answer')}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                          activeTab === 'answer'
                            ? 'bg-surface text-accent-text shadow-xs'
                            : 'text-muted hover:text-foreground'
                        }`}
                      >
                        <FileCheck2 className="h-3.5 w-3.5" aria-hidden />
                        <span>Đáp án trợ giảng</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handlePrint}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden />
                      <span>Xuất PDF A4 (In)</span>
                    </button>
                  </div>

                  <p className="mt-2.5 text-xs text-muted">
                    Chọn Lưu dưới dạng PDF (Save as PDF) — phiếu HS và đáp án tự
                    tách trang.
                  </p>
                </section>

                {/* Sheet header summary */}
                <section className="rounded-xl border border-border bg-surface p-5 shadow-xs">
                  <h2 className="text-base font-bold text-foreground">
                    <MathText text={sheet.title} />
                  </h2>
                  <p className="mt-1 text-xs text-muted">
                    Chủ đề: <MathText text={sheet.topic} /> ·{' '}
                    {sheet.problems.length} bài tự luyện
                  </p>
                </section>

                {activeTab === 'student' ? (
                  <div
                    role="tabpanel"
                    aria-label="Phiếu phát HS"
                    className="space-y-4"
                  >
                    {/* Worked Example (Full steps, no exercise hidden) */}
                    {sheet.workedExample ? (
                      <article className="rounded-xl border border-accent-border bg-accent-soft/50 p-5 shadow-xs">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-text">
                          <BookOpen className="h-4 w-4" aria-hidden />
                          <span>Bài mẫu (Đã giải chi tiết)</span>
                        </div>

                        <p className="mt-3 text-sm font-medium leading-relaxed text-foreground">
                          <MathText text={sheet.workedExample.problem} />
                        </p>

                        {sheet.workedExample.steps.length > 0 ? (
                          <ol className="mt-3 space-y-2 border-l-2 border-accent pl-4 text-sm leading-relaxed text-foreground">
                            {sheet.workedExample.steps.map((step, idx) => (
                              <li key={idx}>
                                <MathText text={step} />
                              </li>
                            ))}
                          </ol>
                        ) : null}

                        {sheet.workedExample.note ? (
                          <p className="mt-3 rounded-lg border border-accent-border bg-surface px-3 py-2 text-xs leading-relaxed text-muted">
                            <span className="font-semibold text-accent-text">
                              Lưu ý:{' '}
                            </span>
                            <MathText text={sheet.workedExample.note} />
                          </p>
                        ) : null}
                      </article>
                    ) : null}

                    {/* Faded Example (NO answer leaked!) */}
                    {sheet.fadedExample ? (
                      <article className="rounded-xl border border-border bg-surface p-5 shadow-xs">
                        <span className="inline-flex items-center rounded-md border border-border bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-foreground">
                          Bài làm dở — Học sinh hoàn thành tiếp
                        </span>

                        <p className="mt-3 text-sm font-medium leading-relaxed text-foreground">
                          <MathText text={sheet.fadedExample.problem} />
                        </p>

                        {sheet.fadedExample.partialSteps.length > 0 ? (
                          <ol className="mt-3 space-y-1.5 border-l-2 border-border pl-4 text-sm leading-relaxed text-foreground">
                            {sheet.fadedExample.partialSteps.map((step, idx) => (
                              <li key={idx}>
                                <MathText text={step} />
                              </li>
                            ))}
                          </ol>
                        ) : null}

                        <div className="mt-3 rounded-lg border border-dashed border-border bg-surface-muted/60 px-3.5 py-2.5 text-xs leading-relaxed text-foreground">
                          <span className="font-semibold text-accent-text">
                            Phần học sinh tự điền:{' '}
                          </span>
                          <MathText text={sheet.fadedExample.blankPrompt} />
                        </div>
                      </article>
                    ) : null}

                    {/* Independent Practice Problems (NO answers leaked!) */}
                    <div className="space-y-3">
                      {sheet.problems.map((item, idx) => {
                        const meta = DIFFICULTY_META[item.difficulty];
                        return (
                          <article
                            key={`${item.number}-${idx}`}
                            className="rounded-xl border border-border bg-surface p-5 shadow-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="text-sm font-semibold text-foreground">
                                {item.number}
                              </h3>
                              <span
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                            </div>

                            <p className="mt-2.5 text-sm leading-relaxed text-foreground">
                              <MathText text={item.problem} />
                            </p>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div
                    role="tabpanel"
                    aria-label="Đáp án trợ giảng"
                    className="space-y-3"
                  >
                    {sheet.fadedExample ? (
                      <article className="rounded-xl border border-border bg-surface p-5 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-foreground">
                            Đáp án Bài làm dở
                          </h3>
                          <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                            <span>Đáp án:</span>
                            <MathText text={sheet.fadedExample.answer} />
                          </div>
                        </div>

                        <p className="mt-2.5 text-xs leading-relaxed text-muted">
                          <MathText text={sheet.fadedExample.problem} />
                        </p>
                      </article>
                    ) : null}

                    {sheet.problems.map((item, idx) => {
                      const meta = DIFFICULTY_META[item.difficulty];
                      return (
                        <article
                          key={`answer-${item.number}-${idx}`}
                          className="rounded-xl border border-border bg-surface p-5 shadow-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <h3 className="text-sm font-semibold text-foreground">
                                {item.number}
                              </h3>
                              <span
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                            </div>

                            <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                              <span>Đáp án:</span>
                              <MathText text={item.answer} />
                            </div>
                          </div>

                          <p className="mt-3 border-l-2 border-blue-200 pl-3.5 text-sm leading-relaxed text-blue-900 dark:border-blue-900/70 dark:text-blue-200">
                            <MathText text={item.shortSolution} />
                          </p>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Print-only A4 layout */}
      <PrintablePractice sheet={sheet} grade={activeGrade} />
    </AppShell>
  );
}
