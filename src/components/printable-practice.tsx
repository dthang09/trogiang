'use client';

import { MathText } from '@/components/math-text';
import type { PracticeSheet } from '@/lib/phase2-schemas';

export interface PrintablePracticeProps {
  sheet: PracticeSheet | null;
  grade: string;
}

const DIFFICULTY_LABELS: Record<
  PracticeSheet['problems'][number]['difficulty'],
  string
> = {
  easy: 'Cơ bản',
  medium: 'Trung bình',
  stretch: 'Mở rộng',
};

function WritingLines({ count }: { count: number }) {
  return (
    <div aria-hidden="true" className="mt-2 space-y-1">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-6 border-b border-dashed border-slate-300"
        />
      ))}
    </div>
  );
}

/**
 * Print-only A4 layout separating the student practice worksheet (Part 1, zero
 * answers leaked) from the tutor answer key (Part 2) across a page break.
 */
export function PrintablePractice({ sheet, grade }: PrintablePracticeProps) {
  if (!sheet) {
    return null;
  }

  const gradeHeading =
    grade === 'THCS' ? 'PHIẾU LUYỆN TẬP TOÁN — THCS' : `PHIẾU LUYỆN TẬP TOÁN — LỚP ${grade}`;
  const gradeLabel = grade === 'THCS' ? 'THCS' : `Lớp ${grade}`;

  return (
    <div className="print-only bg-white text-slate-900">
      {/* Section 1: Student Practice Sheet (ZERO answers leaked) */}
      <section aria-label="Phiếu luyện tập dành cho học sinh">
        <header className="mb-4 border-b-2 border-slate-800 pb-3">
          <p className="text-xs font-bold uppercase tracking-wider text-teal-800">
            {gradeHeading}
          </p>
          <h1 className="mt-1 text-lg font-bold text-slate-900">
            {sheet.title}
          </h1>
          <p className="mt-0.5 text-xs text-slate-700">
            Chủ đề: <MathText text={sheet.topic} />
          </p>
          <div className="mt-3 grid grid-cols-2 gap-4 text-xs text-slate-800">
            <p>Họ và tên: .......................................................</p>
            <p>Lớp: ..................... Ngày: ....../....../20......</p>
          </div>
          <p className="mt-2 text-[11px] italic text-slate-600">
            Bản nháp tự động — vui lòng kiểm tra lại trước khi phát cho học sinh.
          </p>
        </header>

        <div className="space-y-4">
          {sheet.workedExample ? (
            <article className="break-inside-avoid rounded-lg border border-slate-300 bg-slate-50 p-3.5">
              <p className="text-xs font-bold uppercase tracking-wide text-teal-800">
                Bài mẫu tham khảo (Đã giải chi tiết)
              </p>
              <p className="mt-1.5 text-xs font-semibold text-slate-900">
                <MathText text={sheet.workedExample.problem} />
              </p>
              {sheet.workedExample.steps.length > 0 ? (
                <ol className="mt-2 space-y-1 border-l-2 border-teal-600 pl-3 text-xs leading-relaxed text-slate-800">
                  {sheet.workedExample.steps.map((step, idx) => (
                    <li key={idx}>
                      <MathText text={step} />
                    </li>
                  ))}
                </ol>
              ) : null}
              {sheet.workedExample.note ? (
                <p className="mt-2 text-[11px] italic text-slate-700">
                  <span className="font-semibold">Lưu ý: </span>
                  <MathText text={sheet.workedExample.note} />
                </p>
              ) : null}
            </article>
          ) : null}

          {sheet.fadedExample ? (
            <article className="break-inside-avoid rounded-lg border border-slate-300 p-3.5">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-800">
                Bài làm dở (Hoàn thành phần còn trống)
              </p>
              <p className="mt-1.5 text-xs font-semibold text-slate-900">
                <MathText text={sheet.fadedExample.problem} />
              </p>
              {sheet.fadedExample.partialSteps.length > 0 ? (
                <ol className="mt-2 space-y-1 border-l-2 border-slate-400 pl-3 text-xs leading-relaxed text-slate-800">
                  {sheet.fadedExample.partialSteps.map((step, idx) => (
                    <li key={idx}>
                      <MathText text={step} />
                    </li>
                  ))}
                </ol>
              ) : null}
              <p className="mt-2 text-xs font-medium text-slate-800">
                <span className="font-semibold">Yêu cầu: </span>
                <MathText text={sheet.fadedExample.blankPrompt} />
              </p>
              <WritingLines count={4} />
            </article>
          ) : null}

          <div className="space-y-3.5">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800">
              Phần bài tập tự luyện ({sheet.problems.length} bài)
            </h2>
            {sheet.problems.map((item, idx) => (
              <article
                key={`${item.number}-${idx}`}
                className="break-inside-avoid rounded-lg border border-slate-300 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900">
                    {item.number}
                  </h3>
                  <span className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {DIFFICULTY_LABELS[item.difficulty]}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-900">
                  <MathText text={item.problem} />
                </p>
                <WritingLines count={item.difficulty === 'stretch' ? 6 : 5} />
              </article>
            ))}
          </div>
        </div>
      </section>

      <div className="print-page-break" />

      {/* Section 2: Tutor Answer Key & Short Solutions */}
      <section aria-label="Đáp án và hướng dẫn dành cho trợ giảng">
        <header className="mb-4 border-b-2 border-slate-800 pb-3">
          <p className="text-xs font-bold uppercase tracking-wider text-teal-800">
            ĐÁP ÁN PHIẾU LUYỆN TẬP — BẢN TRỢ GIẢNG
          </p>
          <h2 className="mt-1 text-lg font-bold text-slate-900">
            {sheet.title}
          </h2>
          <p className="mt-0.5 text-xs text-slate-700">
            {gradeLabel} · Chủ đề: <MathText text={sheet.topic} />
          </p>
          <p className="mt-1.5 text-[11px] italic text-slate-600">
            Bản nháp tự động — vui lòng kiểm tra lại trước khi phát cho học sinh.
          </p>
        </header>

        <div className="space-y-3.5">
          {sheet.fadedExample ? (
            <article className="break-inside-avoid rounded-lg border border-slate-300 p-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900">
                  Đáp án Bài làm dở
                </h3>
                <div className="rounded border border-red-300 bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-700">
                  Đáp án: <MathText text={sheet.fadedExample.answer} />
                </div>
              </div>
              <p className="mt-1.5 text-xs text-slate-700">
                <MathText text={sheet.fadedExample.problem} />
              </p>
            </article>
          ) : null}

          {sheet.problems.map((item, idx) => (
            <article
              key={`ans-${item.number}-${idx}`}
              className="break-inside-avoid rounded-lg border border-slate-300 p-3.5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900">
                  {item.number}{' '}
                  <span className="ml-1 font-normal text-slate-600">
                    ({DIFFICULTY_LABELS[item.difficulty]})
                  </span>
                </h3>
                <div className="rounded border border-red-300 bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-700">
                  Đáp án: <MathText text={item.answer} />
                </div>
              </div>

              <p className="mt-2 border-l-2 border-blue-400 pl-3 text-xs leading-relaxed text-blue-800">
                <MathText text={item.shortSolution} />
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
