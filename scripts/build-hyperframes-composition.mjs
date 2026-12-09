import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const VOICE_MAP = {
  female: 'vi-VN-HoaiMyNeural',
  male: 'vi-VN-NamMinhNeural',
};

const SLIDE_KIND_LABELS = {
  intro: 'Giới thiệu',
  problem: 'Đề bài',
  step: 'Các bước giải',
  tip: 'Lưu ý & Mẹo hay',
  recap: 'Tổng kết',
};

/**
 * Escapes HTML special characters (`&`, `<`, `>`, `"`, `'`) to prevent XSS and
 * broken markup when interpolating AI or user-edited strings into HTML.
 */
function escapeHtml(input) {
  return String(input)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatSec(seconds) {
  return Number(seconds.toFixed(3)).toString();
}

function formatGradeBadge(grade) {
  const trimmed = grade.trim();
  if (/^lớp\s+/i.test(trimmed) || /^thcs$/i.test(trimmed)) {
    return trimmed;
  }
  return `Lớp ${trimmed}`;
}

function parseCliArgs(argv) {
  const opts = {
    scriptBase64: '',
    scriptFile: '',
    voice: 'female',
    outDir: '',
    skipTts: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--skip-tts') {
      opts.skipTts = true;
      continue;
    }

    const eqIdx = arg.indexOf('=');
    const flag = eqIdx >= 0 ? arg.slice(0, eqIdx) : arg;
    const inlineVal = eqIdx >= 0 ? arg.slice(eqIdx + 1) : null;

    const readValue = () => {
      if (inlineVal !== null) {
        return inlineVal;
      }
      i += 1;
      if (i >= argv.length) {
        throw new Error(`Missing value for flag ${flag}`);
      }
      return argv[i];
    };

    if (flag === '--script-base64') {
      opts.scriptBase64 = readValue();
    } else if (flag === '--script-file') {
      opts.scriptFile = readValue();
    } else if (flag === '--voice') {
      opts.voice = readValue();
    } else if (flag === '--out-dir') {
      opts.outDir = readValue();
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  if (!opts.outDir.trim()) {
    throw new Error('--out-dir is required');
  }
  if (!opts.scriptBase64 && !opts.scriptFile) {
    throw new Error('Either --script-base64 or --script-file is required');
  }
  if (opts.scriptBase64 && opts.scriptFile) {
    throw new Error('Provide only one of --script-base64 or --script-file');
  }
  if (!(opts.voice in VOICE_MAP)) {
    throw new Error(`Invalid --voice "${opts.voice}". Expected "female" or "male".`);
  }

  return opts;
}

function loadAndValidateScript(opts) {
  let rawJson;
  if (opts.scriptFile) {
    rawJson = fs.readFileSync(opts.scriptFile, 'utf8');
  } else {
    const normalizedB64 = opts.scriptBase64.replace(/\s+/g, '');
    if (!normalizedB64) {
      throw new Error('--script-base64 must not be empty');
    }
    rawJson = Buffer.from(normalizedB64, 'base64').toString('utf8');
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    throw new Error(`Invalid VideoScript JSON: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('VideoScript must be a JSON object');
  }
  if (typeof parsed.title !== 'string' || !parsed.title.trim()) {
    throw new Error('VideoScript.title must be a non-empty string');
  }
  if (typeof parsed.grade !== 'string' || !parsed.grade.trim()) {
    throw new Error('VideoScript.grade must be a non-empty string');
  }
  if (!Array.isArray(parsed.slides) || parsed.slides.length === 0) {
    throw new Error('VideoScript.slides must be a non-empty array');
  }

  const slides = parsed.slides.map((slide, idx) => {
    if (!slide || typeof slide !== 'object' || Array.isArray(slide)) {
      throw new Error(`Slide ${idx} must be an object`);
    }
    if (typeof slide.heading !== 'string' || !slide.heading.trim()) {
      throw new Error(`Slide ${idx}.heading must be a non-empty string`);
    }
    if (typeof slide.narration !== 'string' || !slide.narration.trim()) {
      throw new Error(`Slide ${idx}.narration must be a non-empty string`);
    }
    if (!Array.isArray(slide.bullets) || slide.bullets.some((b) => typeof b !== 'string')) {
      throw new Error(`Slide ${idx}.bullets must be an array of strings`);
    }
    const rawDuration = Number(slide.durationSec);
    if (!Number.isFinite(rawDuration) || rawDuration <= 0) {
      throw new Error(`Slide ${idx}.durationSec must be a positive finite number`);
    }

    return {
      id: typeof slide.id === 'string' && slide.id.trim() ? slide.id : `slide-${idx + 1}`,
      kind: typeof slide.kind === 'string' && slide.kind.trim() ? slide.kind : 'step',
      heading: slide.heading,
      bullets: slide.bullets,
      mathFormula:
        typeof slide.mathFormula === 'string' && slide.mathFormula.trim().length > 0
          ? slide.mathFormula
          : undefined,
      narration: slide.narration,
      durationSec: Math.min(60, Math.max(4, rawDuration)),
    };
  });

  const totalDurationSec = slides.reduce((sum, s) => sum + s.durationSec, 0);

  return {
    title: parsed.title,
    grade: parsed.grade,
    totalDurationSec,
    slides,
  };
}

function synthesizeSlideAudio(slides, voiceKey, outDir) {
  const voiceName = VOICE_MAP[voiceKey];
  const audioFiles = new Array(slides.length).fill(null);

  for (let i = 0; i < slides.length; i += 1) {
    const slide = slides[i];
    const audioFileName = `audio-${i}.mp3`;
    const audioPath = path.join(outDir, audioFileName);

    try {
      execFileSync(
        'python3',
        ['-m', 'edge_tts', '--voice', voiceName, `--text=${slide.narration}`, '--write-media', audioPath],
        { stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 },
      );

      if (!fs.existsSync(audioPath) || fs.statSync(audioPath).size === 0) {
        throw new Error('edge-tts produced an empty audio file');
      }

      audioFiles[i] = audioFileName;

      try {
        const probeOut = execFileSync(
          'ffprobe',
          [
            '-v',
            'error',
            '-show_entries',
            'format=duration',
            '-of',
            'default=noprint_wrappers=1:nokey=1',
            audioPath,
          ],
          { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15_000 },
        );
        const audioDur = Number.parseFloat(probeOut.trim());
        if (Number.isFinite(audioDur) && audioDur > 0) {
          slide.durationSec = Math.max(4, Math.ceil(audioDur) + 1);
        }
      } catch (probeErr) {
        console.warn(
          `[warn] ffprobe failed for slide ${i} (${audioFileName}), keeping duration ${slide.durationSec}s: ${
            probeErr instanceof Error ? probeErr.message : String(probeErr)
          }`,
        );
      }
    } catch (ttsErr) {
      console.warn(
        `[warn] edge-tts failed for slide ${i}; falling back to silent captioned slide: ${
          ttsErr instanceof Error ? ttsErr.message : String(ttsErr)
        }`,
      );
      if (fs.existsSync(audioPath)) {
        try {
          fs.unlinkSync(audioPath);
        } catch {
          // Ignore cleanup errors for partial TTS output.
        }
      }
      audioFiles[i] = null;
    }
  }

  return audioFiles;
}

function buildHyperFramesHtml(script, audioFiles) {
  const slideTimings = [];
  let cursor = 0;
  for (let i = 0; i < script.slides.length; i += 1) {
    const dur = script.slides[i].durationSec;
    slideTimings.push({ index: i, start: cursor, duration: dur });
    cursor += dur;
  }

  const totalDuration = cursor > 0 ? cursor : script.totalDurationSec;
  const totalDurationStr = formatSec(totalDuration);
  const safeTitle = escapeHtml(script.title);
  const safeGrade = escapeHtml(formatGradeBadge(script.grade));
  const slideCount = script.slides.length;

  const slidesHtml = script.slides
    .map((slide, index) => {
      const timing = slideTimings[index];
      const startStr = formatSec(timing.start);
      const durStr = formatSec(timing.duration);
      const kindLabel = escapeHtml(SLIDE_KIND_LABELS[slide.kind] ?? slide.kind);
      const heading = escapeHtml(slide.heading);
      const narration = escapeHtml(slide.narration);

      const bulletsHtml =
        slide.bullets.length > 0
          ? `<ul class="bullet-list">${slide.bullets
              .map((b) => `<li class="bullet-item">${escapeHtml(b)}</li>`)
              .join('')}</ul>`
          : '';

      const formulaHtml = slide.mathFormula
        ? `<div class="formula-card"><div class="formula-label">Công thức trọng tâm</div><div class="formula-text">${escapeHtml(
            slide.mathFormula,
          )}</div></div>`
        : '';

      return `
      <section
        id="hf-slide-${index}"
        class="clip slide"
        data-start="${startStr}"
        data-duration="${durStr}"
        data-track-index="1"
      >
        <div class="slide-inner">
          <div class="slide-meta">
            <span class="kind-pill">${kindLabel}</span>
            <span class="slide-counter">Phần ${index + 1} / ${slideCount}</span>
          </div>
          <h2 class="slide-heading">${heading}</h2>
          <div class="slide-body">
            ${bulletsHtml}
            ${formulaHtml}
          </div>
          <div class="caption-bar" data-layout-allow-caption-zone>
            <span class="caption-tag">Lời giảng</span>
            <p class="caption-text">${narration}</p>
          </div>
        </div>
      </section>`;
    })
    .join('\n');

  const audioHtml = audioFiles
    .map((audioSrc, index) => {
      if (!audioSrc || !script.slides[index]) {
        return '';
      }
      const timing = slideTimings[index];
      return `
      <audio
        id="audio-${index}"
        class="clip"
        src="${escapeHtml(audioSrc)}"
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
  <meta name="viewport" content="width=1280, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    html, body {
      width: 1280px;
      height: 720px;
      overflow: hidden;
      background: #0f172a;
      font-family: 'Be Vietnam Pro', 'Inter', sans-serif;
      color: #f8fafc;
    }

    #root {
      position: relative;
      width: 1280px;
      height: 720px;
      overflow: hidden;
      background:
        radial-gradient(circle at 88% 14%, rgba(20, 184, 166, 0.22), transparent 42%),
        radial-gradient(circle at 12% 85%, rgba(13, 148, 136, 0.16), transparent 45%),
        linear-gradient(145deg, #0f172a 0%, #111c33 55%, #0b292e 100%);
    }

    .bg-grid {
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(rgba(148, 163, 184, 0.06) 1px, transparent 1px),
        linear-gradient(90deg, rgba(148, 163, 184, 0.06) 1px, transparent 1px);
      background-size: 48px 48px;
      pointer-events: none;
    }

    .stage-header {
      position: absolute;
      top: 32px;
      left: 56px;
      right: 56px;
      height: 52px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid rgba(148, 163, 184, 0.18);
      padding-bottom: 14px;
      z-index: 10;
    }

    .brand-group {
      display: flex;
      align-items: center;
      gap: 14px;
      min-width: 0;
    }

    .brand-dot {
      width: 12px;
      height: 12px;
      border-radius: 999px;
      background: #14b8a6;
      box-shadow: 0 0 14px rgba(20, 184, 166, 0.8);
      flex-shrink: 0;
    }

    .doc-title {
      font-size: 20px;
      font-weight: 700;
      color: #f1f5f9;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .grade-badge {
      padding: 6px 14px;
      border-radius: 999px;
      background: rgba(20, 184, 166, 0.16);
      border: 1px solid rgba(45, 212, 191, 0.4);
      color: #5eead4;
      font-size: 14px;
      font-weight: 600;
      flex-shrink: 0;
    }

    .slide {
      position: absolute;
      inset: 0;
      padding: 104px 56px 36px;
      z-index: 5;
    }

    .slide-inner {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      opacity: 0;
    }

    .slide-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 14px;
    }

    .kind-pill {
      display: inline-block;
      padding: 6px 14px;
      border-radius: 8px;
      background: rgba(13, 148, 136, 0.24);
      border: 1px solid rgba(45, 212, 191, 0.35);
      color: #99f6e4;
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 0.02em;
      text-transform: uppercase;
    }

    .slide-counter {
      font-size: 15px;
      font-weight: 600;
      color: #94a3b8;
    }

    .slide-heading {
      font-size: 40px;
      line-height: 1.2;
      font-weight: 800;
      color: #ffffff;
      margin-bottom: 22px;
    }

    .slide-body {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 20px;
      min-height: 0;
    }

    .bullet-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .bullet-item {
      position: relative;
      padding: 16px 22px 16px 46px;
      border-radius: 14px;
      background: rgba(30, 41, 59, 0.78);
      border: 1px solid rgba(148, 163, 184, 0.16);
      font-size: 24px;
      line-height: 1.42;
      font-weight: 500;
      color: #e2e8f0;
    }

    .bullet-item::before {
      content: '';
      position: absolute;
      left: 20px;
      top: 50%;
      width: 10px;
      height: 10px;
      margin-top: -5px;
      border-radius: 999px;
      background: #2dd4bf;
    }

    .formula-card {
      padding: 18px 24px;
      border-radius: 14px;
      background: linear-gradient(135deg, rgba(19, 78, 74, 0.72), rgba(15, 23, 42, 0.9));
      border: 1px solid rgba(45, 212, 191, 0.45);
    }

    .formula-label {
      font-size: 13px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #5eead4;
      margin-bottom: 6px;
    }

    .formula-text {
      font-size: 28px;
      font-weight: 700;
      color: #f0fdfa;
      word-break: break-word;
    }

    .caption-bar {
      margin-top: 20px;
      padding: 14px 20px;
      border-radius: 12px;
      background: rgba(15, 23, 42, 0.88);
      border: 1px solid rgba(45, 212, 191, 0.25);
      display: flex;
      align-items: flex-start;
      gap: 14px;
    }

    .caption-tag {
      padding: 4px 10px;
      border-radius: 6px;
      background: #0d9488;
      color: #f0fdfa;
      font-size: 12px;
      font-weight: 700;
      flex-shrink: 0;
      margin-top: 2px;
    }

    .caption-text {
      font-size: 19px;
      line-height: 1.45;
      color: #cbd5e1;
      font-weight: 500;
    }

    .progress-track {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 6px;
      background: rgba(148, 163, 184, 0.16);
      z-index: 20;
    }

    .progress-fill {
      width: 100%;
      height: 100%;
      background: linear-gradient(90deg, #0d9488, #2dd4bf);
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
    data-width="1280"
    data-height="720"
    data-fps="30"
  >
    <div class="bg-grid" data-layout-ignore></div>

    <header class="stage-header">
      <div class="brand-group">
        <span class="brand-dot" data-layout-ignore></span>
        <h1 class="doc-title">${safeTitle}</h1>
      </div>
      <span class="grade-badge">${safeGrade}</span>
    </header>

    ${slidesHtml}

    <div class="progress-track" data-layout-ignore>
      <div id="progress-fill" class="progress-fill"></div>
    </div>

    ${audioHtml}
  </div>

  <script src="https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/gsap.min.js"></script>
  <script>
    (function () {
      var timings = ${timingsJson};
      var totalDuration = ${totalDurationStr};
      var tl = gsap.timeline({ paused: true });

      tl.fromTo(
        '#progress-fill',
        { scaleX: 0 },
        { scaleX: 1, duration: totalDuration, ease: 'none' },
        0
      );

      timings.forEach(function (item) {
        var selector = '#hf-slide-' + item.index + ' .slide-inner';
        var fadeIn = Math.min(0.45, item.duration * 0.2);
        var fadeOut = Math.min(0.35, item.duration * 0.15);
        var exitAt = item.start + item.duration - fadeOut;

        tl.fromTo(
          selector,
          { opacity: 0, y: 18 },
          { opacity: 1, y: 0, duration: fadeIn, ease: 'power2.out' },
          item.start
        );

        if (exitAt > item.start + fadeIn) {
          tl.to(
            selector,
            { opacity: 0, y: -10, duration: fadeOut, ease: 'power2.in' },
            exitAt
          );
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

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const script = loadAndValidateScript(opts);
  const outDir = path.resolve(opts.outDir);

  fs.mkdirSync(outDir, { recursive: true });

  const audioFiles = opts.skipTts
    ? new Array(script.slides.length).fill(null)
    : synthesizeSlideAudio(script.slides, opts.voice, outDir);

  script.totalDurationSec = script.slides.reduce((sum, s) => sum + s.durationSec, 0);

  const html = buildHyperFramesHtml(script, audioFiles);
  fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
  fs.writeFileSync(path.join(outDir, 'script.json'), JSON.stringify(script, null, 2), 'utf8');

  const audioCount = audioFiles.filter(Boolean).length;
  console.log(
    `Built HyperFrames composition in ${outDir} (${script.slides.length} slides, ${formatSec(
      script.totalDurationSec,
    )}s, ${audioCount}/${script.slides.length} TTS audio tracks)`,
  );
}

main();
