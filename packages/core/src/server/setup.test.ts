import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { EventEmitter } from "events";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { VisualEngineServerCore } from "./VisualEngineServerCore";
import { mergeEnvContent, validateSetupPayload, writeEnvFile } from "./setupEnv";
import { buildSetupPrompt } from "../components/setupPrompt";

function callApi(
  url: string,
  payload: Record<string, unknown>,
  host = "localhost:5173"
): Promise<{ statusCode: number; data: any }> {
  return new Promise((resolve) => {
    const req: any = new EventEmitter();
    req.method = "POST";
    req.url = url;
    req.headers = { host, "content-type": "application/json" };
    req.socket = { remoteAddress: "127.0.0.1" };
    const res: any = {
      statusCode: 200,
      headers: {} as Record<string, string>,
      setHeader(key: string, value: string) {
        this.headers[key] = value;
      },
      end(data: string) {
        let parsed: any = { raw: data };
        try {
          parsed = JSON.parse(data);
        } catch {}
        resolve({ statusCode: this.statusCode, data: parsed });
      }
    };
    Promise.resolve(VisualEngineServerCore.handleApiRequest(req, res)).catch((err) => {
      resolve({ statusCode: 500, data: { success: false, error: String(err) } });
    });
    process.nextTick(() => {
      req.emit("data", Buffer.from(JSON.stringify(payload)));
      req.emit("end");
    });
  });
}

const VALID = {
  secretKey: "VE_TEST_KEY_2026",
  repoUrl: "https://github.com/example/repo",
  token: "ghp_setup_secret_token_123",
  aiProvider: "openai",
  aiKey: "sk_setup_secret_ai_key_456"
};

describe("setup env helpers", () => {
  it("names the field that is missing or wrong", () => {
    expect(validateSetupPayload({ token: "t", aiProvider: "openai", aiKey: "k" })).toEqual({
      ok: false,
      field: "repoUrl",
      error: "Repository URL is required."
    });
    expect(validateSetupPayload({ repoUrl: "not a url", token: "t", aiProvider: "openai", aiKey: "k" })).toEqual({
      ok: false,
      field: "repoUrl",
      error: "Repository URL must look like https://github.com/owner/repo."
    });
    const noToken = validateSetupPayload({
      repoUrl: VALID.repoUrl,
      token: "",
      aiProvider: "openai",
      aiKey: "k"
    });
    expect(noToken.ok).toBe(false);
    if (!noToken.ok) {
      expect(noToken.field).toBe("token");
      expect(noToken.error).toContain("GitHub token");
    }
    const noProvider = validateSetupPayload({ repoUrl: VALID.repoUrl, token: "t", aiKey: "k" });
    expect(noProvider.ok).toBe(false);
    if (!noProvider.ok) expect(noProvider.field).toBe("aiProvider");
    const noAiKey = validateSetupPayload({
      repoUrl: VALID.repoUrl,
      token: "t",
      aiProvider: "openai",
      aiKey: " "
    });
    expect(noAiKey.ok).toBe(false);
    if (!noAiKey.ok) {
      expect(noAiKey.field).toBe("aiKey");
      expect(noAiKey.error).toContain("AI key");
    }
  });

  it("merges values and keeps other .env lines", () => {
    const existing = ["# local config", "OTHER=keep", "GITHUB_TOKEN=old", "GITHUB_TOKEN=old2", ""].join("\n");
    const merged = mergeEnvContent(existing, {
      GITHUB_TOKEN: "new-token",
      GITHUB_REPO_URL: "https://github.com/example/repo"
    });
    expect(merged).toContain("# local config");
    expect(merged).toContain("OTHER=keep");
    expect(merged).toContain("GITHUB_TOKEN=new-token");
    expect(merged).not.toContain("old");
    expect((merged.match(/^GITHUB_TOKEN=/gm) || []).length).toBe(1);
    expect(merged).toContain("GITHUB_REPO_URL=https://github.com/example/repo");
  });

  it("writes the file and returns key names only", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ve-setup-"));
    try {
      const result = writeEnvFile(dir, { GITHUB_TOKEN: "secret-token-value" });
      expect(result.ok).toBe(true);
      expect(result.keys).toEqual(["GITHUB_TOKEN"]);
      expect(JSON.stringify(result)).not.toContain("secret-token-value");
      expect(fs.readFileSync(path.join(dir, ".env"), "utf-8")).toContain("GITHUB_TOKEN=secret-token-value");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("POST /api/visualengine/setup", () => {
  const savedEnv = {
    repo: process.env.GITHUB_REPO_URL,
    token: process.env.GITHUB_TOKEN,
    provider: process.env.VISUALENGINE_AI_PROVIDER,
    aiKey: process.env.VISUALENGINE_AI_API_KEY,
    model: process.env.VISUALENGINE_AI_MODEL,
    secret: process.env.VISUALENGINE_SECRET_KEY,
    tenant: process.env.VISUALENGINE_TENANT_ID,
    database: process.env.DATABASE_URL,
    envDir: process.env.VISUALENGINE_ENV_DIR
  };
  let tempDir = "";

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ve-setup-route-"));
    process.env.VISUALENGINE_ENV_DIR = tempDir;
    fs.writeFileSync(path.join(tempDir, ".env"), "# demo\nOTHER=keep\n", "utf-8");
    process.env.VISUALENGINE_SECRET_KEY = "VE_TEST_KEY_2026";
    process.env.VISUALENGINE_TENANT_ID = "setup-test-tenant";
    delete process.env.GITHUB_REPO_URL;
    delete process.env.GITHUB_TOKEN;
    delete process.env.VISUALENGINE_AI_PROVIDER;
    delete process.env.VISUALENGINE_AI_API_KEY;
    delete process.env.VISUALENGINE_AI_MODEL;
    delete process.env.DATABASE_URL;
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
    const restore = (key: string, value: string | undefined) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    };
    restore("GITHUB_REPO_URL", savedEnv.repo);
    restore("GITHUB_TOKEN", savedEnv.token);
    restore("VISUALENGINE_AI_PROVIDER", savedEnv.provider);
    restore("VISUALENGINE_AI_API_KEY", savedEnv.aiKey);
    restore("VISUALENGINE_AI_MODEL", savedEnv.model);
    restore("VISUALENGINE_SECRET_KEY", savedEnv.secret);
    restore("VISUALENGINE_TENANT_ID", savedEnv.tenant);
    restore("DATABASE_URL", savedEnv.database);
    restore("VISUALENGINE_ENV_DIR", savedEnv.envDir);
    vi.restoreAllMocks();
  });

  it("shows which field is wrong and writes nothing when a value is missing", async () => {
    const res = await callApi("/api/visualengine/setup", {
      secretKey: "VE_TEST_KEY_2026",
      repoUrl: VALID.repoUrl,
      token: "",
      aiProvider: "openai",
      aiKey: VALID.aiKey
    });
    expect(res.statusCode).toBe(400);
    expect(res.data.success).toBe(false);
    expect(res.data.field).toBe("token");
    expect(res.data.error).toContain("GitHub token");
    const content = fs.readFileSync(path.join(tempDir, ".env"), "utf-8");
    expect(content).not.toContain("GITHUB_TOKEN=");
  });

  it("writes localhost values to .env and never prints a key in logs or the reply", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await callApi("/api/visualengine/setup", VALID);
    expect(res.data.success).toBe(true);
    expect(res.data.saved).toBe(true);
    expect(res.data.written).toBe(true);
    expect(res.data.mode).toBe("local");
    expect(res.data.keys).toContain("GITHUB_REPO_URL");
    expect(res.data.keys).toContain("GITHUB_TOKEN");
    expect(res.data.keys).toContain("VISUALENGINE_AI_API_KEY");

    const replyText = JSON.stringify(res.data);
    expect(replyText).not.toContain(VALID.token);
    expect(replyText).not.toContain(VALID.aiKey);
    const allLogs = [
      ...logSpy.mock.calls,
      ...warnSpy.mock.calls,
      ...errorSpy.mock.calls
    ]
      .flat()
      .join(" ");
    expect(allLogs).not.toContain(VALID.token);
    expect(allLogs).not.toContain(VALID.aiKey);

    const content = fs.readFileSync(path.join(tempDir, ".env"), "utf-8");
    expect(content).toContain("OTHER=keep");
    expect(content).toContain(`GITHUB_REPO_URL=${VALID.repoUrl}`);
    expect(content).toContain(`GITHUB_TOKEN=${VALID.token}`);
    expect(content).toContain("VISUALENGINE_AI_PROVIDER=openai");
    expect(content).toContain(`VISUALENGINE_AI_API_KEY=${VALID.aiKey}`);
    expect(content).toContain("VISUALENGINE_AI_MODEL=gpt-4.1-mini");
    // The running server can use the new values at once.
    expect(process.env.GITHUB_TOKEN).toBe(VALID.token);
    expect(process.env.VISUALENGINE_AI_API_KEY).toBe(VALID.aiKey);
  });

  it("does not write on a deployed host and returns copy mode without keys", async () => {
    const before = fs.readFileSync(path.join(tempDir, ".env"), "utf-8");
    const res = await callApi("/api/visualengine/setup", VALID, "dripcheck-beta.vercel.app");
    expect(res.data.success).toBe(true);
    expect(res.data.saved).toBe(false);
    expect(res.data.written).toBe(false);
    expect(res.data.mode).toBe("copy");
    expect(res.data.keys).toContain("GITHUB_TOKEN");
    expect(fs.readFileSync(path.join(tempDir, ".env"), "utf-8")).toBe(before);
    const replyText = JSON.stringify(res.data);
    expect(replyText).not.toContain(VALID.token);
    expect(replyText).not.toContain(VALID.aiKey);
    expect(process.env.GITHUB_TOKEN).toBeUndefined();
  });
});

describe("setup prompt text", () => {
  it("has install steps, env names and a config example, with no real secrets", () => {
    const prompt = buildSetupPrompt();
    expect(prompt).toContain("npm install @visualengine/studio");
    expect(prompt).toContain("vitePlugin");
    expect(prompt).toContain("VISUALENGINE_SECRET_KEY");
    expect(prompt).toContain("GITHUB_REPO_URL");
    expect(prompt).toContain("GITHUB_TOKEN");
    expect(prompt).toContain("VISUALENGINE_AI_PROVIDER");
    expect(prompt).toContain("VISUALENGINE_AI_API_KEY");
    expect(prompt).toContain("visualengine.config.json");
    expect(prompt).toContain("http://localhost:5173/?ve_edit=true");
    expect(prompt).not.toContain("VE_TEST_KEY_2026");
    expect(prompt).not.toContain("ghp_");
    expect(prompt).not.toContain("sk-");
  });
});
