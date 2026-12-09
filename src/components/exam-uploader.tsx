'use client';

import { useRef, useState } from 'react';
import {
  Camera,
  FileText,
  Image as ImageIcon,
  Loader2,
  ShieldAlert,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { validateSelectedFiles } from '@/lib/client-files';
import type { SolveOptions } from '@/lib/exam-schema';
import type { ModelChoice } from '@/lib/gemini';

export interface ExamUploaderProps {
  files: File[];
  onFilesChange: (files: File[]) => void;
  options: SolveOptions;
  onOptionsChange: (options: SolveOptions) => void;
  modelChoice: ModelChoice;
  onModelChoiceChange: (choice: ModelChoice) => void;
  isBusy: boolean;
  isStreaming: boolean;
  statusText?: string | null;
  onSolve: () => void;
  onCancel: () => void;
}

const GRADE_OPTIONS = ['10', '11', '12', 'THCS'] as const;

const STUDENT_LEVEL_OPTIONS: Array<{
  value: SolveOptions['studentLevel'];
  label: string;
}> = [
  { value: 'very_weak', label: 'Rất yếu' },
  { value: 'average', label: 'Trung bình' },
  { value: 'good', label: 'Khá' },
];

const DETAIL_LEVEL_OPTIONS: Array<{
  value: SolveOptions['detailLevel'];
  label: string;
}> = [
  { value: 'detailed', label: 'Chi tiết từng bước' },
  { value: 'concise', label: 'Ngắn gọn' },
];

const MODEL_OPTIONS: Array<{ value: ModelChoice; label: string }> = [
  { value: 'fast', label: 'Nhanh — gemini-3.1-flash-lite' },
  { value: 'alt', label: 'Thay thế — gemini-4-hydrogen' },
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ExamUploader({
  files,
  onFilesChange,
  options,
  onOptionsChange,
  modelChoice,
  onModelChoiceChange,
  isBusy,
  isStreaming,
  statusText,
  onSolve,
  onCancel,
}: ExamUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleIncomingFiles = (incomingList: FileList | File[]) => {
    const incoming = Array.from(incomingList);
    if (incoming.length === 0) return;

    const existingAllImages =
      files.length > 0 && files.every((f) => f.type !== 'application/pdf');
    const incomingAllImages = incoming.every((f) => f.type !== 'application/pdf');

    const candidate =
      existingAllImages && incomingAllImages ? [...files, ...incoming] : incoming;

    const check = validateSelectedFiles(candidate);
    if (!check.ok) {
      setValidationError(check.error);
      return;
    }

    setValidationError(null);
    onFilesChange(candidate);
  };

  const handleRemoveFile = (index: number) => {
    const next = files.filter((_, i) => i !== index);
    setValidationError(null);
    onFilesChange(next);
  };

  return (
    <section
      aria-labelledby="uploader-heading"
      className="rounded-xl border border-border bg-surface p-5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="uploader-heading"
          className="text-base font-semibold text-foreground"
        >
          Tải đề thi &amp; tùy chọn
        </h2>
        <span className="text-xs text-muted">PDF ≤ 3 MB hoặc ≤ 10 ảnh</span>
      </div>

      {/* Dropzone */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Khu vực tải tệp đề thi PDF hoặc ảnh"
        onClick={() => {
          if (!isBusy) inputRef.current?.click();
        }}
        onKeyDown={(event) => {
          if (!isBusy && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (!isBusy) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          if (!isBusy) {
            handleIncomingFiles(event.dataTransfer.files);
          }
        }}
        className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
          isDragging
            ? 'border-accent bg-accent-soft'
            : 'border-border bg-surface-muted/50 hover:border-accent/70'
        } ${isBusy ? 'cursor-not-allowed opacity-60' : ''}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          multiple
          disabled={isBusy}
          className="sr-only"
          onChange={(event) => {
            if (event.target.files) {
              handleIncomingFiles(event.target.files);
            }
            event.target.value = '';
          }}
        />
        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-accent-border bg-accent-soft text-accent-text">
          <Upload className="h-5 w-5" aria-hidden />
        </span>
        <p className="mt-3 text-sm font-medium text-foreground">
          Kéo thả đề thi vào đây hoặc bấm để chọn tệp
        </p>
        <p className="mt-1 text-xs text-muted">
          Hỗ trợ 1 tệp PDF (tối đa 3 MB) hoặc tối đa 10 ảnh (JPG, PNG, WEBP)
        </p>
      </div>

      {/* Direct mobile rear-camera capture */}
      <div className="mt-2.5 flex items-center gap-2">
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          disabled={isBusy}
          className="sr-only"
          onChange={(event) => {
            if (event.target.files) {
              handleIncomingFiles(event.target.files);
            }
            event.target.value = '';
          }}
        />
        <button
          type="button"
          disabled={isBusy}
          onClick={() => cameraInputRef.current?.click()}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-accent-border bg-accent-soft px-3.5 py-2 text-sm font-medium text-accent-text transition-colors hover:bg-accent-soft/80 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Camera className="h-4 w-4 shrink-0" aria-hidden />
          {files.length > 0 && files.every((f) => f.type !== 'application/pdf')
            ? `Chụp thêm trang ảnh (${files.length}/10)`
            : 'Chụp ảnh đề trực tiếp bằng camera'}
        </button>
      </div>

      {/* Inline validation error */}
      {validationError ? (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          {validationError}
        </div>
      ) : null}

      {/* Selected file chips */}
      {files.length > 0 ? (
        <ul
          aria-label="Danh sách tệp đã chọn"
          className="mt-3 flex flex-wrap gap-2"
        >
          {files.map((file, idx) => {
            const isPdf = file.type === 'application/pdf';
            return (
              <li
                key={`${file.name}-${file.size}-${idx}`}
                className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-surface-muted px-2.5 py-1.5 text-xs text-foreground"
              >
                {isPdf ? (
                  <FileText
                    className="h-3.5 w-3.5 shrink-0 text-accent-text"
                    aria-hidden
                  />
                ) : (
                  <ImageIcon
                    className="h-3.5 w-3.5 shrink-0 text-accent-text"
                    aria-hidden
                  />
                )}
                <span className="truncate font-medium" title={file.name}>
                  {file.name}
                </span>
                <span className="shrink-0 text-muted">
                  ({formatFileSize(file.size)})
                </span>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleRemoveFile(idx)}
                  aria-label={`Xóa tệp ${file.name}`}
                  className="ml-0.5 rounded p-0.5 text-muted transition-colors hover:bg-surface hover:text-foreground disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {/* Privacy reminder */}
      <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-100">
        <ShieldAlert
          className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"
          aria-hidden
        />
        <p>
          Không tải đề hoặc ảnh có chứa tên, lớp, thông tin cá nhân của học sinh.
        </p>
      </div>

      {/* Options */}
      <div className="mt-5 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="exam-grade"
              className="block text-xs font-medium text-foreground"
            >
              Lớp
            </label>
            <select
              id="exam-grade"
              disabled={isBusy}
              value={options.grade}
              onChange={(event) =>
                onOptionsChange({ ...options, grade: event.target.value })
              }
              className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
            >
              {GRADE_OPTIONS.map((grade) => (
                <option key={grade} value={grade}>
                  {grade === 'THCS' ? 'THCS' : `Lớp ${grade}`}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="exam-student-level"
              className="block text-xs font-medium text-foreground"
            >
              Mức độ HS
            </label>
            <select
              id="exam-student-level"
              disabled={isBusy}
              value={options.studentLevel}
              onChange={(event) =>
                onOptionsChange({
                  ...options,
                  studentLevel: event.target.value as SolveOptions['studentLevel'],
                })
              }
              className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
            >
              {STUDENT_LEVEL_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="exam-detail-level"
              className="block text-xs font-medium text-foreground"
            >
              Mức chi tiết
            </label>
            <select
              id="exam-detail-level"
              disabled={isBusy}
              value={options.detailLevel}
              onChange={(event) =>
                onOptionsChange({
                  ...options,
                  detailLevel: event.target.value as SolveOptions['detailLevel'],
                })
              }
              className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
            >
              {DETAIL_LEVEL_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="exam-model-choice"
              className="block text-xs font-medium text-foreground"
            >
              Model AI
            </label>
            <select
              id="exam-model-choice"
              disabled={isBusy}
              value={modelChoice}
              onChange={(event) =>
                onModelChoiceChange(event.target.value as ModelChoice)
              }
              className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
            >
              {MODEL_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-foreground">
          <input
            type="checkbox"
            disabled={isBusy}
            checked={options.includeFormulaSheet}
            onChange={(event) =>
              onOptionsChange({
                ...options,
                includeFormulaSheet: event.target.checked,
              })
            }
            className="h-4 w-4 rounded border-border accent-teal-700"
          />
          <span>Kèm tờ tóm tắt công thức</span>
        </label>
      </div>

      {/* Actions */}
      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={isBusy || files.length === 0}
          onClick={onSolve}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isBusy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              <span>{statusText || 'Đang giải đề...'}</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" aria-hidden />
              <span>Giải đề ngay</span>
            </>
          )}
        </button>

        {isStreaming ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
          >
            <Square className="h-3.5 w-3.5" aria-hidden />
            <span>Dừng</span>
          </button>
        ) : null}
      </div>
    </section>
  );
}
