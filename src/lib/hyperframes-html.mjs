/**
 * Shared cinematic 1920x1080 HyperFrames HTML composition generator.
 * Plain ESM so both Next.js (`src/lib/hyperframes-template.ts`) and
 * GitHub Actions (`scripts/build-hyperframes-composition.mjs`) share one source of truth.
 */

export function escapeHtml(input) {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSec(value) {
  return Number(value.toFixed(3)).toString();
}

function getKindMeta(kind) {
  switch (kind) {
    case 'intro':
      return { label: 'Mở đầu', accent: '#2dd4bf', soft: 'rgba(45, 212, 191, 0.14)' };
    case 'problem':
      return { label: 'Đề bài', accent: '#38bdf8', soft: 'rgba(56, 189, 248, 0.14)' };
    case 'step':
      return { label: 'Các bước giải', accent: '#2dd4bf', soft: 'rgba(45, 212, 191, 0.14)' };
    case 'tip':
      return { label: 'Mẹo nhớ & Casio', accent: '#fbbf24', soft: 'rgba(251, 191, 36, 0.14)' };
    case 'recap':
      return { label: 'Tổng kết', accent: '#34d399', soft: 'rgba(52, 211, 153, 0.14)' };
    default:
      return { label: 'Bài giảng', accent: '#2dd4bf', soft: 'rgba(45, 212, 191, 0.14)' };
  }
}

/** Splits a heading into escaped word spans for staggered blur-in title motion. */
function renderWordSpans(text) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  return words
    .map((w) => `<span class="word">${escapeHtml(w)}</span>`)
    .join(' ');
}

/** Splits narration into short readable caption phrases (~12 words each) synced across the slide. */
function splitCaptionChunks(narration) {
  const clean = String(narration || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean
    .split(/(?<=[.!?;])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks = [];
  for (const sentence of sentences) {
    const words = sentence.split(/\s+/);
    if (words.length <= 16) {
      chunks.push(sentence);
    } else {
      for (let i = 0; i < words.length; i += 13) {
        chunks.push(words.slice(i, i + 13).join(' '));
      }
    }
  }
  return chunks.length > 0 ? chunks : [clean];
}

/**
 * Generates a cinematic, 1920x1080@30fps HyperFrames HTML composition with:
 * - Distinct scene layouts per slide kind (intro hero, problem spotlight, step derivation, tip callout, recap)
 * - Word-by-word blurred title reveals, progressive step reveals timed to narration, clip-path formula wipes
 * - Varied scene transitions (iris, whip, wipe, blur-swap, architectural rise)
 * - Deterministic ambient geometric background motion & synced phrase-by-phrase captions
 * - KaTeX rendering for crisp textbook math typography
 */
export function buildCinematicHyperFramesHtml(script, opts) {
  const audioFiles = opts?.audioFiles ?? [];
  const slides = Array.isArray(script.slides) ? script.slides : [];

  let cursor = 0;
  const slideTimings = slides.map((slide, index) => {
    const rawDur = Number(slide.durationSec);
    const duration = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 10;
    const start = cursor;
    cursor += duration;
    const captionChunks = splitCaptionChunks(slide.narration);
    return {
      index,
      kind: slide.kind || 'step',
      start,
      duration,
      bulletCount: Array.isArray(slide.bullets) ? slide.bullets.length : 0,
      hasFormula: Boolean(slide.mathFormula && String(slide.mathFormula).trim()),
      captionCount: captionChunks.length,
    };
  });

  const totalDuration = Math.max(1, cursor);
  const totalDurationStr = formatSec(totalDuration);
  const safeTitle = escapeHtml(script.title || 'Bài giảng Toán');
  const safeGrade = escapeHtml(script.grade ? `Toán ${script.grade}` : 'Toán THPT');

  const slidesHtml = slides
    .map((slide, index) => {
      const timing = slideTimings[index];
      const meta = getKindMeta(slide.kind);
      const stepNum = String(index + 1).padStart(2, '0');
      const bullets = Array.isArray(slide.bullets) ? slide.bullets : [];
      const captionChunks = splitCaptionChunks(slide.narration);
      const hasFormula = Boolean(slide.mathFormula && String(slide.mathFormula).trim());

      const bulletsHtml = bullets
        .map(
          (b, bi) => `
            <li class="step-card" data-bullet-idx="${bi}">
              <span class="step-badge">${slide.kind === 'recap' ? '✓' : bi + 1}</span>
              <span class="step-copy">${escapeHtml(b)}</span>
            </li>`,
        )
        .join('\n');

      const formulaHtml = hasFormula
        ? `
          <div class="formula-box">
            <div class="formula-accent-bar"></div>
            <div class="formula-inner">
              <div class="formula-eyebrow">${slide.kind === 'tip' ? 'MẸO GHI NHỚ / CASIO' : 'CÔNG THỨC TRỌNG TÂM'}</div>
              <div class="formula-expr" data-latex="${escapeHtml(slide.mathFormula)}">${escapeHtml(slide.mathFormula)}</div>
            </div>
          </div>`
        : '';

      const captionsHtml = captionChunks
        .map(
          (chunk, ci) =>
            `<span class="caption-phrase" data-cap-idx="${ci}">${escapeHtml(chunk)}</span>`,
        )
        .join('\n');

      const isHero = slide.kind === 'intro' || slide.kind === 'recap';

      return `
    <section
      id="hf-slide-${index}"
      class="clip scene scene--${escapeHtml(slide.kind || 'step')}"
      data-start="${formatSec(timing.start)}"
      data-duration="${formatSec(timing.duration)}"
      data-track-index="1"
      style="--scene-accent: ${meta.accent}; --scene-soft: ${meta.soft};"
    >
      <div class="scene-stage ${isHero ? 'scene-stage--hero' : ''}">
        <div class="scene-watermark" aria-hidden="true">${stepNum}</div>

        <div class="scene-top">
          <span class="kind-chip">
            <span class="kind-dot"></span>
            ${escapeHtml(meta.label)}
          </span>
          <span class="scene-index">${stepNum} / ${String(slides.length).padStart(2, '0')}</span>
        </div>

        <div class="scene-main ${isHero ? 'scene-main--centered' : ''}">
          <h2 class="scene-heading">${renderWordSpans(slide.heading)}</h2>
          <div class="heading-rule"></div>

          ${
            bullets.length > 0
              ? `<ul class="step-list ${isHero ? 'step-list--hero' : ''}">${bulletsHtml}</ul>`
              : ''
          }

          ${formulaHtml}
        </div>

        ${
          captionChunks.length > 0
            ? `<div class="caption-dock">
                 <div class="caption-pill">GIẢNG BÀI</div>
                 <div class="caption-stage">${captionsHtml}</div>
               </div>`
            : ''
        }
      </div>
    </section>`;
    })
    .join('\n');

  const audioHtml = slides
    .map((_, index) => {
      const src = audioFiles[index];
      if (!src) return '';
      const timing = slideTimings[index];
      return `
    <audio
      id="hf-audio-${index}"
      class="clip"
      src="${escapeHtml(src)}"
      data-start="${formatSec(timing.start)}"
      data-duration="${formatSec(timing.duration)}"
      data-volume="1"
      data-track-index="3"
    ></audio>`;
    })
    .filter(Boolean)
    .join('\n');

  const timingsJson = JSON.stringify(slideTimings);

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1920, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=JetBrains+Mono:wght@600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.css" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }

    html, body {
      width: 1920px;
      height: 1080px;
      overflow: hidden;
      background: #060b16;
      font-family: 'Be Vietnam Pro', system-ui, sans-serif;
      color: #f8fafc;
      -webkit-font-smoothing: antialiased;
    }

    #root {
      position: relative;
      width: 1920px;
      height: 1080px;
      overflow: hidden;
      background: linear-gradient(155deg, #070d1b 0%, #0d172a 52%, #071e24 100%);
    }

    /* Ambient deterministic background layers */
    .ambient-orb {
      position: absolute;
      border-radius: 999px;
      pointer-events: none;
      z-index: 1;
    }
    .ambient-orb--1 {
      width: 820px;
      height: 820px;
      top: -220px;
      right: -140px;
      background: radial-gradient(circle, rgba(20, 184, 166, 0.24) 0%, rgba(20, 184, 166, 0) 68%);
    }
    .ambient-orb--2 {
      width: 760px;
      height: 760px;
      bottom: -260px;
      left: -160px;
      background: radial-gradient(circle, rgba(56, 189, 248, 0.18) 0%, rgba(56, 189, 248, 0) 68%);
    }

    .bg-grid {
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(rgba(148, 163, 184, 0.055) 1px, transparent 1px),
        linear-gradient(90deg, rgba(148, 163, 184, 0.055) 1px, transparent 1px);
      background-size: 64px 64px;
      pointer-events: none;
      z-index: 2;
    }

    .geo-ring {
      position: absolute;
      right: -120px;
      bottom: -120px;
      width: 620px;
      height: 620px;
      opacity: 0.14;
      pointer-events: none;
      z-index: 2;
    }

    /* Persistent top bar */
    .chrome-header {
      position: absolute;
      top: 44px;
      left: 88px;
      right: 88px;
      height: 60px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid rgba(148, 163, 184, 0.16);
      padding-bottom: 16px;
      z-index: 20;
    }

    .brand-left {
      display: flex;
      align-items: center;
      gap: 16px;
      min-width: 0;
    }

    .brand-mark {
      width: 16px;
      height: 16px;
      border-radius: 5px;
      background: linear-gradient(135deg, #2dd4bf, #0284c7);
      box-shadow: 0 0 20px rgba(45, 212, 191, 0.65);
      flex-shrink: 0;
    }

    .brand-title {
      font-size: 26px;
      font-weight: 700;
      color: #f1f5f9;
      letter-spacing: -0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .grade-pill {
      padding: 8px 20px;
      border-radius: 999px;
      background: rgba(20, 184, 166, 0.15);
      border: 1px solid rgba(45, 212, 191, 0.4);
      color: #5eead4;
      font-size: 20px;
      font-weight: 700;
      flex-shrink: 0;
    }

    /* Scene container */
    .scene {
      position: absolute;
      inset: 0;
      padding: 132px 88px 54px;
      z-index: 10;
    }

    .scene-stage {
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      opacity: 0;
    }

    .scene-watermark {
      position: absolute;
      top: 12px;
      right: 8px;
      font-size: 240px;
      font-weight: 800;
      line-height: 0.85;
      color: rgba(148, 163, 184, 0.055);
      letter-spacing: -0.05em;
      pointer-events: none;
      user-select: none;
    }

    .scene-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      z-index: 2;
    }

    .kind-chip {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 10px 22px;
      border-radius: 999px;
      background: var(--scene-soft);
      border: 1px solid rgba(255, 255, 255, 0.14);
      color: var(--scene-accent);
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }

    .kind-dot {
      width: 10px;
      height: 10px;
      border-radius: 999px;
      background: var(--scene-accent);
    }

    .scene-index {
      font-family: 'JetBrains Mono', monospace;
      font-size: 22px;
      font-weight: 700;
      color: #64748b;
    }

    .scene-main {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 28px;
      padding: 18px 0;
      z-index: 2;
      min-height: 0;
    }

    .scene-main--centered {
      align-items: center;
      text-align: center;
      max-width: 1460px;
      margin: 0 auto;
    }

    .scene-heading {
      font-size: 64px;
      line-height: 1.16;
      font-weight: 800;
      color: #ffffff;
      letter-spacing: -0.02em;
    }

    .scene--intro .scene-heading {
      font-size: 80px;
    }

    .scene-heading .word {
      display: inline-block;
      will-change: transform, opacity, filter;
    }

    .heading-rule {
      width: 140px;
      height: 6px;
      border-radius: 999px;
      background: linear-gradient(90deg, var(--scene-accent), rgba(45, 212, 191, 0.2));
      transform-origin: left center;
    }

    .scene-main--centered .heading-rule {
      transform-origin: center center;
    }

    .step-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 18px;
      width: 100%;
    }

    .step-list--hero {
      max-width: 1240px;
      text-align: left;
    }

    .step-card {
      display: flex;
      align-items: flex-start;
      gap: 22px;
      padding: 24px 30px;
      border-radius: 20px;
      background: rgba(15, 23, 42, 0.72);
      border: 1px solid rgba(148, 163, 184, 0.16);
      box-shadow: 0 12px 32px rgba(2, 6, 23, 0.35);
      will-change: transform, opacity;
    }

    .scene--tip .step-card {
      background: rgba(30, 27, 16, 0.65);
      border-color: rgba(251, 191, 36, 0.28);
    }

    .step-badge {
      width: 44px;
      height: 44px;
      border-radius: 12px;
      background: var(--scene-soft);
      border: 1px solid var(--scene-accent);
      color: var(--scene-accent);
      font-family: 'JetBrains Mono', monospace;
      font-size: 22px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 2px;
    }

    .step-copy {
      font-size: 34px;
      line-height: 1.42;
      font-weight: 500;
      color: #e2e8f0;
    }

    .formula-box {
      position: relative;
      display: flex;
      align-items: stretch;
      width: 100%;
      border-radius: 22px;
      overflow: hidden;
      background: linear-gradient(135deg, rgba(17, 94, 89, 0.68), rgba(15, 23, 42, 0.92));
      border: 1px solid rgba(45, 212, 191, 0.48);
      box-shadow: 0 18px 42px rgba(2, 6, 23, 0.45);
      will-change: transform, opacity, clip-path;
    }

    .scene--tip .formula-box {
      background: linear-gradient(135deg, rgba(120, 53, 15, 0.55), rgba(15, 23, 42, 0.92));
      border-color: rgba(251, 191, 36, 0.5);
    }

    .formula-accent-bar {
      width: 10px;
      background: var(--scene-accent);
      flex-shrink: 0;
    }

    .formula-inner {
      padding: 24px 32px;
      flex: 1;
      text-align: left;
    }

    .formula-eyebrow {
      font-size: 18px;
      font-weight: 800;
      letter-spacing: 0.08em;
      color: var(--scene-accent);
      margin-bottom: 10px;
    }

    .formula-expr {
      font-size: 46px;
      font-weight: 600;
      color: #f0fdfa;
      line-height: 1.35;
      word-break: break-word;
    }

    .formula-expr math {
      font-size: 1.15em;
      color: #f0fdfa;
    }

    .step-copy math, .scene-heading math {
      color: #99f6e4;
      font-size: 1.06em;
    }

    .katex-html {
      display: none !important;
    }

    /* Kinetic phrase-by-phrase caption dock */
    .caption-dock {
      display: flex;
      align-items: center;
      gap: 20px;
      padding: 18px 28px;
      border-radius: 18px;
      background: rgba(6, 11, 22, 0.84);
      border: 1px solid rgba(45, 212, 191, 0.28);
      min-height: 82px;
      z-index: 2;
    }

    .caption-pill {
      padding: 6px 14px;
      border-radius: 8px;
      background: #0d9488;
      color: #f0fdfa;
      font-size: 16px;
      font-weight: 800;
      letter-spacing: 0.06em;
      flex-shrink: 0;
    }

    .caption-stage {
      position: relative;
      flex: 1;
      min-height: 68px;
      display: flex;
      align-items: center;
    }

    .caption-phrase {
      position: absolute;
      left: 0;
      right: 0;
      font-size: 25px;
      line-height: 1.32;
      font-weight: 500;
      color: #e2e8f0;
      opacity: 0;
    }

    /* Bottom timeline bar */
    .progress-track {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 8px;
      background: rgba(148, 163, 184, 0.14);
      z-index: 30;
    }

    .progress-fill {
      width: 100%;
      height: 100%;
      background: linear-gradient(90deg, #0d9488, #2dd4bf, #38bdf8);
      transform-origin: left center;
    }
  </style>
</head>
<body>
  <div
    id="root"
    data-composition-id="main"
    data-start="0"
    data-duration="${totalDurationStr}"
    data-width="1920"
    data-height="1080"
    data-fps="30"
  >
    <div id="orb-1" class="ambient-orb ambient-orb--1" data-layout-ignore></div>
    <div id="orb-2" class="ambient-orb ambient-orb--2" data-layout-ignore></div>
    <div class="bg-grid" data-layout-ignore></div>

    <svg id="geo-ring" class="geo-ring" viewBox="0 0 400 400" fill="none" data-layout-ignore>
      <circle cx="200" cy="200" r="180" stroke="#2dd4bf" stroke-width="1.5" stroke-dasharray="10 12" />
      <circle cx="200" cy="200" r="130" stroke="#38bdf8" stroke-width="1" stroke-dasharray="4 8" />
      <line x1="20" y1="200" x2="380" y2="200" stroke="#94a3b8" stroke-width="1" />
      <line x1="200" y1="20" x2="200" y2="380" stroke="#94a3b8" stroke-width="1" />
    </svg>

    <header class="chrome-header">
      <div class="brand-left">
        <span class="brand-mark" data-layout-ignore></span>
        <h1 class="brand-title">${safeTitle}</h1>
      </div>
      <span class="grade-pill">${safeGrade}</span>
    </header>

    ${slidesHtml}

    <div class="progress-track" data-layout-ignore>
      <div id="progress-fill" class="progress-fill"></div>
    </div>

    ${audioHtml}
  </div>

  <script src="https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/gsap.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/contrib/auto-render.min.js"></script>
  <script>
    (function () {
      // 1) Render every .formula-expr using Chrome's native MathML (output: 'mathml')
      // so formulas stay razor-sharp offline without duplicate .katex-html fallback text.
      if (typeof katex !== 'undefined' && typeof katex.render === 'function') {
        var formulaNodes = document.querySelectorAll('.formula-expr[data-latex]');
        formulaNodes.forEach(function (el) {
          var raw = (el.getAttribute('data-latex') || '').trim();
          if (!raw) return;
          var cleaned = raw.replace(/^\$\$|\$\$$/g, '').replace(/^\$|\$$/g, '').trim();
          try {
            katex.render(cleaned, el, { displayMode: true, output: 'mathml', throwOnError: false, strict: false });
          } catch (e) {}
        });
      }

      // 2) Render inline/display LaTeX inside headings and bullets via native MathML
      if (typeof renderMathInElement === 'function') {
        try {
          renderMathInElement(document.getElementById('root'), {
            delimiters: [
              { left: '$$', right: '$$', display: true },
              { left: '$', right: '$', display: false }
            ],
            output: 'mathml',
            throwOnError: false,
            strict: false
          });
        } catch (e) {}
      }

      var timings = ${timingsJson};
      var totalDuration = ${totalDurationStr};
      var tl = gsap.timeline({ paused: true });

      // Global ambient motion (deterministic functions of timeline time)
      tl.fromTo('#progress-fill', { scaleX: 0 }, { scaleX: 1, duration: totalDuration, ease: 'none' }, 0);
      tl.fromTo('#geo-ring', { rotation: 0 }, { rotation: totalDuration * 4, duration: totalDuration, ease: 'none', transformOrigin: '50% 50%' }, 0);
      tl.fromTo('#orb-1', { x: 0, y: 0 }, { x: -90, y: 65, duration: totalDuration, ease: 'sine.inOut' }, 0);
      tl.fromTo('#orb-2', { x: 0, y: 0 }, { x: 80, y: -55, duration: totalDuration, ease: 'sine.inOut' }, 0);

      timings.forEach(function (item) {
        var rootSel = '#hf-slide-' + item.index;
        var stageSel = rootSel + ' .scene-stage';
        var wordsSel = rootSel + ' .scene-heading .word';
        var ruleSel = rootSel + ' .heading-rule';
        var chipSel = rootSel + ' .kind-chip';
        var stepsSel = rootSel + ' .step-card';
        var formulaSel = rootSel + ' .formula-box';
        var watermarkSel = rootSel + ' .scene-watermark';
        var capEls = document.querySelectorAll(rootSel + ' .caption-phrase');

        var t0 = item.start;
        var dur = item.duration;
        var exitDur = Math.min(0.32, dur * 0.1);
        var exitAt = t0 + dur - exitDur;

        // 1) Varied scene entrance (never the same transition twice in a row)
        var mode = item.index % 4;
        if (mode === 0) {
          tl.fromTo(stageSel, { opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1, duration: 0.45, ease: 'expo.out' }, t0);
        } else if (mode === 1) {
          tl.fromTo(stageSel, { opacity: 0, x: 70 }, { opacity: 1, x: 0, duration: 0.42, ease: 'power4.out' }, t0);
        } else if (mode === 2) {
          tl.fromTo(stageSel, { opacity: 0, clipPath: 'inset(0 100% 0 0)' }, { opacity: 1, clipPath: 'inset(0 0% 0 0)', duration: 0.5, ease: 'expo.out' }, t0);
        } else {
          tl.fromTo(stageSel, { opacity: 0, y: 42 }, { opacity: 1, y: 0, duration: 0.45, ease: 'power4.out' }, t0);
        }

        // Subtle watermark drift on arrival
        tl.fromTo(watermarkSel, { opacity: 0, x: 40 }, { opacity: 1, x: 0, duration: 0.7, ease: 'expo.out' }, t0 + 0.05);
        tl.fromTo(chipSel, { opacity: 0, y: -12, scale: 0.92 }, { opacity: 1, y: 0, scale: 1, duration: 0.35, ease: 'back.out(1.5)' }, t0 + 0.08);

        // 2) Word-by-word blurred title entrance, then dead still
        tl.fromTo(
          wordsSel,
          { opacity: 0, y: 16, filter: 'blur(8px)' },
          { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.38, stagger: 0.055, ease: 'expo.out' },
          t0 + 0.14
        );

        // Accent rule draw-in
        tl.fromTo(ruleSel, { scaleX: 0 }, { scaleX: 1, duration: 0.55, ease: 'expo.out' }, t0 + 0.32);

        // 3) Progressive step-by-step bullet reveals paced across the first 55% of the scene
        var stepNodes = document.querySelectorAll(stepsSel);
        if (stepNodes.length > 0) {
          var revealWindow = Math.max(0.8, Math.min(dur * 0.52, stepNodes.length * 1.45));
          var gap = stepNodes.length > 1 ? revealWindow / stepNodes.length : 0;
          stepNodes.forEach(function (node, bi) {
            var at = t0 + 0.52 + bi * gap;
            tl.fromTo(
              node,
              { opacity: 0, x: -34, scale: 0.98 },
              { opacity: 1, x: 0, scale: 1, duration: 0.48, ease: 'expo.out' },
              at
            );
          });
        }

        // 4) Formula spotlight wipe-in after steps start landing
        if (item.hasFormula) {
          var formulaAt = t0 + Math.min(dur * 0.42, 0.75 + item.bulletCount * 0.45);
          tl.fromTo(
            formulaSel,
            { opacity: 0, y: 22, scale: 0.96, clipPath: 'inset(0 100% 0 0)' },
            { opacity: 1, y: 0, scale: 1, clipPath: 'inset(0 0% 0 0)', duration: 0.58, ease: 'expo.out' },
            formulaAt
          );
        }

        // 5) Phrase-by-phrase kinetic captions synced across the slide
        if (capEls.length > 0) {
          var capSlot = Math.max(0.8, (dur - exitDur - 0.25) / capEls.length);
          capEls.forEach(function (el, ci) {
            var cStart = t0 + 0.2 + ci * capSlot;
            var cEnd = cStart + capSlot - 0.16;
            tl.fromTo(
              el,
              { opacity: 0, y: 10, filter: 'blur(4px)' },
              { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.24, ease: 'power3.out' },
              cStart
            );
            if (ci < capEls.length - 1 && cEnd > cStart + 0.26) {
              tl.to(
                el,
                { opacity: 0, y: -8, filter: 'blur(4px)', duration: 0.16, ease: 'power2.in' },
                cEnd
              );
            }
          });
        }

        // 6) Clean, fast exit (40-50% shorter than entrance)
        if (exitAt > t0 + 0.6) {
          tl.to(stageSel, { opacity: 0, y: -16, scale: 0.985, duration: exitDur, ease: 'power3.in' }, exitAt);
        }
      });

      window.__timelines = window.__timelines || {};
      window.__timelines['main'] = tl;
      window.__hf = window.__hf || {};
      window.__hf.timeline = tl;
      window.__hf.duration = totalDuration;
      window.__hf.fps = 30;
      if (typeof window.__hf.seek !== 'function') {
        window.__hf.seek = function (t) {
          tl.seek(t, false);
        };
      }
    })();
  </script>
</body>
</html>
`;
}
