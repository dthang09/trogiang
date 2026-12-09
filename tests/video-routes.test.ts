import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccessToken } from '@/lib/auth';
import * as geminiJsonModule from '@/lib/gemini-json';
import type { VideoScript } from '@/lib/video-schema';
import { POST as postScript } from '@/app/api/video/script/route';
import {
  GET as getRender,
  POST as postRender,
} from '@/app/api/video/render/route';
import { GET as getDownload } from '@/app/api/video/download/route';

function makeAuthCookie(): string {
  const token = createAccessToken(process.env.ACCESS_CODE || 'secret');
  return `tg_access=${token}`;
}

function makeScriptRequest(body: unknown, authenticated = true): Request {
  return new Request('http://localhost/api/video/script', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(authenticated ? { cookie: makeAuthCookie() } : {}),
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function makeRenderPostRequest(body: unknown, authenticated = true): Request {
  return new Request('http://localhost/api/video/render', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(authenticated ? { cookie: makeAuthCookie() } : {}),
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function makeRenderGetRequest(query: string, authenticated = true): Request {
  return new Request(`http://localhost/api/video/render${query}`, {
    method: 'GET',
    headers: authenticated ? { cookie: makeAuthCookie() } : {},
  });
}

function makeDownloadRequest(query: string, authenticated = true): Request {
  return new Request(`http://localhost/api/video/download${query}`, {
    method: 'GET',
    headers: authenticated ? { cookie: makeAuthCookie() } : {},
  });
}

const validScriptRequestBody = {
  problemText: 'Giải phương trình $x^2 - 5x + 6 = 0$',
  files: [],
  grade: '10',
  studentLevel: 'very_weak' as const,
  modelChoice: 'fast' as const,
};

const sampleScript: VideoScript = {
  title: 'Giải phương trình bậc hai',
  grade: '10',
  totalDurationSec: 60,
  slides: [
    {
      id: 'slide-1',
      kind: 'intro',
      heading: 'Mục tiêu bài học',
      bullets: ['Nhận dạng phương trình bậc hai'],
      narration: 'Chào các em, hôm nay chúng ta cùng giải phương trình bậc hai.',
      durationSec: 12,
    },
    {
      id: 'slide-2',
      kind: 'problem',
      heading: 'Đề bài',
      bullets: ['Giải x^2 - 5x + 6 = 0'],
      mathFormula: 'x^2 - 5x + 6 = 0',
      narration: 'Đề bài yêu cầu giải x bình phương trừ năm x cộng sáu bằng không.',
      durationSec: 16,
    },
    {
      id: 'slide-3',
      kind: 'step',
      heading: 'Tính Delta',
      bullets: ['a = 1, b = -5, c = 6', 'Delta = 1 > 0'],
      mathFormula: '\\Delta = (-5)^2 - 4\\cdot 1\\cdot 6 = 1',
      narration: 'Ta tính biệt thức Delta bằng một lớn hơn không.',
      durationSec: 18,
    },
    {
      id: 'slide-4',
      kind: 'recap',
      heading: 'Kết luận',
      bullets: ['x = 2 hoặc x = 3'],
      narration: 'Vậy phương trình có hai nghiệm là hai và ba.',
      durationSec: 14,
    },
  ],
};

describe('Video API Routes', () => {
  const prevAccessCode = process.env.ACCESS_CODE;
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const prevGithubToken = process.env.GITHUB_TOKEN;
  const prevGithubRepo = process.env.GITHUB_REPO;
  const prevGithubRef = process.env.GITHUB_REF_BRANCH;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.ACCESS_CODE = 'secret';
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;

    if (prevAccessCode !== undefined) process.env.ACCESS_CODE = prevAccessCode;
    else delete process.env.ACCESS_CODE;

    if (prevGeminiKey !== undefined) process.env.GEMINI_API_KEY = prevGeminiKey;
    else delete process.env.GEMINI_API_KEY;

    if (prevGithubToken !== undefined) process.env.GITHUB_TOKEN = prevGithubToken;
    else delete process.env.GITHUB_TOKEN;

    if (prevGithubRepo !== undefined) process.env.GITHUB_REPO = prevGithubRepo;
    else delete process.env.GITHUB_REPO;

    if (prevGithubRef !== undefined) process.env.GITHUB_REF_BRANCH = prevGithubRef;
    else delete process.env.GITHUB_REF_BRANCH;
  });

  describe('POST /api/video/script', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await postScript(makeScriptRequest(validScriptRequestBody, false));
      expect(res.status).toBe(401);
    });

    it('returns 400 on malformed JSON or empty input', async () => {
      const malformedRes = await postScript(makeScriptRequest('{bad-json'));
      expect(malformedRes.status).toBe(400);

      const emptyRes = await postScript(
        makeScriptRequest({
          ...validScriptRequestBody,
          problemText: '   ',
          files: [],
        }),
      );
      expect(emptyRes.status).toBe(400);
    });

    it('returns 429 with code RATE_LIMITED when Gemini rate-limits', async () => {
      vi.spyOn(geminiJsonModule, 'runGeminiJsonTool').mockResolvedValue({
        ok: false,
        status: 429,
        code: 'RATE_LIMITED',
        error: 'API Gemini đang quá tải hoặc vượt giới hạn (429).',
      });

      const res = await postScript(makeScriptRequest(validScriptRequestBody));
      expect(res.status).toBe(429);
      const json = (await res.json()) as { code?: string; error?: string };
      expect(json.code).toBe('RATE_LIMITED');
      expect(json.error).toBeTruthy();
    });

    it('returns 200 with parsed VideoScript JSON on mocked success', async () => {
      const spy = vi
        .spyOn(geminiJsonModule, 'runGeminiJsonTool')
        .mockResolvedValue({ ok: true, data: sampleScript });

      const res = await postScript(makeScriptRequest(validScriptRequestBody));
      expect(res.status).toBe(200);
      const json = (await res.json()) as VideoScript;
      expect(json).toEqual(sampleScript);
      expect(spy).toHaveBeenCalledOnce();
    });
  });

  describe('POST /api/video/render', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await postRender(
        makeRenderPostRequest({ script: sampleScript, voice: 'female' }, false),
      );
      expect(res.status).toBe(401);
    });

    it('returns 503 with setup guide when GITHUB_TOKEN or GITHUB_REPO is unset (Review Focus #1)', async () => {
      delete process.env.GITHUB_TOKEN;
      delete process.env.GITHUB_REPO;

      const resBothMissing = await postRender(
        makeRenderPostRequest({ script: sampleScript }),
      );
      expect(resBothMissing.status).toBe(503);
      const json1 = (await resBothMissing.json()) as { error?: string };
      expect(json1.error).toContain('GITHUB_TOKEN');
      expect(json1.error).toContain('GITHUB_REPO');

      process.env.GITHUB_TOKEN = 'ghp_test_token';
      delete process.env.GITHUB_REPO;
      const resRepoMissing = await postRender(
        makeRenderPostRequest({ script: sampleScript }),
      );
      expect(resRepoMissing.status).toBe(503);
    });

    it('returns 400 when script exceeds 50 KB base64 limit (Review Focus #1)', async () => {
      process.env.GITHUB_TOKEN = 'ghp_test_token';
      process.env.GITHUB_REPO = 'dthang09/trogiang';

      const oversizedScript: VideoScript = {
        ...sampleScript,
        slides: [
          {
            ...sampleScript.slides[0],
            narration: 'Giải thích rất chi tiết '.repeat(2200),
          },
        ],
      };

      const res = await postRender(
        makeRenderPostRequest({ script: oversizedScript, voice: 'female' }),
      );
      expect(res.status).toBe(400);
      const json = (await res.json()) as { error?: string };
      expect(json.error).toMatch(/50[.,_]?000|quá lớn/i);
    });

    it('returns 202 with { jobId, status: "queued" } when GitHub workflow_dispatch succeeds', async () => {
      process.env.GITHUB_TOKEN = 'ghp_test_token';
      process.env.GITHUB_REPO = 'dthang09/trogiang';

      const fetchMock = vi.fn().mockResolvedValue(
        new Response(null, { status: 204 }),
      );
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      const res = await postRender(
        makeRenderPostRequest({ script: sampleScript, voice: 'male' }),
      );
      expect(res.status).toBe(202);
      const json = (await res.json()) as { jobId?: string; status?: string };
      expect(json.status).toBe('queued');
      expect(json.jobId).toMatch(/^[a-zA-Z0-9_-]{4,64}$/);

      expect(fetchMock).toHaveBeenCalledOnce();
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(
        'https://api.github.com/repos/dthang09/trogiang/actions/workflows/render-hyperframes.yml/dispatches',
      );
      expect(init.method).toBe('POST');
      const body = JSON.parse(String(init.body)) as {
        ref: string;
        inputs: { job_id: string; script_base64: string; voice: string };
      };
      expect(body.ref).toBe('main');
      expect(body.inputs.job_id).toBe(json.jobId);
      expect(body.inputs.voice).toBe('male');
      expect(body.inputs.script_base64.length).toBeGreaterThan(0);
    });
  });

  describe('GET /api/video/render', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await getRender(makeRenderGetRequest('?jobId=abc123', false));
      expect(res.status).toBe(401);
    });

    it('returns 400 on missing or invalid jobId', async () => {
      process.env.GITHUB_TOKEN = 'ghp_test_token';
      process.env.GITHUB_REPO = 'dthang09/trogiang';

      const missingRes = await getRender(makeRenderGetRequest(''));
      expect(missingRes.status).toBe(400);

      const badRes = await getRender(makeRenderGetRequest('?jobId=../evil'));
      expect(badRes.status).toBe(400);
    });

    it('returns 200 completed with downloadUrl when renders release contains video-<jobId>.mp4', async () => {
      process.env.GITHUB_TOKEN = 'ghp_test_token';
      process.env.GITHUB_REPO = 'dthang09/trogiang';
      const jobId = 'm5x9z-a1b2c3d4';

      const fetchMock = vi.fn().mockResolvedValueOnce(
        Response.json({
          assets: [
            { id: 999, name: 'video-other.mp4' },
            { id: 12345, name: `video-${jobId}.mp4` },
          ],
        }),
      );
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      const res = await getRender(makeRenderGetRequest(`?jobId=${jobId}`));
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        jobId?: string;
        status?: string;
        downloadUrl?: string;
        fileName?: string;
      };
      expect(json).toEqual({
        jobId,
        status: 'completed',
        downloadUrl: '/api/video/download?assetId=12345',
        fileName: `video-${jobId}.mp4`,
      });
    });

    it('returns in_progress / queued / failed from workflow runs when asset is not yet published', async () => {
      process.env.GITHUB_TOKEN = 'ghp_test_token';
      process.env.GITHUB_REPO = 'dthang09/trogiang';
      const jobId = `${Date.now().toString(36)}-a1b2c3d4`;

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 404 }))
        .mockResolvedValueOnce(
          Response.json({
            workflow_runs: [
              {
                id: 777,
                display_title: `Render HyperFrames [${jobId}]`,
                status: 'in_progress',
                conclusion: null,
                html_url: 'https://github.com/dthang09/trogiang/actions/runs/777',
                created_at: new Date().toISOString(),
              },
            ],
          }),
        );
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      const res = await getRender(makeRenderGetRequest(`?jobId=${jobId}`));
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        jobId?: string;
        status?: string;
        runUrl?: string;
      };
      expect(json).toEqual({
        jobId,
        status: 'in_progress',
        runUrl: 'https://github.com/dthang09/trogiang/actions/runs/777',
      });
    });

    it('correlates workflow runs by jobId in display_title/name and ignores unrelated failed runs', async () => {
      process.env.GITHUB_TOKEN = 'ghp_test_token';
      process.env.GITHUB_REPO = 'dthang09/trogiang';
      const jobId = 'abc1234';

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 404 }))
        .mockResolvedValueOnce(
          Response.json({
            workflow_runs: [
              {
                id: 888,
                name: 'Render HyperFrames [other999]',
                display_title: 'Render HyperFrames [other999]',
                status: 'completed',
                conclusion: 'failure',
                html_url: 'https://github.com/dthang09/trogiang/actions/runs/888',
              },
              {
                id: 889,
                name: 'Render HyperFrames [abc1234]',
                display_title: 'Render HyperFrames [abc1234]',
                status: 'in_progress',
                conclusion: null,
                html_url: 'https://github.com/dthang09/trogiang/actions/runs/889',
              },
            ],
          }),
        );
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      const res = await getRender(makeRenderGetRequest(`?jobId=${jobId}`));
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        jobId?: string;
        status?: string;
        runUrl?: string;
      };
      expect(json).toEqual({
        jobId,
        status: 'in_progress',
        runUrl: 'https://github.com/dthang09/trogiang/actions/runs/889',
      });
    });

    it('returns failed with actionable error when matched run succeeded but release asset is missing', async () => {
      process.env.GITHUB_TOKEN = 'ghp_test_token';
      process.env.GITHUB_REPO = 'dthang09/trogiang';
      const jobId = 'abc1234';

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(Response.json({ assets: [] }))
        .mockResolvedValueOnce(
          Response.json({
            workflow_runs: [
              {
                id: 901,
                display_title: 'Render HyperFrames [abc1234]',
                status: 'completed',
                conclusion: 'success',
                html_url: 'https://github.com/dthang09/trogiang/actions/runs/901',
              },
            ],
          }),
        );
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      const res = await getRender(makeRenderGetRequest(`?jobId=${jobId}`));
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        jobId?: string;
        status?: string;
        error?: string;
        runUrl?: string;
      };
      expect(json).toEqual({
        jobId,
        status: 'failed',
        error:
          'Workflow đã chạy xong nhưng không tìm thấy tệp video đầu ra. Vui lòng kiểm tra log trên GitHub Actions.',
        runUrl: 'https://github.com/dthang09/trogiang/actions/runs/901',
      });
    });
  });

  describe('GET /api/video/download', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await getDownload(makeDownloadRequest('?assetId=12345', false));
      expect(res.status).toBe(401);
    });

    it('returns 400 on missing or non-numeric assetId (e.g. ../secret)', async () => {
      process.env.GITHUB_TOKEN = 'ghp_test_token';
      process.env.GITHUB_REPO = 'dthang09/trogiang';

      const missingRes = await getDownload(makeDownloadRequest(''));
      expect(missingRes.status).toBe(400);

      const traversalRes = await getDownload(
        makeDownloadRequest('?assetId=../secret'),
      );
      expect(traversalRes.status).toBe(400);
    });

    it('streams .mp4 from GitHub Release asset with Bearer token and octet-stream Accept (Review Focus #2)', async () => {
      process.env.GITHUB_TOKEN = 'ghp_secret_token';
      process.env.GITHUB_REPO = 'dthang09/trogiang';

      const fakeMp4Bytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
      const fetchMock = vi.fn().mockResolvedValueOnce(
        new Response(fakeMp4Bytes, {
          status: 200,
          headers: { 'content-length': String(fakeMp4Bytes.byteLength) },
        }),
      );
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      const res = await getDownload(makeDownloadRequest('?assetId=12345'));
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('video/mp4');
      expect(res.headers.get('content-disposition')).toContain('trogiang-video.mp4');

      const body = new Uint8Array(await res.arrayBuffer());
      expect(body).toEqual(fakeMp4Bytes);

      expect(fetchMock).toHaveBeenCalledOnce();
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(
        'https://api.github.com/repos/dthang09/trogiang/releases/assets/12345',
      );
      const headers = new Headers(init.headers);
      expect(headers.get('accept')).toBe('application/octet-stream');
      expect(headers.get('authorization')).toBe('Bearer ghp_secret_token');
    });
  });
});
