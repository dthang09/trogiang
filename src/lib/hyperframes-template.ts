import type { VideoScript, VideoSlideKind } from '@/lib/video-schema';

const SLIDE_KIND_LABELS: Record<VideoSlideKind, string> = {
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
export function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatSec(seconds: number): string {
  return Number(seconds.toFixed(3)).toString();
}

function formatGradeBadge(grade: string): string {
  const trimmed = grade.trim();
  if (/^lớp\s+/i.test(trimmed) || /^thcs$/i.test(trimmed)) {
    return trimmed;
  }
  return `Lớp ${trimmed}`;
}

/**
 * Builds a complete, self-contained 1280×720 HyperFrames HTML composition
 * with a clean slate/teal classroom style, Be Vietnam Pro font, paused GSAP
 * timeline, HyperFrames registration (`window.__timelines`, `window.__hf`),
 * captions bar, and optional `<audio>` elements per slide.
 */
export function buildHyperFramesHtml(
  script: VideoScript,
  opts?: { audioFiles?: Array<string | null> },
): string {
  const slideTimings: Array<{ index: number; start: number; duration: number }> = [];
  let cursor = 0;
  for (let i = 0; i < script.slides.length; i += 1) {
    const dur = script.slides[i]!.durationSec;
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
      const timing = slideTimings[index]!;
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

  const audioHtml = (opts?.audioFiles ?? [])
    .map((audioSrc, index) => {
      if (!audioSrc || !script.slides[index]) {
        return '';
      }
      const timing = slideTimings[index]!;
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

let crcTable: Uint32Array | null = null;

function getCrcTable(): Uint32Array {
  if (crcTable) {
    return crcTable;
  }
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  crcTable = table;
  return table;
}

function crc32(bytes: Uint8Array): number {
  const table = getCrcTable();
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = table[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Creates an uncompressed (PKZIP store-mode, method 0) archive in memory with
 * CRC32 checksums and UTF-8 filenames (`0x0800` flag). Zero external dependencies;
 * works identically in Node and browser runtimes.
 */
export function createZipBytes(
  files: Array<{ name: string; content: string | Uint8Array }>,
): Uint8Array {
  const encoder = new TextEncoder();

  interface PreparedEntry {
    nameBytes: Uint8Array;
    dataBytes: Uint8Array;
    crc: number;
    localHeaderOffset: number;
  }

  const entries: PreparedEntry[] = [];
  let localSectionSize = 0;
  let centralSectionSize = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes =
      typeof file.content === 'string' ? encoder.encode(file.content) : file.content;
    const crc = crc32(dataBytes);
    entries.push({
      nameBytes,
      dataBytes,
      crc,
      localHeaderOffset: localSectionSize,
    });
    localSectionSize += 30 + nameBytes.length + dataBytes.length;
    centralSectionSize += 46 + nameBytes.length;
  }

  const totalSize = localSectionSize + centralSectionSize + 22;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  const utf8Flag = 0x0800;
  const dosTime = 0;
  const dosDate = 0x5421; // 2022-01-01

  let offset = 0;
  for (const entry of entries) {
    // Local file header
    view.setUint32(offset, 0x04034b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, utf8Flag, true);
    view.setUint16(offset + 8, 0, true); // method 0 = store
    view.setUint16(offset + 10, dosTime, true);
    view.setUint16(offset + 12, dosDate, true);
    view.setUint32(offset + 14, entry.crc, true);
    view.setUint32(offset + 18, entry.dataBytes.length, true);
    view.setUint32(offset + 22, entry.dataBytes.length, true);
    view.setUint16(offset + 26, entry.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true);
    out.set(entry.nameBytes, offset + 30);
    offset += 30 + entry.nameBytes.length;
    out.set(entry.dataBytes, offset);
    offset += entry.dataBytes.length;
  }

  const centralDirectoryOffset = offset;
  for (const entry of entries) {
    // Central directory file header
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 20, true);
    view.setUint16(offset + 8, utf8Flag, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, dosTime, true);
    view.setUint16(offset + 14, dosDate, true);
    view.setUint32(offset + 16, entry.crc, true);
    view.setUint32(offset + 20, entry.dataBytes.length, true);
    view.setUint32(offset + 24, entry.dataBytes.length, true);
    view.setUint16(offset + 28, entry.nameBytes.length, true);
    view.setUint16(offset + 30, 0, true);
    view.setUint16(offset + 32, 0, true);
    view.setUint16(offset + 34, 0, true);
    view.setUint16(offset + 36, 0, true);
    view.setUint32(offset + 38, 0, true);
    view.setUint32(offset + 42, entry.localHeaderOffset, true);
    out.set(entry.nameBytes, offset + 46);
    offset += 46 + entry.nameBytes.length;
  }

  // End of central directory record (EOCD)
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, entries.length, true);
  view.setUint16(offset + 10, entries.length, true);
  view.setUint32(offset + 12, centralSectionSize, true);
  view.setUint32(offset + 16, centralDirectoryOffset, true);
  view.setUint16(offset + 20, 0, true);

  return out;
}
