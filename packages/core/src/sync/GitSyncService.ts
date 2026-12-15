import { getSecret, loadConfig } from "../config/config";

export interface GitRepository {
  owner: string;
  repo: string;
  token: string;
  baseBranch: string;
}

export interface GitResult {
  ok: boolean;
  error?: string;
}

const RETRY_STATUSES = [429, 500, 502, 503, 504];
const MAX_ATTEMPTS = 3;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class GitSyncService {
  /**
   * Reads the GitHub repository settings from the config and the environment.
   */
  public static getRepository(): GitRepository | null {
    const config = loadConfig();
    if (config.git && config.git.provider !== "github") return null;

    const repoUrlEnvVar = config.git?.repoUrlEnvVar || "GITHUB_REPO_URL";
    const tokenEnvVar = config.git?.tokenEnvVar || "GITHUB_TOKEN";
    const branch = config.git?.branch || getSecret("GITHUB_BRANCH") || "main";

    const repoUrl = getSecret(repoUrlEnvVar);
    const token = getSecret(tokenEnvVar);
    if (!repoUrl || !token) return null;

    const match = repoUrl.match(/github\.com[/:]([^/]+)\/([^/.]+)/);
    if (!match) return null;

    return { owner: match[1], repo: match[2], token, baseBranch: branch };
  }

  /**
   * Fetch with retry and exponential backoff. Git hosting limits requests,
   * so a single failure must not lose a publish.
   */
  private static async request(
    url: string,
    init: RequestInit,
    repo: GitRepository,
    attempts = MAX_ATTEMPTS
  ): Promise<Response> {
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const response = await fetch(url, {
          ...init,
          headers: {
            Authorization: `token ${repo.token}`,
            Accept: "application/vnd.github.v3+json",
            "Content-Type": "application/json",
            ...(init.headers as Record<string, string> | undefined)
          }
        });

        if (!RETRY_STATUSES.includes(response.status) || attempt === attempts) {
          return response;
        }

        const retryAfter = Number(response.headers.get("retry-after"));
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : 250 * Math.pow(2, attempt);
        console.warn(
          `[GitSync] GitHub returned ${response.status}. Retry ${attempt}/${attempts} in ${waitMs} ms.`
        );
        await sleep(waitMs);
      } catch (err) {
        lastError = err;
        if (attempt === attempts) break;
        const waitMs = 250 * Math.pow(2, attempt);
        console.warn(`[GitSync] Request failed. Retry ${attempt}/${attempts} in ${waitMs} ms.`);
        await sleep(waitMs);
      }
    }

    if (lastError instanceof Error) throw lastError;
    throw new Error("GitHub request failed after all retries");
  }

  private static contentsUrl(repo: GitRepository, filePath: string, ref?: string): string {
    const encodedPath = filePath
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/");
    const base = `https://api.github.com/repos/${repo.owner}/${repo.repo}/contents/${encodedPath}`;
    return ref ? `${base}?ref=${encodeURIComponent(ref)}` : base;
  }

  /**
   * Reads a file from the repository at a branch.
   */
  public static async getFileContent(filePath: string, ref?: string): Promise<string | null> {
    const repo = this.getRepository();
    if (!repo) return null;

    try {
      const response = await this.request(
        this.contentsUrl(repo, filePath, ref || repo.baseBranch),
        { method: "GET" },
        repo
      );
      if (response.status !== 200) return null;

      const data: any = await response.json();
      return Buffer.from(data.content, "base64").toString("utf-8");
    } catch (err: any) {
      console.error("[GitSync] Failed to fetch file content:", err.message);
      return null;
    }
  }

  /**
   * Searches .tsx/.jsx files on GitHub (for serverless environments where local source files
   * are not on disk) to locate the file containing a JSX text literal.
   */
  public static async findSourceFileByText(
    oldText: string,
    ref?: string
  ): Promise<{ filePath: string; content: string } | null> {
    const repo = this.getRepository();
    const trimmed = oldText.trim();
    if (!repo || !trimmed) return null;

    const branch = ref || repo.baseBranch;
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`>\\s*${escaped}\\s*<`);

    try {
      const treeRes = await this.request(
        `https://api.github.com/repos/${repo.owner}/${repo.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
        { method: "GET" },
        repo
      );
      if (treeRes.status !== 200) return null;
      const treeData: any = await treeRes.json();
      const candidates = (treeData.tree || []).filter(
        (item: any) =>
          item.type === "blob" &&
          typeof item.path === "string" &&
          /\.(tsx|jsx)$/.test(item.path) &&
          !item.path.includes("node_modules/") &&
          !item.path.startsWith(".")
      );

      for (const item of candidates) {
        const content = await this.getFileContent(item.path, branch);
        if (content && regex.test(content)) {
          return { filePath: item.path, content };
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Creates a branch from the base branch. Returns true when it exists or was created.
   */
  public static async ensureBranch(branch: string, fromBranch?: string): Promise<GitResult> {
    const repo = this.getRepository();
    if (!repo) return { ok: false, error: "Git provider is not configured" };

    const base = fromBranch || repo.baseBranch;
    try {
      const baseRef = await this.request(
        `https://api.github.com/repos/${repo.owner}/${repo.repo}/git/ref/heads/${encodeURIComponent(base)}`,
        { method: "GET" },
        repo
      );
      if (baseRef.status !== 200) {
        return { ok: false, error: `Base branch "${base}" not found` };
      }
      const baseData: any = await baseRef.json();

      const create = await this.request(
        `https://api.github.com/repos/${repo.owner}/${repo.repo}/git/refs`,
        {
          method: "POST",
          body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: baseData.object.sha })
        },
        repo
      );

      // 201 = created. 422 = already exists, which is fine.
      if (create.status === 201 || create.status === 422) return { ok: true };
      return { ok: false, error: `Could not create branch (HTTP ${create.status})` };
    } catch (err: any) {
      return { ok: false, error: err.message };
    }
  }

  /**
   * Commits one file. Retries the whole call, so a lost response is safe.
   */
  public static async commitFileChange(
    filePath: string,
    newContent: string,
    commitMessage: string,
    options: { branch?: string; createBranchFrom?: string } = {}
  ): Promise<GitResult> {
    const repo = this.getRepository();
    if (!repo) {
      console.warn("[GitSync] Git configuration is missing. Skipping commit.");
      return { ok: false, error: "Git provider is not configured" };
    }

    const branch = options.branch || repo.baseBranch;

    if (options.branch && options.branch !== repo.baseBranch) {
      const branchResult = await this.ensureBranch(options.branch, options.createBranchFrom);
      if (!branchResult.ok) return branchResult;
    }

    try {
      const current = await this.request(this.contentsUrl(repo, filePath, branch), { method: "GET" }, repo);
      let sha: string | undefined;
      if (current.status === 200) {
        const data: any = await current.json();
        sha = data.sha;
      } else if (current.status !== 404) {
        return { ok: false, error: `Could not read file (HTTP ${current.status})` };
      }

      const put = await this.request(
        this.contentsUrl(repo, filePath),
        {
          method: "PUT",
          body: JSON.stringify({
            message: commitMessage,
            content: Buffer.from(newContent, "utf-8").toString("base64"),
            sha,
            branch
          })
        },
        repo
      );

      if (put.status === 200 || put.status === 201) {
        console.log(
          `[GitSync] Committed ${filePath} to ${repo.owner}/${repo.repo} [${branch}]`
        );
        return { ok: true };
      }

      const errorText = await put.text();
      console.error(`[GitSync] GitHub commit failed with status ${put.status}: ${errorText}`);
      return { ok: false, error: `GitHub commit failed (HTTP ${put.status})` };
    } catch (err: any) {
      console.error("[GitSync] GitHub API request error:", err.message);
      return { ok: false, error: err.message };
    }
  }

  /**
   * Opens a pull request from the publish branch into the base branch.
   */
  public static async openPullRequest(
    headBranch: string,
    baseBranch: string,
    title: string,
    body: string
  ): Promise<{ url: string; number: number } | null> {
    const repo = this.getRepository();
    if (!repo) return null;

    try {
      const response = await this.request(
        `https://api.github.com/repos/${repo.owner}/${repo.repo}/pulls`,
        {
          method: "POST",
          body: JSON.stringify({ title, head: headBranch, base: baseBranch, body })
        },
        repo
      );

      if (response.status === 201) {
        const data: any = await response.json();
        console.log(`[GitSync] Pull request opened: ${data.html_url}`);
        return { url: data.html_url, number: data.number };
      }

      const errorText = await response.text();
      // 422 often means "a pull request already exists".
      console.warn(`[GitSync] Pull request not created (HTTP ${response.status}): ${errorText}`);
      return null;
    } catch (err: any) {
      console.error("[GitSync] Failed to open pull request:", err.message);
      return null;
    }
  }
}
