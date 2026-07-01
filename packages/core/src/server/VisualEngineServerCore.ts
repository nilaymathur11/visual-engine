import * as fs from "fs";
import * as path from "path";
import type { IncomingMessage, ServerResponse } from "http";
import type { Pool } from "../db-sync/ShardDirectory";
import type { Redis } from "../db-sync/CacheInvalidationService";
import { GitSyncService } from "../sync/GitSyncService";
import { OverrideRegistry } from "../sync/OverrideRegistry";
import { loadConfig, getSecret } from "../config/config";
import { validateLicenseDirectly } from "@visualengine/database";

// Dynamic requirements resolved on server context only to maintain clean browser bundling
const reqFn = typeof window === "undefined" ? (typeof module !== "undefined" && typeof module.require === "function" ? module.require.bind(module) : undefined) : undefined;

const parser = reqFn ? reqFn("@babel/" + "parser") : null;
const traverse = reqFn ? reqFn("@babel/" + "traverse").default : null;
const generate = reqFn ? reqFn("@babel/" + "generator").default : null;
const t = reqFn ? reqFn("@babel/" + "types") : null;

const pg = reqFn ? reqFn("p" + "g") : null;
const ioredis = reqFn ? reqFn("io" + "redis") : null;

interface UserSetting {
  bannerText: string;
}

interface UserProfile {
  username: string;
  IsPremium: boolean;
  role: string;
}

interface LocalDbPayload {
  user: UserProfile;
  settings: UserSetting;
}

export class VisualEngineServerCore {
  private static dbPool: Pool | null = null;
  private static redisClient: Redis | null = null;
  private static licenseCache: Record<string, { valid: boolean; timestamp: number }> = {};
  private static CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes cache TTL

  public static getLocalMockDb(): LocalDbPayload {
    const mockDbPath = path.join(process.cwd(), "ve_mock_db.json");
    if (fs.existsSync(mockDbPath)) {
      try {
        return JSON.parse(fs.readFileSync(mockDbPath, "utf-8"));
      } catch (e) {
        // ignore parser failures
      }
    }
    return {
      user: { username: "nilay_mathur", IsPremium: false, role: "User" },
      settings: { bannerText: "Welcome to visualengine-demo" }
    };
  }

  public static saveLocalMockDb(data: LocalDbPayload): void {
    const mockDbPath = path.join(process.cwd(), "ve_mock_db.json");
    fs.writeFileSync(mockDbPath, JSON.stringify(data, null, 2), "utf-8");
  }

  public static async getDbPool(): Promise<Pool | null> {
    if (this.dbPool) return this.dbPool;
    const url = process.env.DATABASE_URL || getSecret("DATABASE_URL");
    if (!url || !pg) return null;
    try {
      const pool = new pg.Pool({ connectionString: url });
      await pool.query(`
        CREATE TABLE IF NOT EXISTS settings (
          id VARCHAR(255) PRIMARY KEY,
          bannerText TEXT
        );
        CREATE TABLE IF NOT EXISTS "user" (
          id VARCHAR(255) PRIMARY KEY,
          username VARCHAR(255),
          "IsPremium" BOOLEAN,
          role VARCHAR(255)
        );
        INSERT INTO settings (id, bannerText) VALUES ('rec_settings_01', 'Welcome to visualengine-demo') ON CONFLICT DO NOTHING;
        INSERT INTO "user" (id, username, "IsPremium", role) VALUES ('rec_user_98213', 'nilay_mathur', false, 'User') ON CONFLICT DO NOTHING;
      `);
      this.dbPool = pool;
      return pool;
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.warn("[VisualEngine API] Database bootstrap failed:", errMsg);
      return null;
    }
  }

  public static mutateCodeString(
    code: string,
    veId: string,
    mutations: { text?: string; className?: string; style?: Record<string, unknown> }
  ): string {
    if (!parser || !traverse || !generate || !t) {
      return code;
    }
    const ast = parser.parse(code, {
      sourceType: "module",
      plugins: ["jsx", "typescript"]
    });

    let mutated = false;

    traverse(ast, {
      JSXOpeningElement(pathNode: any) {
        const idAttr = pathNode.node.attributes.find(
          (attr: any) => t.isJSXAttribute(attr) && attr.name.name === "data-ve-id"
        ) as any;

        if (idAttr && t.isStringLiteral(idAttr.value) && idAttr.value.value === veId) {
          if (typeof mutations.className === "string") {
            const classAttrIndex = pathNode.node.attributes.findIndex(
              (attr: any) => t.isJSXAttribute(attr) && attr.name.name === "className"
            );
            const newAttr = t.jsxAttribute(
              t.jsxIdentifier("className"),
              t.stringLiteral(mutations.className)
            );
            if (classAttrIndex >= 0) {
              pathNode.node.attributes[classAttrIndex] = newAttr;
            } else {
              pathNode.node.attributes.push(newAttr);
            }
            mutated = true;
          }

          if (mutations.style) {
            const styleAttrIndex = pathNode.node.attributes.findIndex(
              (attr: any) => t.isJSXAttribute(attr) && attr.name.name === "style"
            );
            const properties = Object.entries(mutations.style).map(([k, v]) => {
              return t.objectProperty(
                t.identifier(k),
                typeof v === "number" ? t.numericLiteral(v) : t.stringLiteral(String(v))
              );
            });
            const newAttr = t.jsxAttribute(
              t.jsxIdentifier("style"),
              t.jsxExpressionContainer(t.objectExpression(properties))
            );
            if (styleAttrIndex >= 0) {
              pathNode.node.attributes[styleAttrIndex] = newAttr;
            } else {
              pathNode.node.attributes.push(newAttr);
            }
            mutated = true;
          }

          if (typeof mutations.text === "string") {
            const parentElement = pathNode.parent as any;
            if (parentElement && parentElement.children) {
              parentElement.children = [t.jsxText(mutations.text)];
              mutated = true;
            }
          }
        }
      }
    });

    if (mutated) {
      const output = generate(ast, { retainLines: true }, code);
      return output.code;
    }
    return code;
  }

  public static mutateLocalFile(
    fullPath: string,
    veId: string,
    mutations: { text?: string; className?: string; style?: Record<string, unknown> }
  ): void {
    const code = fs.readFileSync(fullPath, "utf-8");
    const updated = this.mutateCodeString(code, veId, mutations);
    if (updated !== code) {
      fs.writeFileSync(fullPath, updated, "utf-8");
      console.log(`[VisualEngine] Local code file mutated successfully: ${fullPath}`);
    }
  }

  public static async validateLicenseOnline(apiKey: string, host: string): Promise<boolean> {
    if (!apiKey) return false;

    // Local unit tests bypass
    if (process.env.NODE_ENV === "test" && apiKey === "VE_TEST_KEY_2026") {
      return true;
    }

    const cacheKey = `${apiKey}:${host}`;
    const cached = this.licenseCache[cacheKey];
    if (cached && (Date.now() - cached.timestamp < this.CACHE_TTL_MS)) {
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

  public static async injectEditAuthorizedScript(html: string, urlPath: string, host = "localhost:5173"): Promise<string> {
    const urlObj = new URL(urlPath, "http://localhost");
    const veEdit = urlObj.searchParams.get("ve_edit");
    const veSecret = urlObj.searchParams.get("ve_secret");

    const domain = host.split(":")[0];
    const isValid = await this.validateLicenseOnline(veSecret || "", host);

    if (veEdit === "true" && isValid) {
      console.log(`[VisualEngine Server] Authorized access granted for domain "${domain}" using online license validation.`);
      return html.replace(
        "</head>",
        `<script>window._ve_edit_authorized = true;</script></head>`
      );
    }
    return html;
  }

  public static async handleApiRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const configPath = path.join(process.cwd(), "visualengine.config.json");

    if (req.url === "/api/visualengine/docs") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(docsHtml);
      return true;
    }

    if (req.url === "/api/visualengine/auth" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk: Buffer | string) => (body += chunk.toString()));
      req.on("end", async () => {
        res.setHeader("Content-Type", "application/json");
        try {
          const payload = JSON.parse(body);
          const { secretKey } = payload;
          const host = req.headers.host || "localhost:5173";
          const isValid = await this.validateLicenseOnline(secretKey || "", host);
          if (isValid) {
            res.end(JSON.stringify({ success: true }));
          } else {
            res.end(JSON.stringify({ success: false, error: "Access denied" }));
          }
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          res.end(JSON.stringify({ success: false, error: errMsg }));
        }
      });
      return true;
    }

    if (req.url === "/api/visualengine/mutate-code" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk: Buffer | string) => (body += chunk.toString()));
      req.on("end", async () => {
        res.setHeader("Content-Type", "application/json");
        try {
          const payload = JSON.parse(body);
          const { filePath, veId, text, className, style, secretKey } = payload;

          const host = req.headers.host || "localhost:5173";
          const isValid = await this.validateLicenseOnline(secretKey || "", host);
          if (!isValid) {
            res.end(JSON.stringify({ success: false, error: "Access denied" }));
            return;
          }

          const isLocal = req.headers.host && (req.headers.host.includes("localhost") || req.headers.host.includes("127.0.0.1"));

          if (isLocal) {
            const fullPath = path.resolve(process.cwd(), filePath);
            if (!fullPath.startsWith(process.cwd())) {
              res.end(JSON.stringify({ success: false, error: "Access denied: Path traversal detected" }));
              return;
            }
            const ext = path.extname(fullPath);
            if (ext !== ".tsx" && ext !== ".jsx" && ext !== ".ts" && ext !== ".js") {
              res.end(JSON.stringify({ success: false, error: "Access denied: Invalid file extension" }));
              return;
            }

            if (fs.existsSync(fullPath)) {
              this.mutateLocalFile(fullPath, veId, { text, className, style });
              res.end(JSON.stringify({ success: true, local: true }));
            } else {
              res.end(JSON.stringify({ success: false, error: "File not found" }));
            }
          } else {
            const ok = await OverrideRegistry.registerOverride(
              veId,
              filePath,
              { text, className, style },
              "draft"
            );
            if (ok) {
              res.end(JSON.stringify({ success: true, local: false, status: "draft" }));
            } else {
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

    if (req.url === "/api/visualengine/publish" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk: Buffer | string) => (body += chunk.toString()));
      req.on("end", async () => {
        res.setHeader("Content-Type", "application/json");
        try {
          const payload = JSON.parse(body);
          const { secretKey } = payload;

          const host = req.headers.host || "localhost:5173";
          const isValid = await this.validateLicenseOnline(secretKey || "", host);
          if (!isValid) {
            res.end(JSON.stringify({ success: false, error: "Access denied" }));
            return;
          }

          const isLocal = req.headers.host && (req.headers.host.includes("localhost") || req.headers.host.includes("127.0.0.1"));

          const drafts = (await OverrideRegistry.getOverridesByStatus("draft")) as Record<string, any>;
          const draftList = Object.values(drafts);

          if (draftList.length === 0) {
            res.end(JSON.stringify({ success: true, message: "No drafts to publish" }));
            return;
          }

          if (isLocal) {
            console.log("[VisualEngine API] Local publish: Promoting drafts to live.");
          } else {
            const filesMap: Record<string, typeof draftList> = {};
            for (const draft of draftList) {
              filesMap[draft.filePath] = filesMap[draft.filePath] || [];
              filesMap[draft.filePath].push(draft);
            }

            for (const [filePath, fileDrafts] of Object.entries(filesMap)) {
              const resolvedPath = path.resolve(process.cwd(), filePath);
              if (!resolvedPath.startsWith(process.cwd())) {
                res.end(JSON.stringify({ success: false, error: "Access denied: Path traversal detected on publish" }));
                return;
              }
              const ext = path.extname(resolvedPath);
              if (ext !== ".tsx" && ext !== ".jsx" && ext !== ".ts" && ext !== ".js") {
                res.end(JSON.stringify({ success: false, error: "Access denied: Invalid file extension on publish" }));
                return;
              }

              let fileContent = await GitSyncService.getFileContent(filePath);
              if (fileContent) {
                for (const draft of fileDrafts) {
                  fileContent = this.mutateCodeString(fileContent, draft.veId, {
                    text: draft.text,
                    className: draft.className,
                    style: draft.style
                  });
                }
                await GitSyncService.commitFileChange(
                  filePath,
                  fileContent,
                  `VisualEngine: Automated layout publish update [${filePath}]`
                );
              } else {
                console.warn(`[VisualEngine API] Could not retrieve file content from Git: ${filePath}`);
              }
            }
          }

          await OverrideRegistry.promoteDrafts();
          res.end(JSON.stringify({ success: true }));
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          res.end(JSON.stringify({ success: false, error: errMsg }));
        }
      });
      return true;
    }

    if (req.url && req.url.startsWith("/api/visualengine/config") && req.method === "GET") {
      const urlObj = new URL(req.url, "http://localhost");
      const secretKey = urlObj.searchParams.get("secretKey") || "";
      const host = req.headers.host || "localhost:5173";
      const isValid = await this.validateLicenseOnline(secretKey, host);
      if (!isValid) {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ success: false, error: "Access denied" }));
        return true;
      }
      res.setHeader("Content-Type", "application/json");
      if (fs.existsSync(configPath)) {
        res.end(fs.readFileSync(configPath, "utf-8"));
      } else {
        res.end(JSON.stringify({ scale: "small" }));
      }
      return true;
    }

    if (req.url && req.url.startsWith("/api/visualengine/db") && req.method === "GET") {
      const urlObj = new URL(req.url, "http://localhost");
      const secretKey = urlObj.searchParams.get("secretKey") || "";
      const host = req.headers.host || "localhost:5173";
      const isValid = await this.validateLicenseOnline(secretKey, host);
      if (!isValid) {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ success: false, error: "Access denied" }));
        return true;
      }
      res.setHeader("Content-Type", "application/json");
      const pool = await this.getDbPool();
      let overrides = {};
      try {
        overrides = await OverrideRegistry.getOverridesByStatus("live");
      } catch (err: any) {
        console.warn("[VisualEngine API] Overrides retrieval failed:", err.message);
      }

      if (pool) {
        try {
          const settingsRes = await pool.query("SELECT bannerText FROM settings WHERE id = 'rec_settings_01'");
          const userRes = await pool.query('SELECT username, "IsPremium", role FROM "user" WHERE id = \'rec_user_98213\'');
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
          console.warn("[VisualEngine API] Read DB failed, using fallback file:", errMsg);
        }
      }
      const mockDb = this.getLocalMockDb();
      res.end(JSON.stringify({ ...mockDb, overrides }));
      return true;
    }

    if (req.url === "/api/visualengine/save" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk: Buffer | string) => {
        body += chunk.toString();
      });
      req.on("end", async () => {
        res.setHeader("Content-Type", "application/json");
        try {
          const payload = JSON.parse(body);
          const { db, secretKey } = payload;
          const host = req.headers.host || "localhost:5173";
          const isValid = await this.validateLicenseOnline(secretKey || "", host);
          if (!isValid) {
            res.end(JSON.stringify({ success: false, error: "Access denied" }));
            return;
          }

          if (db) {
            const pool = await this.getDbPool();
            if (pool) {
              try {
                await pool.query("UPDATE settings SET bannerText = $1 WHERE id = 'rec_settings_01'", [db.settings.bannerText]);
                await pool.query('UPDATE "user" SET username = $1, "IsPremium" = $2, role = $3 WHERE id = \'rec_user_98213\'', [
                  db.user.username,
                  db.user.IsPremium,
                  db.user.role
                ]);
              } catch (err: unknown) {
                const errMsg = err instanceof Error ? err.message : String(err);
                console.warn("[VisualEngine API] Write DB failed:", errMsg);
              }
            }
            this.saveLocalMockDb(db);

            const redisUrl = process.env.REDIS_URL;
            if (redisUrl && ioredis) {
              try {
                if (!this.redisClient) {
                  this.redisClient = new ioredis(redisUrl, { connectTimeout: 1000, maxRetriesPerRequest: 1 });
                }
                await this.redisClient!.del("settings:details:rec_settings_01");
                await this.redisClient!.del("user:details:rec_user_98213");
              } catch (err: unknown) {
                const errMsg = err instanceof Error ? err.message : String(err);
                console.warn("[VisualEngine API] Redis invalidation skipped:", errMsg);
              }
            }
          }
          res.end(JSON.stringify({ success: true }));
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
        <span style="font-size: 20px; color: var(--accent); font-weight: bold;">VE</span>
        <div class="header-title">VisualEngine Studio</div>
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
        <pre><code>pnpm add @visualengine/core @visualengine/sdk-runtime</code></pre>
      </div>

      <h2>2. Add Vite Plugin (\`vite.config.ts\`)</h2>
      <p>Register the react-provider compiler plugin to enable automatic AST metadata tagging:</p>
      <div class="code-container">
        <button class="copy-btn" onclick="copyToClipboard(this)">Copy</button>
        <pre><code>import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { visualEnginePlugin } from "@visualengine/provider-react";

export default defineConfig({
  plugins: [
    react(),
    visualEnginePlugin() // Injects data-ve-id tags
  ]
});</code></pre>
      </div>

      <h2>3. Bootstrap and Core Wrapper Setup</h2>
      <div class="code-container">
        <button class="copy-btn" onclick="copyToClipboard(this)">Copy</button>
        <pre><code>// src/main.tsx
import { bootstrapVisualEngine } from "@visualengine/sdk-runtime";
bootstrapVisualEngine(); // Initialized before react renders

// src/App.tsx
import { VisualEngine } from "@visualengine/core";

export default function App() {
  return (
    <VisualEngine>
      <InnerDashboard />
    </VisualEngine>
  );
}</code></pre>
      </div>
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
