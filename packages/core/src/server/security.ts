import * as path from "path";
import * as fs from "fs";
import * as crypto from "crypto";
import type { IncomingMessage, ServerResponse } from "http";

export const ALLOWED_CODE_EXTENSIONS = [".tsx", ".jsx", ".ts", ".js"];

/** Largest JSON body we accept. Bigger bodies are dropped before they fill memory. */
export const MAX_BODY_BYTES = 256 * 1024;

/** Largest single value we write to the database or the code. */
export const MAX_VALUE_LENGTH = 20000;

export interface SafePathResult {
  ok: boolean;
  fullPath?: string;
  filePath?: string;
  error?: string;
}

export function sha256(value: string): string {
  return crypto.createHash("sha256").update(value, "utf-8").digest("hex");
}

/**
 * Resolves a user supplied path inside a root folder.
 * Blocks absolute paths, `..`, and prefix tricks such as `/app-evil` for root `/app`.
 * Also blocks symlinks that point outside the root.
 */
export function resolveSafePath(root: string, filePath: string): SafePathResult {
  if (typeof filePath !== "string" || !filePath.trim()) {
    return { ok: false, error: "Access denied: Missing file path" };
  }
  if (path.isAbsolute(filePath)) {
    return { ok: false, error: "Access denied: Absolute paths are not allowed" };
  }

  const rootPath = path.resolve(root);
  const fullPath = path.resolve(rootPath, filePath);
  const relative = path.relative(rootPath, fullPath);

  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    return { ok: false, error: "Access denied: Path traversal detected" };
  }

  const extension = path.extname(fullPath).toLowerCase();
  if (!ALLOWED_CODE_EXTENSIONS.includes(extension)) {
    return { ok: false, error: "Access denied: Invalid file extension" };
  }

  // Catch symlinks that point outside the root.
  try {
    const realRoot = fs.realpathSync(rootPath);
    const realFull = fs.realpathSync(fullPath);
    const realRelative = path.relative(realRoot, realFull);
    if (realRelative.startsWith("..") || path.isAbsolute(realRelative)) {
      return { ok: false, error: "Access denied: Path traversal detected" };
    }
  } catch {
    // The file may not exist yet. The checks above already cover that case.
  }

  return { ok: true, fullPath, filePath: relative.split(path.sep).join("/") };
}

/**
 * Repository paths use forward slashes and must stay inside the repo.
 */
export function isSafeRepoPath(filePath: string): boolean {
  if (typeof filePath !== "string" || !filePath.trim()) return false;
  if (filePath.startsWith("/") || filePath.startsWith("\\")) return false;
  if (filePath.includes("\\")) return false;
  if (filePath.includes("\0")) return false;
  const segments = filePath.split("/");
  if (segments.some((segment) => segment === ".." || segment === "." || segment === "")) {
    return false;
  }
  return ALLOWED_CODE_EXTENSIONS.includes(path.extname(filePath).toLowerCase());
}

export interface SanitizeResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

const MAX_TEXT_LENGTH = MAX_VALUE_LENGTH;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

/**
 * Text is written to the AST as a string literal, so it cannot run code.
 * We still reject control characters and very long values.
 */
export function sanitizeText(text: unknown): SanitizeResult<string> {
  if (typeof text !== "string") return { ok: false, error: "Text must be a string" };
  if (text.length > MAX_TEXT_LENGTH) {
    return { ok: false, error: `Text is longer than ${MAX_TEXT_LENGTH} characters` };
  }
  if (CONTROL_CHARS.test(text)) {
    return { ok: false, error: "Text contains control characters" };
  }
  return { ok: true, value: text };
}

const CLASS_NAME_PATTERN = /^[A-Za-z0-9\s_:/.%[\]()!-]*$/;

export function sanitizeClassName(className: unknown): SanitizeResult<string> {
  if (typeof className !== "string") return { ok: false, error: "className must be a string" };
  if (className.length > 500) return { ok: false, error: "className is too long" };
  if (!CLASS_NAME_PATTERN.test(className)) {
    return { ok: false, error: "className contains unsupported characters" };
  }
  return { ok: true, value: className };
}

const STYLE_KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9]*$/;

export function sanitizeStyle(style: unknown): SanitizeResult<Record<string, string | number>> {
  if (style === undefined || style === null) return { ok: true, value: {} };
  if (typeof style !== "object" || Array.isArray(style)) {
    return { ok: false, error: "style must be an object" };
  }

  const clean: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(style as Record<string, unknown>)) {
    if (!STYLE_KEY_PATTERN.test(key)) {
      return { ok: false, error: `Unsupported style property "${key}"` };
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      clean[key] = value;
      continue;
    }
    if (typeof value === "string" && value.length <= 200 && !CONTROL_CHARS.test(value)) {
      clean[key] = value;
      continue;
    }
    return { ok: false, error: `Unsupported value for style property "${key}"` };
  }
  return { ok: true, value: clean };
}

/**
 * Rejects browser requests that come from another site.
 * Requests without Origin or Referer (curl, server to server) pass.
 */
export function isSameOriginRequest(req: IncomingMessage): boolean {
  const host = req.headers.host;
  if (!host) return false;

  const rawOrigin = (req.headers.origin || req.headers.referer) as string | undefined;
  if (!rawOrigin) return true;
  if (rawOrigin === "null") return false;

  try {
    return new URL(rawOrigin).host === host;
  } catch {
    return false;
  }
}

/**
 * Headers every API reply carries. They stop sniffing, framing and caching.
 */
export function applyApiHeaders(res: ServerResponse): void {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Cache-Control", "no-store");
}

/**
 * Reads a JSON object body with a size limit, then calls the handler.
 * A body that is too large, not JSON, or not an object is rejected here.
 */
export function onJsonBody(
  req: IncomingMessage,
  res: ServerResponse,
  handler: (payload: Record<string, any>) => unknown,
  limit = MAX_BODY_BYTES
): void {
  let size = 0;
  let body = "";
  let finished = false;

  const fail = (status: number, error: string) => {
    if (finished) return;
    finished = true;
    res.statusCode = status;
    applyApiHeaders(res);
    res.end(JSON.stringify({ success: false, error }));
  };

  req.on("data", (chunk: Buffer | string) => {
    if (finished) return;
    size += Buffer.byteLength(chunk);
    if (size > limit) {
      fail(413, "Request body is too large");
      req.destroy();
      return;
    }
    body += chunk.toString();
  });

  req.on("end", () => {
    if (finished) return;
    let payload: unknown;
    try {
      payload = body ? JSON.parse(body) : {};
    } catch {
      fail(400, "Invalid JSON body");
      return;
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      fail(400, "Body must be a JSON object");
      return;
    }
    finished = true;
    (async () => handler(payload as Record<string, any>))().catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[VisualEngine API] Handler failed:", message);
      if (!res.writableEnded) {
        res.statusCode = 500;
        applyApiHeaders(res);
        res.end(JSON.stringify({ success: false, error: "Request failed" }));
      }
    });
  });

  req.on("error", () => fail(400, "Request failed"));
}

/**
 * Accepts only the value shapes a database column can hold.
 */
export function sanitizeDbValue(value: unknown): SanitizeResult<string | number | boolean | null> {
  if (value === null) return { ok: true, value: null };
  if (typeof value === "boolean") return { ok: true, value };
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return { ok: false, error: "Value must be a finite number" };
    return { ok: true, value };
  }
  if (typeof value === "string") {
    if (value.length > MAX_VALUE_LENGTH) {
      return { ok: false, error: `Value is longer than ${MAX_VALUE_LENGTH} characters` };
    }
    if (CONTROL_CHARS.test(value)) {
      return { ok: false, error: "Value contains control characters" };
    }
    return { ok: true, value };
  }
  return { ok: false, error: "Value must be a string, number, boolean or null" };
}

/**
 * Accepts a short identifier, such as a record id or a veId.
 */
export function sanitizeIdentifier(value: unknown, max = 300): SanitizeResult<string> {
  if (typeof value !== "string" || !value) {
    return { ok: false, error: "Identifier must be a non-empty string" };
  }
  if (value.length > max) return { ok: false, error: "Identifier is too long" };
  if (CONTROL_CHARS.test(value))
    return { ok: false, error: "Identifier contains control characters" };
  return { ok: true, value };
}

/**
 * True for localhost, 127.0.0.1 and ::1 hosts.
 */
export function isLocalHost(host: string | undefined): boolean {
  if (!host) return false;
  return (
    host.startsWith("localhost") ||
    host.startsWith("127.0.0.1") ||
    host.startsWith("[::1]") ||
    host.startsWith("0.0.0.0")
  );
}
