'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  Check,
  Edit3,
  FileCheck2,
  HelpCircle,
  Info,
  Lightbulb,
  Printer,
  RefreshCw,
  Save,
  XCircle,
} from 'lucide-react';
import { MathText } from '@/components/math-text';
import type { FormulaItem, QuestionSolution } from '@/lib/exam-schema';

export interface SolverErrorState {
  code: 'RATE_LIMITED' | 'INVALID_OUTPUT' | 'SERVER_ERROR';
  message: string;
}

export interface SolutionViewerProps {
  examId: string;
  title: string;
  totalEstimated?: number;
  questions: QuestionSolution[];
  formulas: FormulaItem[];
  isStreaming: boolean;
  isPartial: boolean;
  error: SolverErrorState | null;
  savedJustNow: boolean;
  onUpdateQuestion: (index: number, updated: QuestionSolution) => void;
  onSaveHistory: () => void;
  onPrint: () => void;
  onSwitchModel?: () => void;
}

const QUESTION_TYPE_LABELS: Record<QuestionSolution['type'], string> = {
  mcq: 'Trắc nghiệm',
  true_false: 'Đúng / Sai',
  short_answer: 'Trả lời ngắn',
  essay: 'Tự luận',
};

interface QuestionCardProps {
  question: QuestionSolution;
  onSave: (updated: QuestionSolution) => void;
}

function QuestionCard({ question, onSave }: QuestionCardProps) {
  const [editing, setEditing] = useState(false);
  const [answer, setAnswer] = useState(question.answer);
  const [guidingText, setGuidingText] = useState(
    (question.guidingQuestions ?? []).join('\n'),
  );
  const [stepsText, setStepsText] = useState(question.steps.join('\n'));
  const [teachingTip, setTeachingTip] = useState(question.teachingTip);
  const [commonMistake, setCommonMistake] = useState(
    question.commonMistake ?? '',
  );
  const [casioTip, setCasioTip] = useState(question.casioTip ?? '');

  const startEdit = () => {
    setAnswer(question.answer);
    setGuidingText((question.guidingQuestions ?? []).join('\n'));
    setStepsText(question.steps.join('\n'));
    setTeachingTip(question.teachingTip);
    setCommonMistake(question.commonMistake ?? '');
    setCasioTip(question.casioTip ?? '');
    setEditing(true);
  };

  const commitEdit = () => {
    const cleanedSteps = stepsText
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const cleanedGuiding = guidingText
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    onSave({
      ...question,
      answer: answer.trim(),
      guidingQuestions: cleanedGuiding.length > 0 ? cleanedGuiding : undefined,
      steps: cleanedSteps,
      teachingTip: teachingTip.trim(),
      commonMistake: commonMistake.trim() || undefined,
      casioTip: casioTip.trim() || undefined,
    });
    setEditing(false);
  };

  return (
    <article className="rounded-xl border border-border bg-surface p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-foreground">
              {question.number}
            </span>
            {question.section ? (
              <span className="text-xs font-medium text-muted">
                {question.section}
              </span>
            ) : null}
            <span className="rounded-md border border-border px-2 py-0.5 text-[11px] font-medium text-muted">
              {QUESTION_TYPE_LABELS[question.type]}
            </span>
          </div>
          {question.summary ? (
            <p className="text-sm font-medium leading-relaxed text-foreground">
              <MathText text={question.summary} />
            </p>
          ) : null}
        </div>

        <button
          type="button"
          onClick={editing ? commitEdit : startEdit}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted"
        >
          {editing ? (
            <>
              <Check className="h-3.5 w-3.5 text-accent-text" aria-hidden />
              <span>Xong</span>
            </>
          ) : (
            <>
              <Edit3 className="h-3.5 w-3.5 text-muted" aria-hidden />
              <span>Sửa</span>
            </>
          )}
        </button>
      </div>

      {editing ? (
        <div className="mt-4 space-y-3 border-t border-border pt-4">
          <div>
            <label className="block text-xs font-medium text-foreground">
              Đáp án
            </label>
            <input
              type="text"
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground">
              Câu hỏi gợi mở cho học sinh (mỗi câu một dòng)
            </label>
            <textarea
              rows={3}
              value={guidingText}
              onChange={(event) => setGuidingText(event.target.value)}
              placeholder="Ví dụ: Đề bài cho biết những dữ kiện nào? Ta cần áp dụng công thức nào trước?"
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm leading-relaxed text-foreground focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground">
              Các bước giải (mỗi bước một dòng, hỗ trợ LaTeX $...$)
            </label>
            <textarea
              rows={5}
              value={stepsText}
              onChange={(event) => setStepsText(event.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm leading-relaxed text-foreground focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground">
              Mẹo giảng HS yếu
            </label>
            <textarea
              rows={2}
              value={teachingTip}
              onChange={(event) => setTeachingTip(event.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-foreground">
                Lỗi HS hay mắc (tùy chọn)
              </label>
              <input
                type="text"
                value={commonMistake}
                onChange={(event) => setCommonMistake(event.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground">
                Mẹo bấm Casio (tùy chọn)
              </label>
              <input
                type="text"
                value={casioTip}
                onChange={(event) => setCasioTip(event.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3.5">
          {/* Red answer badge */}
          <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
            <span>Đáp án:</span>
            <MathText text={question.answer} />
          </div>

          {/* Guiding questions callout */}
          {question.guidingQuestions && question.guidingQuestions.length > 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-sm leading-relaxed text-foreground dark:border-amber-900/50 dark:bg-amber-950/25">
              <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
                <HelpCircle className="h-4 w-4 shrink-0" aria-hidden />
                <span>Câu hỏi gợi mở (gợi ý hướng làm cho HS)</span>
              </div>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-foreground">
                {question.guidingQuestions.map((gq, gIdx) => (
                  <li key={gIdx}>
                    <MathText text={gq} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Blue ink step-by-step solution */}
          {question.steps.length > 0 ? (
            <ol className="space-y-2 border-l-2 border-blue-200 pl-4 text-sm leading-relaxed text-blue-900 dark:border-blue-900/70 dark:text-blue-200">
              {question.steps.map((step, stepIdx) => (
                <li key={stepIdx}>
                  <MathText text={step} />
                </li>
              ))}
            </ol>
          ) : null}

          {/* Teaching tip callout */}
          {question.teachingTip || question.commonMistake || question.casioTip ? (
            <div className="space-y-2 rounded-lg border border-accent-border bg-accent-soft p-3.5 text-sm leading-relaxed text-foreground">
              {question.teachingTip ? (
                <div className="flex items-start gap-2">
                  <Lightbulb
                    className="mt-0.5 h-4 w-4 shrink-0 text-accent-text"
                    aria-hidden
                  />
                  <div>
                    <span className="font-semibold text-accent-text">
                      Mẹo giảng HS yếu:{' '}
                    </span>
                    <MathText text={question.teachingTip} />
                  </div>
                </div>
              ) : null}

              {question.commonMistake ? (
                <div className="flex items-start gap-2 text-xs text-foreground">
                  <AlertTriangle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300"
                    aria-hidden
                  />
                  <div>
                    <span className="font-semibold">Lỗi HS hay mắc: </span>
                    <MathText text={question.commonMistake} />
                  </div>
                </div>
              ) : null}

              {question.casioTip ? (
                <div className="flex items-start gap-2 text-xs text-foreground">
                  <Calculator
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-text"
                    aria-hidden
                  />
                  <div>
                    <span className="font-semibold">Mẹo bấm Casio: </span>
                    <MathText text={question.casioTip} />
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </article>
  );
}

export function SolutionViewer({
  examId,
  title,
  totalEstimated,
  questions,
  formulas,
  isStreaming,
  isPartial,
  error,
  savedJustNow,
  onUpdateQuestion,
  onSaveHistory,
  onPrint,
  onSwitchModel,
}: SolutionViewerProps) {
  const hasResults = questions.length > 0;

  return (
    <div className="space-y-4">
      {/* Permanent AI draft banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-surface-muted px-4 py-3 text-xs leading-relaxed text-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" aria-hidden />
        <p>Bản nháp tự động — vui lòng kiểm tra lại trước khi phát cho học sinh.</p>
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
                    : 'Đã xảy ra lỗi khi giải đề'}
              </p>
              <p className="text-xs leading-relaxed">{error.message}</p>
              {error.code === 'RATE_LIMITED' && onSwitchModel ? (
                <button
                  type="button"
                  onClick={onSwitchModel}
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

      {/* Partial result warning */}
      {isPartial ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-100"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"
            aria-hidden
          />
          <p>
            Kết quả có thể chưa đầy đủ do kết nối bị gián đoạn hoặc có dòng
            không hợp lệ. Bạn vẫn có thể chỉnh sửa và xuất PDF các câu đã nhận.
          </p>
        </div>
      ) : null}

      {/* Action bar when results exist */}
      {hasResults ? (
        <section className="rounded-xl border border-border bg-surface p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-foreground">
                {title || 'Lời giải chi tiết'}
              </h2>
              <p className="text-xs text-muted">
                Đã nhận {questions.length}
                {totalEstimated ? ` / ~${totalEstimated}` : ''} câu
                {isStreaming ? ' — đang tiếp tục giải...' : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onSaveHistory}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted"
              >
                {savedJustNow ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-accent-text" aria-hidden />
                    <span>Đã lưu lịch sử</span>
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5 text-muted" aria-hidden />
                    <span>Lưu lịch sử</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onPrint}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden />
                <span>Xuất PDF (In A4)</span>
              </button>
            </div>
          </div>

          <p className="mt-2.5 border-t border-border pt-2.5 text-xs text-muted">
            Mẹo: Trong hộp thoại in, chọn Đích → Lưu dưới dạng PDF (Save as
            PDF).
          </p>
        </section>
      ) : null}

      {/* Empty state */}
      {!hasResults && !isStreaming && !error ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-accent-border bg-accent-soft text-accent-text">
            <FileCheck2 className="h-6 w-6" aria-hidden />
          </span>
          <h2 className="mt-4 text-base font-semibold text-foreground">
            Chưa có lời giải nào
          </h2>
          <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">
            Tải lên đề thi PDF hoặc ảnh đề ở cột bên trái, chọn lớp và mức độ
            học sinh rồi bấm &ldquo;Giải đề ngay&rdquo;. Lời giải từng câu sẽ
            hiển thị trực tiếp tại đây.
          </p>
        </div>
      ) : null}

      {/* Question cards */}
      {hasResults ? (
        <div className="space-y-4">
          {questions.map((question, idx) => (
            <QuestionCard
              key={`${examId}-${question.number}-${idx}`}
              question={question}
              onSave={(updated) => onUpdateQuestion(idx, updated)}
            />
          ))}
        </div>
      ) : null}

      {/* Streaming skeletons */}
      {isStreaming ? (
        <div
          aria-live="polite"
          aria-label="Đang tải thêm lời giải"
          className="space-y-3"
        >
          {[0, 1].map((item) => (
            <div
              key={item}
              className="animate-pulse rounded-xl border border-border bg-surface p-5"
            >
              <div className="flex items-center gap-2">
                <div className="h-5 w-16 rounded bg-surface-muted" />
                <div className="h-5 w-24 rounded bg-surface-muted" />
              </div>
              <div className="mt-3 h-4 w-3/4 rounded bg-surface-muted" />
              <div className="mt-3 h-7 w-36 rounded bg-surface-muted" />
              <div className="mt-3 space-y-2">
                <div className="h-3.5 w-full rounded bg-surface-muted" />
                <div className="h-3.5 w-5/6 rounded bg-surface-muted" />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Formula cheat sheet */}
      {formulas.length > 0 ? (
        <section
          aria-labelledby="formula-sheet-heading"
          className="rounded-xl border border-accent-border bg-surface p-5 shadow-xs"
        >
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-accent-text" aria-hidden />
            <h2
              id="formula-sheet-heading"
              className="text-base font-semibold text-foreground"
            >
              Tờ tóm tắt công thức &amp; mẹo bấm máy
            </h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {formulas.map((formula, idx) => (
              <div
                key={`${formula.title}-${idx}`}
                className="rounded-lg border border-border bg-surface-muted/50 p-3.5"
              >
                <p className="text-sm font-semibold text-foreground">
                  <MathText text={formula.title} />
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-foreground">
                  <MathText text={formula.content} />
                </p>
                {formula.appliesTo ? (
                  <p className="mt-1.5 text-xs text-muted">
                    Áp dụng: {formula.appliesTo}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
