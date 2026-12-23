import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { EventEmitter } from "events";
import * as crypto from "crypto";
import { VisualEngineServerCore } from "./VisualEngineServerCore";
import { PublishedChangeStore } from "../sync/PublishedChangeStore";
import { OverrideRegistry } from "../sync/OverrideRegistry";
import { PageDraftStore } from "../sync/PageDraftStore";

const sha256 = (value: string) => crypto.createHash("sha256").update(value, "utf-8").digest("hex");

interface FakeGitHub {
  branchContent: Map<string, string>;
  branchSha: Map<string, string>;
  requests: Array<{ method: string; url: string; body: any }>;
  pullRequest: any;
  pullRequestNumber: number;
}

function installFakeGitHub(initialContent: string): FakeGitHub {
  const fake: FakeGitHub = {
    branchContent: new Map([["main", initialContent]]),
    branchSha: new Map([["main", "base-sha"]]),
    requests: [],
    pullRequest: null,
    pullRequestNumber: 12
  };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" }
    });

  globalThis.fetch = vi.fn(async (input: string | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = (init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(String(init.body)) : null;
    fake.requests.push({ method, url, body });

    if (method === "GET" && /\/pulls\/\d+$/.test(url)) {
      if (!fake.pullRequest) return json({ message: "Not Found" }, 404);
      return json(fake.pullRequest);
    }
    if (method === "POST" && url.endsWith("/pulls")) {
      const number = fake.pullRequestNumber;
      fake.pullRequest = {
        state: "open",
        merged: false,
        base: { ref: body.base },
        head: { ref: body.head }
      };
      return json(
        { html_url: `https://github.com/example/repo/pull/${number}`, number },
        201
      );
    }
    const refMatch = url.match(/\/git\/ref\/heads\/(.+)$/);
    if (method === "GET" && refMatch) {
      const branch = decodeURIComponent(refMatch[1]);
      if (!fake.branchSha.has(branch)) return json({ message: "Not Found" }, 404);
      return json({ object: { sha: fake.branchSha.get(branch) } });
    }
    if (method === "POST" && url.endsWith("/git/refs")) {
      const name = String(body.ref).replace("refs/heads/", "");
      const baseSha = String(body.sha);
      const source = Array.from(fake.branchSha.entries()).find(([, sha]) => sha === baseSha);
      fake.branchSha.set(name, `sha-${name}`);
      fake.branchContent.set(name, source ? (fake.branchContent.get(source[0]) ?? "") : "");
      return json({ ref: body.ref, object: { sha: `sha-${name}` } }, 201);
    }
    const parsed = new URL(url);
    const idx = parsed.pathname.indexOf("/contents/");
    if (idx !== -1) {
      const filePath = decodeURIComponent(parsed.pathname.slice(idx + "/contents/".length));
      const ref = parsed.searchParams.get("ref") || "main";
      if (filePath !== "src/App.tsx") return json({ message: "Not Found" }, 404);
      if (method === "GET") {
        if (!fake.branchContent.has(ref)) return json({ message: "Not Found" }, 404);
        return json({
          content: Buffer.from(fake.branchContent.get(ref) || "", "utf-8").toString("base64"),
          sha: `sha-${ref}`
        });
      }
      if (method === "PUT") {
        const branch = String(body.branch);
        fake.branchContent.set(branch, Buffer.from(String(body.content), "base64").toString("utf-8"));
        return json({ content: { path: filePath } }, 201);
      }
      if (method === "DELETE") {
        fake.branchContent.delete(ref);
        return json({}, 200);
      }
    }
    return json({ message: "Not Found" }, 404);
  }) as typeof fetch;

  return fake;
}

function callApi(url: string, payload: Record<string, unknown>): Promise<any> {
  return new Promise((resolve) => {
    const req: any = new EventEmitter();
    req.method = "POST";
    req.url = url;
    req.headers = { host: "localhost:5173", "content-type": "application/json" };
    req.socket = { remoteAddress: "127.0.0.1" };
    const res: any = {
      statusCode: 200,
      headers: {} as Record<string, string>,
      setHeader(key: string, value: string) {
        this.headers[key] = value;
      },
      end(data: string) {
        try {
          resolve(JSON.parse(data));
        } catch {
          resolve({ raw: data });
        }
      }
    };
    Promise.resolve(VisualEngineServerCore.handleApiRequest(req, res)).catch((err) => {
      resolve({ success: false, error: String(err) });
    });
    process.nextTick(() => {
      req.emit("data", Buffer.from(JSON.stringify(payload)));
      req.emit("end");
    });
  });
}

const OLD_CODE = [
  "export function App() {",
  "  return (",
  "    <h1>Old text</h1>",
  "  );",
  "}"
].join("\n");
const VE_ID = "src/App.tsx:App:h1:3:4";
const NEW_TEXT = "New text";

describe("POST /api/visualengine/revert", () => {
  const originalFetch = globalThis.fetch;
  const savedEnv = {
    repo: process.env.GITHUB_REPO_URL,
    token: process.env.GITHUB_TOKEN,
    secret: process.env.VISUALENGINE_SECRET_KEY,
    tenant: process.env.VISUALENGINE_TENANT_ID,
    database: process.env.DATABASE_URL
  };

  beforeEach(() => {
    process.env.GITHUB_REPO_URL = "https://github.com/example/repo.git";
    process.env.GITHUB_TOKEN = "test-token";
    process.env.VISUALENGINE_SECRET_KEY = "VE_TEST_KEY_2026";
    process.env.VISUALENGINE_TENANT_ID = "revert-test-tenant";
    delete process.env.DATABASE_URL;
    PublishedChangeStore.resetForTests(true);
    OverrideRegistry.resetForTests();
    PageDraftStore.resetForTests(true);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    const restore = (key: string, value: string | undefined) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    };
    restore("GITHUB_REPO_URL", savedEnv.repo);
    restore("GITHUB_TOKEN", savedEnv.token);
    restore("VISUALENGINE_SECRET_KEY", savedEnv.secret);
    restore("VISUALENGINE_TENANT_ID", savedEnv.tenant);
    restore("DATABASE_URL", savedEnv.database);
    vi.restoreAllMocks();
  });

  async function publishOneFile(fake: FakeGitHub) {
    const result = await callApi("/api/visualengine/publish", {
      secretKey: "VE_TEST_KEY_2026",
      baseBranch: "main",
      title: "Update heading",
      note: "",
      page: "/",
      overrides: {
        [VE_ID]: { veId: VE_ID, filePath: "src/App.tsx", text: NEW_TEXT }
      }
    });
    expect(result.success).toBe(true);
    expect(result.pullRequestUrl).toContain("/pull/12");
    expect(fake.branchContent.get("main")).toBe(OLD_CODE);
    return result;
  }

  it("reverts the last published PR from its base branch and restores the old content", async () => {
    const fake = installFakeGitHub(OLD_CODE);
    const publishResult = await publishOneFile(fake);
    const newContent = fake.branchContent.get(publishResult.branch) || "";
    expect(newContent).toContain(NEW_TEXT);
    // Simulate that the base branch now holds the published change.
    fake.branchContent.set("main", newContent);

    fake.requests.length = 0;
    const revert = await callApi("/api/visualengine/revert", {
      secretKey: "VE_TEST_KEY_2026"
    });

    expect(revert.success).toBe(true);
    expect(revert.baseBranch).toBe("main");
    expect(revert.revertedPullRequestNumber).toBe(12);
    expect(String(revert.branch)).toMatch(/^visualengine\/revert-/);
    expect(revert.pullRequestUrl).toContain("/pull/12");

    // The revert branch is cut from the PR's base branch.
    const createRef = fake.requests.find(
      (item) =>
        item.method === "POST" &&
        item.url.endsWith("/git/refs") &&
        String(item.body?.ref).includes(String(revert.branch))
    );
    expect(createRef?.body.sha).toBe("base-sha");

    // The restored file matches the old content hash.
    expect(fake.branchContent.get(String(revert.branch))).toBe(OLD_CODE);
    expect(revert.files[0].filePath).toBe("src/App.tsx");
    expect(revert.files[0].oldHash).toBe(sha256(OLD_CODE));

    // The revert PR targets the same base branch.
    const openPr = fake.requests.find(
      (item) => item.method === "POST" && item.url.endsWith("/pulls")
    );
    expect(openPr?.body.base).toBe("main");
    expect(openPr?.body.head).toBe(revert.branch);
    expect(openPr?.body.title).toContain("Revert");
  });

  it("allows a revert while the base branch still has the old content", async () => {
    const fake = installFakeGitHub(OLD_CODE);
    await publishOneFile(fake);
    // The PR is still open, so the base branch still holds the old file.
    expect(fake.branchContent.get("main")).toBe(OLD_CODE);

    fake.requests.length = 0;
    const revert = await callApi("/api/visualengine/revert", {
      secretKey: "VE_TEST_KEY_2026"
    });
    expect(revert.success).toBe(true);
    expect(fake.branchContent.get(String(revert.branch))).toBe(OLD_CODE);
    expect(revert.files[0].oldHash).toBe(sha256(OLD_CODE));
  });

  it("refuses when the file changed again after the publish", async () => {
    const fake = installFakeGitHub(OLD_CODE);
    await publishOneFile(fake);
    fake.branchContent.set("main", OLD_CODE.replace("Old text", "Changed again"));

    fake.requests.length = 0;
    const revert = await callApi("/api/visualengine/revert", {
      secretKey: "VE_TEST_KEY_2026"
    });

    expect(revert.success).toBe(false);
    expect(revert.error).toContain("changed again after the publish");
    expect(
      fake.requests.some(
        (item) => item.method === "POST" && item.url.endsWith("/git/refs")
      )
    ).toBe(false);
  });

  it("gives a clear message when the last PR is already merged or closed", async () => {
    const fake = installFakeGitHub(OLD_CODE);
    await publishOneFile(fake);

    fake.pullRequest = { state: "closed", merged: true, base: { ref: "main" } };
    const merged = await callApi("/api/visualengine/revert", {
      secretKey: "VE_TEST_KEY_2026"
    });
    expect(merged.success).toBe(false);
    expect(merged.error).toContain("already merged");

    fake.pullRequest = { state: "closed", merged: false, base: { ref: "main" } };
    const closed = await callApi("/api/visualengine/revert", {
      secretKey: "VE_TEST_KEY_2026"
    });
    expect(closed.success).toBe(false);
    expect(closed.error).toContain("already closed");
  });

  it("stops with a conflict message when a third content is on the base branch", async () => {
    const fake = installFakeGitHub(OLD_CODE);
    await publishOneFile(fake);
    fake.branchContent.set("main", OLD_CODE.replace("Old text", "Third content"));
    fake.requests.length = 0;
    const revert = await callApi("/api/visualengine/revert", {
      secretKey: "VE_TEST_KEY_2026"
    });
    expect(revert.success).toBe(false);
    expect(revert.error).toContain("Conflict: src/App.tsx changed again after the publish. Revert stopped.");
    expect(fake.requests.some((item) => item.method === "POST" && item.url.endsWith("/git/refs"))).toBe(false);
  });

  it("refuses with no published change and rejects a bad key", async () => {
    installFakeGitHub(OLD_CODE);

    const none = await callApi("/api/visualengine/revert", {
      secretKey: "VE_TEST_KEY_2026"
    });
    expect(none.success).toBe(false);
    expect(none.error).toContain("No published change");

    const badKey = await callApi("/api/visualengine/revert", {
      secretKey: "wrong-key"
    });
    expect(badKey.success).toBe(false);
    expect(badKey.error).toContain("Access denied");
  });
});
