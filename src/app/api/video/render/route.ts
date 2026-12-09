import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { requireAccess } from '@/lib/auth';
import {
  buildGitHubHeaders,
  resolveGitHubRenderConfig,
} from '@/lib/github-render';
import {
  encodeScriptForDispatch,
  VideoScriptSchema,
} from '@/lib/video-schema';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

const WORKFLOW_FILE = 'render-hyperframes.yml';
const JOB_ID_PATTERN = /^[a-zA-Z0-9_-]{4,64}$/;

const RenderRequestSchema = z.object({
  script: VideoScriptSchema,
  voice: z.enum(['female', 'male']).optional().default('female'),
});

interface GitHubReleaseResponse {
  assets?: Array<{ id?: unknown; name?: unknown }>;
}

interface GitHubWorkflowRun {
  status?: string;
  conclusion?: string | null;
  html_url?: string;
  created_at?: string;
}

interface GitHubRunsResponse {
  workflow_runs?: GitHubWorkflowRun[];
}

function parseDispatchTimestampMs(jobId: string): number | null {
  const prefix = jobId.split('-')[0] ?? '';
  if (!/^[0-9a-z]+$/i.test(prefix)) return null;
  const parsed = parseInt(prefix, 36);
  // Only treat prefix as an epoch timestamp if it falls within a realistic 2023-2096 range.
  if (parsed > 1_700_000_000_000 && parsed < 4_000_000_000_000) {
    return parsed;
  }
  return null;
}

/** Dispatches the GitHub Actions HyperFrames render workflow for an authenticated teacher. */
export async function POST(req: Request): Promise<Response> {
  const accessError = requireAccess(req);
  if (accessError) {
    return accessError;
  }

  const config = resolveGitHubRenderConfig();
  if (!config.ok) {
    return config.response;
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { error: 'Dữ liệu JSON gửi lên không hợp lệ.' },
      { status: 400 },
    );
  }

  const parsed = RenderRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Kịch bản video hoặc tùy chọn giọng đọc không hợp lệ.' },
      { status: 400 },
    );
  }

  const encoded = encodeScriptForDispatch(parsed.data.script);
  if (!encoded.ok) {
    return Response.json({ error: encoded.error }, { status: 400 });
  }

  const jobId = `${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
  const dispatchUrl = `https://api.github.com/repos/${config.repo}/actions/workflows/${WORKFLOW_FILE}/dispatches`;

  try {
    const ghRes = await fetch(dispatchUrl, {
      method: 'POST',
      headers: {
        ...buildGitHubHeaders(config.token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ref: config.ref,
        inputs: {
          job_id: jobId,
          script_base64: encoded.base64,
          voice: parsed.data.voice,
        },
      }),
      signal: req.signal,
    });

    if (!ghRes.ok) {
      return Response.json(
        {
          error: `Không thể kích hoạt GitHub Actions để render video (HTTP ${ghRes.status}). Vui lòng kiểm tra GITHUB_TOKEN và workflow ${WORKFLOW_FILE}.`,
        },
        { status: 502 },
      );
    }
  } catch {
    return Response.json(
      {
        error:
          'Không thể kết nối tới GitHub Actions để render video. Vui lòng thử lại sau.',
      },
      { status: 502 },
    );
  }

  return Response.json({ jobId, status: 'queued' }, { status: 202 });
}

/** Polls GitHub Release `renders` and recent workflow runs for a HyperFrames render job. */
export async function GET(req: Request): Promise<Response> {
  const accessError = requireAccess(req);
  if (accessError) {
    return accessError;
  }

  const jobId = new URL(req.url).searchParams.get('jobId') ?? '';
  if (!JOB_ID_PATTERN.test(jobId)) {
    return Response.json({ error: 'Mã jobId không hợp lệ.' }, { status: 400 });
  }

  const config = resolveGitHubRenderConfig();
  if (!config.ok) {
    return config.response;
  }

  const expectedAssetName = `video-${jobId}.mp4`;
  const releaseUrl = `https://api.github.com/repos/${config.repo}/releases/tags/renders`;

  try {
    const releaseRes = await fetch(releaseUrl, {
      headers: buildGitHubHeaders(config.token),
      cache: 'no-store',
      signal: req.signal,
    });

    if (releaseRes.ok) {
      const release = (await releaseRes.json()) as GitHubReleaseResponse;
      const matched = release.assets?.find(
        (asset) =>
          asset.name === expectedAssetName &&
          typeof asset.id === 'number' &&
          Number.isInteger(asset.id) &&
          asset.id > 0,
      );
      if (matched && typeof matched.id === 'number') {
        return Response.json(
          {
            jobId,
            status: 'completed',
            downloadUrl: `/api/video/download?assetId=${matched.id}`,
            fileName: expectedAssetName,
          },
          { status: 200 },
        );
      }
    }
  } catch {
    return Response.json(
      {
        error:
          'Không thể kiểm tra tệp video từ GitHub Release. Vui lòng thử lại sau.',
      },
      { status: 502 },
    );
  }

  const runsUrl = `https://api.github.com/repos/${config.repo}/actions/workflows/${WORKFLOW_FILE}/runs?per_page=10`;
  try {
    const runsRes = await fetch(runsUrl, {
      headers: buildGitHubHeaders(config.token),
      cache: 'no-store',
      signal: req.signal,
    });

    if (!runsRes.ok) {
      return Response.json(
        {
          error: `Không thể kiểm tra tiến độ GitHub Actions (HTTP ${runsRes.status}).`,
        },
        { status: 502 },
      );
    }

    const runsData = (await runsRes.json()) as GitHubRunsResponse;
    const runs = runsData.workflow_runs ?? [];
    const dispatchedAtMs = parseDispatchTimestampMs(jobId);

    const matchingRuns =
      dispatchedAtMs === null
        ? runs
        : runs.filter((run) => {
            const createdMs = run.created_at ? Date.parse(run.created_at) : NaN;
            return Number.isNaN(createdMs) || createdMs >= dispatchedAtMs - 60_000;
          });

    const activeInProgress = matchingRuns.find(
      (run) => run.status === 'in_progress',
    );
    if (activeInProgress) {
      return Response.json(
        {
          jobId,
          status: 'in_progress',
          ...(activeInProgress.html_url
            ? { runUrl: activeInProgress.html_url }
            : {}),
        },
        { status: 200 },
      );
    }

    const activeQueued = matchingRuns.find((run) =>
      ['queued', 'waiting', 'pending', 'requested'].includes(run.status ?? ''),
    );
    if (activeQueued) {
      return Response.json(
        {
          jobId,
          status: 'queued',
          ...(activeQueued.html_url ? { runUrl: activeQueued.html_url } : {}),
        },
        { status: 200 },
      );
    }

    const latestRun = matchingRuns[0];
    if (
      latestRun &&
      latestRun.status === 'completed' &&
      latestRun.conclusion !== 'success'
    ) {
      return Response.json(
        {
          jobId,
          status: 'failed',
          ...(latestRun.html_url ? { runUrl: latestRun.html_url } : {}),
        },
        { status: 200 },
      );
    }

    return Response.json(
      {
        jobId,
        status: 'queued',
        ...(latestRun?.html_url ? { runUrl: latestRun.html_url } : {}),
      },
      { status: 200 },
    );
  } catch {
    return Response.json(
      {
        error:
          'Không thể kết nối tới GitHub Actions để kiểm tra tiến độ render.',
      },
      { status: 502 },
    );
  }
}
