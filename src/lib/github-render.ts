const GITHUB_REPO_PATTERN = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;

const MISSING_GITHUB_CONFIG_ERROR =
  'Chưa cấu hình GITHUB_TOKEN và GITHUB_REPO trên Vercel để render HyperFrames. Bạn vẫn có thể tải project .zip hoặc dùng Chế độ Nhanh.';

export type GitHubRenderConfigResult =
  | { ok: true; token: string; repo: string; ref: string }
  | { ok: false; response: Response };

/**
 * Validates server-side GitHub Actions configuration (`GITHUB_TOKEN` and `GITHUB_REPO`
 * in `owner/repo` format), failing cleanly with 503 if unconfigured.
 */
export function resolveGitHubRenderConfig(): GitHubRenderConfigResult {
  const token = process.env.GITHUB_TOKEN?.trim() ?? '';
  const repo = process.env.GITHUB_REPO?.trim() ?? '';

  if (!token || !repo || !GITHUB_REPO_PATTERN.test(repo)) {
    return {
      ok: false,
      response: Response.json(
        { error: MISSING_GITHUB_CONFIG_ERROR },
        { status: 503 },
      ),
    };
  }

  const ref = process.env.GITHUB_REF_BRANCH?.trim() || 'main';
  return { ok: true, token, repo, ref };
}

/** Builds standard GitHub REST API headers without exposing secrets to clients. */
export function buildGitHubHeaders(
  token: string,
  accept = 'application/vnd.github+json',
): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: accept,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'trogiang-ai',
  };
}
