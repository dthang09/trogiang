# Trợ Giảng AI — Phase 2 (Gợi ý từng bước, Phiếu luyện tập, Phân tích lỗi HS) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (chosen by user) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the three Phase 2 educator tools to Trợ Giảng AI — Progressive Hint Ladder (`/goi-y`), Faded Practice Worksheet with A4 PDF export (`/luyen-tap`), and Student Error Analysis with mandatory PII confirmation (`/phan-tich-loi`) — reusing Phase 1's auth, Gemini client, safe KaTeX renderer, and print layout.

**Architecture:** Three focused Next.js App Router API routes (`/api/hints`, `/api/practice`, `/api/analyze-errors`) share a single server-side Gemini JSON runner (`src/lib/gemini-json.ts`) and reuse `requireAccess`, `classifyGeminiError`, `resolveModelName`, and the 3 MB decoded upload limit from Phase 1. On the client, all three pages share one compact `ProblemInput` component (`src/components/problem-input.tsx`) and render math with `MathText`.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Tailwind CSS v4, `@google/genai`, `zod`, `katex`, `lucide-react`, `vitest`.

**Spec:** [docs/superpowers/specs/2026-12-09-trogiang-web-design.md](../specs/2026-12-09-trogiang-web-design.md) (§5.3, §5.4, §5.5, §6, §7, §8)

## Global Constraints

- Reuse Phase 1 infrastructure: `requireAccess` (fail-closed `503`/`401`), `GEMINI_API_KEY` server-only, `GEMINI_MODEL_FAST` (`gemini-3.1-flash-lite`) / `GEMINI_MODEL_ALT` (`gemini-4-hydrogen`), decoded upload limit ≤ **3 MB** (`3 * 1024 * 1024`) to stay under Vercel Hobby's 4.5 MB JSON body cap, `maxDuration = 300`.
- Pedagogical integrity: ban pseudoscience (VAK/Learning Styles, Dale's Pyramid, left/right-brain claims); permanent `"Bản nháp AI — vui lòng kiểm tra lại trước khi phát cho học sinh."` banner on all AI output.
- Privacy (Gemini free tier): Tool 5.5 (`/phan-tich-loi` + `/api/analyze-errors`) MUST require explicit confirmation (`privacyConfirmed: true`) that student name, class, school, and PII have been redacted, enforced on BOTH client UI and server route (`400` if false).
- Visual design: Vietnamese UI, `Be Vietnam Pro`, neutral slate/zinc + teal accent, `lucide-react` icons only (no emoji), light/dark system theme, `prefers-reduced-motion`, ≥ 4.5:1 contrast.
- Scope boundary: Unlock `/goi-y`, `/luyen-tap`, and `/phan-tich-loi` in `AppShell` and home page (`src/app/page.tsx`); keep Video (`/video`) badged `Đợt 3`.

## Review Focus

1. **Gemini returning `null` for optional fields or wrapping JSON in markdown fences**: `parseGeminiJson` must strip ```` ```json ... ``` ```` fences and all optional Zod fields must use `.nullish().transform((v) => v ?? undefined)` so valid responses are never rejected.
2. **Direct API call to `/api/analyze-errors` without `privacyConfirmed: true` or without images**: server must reject with `400` even if someone bypasses the UI checkbox.
3. **Empty input (neither text nor files) or > 3 MB upload on Phase 2 routes**: client and server must both reject with clear Vietnamese messages (`400` / `413`).
4. **429 rate-limit from Gemini free tier**: all 3 Phase 2 routes must return HTTP `429` with `{ code: 'RATE_LIMITED', error: ... }` and UI must offer a one-click model switch.
5. **Print separation on `/luyen-tap`**: Student Worksheet (`Phiếu luyện tập`) must NOT leak answers onto student pages; answers start cleanly after `.print-page-break`.

---

## File Structure

- `src/lib/phase2-schemas.ts` — Zod schemas (`HintLadderSchema`, `PracticeSheetSchema`, `ErrorAnalysisSchema`), request validation (`validateToolInput`), and `parseGeminiJson<T>`
- `src/lib/prompts/phase2-tools.ts` — Vietnamese pedagogical prompts for 5.3, 5.4, 5.5
- `src/lib/gemini-json.ts` — shared server helper calling Gemini `generateContent` with `abortSignal`, `parseGeminiJson`, and `classifyGeminiError`
- `src/components/problem-input.tsx` — shared input card (paste text + drag-drop/pick PDF or photos ≤ 3 MB, grade, student level, model choice, optional privacy checkbox)
- `src/app/api/hints/route.ts` + `src/app/goi-y/page.tsx` — Tool 5.3 (Progressive Hint Ladder)
- `src/app/api/practice/route.ts` + `src/components/printable-practice.tsx` + `src/app/luyen-tap/page.tsx` — Tool 5.4 (Faded Practice Worksheet + A4 PDF)
- `src/app/api/analyze-errors/route.ts` + `src/app/phan-tich-loi/page.tsx` — Tool 5.5 (Student Error Analysis)
- Modify: `src/components/app-shell.tsx` (`activeTool` union extended to `'home' | 'giai-de' | 'goi-y' | 'luyen-tap' | 'phan-tich-loi'`, unlock 3 links) & `src/app/page.tsx` (unlock 3 cards)
- Tests: `tests/phase2-schemas.test.ts`, `tests/hints-route.test.ts`, `tests/practice-route.test.ts`, `tests/analyze-errors-route.test.ts`

---

### Task 1: Phase 2 Schemas, Pedagogical Prompts, Shared Gemini JSON Runner & `ProblemInput`

**Files:**
- Create: `src/lib/phase2-schemas.ts`
- Create: `src/lib/prompts/phase2-tools.ts`
- Create: `src/lib/gemini-json.ts`
- Create: `src/components/problem-input.tsx`
- Test: `tests/phase2-schemas.test.ts`

**Interfaces:**
- Consumes: `getGeminiClient`, `resolveModelName`, `classifyGeminiError`, `ModelChoice` (`@/lib/gemini`), `MAX_PDF_BYTES`, `validateSelectedFiles`, `prepareFilesForUpload`, `UploadFile` (`@/lib/client-files`), `ALLOWED_MIME_TYPES`, `MAX_TOTAL_BYTES` (`@/lib/solve-validation`)
- Produces:
  - `HintLadderSchema` / `HintLadder`: `{ problemSummary: string; hints: Array<{ level: number; title: string; hint: string; guidingQuestion?: string }>; finalSolution: { answer: string; steps: string[]; casioTip?: string } }`
  - `PracticeSheetSchema` / `PracticeSheet`: `{ title: string; topic: string; workedExample?: { problem: string; steps: string[]; note?: string }; fadedExample?: { problem: string; partialSteps: string[]; blankPrompt: string; answer: string }; problems: Array<{ number: string; difficulty: 'easy' | 'medium' | 'stretch'; problem: string; answer: string; shortSolution: string }> }`
  - `ErrorAnalysisSchema` / `ErrorAnalysis`: `{ studentWorkSummary: string; errors: Array<{ location: string; category: 'concept' | 'calculation' | 'misread' | 'foundation'; whatWentWrong: string; howToExplain: string }>; strengths: string[]; remedialProblems: Array<{ problem: string; focus: string; answer: string }> }`
  - `parseGeminiJson<T>(rawText: string, schema: z.ZodType<T>): { ok: true; data: T } | { ok: false; error: string }`
  - `validateToolInput(body: unknown, opts?: { requireFiles?: boolean; requirePrivacy?: boolean }): { ok: true; data: ValidatedToolInput } | { ok: false; status: 400 | 413; error: string }`
  - `runGeminiJsonTool<T>(params: { modelChoice: ModelChoice; systemInstruction: string; userPrompt: string; files?: UploadFile[]; schema: z.ZodType<T>; signal?: AbortSignal }): Promise<{ ok: true; data: T } | { ok: false; status: 429 | 502 | 503; code: 'RATE_LIMITED' | 'INVALID_OUTPUT' | 'SERVER_ERROR'; error: string }>`
  - `ProblemInput` client component in `src/components/problem-input.tsx`

- [ ] **Step 1: Write failing tests in `tests/phase2-schemas.test.ts`**
  - `parseGeminiJson` strips ```` ```json ... ``` ```` fences, accepts `null` optional fields (Review Focus #1), and returns `{ ok: false }` on malformed JSON.
  - `validateToolInput` rejects empty input (no text & no files → `400`), rejects > 3 MB decoded files (`413`, Review Focus #3), rejects `requirePrivacy: true` when `privacyConfirmed !== true` (`400`, Review Focus #2), and accepts valid text-only or file-only requests.
  - All 3 prompts include anti-pseudoscience (`VAK`) rule and Vietnamese JSON output instructions.
- [ ] **Step 2: Run `npx vitest run tests/phase2-schemas.test.ts` (RED)**
- [ ] **Step 3: Implement `src/lib/phase2-schemas.ts`, `src/lib/prompts/phase2-tools.ts`, `src/lib/gemini-json.ts`, and `src/components/problem-input.tsx`**
- [ ] **Step 4: Run `npx vitest run && npm run build` (GREEN)**
- [ ] **Step 5: Commit `feat: add Phase 2 schemas, pedagogical prompts, Gemini JSON runner, and ProblemInput`**

---

### Task 2: Tool 5.3 — Gợi ý từng bước (`/api/hints` + `/goi-y`)

**Files:**
- Create: `src/app/api/hints/route.ts`
- Create: `src/app/goi-y/page.tsx`
- Test: `tests/hints-route.test.ts`

**Interfaces:**
- Consumes: `requireAccess` (`@/lib/auth`), `HintLadderSchema`, `validateToolInput` (`@/lib/phase2-schemas`), `buildHintLadderPrompt` (`@/lib/prompts/phase2-tools`), `runGeminiJsonTool` (`@/lib/gemini-json`), `AppShell`, `ProblemInput`, `MathText`
- Produces: `POST /api/hints` (`maxDuration = 300`, `dynamic = 'force-dynamic'`), `/goi-y` page

- [ ] **Step 1: Write failing tests in `tests/hints-route.test.ts`**
  - Returns `401` without auth cookie; `400` on empty input; `429` with `code: 'RATE_LIMITED'` when Gemini throws 429 (Review Focus #4); `200` with parsed `HintLadder` JSON on mocked Gemini success.
- [ ] **Step 2: Run `npx vitest run tests/hints-route.test.ts` (RED)**
- [ ] **Step 3: Implement `src/app/api/hints/route.ts` and `src/app/goi-y/page.tsx`**
  - Interactive progressive reveal UI: starts at Nấc 1 unlocked; buttons **"Mở nấc tiếp theo"**, **"Mở toàn bộ"**, **"Ẩn lại từ đầu"**; separate locked **"Xem lời giải hoàn chỉnh"** toggle; permanent AI draft banner; one-click model switch on 429.
- [ ] **Step 4: Run `npx vitest run && npm run build` (GREEN)**
- [ ] **Step 5: Commit `feat: add Tool 5.3 progressive hint ladder (/api/hints and /goi-y)`**

---

### Task 3: Tool 5.4 — Phiếu luyện tập tương tự (`/api/practice` + `/luyen-tap` + Printable A4)

**Files:**
- Create: `src/app/api/practice/route.ts`
- Create: `src/components/printable-practice.tsx`
- Create: `src/app/luyen-tap/page.tsx`
- Test: `tests/practice-route.test.ts`

**Interfaces:**
- Consumes: `requireAccess`, `PracticeSheetSchema`, `validateToolInput`, `buildPracticeSheetPrompt`, `runGeminiJsonTool`, `AppShell`, `ProblemInput`, `MathText`
- Produces: `POST /api/practice` (`maxDuration = 300`, `dynamic = 'force-dynamic'`), `PrintablePractice` (`.print-only` with Student Worksheet → `.print-page-break` → TA Answer Key, Review Focus #5), `/luyen-tap` page

- [ ] **Step 1: Write failing tests in `tests/practice-route.test.ts`**
  - Returns `401` unauthenticated; `400` on invalid `problemCount` (must be `3 | 5 | 8`) or empty input; `429` on Gemini rate-limit; `200` with `PracticeSheet` JSON on mocked success.
- [ ] **Step 2: Run `npx vitest run tests/practice-route.test.ts` (RED)**
- [ ] **Step 3: Implement `src/app/api/practice/route.ts`, `src/components/printable-practice.tsx`, and `src/app/luyen-tap/page.tsx`**
  - Controls for số câu (`3 / 5 / 8`) and checkbox `"Kèm bài mẫu + bài làm dở (fading)"`.
  - Screen tabs: **"Phiếu phát HS"** (no answers shown) & **"Đáp án trợ giảng"**, plus **"Xuất PDF A4"** (`window.print()`).
  - `PrintablePractice`: Student Worksheet with writing space (NO answers leaked) → `.print-page-break` → Answer Key page for TA.
- [ ] **Step 4: Run `npx vitest run && npm run build` (GREEN)**
- [ ] **Step 5: Commit `feat: add Tool 5.4 faded practice worksheet with A4 PDF export (/luyen-tap)`**

---

### Task 4: Tool 5.5 — Phân tích lỗi bài làm HS (`/api/analyze-errors` + `/phan-tich-loi`) & Unlock Navigation

**Files:**
- Create: `src/app/api/analyze-errors/route.ts`
- Create: `src/app/phan-tich-loi/page.tsx`
- Modify: `src/components/app-shell.tsx` (extend `activeTool` union, enable `/goi-y`, `/luyen-tap`, `/phan-tich-loi`)
- Modify: `src/app/page.tsx` (enable the 3 Phase 2 tool cards)
- Test: `tests/analyze-errors-route.test.ts`

**Interfaces:**
- Consumes: `requireAccess`, `ErrorAnalysisSchema`, `validateToolInput({ requireFiles: true, requirePrivacy: true })`, `buildErrorAnalysisPrompt`, `runGeminiJsonTool`, `AppShell`, `ProblemInput`, `MathText`
- Produces: `POST /api/analyze-errors` (`maxDuration = 300`, `dynamic = 'force-dynamic'`), `/phan-tich-loi` page, updated `AppShell` and home page

- [ ] **Step 1: Write failing tests in `tests/analyze-errors-route.test.ts`**
  - Returns `401` unauthenticated; `400` when `privacyConfirmed` is `false` or missing (Review Focus #2); `400` when `files` is empty; `413` when > 3 MB; `429` on Gemini rate-limit; `200` with `ErrorAnalysis` JSON on mocked success.
- [ ] **Step 2: Run `npx vitest run tests/analyze-errors-route.test.ts` (RED)**
- [ ] **Step 3: Implement `src/app/api/analyze-errors/route.ts`, `src/app/phan-tich-loi/page.tsx`, and unlock links in `src/components/app-shell.tsx` & `src/app/page.tsx`**
  - Mandatory privacy checkbox in `ProblemInput` (`requirePrivacy={true}`): submit button stays disabled until user checks *"Tôi đã che toàn bộ tên, lớp, trường và thông tin cá nhân của học sinh"*.
  - Right column shows: Điểm làm tốt (`strengths`), Danh sách lỗi phân loại màu (`Hiểu sai khái niệm` / `Tính toán` / `Đọc nhầm đề` / `Hổng kiến thức nền`) kèm *"Cách giải thích sửa lỗi cho HS yếu"*, và 2–3 câu luyện bù (có nút hiện/ẩn đáp án).
- [ ] **Step 4: Run `npx vitest run`, `npx tsc --noEmit`, and `npm run build` (GREEN)**
- [ ] **Step 5: Commit `feat: add Tool 5.5 student error analysis and unlock Phase 2 navigation`**
