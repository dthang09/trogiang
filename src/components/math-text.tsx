'use client';

import { Fragment } from 'react';
import { renderMathSafe, splitMathSegments } from '@/lib/math-segments';

export interface MathTextProps {
  text: string;
  className?: string;
}

/** Renders mixed Vietnamese text and inline/display LaTeX safely via KaTeX. */
export function MathText({ text, className }: MathTextProps) {
  const segments = splitMathSegments(text);

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.kind === 'text') {
          return <Fragment key={idx}>{seg.content}</Fragment>;
        }
        if (seg.kind === 'display') {
          return (
            <span
              key={idx}
              className="my-1.5 block overflow-x-auto"
              dangerouslySetInnerHTML={{
                __html: renderMathSafe(seg.content, true),
              }}
            />
          );
        }
        return (
          <span
            key={idx}
            dangerouslySetInnerHTML={{
              __html: renderMathSafe(seg.content, false),
            }}
          />
        );
      })}
    </span>
  );
}
