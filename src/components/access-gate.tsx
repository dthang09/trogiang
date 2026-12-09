'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { AlertCircle, KeyRound, Lock } from 'lucide-react';

interface AuthStatus {
  unlocked: boolean;
  configured: boolean;
}

export function AccessGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<'loading' | 'unconfigured' | 'locked' | 'unlocked'>('loading');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const checkAuth = useCallback(async () => {
    setStatus('loading');
    setError(null);
    try {
      const res = await fetch('/api/auth', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Không thể kiểm tra trạng thái truy cập.');
      }
      const data = (await res.json()) as AuthStatus;
      if (!data.configured) {
        setStatus('unconfigured');
      } else if (data.unlocked) {
        setStatus('unlocked');
      } else {
        setStatus('locked');
      }
    } catch {
      setError('Không thể kết nối đến máy chủ xác thực. Vui lòng thử lại.');
      setStatus('locked');
    }
  }, []);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!code) {
      setError('Vui lòng nhập mã truy cập.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        unlocked?: boolean;
        error?: string;
      };

      if (res.status === 503) {
        setStatus('unconfigured');
        return;
      }

      if (!res.ok || !payload.unlocked) {
        setError(payload.error ?? 'Mã truy cập không đúng.');
        return;
      }

      setCode('');
      setStatus('unlocked');
    } catch {
      setError('Không thể gửi yêu cầu xác thực. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  if (status === 'unlocked') {
    return <>{children}</>;
  }

  if (status === 'loading') {
    return (
      <div
        className="flex min-h-screen items-center justify-center bg-bg px-4"
        aria-busy="true"
        aria-label="Đang kiểm tra quyền truy cập"
      >
        <div className="w-full max-w-md rounded-xl border border-border bg-surface p-6 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 animate-pulse rounded-lg bg-surface-muted" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-40 animate-pulse rounded bg-surface-muted" />
              <div className="h-3 w-56 animate-pulse rounded bg-surface-muted" />
            </div>
          </div>
          <div className="mt-6 space-y-3">
            <div className="h-10 w-full animate-pulse rounded-lg bg-surface-muted" />
            <div className="h-10 w-full animate-pulse rounded-lg bg-surface-muted" />
          </div>
        </div>
      </div>
    );
  }

  if (status === 'unconfigured') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg px-4">
        <div className="w-full max-w-md rounded-xl border border-border bg-surface p-6 shadow-xs">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-foreground">
              <AlertCircle className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <h1 className="text-base font-semibold text-foreground">
                Chưa cấu hình mã truy cập
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Hệ thống đang khóa để bảo vệ quyền sử dụng. Vui lòng thiết lập
                biến môi trường{' '}
                <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                  ACCESS_CODE
                </code>{' '}
                trong tệp{' '}
                <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                  .env.local
                </code>{' '}
                hoặc phần Environment Variables trên Vercel, sau đó tải lại
                trang.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void checkAuth()}
            className="mt-5 w-full rounded-lg border border-border bg-surface-muted px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-border/50"
          >
            Kiểm tra lại
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4">
      <div className="w-full max-w-md rounded-xl border border-border bg-surface p-6 shadow-xs sm:p-7">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-accent-border bg-accent-soft text-accent-text">
            <Lock className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-foreground">
              Trợ Giảng AI — Nhập mã truy cập chung
            </h1>
            <p className="mt-0.5 text-xs text-muted">
              Nhập mã truy cập do giáo viên cung cấp để mở công cụ.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="access-code-input"
              className="block text-sm font-medium text-foreground"
            >
              Mã truy cập
            </label>
            <div className="relative mt-1.5">
              <KeyRound
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden
              />
              <input
                id="access-code-input"
                type="password"
                name="accessCode"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                autoComplete="current-password"
                autoFocus
                disabled={submitting}
                placeholder="Nhập mã truy cập..."
                className="w-full rounded-lg border border-border bg-bg py-2.5 pr-3 pl-9 text-sm text-foreground placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:opacity-60"
              />
            </div>
          </div>

          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
            >
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting || !code}
            className="w-full rounded-lg bg-[#0f766e] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#115e59] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-accent dark:text-zinc-950 dark:hover:bg-accent-hover"
          >
            {submitting ? 'Đang kiểm tra...' : 'Mở khóa'}
          </button>
        </form>
      </div>
    </div>
  );
}
