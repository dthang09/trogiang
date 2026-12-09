import { requireAccess } from '@/lib/auth';
import {
  buildGitHubHeaders,
  resolveGitHubRenderConfig,
} from '@/lib/github-render';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

const ASSET_ID_PATTERN = /^\d+$/;

/** Proxies a rendered `.mp4` GitHub Release asset to authenticated teachers (supports private repos). */
export async function GET(req: Request): Promise<Response> {
  const accessError = requireAccess(req);
  if (accessError) {
    return accessError;
  }

  const assetId = new URL(req.url).searchParams.get('assetId') ?? '';
  if (!ASSET_ID_PATTERN.test(assetId)) {
    return Response.json(
      { error: 'Mã assetId không hợp lệ.' },
      { status: 400 },
    );
  }

  const config = resolveGitHubRenderConfig();
  if (!config.ok) {
    return config.response;
  }

  const assetUrl = `https://api.github.com/repos/${config.repo}/releases/assets/${assetId}`;

  try {
    const assetRes = await fetch(assetUrl, {
      headers: buildGitHubHeaders(config.token, 'application/octet-stream'),
      cache: 'no-store',
      signal: req.signal,
    });

    if (!assetRes.ok) {
      if (assetRes.status === 404) {
        return Response.json(
          { error: 'Không tìm thấy tệp video trên GitHub Release.' },
          { status: 404 },
        );
      }
      return Response.json(
        {
          error: `Không thể tải video từ GitHub Release (HTTP ${assetRes.status}).`,
        },
        { status: 502 },
      );
    }

    const headers = new Headers({
      'Content-Type': 'video/mp4',
      'Content-Disposition': 'attachment; filename="trogiang-video.mp4"',
      'Cache-Control': 'no-store',
    });
    const contentLength = assetRes.headers.get('content-length');
    if (contentLength) {
      headers.set('Content-Length', contentLength);
    }

    return new Response(assetRes.body, {
      status: 200,
      headers,
    });
  } catch {
    return Response.json(
      { error: 'Không thể kết nối tới GitHub để tải tệp video.' },
      { status: 502 },
    );
  }
}
