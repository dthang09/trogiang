import { describe, expect, it } from 'vitest';
import {
  buildHyperFramesHtml,
  createZipBytes,
  escapeHtml,
} from '@/lib/hyperframes-template';
import type { VideoScript } from '@/lib/video-schema';

function makeSampleScript(): VideoScript {
  return {
    title: 'Ôn tập Đạo hàm & Tiếp tuyến',
    grade: '11',
    totalDurationSec: 30,
    slides: [
      {
        id: 'slide-1',
        kind: 'intro',
        heading: 'Chào mừng đến bài học',
        bullets: ['Công thức đạo hàm cơ bản', 'Ý nghĩa hình học của đạo hàm'],
        narration: 'Hôm nay chúng ta ôn tập đạo hàm và tiếp tuyến.',
        durationSec: 10,
      },
      {
        id: 'slide-2',
        kind: 'step',
        heading: 'Tính đạo hàm y = x^3',
        bullets: ['Áp dụng quy tắc lũy thừa'],
        mathFormula: "y' = 3x^2",
        narration: 'Đạo hàm của x lập phương bằng ba x bình phương.',
        durationSec: 20,
      },
    ],
  };
}

describe('hyperframes-template: escapeHtml & XSS safety (Review Focus #3)', () => {
  it('escapes &, <, >, ", and single quote characters', () => {
    expect(escapeHtml(`<script>alert("xss") & 'test'</script>`)).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;) &amp; &#39;test&#39;&lt;/script&gt;',
    );
  });

  it('escapes <script>alert(1)</script>, &, " in title, heading, bullets, mathFormula, and narration', () => {
    const xss = `<script>alert(1)</script> & "quoted" 'single'`;
    const script: VideoScript = {
      title: `Title ${xss}`,
      grade: '11',
      totalDurationSec: 20,
      slides: [
        {
          id: 's1',
          kind: 'problem',
          heading: `Heading ${xss}`,
          bullets: [`Bullet ${xss}`],
          mathFormula: `Formula ${xss}`,
          narration: `Narration ${xss}`,
          durationSec: 20,
        },
      ],
    };

    const html = buildHyperFramesHtml(script);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&amp;');
    expect(html).toContain('&quot;quoted&quot;');
    expect(html).toContain('&#39;single&#39;');
    expect(html).toContain(`Title &lt;script&gt;alert(1)&lt;/script&gt;`);
    expect(html).toContain(`<span class="word">Heading</span>`);
    expect(html).toContain(`Bullet &lt;script&gt;alert(1)&lt;/script&gt;`);
    expect(html).toContain(`Formula &lt;script&gt;alert(1)&lt;/script&gt;`);
    expect(html).toContain(`Narration &lt;script&gt;alert(1)&lt;/script&gt;`);
  });
});

describe('hyperframes-template: buildHyperFramesHtml', () => {
  it('sets 1920x1080 30fps attributes, data-duration equal to sum of slide durations, KaTeX, staggered GSAP motion, and HyperFrames hooks', () => {
    const script = makeSampleScript();
    script.totalDurationSec = 999; // ensure data-duration comes from sum of slide durations (10 + 20 = 30)
    const html = buildHyperFramesHtml(script);

    expect(html).toContain('data-width="1920"');
    expect(html).toContain('data-height="1080"');
    expect(html).toContain('data-fps="30"');
    expect(html).toContain('data-duration="30"');
    expect(html).toContain('Be+Vietnam+Pro');
    expect(html).toContain('katex.min.css');
    expect(html).toContain('stagger: 0.055');
    expect(html).toContain('clipPath');
    expect(html).toContain('gsap.timeline({ paused: true })');
    expect(html).toContain('window.__hf');
    expect(html).toContain('window.__timelines');
    expect(html).not.toContain('<audio');
  });

  it('includes <audio> elements with ids and timings when audioFiles are passed', () => {
    const script = makeSampleScript();
    const html = buildHyperFramesHtml(script, {
      audioFiles: ['assets/slide-1.mp3', null],
    });

    expect(html).toContain('<audio');
    expect(html).toContain('src="assets/slide-1.mp3"');
    expect(html).toContain('data-start="0"');
    expect(html).toContain('data-duration="10"');
    expect(html).not.toContain('assets/slide-2');
  });
});

describe('hyperframes-template: createZipBytes', () => {
  it('builds a valid PKZIP store-mode archive with local headers, UTF-8 flag, EOCD, and filenames', () => {
    const zip = createZipBytes([
      { name: 'index.html', content: '<html><body>Xin chào Toán 11</body></html>' },
      { name: 'script.json', content: JSON.stringify({ title: 'Toán 11' }) },
    ]);

    expect(zip).toBeInstanceOf(Uint8Array);
    // Starts with PKZIP local file header signature 0x50 0x4b 0x03 0x04
    expect(Array.from(zip.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    // UTF-8 general purpose bit flag 0x0800 at offset 6..7 (little-endian: 0x00, 0x08)
    expect(zip[6]! | (zip[7]! << 8)).toBe(0x0800);

    // Ends with 22-byte EOCD record starting with 0x50 0x4b 0x05 0x06
    const eocdOffset = zip.length - 22;
    expect(Array.from(zip.slice(eocdOffset, eocdOffset + 4))).toEqual([
      0x50, 0x4b, 0x05, 0x06,
    ]);
    // Total entries in EOCD (offset +10, 2 bytes LE) === 2
    expect(zip[eocdOffset + 10]! | (zip[eocdOffset + 11]! << 8)).toBe(2);

    // Contains UTF-8 filenames index.html and script.json
    const asciiView = Buffer.from(zip).toString('utf8');
    expect(asciiView).toContain('index.html');
    expect(asciiView).toContain('script.json');
  });
});
