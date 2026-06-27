import type { IncomingMessage, ServerResponse } from "http";
import * as babel from "@babel/core";
import { visualEngineBabelPlugin } from "./babel-plugin";
import * as path from "path";
import * as fs from "fs";
import { Pool } from "pg";
import ioredis from "ioredis";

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

export interface LiteDevServer {
  middlewares: {
    use: (fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void;
  };
}

export interface LitePlugin {
  name: string;
  enforce?: "pre" | "post";
  transform?: (code: string, id: string) => unknown;
  configureServer?: (server: LiteDevServer) => void;
}

export function vitePlugin(): LitePlugin {
  let dbPool: Pool | null = null;
  let redisClient: unknown = null;

  return {
    name: "vite-plugin-visual-engine",
    enforce: "pre",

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
          if (pool) {
            try {
              const settingsRes = await pool.query("SELECT bannerText FROM settings WHERE id = 'rec_settings_01'");
              const userRes = await pool.query('SELECT username, "IsPremium", role FROM "user" WHERE id = \'rec_user_98213\'');
              res.end(
                JSON.stringify({
                  user: userRes.rows[0] || { username: "nilay_mathur", IsPremium: false, role: "User" },
                  settings: settingsRes.rows[0] || { bannerText: "Welcome to visualengine-demo" }
                })
              );
              return;
            } catch (err: unknown) {
              const errMsg = err instanceof Error ? err.message : String(err);
              console.warn("[VisualEngine API] Read DB failed, using fallback file:", errMsg);
            }
          }
          res.end(JSON.stringify(getLocalMockDb()));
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
