'use client';

import { MathText } from '@/components/math-text';
import type { FormulaItem, QuestionSolution } from '@/lib/exam-schema';

export interface PrintableSolutionProps {
  title: string;
  grade: string;
  studentLevel: string;
  questions: QuestionSolution[];
  formulas: FormulaItem[];
  previewImages: string[];
}

const LEVEL_LABELS: Record<string, string> = {
  very_weak: 'Học sinh rất yếu',
  average: 'Học sinh trung bình',
  good: 'Học sinh khá',
};

export function PrintableSolution({
  title,
  grade,
  studentLevel,
  questions,
  formulas,
  previewImages,
}: PrintableSolutionProps) {
  if (questions.length === 0 && previewImages.length === 0) {
    return null;
  }

  const gradeLabel = grade === 'THCS' ? 'THCS' : `Lớp ${grade}`;
  const levelLabel = LEVEL_LABELS[studentLevel] ?? studentLevel;

  return (
    <div className="print-only bg-white text-black">
      {/* Original exam pages prepended at the front */}
      {previewImages.length > 0 ? (
        <section aria-label="Đề thi gốc">
          {previewImages.map((src, idx) => (
            <div
              key={idx}
              className={
                idx < previewImages.length - 1 ? 'break-after-page' : ''
              }
            >
              <p className="mb-2 text-right text-[11px] text-slate-600">
                Đề gốc — Trang {idx + 1}/{previewImages.length}
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={`Trang đề gốc ${idx + 1}`}
                className="mx-auto max-h-[255mm] w-full object-contain"
              />
            </div>
          ))}
        </section>
      ) : null}

      {/* Solutions section */}
      <section className={previewImages.length > 0 ? 'print-page-break' : ''}>
        <header className="mb-5 border-b-2 border-slate-800 pb-3">
          <p className="text-xs font-bold uppercase tracking-wider text-teal-800">
            ĐÁP ÁN &amp; HƯỚNG DẪN GIẢNG — ASSISTHL
          </p>
          <h1 className="mt-1 text-lg font-bold text-slate-900">
            {title || 'Lời giải đề thi Toán'}
          </h1>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
            <span>Khối: {gradeLabel}</span>
            <span>Đối tượng: {levelLabel}</span>
            <span>Số câu: {questions.length}</span>
          </div>
          <p className="mt-1.5 text-[11px] italic text-slate-600">
            Bản nháp tự động — vui lòng kiểm tra lại trước khi phát cho học sinh.
          </p>
        </header>

        <div className="space-y-4">
          {questions.map((q, idx) => (
            <article
              key={`${q.number}-${idx}`}
              className="break-inside-avoid rounded-lg border border-slate-300 p-3.5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  {q.number}
                  {q.section ? (
                    <span className="ml-2 text-xs font-normal text-slate-600">
                      ({q.section})
                    </span>
                  ) : null}
                </h2>
                <div className="rounded border border-red-300 bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-700">
                  Đáp án: <MathText text={q.answer} />
                </div>
              </div>

              {q.summary ? (
                <p className="mt-1.5 text-xs font-medium text-slate-800">
                  <MathText text={q.summary} />
                </p>
              ) : null}

              {q.guidingQuestions && q.guidingQuestions.length > 0 ? (
                <div className="mt-2 rounded border border-amber-300 bg-amber-50/80 px-3 py-1.5 text-xs leading-relaxed text-slate-900">
                  <p className="font-bold text-amber-900">
                    Câu hỏi gợi mở (gợi ý hướng làm cho HS):
                  </p>
                  <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-slate-800">
                    {q.guidingQuestions.map((gq, gIdx) => (
                      <li key={gIdx}>
                        <MathText text={gq} />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {q.steps.length > 0 ? (
                <ol className="mt-2 space-y-1 border-l-2 border-blue-400 pl-3 text-xs leading-relaxed text-blue-800">
                  {q.steps.map((step, sIdx) => (
                    <li key={sIdx}>
                      <MathText text={step} />
                    </li>
                  ))}
                </ol>
              ) : null}

              {q.teachingTip || q.commonMistake || q.casioTip ? (
                <div className="mt-2.5 space-y-1 rounded border border-teal-300 bg-teal-50 px-3 py-2 text-xs leading-relaxed text-slate-900">
                  {q.teachingTip ? (
                    <p>
                      <span className="font-bold text-teal-800">
                        Mẹo giảng HS yếu:{' '}
                      </span>
                      <MathText text={q.teachingTip} />
                    </p>
                  ) : null}
                  {q.commonMistake ? (
                    <p>
                      <span className="font-bold text-amber-900">
                        Lỗi HS hay mắc:{' '}
                      </span>
                      <MathText text={q.commonMistake} />
                    </p>
                  ) : null}
                  {q.casioTip ? (
                    <p>
                      <span className="font-bold text-teal-800">
                        Mẹo bấm Casio:{' '}
                      </span>
                      <MathText text={q.casioTip} />
                    </p>
                  ) : null}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </section>

      {/* Optional formula cheat sheet on a new page */}
      {formulas.length > 0 ? (
        <section className="print-page-break">
          <header className="mb-4 border-b-2 border-teal-800 pb-2">
            <h2 className="text-base font-bold uppercase tracking-wide text-teal-900">
              Tờ tóm tắt công thức &amp; mẹo bấm máy
            </h2>
            <p className="text-xs text-slate-600">
              {title || 'Đề thi Toán'} — {gradeLabel}
            </p>
          </header>

          <div className="grid grid-cols-2 gap-3">
            {formulas.map((formula, idx) => (
              <div
                key={`${formula.title}-${idx}`}
                className="break-inside-avoid rounded border border-slate-300 p-3"
              >
                <p className="text-xs font-bold text-slate-900">
                  <MathText text={formula.title} />
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-800">
                  <MathText text={formula.content} />
                </p>
                {formula.appliesTo ? (
                  <p className="mt-1 text-[11px] text-slate-600">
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
