'use client';

import { useRef, useState } from 'react';
import {
  Camera,
  FileText,
  Image as ImageIcon,
  Loader2,
  ShieldAlert,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  prepareFilesForUpload,
  validateSelectedFiles,
} from '@/lib/client-files';
import type { ModelChoice } from '@/lib/gemini';
import type { ToolInputFile } from '@/lib/phase2-schemas';

export type GradeOption = '10' | '11' | '12' | 'THCS';
export type StudentLevelOption = 'very_weak' | 'average' | 'good';

export interface ProblemInputSubmitData {
  problemText: string;
  files: ToolInputFile[];
  grade: GradeOption;
  studentLevel: StudentLevelOption;
  modelChoice: ModelChoice;
  privacyConfirmed: boolean;
}

export interface ProblemInputProps {
  onSubmit: (data: ProblemInputSubmitData) => void | Promise<void>;
  submitLabel: string;
  isLoading: boolean;
  requireFiles?: boolean;
  requirePrivacy?: boolean;
  textareaLabel?: string;
  textareaPlaceholder?: string;
  defaultGrade?: GradeOption;
  defaultStudentLevel?: StudentLevelOption;
  modelChoice?: ModelChoice;
  onModelChoiceChange?: (choice: ModelChoice) => void;
  children?: React.ReactNode;
}

const GRADE_OPTIONS: readonly GradeOption[] = ['10', '11', '12', 'THCS'];

const STUDENT_LEVEL_OPTIONS: ReadonlyArray<{
  value: StudentLevelOption;
  label: string;
}> = [
  { value: 'very_weak', label: 'Rất yếu' },
  { value: 'average', label: 'Trung bình' },
  { value: 'good', label: 'Khá' },
];

const MODEL_OPTIONS: ReadonlyArray<{ value: ModelChoice; label: string }> = [
  { value: 'fast', label: 'Nhanh — gemini-3.1-flash-lite' },
  { value: 'alt', label: 'Thay thế — gemini-4-hydrogen' },
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ProblemInput({
  onSubmit,
  submitLabel,
  isLoading,
  requireFiles = false,
  requirePrivacy = false,
  textareaLabel,
  textareaPlaceholder,
  defaultGrade = '11',
  defaultStudentLevel = 'very_weak',
  modelChoice: controlledModelChoice,
  onModelChoiceChange,
  children,
}: ProblemInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [problemText, setProblemText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [grade, setGrade] = useState<GradeOption>(defaultGrade);
  const [studentLevel, setStudentLevel] =
    useState<StudentLevelOption>(defaultStudentLevel);
  const [internalModelChoice, setInternalModelChoice] =
    useState<ModelChoice>('fast');
  const [privacyConfirmed, setPrivacyConfirmed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const activeModelChoice = controlledModelChoice ?? internalModelChoice;
  const isBusy = isLoading || isPreparing;

  const setModelChoice = (choice: ModelChoice) => {
    if (controlledModelChoice === undefined) {
      setInternalModelChoice(choice);
    }
    onModelChoiceChange?.(choice);
  };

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
    setFiles(candidate);
  };

  const handleRemoveFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    setValidationError(null);
  };

  const trimmedText = problemText.trim();
  const hasValidInput = requireFiles
    ? files.length > 0
    : trimmedText.length > 0 || files.length > 0;
  const canSubmit =
    !isBusy && hasValidInput && (!requirePrivacy || privacyConfirmed);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;

    setValidationError(null);
    let uploadFiles: ToolInputFile[] = [];

    if (files.length > 0) {
      setIsPreparing(true);
      try {
        const prepared = await prepareFilesForUpload(files);
        uploadFiles = prepared.uploadFiles;
      } catch (err) {
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Không thể xử lý tệp đã chọn. Vui lòng thử lại.';
        setValidationError(message);
        setIsPreparing(false);
        return;
      }
      setIsPreparing(false);
    }

    await onSubmit({
      problemText: trimmedText,
      files: uploadFiles,
      grade,
      studentLevel,
      modelChoice: activeModelChoice,
      privacyConfirmed,
    });
  };

  const resolvedTextareaLabel =
    textareaLabel ??
    (requireFiles
      ? 'Ghi chú thêm của giáo viên (không bắt buộc)'
      : 'Nhập hoặc dán đề bài Toán');

  const resolvedTextareaPlaceholder =
    textareaPlaceholder ??
    (requireFiles
      ? 'Ví dụ: Học sinh hay sai ở bước đặt điều kiện hoặc chuyển vế đổi dấu...'
      : 'Ví dụ: Giải phương trình $x^2 - 5x + 6 = 0$ hoặc dán đề bài từ Word/PDF...');

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-border bg-surface p-5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground">
          Nhập đề bài &amp; tùy chọn
        </h2>
        <span className="text-xs text-muted">PDF ≤ 3 MB hoặc ≤ 10 ảnh</span>
      </div>

      {/* Problem / notes textarea */}
      <div className="mt-4">
        <label
          htmlFor="tool-problem-text"
          className="block text-xs font-medium text-foreground"
        >
          {resolvedTextareaLabel}
        </label>
        <textarea
          id="tool-problem-text"
          rows={4}
          disabled={isBusy}
          value={problemText}
          onChange={(event) => setProblemText(event.target.value)}
          placeholder={resolvedTextareaPlaceholder}
          className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-60"
        />
      </div>

      {/* Dropzone */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Khu vực tải tệp PDF hoặc ảnh"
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
        className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors ${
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
        <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-accent-border bg-accent-soft text-accent-text">
          <Upload className="h-4 w-4" aria-hidden />
        </span>
        <p className="mt-2.5 text-sm font-medium text-foreground">
          {requireFiles
            ? 'Kéo thả ảnh/PDF bài làm vào đây hoặc bấm để chọn'
            : 'Hoặc kéo thả PDF / ảnh đề bài vào đây'}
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
            ? `Chụp thêm ảnh (${files.length}/10)`
            : requireFiles
              ? 'Chụp ảnh bài làm trực tiếp bằng camera'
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

      {/* Privacy reminder or required confirmation */}
      {requirePrivacy ? (
        <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-100">
          <input
            type="checkbox"
            disabled={isBusy}
            checked={privacyConfirmed}
            onChange={(event) => setPrivacyConfirmed(event.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-amber-400 accent-teal-700"
          />
          <span>
            Tôi xác nhận đã che hoặc xóa tên, lớp, số báo danh và thông tin cá
            nhân của học sinh khỏi bài làm trước khi gửi.
          </span>
        </label>
      ) : (
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-100">
          <ShieldAlert
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"
            aria-hidden
          />
          <p>
            Không tải đề hoặc ảnh có chứa tên, lớp, thông tin cá nhân của học
            sinh.
          </p>
        </div>
      )}

      {/* Standard options */}
      <div className="mt-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="tool-grade"
              className="block text-xs font-medium text-foreground"
            >
              Lớp
            </label>
            <select
              id="tool-grade"
              disabled={isBusy}
              value={grade}
              onChange={(event) => setGrade(event.target.value as GradeOption)}
              className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
            >
              {GRADE_OPTIONS.map((item) => (
                <option key={item} value={item}>
                  {item === 'THCS' ? 'THCS' : `Lớp ${item}`}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="tool-student-level"
              className="block text-xs font-medium text-foreground"
            >
              Mức độ HS
            </label>
            <select
              id="tool-student-level"
              disabled={isBusy}
              value={studentLevel}
              onChange={(event) =>
                setStudentLevel(event.target.value as StudentLevelOption)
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

        <div>
          <label
            htmlFor="tool-model-choice"
            className="block text-xs font-medium text-foreground"
          >
            Model AI
          </label>
          <select
            id="tool-model-choice"
            disabled={isBusy}
            value={activeModelChoice}
            onChange={(event) => setModelChoice(event.target.value as ModelChoice)}
            className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
          >
            {MODEL_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        {children ? <div className="pt-1">{children}</div> : null}
      </div>

      {/* Submit */}
      <button
        type="submit"
        disabled={!canSubmit}
        className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isBusy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            <span>
              {isPreparing ? 'Đang chuẩn bị tệp...' : 'Đang xử lý...'}
            </span>
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4" aria-hidden />
            <span>{submitLabel}</span>
          </>
        )}
      </button>
    </form>
  );
}
