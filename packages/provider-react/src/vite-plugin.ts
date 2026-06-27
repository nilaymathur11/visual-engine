/* eslint-disable @typescript-eslint/no-explicit-any */
import type { IncomingMessage, ServerResponse } from "http";
import * as babel from "@babel/core";
import { visualEngineBabelPlugin } from "./babel-plugin";
import * as path from "path";
import * as fs from "fs";
import { Pool } from "pg";
import ioredis from "ioredis";
import * as parser from "@babel/parser";
import traverse from "@babel/traverse";
import generate from "@babel/generator";
import * as t from "@babel/types";
import { GitSyncService } from "@visualengine/core/dist/sync/GitSyncService";
import { OverrideRegistry } from "@visualengine/core/dist/sync/OverrideRegistry";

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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mutateCodeString(
  code: string,
  veId: string,
  mutations: { text?: string; className?: string; style?: Record<string, unknown> }
): string {
  const ast = parser.parse(code, {
    sourceType: "module",
    plugins: ["jsx", "typescript"]
  });

  let mutated = false;

  traverse(ast, {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    JSXOpeningElement(pathNode: any) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const idAttr = pathNode.node.attributes.find(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (attr: any) => t.isJSXAttribute(attr) && attr.name.name === "data-ve-id"
      ) as any;

      if (idAttr && t.isStringLiteral(idAttr.value) && idAttr.value.value === veId) {
        if (typeof mutations.className === "string") {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const classAttrIndex = pathNode.node.attributes.findIndex(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const styleAttrIndex = pathNode.node.attributes.findIndex(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
          const parentElement = pathNode.parent as t.JSXElement;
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mutateLocalFile(
  fullPath: string,
  veId: string,
  mutations: { text?: string; className?: string; style?: Record<string, unknown> }
) {
  const code = fs.readFileSync(fullPath, "utf-8");
  const updated = mutateCodeString(code, veId, mutations);
  if (updated !== code) {
    fs.writeFileSync(fullPath, updated, "utf-8");
    console.log(`[VisualEngine] Local code file mutated successfully: ${fullPath}`);
  }
}

export interface LiteDevServer {
  middlewares: {
    use: (fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void;
  };
}

export interface LitePlugin {
  name: string;
  enforce?: "pre" | "post";
  config?: () => Record<string, unknown>;
  transform?: (code: string, id: string) => unknown;
  configureServer?: (server: LiteDevServer) => void;
}

export function vitePlugin(): LitePlugin {
  let dbPool: Pool | null = null;
  let redisClient: unknown = null;

  return {
    name: "vite-plugin-visual-engine",
    enforce: "pre",

    config() {
      return {
        optimizeDeps: {
          exclude: ["pg", "ioredis"],
          include: ["@visualengine/core"]
        },
        build: {
          rollupOptions: {
            external: ["pg", "ioredis"]
          }
        }
      };
    },

    transform(code: string, id: string) {
      if (
        (id.endsWith(".tsx") || id.endsWith(".jsx")) &&
        !id.includes("node_modules") &&
        !id.includes("virtual:")
      ) {
        const relativePath = path.relative(process.cwd(), id);
        const result = babel.transformSync(code, {
          filename: id,
          presets: [
            ["@babel/preset-react", { runtime: "automatic" }],
            ["@babel/preset-typescript", { isTSX: true, allExtensions: true }]
          ],
          plugins: [
            visualEngineBabelPlugin(relativePath)
          ],
          sourceMaps: true,
          configFile: false,
          babelrc: false
        });

        if (result) {
          return {
            code: result.code || code,
            map: result.map
          };
        }
      }
    },

    configureServer(server: LiteDevServer) {
      const configPath = path.join(process.cwd(), "visualengine.config.json");
      const mockDbPath = path.join(process.cwd(), "ve_mock_db.json");

      // Auto-create local config file if it doesn't exist
      if (!fs.existsSync(configPath)) {
        console.log("[VisualEngine] Generating default visualengine.config.json...");
        fs.writeFileSync(
          configPath,
          JSON.stringify({
            scale: "small",
            shards: {
              default: {
                connectionStringEnvVar: "DATABASE_URL"
              }
            },
            cache: {
              enabled: false,
              provider: "redis",
              redisUrlEnvVar: "REDIS_URL"
            },
            cdn: {
              enabled: false,
              provider: "cloudflare",
              zoneIdEnvVar: "CLOUDFLARE_ZONE_ID",
              apiKeyEnvVar: "CLOUDFLARE_API_KEY"
            }
          }, null, 2),
          "utf-8"
        );
      }

      const getLocalMockDb = (): LocalDbPayload => {
        if (fs.existsSync(mockDbPath)) {
          try {
            return JSON.parse(fs.readFileSync(mockDbPath, "utf-8"));
          } catch (e) {
            /* ignore parser failures */
          }
        }
        return {
          user: { username: "nilay_mathur", IsPremium: false, role: "User" },
          settings: { bannerText: "Welcome to visualengine-demo" }
        };
      };

      const saveLocalMockDb = (data: LocalDbPayload) => {
        fs.writeFileSync(mockDbPath, JSON.stringify(data, null, 2), "utf-8");
      };

      const getDbPool = async (): Promise<Pool | null> => {
        if (dbPool) return dbPool;
        const url = process.env.DATABASE_URL;
        if (!url) return null;
        try {
          const pool = new Pool({ connectionString: url });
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
          dbPool = pool;
          return pool;
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          console.warn("[VisualEngine API] Database bootstrap failed:", errMsg);
          return null;
        }
      };

      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        if (req.url === "/api/visualengine/docs") {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(docsHtml);
          return;
        }

        if (req.url === "/api/visualengine/auth" && req.method === "POST") {
          let body = "";
          req.on("data", (chunk: Buffer | string) => (body += chunk.toString()));
          req.on("end", () => {
            res.setHeader("Content-Type", "application/json");
            try {
              const payload = JSON.parse(body);
              const { secretKey } = payload;
              const serverKey = process.env.VISUALENGINE_SECRET_KEY || "visualengine_dev_secret";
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
          return;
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
              const serverKey = process.env.VISUALENGINE_SECRET_KEY || "visualengine_dev_secret";

              if (!isLocal && secretKey !== serverKey) {
                res.end(JSON.stringify({ success: false, error: "Access denied" }));
                return;
              }

              if (isLocal) {
                const fullPath = path.join(process.cwd(), filePath);
                if (fs.existsSync(fullPath)) {
                  mutateLocalFile(fullPath, veId, { text, className, style });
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
          return;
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
              const serverKey = process.env.VISUALENGINE_SECRET_KEY || "visualengine_dev_secret";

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
                      fileContent = mutateCodeString(fileContent, draft.veId, {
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
          return;
        }

        if (req.url === "/api/visualengine/config" && req.method === "GET") {
          res.setHeader("Content-Type", "application/json");
          if (fs.existsSync(configPath)) {
            res.end(fs.readFileSync(configPath, "utf-8"));
          } else {
            res.end(JSON.stringify({ scale: "small" }));
          }
          return;
        }

        if (req.url === "/api/visualengine/db" && req.method === "GET") {
          res.setHeader("Content-Type", "application/json");
          const pool = await getDbPool();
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
              return;
            } catch (err: unknown) {
              const errMsg = err instanceof Error ? err.message : String(err);
              console.warn("[VisualEngine API] Read DB failed, using fallback file:", errMsg);
            }
          }
          const mockDb = getLocalMockDb();
          res.end(JSON.stringify({ ...mockDb, overrides }));
          return;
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
                const pool = await getDbPool();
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
                saveLocalMockDb(db);

                const redisUrl = process.env.REDIS_URL;
                if (redisUrl) {
                  try {
                    if (!redisClient) {
                      const RedisConstructor = ioredis as unknown as { new(url: string, options?: unknown): { del: (key: string) => Promise<unknown> } };
                      redisClient = new RedisConstructor(redisUrl, { connectTimeout: 1000, maxRetriesPerRequest: 1 });
                    }
                    await (redisClient as { del: (key: string) => Promise<unknown> }).del("settings:details:rec_settings_01");
                    await (redisClient as { del: (key: string) => Promise<unknown> }).del("user:details:rec_user_98213");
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
          return;
        }

        next();
      });
    }
  };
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
      --bg: #0b0b0f;
      --card-bg: rgba(22, 22, 29, 0.6);
      --border: rgba(255, 255, 255, 0.08);
      --accent: #6366f1;
      --accent-glow: rgba(99, 102, 241, 0.15);
      --text: #e2e8f0;
      --text-muted: #94a3b8;
      --code-bg: #111116;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      background-color: var(--bg);
      color: var(--text);
      font-family: 'Inter', sans-serif;
      line-height: 1.6;
      display: flex;
      min-height: 100vh;
      overflow-x: hidden;
    }

    /* Sidebar Styles */
    .sidebar {
      width: 280px;
      border-right: 1px solid var(--border);
      background-color: rgba(10, 10, 15, 0.9);
      backdrop-filter: blur(12px);
      padding: 40px 24px;
      position: fixed;
      top: 0;
      bottom: 0;
      left: 0;
      overflow-y: auto;
      z-index: 10;
    }

    .logo {
      font-family: 'Outfit', sans-serif;
      font-size: 22px;
      font-weight: 800;
      background: linear-gradient(135deg, #a5b4fc, var(--accent));
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      margin-bottom: 32px;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .nav-group {
      margin-bottom: 24px;
    }

    .nav-title {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--text-muted);
      margin-bottom: 12px;
    }

    .nav-link {
      display: block;
      color: var(--text);
      text-decoration: none;
      font-size: 13px;
      font-weight: 500;
      padding: 8px 12px;
      border-radius: 8px;
      margin-bottom: 4px;
      transition: all 0.2s ease;
    }

    .nav-link:hover {
      background-color: rgba(255, 255, 255, 0.03);
      color: #fff;
      transform: translateX(4px);
    }

    .nav-link.active {
      background-color: var(--accent-glow);
      color: #a5b4fc;
      border-left: 2px solid var(--accent);
    }

    /* Main Content Area */
    .content-wrapper {
      margin-left: 280px;
      flex: 1;
      padding: 80px 60px;
      max-width: 900px;
    }

    section {
      margin-bottom: 60px;
      scroll-margin-top: 80px;
    }

    h1, h2, h3 {
      font-family: 'Outfit', sans-serif;
      font-weight: 700;
      color: #fff;
    }

    h1 {
      font-size: 38px;
      margin-bottom: 16px;
      letter-spacing: -0.02em;
    }

    h2 {
      font-size: 24px;
      margin-top: 40px;
      margin-bottom: 16px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 8px;
    }

    p {
      margin-bottom: 16px;
      color: var(--text-muted);
      font-size: 15px;
    }

    /* Code Blocks */
    pre {
      background-color: var(--code-bg);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px;
      overflow-x: auto;
      margin: 16px 0 24px 0;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.2);
    }

    code {
      font-family: 'Fira Code', monospace;
      font-size: 13px;
      color: #e2e8f0;
    }

    .inline-code {
      font-family: 'Fira Code', monospace;
      background-color: rgba(255, 255, 255, 0.05);
      border-radius: 4px;
      padding: 2px 6px;
      font-size: 13px;
      color: #fca5a5;
    }

    /* Alerts */
    .alert {
      border-radius: 12px;
      padding: 16px 20px;
      margin: 24px 0;
      display: flex;
      gap: 12px;
      border-left: 4px solid;
    }

    .alert.info {
      background-color: rgba(59, 130, 246, 0.08);
      border-color: #3b82f6;
      color: #93c5fd;
    }

    .alert.warning {
      background-color: rgba(245, 158, 11, 0.08);
      border-color: #f59e0b;
      color: #fcd34d;
    }

    /* Micro-Animations and Tokens */
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      margin-right: 8px;
    }

    .badge.vite { background-color: rgba(217, 70, 239, 0.15); color: #f472b6; }
    .badge.webpack { background-color: rgba(14, 165, 233, 0.15); color: #38bdf8; }
    .badge.next { background-color: rgba(255, 255, 255, 0.15); color: #fff; }
  </style>
</head>
<body>

  <!-- Sidebar -->
  <div class="sidebar">
    <div class="logo">
      <span>⚡</span> VisualEngine
    </div>
    
    <div class="nav-group">
      <div class="nav-title">Getting Started</div>
      <a href="#overview" class="nav-link">Overview</a>
      <a href="#quickstart" class="nav-link">Quickstart</a>
    </div>

    <div class="nav-group">
      <div class="nav-title">Integration Guides</div>
      <a href="#bundlers" class="nav-link">Unified Bundlers</a>
      <a href="#configs" class="nav-link">Configurations</a>
    </div>

    <div class="nav-group">
      <div class="nav-title">Advanced Features</div>
      <a href="#gitsync" class="nav-link">Live Git-Sync</a>
      <a href="#security" class="nav-link">Security Gates</a>
    </div>
  </div>

  <!-- Main Content -->
  <div class="content-wrapper">
    <section id="overview">
      <h1>VisualEngine Overview</h1>
      <p>
        VisualEngine is a production-grade visual canvas framework designed to transform any static or database-driven React application into an editable no-code editor. It manages dual-path synchronization: direct filesystem updates locally, and sharded DB + live Git commits in production.
      </p>

      <div class="alert info">
        <strong>Design Philosophy:</strong> VisualEngine keeps code as the absolute source of truth. Layout edits are pushed permanently to Git repositories, while active edge databases render overrides during build-and-deploy intervals.
      </div>
    </section>

    <section id="quickstart">
      <h2>Quickstart Installation</h2>
      <p>To integrate VisualEngine inside your React codebase, install the React Provider package:</p>
      <pre><code>npm install @visualengine/provider-react</code></pre>
      <p>
        Upon installation, the post-install setup script automatically configures your build configurations (Vite, Next.js, or Webpack) and generates the base configuration file.
      </p>
    </section>

    <section id="bundlers">
      <h2>Unified Bundler Integrations</h2>
      <p>VisualEngine packages include auto-configuration wrappers for major bundling environments:</p>
      
      <h3 style="margin-top: 16px;"><span class="badge vite">Vite</span> vitePlugin()</h3>
      <pre><code>import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { vitePlugin } from "@visualengine/provider-react";

export default defineConfig({
  plugins: [
    vitePlugin(),
    react()
  ]
});</code></pre>

      <h3 style="margin-top: 16px;"><span class="badge next">Next.js</span> nextPlugin()</h3>
      <pre><code>import { nextPlugin } from "@visualengine/provider-react";

const nextConfig = {
  reactStrictMode: true
};

export default nextPlugin(nextConfig);</code></pre>

      <h3 style="margin-top: 16px;"><span class="badge webpack">Webpack</span> webpackPlugin()</h3>
      <pre><code>const { webpackPlugin } = require("@visualengine/provider-react");

module.exports = {
  plugins: [
    webpackPlugin()
  ]
};</code></pre>
    </section>

    <section id="configs">
      <h2>Configuration Schema</h2>
      <p>VisualEngine resolves configurations from the root file <span class="inline-code">visualengine.config.json</span>:</p>
      <pre><code>{
  "scale": "small",
  "secretKeyEnvVar": "VISUALENGINE_SECRET_KEY",
  "git": {
    "provider": "github",
    "repoUrlEnvVar": "GITHUB_REPO_URL",
    "branch": "main",
    "tokenEnvVar": "GITHUB_TOKEN"
  }
}</code></pre>
    </section>

    <section id="gitsync">
      <h2>Live Git-Sync & Overrides</h2>
      <p>
        When you run VisualEngine in production, the engine dispatches code changes back to the repository using Git API commits. The modifications are compiled and deployed by your CI/CD provider, while Postgres database overrides render layout changes instantly for visitors.
      </p>
    </section>

    <section id="security">
      <h2>Access & Security Gates</h2>
      <div class="alert warning">
        <strong>Gated Mode:</strong> To activate the visual editor on production, admins use the keyboard shortcut <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>V</kbd> or append <span class="inline-code">?ve_edit=true</span>, followed by entering the matching secret key.
      </div>
    </section>
  </div>

  <script>
    // Smooth scroll navigation highlighter
    const links = document.querySelectorAll('.nav-link');
    const sections = document.querySelectorAll('section');

    window.addEventListener('scroll', () => {
      let current = '';
      sections.forEach(section => {
        const sectionTop = section.offsetTop;
        if (pageYOffset >= sectionTop - 120) {
          current = section.getAttribute('id');
        }
      });

      links.forEach(link => {
        link.classList.remove('active');
        if (link.getAttribute('href').slice(1) === current) {
          link.classList.add('active');
        }
      });
    });
  </script>
</body>
</html>
`;

