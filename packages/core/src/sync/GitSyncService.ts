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

export interface BranchListResult {
  ok: boolean;
  branches: string[];
  defaultBranch: string;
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
   * Checks a branch name against the Git branch naming rules.
   * Rejects names that GitHub would refuse or that could break the API path.
   */
  public static isValidBranchName(name: unknown): name is string {
    if (typeof name !== "string") return false;
    const value = name.trim();
    if (value !== name) return false;
    if (value.length === 0 || value.length > 200) return false;
    if (value === "HEAD" || value === "@" || value.startsWith("-")) return false;
    if (value.startsWith("/") || value.endsWith("/") || value.includes("//")) return false;
    if (value.endsWith(".") || value.endsWith(".lock")) return false;
    if (value.includes("..") || value.includes("@{")) return false;
    // Git forbids these characters in branch names.
    if (/[\s~^:?*\[\\\x00-\x1f\x7f]/.test(value)) return false;
    return true;
  }

  /**
   * Lists the branches on GitHub, newest data first from the API.
   * Also returns the repository default branch.
   */
  public static async listBranches(): Promise<BranchListResult> {
    const repo = this.getRepository();
    if (!repo) {
      return {
        ok: false,
        branches: [],
        defaultBranch: "main",
        error: "Git provider is not configured"
      };
    }

    const base = `https://api.github.com/repos/${repo.owner}/${repo.repo}`;
    try {
      const [repoRes, branchesRes] = await Promise.all([
        this.request(base, { method: "GET" }, repo),
        this.request(`${base}/branches?per_page=100`, { method: "GET" }, repo)
      ]);

      if (branchesRes.status === 401 || branchesRes.status === 403) {
        return {
          ok: false,
          branches: [repo.baseBranch],
          defaultBranch: repo.baseBranch,
          error: `GitHub refused the branch list (HTTP ${branchesRes.status}). Check that GITHUB_TOKEN is valid and can read this repository.`
        };
      }
      if (branchesRes.status !== 200) {
        return {
          ok: false,
          branches: [repo.baseBranch],
          defaultBranch: repo.baseBranch,
          error: `Could not load branches from GitHub (HTTP ${branchesRes.status}).`
        };
      }

      const list: unknown = await branchesRes.json();
      const names = Array.isArray(list)
        ? Array.from(
            new Set(
              list
                .map((item: any) => item?.name)
                .filter((name: unknown): name is string => typeof name === "string" && name.length > 0)
            )
          )
        : [];

      let defaultBranch = repo.baseBranch;
      if (repoRes.status === 200) {
        const info: any = await repoRes.json();
        if (typeof info?.default_branch === "string" && info.default_branch.length > 0) {
          defaultBranch = info.default_branch;
        }
      }
      if (!names.includes(defaultBranch) && names.includes(repo.baseBranch)) {
        defaultBranch = repo.baseBranch;
      }

      return { ok: true, branches: names, defaultBranch };
    } catch (err: any) {
      return {
        ok: false,
        branches: [repo.baseBranch],
        defaultBranch: repo.baseBranch,
        error: err?.message || "Could not reach GitHub."
      };
    }
  }

  /**
   * Lists the files that differ between two branches.
   */
  public static async compareBranches(
    base: string,
    head: string
  ): Promise<{
    ok: boolean;
    files: Array<{ filename: string; status: string; changes: number }>;
    error?: string;
  }> {
    const repo = this.getRepository();
    if (!repo) return { ok: false, files: [], error: "Git provider is not configured" };
    const encodeRef = (ref: string) => ref.split("/").map(encodeURIComponent).join("/");
    try {
      const response = await this.request(
        `https://api.github.com/repos/${repo.owner}/${repo.repo}/compare/${encodeRef(base)}...${encodeRef(head)}?per_page=100`,
        { method: "GET" },
        repo
      );
      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          files: [],
          error: `GitHub refused the branch compare (HTTP ${response.status}). Check that GITHUB_TOKEN is valid and can read this repository.`
        };
      }
      if (response.status === 404) {
        return { ok: false, files: [], error: `Could not find base branch "${base}" or branch "${head}".` };
      }
      if (response.status !== 200) {
        return { ok: false, files: [], error: `Could not compare branches on GitHub (HTTP ${response.status}).` };
      }
      const data: any = await response.json();
      const files = Array.isArray(data?.files)
        ? data.files
            .filter((file: any) => typeof file?.filename === "string")
            .map((file: any) => ({
              filename: file.filename as string,
              status: typeof file.status === "string" ? file.status : "modified",
              changes: typeof file.changes === "number" ? file.changes : 0
            }))
        : [];
      return { ok: true, files };
    } catch (err: any) {
      return { ok: false, files: [], error: err?.message || "Could not reach GitHub." };
    }
  }

  /**
   * Checks if a branch exists on GitHub. Gives a clear error for auth and
   * network failures, so the user knows it is not a missing branch.
   */
  public static async branchExists(
    branch: string
  ): Promise<{ ok: boolean; exists: boolean; error?: string }> {
    const repo = this.getRepository();
    if (!repo) {
      return { ok: false, exists: false, error: "Git provider is not configured" };
    }
    try {
      const response = await this.request(
        `https://api.github.com/repos/${repo.owner}/${repo.repo}/git/ref/heads/${encodeURIComponent(branch)}`,
        { method: "GET" },
        repo
      );
      if (response.status === 200) return { ok: true, exists: true };
      if (response.status === 404) return { ok: true, exists: false };
      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          exists: false,
          error: `GitHub refused the branch check (HTTP ${response.status}). Check that GITHUB_TOKEN is valid and can read this repository.`
        };
      }
      return {
        ok: false,
        exists: false,
        error: `Could not check branch "${branch}" on GitHub (HTTP ${response.status}).`
      };
    } catch (err: any) {
      return {
        ok: false,
        exists: false,
        error: err?.message || "Could not reach GitHub."
      };
    }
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
   * Reads one pull request and its state from GitHub.
   */
  public static async getPullRequest(
    number: number
  ): Promise<{
    ok: boolean;
    state?: "open" | "closed";
    merged?: boolean;
    baseBranch?: string;
    error?: string;
  }> {
    const repo = this.getRepository();
    if (!repo) return { ok: false, error: "Git provider is not configured" };
    if (!Number.isInteger(number) || number <= 0) {
      return { ok: false, error: "Invalid pull request number" };
    }
    try {
      const response = await this.request(
        `https://api.github.com/repos/${repo.owner}/${repo.repo}/pulls/${number}`,
        { method: "GET" },
        repo
      );
      if (response.status === 404) {
        return { ok: false, error: `Pull request #${number} was not found on GitHub.` };
      }
      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          error: `GitHub refused the pull request check (HTTP ${response.status}). Check that GITHUB_TOKEN is valid and can read this repository.`
        };
      }
      if (response.status !== 200) {
        return {
          ok: false,
          error: `Could not read pull request #${number} from GitHub (HTTP ${response.status}).`
        };
      }
      const data: any = await response.json();
      const state: "open" | "closed" = data?.state === "closed" ? "closed" : "open";
      const merged = data?.merged === true || Boolean(data?.merged_at);
      const baseBranch =
        typeof data?.base?.ref === "string" && data.base.ref.length > 0
          ? data.base.ref
          : undefined;
      return { ok: true, state, merged, baseBranch };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Could not reach GitHub." };
    }
  }

  /**
   * Deletes one file on a branch. Used when a revert removes a file that the
   * publish added.
   */
  public static async deleteFile(
    filePath: string,
    commitMessage: string,
    options: { branch?: string; createBranchFrom?: string } = {}
  ): Promise<GitResult> {
    const repo = this.getRepository();
    if (!repo) return { ok: false, error: "Git provider is not configured" };
    const branch = options.branch || repo.baseBranch;

    if (options.branch && options.branch !== repo.baseBranch) {
      const branchResult = await this.ensureBranch(options.branch, options.createBranchFrom);
      if (!branchResult.ok) return branchResult;
    }

    try {
      const current = await this.request(
        this.contentsUrl(repo, filePath, branch),
        { method: "GET" },
        repo
      );
      if (current.status === 404) return { ok: true };
      if (current.status !== 200) {
        return { ok: false, error: `Could not read file (HTTP ${current.status})` };
      }
      const data: any = await current.json();
      const remove = await this.request(
        this.contentsUrl(repo, filePath),
        {
          method: "DELETE",
          body: JSON.stringify({
            message: commitMessage,
            sha: data.sha,
            branch
          })
        },
        repo
      );
      if (remove.status === 200 || remove.status === 204) {
        console.log(`[GitSync] Deleted ${filePath} on ${repo.owner}/${repo.repo} [${branch}]`);
        return { ok: true };
      }
      return { ok: false, error: `GitHub delete failed (HTTP ${remove.status})` };
    } catch (err: any) {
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
