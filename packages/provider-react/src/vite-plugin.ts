/* eslint-disable @typescript-eslint/no-explicit-any */
import type { IncomingMessage, ServerResponse } from "http";
import * as babel from "@babel/core";
import { visualEngineBabelPlugin } from "./babel-plugin";
import * as path from "path";
import * as fs from "fs";
import { VisualEngineServerCore } from "@visualengine/core/dist/server/VisualEngineServerCore";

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
  transformIndexHtml?: (html: string, ctx: any) => string | Promise<string>;
}

export function vitePlugin(): LitePlugin {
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

    async transformIndexHtml(html: string, ctx: any) {
      const host = ctx.req?.headers.host || "localhost:5173";
      return await VisualEngineServerCore.injectEditAuthorizedScript(html, ctx.originalUrl || "", host);
    },

    configureServer(server: LiteDevServer) {
      // Auto-create local config file if it doesn't exist
      const configPath = path.join(process.cwd(), "visualengine.config.json");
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

      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        // Disable browser caching for all visual-engine requests in dev mode to enforce strict authorization
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
        res.setHeader("Pragma", "no-cache");
        res.setHeader("Expires", "0");

        const handled = await VisualEngineServerCore.handleApiRequest(req, res);
        if (!handled) {
          next();
        }
      });
    }
  };
}
