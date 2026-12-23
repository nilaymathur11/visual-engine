import * as fs from "fs";
import * as path from "path";
import type { IncomingMessage, ServerResponse } from "http";
import type { Pool } from "../db-sync/ShardDirectory";
import type { Redis } from "../db-sync/CacheInvalidationService";
import { GitSyncService } from "../sync/GitSyncService";
import { OverrideRegistry } from "../sync/OverrideRegistry";
import { PageDraftStore, sanitizePageKey, sanitizePageDraftState } from "../sync/PageDraftStore";
import {
  PublishedChangeStore,
  type PublishedFileRecord
} from "../sync/PublishedChangeStore";
import {
  loadConfig,
  getSecret,
  getTenantId,
  getRecordIds,
  getTokenSecret,
  getTokenTtlSeconds
} from "../config/config";
import { CacheInvalidationService } from "../db-sync/CacheInvalidationService";
import { validateLicenseDirectly } from "@visualengine/database";
import {
  resolveSafePath,
  isSafeRepoPath,
  isSameOriginRequest,
  isLocalHost,
  sanitizeText,
  sanitizePullRequestTitle,
  sanitizePullRequestNote,
  sanitizeEditorName,
  sanitizeDraftComments,
  sanitizeUrl,
  sanitizeClassName,
  sanitizeStyle,
  sanitizeDbValue,
  sanitizeIdentifier,
  onJsonBody,
  applyApiHeaders,
  sha256
} from "./security";
import {
  AiNotConfiguredError,
  AiUpstreamError,
  buildAiMessages,
  buildAskMessages,
  callAiModel,
  getAiModelChoices,
  parseAiAnswer,
  parseAiEdits,
  readAiSettings,
  resolveAiSelection,
  withAiSelection,
  type AiTarget
} from "./ai";
import { IdempotencyStore, Metrics, RateLimiter } from "./metrics";
import { buildPullRequestBody } from "./publish-body";
import { diffBranchFile } from "./branch-preview";
import { validateSetupPayload, writeEnvFile } from "./setupEnv";
import { findPublishLockConflict, findSaveLockConflict } from "./lock-check";
import { createSessionToken, readSessionToken, verifySessionToken } from "./session-token";

// Babel is imported statically: this module runs on the dev server only, and a
// require() shim is empty when the bundler loads it as ESM.
import * as parser from "@babel/parser";
import traverse from "@babel/traverse";
import generate from "@babel/generator";
import * as t from "@babel/types";

// Database drivers stay optional so the package also loads without them.
const reqFn =
  typeof window === "undefined"
    ? typeof module !== "undefined" && typeof module.require === "function"
      ? module.require.bind(module)
      : undefined
    : undefined;

const pg = reqFn ? reqFn("p" + "g") : null;

/** Quotes an SQL identifier after the caller validated it. */
function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

const SQL_IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

const SECRET_KEY_PATTERN = /(secret|token|password|apikey|api_key|credential)/i;

// Recent source file writes made by VisualEngine in local dev mode.
// The Vite plugin reads this list so its own writes do not reload the page.
const visualEngineWriteMarks = new Map<string, { hash: string; at: number }>();
const WRITE_MARK_TTL_MS = 10_000;

/**
 * Copies a config object and hides anything that looks like a secret.
 * The studio reads this file, so a pasted token must not travel to the browser.
 */
function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      output[key] = SECRET_KEY_PATTERN.test(key) ? "[redacted]" : redactSecrets(inner);
    }
    return output;
  }
  return value;
}

export class VisualEngineServerCore {
  private static dbPool: Pool | null = null;
  private static licenseCache: Record<string, { valid: boolean; timestamp: number }> = {};
  private static CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes cache TTL
  private static idempotency = new IdempotencyStore(10 * 60 * 1000);
  private static writeLimiter = new RateLimiter(120, 60 * 1000);
  private static readLimiter = new RateLimiter(600, 60 * 1000);
  private static configLoadedFromDisk = false;

  /**
   * Loads visualengine.config.json once, so the server sees git, cache and tenant settings.
   */
  private static ensureConfigFromDisk(configPath: string): void {
    if (this.configLoadedFromDisk) return;
    this.configLoadedFromDisk = true;
    try {
      if (fs.existsSync(configPath)) {
        const fileConfig = JSON.parse(fs.readFileSync(configPath, "utf-8"));
        loadConfig({ ...loadConfig(), ...fileConfig });
        console.log("[VisualEngine API] Configuration loaded from visualengine.config.json");
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.warn("[VisualEngine API] Could not read visualengine.config.json:", errMsg);
    }
  }

  /** Creates tables and the demo rows for this tenant. */
  public static async getDbPool(): Promise<Pool | null> {
    if (this.dbPool) return this.dbPool;
    const url = process.env.DATABASE_URL || getSecret("DATABASE_URL");
    if (!url || !pg) return null;
    const { settingsId, userId } = getRecordIds();
    try {
      const pool = new pg.Pool({ connectionString: url });
      await pool.query(`
        CREATE TABLE IF NOT EXISTS settings (
          id VARCHAR(255) PRIMARY KEY,
          bannerText TEXT
        )`);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS "user" (
          id VARCHAR(255) PRIMARY KEY,
          username VARCHAR(255),
          "IsPremium" BOOLEAN,
          role VARCHAR(255)
        )`);
      await pool.query(
        "INSERT INTO settings (id, bannerText) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        [settingsId, "Welcome to visualengine-demo"]
      );
      await pool.query(
        'INSERT INTO "user" (id, username, "IsPremium", role) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING',
        [userId, "nilay_mathur", false, "User"]
      );
      this.dbPool = pool;
      return pool;
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.warn("[VisualEngine API] Database bootstrap failed:", errMsg);
      return null;
    }
  }

  /**
   * Accepts either a signed session token or the raw license key.
   * The token path avoids a license lookup on every request.
   */
  public static async authorizeRequest(
    req: IncomingMessage,
    secretKey: string | undefined
  ): Promise<{ ok: boolean; error?: string }> {
    const host = req.headers.host || "localhost:5173";

    const headerKey = (req.headers["x-ve-key"] as string | undefined) || "";
    const token = readSessionToken(req.headers as Record<string, unknown>);
    if (token) {
      const tokenSecret = getTokenSecret();
      if (tokenSecret) {
        const result = verifySessionToken(token, tokenSecret);
        // A token from another tenant must not open this workspace.
        if (result.valid && result.payload.tenantId !== getTenantId()) {
          Metrics.inc("auth.token.wrong_tenant");
          return { ok: false, error: "Token belongs to another tenant" };
        }
        if (result.valid) return { ok: true };
        // If the session token simply expired and a valid secret key was also
        // supplied, fall through to license validation instead of failing.
        if (result.reason !== "Token expired" || !(secretKey || headerKey)) {
          Metrics.inc("auth.token.invalid");
          return { ok: false, error: result.reason || "Invalid session token" };
        }
      }
    }

    // The raw key may also arrive in a header. A key in the URL ends up in
    // server logs, browser history and the Referer header.
    const isValid = await this.validateLicenseOnline(secretKey || headerKey, host);
    if (!isValid) return { ok: false, error: "Access denied" };
    return { ok: true };
  }

  /**
   * Splits a veId ("file:component:tag:line:col") from the right side, so file
   * paths with colons (Windows drive letters) stay intact.
   */
  public static parseVeId(veId: string) {
    const parts = veId.split(":");
    if (parts.length < 5) return null;
    const colStart = Number(parts.pop());
    const lineStart = Number(parts.pop());
    const tagName = parts.pop() as string;
    parts.pop(); // component name
    const filePath = parts.join(":");
    if (!filePath || Number.isNaN(lineStart) || Number.isNaN(colStart)) return null;
    return { filePath, tagName, lineStart, colStart };
  }

  public static mutateCodeString(
    code: string,
    veId: string,
    mutations: {
      text?: string;
      className?: string;
      style?: Record<string, unknown>;
      src?: string;
      href?: string;
    }
  ): string {
    if (!parser || !traverse || !generate || !t) {
      return code;
    }
    const ast = parser.parse(code, {
      sourceType: "module",
      plugins: ["jsx", "typescript"]
    });

    // Source files on disk do not contain data-ve-id (the plugin adds it during the
    // build only), so fall back to the line and column stored inside the veId.
    const parsedVeId = this.parseVeId(veId);

    // Edit only the changed ranges. A full AST print would reflow the whole file
    // and make a pull request diff out of unrelated lines.
    const edits: Array<{ start: number; end: number; text: string }> = [];
    const attrText = (name: string, value: string) => `${name}=${JSON.stringify(value)}`;
    const styleValueText = (value: unknown) =>
      typeof value === "number" ? String(value) : JSON.stringify(String(value));
    const stylePropText = (key: string, value: unknown) =>
      `${JSON.stringify(key)}: ${styleValueText(value)}`;

    traverse(ast, {
      JSXOpeningElement(pathNode: any) {
        const idAttr = pathNode.node.attributes.find(
          (attr: any) => t.isJSXAttribute(attr) && attr.name.name === "data-ve-id"
        ) as any;

        const matchesIdAttr =
          idAttr && t.isStringLiteral(idAttr.value) && idAttr.value.value === veId;

        let matchesLocation = false;
        if (!matchesIdAttr && parsedVeId && pathNode.node.loc) {
          const nameNode = pathNode.node.name;
          const nodeTagName = t.isJSXIdentifier(nameNode) ? nameNode.name : null;
          matchesLocation =
            pathNode.node.loc.start.line === parsedVeId.lineStart &&
            pathNode.node.loc.start.column === parsedVeId.colStart &&
            nodeTagName === parsedVeId.tagName;
        }

        if (!matchesIdAttr && !matchesLocation) return;

        const opening = pathNode.node;
        const additions: string[] = [];

        const setSimpleAttribute = (name: string, value: string) => {
          const attr = opening.attributes.find(
            (item: any) => t.isJSXAttribute(item) && item.name.name === name
          ) as any;
          const text = attrText(name, value);
          if (attr && typeof attr.start === "number" && typeof attr.end === "number") {
            edits.push({ start: attr.start, end: attr.end, text });
          } else {
            additions.push(text);
          }
        };

        if (typeof mutations.className === "string") {
          setSimpleAttribute("className", mutations.className);
        }
        for (const attrName of ["src", "href"] as const) {
          const attrValue = mutations[attrName];
          if (typeof attrValue === "string") {
            setSimpleAttribute(attrName, attrValue);
          }
        }

        if (mutations.style && typeof mutations.style === "object") {
          const styleAttr = opening.attributes.find(
            (attr: any) => t.isJSXAttribute(attr) && attr.name.name === "style"
          ) as any;
          const existingExpr =
            styleAttr &&
            t.isJSXExpressionContainer(styleAttr.value) &&
            t.isObjectExpression(styleAttr.value.expression)
              ? styleAttr.value.expression
              : null;
          const properties: any[] = existingExpr ? existingExpr.properties : [];
          const keyOf = (prop: any): string | null => {
            if (!t.isObjectProperty(prop) || prop.computed) return null;
            if (t.isIdentifier(prop.key)) return prop.key.name;
            if (t.isStringLiteral(prop.key)) return prop.key.value;
            return null;
          };
          const replacedProps = new Map<number, string>();
          const removedProps = new Set<number>();
          const addedProps: string[] = [];
          for (const [key, value] of Object.entries(mutations.style)) {
            const index = properties.findIndex((prop: any) => keyOf(prop) === key);
            if (value === null) {
              if (index >= 0) removedProps.add(index);
              continue;
            }
            if (index >= 0) {
              replacedProps.set(index, stylePropText(key, value));
            } else {
              addedProps.push(stylePropText(key, value));
            }
          }
          if (replacedProps.size > 0 || removedProps.size > 0 || addedProps.length > 0) {
            const allRemoved = properties.length > 0 && removedProps.size === properties.length;
            const newStyleText = `style={{ ${addedProps.join(", ")} }}`;
            if (!styleAttr || !existingExpr || (allRemoved && addedProps.length > 0)) {
              const text = allRemoved && addedProps.length > 0
                ? newStyleText
                : `style={{ ${[
                    ...properties
                      .map((prop: any, index: number) =>
                        removedProps.has(index)
                          ? null
                          : replacedProps.get(index) ?? code.slice(prop.start, prop.end)
                      )
                      .filter((item: string | null) => item !== null),
                    ...addedProps
                  ].join(", ")} }}`;
              if (styleAttr && typeof styleAttr.start === "number" && typeof styleAttr.end === "number") {
                edits.push({ start: styleAttr.start, end: styleAttr.end, text });
              } else {
                additions.push(text);
              }
            } else {
              if (allRemoved) {
                edits.push({ start: styleAttr.start, end: styleAttr.end, text: "" });
              } else {
                for (const [index, text] of replacedProps) {
                  const prop = properties[index];
                  edits.push({ start: prop.start, end: prop.end, text });
                }
                // Remove runs of deleted properties together with one comma.
                const indices = Array.from(removedProps).sort((a, b) => a - b);
                let runStart = 0;
                while (runStart < indices.length) {
                  let runEnd = runStart;
                  while (
                    runEnd + 1 < indices.length &&
                    indices[runEnd + 1] === indices[runEnd] + 1
                  ) {
                    runEnd += 1;
                  }
                  const firstIndex = indices[runStart];
                  const lastIndex = indices[runEnd];
                  const firstProp = properties[firstIndex];
                  const lastProp = properties[lastIndex];
                  const nextKept = properties.find(
                    (prop: any, index: number) =>
                      index > lastIndex && !removedProps.has(index)
                  );
                  if (nextKept) {
                    edits.push({ start: firstProp.start, end: nextKept.start, text: "" });
                  } else {
                    const previousKept = [...properties]
                      .map((prop: any, index: number) => ({ prop, index }))
                      .reverse()
                      .find(({ index }) => index < firstIndex && !removedProps.has(index));
                    if (previousKept) {
                      let comma = firstProp.start - 1;
                      while (comma > previousKept.prop.end && /\s/.test(code[comma])) comma -= 1;
                      if (code[comma] === ",") {
                        edits.push({ start: comma, end: lastProp.end, text: "" });
                      } else {
                        edits.push({ start: firstProp.start, end: lastProp.end, text: "" });
                      }
                    } else {
                      edits.push({ start: firstProp.start, end: lastProp.end, text: "" });
                    }
                  }
                  runStart = runEnd + 1;
                }
                if (addedProps.length > 0 && typeof existingExpr.end === "number") {
                  const prefix = properties.length > 0 && removedProps.size < properties.length ? ", " : "";
                  edits.push({
                    start: existingExpr.end - 1,
                    end: existingExpr.end - 1,
                    text: `${prefix}${addedProps.join(", ")}`
                  });
                }
              }
            }
          }
        }

        if (additions.length > 0 && typeof opening.end === "number") {
          const closeIndex =
            code[opening.end - 2] === "/" ? opening.end - 2 : opening.end - 1;
          edits.push({
            start: closeIndex,
            end: closeIndex,
            text: ` ${additions.join(" ")}`
          });
        }

        if (typeof mutations.text === "string") {
          const parentElement = pathNode.parent as any;
          if (parentElement && Array.isArray(parentElement.children)) {
            const firstChild = parentElement.children[0];
            const lastChild = parentElement.children[parentElement.children.length - 1];
            if (
              parentElement.children.length > 0 &&
              firstChild &&
              lastChild &&
              typeof firstChild.start === "number" &&
              typeof lastChild.end === "number"
            ) {
              edits.push({
                start: firstChild.start,
                end: lastChild.end,
                text: `{${JSON.stringify(mutations.text)}}`
              });
            } else if (
              parentElement.openingElement &&
              parentElement.closingElement &&
              typeof parentElement.openingElement.end === "number" &&
              typeof parentElement.closingElement.start === "number"
            ) {
              edits.push({
                start: parentElement.openingElement.end,
                end: parentElement.closingElement.start,
                text: `{${JSON.stringify(mutations.text)}}`
              });
            }
          }
        }
      }
    });

    if (edits.length === 0) {
      return code;
    }
    edits.sort((a, b) => b.start - a.start);
    let updated = code;
    for (const edit of edits) {
      updated = updated.slice(0, edit.start) + edit.text + updated.slice(edit.end);
    }
    return updated;
  }

  /**
   * Remembers a source write made by VisualEngine. Vite calls
   * consumeVisualEngineWrite so a tool edit does not reload the page.
   */
  public static markVisualEngineWrite(fullPath: string, content: string): void {
    const now = Date.now();
    for (const [file, mark] of visualEngineWriteMarks) {
      if (now - mark.at > WRITE_MARK_TTL_MS) visualEngineWriteMarks.delete(file);
    }
    visualEngineWriteMarks.set(path.resolve(fullPath), { hash: sha256(content), at: now });
  }

  /**
   * True only when the file still matches a recent VisualEngine write.
   * A later edit by a person changes the hash, so normal reload still runs.
   */
  public static consumeVisualEngineWrite(fullPath: string): boolean {
    const key = path.resolve(fullPath);
    const mark = visualEngineWriteMarks.get(key);
    if (!mark) return false;
    visualEngineWriteMarks.delete(key);
    if (Date.now() - mark.at > WRITE_MARK_TTL_MS) return false;
    try {
      const current = fs.readFileSync(key, "utf-8");
      return sha256(current) === mark.hash;
    } catch {
      return false;
    }
  }

  public static mutateLocalFile(
    fullPath: string,
    veId: string,
    mutations: {
      text?: string;
      className?: string;
      style?: Record<string, unknown>;
      src?: string;
      href?: string;
    }
  ): void {
    const code = fs.readFileSync(fullPath, "utf-8");
    const updated = this.mutateCodeString(code, veId, mutations);
    if (updated !== code) {
      fs.writeFileSync(fullPath, updated, "utf-8");
      this.markVisualEngineWrite(fullPath, updated);
      console.log(`[VisualEngine] Local code file mutated successfully: ${fullPath}`);
    }
  }

  public static async validateLicenseOnline(apiKey: string, host: string): Promise<boolean> {
    if (!apiKey) return false;

    // Accept the environment secret on localhost, or on any self-hosted deployment
    // when no external licensing database (VISUALENGINE_DATABASE_URL) is configured.
    const isLocalHost =
      host.startsWith("localhost") || host.startsWith("127.0.0.1") || host.startsWith("[::1]");
    const localKey = process.env.VISUALENGINE_SECRET_KEY || getSecret("VISUALENGINE_SECRET_KEY");
    const hasLicenseDb = Boolean(
      process.env.VISUALENGINE_DATABASE_URL || getSecret("VISUALENGINE_DATABASE_URL")
    );
    if (localKey && apiKey === localKey && (isLocalHost || !hasLicenseDb)) {
      console.log(`[VisualEngine Security] Environment secret key accepted for host "${host}".`);
      return true;
    }

    const cacheKey = `${apiKey}:${host}`;
    const cached = this.licenseCache[cacheKey];
    if (cached && Date.now() - cached.timestamp < this.CACHE_TTL_MS) {
      return cached.valid;
    }

    try {
      const result = await validateLicenseDirectly(apiKey, host);
      const valid = !!result.valid;

      this.licenseCache[cacheKey] = { valid, timestamp: Date.now() };
      return valid;
    } catch (err: any) {
      console.error("[VisualEngine Security] Database license verification failed:", err.message);
      return false; // Mandatory check: if unreachable/offline, fail authentication
    }
  }

  private static findSourceFileByText(rootDir: string, oldText: string): string | null {
    const trimmed = oldText.trim();
    if (!trimmed) return null;
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`>\\s*${escaped}\\s*<`);
    const searchRoots = ["app", "components", "src", "pages"];
    const walk = (dir: string): string | null => {
      if (!fs.existsSync(dir)) return null;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (
          entry.name === "node_modules" ||
          entry.name === ".next" ||
          entry.name === "dist" ||
          entry.name.startsWith(".")
        ) {
          continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          const hit = walk(full);
          if (hit) return hit;
        } else if (/\.(tsx|jsx)$/.test(entry.name)) {
          try {
            const content = fs.readFileSync(full, "utf-8");
            if (regex.test(content)) {
              return path.relative(rootDir, full).split(path.sep).join("/");
            }
          } catch {
            // Skip unreadable files
          }
        }
      }
      return null;
    };
    for (const sub of searchRoots) {
      const hit = walk(path.join(rootDir, sub));
      if (hit) return hit;
    }
    return null;
  }

  public static async injectEditAuthorizedScript(
    html: string,
    urlPath: string,
    host = "localhost:5173"
  ): Promise<string> {
    const urlObj = new URL(urlPath, "http://localhost");
    const veEdit = urlObj.searchParams.get("ve_edit");
    const veSecret = urlObj.searchParams.get("ve_secret");

    const domain = host.split(":")[0];
    const isValid = await this.validateLicenseOnline(veSecret || "", host);

    if (veEdit === "true" && isValid) {
      console.log(
        `[VisualEngine Server] Authorized access granted for domain "${domain}" using online license validation.`
      );
      return html.replace("</head>", `<script>window._ve_edit_authorized = true;</script></head>`);
    }
    return html;
  }

  public static async handleApiRequest(
    req: IncomingMessage,
    res: ServerResponse
  ): Promise<boolean> {
    const configPath = path.join(process.cwd(), "visualengine.config.json");
    this.ensureConfigFromDisk(configPath);
    const requestUrl = req.url || "";

    // Every API reply carries the same hardening headers. The docs page sets its own.
    if (requestUrl !== "/api/visualengine/docs") {
      applyApiHeaders(res);
    }

    if (requestUrl === "/api/visualengine/docs") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(docsHtml);
      return true;
    }

    // Liveness and readiness need no auth, so a load balancer can call them.
    if (requestUrl === "/api/visualengine/health") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ status: "ok", uptimeSeconds: Metrics.snapshot().uptimeSeconds }));
      return true;
    }

    if (requestUrl === "/api/visualengine/ready") {
      const pool = await this.getDbPool();
      res.statusCode = pool ? 200 : 503;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          ready: !!pool,
          tenantId: getTenantId(),
          checks: { database: !!pool }
        })
      );
      return true;
    }

    if (requestUrl === "/api/visualengine/metrics") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(Metrics.snapshot()));
      return true;
    }

    Metrics.inc(`http.request.${(req.method || "GET").toLowerCase()}`);

    // A browser on another site must not drive the editor APIs.
    if (!isSameOriginRequest(req)) {
      Metrics.inc("http.blocked.cross_origin");
      res.statusCode = 403;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ success: false, error: "Cross-origin request blocked" }));
      return true;
    }

    const clientIp = req.socket?.remoteAddress || "unknown";

    // Reads are cheap, but not free: a loop of reads costs database time.
    if (req.method === "GET") {
      if (!this.readLimiter.take(`${getTenantId()}:${clientIp}`)) {
        Metrics.inc("http.blocked.rate_limited");
        res.statusCode = 429;
        res.end(JSON.stringify({ success: false, error: "Rate limit exceeded" }));
        return true;
      }
    }

    if (req.method === "POST") {
      const ip = clientIp;
      if (!this.writeLimiter.take(`${getTenantId()}:${ip}`)) {
        Metrics.inc("http.blocked.rate_limited");
        res.statusCode = 429;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ success: false, error: "Rate limit exceeded" }));
        return true;
      }
    }

    if (requestUrl === "/api/visualengine/auth" && req.method === "POST") {
      onJsonBody(req, res, async (payload) => {
        res.setHeader("Content-Type", "application/json");
        try {
          const { secretKey } = payload;
          const host = req.headers.host || "localhost:5173";
          const isValid = await this.validateLicenseOnline(secretKey || "", host);
          if (!isValid) {
            Metrics.inc("auth.denied");
            res.statusCode = 401;
            res.end(JSON.stringify({ success: false, error: "Access denied" }));
            return;
          }

          // Short-lived signed token. The client sends it instead of the key.
          const tokenSecret = getTokenSecret();
          const tenantId = getTenantId();
          const ttl = getTokenTtlSeconds();
          const sessionToken = tokenSecret
            ? createSessionToken({ tenantId, role: "editor" }, tokenSecret, ttl)
            : null;

          Metrics.inc("auth.granted");
          res.end(
            JSON.stringify({
              success: true,
              tenantId,
              sessionToken,
              expiresIn: ttl
            })
          );
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          res.end(JSON.stringify({ success: false, error: errMsg }));
        }
      });
      return true;
    }

    if (
      (req.url || "").split("?")[0] === "/api/visualengine/ai/models" &&
      req.method === "GET"
    ) {
      const urlObj = new URL(req.url || "/", "http://localhost");
      const secretKey = urlObj.searchParams.get("secretKey") || "";
      const auth = await this.authorizeRequest(req, secretKey);
      if (!auth.ok) {
        res.setHeader("Content-Type", "application/json");
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: auth.error || "Access denied" }));
        return true;
      }
      res.setHeader("Content-Type", "application/json");
      const settings = readAiSettings();
      res.end(
        JSON.stringify({
          success: true,
          configured: settings.configured,
          ...getAiModelChoices()
        })
      );
      return true;
    }

    if (requestUrl === "/api/visualengine/ai" && req.method === "POST") {
      onJsonBody(req, res, async (payload) => {
        res.setHeader("Content-Type", "application/json");
        try {
          const auth = await this.authorizeRequest(req, payload.secretKey);
          if (!auth.ok) {
            res.statusCode = 401;
            res.end(JSON.stringify({ success: false, error: auth.error || "Access denied" }));
            return;
          }

          const prompt = typeof payload.prompt === "string" ? payload.prompt.trim() : "";
          if (!prompt) {
            res.statusCode = 400;
            res.end(JSON.stringify({ success: false, error: "A prompt is required" }));
            return;
          }
          if (prompt.length > 2000) {
            res.statusCode = 400;
            res.end(JSON.stringify({ success: false, error: "The prompt is too long" }));
            return;
          }

          // Only the selected elements go to the model. That keeps the cost low
          // and stops the model from touching a file the user did not select.
          const rawTargets = Array.isArray(payload.targets) ? payload.targets.slice(0, 20) : [];
          const targets: AiTarget[] = [];
          for (const raw of rawTargets) {
            if (!raw || typeof raw !== "object") continue;
            const item = raw as Record<string, unknown>;
            if (typeof item.veId !== "string" || item.veId.length > 500) continue;
            targets.push({
              veId: item.veId,
              filePath: typeof item.filePath === "string" ? item.filePath.slice(0, 500) : undefined,
              tagName: typeof item.tagName === "string" ? item.tagName.slice(0, 50) : undefined,
              text: typeof item.text === "string" ? item.text.slice(0, 500) : undefined,
              dbTable: typeof item.dbTable === "string" ? item.dbTable.slice(0, 100) : undefined,
              dbColumn: typeof item.dbColumn === "string" ? item.dbColumn.slice(0, 100) : undefined
            });
          }

          if (targets.length === 0) {
            res.statusCode = 400;
            res.end(
              JSON.stringify({ success: false, error: "Select at least one element first" })
            );
            return;
          }

          const settings = readAiSettings();
          if (!settings.configured) {
            Metrics.inc("ai.not_configured");
            res.statusCode = 400;
            res.end(
              JSON.stringify({
                success: false,
                code: "AI_NOT_CONFIGURED",
                error: new AiNotConfiguredError().message
              })
            );
            return;
          }

          // The browser may pick a provider and model. The server checks both
          // against its allow-list and refuses anything else.
          const selection = resolveAiSelection(payload.provider, payload.model);
          if (!selection.ok) {
            res.statusCode = 400;
            res.end(
              JSON.stringify({
                success: false,
                code: "AI_MODEL_NOT_ALLOWED",
                error: selection.error || "The selected AI model is not allowed"
              })
            );
            return;
          }
          const selectedSettings = withAiSelection(settings, selection);
          const action = payload.action === "answer" ? "answer" : "edit";

          if (action === "answer") {
            const pageSummary =
              typeof payload.pageSummary === "string" ? payload.pageSummary.slice(0, 500) : "";
            const messages = buildAskMessages(prompt, targets, pageSummary);
            const rawAnswer = await callAiModel(selectedSettings, messages);
            const answer = parseAiAnswer(rawAnswer);
            Metrics.inc("ai.answer");
            res.end(
              JSON.stringify({
                success: true,
                action: "answer",
                provider: selectedSettings.provider,
                model: selectedSettings.model,
                answer
              })
            );
            return;
          }

          const messages = buildAiMessages(prompt, targets);
          const answer = await callAiModel(selectedSettings, messages);
          const result = parseAiEdits(
            answer,
            targets.map((t) => t.veId)
          );

          Metrics.inc("ai.request");
          res.end(
            JSON.stringify({
              success: true,
              action: "edit",
              provider: selectedSettings.provider,
              model: selectedSettings.model,
              message: result.message,
              edits: result.edits
            })
          );
        } catch (err: unknown) {
          if (err instanceof AiNotConfiguredError) {
            res.statusCode = 400;
            res.end(JSON.stringify({ success: false, code: err.code, error: err.message }));
            return;
          }
          if (err instanceof AiUpstreamError) {
            Metrics.inc("ai.error");
            res.statusCode = 502;
            res.end(JSON.stringify({ success: false, code: err.code, error: err.message }));
            return;
          }
          const message = err instanceof Error ? err.message : String(err);
          Metrics.inc("ai.error");
          res.statusCode = 500;
          res.end(JSON.stringify({ success: false, error: message }));
        }
      });
      return true;
    }

    if (req.url === "/api/visualengine/mutate-code" && req.method === "POST") {
      onJsonBody(req, res, async (payload) => {
        res.setHeader("Content-Type", "application/json");
        try {
          const { filePath, veId, text, className, style, src, href } = payload;
          const secretKey = payload.secretKey;

          const auth = await this.authorizeRequest(req, secretKey);
          if (!auth.ok) {
            res.statusCode = 401;
            res.statusCode = 401;
            res.end(JSON.stringify({ success: false, error: auth.error || "Access denied" }));
            return;
          }

          // Validate each value before it reaches the AST.
          if (text !== undefined) {
            const result = sanitizeText(text);
            if (!result.ok) {
              res.end(JSON.stringify({ success: false, error: result.error }));
              return;
            }
          }
          if (className !== undefined) {
            const result = sanitizeClassName(className);
            if (!result.ok) {
              res.end(JSON.stringify({ success: false, error: result.error }));
              return;
            }
          }
          if (style !== undefined) {
            const result = sanitizeStyle(style, true);
            if (!result.ok) {
              res.end(JSON.stringify({ success: false, error: result.error }));
              return;
            }
          }
          if (src !== undefined) {
            const result = sanitizeUrl(src);
            if (!result.ok) {
              res.end(JSON.stringify({ success: false, error: result.error }));
              return;
            }
          }
          if (href !== undefined) {
            const result = sanitizeUrl(href);
            if (!result.ok) {
              res.end(JSON.stringify({ success: false, error: result.error }));
              return;
            }
          }

          const safeVeId = sanitizeIdentifier(veId, 500);
          if (!safeVeId.ok) {
            res.end(JSON.stringify({ success: false, error: "Invalid element id" }));
            return;
          }
          if (!isSafeRepoPath(filePath)) {
            res.end(
              JSON.stringify({ success: false, error: "Access denied: invalid repository path" })
            );
            return;
          }

                    const mutations = {
            text: typeof text === "string" ? text : undefined,
            oldText: typeof payload.oldText === "string" ? payload.oldText : undefined,
            className: typeof className === "string" ? className : undefined,
            style: style !== undefined ? (sanitizeStyle(style, true).value as Record<string, unknown>) : undefined,
            src: typeof src === "string" ? sanitizeUrl(src).value : undefined,
            href: typeof href === "string" ? sanitizeUrl(href).value : undefined
          };

          const isLocal = isLocalHost(req.headers.host);

          if (isLocal) {
            const safe = resolveSafePath(process.cwd(), filePath);
            if (safe.ok && safe.fullPath && fs.existsSync(safe.fullPath)) {
              const before = fs.readFileSync(safe.fullPath, "utf-8");
              const updated = this.mutateCodeString(before, veId, mutations);
              if (updated !== before) {
                fs.writeFileSync(safe.fullPath, updated, "utf-8");
                this.markVisualEngineWrite(safe.fullPath, updated);
                await OverrideRegistry.registerOverride(veId, filePath, mutations, "draft");
                Metrics.inc("code.mutation.local");
                console.log(`[VisualEngine] Local code file mutated successfully: ${safe.fullPath}`);
                res.end(JSON.stringify({ success: true, local: true, fileHash: sha256(updated) }));
                return;
              }
            }

            // Fallback for runtime-discovered DOM elements (e.g. Next.js Turbopack without Babel line:col)
            const ok = await OverrideRegistry.registerOverride(veId, filePath, mutations, "draft");
            if (ok) {
              Metrics.inc("code.mutation.draft");
              res.end(JSON.stringify({ success: true, local: false, status: "draft" }));
            } else {
              Metrics.inc("code.mutation.no_match");
              res.end(
                JSON.stringify({
                  success: false,
                  error: "No matching element found in the file. Reload the page and try again."
                })
              );
            }
          } else {
            const ok = await OverrideRegistry.registerOverride(veId, filePath, mutations, "draft");
            if (ok) {
              Metrics.inc("code.mutation.draft");
              res.end(JSON.stringify({ success: true, local: false, status: "draft" }));
            } else {
              Metrics.inc("code.mutation.failed");
              res.end(JSON.stringify({ success: false, error: "Database save failed" }));
            }
          }
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          res.end(JSON.stringify({ success: false, error: errMsg }));
        }
      });
      return true;
    }

    if (req.url && req.url.startsWith("/api/visualengine/draft")) {
      const urlObj = new URL(req.url, "http://localhost");
      if (urlObj.pathname === "/api/visualengine/draft") {
        if (req.method === "GET" || req.method === "DELETE") {
          res.setHeader("Content-Type", "application/json");
          const auth = await this.authorizeRequest(
            req,
            urlObj.searchParams.get("secretKey") || undefined
          );
          if (!auth.ok) {
            res.statusCode = 401;
            res.end(JSON.stringify({ success: false, error: auth.error || "Access denied" }));
            return true;
          }
          const pageCheck = sanitizePageKey(urlObj.searchParams.get("page") || "/");
          if (!pageCheck.ok) {
            res.statusCode = 400;
            res.end(JSON.stringify({ success: false, error: pageCheck.error }));
            return true;
          }
          if (req.method === "DELETE") {
            const result = await PageDraftStore.deleteDraft(pageCheck.value);
            res.end(
              JSON.stringify({ success: true, persisted: result.persisted, message: "Draft removed." })
            );
            return true;
          }
          const draft = await PageDraftStore.getDraft(pageCheck.value);
          res.end(JSON.stringify({ success: true, draft, persisted: Boolean(draft) }));
          return true;
        }

        if (req.method === "POST") {
          onJsonBody(req, res, async (payload) => {
            res.setHeader("Content-Type", "application/json");
            try {
              const auth = await this.authorizeRequest(req, payload.secretKey);
              if (!auth.ok) {
                res.statusCode = 401;
                res.end(JSON.stringify({ success: false, error: auth.error || "Access denied" }));
                return;
              }
              const pageCheck = sanitizePageKey(payload.page || "/");
              if (!pageCheck.ok) {
                res.statusCode = 400;
                res.end(JSON.stringify({ success: false, error: pageCheck.error }));
                return;
              }
              if (payload.clear === true) {
                const result = await PageDraftStore.deleteDraft(pageCheck.value);
                res.end(
                  JSON.stringify({ success: true, persisted: result.persisted, message: "Draft removed." })
                );
                return;
              }
              const stateCheck = sanitizePageDraftState(payload.draft);
              if (!stateCheck.ok) {
                res.statusCode = 400;
                res.end(JSON.stringify({ success: false, error: stateCheck.error }));
                return;
              }
              const result = await PageDraftStore.saveDraft(pageCheck.value, stateCheck.value);
              res.end(
                JSON.stringify({
                  success: true,
                  persisted: result.persisted,
                  message: result.persisted
                    ? "Draft saved to the server."
                    : "Draft saved in memory only. No database is configured."
                })
              );
            } catch (err: unknown) {
              const errMsg = err instanceof Error ? err.message : String(err);
              res.end(JSON.stringify({ success: false, error: errMsg }));
            }
          });
          return true;
        }
      }
    }

    if (req.url === "/api/visualengine/publish" && req.method === "POST") {
      onJsonBody(req, res, async (payload) => {
        res.setHeader("Content-Type", "application/json");
        try {
          const { secretKey } = payload;

          const auth = await this.authorizeRequest(req, secretKey);
          if (!auth.ok) {
            res.statusCode = 401;
            res.statusCode = 401;
            res.end(JSON.stringify({ success: false, error: auth.error || "Access denied" }));
            return;
          }

          // The pull request title and note come from the browser. Check them
          // before any file or branch is touched.
          const titleCheck = sanitizePullRequestTitle(payload.title);
          if (!titleCheck.ok) {
            res.end(JSON.stringify({ success: false, error: titleCheck.error }));
            return;
          }
          const noteCheck = sanitizePullRequestNote(payload.note);
          if (!noteCheck.ok) {
            res.end(JSON.stringify({ success: false, error: noteCheck.error }));
            return;
          }
          const authorCheck = sanitizeEditorName(payload.authorName);
          if (!authorCheck.ok) {
            res.end(JSON.stringify({ success: false, error: authorCheck.error }));
            return;
          }
          const commentsCheck = sanitizeDraftComments(payload.comments);
          if (!commentsCheck.ok) {
            res.end(JSON.stringify({ success: false, error: commentsCheck.error }));
            return;
          }

          // Locks live in the stored page draft. The server checks them here so
          // a browser cannot publish a locked element by leaving them out.
          const publishPageCheck = sanitizePageKey(payload.page || "/");
          const publishDraft = publishPageCheck.ok
            ? await PageDraftStore.getDraft(publishPageCheck.value)
            : null;
          const publishLockConflict = findPublishLockConflict(
            publishDraft?.state?.locks,
            payload
          );
          if (publishLockConflict) {
            res.end(JSON.stringify({ success: false, error: publishLockConflict }));
            return;
          }

          const isLocal = isLocalHost(req.headers.host);
          const drafts = await OverrideRegistry.getOverridesByStatus("draft");
          const mergedMap = new Map<string, any>();
          for (const d of Object.values(drafts)) {
            mergedMap.set(d.veId, d);
          }
          if (payload.overrides && typeof payload.overrides === "object") {
            for (const [key, val] of Object.entries(payload.overrides as Record<string, any>)) {
              if (val && typeof val === "object") {
                const veId = val.veId || key;
                const existing = mergedMap.get(veId) || {};
                mergedMap.set(veId, { ...existing, ...val, veId });
              }
            }
          }
          const draftList = Array.from(mergedMap.values());
          const hasClientDrafts =
            (payload.offsets && Object.keys(payload.offsets).length > 0) ||
            (payload.styles && Object.keys(payload.styles).length > 0) ||
            (payload.overrides && Object.keys(payload.overrides).length > 0) ||
            (commentsCheck.value && commentsCheck.value.length > 0);

          if (draftList.length === 0 && !hasClientDrafts) {
            res.end(JSON.stringify({ success: true, message: "No drafts to publish" }));
            return;
          }

          const config = loadConfig();
          const repo = GitSyncService.getRepository();

          if (!repo) {
            if (isLocal) {
              await OverrideRegistry.promoteDrafts();
              Metrics.inc("publish.local");
              res.end(
                JSON.stringify({
                  success: true,
                  local: true,
                  message: "Local publish complete. Drafts promoted to live."
                })
              );
              return;
            }
            Metrics.inc("publish.no_git");
            res.end(
              JSON.stringify({
                success: false,
                error:
                  "Git is not configured. Set GITHUB_REPO_URL and GITHUB_TOKEN in your .env, or publish from localhost."
              })
            );
            return;
          }

          const branchPrefix = config.git?.publishBranchPrefix || "visualengine/publish";
          const publishBranch = `${branchPrefix}-${Date.now()}`;
          // The user can pick the branch the pull request merges into. Default: configured branch.
          const requestedBase =
            typeof payload.baseBranch === "string" && payload.baseBranch.trim().length > 0
              ? payload.baseBranch.trim()
              : repo.baseBranch;
          if (!GitSyncService.isValidBranchName(requestedBase)) {
            res.end(JSON.stringify({ success: false, error: "Invalid target branch name." }));
            return;
          }
          if (requestedBase === publishBranch) {
            res.end(JSON.stringify({ success: false, error: "Pick a target branch that is not the publish branch." }));
            return;
          }
          const baseBranch = requestedBase;
          const baseCheck = await GitSyncService.branchExists(baseBranch);
          if (!baseCheck.exists) {
            res.end(
              JSON.stringify({
                success: false,
                error:
                  baseCheck.error ||
                  `Target branch "${baseBranch}" was not found on GitHub. Pick another branch.`
              })
            );
            return;
          }

          const filesMap: Record<string, typeof draftList> = {};
          for (const draft of draftList) {
            filesMap[draft.filePath] = filesMap[draft.filePath] || [];
            filesMap[draft.filePath].push(draft);
          }

          const results: Array<{ filePath: string; ok: boolean; error?: string }> = [];
          // Old content and a hash of the new content for each committed file, so /revert can undo it safely.
          const publishedFiles: PublishedFileRecord[] = [];

          for (const [filePath, fileDrafts] of Object.entries(filesMap)) {
            if (
              typeof filePath !== "string" ||
              filePath.length > 500 ||
              !isSafeRepoPath(filePath)
            ) {
              results.push({
                filePath,
                ok: false,
                error: "Access denied: invalid repository path"
              });
              continue;
            }

            const fileContent = await GitSyncService.getFileContent(filePath, baseBranch);
            if (!fileContent) {
              results.push({ filePath, ok: false, error: "File not found in the repository" });
              continue;
            }

            // Optimistic locking: do not overwrite a file that changed after the draft.
            const currentHash = sha256(fileContent);
            const conflict = fileDrafts.find(
              (draft) => draft.fileHash && draft.fileHash !== currentHash
            );
            if (conflict) {
              Metrics.inc("publish.conflict");
              results.push({
                filePath,
                ok: false,
                error:
                  "Conflict: the file changed after this draft was made. Reload and edit again."
              });
              continue;
            }

            let updated = fileContent;
            let styleError: string | null = null;
            let urlError: string | null = null;
            for (const draft of fileDrafts) {
              let safeStyle = draft.style;
              if (draft.style !== undefined) {
                const styleCheck = sanitizeStyle(draft.style, true);
                if (!styleCheck.ok) {
                  styleError = styleCheck.error || "Invalid style value";
                  break;
                }
                safeStyle = styleCheck.value;
              }
              let safeSrc = draft.src;
              if (draft.src !== undefined) {
                const srcCheck = sanitizeUrl(draft.src);
                if (!srcCheck.ok) {
                  urlError = srcCheck.error || "Invalid image URL";
                  break;
                }
                safeSrc = srcCheck.value;
              }
              let safeHref = draft.href;
              if (draft.href !== undefined) {
                const hrefCheck = sanitizeUrl(draft.href);
                if (!hrefCheck.ok) {
                  urlError = hrefCheck.error || "Invalid link URL";
                  break;
                }
                safeHref = hrefCheck.value;
              }
              updated = this.mutateCodeString(updated, draft.veId, {
                text: draft.text,
                className: draft.className,
                style: safeStyle,
                src: safeSrc,
                href: safeHref
              });
            }
            if (styleError) {
              results.push({ filePath, ok: false, error: `Invalid style: ${styleError}` });
              continue;
            }
            if (urlError) {
              results.push({ filePath, ok: false, error: `Invalid URL: ${urlError}` });
              continue;
            }

            if (updated === fileContent) {
              // Runtime-DOM / Turbopack / Vercel serverless fallback: search .tsx/.jsx files locally or via GitHub API
              for (const draft of fileDrafts) {
                const oldText = (draft as any).oldText as string | undefined;
                if (!oldText || draft.text === undefined) continue;
                let matchedPath = this.findSourceFileByText(process.cwd(), oldText);
                let realContent = matchedPath
                  ? await GitSyncService.getFileContent(matchedPath, baseBranch)
                  : null;
                if (!matchedPath || !realContent) {
                  const ghMatch = await GitSyncService.findSourceFileByText(oldText, baseBranch);
                  if (ghMatch) {
                    matchedPath = ghMatch.filePath;
                    realContent = ghMatch.content;
                  }
                }
                if (!matchedPath || !realContent) continue;
                const escaped = oldText.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                const jsxTextRegex = new RegExp(`(>\\s*)${escaped}(\\s*<)`);
                const patched = realContent.replace(jsxTextRegex, `$1${draft.text}$2`);
                if (patched !== realContent) {
                  const commit = await GitSyncService.commitFileChange(
                    matchedPath,
                    patched,
                    `VisualEngine: update text in ${matchedPath}`,
                    { branch: publishBranch, createBranchFrom: baseBranch }
                  );
                  results.push({ filePath: matchedPath, ok: commit.ok, error: commit.error });
                  if (commit.ok) {
                    publishedFiles.push({
                      filePath: matchedPath,
                      oldContent: realContent,
                      oldHash: sha256(realContent),
                      newHash: sha256(patched)
                    });
                  }
                }
              }
              continue;
            }

            const commit = await GitSyncService.commitFileChange(
              filePath,
              updated,
              `VisualEngine: publish visual edit for ${filePath}`,
              { branch: publishBranch, createBranchFrom: baseBranch }
            );
            results.push({ filePath, ok: commit.ok, error: commit.error });
            if (commit.ok) {
              publishedFiles.push({
                filePath,
                oldContent: fileContent,
                oldHash: sha256(fileContent),
                newHash: sha256(updated)
              });
            }
          }

          // If no .tsx file was directly patched (e.g. Next.js Turbopack runtime-DOM edits, offsets, or styles),
          // commit .visualengine-overrides.json to the publish branch so the branch & PR are created end-to-end.
          if (results.length === 0) {
            const overridesPayload = JSON.stringify(
              {
                publishedAt: new Date().toISOString(),
                drafts: draftList,
                offsets: payload.offsets || {},
                styles: payload.styles || {},
                overrides: payload.overrides || {},
                authorName: authorCheck.value || undefined,
                comments: commentsCheck.value || []
              },
              null,
              2
            );
            const oldOverrides = await GitSyncService.getFileContent(
              ".visualengine-overrides.json",
              baseBranch
            );
            const commit = await GitSyncService.commitFileChange(
              ".visualengine-overrides.json",
              overridesPayload,
              "VisualEngine: publish visual overrides",
              { branch: publishBranch, createBranchFrom: baseBranch }
            );
            results.push({
              filePath: ".visualengine-overrides.json",
              ok: commit.ok,
              error: commit.error
            });
            if (commit.ok) {
              publishedFiles.push({
                filePath: ".visualengine-overrides.json",
                oldContent: oldOverrides,
                oldHash: oldOverrides !== null ? sha256(oldOverrides) : null,
                newHash: sha256(overridesPayload)
              });
            }
          }

          const failed = results.filter((result) => !result.ok);
          if (failed.length > 0 || !results.some((r) => r.ok)) {
            Metrics.inc("publish.failed");
            res.end(
              JSON.stringify({
                success: false,
                error:
                  failed[0]?.error ||
                  "Publish stopped. Some files failed. No drafts were promoted.",
                files: results
              })
            );
            return;
          }

          const pullRequestTitle =
            titleCheck.value || config.git?.pullRequestTitle || "VisualEngine: visual edits";
          const pullRequestBody = buildPullRequestBody({
            note: noteCheck.value,
            authorName: authorCheck.value,
            comments: commentsCheck.value,
            tenant: getTenantId(),
            baseBranch,
            files: results.map((result) => result.filePath)
          });
          const pullRequest =
            config.git?.createPullRequest === false
              ? null
              : await GitSyncService.openPullRequest(
                  publishBranch,
                  baseBranch,
                  pullRequestTitle,
                  pullRequestBody
                );

          // Remember the last published PR for this tenant so /revert can undo it.
          await PublishedChangeStore.saveLastPublished({
            pullRequestNumber: pullRequest?.number ?? null,
            pullRequestUrl: pullRequest?.url ?? null,
            title: pullRequestTitle,
            baseBranch,
            publishBranch,
            files: publishedFiles,
            publishedAt: new Date().toISOString()
          });

          await OverrideRegistry.promoteDrafts();
          Metrics.inc("publish.ok");
          res.end(
            JSON.stringify({
              success: true,
              branch: publishBranch,
              baseBranch,
              pullRequestUrl: pullRequest?.url ?? null,
              pullRequestTitle: pullRequest ? pullRequestTitle : null,
              pullRequestNumber: pullRequest?.number ?? null,
              files: results,
              message: pullRequest
                ? `Published to branch ${publishBranch} and opened a pull request into ${baseBranch}.`
                : `Published to branch ${publishBranch}.`
            })
          );
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          res.end(JSON.stringify({ success: false, error: errMsg }));
        }
      });
      return true;
    }

    if (req.url === "/api/visualengine/revert" && req.method === "POST") {
      onJsonBody(req, res, async (payload) => {
        res.setHeader("Content-Type", "application/json");
        try {
          const auth = await this.authorizeRequest(req, payload.secretKey);
          if (!auth.ok) {
            res.statusCode = 401;
            res.end(JSON.stringify({ success: false, error: auth.error || "Access denied" }));
            return;
          }

          const repo = GitSyncService.getRepository();
          if (!repo) {
            res.end(
              JSON.stringify({
                success: false,
                error:
                  "Git is not configured. Set GITHUB_REPO_URL and GITHUB_TOKEN in your .env to revert."
              })
            );
            return;
          }

          const record = await PublishedChangeStore.getLastPublished();
          if (!record) {
            res.end(
              JSON.stringify({
                success: false,
                error: "No published change to revert for this tenant."
              })
            );
            return;
          }
          if (record.revertedAt) {
            res.end(
              JSON.stringify({
                success: false,
                error: "The last published change was already reverted."
              })
            );
            return;
          }
          if (!record.pullRequestNumber) {
            res.end(
              JSON.stringify({
                success: false,
                error: "The last publish did not open a pull request. There is nothing to revert on GitHub."
              })
            );
            return;
          }

          // The pull request must still be open. A merged or closed PR gets a clear message.
          const prState = await GitSyncService.getPullRequest(record.pullRequestNumber);
          if (!prState.ok) {
            res.end(
              JSON.stringify({
                success: false,
                error: prState.error || "Could not check the published pull request."
              })
            );
            return;
          }
          if (prState.merged) {
            res.end(
              JSON.stringify({
                success: false,
                error: `Pull request #${record.pullRequestNumber} is already merged. Nothing to revert.`
              })
            );
            return;
          }
          if (prState.state === "closed") {
            res.end(
              JSON.stringify({
                success: false,
                error: `Pull request #${record.pullRequestNumber} is already closed. Nothing to revert.`
              })
            );
            return;
          }

          const revertBase =
            prState.baseBranch && GitSyncService.isValidBranchName(prState.baseBranch)
              ? prState.baseBranch
              : record.baseBranch;
          if (!GitSyncService.isValidBranchName(revertBase)) {
            res.end(JSON.stringify({ success: false, error: "Invalid base branch name for revert." }));
            return;
          }
          if (!record.files || record.files.length === 0) {
            res.end(
              JSON.stringify({ success: false, error: "The last publish has no files to revert." })
            );
            return;
          }

          const baseCheck = await GitSyncService.branchExists(revertBase);
          if (!baseCheck.exists) {
            res.end(
              JSON.stringify({
                success: false,
                error: baseCheck.error || `Base branch "${revertBase}" was not found on GitHub.`
              })
            );
            return;
          }

          // Check every file first, before any branch or file is touched.
          const restorations: Array<{ file: PublishedFileRecord; current: string | null }> = [];
          for (const file of record.files) {
            if (!file || typeof file.filePath !== "string" || file.filePath.length > 500) {
              res.end(JSON.stringify({ success: false, error: "Invalid file in the published record." }));
              return;
            }
            if (
              file.filePath !== ".visualengine-overrides.json" &&
              !isSafeRepoPath(file.filePath)
            ) {
              res.end(
                JSON.stringify({ success: false, error: `Access denied: invalid path ${file.filePath}` })
              );
              return;
            }
            const current = await GitSyncService.getFileContent(file.filePath, revertBase);
            if (current === null && file.oldContent !== null) {
              res.end(
                JSON.stringify({
                  success: false,
                  error: `Could not read ${file.filePath} from branch "${revertBase}".`
                })
              );
              return;
            }
            if (current !== null && file.newHash) {
              const currentHash = sha256(current);
              // Refuse when the file changed again after the publish.
              const matchesPublished = currentHash === file.newHash;
              const matchesOld = file.oldHash !== null && currentHash === file.oldHash;
              if (!matchesPublished && !matchesOld) {
                Metrics.inc("revert.conflict");
                res.end(
                  JSON.stringify({
                    success: false,
                    error: `Conflict: ${file.filePath} changed again after the publish. Revert stopped.`
                  })
                );
                return;
              }
            }
            restorations.push({ file, current });
          }

          const config = loadConfig();
          const branchPrefix = config.git?.revertBranchPrefix || "visualengine/revert";
          const revertBranch = `${branchPrefix}-${Date.now()}`;
          if (!GitSyncService.isValidBranchName(revertBranch)) {
            res.end(JSON.stringify({ success: false, error: "Invalid revert branch name." }));
            return;
          }

          // Cut the new branch from the PR's base branch.
          const branchResult = await GitSyncService.ensureBranch(revertBranch, revertBase);
          if (!branchResult.ok) {
            res.end(
              JSON.stringify({
                success: false,
                error: branchResult.error || "Could not create the revert branch."
              })
            );
            return;
          }

          const revertResults: Array<{ filePath: string; ok: boolean; oldHash: string | null }> = [];
          for (const { file, current } of restorations) {
            if (file.oldContent === null) {
              if (current === null) {
                revertResults.push({ filePath: file.filePath, ok: true, oldHash: file.oldHash });
                continue;
              }
              const removed = await GitSyncService.deleteFile(
                file.filePath,
                `VisualEngine: revert ${file.filePath}`,
                { branch: revertBranch, createBranchFrom: revertBase }
              );
              if (!removed.ok) {
                res.end(
                  JSON.stringify({
                    success: false,
                    error: `Revert stopped: ${removed.error || "could not remove a new file."}`
                  })
                );
                return;
              }
              revertResults.push({ filePath: file.filePath, ok: true, oldHash: file.oldHash });
              continue;
            }

            const commit = await GitSyncService.commitFileChange(
              file.filePath,
              file.oldContent,
              `VisualEngine: revert visual edit for ${file.filePath}`,
              { branch: revertBranch, createBranchFrom: revertBase }
            );
            if (!commit.ok) {
              res.end(
                JSON.stringify({
                  success: false,
                  error: `Revert stopped: ${commit.error || "could not put the old file back."}`
                })
              );
              return;
            }
            revertResults.push({ filePath: file.filePath, ok: true, oldHash: file.oldHash });
          }

          const revertTitle = `Revert: ${record.title || "VisualEngine visual edits"} (PR #${record.pullRequestNumber})`.slice(0, 120);
          const revertBody = `Reverts pull request #${record.pullRequestNumber}.\n\nAutomated revert from VisualEngine.\n\nTenant: ${getTenantId()}\nBase branch: ${revertBase}\n\nFiles:\n${record.files
            .map((file) => `- ${file.filePath}`)
            .join("\n")}`;
          const revertPullRequest = await GitSyncService.openPullRequest(
            revertBranch,
            revertBase,
            revertTitle,
            revertBody
          );
          if (!revertPullRequest) {
            res.end(
              JSON.stringify({
                success: false,
                branch: revertBranch,
                baseBranch: revertBase,
                error:
                  "The revert branch was created, but GitHub did not open the revert pull request."
              })
            );
            return;
          }

          await PublishedChangeStore.markReverted();
          Metrics.inc("revert.ok");
          res.end(
            JSON.stringify({
              success: true,
              branch: revertBranch,
              baseBranch: revertBase,
              pullRequestUrl: revertPullRequest.url,
              pullRequestNumber: revertPullRequest.number,
              revertedPullRequestNumber: record.pullRequestNumber,
              files: revertResults,
              message: `Created revert branch ${revertBranch} from ${revertBase} and opened pull request #${revertPullRequest.number}.`
            })
          );
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          res.end(JSON.stringify({ success: false, error: errMsg }));
        }
      });
      return true;
    }

    if (req.url && req.url.startsWith("/api/visualengine/branches") && req.method === "GET") {
      const urlObj = new URL(req.url, "http://localhost");
      const secretKey = urlObj.searchParams.get("secretKey") || "";
      const auth = await this.authorizeRequest(req, secretKey);
      res.setHeader("Content-Type", "application/json");
      if (!auth.ok) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: auth.error || "Access denied" }));
        return true;
      }
      const repo = GitSyncService.getRepository();
      if (!repo) {
        res.end(
          JSON.stringify({
            success: true,
            gitConfigured: false,
            branches: [],
            defaultBranch: "main",
            configuredBranch: null
          })
        );
        return true;
      }
      const config = loadConfig();
      const result = await GitSyncService.listBranches();
      res.end(
        JSON.stringify({
          success: result.ok,
          gitConfigured: true,
          repo: `${repo.owner}/${repo.repo}`,
          defaultTitle: config.git?.pullRequestTitle || "VisualEngine: visual edits",
          branches: result.branches,
          defaultBranch: result.defaultBranch,
          configuredBranch: repo.baseBranch,
          error: result.error
        })
      );
      return true;
    }

    if (
      req.url &&
      req.url.startsWith("/api/visualengine/branch-preview") &&
      req.method === "GET"
    ) {
      const urlObj = new URL(req.url, "http://localhost");
      const secretKey = urlObj.searchParams.get("secretKey") || "";
      const auth = await this.authorizeRequest(req, secretKey);
      res.setHeader("Content-Type", "application/json");
      if (!auth.ok) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: auth.error || "Access denied" }));
        return true;
      }
      const branch = urlObj.searchParams.get("branch") || "";
      if (!GitSyncService.isValidBranchName(branch)) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: "Invalid branch name" }));
        return true;
      }
      const repo = GitSyncService.getRepository();
      if (!repo) {
        res.end(
          JSON.stringify({
            success: true,
            branch,
            baseBranch: "main",
            configuredBranch: null,
            files: [],
            overrides: {},
            textReplacements: [],
            count: 0
          })
        );
        return true;
      }
      const baseBranch = repo.baseBranch;
      if (branch === baseBranch) {
        res.end(
          JSON.stringify({
            success: true,
            branch,
            baseBranch,
            configuredBranch: baseBranch,
            files: [],
            overrides: {},
            textReplacements: [],
            count: 0
          })
        );
        return true;
      }
      try {
        const exists = await GitSyncService.branchExists(branch);
        if (!exists.ok) {
          res.end(
            JSON.stringify({
              success: false,
              branch,
              baseBranch,
              configuredBranch: baseBranch,
              error: exists.error || "Could not check the branch."
            })
          );
          return true;
        }
        if (!exists.exists) {
          res.end(
            JSON.stringify({
              success: false,
              branch,
              baseBranch,
              configuredBranch: baseBranch,
              error: `Branch "${branch}" does not exist on GitHub.`
            })
          );
          return true;
        }
        const compared = await GitSyncService.compareBranches(baseBranch, branch);
        if (!compared.ok) {
          res.end(
            JSON.stringify({
              success: false,
              branch,
              baseBranch,
              configuredBranch: baseBranch,
              error: compared.error || "Could not compare the branch."
            })
          );
          return true;
        }
        const overrides: Record<string, any> = {};
        const files: string[] = [];
        const textReplacements: Array<{ oldText: string; newText: string }> = [];
        for (const file of compared.files.slice(0, 40)) {
          if (file.status === "removed") continue;
          if (file.filename === ".visualengine-overrides.json") {
            const raw = await GitSyncService.getFileContent(file.filename, branch);
            if (!raw) continue;
            try {
              const parsed = JSON.parse(raw);
              const branchOverrides = parsed?.overrides;
              if (branchOverrides && typeof branchOverrides === "object") {
                for (const [veId, value] of Object.entries(branchOverrides)) {
                  if (!value || typeof value !== "object") continue;
                  const src: any = value;
                  const entry: Record<string, any> = { veId, status: "branch" };
                  if (typeof src.filePath === "string") entry.filePath = src.filePath;
                  if (typeof src.text === "string") entry.text = src.text;
                  if (typeof src.className === "string") entry.className = src.className;
                  if (typeof src.src === "string") entry.src = src.src;
                  if (typeof src.href === "string") entry.href = src.href;
                  if (src.style && typeof src.style === "object") {
                    const style: Record<string, any> = {};
                    for (const [key, styleValue] of Object.entries(src.style)) {
                      if (typeof styleValue === "string" || typeof styleValue === "number") {
                        style[key] = styleValue;
                      }
                    }
                    if (Object.keys(style).length > 0) entry.style = style;
                  }
                  overrides[veId] = entry;
                }
              }
              const branchStyles = parsed?.styles;
              if (branchStyles && typeof branchStyles === "object") {
                for (const [veId, value] of Object.entries(branchStyles)) {
                  const src: any = value;
                  if (!src || typeof src !== "object") continue;
                  const style: Record<string, any> = {};
                  if (src.bold) style.fontWeight = 700;
                  if (src.italic) style.fontStyle = "italic";
                  if (typeof src.color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(src.color)) {
                    style.color = src.color;
                  }
                  if (Object.keys(style).length === 0) continue;
                  overrides[veId] = {
                    ...(overrides[veId] || {}),
                    veId,
                    status: "branch",
                    style: { ...(overrides[veId]?.style || {}), ...style }
                  };
                }
              }
              files.push(file.filename);
            } catch {
              // Ignore a malformed branch overrides file.
            }
            continue;
          }
          if (!/\.(tsx|jsx)$/.test(file.filename)) continue;
          const [baseContent, headContent] = await Promise.all([
            GitSyncService.getFileContent(file.filename, baseBranch),
            GitSyncService.getFileContent(file.filename, branch)
          ]);
          if (!baseContent || !headContent || baseContent === headContent) continue;
          const diff = diffBranchFile(file.filename, baseContent, headContent);
          if (Object.keys(diff.overrides).length === 0 && diff.textReplacements.length === 0) continue;
          for (const [veId, entry] of Object.entries(diff.overrides)) {
            overrides[veId] = { ...(overrides[veId] || {}), ...(entry as any) };
          }
          for (const replacement of diff.textReplacements) {
            if (
              replacement.newText &&
              !textReplacements.some(
                (item) => item.oldText === replacement.oldText && item.newText === replacement.newText
              )
            ) {
              textReplacements.push(replacement);
            }
          }
          files.push(file.filename);
        }
        const uncoveredReplacements = textReplacements.filter(
          (replacement) =>
            !Object.values(overrides).some(
              (entry: any) =>
                entry?.oldText === replacement.oldText && entry?.text === replacement.newText
            )
        );
        res.end(
          JSON.stringify({
            success: true,
            branch,
            baseBranch,
            configuredBranch: baseBranch,
            files,
            overrides,
            textReplacements: uncoveredReplacements,
            count: Object.keys(overrides).length + uncoveredReplacements.length
          })
        );
      } catch (err: unknown) {
        res.end(
          JSON.stringify({
            success: false,
            branch,
            baseBranch,
            configuredBranch: baseBranch,
            error: err instanceof Error ? err.message : String(err)
          })
        );
      }
      return true;
    }

    if (req.url && req.url.startsWith("/api/visualengine/github-check") && req.method === "POST") {
      onJsonBody(req, res, async (payload) => {
        res.setHeader("Content-Type", "application/json");
        try {
          const auth = await this.authorizeRequest(req, payload.secretKey);
          if (!auth.ok) {
            res.statusCode = 401;
            res.end(JSON.stringify({ success: false, error: auth.error || "Access denied" }));
            return;
          }
          const repo = GitSyncService.getRepository();
          if (!repo) {
            res.end(
              JSON.stringify({
                success: true,
                configured: false,
                ok: false,
                error:
                  "GitHub settings (GITHUB_REPO_URL and GITHUB_TOKEN) are not set in your .env."
              })
            );
            return;
          }
          const repoName = `${repo.owner}/${repo.repo}`;
          const result = await GitSyncService.listBranches();
          if (!result.ok) {
            res.end(
              JSON.stringify({
                success: true,
                configured: true,
                ok: false,
                repo: repoName,
                defaultBranch: repo.baseBranch,
                branchCount: 0,
                error: result.error || "Could not reach GitHub."
              })
            );
            return;
          }
          res.end(
            JSON.stringify({
              success: true,
              configured: true,
              ok: true,
              repo: repoName,
              defaultBranch: result.defaultBranch,
              configuredBranch: repo.baseBranch,
              branchCount: result.branches.length
            })
          );
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          res.end(JSON.stringify({ success: false, error: errMsg }));
        }
      });
      return true;
    }

    if ((req.url || "").split("?")[0] === "/api/visualengine/setup" && req.method === "POST") {
      onJsonBody(req, res, async (payload) => {
        res.setHeader("Content-Type", "application/json");
        try {
          const auth = await this.authorizeRequest(req, payload.secretKey);
          if (!auth.ok) {
            res.statusCode = 401;
            res.end(JSON.stringify({ success: false, error: auth.error || "Access denied" }));
            return;
          }
          const validation = validateSetupPayload(payload);
          if (!validation.ok) {
            res.statusCode = 400;
            res.end(
              JSON.stringify({
                success: false,
                field: validation.field,
                error: validation.error
              })
            );
            return;
          }
          const values = validation.values;
          const keys = Object.keys(values);
          const local = isLocalHost(req.headers.host);
          if (!local) {
            // A deployed server may have a read-only file system. Never try to write there.
            // The reply gives only the key names. The browser shows the values to copy.
            res.end(
              JSON.stringify({
                success: true,
                saved: false,
                written: false,
                mode: "copy",
                keys,
                message: "This host cannot write .env. Copy these values into your server .env file, then restart the server."
              })
            );
            return;
          }
          const envDir = process.env.VISUALENGINE_ENV_DIR || process.cwd();
          const written = writeEnvFile(envDir, values);
          if (!written.ok) {
            // Never put the values in a log line or a reply.
            console.warn("[VisualEngine API] Could not write .env file.");
            res.statusCode = 500;
            res.end(
              JSON.stringify({
                success: false,
                saved: false,
                written: false,
                mode: "copy",
                keys,
                error: "Could not write .env. Copy the values into your .env file by hand."
              })
            );
            return;
          }
          // Make the new values active now, so the Check step works without a restart.
          for (const key of keys) process.env[key] = values[key];
          res.end(
            JSON.stringify({
              success: true,
              saved: true,
              written: true,
              mode: "local",
              file: ".env",
              keys,
              message: "Saved to .env. Secrets stay on the server."
            })
          );
        } catch (err: unknown) {
          console.warn("[VisualEngine API] Setup failed.");
          res.statusCode = 500;
          res.end(JSON.stringify({ success: false, error: "Could not save setup values." }));
        }
      });
      return true;
    }

    if (req.url && req.url.startsWith("/api/visualengine/config") && req.method === "GET") {
      const urlObj = new URL(req.url, "http://localhost");
      const secretKey = urlObj.searchParams.get("secretKey") || "";
      const auth = await this.authorizeRequest(req, secretKey);
      if (!auth.ok) {
        res.setHeader("Content-Type", "application/json");
        res.statusCode = 401;
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: auth.error || "Access denied" }));
        return true;
      }
      res.setHeader("Content-Type", "application/json");
      const gitConfigured = Boolean(GitSyncService.getRepository());
      if (fs.existsSync(configPath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(configPath, "utf-8"));
          res.end(JSON.stringify(Object.assign({}, redactSecrets(parsed), { gitConfigured })));
        } catch {
          res.end(JSON.stringify({ scale: "small", gitConfigured }));
        }
      } else {
        res.end(JSON.stringify({ scale: "small", gitConfigured }));
      }
      return true;
    }

    if (req.url && req.url.startsWith("/api/visualengine/db") && req.method === "GET") {
      const urlObj = new URL(req.url, "http://localhost");
      const secretKey = urlObj.searchParams.get("secretKey") || "";
      const auth = await this.authorizeRequest(req, secretKey);
      if (!auth.ok) {
        res.setHeader("Content-Type", "application/json");
        res.statusCode = 401;
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: auth.error || "Access denied" }));
        return true;
      }
      res.setHeader("Content-Type", "application/json");
      const pool = await this.getDbPool();
      const { settingsId, userId } = getRecordIds();
      let overrides = {};
      try {
        overrides = await OverrideRegistry.getOverridesByStatus("live");
      } catch (err: any) {
        console.warn("[VisualEngine API] Overrides retrieval failed:", err.message);
      }

      if (pool) {
        try {
          const settingsRes = await pool.query("SELECT bannerText FROM settings WHERE id = $1", [
            settingsId
          ]);
          const userRes = await pool.query(
            'SELECT username, "IsPremium", role FROM "user" WHERE id = $1',
            [userId]
          );
          res.end(
            JSON.stringify({
              user: userRes.rows[0] || { username: "nilay_mathur", IsPremium: false, role: "User" },
              settings: settingsRes.rows[0] || { bannerText: "Welcome to visualengine-demo" },
              overrides
            })
          );
          return true;
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          console.error("[VisualEngine API] Read DB failed:", errMsg);
          Metrics.inc("db.read_failed");
          res.statusCode = 500;
          // The database message can name tables and columns, so it stays in the log.
          res.end(JSON.stringify({ success: false, error: "Database query failed" }));
          return true;
        }
      } else {
        // No database configured (local development without Postgres): serve demo defaults
        res.end(
          JSON.stringify({
            user: { username: "nilay_mathur", IsPremium: false, role: "User" },
            settings: { bannerText: "Welcome to visualengine-demo" },
            overrides,
            source: "memory"
          })
        );
        return true;
      }
    }

    if (req.url === "/api/visualengine/save" && req.method === "POST") {
      onJsonBody(req, res, async (payload) => {
        res.setHeader("Content-Type", "application/json");
        try {
          const { db, mutations, secretKey, idempotencyKey, pageUrl } = payload;

          const auth = await this.authorizeRequest(req, secretKey);
          if (!auth.ok) {
            res.statusCode = 401;
            res.statusCode = 401;
            res.end(JSON.stringify({ success: false, error: auth.error || "Access denied" }));
            return;
          }

          // A retry with the same key returns the first result instead of writing twice.
          const replayKey =
            typeof idempotencyKey === "string" &&
            idempotencyKey.length >= 8 &&
            idempotencyKey.length <= 200
              ? `save:${getTenantId()}:${idempotencyKey}`
              : null;

          if (replayKey) {
            const previous = this.idempotency.get<Record<string, unknown>>(replayKey);
            if (previous) {
              Metrics.inc("save.idempotent_replay");
              res.end(JSON.stringify({ ...previous, replayed: true }));
              return;
            }
          }

          const respond = (output: Record<string, unknown>) => {
            if (replayKey) this.idempotency.set(replayKey, output);
            res.end(JSON.stringify(output));
          };

          // Locks live in the stored page draft. Check them before any write,
          // so a browser cannot save a locked value by leaving locks out.
          let savePage = "/";
          if (typeof payload.page === "string") {
            const pageCheck = sanitizePageKey(payload.page);
            if (pageCheck.ok) savePage = pageCheck.value;
          } else if (typeof pageUrl === "string") {
            try {
              savePage = new URL(pageUrl, "http://localhost").pathname || "/";
            } catch {}
          }
          const saveDraft = await PageDraftStore.getDraft(savePage);
          const saveLockConflict = findSaveLockConflict(
            saveDraft?.state?.locks,
            saveDraft?.state,
            payload
          );
          if (saveLockConflict) {
            res.end(JSON.stringify({ success: false, error: saveLockConflict }));
            return;
          }

          const { settingsId, userId } = getRecordIds();
          const pool = await this.getDbPool();

          // Only plain values may reach a column. Any other shape is refused here.
          const cleanDb: Record<string, Record<string, unknown>> = {};
          if (db && typeof db === "object" && !Array.isArray(db)) {
            for (const [tableName, row] of Object.entries(db as Record<string, unknown>)) {
              if (!row || typeof row !== "object" || Array.isArray(row)) continue;
              const cleanRow: Record<string, unknown> = {};
              for (const [columnName, value] of Object.entries(row as Record<string, unknown>)) {
                const clean = sanitizeDbValue(value);
                if (!clean.ok) {
                  respond({
                    success: false,
                    error: `Invalid value for ${tableName}.${columnName}: ${clean.error}`
                  });
                  return;
                }
                cleanRow[columnName] = clean.value;
              }
              cleanDb[tableName] = cleanRow;
            }
          }

          // Build one batch of writes, then send them in a single transaction.
          const statements: Array<{ text: string; values: unknown[] }> = [];

          if (cleanDb.settings) {
            statements.push({
              text: "UPDATE settings SET bannerText = $1 WHERE id = $2",
              values: [cleanDb.settings.bannerText, settingsId]
            });
          }
          if (cleanDb.user) {
            statements.push({
              text: 'UPDATE "user" SET username = $1, "IsPremium" = $2, role = $3 WHERE id = $4',
              values: [cleanDb.user.username, cleanDb.user.IsPremium, cleanDb.user.role, userId]
            });
          }

          if (Array.isArray(mutations)) {
            for (const mutation of mutations) {
              const { table, column, recordId, value } = (mutation || {}) as Record<string, any>;
              const cleanValue = sanitizeDbValue(value);
              if (!cleanValue.ok) {
                respond({ success: false, error: `Invalid value: ${cleanValue.error}` });
                return;
              }
              if (
                typeof table !== "string" ||
                typeof column !== "string" ||
                !SQL_IDENTIFIER.test(table) ||
                !SQL_IDENTIFIER.test(column)
              ) {
                respond({ success: false, error: "Invalid table or column name" });
                return;
              }
              // A record id is a short string. A wrong type falls back to the bound row.
              const safeRecordId =
                typeof recordId === "string" && recordId.length > 0 && recordId.length <= 200
                  ? recordId
                  : table === "settings"
                    ? settingsId
                    : userId;
              statements.push({
                text: `UPDATE ${quoteIdent(table)} SET ${quoteIdent(column)} = $1 WHERE id = $2`,
                values: [cleanValue.value, safeRecordId]
              });
            }
          }

          if (statements.length === 0) {
            respond({ success: true, persisted: false, message: "Nothing to save" });
            return;
          }

          if (!pool) {
            // No database configured (local development): keep the edit in session memory.
            console.warn(
              "[VisualEngine API] DATABASE_URL is not configured. Saved values stay in memory for this session."
            );
            respond({ success: true, persisted: false, tenantId: getTenantId() });
            return;
          }

          let client: any = null;
          try {
            if (typeof (pool as any).connect === "function") {
              client = await (pool as any).connect();
              await client.query("BEGIN");
              for (const statement of statements) {
                await client.query(statement.text, statement.values);
              }
              await client.query("COMMIT");
              client.release?.();
              client = null;
            } else {
              for (const statement of statements) {
                await pool.query(statement.text, statement.values);
              }
            }
          } catch (err: unknown) {
            if (client) {
              try {
                await client.query("ROLLBACK");
              } catch {}
              try {
                client.release?.();
              } catch {}
            }
            Metrics.inc("save.failed");
            const errMsg = err instanceof Error ? err.message : String(err);
            respond({ success: false, error: errMsg });
            return;
          }

          // Real cache eviction: Redis keys and the CDN route.
          await CacheInvalidationService.invalidateCache({
            table: "settings",
            recordId: settingsId,
            pageUrl
          });
          await CacheInvalidationService.invalidateCache({
            table: "user",
            recordId: userId,
            pageUrl
          });

          Metrics.inc("save.ok");
          respond({
            success: true,
            persisted: true,
            tenantId: getTenantId(),
            statements: statements.length
          });
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          res.end(JSON.stringify({ success: false, error: errMsg }));
        }
      });
      return true;
    }

    return false;
  }
}

const docsHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>VisualEngine Documentation - Developer Portal</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32' fill='none'%3E%3Cdefs%3E%3ClinearGradient id='ve-bg' x1='0' y1='0' x2='32' y2='32' gradientUnits='userSpaceOnUse'%3E%3Cstop offset='0' stop-color='%23863bff'/%3E%3Cstop offset='1' stop-color='%234f46e5'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='32' height='32' rx='8' fill='url(%23ve-bg)'/%3E%3Cpath d='M8 9 L16 23 L24 9' stroke='%23ffffff' stroke-width='3' stroke-linecap='round' stroke-linejoin='round' fill='none'/%3E%3Ccircle cx='16' cy='23' r='2.5' fill='%2322d3ee'/%3E%3C/svg%3E" />
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=Outfit:wght@500;600;700;800&family=Fira+Code:wght@400;500&display=swap" rel="stylesheet">
  <style>
    :root {
      --bg-dark: #09090b;
      --bg-sidebar: #09090b;
      --bg-card: #18181b;
      --border: #27272a;
      --text-primary: #fafafa;
      --text-secondary: #94a3b8;
      --accent: #06b6d4;
      --accent-bg: rgba(6, 182, 212, 0.1);
      --font-sans: 'Inter', system-ui, sans-serif;
      --font-title: 'Outfit', sans-serif;
      --font-mono: 'Fira Code', monospace;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      background-color: var(--bg-dark);
      color: #cbd5e1;
      font-family: var(--font-sans);
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
      display: flex;
      min-height: 100vh;
      overflow-x: hidden;
    }
    
    /* Layout */
    .sidebar {
      width: 290px;
      border-right: 1px solid var(--border);
      background-color: var(--bg-sidebar);
      padding: 32px 24px;
      position: fixed;
      top: 0;
      bottom: 0;
      left: 0;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 20px;
      z-index: 10;
    }
    .main-content {
      margin-left: 290px;
      flex: 1;
      padding: 56px 80px;
      max-width: 1200px;
      overflow-y: auto;
    }

    /* Header */
    .header-logo {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
    }
    .header-title {
      font-family: var(--font-title);
      font-size: 19px;
      font-weight: 800;
      color: var(--text-primary);
    }
    .header-badge {
      font-size: 11px;
      background: var(--border);
      color: var(--text-secondary);
      padding: 3px 8px;
      border-radius: 4px;
      font-weight: 600;
      display: inline-block;
    }
    
    /* Navigation Grouping */
    .nav-group-title {
      font-size: 11px;
      font-weight: 700;
      color: #4b5563;
      letter-spacing: 0.08em;
      padding: 18px 10px 6px 10px;
      text-transform: uppercase;
    }
    .nav-btn {
      width: 100%;
      text-align: left;
      padding: 9px 12px;
      border-radius: 6px;
      border: none;
      background: transparent;
      color: var(--text-secondary);
      font-size: 14.5px;
      font-weight: 500;
      cursor: pointer;
      display: flex;
      align-items: center;
      transition: all 0.15s ease-in-out;
    }
    .nav-btn:hover {
      background-color: rgba(255, 255, 255, 0.03);
      color: var(--text-primary);
    }
    .nav-btn.active {
      background-color: var(--accent-bg);
      color: #22d3ee;
      font-weight: 700;
    }

    /* Scrollbars */
    ::-webkit-scrollbar {
      width: 6px;
      height: 6px;
    }
    ::-webkit-scrollbar-track {
      background: transparent;
    }
    ::-webkit-scrollbar-thumb {
      background-color: var(--border);
      border-radius: 4px;
    }

    /* Content Typography */
    h1 {
      font-family: var(--font-title);
      font-size: 40px;
      font-weight: 800;
      color: var(--text-primary);
      margin-bottom: 12px;
      letter-spacing: -0.03em;
    }
    h2 {
      font-family: var(--font-title);
      font-size: 24px;
      font-weight: 700;
      color: var(--text-primary);
      margin-top: 44px;
      margin-bottom: 16px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 8px;
    }
    h3 {
      font-family: var(--font-sans);
      font-size: 18px;
      font-weight: 700;
      color: var(--text-primary);
      margin-top: 32px;
      margin-bottom: 12px;
    }
    p {
      font-size: 16px;
      color: #cbd5e1;
      margin-bottom: 20px;
      line-height: 1.7;
    }
    ul, ol {
      margin-left: 24px;
      margin-bottom: 20px;
      font-size: 16px;
      line-height: 1.7;
    }
    li {
      margin-bottom: 10px;
    }
    code {
      font-family: var(--font-mono);
      font-size: 14.5px;
      background-color: #18181b;
      padding: 2px 6px;
      border-radius: 4px;
      color: #22d3ee;
      border: 1px solid var(--border);
    }
    
    /* Code Blocks */
    .code-container {
      position: relative;
      margin: 20px 0;
    }
    pre {
      background-color: #0c0c0e;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 20px;
      overflow-x: auto;
      margin: 0;
    }
    pre code {
      background-color: transparent;
      border: none;
      padding: 0;
      color: #e2e8f0;
      font-size: 14px;
      line-height: 1.6;
    }
    .copy-btn {
      position: absolute;
      top: 12px;
      right: 12px;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid var(--border);
      border-radius: 4px;
      color: var(--text-secondary);
      padding: 6px 12px;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s;
    }
    .copy-btn:hover {
      background: rgba(255, 255, 255, 0.1);
      color: var(--text-primary);
    }

    /* Alerts */
    .alert {
      border-radius: 6px;
      padding: 16px 20px;
      margin-bottom: 28px;
      font-size: 15px;
    }
    .alert-info {
      background-color: rgba(6, 182, 212, 0.04);
      border-left: 4px solid #06b6d4;
    }
    .alert-info h5 {
      color: #22d3ee;
      font-weight: 700;
      margin-bottom: 6px;
      font-size: 14px;
    }
    .alert-warning {
      background-color: rgba(234, 179, 8, 0.04);
      border-left: 4px solid #eab308;
    }
    .alert-warning h5 {
      color: #facc15;
      font-weight: 700;
      margin-bottom: 6px;
      font-size: 14px;
    }
    .alert-danger {
      background-color: rgba(239, 68, 68, 0.04);
      border-left: 4px solid #ef4444;
    }
    .alert-danger h5 {
      color: #f87171;
      font-weight: 700;
      margin-bottom: 6px;
      font-size: 14px;
    }
    
    .tab-content {
      display: none;
    }
    .tab-content.active {
      display: block;
    }

    /* Responsive */
    @media (max-width: 768px) {
      body {
        flex-direction: column;
      }
      .sidebar {
        width: 100%;
        position: relative;
        height: auto;
        border-right: none;
        border-bottom: 1px solid var(--border);
      }
      .main-content {
        margin-left: 0;
        padding: 32px 24px;
      }
    }
  </style>
</head>
<body>

  <!-- Sidebar Navigation -->
  <div class="sidebar">
    <div>
      <div class="header-logo">
        <svg xmlns="http://www.w3.org/2000/svg" width="160" height="29" viewBox="0 0 220 40" fill="none" aria-label="VisualEngine logo">
          <defs>
            <linearGradient id="ve-docs-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0" stop-color="#863bff"/>
              <stop offset="1" stop-color="#4f46e5"/>
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="40" height="40" rx="10" fill="url(#ve-docs-bg)"/>
          <path d="M10 11 L20 29 L30 11" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
          <circle cx="20" cy="29" r="3" fill="#22d3ee"/>
          <text x="52" y="27" font-family="Outfit, Inter, system-ui, sans-serif" font-size="22" font-weight="800" fill="#f8fafc">VisualEngine</text>
        </svg>
      </div>
      <div style="padding-left: 0px; margin-top: 8px; margin-bottom: 16px;">
        <span class="header-badge">v1.0.0 docs</span>
      </div>
    </div>

    <div>
      <div class="nav-group-title">Getting Started</div>
      <button onclick="showTab('intro')" id="btn-intro" class="nav-btn active">Introduction</button>
      <button onclick="showTab('install')" id="btn-install" class="nav-btn">Installation and Setup</button>

      <div class="nav-group-title">Core Architecture</div>
      <button onclick="showTab('ast')" id="btn-ast" class="nav-btn">AST Compiler</button>
      <button onclick="showTab('akg')" id="btn-akg" class="nav-btn">Live AKG Engine</button>
      <button onclick="showTab('binding')" id="btn-binding" class="nav-btn">Bi-directional Bindings</button>

      <div class="nav-group-title">Interactive Canvas</div>
      <button onclick="showTab('editing')" id="btn-editing" class="nav-btn">Edit Mode and History</button>
      <button onclick="showTab('selection')" id="btn-selection" class="nav-btn">Selection and Marquee</button>

      <div class="nav-group-title">Scaling and Security</div>
      <button onclick="showTab('sharding')" id="btn-sharding" class="nav-btn">DB Sharding Router</button>
      <button onclick="showTab('caching')" id="btn-caching" class="nav-btn">Redis Evictions</button>
      <button onclick="showTab('gating')" id="btn-gating" class="nav-btn">Enterprise Gating</button>
    </div>
  </div>

  <!-- Main Content Panel -->
  <div class="main-content">

    <!-- Introduction Tab -->
    <div id="tab-intro" class="tab-content active">
      <h1>Introduction</h1>
      <p style="font-size: 18px; color: var(--text-secondary); margin-bottom: 28px; line-height: 1.8;">
        VisualEngine is a developer-centric bi-directional editing canvas and semantic indexing engine.
        By linking your browser DOM directly back to your local TypeScript files and SQL databases, 
        VisualEngine enables developers to edit webpages visually, compile live database updates, 
        and write code modifications directly back to disk.
      </p>

      <div class="alert alert-info">
        <h5>CORE PHILOSOPHY</h5>
        <p style="margin: 0; font-size: 14.5px; color: #cbd5e1; line-height: 1.6;">
          No drag-and-drop builder lock-in. Your code remains the single source of truth.
          VisualEngine operates by parsing and rewriting standard React Abstract Syntax Trees (ASTs) on the fly, 
          retaining all formatting, formatting comments, styles, and custom logic intact.
        </p>
      </div>

      <h2>How it works</h2>
      <ol>
        <li>
          <strong>Compile-Time AST Injection:</strong> Babel/SWC plugins inspect JSX tags and inject structural metadata attributes (file paths, column locations, schemas) as DOM attributes.
        </li>
        <li>
          <strong>Runtime Knowledge Graph:</strong> The browser client reads the DOM layout to build a real-time semantic dependency graph linking elements to their code and DB structures.
        </li>
        <li>
          <strong>Disk/DB Sync:</strong> Visual canvas modifications triggers server-side AST mutations on disk files and SQL queries to sharded database connections.
        </li>
      </ol>
    </div>

    <!-- Installation & Setup Tab -->
    <div id="tab-install" class="tab-content">
      <h1>Installation and Setup</h1>
      <p>VisualEngine is designed to be easily integrated into standard Vite, Webpack, React, and Next.js applications.</p>

      <h2>1. Add Monorepo Workspace Dependencies</h2>
      <div class="code-container">
        <button class="copy-btn" onclick="copyToClipboard(this)">Copy</button>
        <pre><code>pnpm add @visualengine/studio</code></pre>
      </div>

      <h2>2. Add Vite Plugin (\`vite.config.ts\`)</h2>
      <p>Register the react-provider compiler plugin to enable automatic AST metadata tagging:</p>
      <div class="code-container">
        <button class="copy-btn" onclick="copyToClipboard(this)">Copy</button>
        <pre><code>import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { vitePlugin } from "@visualengine/studio/config";

export default defineConfig({
  plugins: [
    react(),
    vitePlugin() // Injects data-ve-id tags
  ]
});</code></pre>
      </div>

      <h2>3. Bootstrap and Core Wrapper Setup</h2>
      <div class="code-container">
        <button class="copy-btn" onclick="copyToClipboard(this)">Copy</button>
        <pre><code>// src/main.tsx
import { bootstrapVisualEngine } from "@visualengine/studio";
bootstrapVisualEngine(); // Initialized before react renders

// src/App.tsx
import { VisualEngine } from "@visualengine/studio";

export default function App() {
  return (
    <VisualEngine>
      <InnerDashboard />
    </VisualEngine>
  );
}</code></pre>
      </div>

      <h2>4. Add server values to .env</h2>
      <p>Add VISUALENGINE_SECRET_KEY, GITHUB_REPO_URL, GITHUB_TOKEN, VISUALENGINE_AI_PROVIDER, VISUALENGINE_AI_API_KEY and VISUALENGINE_AI_MODEL to your server .env file. Never commit .env.</p>
      <p>In edit mode, the top bar Setup button opens a 3-step wizard for the same values. On localhost it writes .env. On a deployed host it shows values to copy. The server reply and logs never show a token or key. Settings and the wizard also have a Copy setup prompt button with no secrets.</p>

      <h2>5. Studio features</h2>
      <p>Saved page drafts, History undo, element and path locks, draft comments, image/link/color edits, tree search, AI preview rows, Ask, Undo last prompt, and provider/model choice. Publish opens a branch and pull request with a target branch list, title, note, your name and comments. Revert PR puts the old files back on a new branch and stops if the file changed again or the PR is already merged or closed. A first edit-mode load shows a 4-step tour that closes with Skip, Done or Escape.</p>
    </div>

    <!-- AST Compiler Tab -->
    <div id="tab-ast" class="tab-content">
      <h1>Abstract Syntax Tree (AST) Compiler</h1>
      <p>During development compilation, the VisualEngine compiler plugin scans react components and transforms elements into annotated nodes.</p>

      <h2>Dynamic DOM Attribute Annotation</h2>
      <p>The compiler translates static JSX text tags into dynamic components carrying unique <code>data-ve-id</code> properties.</p>

      <div style="display: flex; gap: 20px; margin: 24px 0;">
        <div style="flex: 1;">
          <div style="font-size: 11px; color: #64748b; font-weight: 700; text-transform: uppercase; margin-bottom: 6px;">Before Compilation (JSX)</div>
          <pre><code>&lt;h4 className="title"&gt;
  User Profile Settings
&lt;/h4&gt;</code></pre>
        </div>
        <div style="flex: 1;">
          <div style="font-size: 11px; color: #64748b; font-weight: 700; text-transform: uppercase; margin-bottom: 6px;">After Compilation (DOM)</div>
          <pre><code>&lt;h4 
  class="title"
  data-ve-id="src/App.tsx:InnerApp:h4:59:15"
&gt;
  User Profile Settings
&lt;/h4&gt;</code></pre>
        </div>
      </div>

      <div class="alert alert-warning">
        <h5>CODE INTEGRITY SAFEGUARDS</h5>
        <p style="margin: 0; font-size: 14px; color: #cbd5e1; line-height: 1.6;">
          When you save changes on the canvas, the server core reads the coordinate tags (file path, line, col) in the <code>data-ve-id</code> to parse the source file's exact Babel AST node, mutate only its children nodes, and overwrite the file. Formatting and surrounding blocks are untouched.
        </p>
      </div>
    </div>

    <!-- Live AKG Engine Tab -->
    <div id="tab-akg" class="tab-content">
      <h1>Application Knowledge Graph (AKG)</h1>
      <p>The AKG is a runtime-compiled semantic index of your front-end components, layout hierarchy, and data bindings.</p>

      <h2>Graph Node Architecture</h2>
      <p>The AKG organizes your page structures into four distinct node typologies:</p>
      <ul>
        <li>
          <strong style="color: #38bdf8">Route Nodes:</strong> The logical endpoints mapped from router configs (e.g. <code>Route: /profile</code>).
        </li>
        <li>
          <strong style="color: #c084fc">Page Nodes:</strong> The high-level TSX layout files responding to routes (e.g. <code>Page: src/App.tsx</code>).
        </li>
        <li>
          <strong style="color: #f472b6">Component Nodes:</strong> Functional component subdivisions inside files (e.g. <code>Component: InnerApp</code>).
        </li>
        <li>
          <strong style="color: #22d3ee">JSXNode Elements:</strong> Individual DOM tags that carry data-ve-ids or database bindings (e.g. <code>div (4)</code>, <code>h4</code>, <code>span</code>).
        </li>
      </ul>

      <h2>Live AKG Compiler Engine</h2>
      <p>At startup, <code>RuntimeKagCompiler.compileFromDom</code> loops through elements with a <code>data-ve-id</code> attribute and parses their metadata string to generate graph structures:</p>
      <div class="code-container">
        <button class="copy-btn" onclick="copyToClipboard(this)">Copy</button>
        <pre><code>// How DOM coordinates map to graph nodes:
const parsed = parseVeId(el.getAttribute("data-ve-id"));
const jsxNodeId = \`node:jsx:\${parsed.componentName}:\${parsed.tagName}:\${parsed.lineStart}\`;
const compNodeId = \`node:component:\${parsed.componentName}\`;

// Edges connect them:
edges.push({
  from: compNodeId,
  to: jsxNodeId,
  type: "DECLARES_JSX"
});</code></pre>
      </div>
    </div>

    <!-- Bi-directional Bindings Tab -->
    <div id="tab-binding" class="tab-content">
      <h1>Bi-directional Data Binding</h1>
      <p>VisualEngine automatically links your UI fields to database columns. Changing a bound field inside the canvas updates the backing record immediately.</p>

      <h2>Schema Bindings via JSX Injection</h2>
      <p>The compiler plugin parses variables that evaluate keys matching your local state context properties:</p>
      <div class="code-container">
        <button class="copy-btn" onclick="copyToClipboard(this)">Copy</button>
        <pre><code>// Source Code JSX:
&lt;span style={{ fontWeight: "bold" }}&gt;
  {draftDb.user.username}
&lt;/span>

// Evaluated DOM Attributes:
&lt;span 
  data-ve-id="src/App.tsx:InnerApp:span:64:17"
  data-ve-db-table="user"
  data-ve-db-column="username"
&gt;
  nilay_mathur
&lt;/span&gt;</code></pre>
      </div>

      <div class="alert alert-info">
        <h5>AUTOMATIC SCHEMA DISCOVERY</h5>
        <p style="margin: 0; font-size: 14px; color: #cbd5e1; line-height: 1.6;">
          When you modify a text element carrying <code>data-ve-db-table</code> and <code>data-ve-db-column</code>, the engine skips disk file writes. Instead, it fires a database update query against the SQL table and column resolved from the target attributes.
        </p>
      </div>
    </div>

    <!-- Edit Mode & History Tab -->
    <div id="tab-editing" class="tab-content">
      <h1>Edit Mode and History</h1>
      <p>Edit Mode toggles the pointer capture engine, letting you perform drag operations, text modifications, and AI prompts within a draft transaction sandbox.</p>

      <h2>Transaction Buffers and Draft states</h2>
      <p>Changes are never written immediately to production files or SQL records. Updates are collected in a draft buffer:</p>
      <ul>
        <li><strong>draftDb:</strong> Holds localized key-value changes targeting database bindings.</li>
        <li><strong>draftOffsets:</strong> Caches dynamic drag coordinates for absolute layouts.</li>
        <li><strong>codeMutations:</strong> Gathers raw JSX text adjustments.</li>
      </ul>

      <h2>Undo and Redo Command Stack</h2>
      <p>Every canvas operation logs a command entry. The dashboard dynamically updates its action buttons, locking the Undo/Redo operations if no actions target the currently active elements.</p>
      <div class="code-container">
        <button class="copy-btn" onclick="copyToClipboard(this)">Copy</button>
        <pre><code>interface MutationCommand {
  type: "TEXT_MUTATION" | "LAYOUT_DRAG";
  targetVeId: string;
  oldValue: string | { x: number; y: number };
  newValue: string | { x: number; y: number };
}</code></pre>
      </div>
    </div>

    <!-- Selection & Marquee Tab -->
    <div id="tab-selection" class="tab-content">
      <h1>Selection and Marquee</h1>
      <p>VisualEngine provides high-fidelity selection marquees to pinpoint layout layers without interfering with DOM event bubbling.</p>

      <h2>Marquee Selection Engine</h2>
      <p>Dragging your mouse compiles coordinate bounds (top, left, width, height) relative to the canvas workspace viewport. 
         The layout engine executes 2D coordinate box intersection math to select items:</p>
      <div class="code-container">
        <button class="copy-btn" onclick="copyToClipboard(this)">Copy</button>
        <pre><code>// Collision Box intersection logic:
const matches = domElements.filter(el => {
  const r = el.getBoundingClientRect();
  return (
    r.left >= marquee.left &&
    r.right <= marquee.right &&
    r.top >= marquee.top &&
    r.bottom <= marquee.bottom
  );
});</code></pre>
      </div>

      <h2>Leaf Text Extraction Accordion</h2>
      <p>If you drag-select a block (or click "Select Entire Page"), VisualEngine filters out structural containers like <code>div</code>. It compiles a clean leaf text accordion containing only standard text components (<code>h1</code>, <code>span</code>, <code>p</code>, etc.), letting you modify independent strings separately.</p>
    </div>

    <!-- DB Sharding Router Tab -->
    <div id="tab-sharding" class="tab-content">
      <h1>Database Sharding Router</h1>
      <p>For high-scale production, VisualEngine routes schema updates across multiple PostgreSQL shards using the <code>ShardDirectory</code>.</p>

      <h2>Dynamic Connection Pooling</h2>
      <p>Connections are established lazily on the first query request using the resolved environment connection string credentials:</p>
      <div class="code-container">
        <button class="copy-btn" onclick="copyToClipboard(this)">Copy</button>
        <pre><code>// packages/core/src/db-sync/ShardDirectory.ts
const envVarName = \`DATABASE_URL_\${shardId.toUpperCase()}\`;
const connectionString = process.env[envVarName] || process.env.DATABASE_URL;

const pool = new Pool({
  connectionString: connectionString,
  max: 10,
  idleTimeoutMillis: 30000
});</code></pre>
      </div>

      <h2>Local Development Memory Fallback</h2>
      <p>To prevent terminal log spam and ECONNREFUSED alerts during database-less testing, VisualEngine automatically falls back to an in-memory session registry when database services are offline.</p>
    </div>

    <!-- Redis Evictions Tab -->
    <div id="tab-caching" class="tab-content">
      <h1>Redis Cache Invalidation</h1>
      <p>When database structures are modified on the visual canvas, active client application cache layers must be updated to prevent stale UI renders.</p>

      <h2>Active Eviction Broadcasts</h2>
      <p>The <code>CacheInvalidationService</code> initiates Redis key evictions using pattern-matching channels:</p>
      <div class="code-container">
        <button class="copy-btn" onclick="copyToClipboard(this)">Copy</button>
        <pre><code>// packages/core/src/db-sync/CacheInvalidationService.ts
const redis = new Redis(process.env.REDIS_URL);

// Broadcast cache eviction
await redis.publish(
  "cache:eviction:channel",
  JSON.stringify({ table, rowKey, timestamp: Date.now() })
);</code></pre>
      </div>

      <p>All running Next.js/React servers listening to this channel immediately clear their local caches for the evicted table structures, guaranteeing real-time global consistency.</p>
    </div>

    <!-- Enterprise Gating Tab -->
    <div id="tab-gating" class="tab-content">
      <h1>Enterprise Domain Gating</h1>
      <p>VisualEngine provides strict authorization gates. Access is validated purely at the request level to secure canvas editing functionality.</p>

      <h2>Query String and Host Header Verification</h2>
      <p>The engine matches request coordinates against a mapping of approved hosts and passwords in <code>visualengine.config.json</code>:</p>
      <div class="code-container">
        <button class="copy-btn" onclick="copyToClipboard(this)">Copy</button>
        <pre><code>// Security check query matches:
const hostname = request.headers.host;
const secretKey = request.query.ve_secret;
const expectedKey = config.domainKeys[hostname];

if (!expectedKey || secretKey !== expectedKey) {
  // Access revoked. Canvas overlay is stripped.
  throw new Error("Unauthorized host gateway access");
}</code></pre>
      </div>

      <div class="alert alert-danger">
        <h5>HOST TAMPERING PROTECTION</h5>
        <p style="margin: 0; font-size: 14px; color: #cbd5e1; line-height: 1.6;">
          If you modify the URL parameters in the address bar to remove the secret token, the frontend's security runtime immediately invalidates the session context, wiping all editor bindings and clearing active canvas states.
        </p>
      </div>
    </div>

  </div>

  <script>
    function showTab(tabId) {
      // Hide all tabs
      const contents = document.querySelectorAll('.tab-content');
      contents.forEach(el => el.style.display = 'none');
      
      // Remove active class from buttons
      const buttons = document.querySelectorAll('.nav-btn');
      buttons.forEach(el => el.classList.remove('active'));
      
      // Show target tab
      const target = document.getElementById('tab-' + tabId);
      if (target) target.style.display = 'block';
      
      // Set active button
      const activeBtn = document.getElementById('btn-' + tabId);
      if (activeBtn) activeBtn.classList.add('active');

      // Scroll main content to top
      document.querySelector('.main-content').scrollTop = 0;
    }

    function copyToClipboard(button) {
      const codeBlock = button.nextElementSibling.querySelector('code');
      if (!codeBlock) return;
      
      navigator.clipboard.writeText(codeBlock.innerText).then(() => {
        const originalText = button.innerText;
        button.innerText = 'Copied!';
        button.style.backgroundColor = 'rgba(16, 185, 129, 0.15)';
        button.style.color = '#10b981';
        setTimeout(() => {
          button.innerText = originalText;
          button.style.backgroundColor = '';
          button.style.color = '';
        }, 1500);
      });
    }
  </script>
</body>
</html>`;
