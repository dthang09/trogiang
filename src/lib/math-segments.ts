import katex from 'katex';

export type MathSegment = {
  kind: 'text' | 'inline' | 'display';
  content: string;
};

function isEscaped(input: string, index: number): boolean {
  let backslashes = 0;
  let pos = index - 1;
  while (pos >= 0 && input[pos] === '\\') {
    backslashes += 1;
    pos -= 1;
  }
  return backslashes % 2 === 1;
}

function findClosingDoubleDollar(input: string, fromIndex: number): number {
  let pos = fromIndex;
  while (pos < input.length - 1) {
    const idx = input.indexOf('$$', pos);
    if (idx === -1) return -1;
    if (!isEscaped(input, idx)) return idx;
    pos = idx + 2;
  }
  return -1;
}

function findClosingSingleDollar(input: string, fromIndex: number): number {
  let pos = fromIndex;
  while (pos < input.length) {
    const idx = input.indexOf('$', pos);
    if (idx === -1) return -1;
    if (!isEscaped(input, idx) && input[idx + 1] !== '$') {
      return idx;
    }
    pos = idx + (input[idx + 1] === '$' ? 2 : 1);
  }
  return -1;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Splits mixed text into plain text, inline LaTeX ($...$), and display LaTeX ($$...$$)
 * segments without throwing on unclosed or malformed delimiters.
 */
export function splitMathSegments(input: string): MathSegment[] {
  if (!input) return [];

  const segments: MathSegment[] = [];
  const pushText = (chunk: string) => {
    if (!chunk) return;
    const last = segments[segments.length - 1];
    if (last && last.kind === 'text') {
      last.content += chunk;
    } else {
      segments.push({ kind: 'text', content: chunk });
    }
  };

  let i = 0;
  while (i < input.length) {
    if (input[i] === '\\' && input[i + 1] === '$') {
      pushText('$');
      i += 2;
      continue;
    }

    if (input[i] === '$' && input[i + 1] === '$') {
      const closeIdx = findClosingDoubleDollar(input, i + 2);
      if (closeIdx !== -1 && closeIdx > i + 2) {
        segments.push({
          kind: 'display',
          content: input.slice(i + 2, closeIdx),
        });
        i = closeIdx + 2;
        continue;
      }
      pushText('$$');
      i += 2;
      continue;
    }

    if (input[i] === '$') {
      const closeIdx = findClosingSingleDollar(input, i + 1);
      if (closeIdx !== -1 && closeIdx > i + 1) {
        segments.push({
          kind: 'inline',
          content: input.slice(i + 1, closeIdx),
        });
        i = closeIdx + 1;
        continue;
      }
      pushText('$');
      i += 1;
      continue;
    }

    let next = i + 1;
    while (
      next < input.length &&
      input[next] !== '$' &&
      !(input[next] === '\\' && input[next + 1] === '$')
    ) {
      next += 1;
    }
    pushText(input.slice(i, next));
    i = next;
  }

  return segments;
}

/**
 * Renders a LaTeX expression to HTML via KaTeX without ever throwing.
 * Falls back to HTML-escaped plain text on unexpected errors.
 */
export function renderMathSafe(latex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return escapeHtml(latex);
  }
}
