import type { Metadata } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import 'katex/dist/katex.min.css';
import './globals.css';
import { AccessGate } from '@/components/access-gate';

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-be-vietnam-pro',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Trợ Giảng AI — Công cụ hỗ trợ dạy Toán',
  description:
    'Nền tảng trợ giảng Toán học hỗ trợ giải đề thi PDF chi tiết, trình bày công thức chuẩn và in ấn A4.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className="min-h-screen bg-bg font-sans text-foreground antialiased">
        <AccessGate>{children}</AccessGate>
      </body>
    </html>
  );
}
