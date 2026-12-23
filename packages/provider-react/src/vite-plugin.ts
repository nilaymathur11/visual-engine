/* eslint-disable @typescript-eslint/no-var-requires, @typescript-eslint/no-explicit-any */
import type { IncomingMessage, ServerResponse } from "http";
import * as babel from "@babel/core";
import { visualEngineBabelPlugin } from "./babel-plugin";
import * as path from "path";
import * as fs from "fs";
import { createRequire } from "module";
import { VisualEngineServerCore } from "@visualengine/core/dist/server/VisualEngineServerCore";
// Static imports, not require(): the published package ships an ESM build, and
// require() does not exist in ESM.
// These two packages ship no type file.
// @ts-expect-error -- untyped CommonJS module
import babelPresetReact from "@babel/preset-react";
// @ts-expect-error -- untyped CommonJS module
import babelPresetTypescript from "@babel/preset-typescript";

/**
 * True when the user's project can resolve this package name.
 * The monorepo links `@visualengine/core` and `@visualengine/sdk-runtime` as
 * CommonJS builds, so Vite must pre-bundle them or the browser gets a CJS file
 * and fails with "doesn't provide an export named".
 * A project that installs the single `visual-engine` package has no such names,
 * so we add only the ones that exist.
 */
function canResolveFromProject(name: string): boolean {
  try {
    createRequire(path.join(process.cwd(), "package.json")).resolve(name);
    return true;
  } catch {
    return false;
  }
}

/**
 * Minimal .env reader for the dev server. Values already set in the shell win.
 */
function loadDotEnv(envPath: string) {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf-8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export function visualEnginePlugin(): any {
  return {
    name: "vite-plugin-visual-engine",
    enforce: "pre",
    config() {
      const preBundle = [
        "@visualengine/core",
        "@visualengine/sdk-runtime",
        "visual-engine"
      ].filter(canResolveFromProject);

      return {
        optimizeDeps: {
          exclude: ["pg", "ioredis"],
          include: preBundle
        },
        resolve: {
          alias: {
            "react/jsx-dev-runtime": "react/jsx-dev-runtime",
            "react/jsx-runtime": "react/jsx-runtime",
            react: "react"
          }
        },
        build: {
          rollupOptions: {
            external: ["pg", "ioredis"]
          }
        }
      };
    },

    transform(code: string, id: string) {
      if (id.includes("node_modules")) return;
      
      const fileExt = path.extname(id);
      if (fileExt === ".tsx" || fileExt === ".jsx") {
        const relativePath = path.relative(process.cwd(), id);
        
        // Compile using babel to inject AST tags
        const result = babel.transformSync(code, {
          filename: id,
          presets: [
            [babelPresetReact, { runtime: "automatic" }],
            [babelPresetTypescript, { isTSX: true, allExtensions: true }]
          ],
          plugins: [
            visualEngineBabelPlugin(relativePath)
          ],
          sourceMaps: true
        });

        if (result) {
          return {
            code: result.code || code,
            map: result.map
          };
        }
      }
    },

    // Skip the page reload for source writes made by VisualEngine itself
    // (AI edits, bold/italic toggles). A person's edit still reloads as usual.
    handleHotUpdate(ctx: any) {
      try {
        if (
          ctx &&
          typeof ctx.file === "string" &&
          VisualEngineServerCore.consumeVisualEngineWrite(ctx.file)
        ) {
          return [];
        }
      } catch {
        // Never block Vite hot updates because of this check.
      }
      return undefined;
    },

    async transformIndexHtml(html: string, ctx: any) {
      const host = ctx.req?.headers?.host || "localhost:5173";
      const requestUrl = ctx.originalUrl || ctx.req?.url || ctx.path || "";
      return await VisualEngineServerCore.injectEditAuthorizedScript(html, requestUrl, host);
    },

    configureServer(server: any) {
      // Vite loads .env files for the client bundle only. The server side of this
      // plugin reads process.env, so copy the workspace .env values in once.
      loadDotEnv(path.join(server.config.envDir || process.cwd(), ".env"));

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

export { visualEnginePlugin as vitePlugin };
