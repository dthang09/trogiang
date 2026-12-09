'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Clock, FileText, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { ExamUploader } from '@/components/exam-uploader';
import { PrintableSolution } from '@/components/printable-solution';
import {
  SolutionViewer,
  type SolverErrorState,
} from '@/components/solution-viewer';
import { prepareFilesForUpload } from '@/lib/client-files';
import {
  parseNdjsonLines,
  type FormulaItem,
  type QuestionSolution,
  type SolveOptions,
} from '@/lib/exam-schema';
import type { ModelChoice } from '@/lib/gemini';
import {
  deleteExamFromHistory,
  loadHistory,
  saveExamToHistory,
  type SavedExam,
} from '@/lib/history';

const DEFAULT_OPTIONS: SolveOptions = {
  grade: '11',
  studentLevel: 'very_weak',
  detailLevel: 'detailed',
  includeFormulaSheet: true,
};

function createExamId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `exam-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatDateShort(iso: string): string {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export default function ExamSolverPage() {
  const [files, setFiles] = useState<File[]>([]);
  const [options, setOptions] = useState<SolveOptions>(DEFAULT_OPTIONS);
  const [modelChoice, setModelChoice] = useState<ModelChoice>('fast');

  const [isPreparing, setIsPreparing] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isPartial, setIsPartial] = useState(false);
  const [error, setError] = useState<SolverErrorState | null>(null);

  const [examId, setExamId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [totalEstimated, setTotalEstimated] = useState<number | undefined>(
    undefined,
  );
  const [questions, setQuestions] = useState<QuestionSolution[]>([]);
  const [formulas, setFormulas] = useState<FormulaItem[]>([]);
  const [previewImages, setPreviewImages] = useState<string[]>([]);
  const [previewWarning, setPreviewWarning] = useState<string | null>(null);

  const [history, setHistory] = useState<SavedExam[]>([]);
  const [savedJustNow, setSavedJustNow] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setHistory(loadHistory());
    return () => {
      abortRef.current?.abort();
      if (savedTimerRef.current) {
        clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  const flashSaved = () => {
    setSavedJustNow(true);
    if (savedTimerRef.current) {
      clearTimeout(savedTimerRef.current);
    }
    savedTimerRef.current = setTimeout(() => setSavedJustNow(false), 2500);
  };

  const persistExam = (payload: {
    id: string;
    title: string;
    grade: string;
    studentLevel: string;
    questions: QuestionSolution[];
    formulas: FormulaItem[];
  }) => {
    const saved: SavedExam = {
      id: payload.id,
      createdAt: new Date().toISOString(),
      title: payload.title || 'Đề thi Toán',
      grade: payload.grade,
      studentLevel: payload.studentLevel,
      questions: payload.questions,
      formulas: payload.formulas,
    };
    const nextHistory = saveExamToHistory(saved);
    setHistory(nextHistory);
    flashSaved();
  };

  const handleSolve = async () => {
    if (files.length === 0 || isPreparing || isStreaming) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const newId = createExamId();
    const fallbackTitle =
      files[0]?.name.replace(/\.[^.]+$/, '') || 'Đề thi Toán';

    setIsPreparing(true);
    setIsStreaming(false);
    setIsPartial(false);
    setError(null);
    setSavedJustNow(false);
    setExamId(newId);
    setTitle(fallbackTitle);
    setTotalEstimated(undefined);
    setQuestions([]);
    setFormulas([]);
    setPreviewImages([]);
    setPreviewWarning(null);

    let accTitle = fallbackTitle;
    const accQuestions: QuestionSolution[] = [];
    const accFormulas: FormulaItem[] = [];
    let sawDone = false;
    let sawError = false;

    try {
      const prepared = await prepareFilesForUpload(files);
      if (abortRef.current !== controller) return;
      setPreviewImages(prepared.previewImages);
      setPreviewWarning(prepared.previewWarning ?? null);
      setIsPreparing(false);
      setIsStreaming(true);

      const response = await fetch('/api/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: prepared.uploadFiles,
          options,
          modelChoice,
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
        let message = 'Không thể gửi yêu cầu giải đề. Vui lòng thử lại.';
        try {
          const data = (await response.json()) as { error?: string };
          if (typeof data.error === 'string' && data.error.trim()) {
            message = data.error;
          }
        } catch {
          // Use fallback error message.
        }
        setError({
          code: response.status === 429 ? 'RATE_LIMITED' : 'SERVER_ERROR',
          message,
        });
        return;
      }

      if (!response.body) {
        setError({
          code: 'SERVER_ERROR',
          message: 'Trình duyệt không nhận được luồng phản hồi từ máy chủ.',
        });
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const processEvents = (parsed: ReturnType<typeof parseNdjsonLines>) => {
        for (const ev of parsed.events) {
          switch (ev.event) {
            case 'meta':
              if (ev.title.trim()) {
                accTitle = ev.title.trim();
                setTitle(accTitle);
              }
              if (typeof ev.totalEstimated === 'number') {
                setTotalEstimated(ev.totalEstimated);
              }
              break;
            case 'question':
              accQuestions.push(ev.data);
              setQuestions([...accQuestions]);
              break;
            case 'formula':
              accFormulas.push(ev.data);
              setFormulas([...accFormulas]);
              break;
            case 'done':
              sawDone = true;
              if (ev.partial) {
                setIsPartial(true);
              }
              if (accQuestions.length > 0) {
                persistExam({
                  id: newId,
                  title: accTitle,
                  grade: options.grade,
                  studentLevel: options.studentLevel,
                  questions: accQuestions,
                  formulas: accFormulas,
                });
              }
              break;
            case 'error':
              sawError = true;
              setError({ code: ev.code, message: ev.message });
              break;
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (abortRef.current !== controller) return;
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parsed = parseNdjsonLines(buffer);
        buffer = parsed.remainder;
        processEvents(parsed);
      }

      const tail = decoder.decode();
      if (tail) {
        buffer += tail;
      }
      if (buffer.trim().length > 0) {
        processEvents(parseNdjsonLines(`${buffer}\n`));
      }

      if (abortRef.current !== controller) return;

      if (!sawDone && !sawError) {
        if (accQuestions.length > 0) {
          setIsPartial(true);
          persistExam({
            id: newId,
            title: accTitle,
            grade: options.grade,
            studentLevel: options.studentLevel,
            questions: accQuestions,
            formulas: accFormulas,
          });
        } else {
          setError({
            code: 'SERVER_ERROR',
            message:
              'Kết nối bị ngắt trước khi nhận được lời giải. Vui lòng thử lại.',
          });
        }
      }
    } catch (err) {
      if (abortRef.current !== controller) return;
      if (err instanceof Error && err.name === 'AbortError') {
        if (accQuestions.length > 0) {
          setIsPartial(true);
        }
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Không thể xử lý tệp hoặc kết nối máy chủ. Vui lòng thử lại.';
      setError({ code: 'SERVER_ERROR', message });
    } finally {
      if (abortRef.current === controller) {
        setIsPreparing(false);
        setIsStreaming(false);
        abortRef.current = null;
      }
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleUpdateQuestion = (index: number, updated: QuestionSolution) => {
    setQuestions((prev) => prev.map((q, i) => (i === index ? updated : q)));
    setSavedJustNow(false);
  };

  const handleSaveManual = () => {
    if (questions.length === 0) return;
    const id = examId ?? createExamId();
    setExamId(id);
    persistExam({
      id,
      title,
      grade: options.grade,
      studentLevel: options.studentLevel,
      questions,
      formulas,
    });
  };

  const handleLoadHistory = (item: SavedExam) => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsPreparing(false);
    setIsStreaming(false);
    setExamId(item.id);
    setTitle(item.title);
    setTotalEstimated(item.questions.length);
    setQuestions(item.questions);
    setFormulas(item.formulas);
    setPreviewImages([]);
    setPreviewWarning(null);
    setIsPartial(false);
    setError(null);
    setSavedJustNow(false);
    setOptions((prev) => ({
      ...prev,
      grade: item.grade || prev.grade,
      studentLevel:
        item.studentLevel === 'very_weak' ||
        item.studentLevel === 'average' ||
        item.studentLevel === 'good'
          ? item.studentLevel
          : prev.studentLevel,
    }));
  };

  const handleDeleteHistory = (id: string) => {
    setHistory(deleteExamFromHistory(id));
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
    <AppShell activeTool="giai-de">
      <div className="no-print mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <header className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Giải đề PDF &amp; Ảnh đề Toán
          </h1>
          <p className="mt-1 text-sm text-muted">
            Tải đề thi để nhận lời giải từng bước kèm mẹo giảng cho học sinh yếu
            và xuất bản in A4 chuẩn.
          </p>
        </header>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left column: Uploader + Recent history */}
          <div className="space-y-6 lg:col-span-5 xl:col-span-4">
            <ExamUploader
              files={files}
              onFilesChange={setFiles}
              options={options}
              onOptionsChange={setOptions}
              modelChoice={modelChoice}
              onModelChoiceChange={setModelChoice}
              isBusy={isPreparing || isStreaming}
              isStreaming={isStreaming}
              statusText={
                isPreparing ? 'Đang chuẩn bị tệp...' : 'Đang giải đề...'
              }
              onSolve={handleSolve}
              onCancel={handleCancel}
            />

            {/* Compact recent history */}
            <section
              aria-labelledby="history-heading"
              className="rounded-xl border border-border bg-surface p-5 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="history-heading"
                  className="flex items-center gap-2 text-sm font-semibold text-foreground"
                >
                  <Clock className="h-4 w-4 text-accent-text" aria-hidden />
                  <span>Lịch sử gần đây</span>
                </h2>
                <span className="text-xs text-muted">{history.length} đề</span>
              </div>

              {history.length === 0 ? (
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  Các đề đã giải sẽ được lưu tự động trên trình duyệt này.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-border">
                  {history.map((item) => {
                    const isActive = item.id === examId;
                    return (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                      >
                        <button
                          type="button"
                          onClick={() => handleLoadHistory(item)}
                          className={`group flex min-w-0 flex-1 items-start gap-2.5 rounded-lg p-1.5 text-left transition-colors ${
                            isActive
                              ? 'bg-accent-soft text-accent-text'
                              : 'hover:bg-surface-muted'
                          }`}
                        >
                          <FileText
                            className="mt-0.5 h-4 w-4 shrink-0 text-accent-text"
                            aria-hidden
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-foreground">
                              {item.title}
                            </p>
                            <p className="mt-0.5 text-[11px] text-muted">
                              {item.grade === 'THCS'
                                ? 'THCS'
                                : `Lớp ${item.grade}`}{' '}
                              · {item.questions.length} câu ·{' '}
                              {formatDateShort(item.createdAt)}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteHistory(item.id)}
                          aria-label={`Xóa đề ${item.title} khỏi lịch sử`}
                          className="rounded-md p-1.5 text-muted transition-colors hover:bg-surface-muted hover:text-red-700 dark:hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Right column: Live solution viewer */}
          <div className="space-y-4 lg:col-span-7 xl:col-span-8">
            {previewWarning ? (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-100"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"
                  aria-hidden
                />
                <p>{previewWarning}</p>
              </div>
            ) : null}

            <SolutionViewer
              examId={examId ?? 'none'}
              title={title}
              totalEstimated={totalEstimated}
              questions={questions}
              formulas={formulas}
              isStreaming={isStreaming}
              isPartial={isPartial}
              error={error}
              savedJustNow={savedJustNow}
              onUpdateQuestion={handleUpdateQuestion}
              onSaveHistory={handleSaveManual}
              onPrint={handlePrint}
              onSwitchModel={handleSwitchModel}
            />
          </div>
        </div>
      </div>

      {/* Print-only A4 layout */}
      <PrintableSolution
        title={title}
        grade={options.grade}
        studentLevel={options.studentLevel}
        questions={questions}
        formulas={formulas}
        previewImages={previewImages}
      />
    </AppShell>
  );
}
