import { describe, it, expect } from 'vitest';
import { splitMathSegments, renderMathSafe } from '@/lib/math-segments';

describe('math-segments (Review Focus #1)', () => {
  it('splits mixed Vietnamese text with inline and display LaTeX', () => {
    const segs = splitMathSegments('Tính $x^2 + 1$ và $$\\frac{a}{b}$$ xong.');
    expect(segs).toEqual([
      { kind: 'text', content: 'Tính ' },
      { kind: 'inline', content: 'x^2 + 1' },
      { kind: 'text', content: ' và ' },
      { kind: 'display', content: '\\frac{a}{b}' },
      { kind: 'text', content: ' xong.' },
    ]);
  });

  it('keeps unclosed $ as plain text without throwing', () => {
    const segs = splitMathSegments('Giá 50$ và còn nữa');
    expect(segs).toEqual([{ kind: 'text', content: 'Giá 50$ và còn nữa' }]);
  });

  it('ignores escaped \\$ and keeps plain text', () => {
    const segs = splitMathSegments('Chi phí \\$100 không phải công thức');
    expect(segs).toEqual([{ kind: 'text', content: 'Chi phí $100 không phải công thức' }]);
  });

  it('renderMathSafe never throws on broken LaTeX', () => {
    const html = renderMathSafe('\\frac{1}{', false);
    expect(typeof html).toBe('string');
    expect(html.length).toBeGreaterThan(0);
  });
});
