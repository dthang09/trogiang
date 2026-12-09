import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  ClipboardList,
  FileText,
  ListChecks,
  Video,
} from 'lucide-react';
import { AppShell } from '@/components/app-shell';

interface ToolCard {
  id: string;
  title: string;
  description: string;
  href?: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

const TOOL_CARDS: ToolCard[] = [
  {
    id: 'giai-de',
    title: 'Giải đề PDF',
    description:
      'Tải lên đề thi Toán định dạng PDF để trích xuất câu hỏi, lập lời giải chi tiết từng bước và xuất bản in A4.',
    href: '/giai-de',
    icon: FileText,
  },
  {
    id: 'video-giang-bai',
    title: 'Video giảng bài',
    description:
      'Chuyển lời giải từng câu thành kịch bản trình chiếu và video minh họa trực quan cho học sinh.',
    badge: 'Đợt 3',
    icon: Video,
  },
  {
    id: 'goi-y-tung-buoc',
    title: 'Gợi ý từng bước',
    description:
      'Tạo chuỗi gợi ý phân tầng từ hướng dẫn khái quát đến bước giải cụ thể mà không lộ đáp án sớm.',
    badge: 'Đợt 2',
    icon: ListChecks,
  },
  {
    id: 'phieu-luyen-tap',
    title: 'Phiếu luyện tập',
    description:
      'Sinh hệ thống bài tập tương tự theo mức độ tăng dần từ một đề gốc hoặc chủ đề kiến thức.',
    badge: 'Đợt 2',
    icon: ClipboardList,
  },
  {
    id: 'phan-tich-loi',
    title: 'Phân tích lỗi HS',
    description:
      'Tổng hợp các lỗi sai phổ biến từ bài làm học sinh và đề xuất hướng khắc phục kịp thời.',
    badge: 'Đợt 2',
    icon: BarChart3,
  },
];

export default function HomePage() {
  return (
    <AppShell activeTool="home">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
        <header className="max-w-2xl space-y-3">
          <p className="inline-flex items-center rounded-full border border-accent-border bg-accent-soft px-3 py-1 text-xs font-medium text-accent-text">
            Bộ công cụ hỗ trợ dạy Toán
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Trợ Giảng AI
          </h1>
          <p className="text-sm leading-relaxed text-muted sm:text-base">
            Không gian làm việc gọn nhẹ giúp giáo viên Toán biên soạn lời giải
            chi tiết từ đề PDF, chuẩn hóa công thức toán học và lưu lịch sử bài
            giải trên thiết bị.
          </p>
        </header>

        <section aria-labelledby="tools-heading" className="mt-10">
          <div className="mb-4 flex items-center justify-between">
            <h2
              id="tools-heading"
              className="text-sm font-semibold uppercase tracking-wider text-muted"
            >
              Danh sách công cụ
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {TOOL_CARDS.map((card) => {
              const Icon = card.icon;

              if (card.href) {
                return (
                  <Link
                    key={card.id}
                    href={card.href}
                    className="group flex flex-col justify-between rounded-xl border border-accent-border bg-surface p-5 shadow-xs transition-colors hover:border-accent"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-accent-border bg-accent-soft text-accent-text">
                          <Icon className="h-5 w-5" aria-hidden />
                        </span>
                        <span className="rounded-md border border-accent-border bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-text">
                          Sẵn sàng
                        </span>
                      </div>

                      <h3 className="mt-4 text-base font-semibold text-foreground">
                        {card.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-muted">
                        {card.description}
                      </p>
                    </div>

                    <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-accent-text">
                      <span>Mở công cụ</span>
                      <ArrowRight
                        className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                        aria-hidden
                      />
                    </div>
                  </Link>
                );
              }

              return (
                <div
                  key={card.id}
                  aria-disabled="true"
                  className="flex flex-col justify-between rounded-xl border border-border bg-surface p-5 opacity-80"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface-muted text-muted">
                        <Icon className="h-5 w-5" aria-hidden />
                      </span>
                      {card.badge ? (
                        <span className="rounded-md border border-border bg-surface-muted px-2 py-0.5 text-xs font-medium text-muted">
                          {card.badge}
                        </span>
                      ) : null}
                    </div>

                    <h3 className="mt-4 text-base font-semibold text-foreground">
                      {card.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted">
                      {card.description}
                    </p>
                  </div>

                  <p className="mt-5 text-xs font-medium text-muted">
                    Sẽ ra mắt trong lộ trình tiếp theo
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
