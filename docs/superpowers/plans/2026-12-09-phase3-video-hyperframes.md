# Trợ Giảng AI — Phase 3 (Video giảng bài: Chế độ Nhanh + HyperFrames qua GitHub Actions) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (chosen by user) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Tool 5.2 (Video giảng bài `/video`) with two free modes — Quick browser slide player with Vietnamese Web Speech narration + `.webm` recording, and HyperFrames `.mp4` rendering via GitHub Actions + `edge-tts` (plus one-click HyperFrames `.zip` project export) — and unlock the final 5th tool in navigation.

**Architecture:** `POST /api/video/script` uses the shared `runGeminiJsonTool` to generate an editable 1–3 minute `VideoScript` (4–8 slides). The client `/video` workspace plays slides directly on an HTML5 `<canvas>` with `speechSynthesis` + `MediaRecorder` (`.webm`), generates a standalone HyperFrames project `.zip` locally via pure JS zip builder, or dispatches `.github/workflows/render-hyperframes.yml` via `POST /api/video/render` and polls `GET /api/video/render?jobId=...` until the rendered `.mp4` is published to the `renders` GitHub Release.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Tailwind CSS v4, `@google/genai`, `zod`, `katex`, `lucide-react`, `vitest`, HTML5 Canvas + `MediaRecorder` + Web Speech API, GitHub Actions (`ubuntu-latest`, Node 22, FFmpeg, `edge-tts`, `npx hyperframes`).

**Spec:** [docs/superpowers/specs/2026-12-09-trogiang-web-design.md](../specs/2026-12-09-trogiang-web-design.md) (§5.2, §6, §7, §8, §10)

## Global Constraints

- Free hosting only: Vercel Hobby (`maxDuration = 300`, ≤ 3 MB decoded uploads) + GitHub Actions (free tier; no server-side Chrome/FFmpeg on Vercel).
- Security: `requireAccess(req)` on every `/api/video/*` route; `GEMINI_API_KEY` and `GITHUB_TOKEN` stay strictly server-side.
- Video scope: **1 question ≈ 1–3 minutes** (4–8 slides) so Quick recording stays short and `workflow_dispatch` payload stays well under GitHub's 65 KB input limit (enforce ≤ 50 KB base64 script).
- Voiceover (0 Gemini quota): Quick mode uses browser Web Speech API (`vi-VN`); HyperFrames workflow uses `edge-tts` (`vi-VN-HoaiMyNeural` / `vi-VN-NamMinhNeural`) with graceful fallback to silent captioned video if `edge-tts` fails.
- Pedagogical integrity: anti-VAK/Dale prompt rules, `"Bản nháp AI — vui lòng kiểm tra lại trước khi phát cho học sinh."` banner, Vietnamese UI, `lucide-react` icons only.
- Scope boundary: Unlock `/video` in `AppShell` and `src/app/page.tsx` (all 5/5 tools live!). Update `.env.example` with `GITHUB_TOKEN` and `GITHUB_REPO`.

## Review Focus

1. **`workflow_dispatch` payload limit (~65 KB) & missing `GITHUB_TOKEN`/`GITHUB_REPO`**: `/api/video/render` must validate base64 script ≤ 50 KB (`400`) and fail cleanly with `503` + clear Vietnamese setup instructions when GitHub env vars are unset.
2. **Private vs Public GitHub repo downloads**: `GET /api/video/download?assetId=...` must proxy the `.mp4` asset through the server using `GITHUB_TOKEN` (behind `requireAccess`) so downloads work seamlessly even when the repo is private.
3. **HTML/XSS injection in generated HyperFrames `index.html`**: `buildHyperFramesHtml(script)` must HTML-escape all AI/user-edited text before interpolating into the composition HTML.
4. **Browser capability fallback in Quick mode**: If `speechSynthesis` or `MediaRecorder` is unavailable (e.g., restricted mobile browser), the slide player must still play smoothly without crashing and show a clear Vietnamese notice recommending HyperFrames mode for `.mp4`.
5. **`edge-tts` outage in GitHub Actions**: `render-hyperframes.yml` must continue rendering a clean captioned `.mp4` without audio instead of failing the workflow if `edge-tts` errors out.

---

## File Structure

- `src/lib/video-schema.ts` — `VideoScriptSchema`, `VideoSlideSchema`, `buildVideoScriptPrompt`, `encodeScriptForDispatch` (with 50 KB cap)
- `src/lib/hyperframes-template.ts` — pure deterministic generator `buildHyperFramesHtml(script, opts)` (HTML-escaped, GSAP + HyperFrames `data-duration`/`data-width`/`data-height` contract, optional audio `<audio>` tracks) + tiny zero-dep `createZipBlob(files)` (store-mode ZIP, ~60 lines, works in browser & Node!)
- `src/app/api/video/script/route.ts` — `POST /api/video/script` (`requireAccess`, `validateToolInput`, `runGeminiJsonTool` with `VideoScriptSchema`)
- `src/app/api/video/render/route.ts` — `POST` (trigger `workflow_dispatch` with `job_id` + `script_base64`) & `GET ?jobId=...` (poll GitHub Actions run status + `renders` release asset)
- `src/app/api/video/download/route.ts` — `GET ?assetId=...` (`requireAccess`, streams `.mp4` from GitHub Release asset with `GITHUB_TOKEN` so private repos work)
- `scripts/build-hyperframes-composition.mjs` — CLI script run inside GitHub Actions: decodes `script_base64`, generates per-slide `.mp3` via `edge-tts` (with fallback), writes `index.html` + `project.json` for `npx hyperframes render`
- `.github/workflows/render-hyperframes.yml` — `workflow_dispatch` workflow (Node 22, FFmpeg, `edge-tts`, `npx hyperframes render`, upload `.mp4` to `renders` Release)
- `src/components/quick-video-player.tsx` — HTML5 Canvas 1280×720 slide player + Web Speech API (`vi-VN`) + `MediaRecorder` `.webm` export
- `src/app/video/page.tsx` — 2-column `/video` workspace (input → editable slide script → Mode tabs: **Nhanh (Trình duyệt)** & **HyperFrames (.mp4 / .zip)**)
- Modify: `src/components/app-shell.tsx` (unlock `/video`, extend `activeTool` with `'video'`), `src/app/page.tsx` (unlock Video card), `.env.example` (add `GITHUB_TOKEN`, `GITHUB_REPO`)
- Tests: `tests/video-schema.test.ts`, `tests/hyperframes-template.test.ts`, `tests/video-routes.test.ts`

---

### Task 1: Video Script Schema, Prompt, HyperFrames HTML Template & Zero-Dep ZIP Builder

**Files:**
- Create: `src/lib/video-schema.ts`
- Create: `src/lib/hyperframes-template.ts`
- Test: `tests/video-schema.test.ts`
- Test: `tests/hyperframes-template.test.ts`

**Interfaces:**
- Produces in `src/lib/video-schema.ts`:
  - `VideoSlideKind = 'intro' | 'problem' | 'step' | 'tip' | 'recap'`
  - `VideoSlideSchema` / `VideoSlide`: `{ id: string; kind: VideoSlideKind; heading: string; bullets: string[]; mathFormula?: string; narration: string; durationSec: number }`
  - `VideoScriptSchema` / `VideoScript`: `{ title: string; grade: string; totalDurationSec: number; slides: VideoSlide[] }`
  - `MAX_DISPATCH_BASE64_BYTES = 50_000`
  - `buildVideoScriptPrompt(opts: { grade: string; studentLevel: string; problemText: string; hasFiles: boolean }): { systemInstruction: string; userPrompt: string }`
  - `encodeScriptForDispatch(script: VideoScript): { ok: true; base64: string } | { ok: false; error: string }`
- Produces in `src/lib/hyperframes-template.ts`:
  - `buildHyperFramesHtml(script: VideoScript, opts?: { audioFiles?: Array<string | null> }): string`
  - `createZipBytes(files: Array<{ name: string; content: string | Uint8Array }>): Uint8Array` (valid PKZIP store-mode archive with CRC32)

- [ ] **Step 1: Write failing tests in `tests/video-schema.test.ts` and `tests/hyperframes-template.test.ts`**
  - `video-schema.test.ts`: validates 4–8 slide `VideoScript`, normalizes `null` `mathFormula` to `undefined`, rejects > 50 KB dispatch payload (Review Focus #1), verifies anti-VAK rule in prompt.
  - `hyperframes-template.test.ts`: verifies `buildHyperFramesHtml` escapes `<script>` / `&` / `"` in slide headings & bullets (Review Focus #3), sets `data-duration` matching total seconds, and `createZipBytes` outputs a valid ZIP header (`PK\x03\x04`) containing `index.html` and `script.json`.
- [ ] **Step 2: Run tests (RED)**
- [ ] **Step 3: Implement `src/lib/video-schema.ts` and `src/lib/hyperframes-template.ts`**
- [ ] **Step 4: Run `npx vitest run && npm run build` (GREEN)**
- [ ] **Step 5: Commit `feat: add video script schema, HyperFrames HTML template, and ZIP builder`**

---

### Task 2: Video API Routes (`/api/video/script`, `/api/video/render`, `/api/video/download`)

**Files:**
- Create: `src/app/api/video/script/route.ts`
- Create: `src/app/api/video/render/route.ts`
- Create: `src/app/api/video/download/route.ts`
- Modify: `.env.example` (add `GITHUB_TOKEN=`, `GITHUB_REPO=`)
- Test: `tests/video-routes.test.ts`

**Interfaces:**
- Consumes: `requireAccess` (`@/lib/auth`), `validateToolInput` (`@/lib/phase2-schemas`), `runGeminiJsonTool` (`@/lib/gemini-json`), `VideoScriptSchema`, `buildVideoScriptPrompt`, `encodeScriptForDispatch` (`@/lib/video-schema`)
- Produces:
  - `POST /api/video/script`: returns `VideoScript` JSON (auth + 3 MB + 429 handling)
  - `POST /api/video/render`: `{ script: VideoScript, voice?: 'female' | 'male' }` → triggers GitHub `workflow_dispatch` on `render-hyperframes.yml`, returns `202 { jobId, status: 'queued' }` (or `503` if `GITHUB_TOKEN`/`GITHUB_REPO` unset, `400` if script > 50 KB)
  - `GET /api/video/render?jobId=...`: checks GitHub `renders` release for `video-<jobId>.mp4` and recent workflow runs; returns `{ jobId, status: 'queued' | 'in_progress' | 'completed' | 'failed', downloadUrl?: string, runUrl?: string }`
  - `GET /api/video/download?assetId=...`: streams `.mp4` binary from GitHub Release asset with `GITHUB_TOKEN` (Review Focus #2)

- [ ] **Step 1: Write failing tests in `tests/video-routes.test.ts`**
  - `/api/video/script`: `401` unauthenticated, `400` empty input, `429 RATE_LIMITED`, `200` mocked success.
  - `/api/video/render` `POST`: `401` unauthenticated, `503` when `GITHUB_TOKEN`/`GITHUB_REPO` missing (Review Focus #1), `400` when script exceeds 50 KB, `202` with mocked `fetch` calling GitHub `workflow_dispatch`.
  - `/api/video/download`: `401` unauthenticated, `400` invalid non-numeric `assetId`.
- [ ] **Step 2: Run tests (RED)**
- [ ] **Step 3: Implement the 3 API routes and update `.env.example`**
- [ ] **Step 4: Run `npx vitest run && npm run build` (GREEN)**
- [ ] **Step 5: Commit `feat: add /api/video/script, /api/video/render, and /api/video/download routes`**

---

### Task 3: GitHub Actions HyperFrames Render Workflow & Composition Builder

**Files:**
- Create: `scripts/build-hyperframes-composition.mjs`
- Create: `.github/workflows/render-hyperframes.yml`

**Interfaces:**
- `scripts/build-hyperframes-composition.mjs`: takes `--script-base64 <b64> --voice <female|male> --out-dir <dir>` (Node 22), generates per-slide `.mp3` via `edge-tts` (`vi-VN-HoaiMyNeural` / `vi-VN-NamMinhNeural`) with graceful fallback to silent slides if `edge-tts` fails (Review Focus #5), measures actual MP3 duration via `ffprobe` when available, and writes `index.html` + `script.json` into `<dir>`.
- `.github/workflows/render-hyperframes.yml`: `workflow_dispatch` with inputs `job_id`, `script_base64`, `voice` (`female` | `male`), runs on `ubuntu-latest`: checkout → setup Node 22 → install FFmpeg + Python `edge-tts` → run `scripts/build-hyperframes-composition.mjs` → `npx --yes hyperframes browser ensure` + `npx --yes hyperframes render --quality delivery -o video-${job_id}.mp4` → create/update GitHub Release `renders` and upload `video-${job_id}.mp4`.

- [ ] **Step 1: Implement `scripts/build-hyperframes-composition.mjs` and `.github/workflows/render-hyperframes.yml`**
- [ ] **Step 2: Verify `scripts/build-hyperframes-composition.mjs` with a dry-run smoke test (no TTS) producing a valid `index.html` in temp dir**
- [ ] **Step 3: Commit `feat: add GitHub Actions HyperFrames render workflow and composition builder`**

---

### Task 4: Quick Browser Video Player, `/video` Workspace & Unlock Final Navigation

**Files:**
- Create: `src/components/quick-video-player.tsx`
- Create: `src/app/video/page.tsx`
- Modify: `src/components/app-shell.tsx` (extend `activeTool` with `'video'`, unlock `/video` link)
- Modify: `src/app/page.tsx` (unlock Video card — all 5/5 tools now live!)

**Interfaces:**
- `QuickVideoPlayer({ script }: { script: VideoScript })`: 1280×720 `<canvas>` slide renderer (clean slate/teal educational design, smooth slide fade, progress bar, captions), Web Speech API Vietnamese narration (`vi-VN`, mute toggle), Play/Pause/Prev/Next controls, and **"Tải video (.webm)"** button via `MediaRecorder` with graceful fallback notice if unsupported (Review Focus #4).
- `/video` page (`src/app/video/page.tsx`):
  - Left column: `<ProblemInput submitLabel="Tạo kịch bản video (1–3 phút)" ... />`
  - Right column:
    - Permanent AI draft banner + 413/429 error banner with model switch.
    - Editable slide script accordion/list (edit heading, bullets, formula, narration, duration per slide).
    - Mode selector tabs:
      1. **Chế độ Nhanh (Trình duyệt):** `<QuickVideoPlayer script={script} />`
      2. **Chế độ HyperFrames (.mp4 / .zip):** voice selector (Nữ — Hoài My / Nam — Nam Minh), button **"Render .mp4 qua GitHub Actions"** (polls every 10s, shows status + download link when done, or clear setup guide if `503`), and button **"Tải project HyperFrames (.zip)"** (instant client-side ZIP download via `createZipBytes`).

- [ ] **Step 1: Implement `src/components/quick-video-player.tsx` and `src/app/video/page.tsx`**
- [ ] **Step 2: Unlock `/video` in `src/components/app-shell.tsx` and `src/app/page.tsx`**
- [ ] **Step 3: Run `npx vitest run`, `npx tsc --noEmit`, and `npm run build` (GREEN)**
- [ ] **Step 4: Commit `feat: add /video workspace with Quick player, HyperFrames export, and unlock navigation`**
