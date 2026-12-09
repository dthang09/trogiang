import { describe, expect, it } from 'vitest';
import {
  MAX_DISPATCH_BASE64_BYTES,
  VideoScriptSchema,
  buildVideoScriptPrompt,
  encodeScriptForDispatch,
  type VideoScript,
} from '@/lib/video-schema';

function makeFiveSlideScript(overrides?: Partial<VideoScript>): VideoScript {
  return {
    title: 'Giải phương trình bậc hai một ẩn',
    grade: '10',
    totalDurationSec: 65,
    slides: [
      {
        id: 'slide-1',
        kind: 'intro',
        heading: 'Mục tiêu bài học',
        bullets: ['Nhận diện hệ số a, b, c', 'Tính biệt thức Delta'],
        mathFormula: null as unknown as undefined,
        narration:
          'Chào các em, hôm nay chúng ta cùng ôn cách giải phương trình bậc hai một ẩn.',
        durationSec: 10,
      },
      {
        id: 'slide-2',
        kind: 'problem',
        heading: 'Đề bài minh họa',
        bullets: ['Giải phương trình bậc hai trên tập số thực'],
        mathFormula: 'x^2 - 5x + 6 = 0',
        narration: 'Đề bài yêu cầu giải phương trình x bình phương trừ năm x cộng sáu bằng không.',
        durationSec: 12,
      },
      {
        id: 'slide-3',
        kind: 'step',
        heading: 'Bước 1: Tính Delta',
        bullets: ['Xác định a = 1, b = -5, c = 6', 'Tính Delta = b^2 - 4ac = 1'],
        mathFormula: '\\Delta = (-5)^2 - 4\\cdot 1\\cdot 6 = 1 > 0',
        narration:
          'Bước một, ta xác định a bằng một, b bằng âm năm, c bằng sáu rồi tính Delta bằng một lớn hơn không.',
        durationSec: 15,
      },
      {
        id: 'slide-4',
        kind: 'tip',
        heading: 'Lưu ý tránh sai dấu',
        bullets: ['Cẩn thận dấu trừ của b khi thay vào công thức nghiệm'],
        mathFormula: 'x_{1,2} = \\frac{-b \\pm \\sqrt{\\Delta}}{2a}',
        narration:
          'Các em lưu ý đổi dấu hệ số b cẩn thận khi thay vào công thức nghiệm phân biệt.',
        durationSec: 14,
      },
      {
        id: 'slide-5',
        kind: 'recap',
        heading: 'Tổng kết đáp án',
        bullets: ['Phương trình có hai nghiệm phân biệt x = 2 và x = 3'],
        mathFormula: undefined,
        narration:
          'Vậy phương trình có hai nghiệm phân biệt là x bằng hai và x bằng ba. Chúc các em học tốt.',
        durationSec: 14,
      },
    ],
    ...overrides,
  };
}

describe('video-schema: VideoScriptSchema', () => {
  it('validates a 5-slide VideoScript and normalizes mathFormula: null to undefined', () => {
    const raw = {
      title: 'Giải phương trình bậc hai một ẩn',
      grade: '10',
      totalDurationSec: 65,
      slides: [
        {
          id: 'slide-1',
          kind: 'intro',
          heading: 'Mục tiêu bài học',
          bullets: ['Nhận diện hệ số a, b, c'],
          mathFormula: null,
          narration: 'Chào các em.',
          durationSec: 10,
        },
        {
          id: 'slide-2',
          kind: 'problem',
          heading: 'Đề bài',
          bullets: ['Giải phương trình'],
          mathFormula: 'x^2 - 5x + 6 = 0',
          narration: 'Ta có phương trình x bình phương trừ năm x cộng sáu bằng không.',
          durationSec: 12,
        },
        {
          id: 'slide-3',
          kind: 'step',
          heading: 'Tính Delta',
          bullets: ['Delta = 1'],
          mathFormula: '\\Delta = 1',
          narration: 'Tính Delta bằng một.',
          durationSec: 15,
        },
        {
          id: 'slide-4',
          kind: 'tip',
          heading: 'Mẹo kiểm tra nhanh',
          bullets: ['Thử lại bằng máy tính Casio'],
          mathFormula: null,
          narration: 'Nhớ thử lại nghiệm bằng máy tính cầm tay.',
          durationSec: 14,
        },
        {
          id: 'slide-5',
          kind: 'recap',
          heading: 'Kết luận',
          bullets: ['x = 2 hoặc x = 3'],
          narration: 'Kết luận nghiệm là hai và ba.',
          durationSec: 14,
        },
      ],
    };

    const parsed = VideoScriptSchema.safeParse(raw);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.slides).toHaveLength(5);
      expect(parsed.data.slides[0]?.mathFormula).toBeUndefined();
      expect(parsed.data.slides[1]?.mathFormula).toBe('x^2 - 5x + 6 = 0');
      expect(parsed.data.slides[3]?.mathFormula).toBeUndefined();
      expect(parsed.data.slides[4]?.mathFormula).toBeUndefined();
    }
  });

  it('clamps out-of-range positive durationSec to 4..60 and rejects non-positive or empty slides', () => {
    const base = makeFiveSlideScript();
    const clamped = VideoScriptSchema.safeParse({
      ...base,
      slides: [
        { ...base.slides[0], durationSec: 2 },
        { ...base.slides[1], durationSec: 90 },
      ],
    });
    expect(clamped.success).toBe(true);
    if (clamped.success) {
      expect(clamped.data.slides[0]?.durationSec).toBe(4);
      expect(clamped.data.slides[1]?.durationSec).toBe(60);
    }

    expect(
      VideoScriptSchema.safeParse({
        ...base,
        slides: [{ ...base.slides[0], durationSec: 0 }],
      }).success,
    ).toBe(false);

    expect(
      VideoScriptSchema.safeParse({
        ...base,
        slides: [],
      }).success,
    ).toBe(false);
  });
});

describe('video-schema: encodeScriptForDispatch (Review Focus #1)', () => {
  it('succeeds for a normal script and produces valid UTF-8 base64 under 50_000 bytes', () => {
    const script = makeFiveSlideScript();
    const res = encodeScriptForDispatch(script);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(Buffer.byteLength(res.base64, 'utf8')).toBeLessThanOrEqual(
        MAX_DISPATCH_BASE64_BYTES,
      );
      const decoded = JSON.parse(
        Buffer.from(res.base64, 'base64').toString('utf8'),
      ) as VideoScript;
      expect(decoded.title).toBe(script.title);
      expect(decoded.slides).toHaveLength(5);
    }
  });

  it('rejects a script whose UTF-8 base64 exceeds MAX_DISPATCH_BASE64_BYTES (50_000)', () => {
    expect(MAX_DISPATCH_BASE64_BYTES).toBe(50_000);
    const oversized = makeFiveSlideScript({
      slides: [
        {
          id: 'slide-1',
          kind: 'step',
          heading: 'Quá dài',
          bullets: ['Nội dung rất dài'],
          narration: 'Giải thích rất chi tiết '.repeat(2000),
          durationSec: 30,
        },
      ],
    });

    const res = encodeScriptForDispatch(oversized);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.length).toBeGreaterThan(0);
    }
  });
});

describe('video-schema: buildVideoScriptPrompt', () => {
  it('enforces anti-VAK rule, 4-8 slides for 1-3 min video, and spoken Vietnamese narration without raw LaTeX', () => {
    const prompt = buildVideoScriptPrompt({
      grade: '11',
      studentLevel: 'very_weak',
      problemText: 'Tính giới hạn lim (x^2 - 1)/(x - 1) khi x -> 1',
      hasFiles: true,
    });

    expect(prompt.systemInstruction).toContain('VAK');
    expect(prompt.systemInstruction).toMatch(/Dale|não trái/i);
    expect(prompt.systemInstruction).toContain('narration');
    expect(prompt.systemInstruction).toMatch(/4.*8|4–8|4-8/);
    expect(prompt.systemInstruction).toMatch(/1.*3\s*phút|60.*180/);
    expect(prompt.systemInstruction).toMatch(/LaTeX|backslash|\\/i);
    expect(prompt.userPrompt).toContain('11');
    expect(prompt.userPrompt).toContain('Tính giới hạn');
    expect(prompt.userPrompt).toMatch(/PDF|ảnh/i);
  });
});
