# Trợ Giảng AI — Phase 1 (Nền tảng + Giải đề PDF → PDF lời giải) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy Phase 1 of Trợ Giảng AI: a clean Vietnamese web app protected by a shared access code where two teaching assistants can upload an exam PDF or up to 10 phone photos, stream step-by-step Gemini solutions with weak-student teaching tips, edit them inline, and export a clean A4 solution PDF.

**Architecture:** Next.js App Router (TypeScript + Tailwind CSS) deployed on Vercel Hobby. All Gemini API calls run server-side behind an `ACCESS_CODE` httpOnly cookie gate and stream NDJSON events (`question`, `formula`, `done`, `error`) so long exams never hit response buffering limits. Client-side KaTeX renders math cleanly and `@media print` produces A4 PDFs with original exam pages prepended via `pdfjs-dist` (browser-side) followed by color-coded solutions and a formula cheat sheet.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Tailwind CSS v4, `@google/genai`, `zod`, `katex`, `pdfjs-dist`, `lucide-react`, `vitest`.

**Spec:** [docs/superpowers/specs/2026-12-09-trogiang-web-design.md](../specs/2026-12-09-trogiang-web-design.md)

## Global Constraints

- Hosting target: Vercel Hobby (free tier); API request body ≤ 4 MB, route `maxDuration = 300`, no Chrome/FFmpeg on server.
- AI provider: Gemini API free tier via `@google/genai` on server only — `GEMINI_API_KEY` must never reach the client bundle.
- Models configurable via env vars: `GEMINI_MODEL_FAST` (default `gemini-3.1-flash-lite`) and `GEMINI_MODEL_ALT` (default `gemini-4-hydrogen`).
- Access control: no user accounts; single shared `ACCESS_CODE` env var exchanged for an `httpOnly` signed cookie checked on every `/api/*` route.
- Pedagogical integrity: never generate pseudoscience (VAK/learning styles, Dale's Pyramid, left/right-brain claims); display "Bản nháp AI — kiểm tra lại trước khi phát cho học sinh" on all AI output; show privacy reminder not to upload student PII.
- Visual design: Vietnamese UI, `Be Vietnam Pro` font, neutral slate/zinc palette with one teal accent, no garish gradients, no emoji icons (use `lucide-react`), light/dark system theme, `prefers-reduced-motion`, ≥ 4.5:1 text contrast, desktop + mobile responsive.
- Scope boundary: Phase 1 builds the shared shell + Tool 5.1 (Giải đề PDF → PDF lời giải) + local history. Tools 5.2–5.5 appear in the navigation as upcoming ("Đợt 2" / "Đợt 3") so the app feels cohesive without dead forms.

## Review Focus

1. **Malformed or unclosed LaTeX from Gemini** (e.g. stray `$` or invalid `\frac{1}`): KaTeX renderer must fall back to plain text per-segment instead of crashing the page or blanking out a question.
2. **Gemini free-tier 429 rate-limit mid-request or on start**: `/api/solve` must return a structured `RATE_LIMITED` error event with a clear Vietnamese message suggesting waiting a few seconds or switching models, never an unhandled 500 stack trace.
3. **Oversized PDF (> 4 MB) or > 10 phone photos**: client must block before upload with a clear Vietnamese error, AND server must enforce the same limits (413 / 400) for direct callers.
4. **Missing `ACCESS_CODE` env var on server**: auth helper must fail closed (reject all requests) rather than silently granting open access.
5. **Truncated or invalid JSON in Gemini stream**: NDJSON parser must ignore blank lines, surface a clean partial-result warning if the stream ends early, and still let the user edit/export already-received questions.

---

## File Structure

- `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `.env.example`, `.gitignore` — project config & test runner
- `src/app/layout.tsx`, `src/app/globals.css` — `Be Vietnam Pro` font, slate/teal design tokens, dark/light theme, `@media print` A4 sheet styles
- `src/components/app-shell.tsx` — responsive sidebar (5 tools + history list) & mobile header
- `src/app/page.tsx` — home dashboard with 5 tool cards (Tool 1 live, Tools 2–5 badged Đợt 2/3)
- `src/lib/auth.ts` — HMAC-SHA256 cookie signing/verification & `requireAccess` guard
- `src/app/api/auth/route.ts` — `GET` / `POST` / `DELETE` access-code endpoints
- `src/components/access-gate.tsx` — shared access-code unlock screen
- `src/lib/exam-schema.ts` — Zod schemas for solved exam, questions, formula sheet, and NDJSON stream events
- `src/lib/prompts/exam-solver.ts` — Vietnamese pedagogical system prompt + user prompt builder
- `src/lib/gemini.ts` — `@google/genai` client factory, model resolution, 429 error classification
- `src/app/api/solve/route.ts` — streaming NDJSON endpoint (`maxDuration = 300`)
- `src/lib/client-files.ts` — client validation, canvas image compression (≤ 1600 px), `pdfjs-dist` page thumbnail/print rendering
- `src/lib/history.ts` — local history persistence (`localStorage` with safe quota eviction)
- `src/lib/math-segments.ts` — pure parser splitting text into plain / inline LaTeX / display LaTeX segments
- `src/components/math-text.tsx` — safe KaTeX renderer using `math-segments.ts`
- `src/components/exam-uploader.tsx` — PDF/multi-photo dropzone, options form, privacy reminder
- `src/components/solution-viewer.tsx` — streaming question cards, inline editor, formula cheat sheet
- `src/components/printable-solution.tsx` — A4 print layout (original exam pages + color-coded solutions + cheat sheet)
- `src/app/giai-de/page.tsx` — 2-column Exam Solver workspace
- `tests/auth.test.ts`, `tests/exam-schema.test.ts`, `tests/solve-route.test.ts`, `tests/client-files.test.ts`, `tests/history.test.ts`, `tests/math-segments.test.ts`

---

### Task 1: Project Scaffold, Git Repo, Design Tokens & App Shell

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `.env.example`, `.gitignore`
- Create: `src/app/layout.tsx`, `src/app/globals.css`, `src/components/app-shell.tsx`, `src/app/page.tsx`

**Interfaces:**
- Produces:
  - `AppShell({ children, activeTool }: { children: React.ReactNode; activeTool: 'home' | 'giai-de' })` in `src/components/app-shell.tsx`
  - Print utility classes `.print-only`, `.no-print`, `.print-page-break` in `src/app/globals.css`

- [ ] **Step 1: Initialize git repo and scaffold Next.js + dependencies**

Run in `c:\Users\Duy Thang\Documents\project\trogiang`:
- `git init` (preserve existing `docs/` and `De_Cuoi_HK1_Toan11_LoiGiai_DeHieu.pdf`; ignore `.env.local`, `node_modules`, `.next`)
- Create `package.json` with Next.js 15, React 19, TypeScript, Tailwind CSS v4, `@google/genai`, `zod`, `katex`, `@types/katex`, `pdfjs-dist`, `lucide-react`, `vitest`
- Run `npm install`

- [ ] **Step 2: Configure `next.config.ts`, `tsconfig.json`, `vitest.config.ts`, and `.env.example`**

- `.env.example` pins exact variable names: `GEMINI_API_KEY=`, `ACCESS_CODE=`, `GEMINI_MODEL_FAST=gemini-3.1-flash-lite`, `GEMINI_MODEL_ALT=gemini-4-hydrogen`.
- `vitest.config.ts` maps `@/*` alias to `src/*` and runs in `node` environment.

- [ ] **Step 3: Create `src/app/layout.tsx` and `src/app/globals.css`**

- Load `Be_Vietnam_Pro` (`subsets: ['latin', 'vietnamese']`, weights `400, 500, 600, 700`) and import `katex/dist/katex.min.css`.
- Define semantic tokens for light/dark system theme (slate/zinc surfaces, teal-600/teal-500 accent, red-600 answer highlight, blue-700 solution ink, emerald-50/teal-700 teaching-tip callout), `prefers-reduced-motion`, and `@media print` A4 page rules (`@page { size: A4; margin: 14mm; }`, `.no-print`, `.print-only`, `.print-page-break`).

- [ ] **Step 4: Implement `AppShell` (`src/components/app-shell.tsx`) and Home page (`src/app/page.tsx`)**

- `AppShell`: clean left sidebar (collapsible on mobile) with links to:
  1. **Giải đề PDF** (`/giai-de`) — active
  2. **Video giảng bài** — disabled badge `Đợt 3`
  3. **Gợi ý từng bước** — disabled badge `Đợt 2`
  4. **Phiếu luyện tập** — disabled badge `Đợt 2`
  5. **Phân tích lỗi HS** — disabled badge `Đợt 2`
- Home page: concise Vietnamese hero + 5 tool cards matching the spec layout, using `lucide-react` icons (no emoji).

- [ ] **Step 5: Verify build compiles**

Run: `npm run build`
Expected: PASS with exit code 0 and static routes `/` and `/_not-found` built cleanly.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json tsconfig.json next.config.ts vitest.config.ts .env.example .gitignore src/app/layout.tsx src/app/globals.css src/components/app-shell.tsx src/app/page.tsx docs/
git commit -m "feat: scaffold Next.js app shell, design tokens, and print styles"
```

---

### Task 2: Access Code Gate (`ACCESS_CODE` + httpOnly Cookie)

**Files:**
- Create: `src/lib/auth.ts`
- Create: `src/app/api/auth/route.ts`
- Create: `src/components/access-gate.tsx`
- Modify: `src/app/layout.tsx` (wrap children with `AccessGate`)
- Test: `tests/auth.test.ts`

**Interfaces:**
- Produces:
  - `ACCESS_COOKIE_NAME = 'tg_access'`
  - `createAccessToken(secret: string): string`
  - `verifyAccessToken(token: string | undefined, secret: string | undefined): boolean`
  - `isAccessCodeValid(input: string, expected: string | undefined): boolean`
  - `requireAccess(req: Request): Response | null` (returns `401` JSON Response when unauthorized, `503` when `ACCESS_CODE` is unset, or `null` when authorized)

- [ ] **Step 1: Write the failing tests in `tests/auth.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { createAccessToken, verifyAccessToken, isAccessCodeValid, requireAccess } from '@/lib/auth';

describe('auth', () => {
  it('accepts exact access code and rejects wrong or missing secret', () => {
    expect(isAccessCodeValid('lop11-2026', 'lop11-2026')).toBe(true);
    expect(isAccessCodeValid('wrong', 'lop11-2026')).toBe(false);
    expect(isAccessCodeValid('', undefined)).toBe(false);
    expect(isAccessCodeValid('anything', '')).toBe(false);
  });

  it('verifies valid HMAC token and rejects tampered or missing token', () => {
    const token = createAccessToken('lop11-2026');
    expect(verifyAccessToken(token, 'lop11-2026')).toBe(true);
    expect(verifyAccessToken(token + 'x', 'lop11-2026')).toBe(false);
    expect(verifyAccessToken(token, 'other-secret')).toBe(false);
    expect(verifyAccessToken(undefined, 'lop11-2026')).toBe(false);
  });

  it('requireAccess fails closed when ACCESS_CODE is unset (Review Focus #4)', () => {
    const prev = process.env.ACCESS_CODE;
    delete process.env.ACCESS_CODE;
    const res = requireAccess(new Request('http://localhost/api/solve'));
    expect(res?.status).toBe(503);
    if (prev !== undefined) process.env.ACCESS_CODE = prev;
  });

  it('requireAccess returns 401 without valid cookie and null with valid cookie', () => {
    process.env.ACCESS_CODE = 'test-secret';
    const unauth = requireAccess(new Request('http://localhost/api/solve'));
    expect(unauth?.status).toBe(401);

    const token = createAccessToken('test-secret');
    const auth = requireAccess(
      new Request('http://localhost/api/solve', { headers: { cookie: `tg_access=${token}` } })
    );
    expect(auth).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/auth.test.ts`
Expected: FAIL with module `@/lib/auth` not found.

- [ ] **Step 3: Implement `src/lib/auth.ts`**

Use Node `crypto.createHmac('sha256', secret)` with fixed payload `'trogiang-access-v1'` and `crypto.timingSafeEqual` on equal-length buffers. Parse `tg_access` from `req.headers.get('cookie')`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/auth.test.ts`
Expected: PASS (4/4 tests).

- [ ] **Step 5: Implement `src/app/api/auth/route.ts` and `src/components/access-gate.tsx`**

- `GET /api/auth`: returns `{ unlocked: boolean, configured: boolean }`.
- `POST /api/auth`: validates `{ code }`, sets `tg_access` cookie (`httpOnly: true`, `sameSite: 'lax'`, `path: '/'`, `maxAge: 60 * 60 * 24 * 30`, `secure: process.env.NODE_ENV === 'production'`), returns `200 { unlocked: true }` or `401 { error: 'Mã truy cập không đúng.' }`.
- `DELETE /api/auth`: clears cookie.
- `AccessGate`: checks `GET /api/auth` on mount; if locked, shows a calm centered Vietnamese card asking for the shared access code; once unlocked, renders `{children}`. Wire into `src/app/layout.tsx`.

- [ ] **Step 6: Verify tests and build**

Run: `npx vitest run tests/auth.test.ts && npm run build`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/auth.ts src/app/api/auth/route.ts src/components/access-gate.tsx src/app/layout.tsx tests/auth.test.ts
git commit -m "feat: add shared ACCESS_CODE gate with signed httpOnly cookie"
```

---

### Task 3: Exam Solution Schema, Pedagogical Prompt & Gemini Client

**Files:**
- Create: `src/lib/exam-schema.ts`
- Create: `src/lib/prompts/exam-solver.ts`
- Create: `src/lib/gemini.ts`
- Test: `tests/exam-schema.test.ts`

**Interfaces:**
- Produces:
  - Types & schemas in `src/lib/exam-schema.ts`:
    - `QuestionType = 'mcq' | 'true_false' | 'short_answer' | 'essay'`
    - `QuestionSolutionSchema` / `QuestionSolution`: `{ number: string, section?: string, type: QuestionType, summary: string, answer: string, steps: string[], teachingTip: string, commonMistake?: string, casioTip?: string }`
    - `FormulaItemSchema` / `FormulaItem`: `{ title: string, content: string, appliesTo?: string }`
    - `StreamEventSchema` / `StreamEvent`: discriminated union on `event`:
      - `{ event: 'meta', title: string, totalEstimated?: number }`
      - `{ event: 'question', data: QuestionSolution }`
      - `{ event: 'formula', data: FormulaItem }`
      - `{ event: 'done', partial?: boolean }`
      - `{ event: 'error', code: 'RATE_LIMITED' | 'INVALID_OUTPUT' | 'SERVER_ERROR', message: string }`
    - `parseNdjsonLines(buffer: string): { events: StreamEvent[]; remainder: string; invalidLines: number }`
  - `buildExamSolverPrompt(opts: SolveOptions): { systemInstruction: string; userPrompt: string }` in `src/lib/prompts/exam-solver.ts`
  - `resolveModelName(choice: 'fast' | 'alt'): string`, `classifyGeminiError(err: unknown): { code: 'RATE_LIMITED' | 'SERVER_ERROR'; message: string }`, `getGeminiClient()` in `src/lib/gemini.ts`

- [ ] **Step 1: Write the failing tests in `tests/exam-schema.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { parseNdjsonLines, QuestionSolutionSchema } from '@/lib/exam-schema';
import { buildExamSolverPrompt } from '@/lib/prompts/exam-solver';
import { resolveModelName, classifyGeminiError } from '@/lib/gemini';

describe('exam-schema & gemini helpers', () => {
  it('validates all 4 question types', () => {
    for (const type of ['mcq', 'true_false', 'short_answer', 'essay'] as const) {
      const parsed = QuestionSolutionSchema.safeParse({
        number: 'Câu 1',
        type,
        summary: 'Tính giới hạn',
        answer: 'A',
        steps: ['Bước 1: thay số'],
        teachingTip: 'Mẹo nhớ nhanh',
      });
      expect(parsed.success).toBe(true);
    }
  });

  it('parses complete NDJSON lines, keeps incomplete tail, and counts invalid lines (Review Focus #5)', () => {
    const line1 = JSON.stringify({ event: 'meta', title: 'Đề Toán 11' });
    const badLine = '{not valid json';
    const partialTail = '{"event":"question","data":{"number":"Câu 1"';
    const res = parseNdjsonLines(`${line1}\n\n${badLine}\n${partialTail}`);
    expect(res.events).toHaveLength(1);
    expect(res.events[0].event).toBe('meta');
    expect(res.invalidLines).toBe(1);
    expect(res.remainder).toBe(partialTail);
  });

  it('resolves default and overridden model env vars', () => {
    delete process.env.GEMINI_MODEL_FAST;
    delete process.env.GEMINI_MODEL_ALT;
    expect(resolveModelName('fast')).toBe('gemini-3.1-flash-lite');
    expect(resolveModelName('alt')).toBe('gemini-4-hydrogen');
  });

  it('classifies 429 rate-limit errors clearly (Review Focus #2)', () => {
    const r = classifyGeminiError({ status: 429, message: 'RESOURCE_EXHAUSTED' });
    expect(r.code).toBe('RATE_LIMITED');
    expect(r.message).toContain('giới hạn');
  });

  it('prompt enforces pedagogical integrity and NDJSON output format', () => {
    const { systemInstruction } = buildExamSolverPrompt({
      grade: '11',
      studentLevel: 'very_weak',
      detailLevel: 'detailed',
      includeFormulaSheet: true,
    });
    expect(systemInstruction).toContain('NDJSON');
    expect(systemInstruction).toContain('VAK');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/exam-schema.test.ts`
Expected: FAIL with modules not found.

- [ ] **Step 3: Implement `src/lib/exam-schema.ts`, `src/lib/prompts/exam-solver.ts`, and `src/lib/gemini.ts`**

- `exam-schema.ts`: Zod schemas + `parseNdjsonLines` (strips optional markdown code fences like ```` ```json ```` if Gemini emits them, splits on `\n`, keeps trailing incomplete line as `remainder`).
- `exam-solver.ts`: Vietnamese pedagogical system prompt incorporating concrete-to-abstract scaffolding, low cognitive load, error-anticipation, Casio tips, explicit instruction steps, and strict prohibition of VAK/Learning Styles/Dale's Pyramid. Instructs Gemini to output **one JSON object per line (NDJSON)** matching `StreamEventSchema` (first `meta`, then each `question` in order, then `formula` items if requested, then `done`).
- `gemini.ts`: `GoogleGenAI` from `@google/genai`, `resolveModelName`, `classifyGeminiError` (detects HTTP 429 / `RESOURCE_EXHAUSTED` / `quota`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/exam-schema.test.ts`
Expected: PASS (5/5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/exam-schema.ts src/lib/prompts/exam-solver.ts src/lib/gemini.ts tests/exam-schema.test.ts
git commit -m "feat: add exam solution NDJSON schema, pedagogical prompt, and Gemini helper"
```

---

### Task 4: Streaming Solve API Route (`POST /api/solve`)

**Files:**
- Create: `src/app/api/solve/route.ts`
- Test: `tests/solve-route.test.ts`

**Interfaces:**
- Consumes: `requireAccess` (`src/lib/auth.ts`), `parseNdjsonLines` (`src/lib/exam-schema.ts`), `buildExamSolverPrompt` (`src/lib/prompts/exam-solver.ts`), `getGeminiClient`, `resolveModelName`, `classifyGeminiError` (`src/lib/gemini.ts`)
- Produces:
  - `POST /api/solve`: accepts JSON `{ files: Array<{ name: string; mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp'; dataBase64: string }>, options: SolveOptions, modelChoice: 'fast' | 'alt' }`
  - Returns `application/x-ndjson` stream of `StreamEvent` lines
  - Exports `validateSolveRequest(body: unknown)` for unit testing

- [ ] **Step 1: Write the failing tests in `tests/solve-route.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { POST, validateSolveRequest } from '@/app/api/solve/route';
import { createAccessToken } from '@/lib/auth';

describe('POST /api/solve', () => {
  it('returns 401 when unauthenticated', async () => {
    process.env.ACCESS_CODE = 'secret';
    const res = await POST(new Request('http://localhost/api/solve', { method: 'POST', body: '{}' }));
    expect(res.status).toBe(401);
  });

  it('rejects > 10 images and unsupported mime types (Review Focus #3)', () => {
    const elevenImages = Array.from({ length: 11 }, (_, i) => ({
      name: `${i}.jpg`,
      mimeType: 'image/jpeg',
      dataBase64: 'AAAA',
    }));
    const r1 = validateSolveRequest({ files: elevenImages, options: { grade: '11', studentLevel: 'very_weak', detailLevel: 'detailed', includeFormulaSheet: true }, modelChoice: 'fast' });
    expect(r1.ok).toBe(false);

    const r2 = validateSolveRequest({ files: [{ name: 'a.txt', mimeType: 'text/plain', dataBase64: 'AAAA' }], options: { grade: '11', studentLevel: 'very_weak', detailLevel: 'detailed', includeFormulaSheet: true }, modelChoice: 'fast' });
    expect(r2.ok).toBe(false);
  });

  it('rejects payloads whose decoded bytes exceed 4 MB (Review Focus #3)', async () => {
    process.env.ACCESS_CODE = 'secret';
    const token = createAccessToken('secret');
    const bigBase64 = 'A'.repeat(5_600_000); // ~4.2 MB decoded
    const req = new Request('http://localhost/api/solve', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `tg_access=${token}` },
      body: JSON.stringify({
        files: [{ name: 'big.pdf', mimeType: 'application/pdf', dataBase64: bigBase64 }],
        options: { grade: '11', studentLevel: 'very_weak', detailLevel: 'detailed', includeFormulaSheet: true },
        modelChoice: 'fast',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(413);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/solve-route.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/app/api/solve/route.ts`**

- Export `maxDuration = 300`.
- Enforce `requireAccess(req)` first.
- Enforce total decoded payload ≤ 4 MB (return `413` with Vietnamese guidance to compress PDF) and max 10 images / 1 PDF with allowed MIME types (`400`).
- Stream from `ai.models.generateContentStream({ model, contents: [...inlineDataParts, userPrompt], config: { systemInstruction, temperature: 0.2 } })`.
- Pipe text chunks through `parseNdjsonLines`, emit each validated `StreamEvent` as a line, and emit `{ event: 'done', partial }` on close or `{ event: 'error', code, message }` on catch (including 429).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/solve-route.test.ts`
Expected: PASS (3/3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/app/api/solve/route.ts tests/solve-route.test.ts
git commit -m "feat: add streaming /api/solve route with auth, size limits, and NDJSON output"
```

---

### Task 5: Client File Validation, Image Compression, PDF Page Rendering & Local History

**Files:**
- Create: `src/lib/client-files.ts`
- Create: `src/lib/history.ts`
- Test: `tests/client-files.test.ts`
- Test: `tests/history.test.ts`

**Interfaces:**
- Produces:
  - `MAX_PDF_BYTES = 4 * 1024 * 1024`, `MAX_IMAGE_COUNT = 10`
  - `validateSelectedFiles(files: Array<{ name: string; type: string; size: number }>): { ok: true; kind: 'pdf' | 'images' } | { ok: false; error: string }`
  - `prepareFilesForUpload(files: File[]): Promise<{ uploadFiles: UploadFile[]; previewImages: string[] }>` (compresses images to longest edge 1600 px JPEG 0.82; renders PDF pages to data URLs via `pdfjs-dist` for print prepending)
  - `SavedExam = { id: string; createdAt: string; title: string; grade: string; studentLevel: string; questions: QuestionSolution[]; formulas: FormulaItem[] }`
  - `loadHistory(storage?: Storage): SavedExam[]`, `saveExamToHistory(exam: SavedExam, storage?: Storage): SavedExam[]`, `deleteExamFromHistory(id: string, storage?: Storage): SavedExam[]`

- [ ] **Step 1: Write the failing tests in `tests/client-files.test.ts` and `tests/history.test.ts`**

- `tests/client-files.test.ts`: tests `validateSelectedFiles` for valid single PDF, PDF > 4 MB rejected with Vietnamese message, mixing PDF + images rejected, 10 images accepted, 11 images rejected, unsupported type rejected.
- `tests/history.test.ts`: uses an in-memory mock `Storage` to test save (newest first), update by `id`, delete by `id`, max 20 items cap, and graceful eviction on `QuotaExceededError`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/client-files.test.ts tests/history.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/lib/client-files.ts` and `src/lib/history.ts`**

- `client-files.ts`: pure `validateSelectedFiles` + browser-only `compressImageFile` (canvas resize to max 1600 px) + `renderPdfPagesToImages` (`pdfjs-dist` loaded dynamically so SSR never breaks).
- `history.ts`: `localStorage` key `'trogiang_history_v1'`, capped at 20 exams, never stores raw base64 PDFs/images (keeps storage tiny).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/client-files.test.ts tests/history.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/client-files.ts src/lib/history.ts tests/client-files.test.ts tests/history.test.ts
git commit -m "feat: add client file validation, image compression, and local history"
```

---

### Task 6: Safe Math Renderer, Exam Solver Workspace UI & Printable A4 PDF Export

**Files:**
- Create: `src/lib/math-segments.ts`
- Create: `src/components/math-text.tsx`
- Create: `src/components/exam-uploader.tsx`
- Create: `src/components/solution-viewer.tsx`
- Create: `src/components/printable-solution.tsx`
- Create: `src/app/giai-de/page.tsx`
- Test: `tests/math-segments.test.ts`

**Interfaces:**
- Consumes: `AppShell` (`src/components/app-shell.tsx`), `StreamEvent` / `QuestionSolution` / `FormulaItem` (`src/lib/exam-schema.ts`), `prepareFilesForUpload` / `validateSelectedFiles` (`src/lib/client-files.ts`), `loadHistory` / `saveExamToHistory` / `deleteExamFromHistory` (`src/lib/history.ts`)
- Produces:
  - `splitMathSegments(input: string): Array<{ kind: 'text' | 'inline' | 'display'; content: string }>` in `src/lib/math-segments.ts`
  - `renderMathSafe(latex: string, displayMode: boolean): string` (wraps `katex.renderToString(..., { throwOnError: false })`, never throws)
  - Working `/giai-de` route

- [ ] **Step 1: Write the failing tests in `tests/math-segments.test.ts`**

```ts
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

  it('renderMathSafe never throws on broken LaTeX', () => {
    const html = renderMathSafe('\\frac{1}{', false);
    expect(typeof html).toBe('string');
    expect(html.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/math-segments.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/lib/math-segments.ts` and `src/components/math-text.tsx`**

- `splitMathSegments`: scans `$$...$$` first, then `$...$` (ignoring escaped `\$` and unclosed delimiters).
- `renderMathSafe`: calls `katex.renderToString(latex, { displayMode, throwOnError: false, strict: false })` inside a `try/catch` that returns escaped plain text on any unexpected error.
- `MathText`: maps segments cleanly into React spans/divs.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/math-segments.test.ts`
Expected: PASS (3/3 tests).

- [ ] **Step 5: Implement `ExamUploader`, `SolutionViewer`, `PrintableSolution`, and `src/app/giai-de/page.tsx`**

- `ExamUploader`: drag-and-drop zone (PDF ≤ 4 MB or ≤ 10 images), privacy reminder banner ("Không tải đề/ảnh có chứa tên, lớp hoặc thông tin cá nhân của học sinh"), dropdowns for Lớp (`10`, `11`, `12`, `THCS`), Mức độ HS (`Rất yếu`, `Trung bình`, `Khá`), Mức chi tiết (`Ngắn gọn`, `Chi tiết từng bước`), checkbox `Kèm tờ tóm tắt công thức`, model toggle (`Nhanh — gemini-3.1-flash-lite` / `Thay thế — gemini-4-hydrogen`).
- `SolutionViewer`:
  - Permanent soft banner: "Bản nháp AI — vui lòng kiểm tra lại trước khi phát cho học sinh."
  - Streams questions progressively with smooth skeleton placeholders while loading.
  - Each question card: red answer pill, blue step-by-step solution (rendered via `MathText`), soft-teal "Mẹo giảng HS yếu" box, optional Casio tip & common mistake, plus an **Sửa** button toggling inline textareas so the TA can fix any mistake before printing.
  - Action bar: **Xuất PDF (In A4)** (triggers `window.print()` + shows 1-line hint "Trong hộp thoại in, chọn Lưu dưới dạng PDF / Save as PDF"), **Lưu vào lịch sử**.
- `PrintableSolution` (`.print-only`): clean A4 layout with:
  1. Header ("ĐÁP ÁN & HƯỚNG DẪN GIẢNG — TRỢ GIẢNG AI")
  2. Original exam pages (`previewImages`, scaled cleanly to fit A4 pages) so figures, tables, and graphs from the original exam are preserved
  3. Page break → Color-coded solutions (red answer, blue steps, teal teaching tip box) with `break-inside: avoid` per question card
  4. Optional page break → Formula & Casio cheat sheet
- `src/app/giai-de/page.tsx`: 2-column responsive workspace (left: `ExamUploader` + history drawer; right: `SolutionViewer`) + hidden `PrintableSolution` for print.

- [ ] **Step 6: Run full test suite and production build**

Run: `npx vitest run && npm run build`
Expected: All unit tests PASS and `next build` succeeds with zero TypeScript or lint errors.

- [ ] **Step 7: Commit**

```bash
git add src/lib/math-segments.ts src/components/math-text.tsx src/components/exam-uploader.tsx src/components/solution-viewer.tsx src/components/printable-solution.tsx src/app/giai-de/page.tsx tests/math-segments.test.ts
git commit -m "feat: add exam solver workspace, safe KaTeX renderer, and printable A4 PDF export"
```
