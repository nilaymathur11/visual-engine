import * as fs from "fs";
import * as path from "path";
import type { IncomingMessage, ServerResponse } from "http";
import type { Pool } from "../db-sync/ShardDirectory";
import type { Redis } from "../db-sync/CacheInvalidationService";
import { GitSyncService } from "../sync/GitSyncService";
import { OverrideRegistry } from "../sync/OverrideRegistry";
import { loadConfig, getSecret } from "../config/config";

// Dynamic requirements resolved on server context only to maintain clean browser bundling
const reqFn = typeof window === "undefined" ? (typeof require !== "undefined" ? require : undefined) : undefined;

const parser = reqFn ? reqFn("@babel/parser") : null;
const traverse = reqFn ? reqFn("@babel/traverse").default : null;
const generate = reqFn ? reqFn("@babel/generator").default : null;
const t = reqFn ? reqFn("@babel/types") : null;

const pg = reqFn ? reqFn("pg") : null;
const ioredis = reqFn ? reqFn("ioredis") : null;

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

  public static injectEditAuthorizedScript(html: string, urlPath: string, host = "localhost:5173"): string {
    const urlObj = new URL(urlPath, "http://localhost");
    const veEdit = urlObj.searchParams.get("ve_edit");
    const veSecret = urlObj.searchParams.get("ve_secret");

    const domainKeysEnv = process.env.VISUALENGINE_DOMAIN_KEYS || "";
    const domain = host.split(":")[0];

    const domainKeysMap: Record<string, string> = {
      "localhost:5173": process.env.VISUALENGINE_SECRET_KEY || "admin123",
      "localhost:5174": process.env.VISUALENGINE_SECRET_KEY || "admin123",
      "127.0.0.1:5173": process.env.VISUALENGINE_SECRET_KEY || "admin123",
      "127.0.0.1:5174": process.env.VISUALENGINE_SECRET_KEY || "admin123"
    };

    if (domainKeysEnv.trim()) {
      try {
        if (domainKeysEnv.trim().startsWith("{")) {
          Object.assign(domainKeysMap, JSON.parse(domainKeysEnv));
        } else {
          domainKeysEnv.split(",").forEach((pair) => {
            const [d, k] = pair.split("=");
            if (d && k) {
              domainKeysMap[d.trim()] = k.trim();
            }
          });
        }
      } catch (err) {
        console.error("[VisualEngine Server] Failed to parse VISUALENGINE_DOMAIN_KEYS:", err);
      }
    }

    const matchedSecret = domainKeysMap[host] || domainKeysMap[domain];
    const isValid = matchedSecret && veSecret === matchedSecret;

    if (veEdit === "true" && isValid) {
      console.log(`[VisualEngine Server] Authorized access granted for domain "${domain}" using secret key validation.`);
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
      req.on("end", () => {
        res.setHeader("Content-Type", "application/json");
        try {
          const payload = JSON.parse(body);
          const { secretKey } = payload;
          const serverKey = process.env.VISUALENGINE_SECRET_KEY || "admin123";
          if (secretKey === serverKey) {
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

          const isLocal = req.headers.host && (req.headers.host.includes("localhost") || req.headers.host.includes("127.0.0.1"));
          const serverKey = process.env.VISUALENGINE_SECRET_KEY || "admin123";

          if (!isLocal && secretKey !== serverKey) {
            res.end(JSON.stringify({ success: false, error: "Access denied" }));
            return;
          }

          if (isLocal) {
            const fullPath = path.join(process.cwd(), filePath);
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

          const isLocal = req.headers.host && (req.headers.host.includes("localhost") || req.headers.host.includes("127.0.0.1"));
          const serverKey = process.env.VISUALENGINE_SECRET_KEY || "admin123";

          if (!isLocal && secretKey !== serverKey) {
            res.end(JSON.stringify({ success: false, error: "Access denied" }));
            return;
          }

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

    if (req.url === "/api/visualengine/config" && req.method === "GET") {
      res.setHeader("Content-Type", "application/json");
      if (fs.existsSync(configPath)) {
        res.end(fs.readFileSync(configPath, "utf-8"));
      } else {
        res.end(JSON.stringify({ scale: "small" }));
      }
      return true;
    }

    if (req.url === "/api/visualengine/db" && req.method === "GET") {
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
          const { db } = payload;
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
  <title>VisualEngine Documentation - Complete Integration Guide</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=Outfit:wght@400;500;600;700;800&family=Fira+Code:wght@400;500&display=swap" rel="stylesheet">
  <style>
    :root {
      --bg-dark: #09090b;
      --bg-card: #18181b;
      --border-color: #27272a;
      --text-primary: #f4f4f5;
      --text-secondary: #a1a1aa;
      --accent: #6366f1;
      --accent-hover: #4f46e5;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      background-color: var(--bg-dark);
      color: var(--text-primary);
      font-family: 'Inter', sans-serif;
      line-height: 1.6;
      padding: 40px 20px;
    }
    .container {
      max-width: 900px;
      margin: 0 auto;
    }
    header {
      margin-bottom: 40px;
      border-bottom: 1px solid var(--border-color);
      padding-bottom: 20px;
    }
    h1 {
      font-family: 'Outfit', sans-serif;
      font-size: 36px;
      font-weight: 800;
      color: #fafafa;
      margin-bottom: 8px;
    }
    p.subtitle {
      font-size: 16px;
      color: var(--text-secondary);
    }
    h2 {
      font-family: 'Outfit', sans-serif;
      font-size: 22px;
      font-weight: 700;
      color: #fafafa;
      margin: 32px 0 16px;
    }
    .card {
      background-color: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 8px;
      padding: 24px;
      margin-bottom: 24px;
    }
    pre {
      background-color: #0c0c0e;
      border: 1px solid var(--border-color);
      border-radius: 6px;
      padding: 16px;
      overflow-x: auto;
      margin: 12px 0;
    }
    code {
      font-family: 'Fira Code', monospace;
      font-size: 13.5px;
      color: #00ffff;
    }
    ul {
      margin-left: 20px;
      margin-bottom: 16px;
    }
    li {
      margin-bottom: 8px;
      color: var(--text-secondary);
    }
    .highlight {
      color: #38bdf8;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>VisualEngine Integration Guide</h1>
      <p class="subtitle">Complete technical specification, APIs, database schemas, and architectural walkthrough.</p>
    </header>

    <div class="card">
      <h2>1. Overview</h2>
      <p style="color: var(--text-secondary)">
        VisualEngine provides a production-grade, no-code visual canvas mode that directly mutates host source code files and routes database updates via distributed database shards. Gating and authentication are handled securely on the server-side before serving the editing sandbox.
      </p>
    </div>

    <div class="card">
      <h2>2. Server-Side Key Verification (Access Gating)</h2>
      <p style="color: var(--text-secondary); margin-bottom: 12px;">
        To unlock the visual editor studio, append the editing indicators to your website URL:
      </p>
      <pre><code>http://yourhost.com/?ve_edit=true&ve_secret=YOUR_SECRET_KEY</code></pre>
      <p style="color: var(--text-secondary)">
        The server-side middleware matches the <code class="highlight">ve_secret</code> query parameter with the environment variable <code class="highlight">VISUALENGINE_SECRET_KEY</code>. Only upon successful match does the server inject client-side editing session scripts into the page HTML.
      </p>
    </div>

    <div class="card">
      <h2>3. API Spec (Backend Routes)</h2>
      <ul>
        <li><span class="highlight">GET /api/visualengine/db</span> - Fetches current draft database records, combined with live visual canvas overrides.</li>
        <li><span class="highlight">POST /api/visualengine/save</span> - Saves database edits to the SQLite/PostgreSQL shards and triggers Redis invalidation.</li>
        <li><span class="highlight">POST /api/visualengine/mutate-code</span> - Mutates local code files directly in development, or registers DB overrides in production.</li>
        <li><span class="highlight">POST /api/visualengine/publish</span> - Commits all pending draft overrides directly into the host GitHub/Git repository.</li>
      </ul>
    </div>
  </div>
</body>
</html>`;
