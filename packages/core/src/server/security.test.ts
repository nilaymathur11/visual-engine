import { describe, it, expect, beforeEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { EventEmitter } from "events";
import type { IncomingMessage, ServerResponse } from "http";
import {
  resolveSafePath,
  isSafeRepoPath,
  sanitizeText,
  sanitizePullRequestTitle,
  sanitizePullRequestNote,
  sanitizeUrl,
  sanitizeClassName,
  sanitizeStyle,
  sanitizeDbValue,
  sanitizeIdentifier,
  isSameOriginRequest,
  onJsonBody,
  sha256
} from "./security";
import { IdempotencyStore, Metrics, RateLimiter } from "./metrics";
import { createSessionToken, verifySessionToken } from "./session-token";

function fakeRequest(headers: Record<string, string>): IncomingMessage {
  return { headers } as unknown as IncomingMessage;
}

describe("resolveSafePath", () => {
  const root = "/tmp/ve-app";

  it("accepts a normal source file", () => {
    const result = resolveSafePath(root, "src/App.tsx");
    expect(result.ok).toBe(true);
    expect(result.fullPath).toBe(path.resolve(root, "src/App.tsx"));
  });

  it("rejects path traversal", () => {
    expect(resolveSafePath(root, "../secret.tsx").ok).toBe(false);
    expect(resolveSafePath(root, "src/../../outside.tsx").ok).toBe(false);
  });

  it("rejects a sibling folder with the same prefix", () => {
    // The old startsWith check accepted "/tmp/ve-app-evil".
    expect(resolveSafePath(root, "../ve-app-evil/App.tsx").ok).toBe(false);
  });

  it("rejects absolute paths", () => {
    expect(resolveSafePath(root, "/etc/passwd.tsx").ok).toBe(false);
  });

  it("rejects unsupported extensions", () => {
    expect(resolveSafePath(root, "src/App.md").ok).toBe(false);
  });

  it("rejects a symlink that points outside the root", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "ve-sec-"));
    const appRoot = path.join(base, "app");
    const outside = path.join(base, "outside");
    fs.mkdirSync(appRoot);
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, "Secret.tsx"), "export const Secret = () => null;");
    fs.symlinkSync(outside, path.join(appRoot, "linked"));

    const result = resolveSafePath(appRoot, "linked/Secret.tsx");
    expect(result.ok).toBe(false);

    fs.rmSync(base, { recursive: true, force: true });
  });
});

describe("isSafeRepoPath", () => {
  it("accepts nested source paths", () => {
    expect(isSafeRepoPath("src/app/page.tsx")).toBe(true);
  });

  it("rejects escapes and odd paths", () => {
    expect(isSafeRepoPath("../App.tsx")).toBe(false);
    expect(isSafeRepoPath("/etc/App.tsx")).toBe(false);
    expect(isSafeRepoPath("src\\App.tsx")).toBe(false);
    expect(isSafeRepoPath("src//App.tsx")).toBe(false);
    expect(isSafeRepoPath("src/App.exe")).toBe(false);
  });
});

describe("sanitizeUrl", () => {
  it("accepts http, https, mailto, site paths and anchors", () => {
    expect(sanitizeUrl("https://example.com/a?b=1")).toEqual({
      ok: true,
      value: "https://example.com/a?b=1"
    });
    expect(sanitizeUrl("http://example.com").ok).toBe(true);
    expect(sanitizeUrl("mailto:hi@example.com").ok).toBe(true);
    expect(sanitizeUrl("/about").ok).toBe(true);
    expect(sanitizeUrl("#top").ok).toBe(true);
  });

  it("refuses script and data links", () => {
    expect(sanitizeUrl("javascript:alert(1)").ok).toBe(false);
    expect(sanitizeUrl("JaVaScRiPt:alert(1)").ok).toBe(false);
    expect(sanitizeUrl("data:text/html,<h1>x</h1>").ok).toBe(false);
    expect(sanitizeUrl("vbscript:msgbox(1)").ok).toBe(false);
  });

  it("refuses unsafe shapes, spaces and long values", () => {
    expect(sanitizeUrl("//evil.example/x").ok).toBe(false);
    expect(sanitizeUrl("ftp://example.com/file").ok).toBe(false);
    expect(sanitizeUrl("https://example.com/a b").ok).toBe(false);
    expect(sanitizeUrl("https://example.com/a\u0000b").ok).toBe(false);
    expect(sanitizeUrl("").ok).toBe(false);
    expect(sanitizeUrl("   ").ok).toBe(false);
    expect(sanitizeUrl("https://example.com/" + "a".repeat(2040)).ok).toBe(false);
    expect(sanitizeUrl(42).ok).toBe(false);
    expect(sanitizeUrl(null).ok).toBe(false);
  });
});

describe("sanitizers", () => {
  it("accepts normal text", () => {
    expect(sanitizeText("Hello world").value).toBe("Hello world");
  });

  it("rejects control characters and non-strings", () => {
    expect(sanitizeText("bad\u0000text").ok).toBe(false);
    expect(sanitizeText(42).ok).toBe(false);
    expect(sanitizeText("x".repeat(30000)).ok).toBe(false);
  });

  it("rejects class names that could break JSX", () => {
    expect(sanitizeClassName("card active").ok).toBe(true);
    expect(sanitizeClassName('x" onLoad={() => alert(1)}').ok).toBe(false);
    expect(sanitizeClassName("a{b}").ok).toBe(false);
  });

  it("accepts only simple style objects", () => {
    expect(sanitizeStyle({ color: "red", fontSize: 12 }).value).toEqual({
      color: "red",
      fontSize: 12
    });
    expect(sanitizeStyle({ "bad-key": "red" }).ok).toBe(false);
    expect(sanitizeStyle({ color: { nested: true } }).ok).toBe(false);
    expect(sanitizeStyle(null).ok).toBe(true);
  });
});

describe("onJsonBody", () => {
  class TestRequest extends EventEmitter {
    destroyed = false;
    destroy() {
      this.destroyed = true;
    }
  }

  class TestResponse {
    statusCode = 200;
    headers: Record<string, string> = {};
    body = "";
    writableEnded = false;
    setHeader(key: string, value: string) {
      this.headers[key] = value;
      return this;
    }
    end(chunk?: string) {
      this.writableEnded = true;
      this.body = chunk || "";
      return this;
    }
  }

  function run(body: string, limit?: number) {
    const req = new TestRequest();
    const res = new TestResponse();
    let received: Record<string, any> | null = null;
    onJsonBody(
      req as unknown as IncomingMessage,
      res as unknown as ServerResponse,
      (payload) => {
        received = payload;
      },
      limit
    );
    req.emit("data", body);
    req.emit("end");
    return { req, res, getPayload: () => received };
  }

  it("passes a JSON object to the handler", async () => {
    const { getPayload } = run('{"secretKey":"abc"}');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getPayload()).toEqual({ secretKey: "abc" });
  });

  it("rejects broken JSON", () => {
    const { res } = run("{nope");
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error).toContain("Invalid JSON");
  });

  it("rejects a JSON array", () => {
    const { res } = run("[1,2,3]");
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error).toContain("JSON object");
  });

  it("stops a body that is too large", () => {
    const { req, res } = run("x".repeat(200), 100);
    expect(res.statusCode).toBe(413);
    expect(req.destroyed).toBe(true);
  });

  it("allows an empty body as an empty object", async () => {
    const { getPayload } = run("");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getPayload()).toEqual({});
  });
});

describe("database values", () => {
  it("accepts plain values", () => {
    expect(sanitizeDbValue("hello").value).toBe("hello");
    expect(sanitizeDbValue(12).value).toBe(12);
    expect(sanitizeDbValue(true).value).toBe(true);
    expect(sanitizeDbValue(null).ok).toBe(true);
  });

  it("rejects objects, arrays, NaN and control characters", () => {
    expect(sanitizeDbValue({ a: 1 }).ok).toBe(false);
    expect(sanitizeDbValue([1]).ok).toBe(false);
    expect(sanitizeDbValue(Number.NaN).ok).toBe(false);
    expect(sanitizeDbValue("bad\u0000value").ok).toBe(false);
    expect(sanitizeDbValue("x".repeat(20001)).ok).toBe(false);
  });

  it("accepts short identifiers only", () => {
    expect(sanitizeIdentifier("rec_settings_01").value).toBe("rec_settings_01");
    expect(sanitizeIdentifier("").ok).toBe(false);
    expect(sanitizeIdentifier(42).ok).toBe(false);
    expect(sanitizeIdentifier("a".repeat(400)).ok).toBe(false);
  });
});

describe("isSameOriginRequest", () => {
  it("allows the same origin", () => {
    expect(
      isSameOriginRequest(
        fakeRequest({ host: "app.example.com", origin: "https://app.example.com" })
      )
    ).toBe(true);
  });

  it("blocks another origin", () => {
    expect(
      isSameOriginRequest(fakeRequest({ host: "app.example.com", origin: "https://evil.example" }))
    ).toBe(false);
    expect(isSameOriginRequest(fakeRequest({ host: "app.example.com", origin: "null" }))).toBe(
      false
    );
  });

  it("allows requests without an origin header", () => {
    expect(isSameOriginRequest(fakeRequest({ host: "localhost:5173" }))).toBe(true);
    expect(isSameOriginRequest(fakeRequest({}))).toBe(false);
  });
});

describe("rate limiter and idempotency", () => {
  it("blocks after the limit", () => {
    const limiter = new RateLimiter(2, 60000);
    expect(limiter.take("tenant:a")).toBe(true);
    expect(limiter.take("tenant:a")).toBe(true);
    expect(limiter.take("tenant:a")).toBe(false);
    expect(limiter.take("tenant:b")).toBe(true);
  });

  it("remembers a write result", () => {
    const store = new IdempotencyStore(60000);
    expect(store.get("key")).toBeUndefined();
    store.set("key", { success: true });
    expect(store.get<{ success: boolean }>("key")).toEqual({ success: true });
  });
});

describe("metrics", () => {
  beforeEach(() => Metrics.reset());

  it("counts events", () => {
    Metrics.inc("http.request.post");
    Metrics.inc("http.request.post");
    const snapshot = Metrics.snapshot();
    expect(snapshot.counters["http.request.post"]).toBe(2);
    expect(snapshot.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });
});

describe("session tokens", () => {
  const secret = "test-secret";

  it("accepts a valid token", () => {
    const token = createSessionToken({ tenantId: "acme", role: "editor" }, secret, 60);
    const result = verifySessionToken(token, secret);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.payload.tenantId).toBe("acme");
    }
  });

  it("rejects a tampered token", () => {
    const token = createSessionToken({ tenantId: "acme", role: "editor" }, secret, 60);
    const tampered = token.replace(/.$/, "x");
    expect(verifySessionToken(tampered, secret).valid).toBe(false);
  });

  it("rejects an expired token", () => {
    const token = createSessionToken({ tenantId: "acme", role: "editor" }, secret, 1);
    expect(verifySessionToken(token, secret, Date.now() + 5000).valid).toBe(false);
  });
});

describe("sha256", () => {
  it("returns a stable hash", () => {
    expect(sha256("hello")).toHaveLength(64);
    expect(sha256("hello")).toBe(sha256("hello"));
    expect(sha256("hello")).not.toBe(sha256("hello "));
  });
});

describe("pull request text checks", () => {
  it("trims a title and allows the default when empty", () => {
    expect(sanitizePullRequestTitle("  Update hero  ")).toEqual({ ok: true, value: "Update hero" });
    expect(sanitizePullRequestTitle("")).toEqual({ ok: true, value: "" });
    expect(sanitizePullRequestTitle(undefined)).toEqual({ ok: true, value: "" });
    expect(sanitizePullRequestTitle(null)).toEqual({ ok: true, value: "" });
  });

  it("refuses a bad title", () => {
    expect(sanitizePullRequestTitle(42).ok).toBe(false);
    expect(sanitizePullRequestTitle("a".repeat(121)).ok).toBe(false);
    expect(sanitizePullRequestTitle("two\nlines").ok).toBe(false);
    expect(sanitizePullRequestTitle("bad\u0000title").ok).toBe(false);
    expect(sanitizePullRequestTitle("five words only").ok).toBe(true);
  });

  it("keeps plain new lines in a note and refuses a long one", () => {
    expect(sanitizePullRequestNote(" Line one\r\nLine two ")).toEqual({
      ok: true,
      value: "Line one\nLine two"
    });
    expect(sanitizePullRequestNote(undefined)).toEqual({ ok: true, value: "" });
    expect(sanitizePullRequestNote(7).ok).toBe(false);
    expect(sanitizePullRequestNote("n".repeat(501)).ok).toBe(false);
    expect(sanitizePullRequestNote("bad\u0007note").ok).toBe(false);
    expect(sanitizePullRequestNote("n".repeat(500)).ok).toBe(true);
  });
});
