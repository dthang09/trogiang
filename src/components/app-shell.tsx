'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  ClipboardList,
  FileText,
  GraduationCap,
  Home,
  ListChecks,
  Menu,
  Video,
  X,
} from 'lucide-react';

export interface AppShellProps {
  children: React.ReactNode;
  activeTool:
    | 'home'
    | 'giai-de'
    | 'video'
    | 'goi-y'
    | 'luyen-tap'
    | 'phan-tich-loi';
}

interface NavTool {
  id: string;
  label: string;
  href?: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

const SIDEBAR_TOOLS: NavTool[] = [
  {
    id: 'giai-de',
    label: 'Giải đề PDF',
    href: '/giai-de',
    icon: FileText,
  },
  {
    id: 'video',
    label: 'Video giảng bài',
    href: '/video',
    icon: Video,
  },
  {
    id: 'goi-y',
    label: 'Gợi ý từng bước',
    href: '/goi-y',
    icon: ListChecks,
  },
  {
    id: 'luyen-tap',
    label: 'Phiếu luyện tập',
    href: '/luyen-tap',
    icon: ClipboardList,
  },
  {
    id: 'phan-tich-loi',
    label: 'Phân tích lỗi HS',
    href: '/phan-tich-loi',
    icon: BarChart3,
  },
];

export function AppShell({ children, activeTool }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  const navContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-2 pt-1">
          <Link
            href="/"
            aria-current={activeTool === 'home' ? 'page' : undefined}
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 text-foreground transition-colors hover:text-accent-text"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-accent-border bg-accent-soft text-accent-text">
              <GraduationCap className="h-5 w-5" aria-hidden />
            </span>
            <div className="leading-tight">
              <span className="block text-sm font-semibold tracking-tight">
                Trợ Giảng AI
              </span>
              <span className="block text-xs text-muted">Hỗ trợ dạy Toán</span>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Đóng menu điều hướng"
            className="rounded-md p-1.5 text-muted transition-colors hover:bg-surface-muted hover:text-foreground lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <nav aria-label="Điều hướng chính" className="space-y-1">
          <Link
            href="/"
            aria-current={activeTool === 'home' ? 'page' : undefined}
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              activeTool === 'home'
                ? 'border border-accent-border bg-accent-soft text-accent-text'
                : 'text-muted hover:bg-surface-muted hover:text-foreground'
            }`}
          >
            <Home className="h-4 w-4 shrink-0" aria-hidden />
            <span>Tổng quan</span>
          </Link>

          <div className="pt-4">
            <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-muted">
              Công cụ
            </p>
            <ul className="space-y-1">
              {SIDEBAR_TOOLS.map((tool) => {
                const Icon = tool.icon;
                const isActive = activeTool === tool.id;

                if (tool.href) {
                  return (
                    <li key={tool.id}>
                      <Link
                        href={tool.href}
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                          isActive
                            ? 'border border-accent-border bg-accent-soft text-accent-text'
                            : 'text-foreground hover:bg-surface-muted'
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon className="h-4 w-4 shrink-0" aria-hidden />
                          <span>{tool.label}</span>
                        </span>
                      </Link>
                    </li>
                  );
                }

                return (
                  <li key={tool.id}>
                    <span
                      aria-disabled="true"
                      className="flex cursor-not-allowed items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm text-muted opacity-75"
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0" aria-hidden />
                        <span>{tool.label}</span>
                      </span>
                      {tool.badge ? (
                        <span className="rounded-md border border-border bg-surface-muted px-1.5 py-0.5 text-[11px] font-medium text-muted">
                          {tool.badge}
                        </span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </nav>
      </div>

      <div className="border-t border-border px-3 pt-4 text-xs text-muted">
        <p className="font-medium text-foreground">Phiên bản Đợt 3</p>
        <p className="mt-0.5">
          Giải đề, video, gợi ý, luyện tập &amp; sửa lỗi HS
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-bg text-foreground lg:flex print:block">
      {/* Mobile top bar */}
      <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-border bg-surface px-4 py-3 lg:hidden">
        <Link href="/" className="flex items-center gap-2 text-foreground">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-accent-border bg-accent-soft text-accent-text">
            <GraduationCap className="h-4 w-4" aria-hidden />
          </span>
          <span className="text-sm font-semibold tracking-tight">
            Trợ Giảng AI
          </span>
        </Link>

        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Mở menu điều hướng"
          aria-expanded={mobileOpen}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
        >
          <Menu className="h-4 w-4" aria-hidden />
          <span>Menu</span>
        </button>
      </header>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div
          className="no-print fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng"
        >
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 w-72 max-w-[85vw] border-r border-border bg-surface">
            {navContent}
          </aside>
        </div>
      ) : null}

      {/* Desktop sidebar */}
      <aside className="no-print hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:w-64 lg:shrink-0 lg:border-r lg:border-border lg:bg-surface">
        {navContent}
      </aside>

      {/* Main content */}
      <main className="min-w-0 flex-1 print:block">{children}</main>
    </div>
  );
}
