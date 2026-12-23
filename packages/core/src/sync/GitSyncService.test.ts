import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { GitSyncService } from "./GitSyncService";

describe("GitSyncService GitHub branch calls", () => {
  const originalFetch = globalThis.fetch.bind(globalThis);
  const savedEnv = {
    repo: process.env.GITHUB_REPO_URL,
    token: process.env.GITHUB_TOKEN,
    branch: process.env.GITHUB_BRANCH
  };

  beforeEach(() => {
    process.env.GITHUB_REPO_URL = "https://github.com/example/repo.git";
    process.env.GITHUB_TOKEN = "test-token";
    delete process.env.GITHUB_BRANCH;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (savedEnv.repo === undefined) delete process.env.GITHUB_REPO_URL;
    else process.env.GITHUB_REPO_URL = savedEnv.repo;
    if (savedEnv.token === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = savedEnv.token;
    if (savedEnv.branch === undefined) delete process.env.GITHUB_BRANCH;
    else process.env.GITHUB_BRANCH = savedEnv.branch;
    vi.restoreAllMocks();
  });

  function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" }
    });
  }

  it("listBranches returns branch names and the GitHub default branch", async () => {
    globalThis.fetch = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.endsWith("/branches?per_page=100")) {
        return jsonResponse([{ name: "main" }, { name: "develop" }, { name: "develop" }]);
      }
      if (u.endsWith("/repos/example/repo")) {
        return jsonResponse({ default_branch: "develop" });
      }
      return jsonResponse({}, 404);
    }) as typeof fetch;

    const result = await GitSyncService.listBranches();
    expect(result.ok).toBe(true);
    expect(result.branches).toEqual(["main", "develop"]);
    expect(result.defaultBranch).toBe("develop");
  });

  it("listBranches gives a clear error when GitHub refuses the token", async () => {
    let calls = 0;
    globalThis.fetch = vi.fn(async () => {
      calls += 1;
      return jsonResponse({ message: "Bad credentials" }, 401);
    }) as typeof fetch;

    const result = await GitSyncService.listBranches();
    expect(result.ok).toBe(false);
    expect(result.branches).toEqual(["main"]);
    expect(result.error).toContain("HTTP 401");
    expect(result.error).toContain("GITHUB_TOKEN");
    expect(calls).toBeGreaterThan(0);
  });

  it("branchExists reports existing, missing and refused branches", async () => {
    let status = 200;
    globalThis.fetch = vi.fn(async () => jsonResponse({}, status)) as typeof fetch;

    status = 200;
    await expect(GitSyncService.branchExists("main")).resolves.toEqual({ ok: true, exists: true });

    status = 404;
    await expect(GitSyncService.branchExists("nope")).resolves.toEqual({ ok: true, exists: false });

    status = 401;
    const refused = await GitSyncService.branchExists("main");
    expect(refused.ok).toBe(false);
    expect(refused.exists).toBe(false);
    expect(refused.error).toContain("GITHUB_TOKEN");
  });

  it("openPullRequest sends the picked base branch", async () => {
    let sentBody: any = null;
    globalThis.fetch = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      sentBody = JSON.parse(String(init?.body));
      return jsonResponse({ html_url: "https://github.com/example/repo/pull/1", number: 1 }, 201);
    }) as typeof fetch;

    const pr = await GitSyncService.openPullRequest(
      "visualengine/publish-1",
      "release/2.0",
      "Update hero heading",
      "Note for reviewers\n\nAutomated visual edits"
    );
    expect(pr).toEqual({ url: "https://github.com/example/repo/pull/1", number: 1 });
    expect(sentBody.base).toBe("release/2.0");
    expect(sentBody.head).toBe("visualengine/publish-1");
    expect(sentBody.title).toBe("Update hero heading");
    expect(sentBody.body).toContain("Note for reviewers");
  });
});
