import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import * as babel from "@babel/core";
import { visualEngineBabelPlugin } from "@visualengine/provider-react";
import * as path from "path";

// A custom Vite plugin to compile source files with Babel and inject visual engine metadata attributes
function visualEngineVitePlugin() {
  return {
    name: "vite-plugin-visual-engine-babel",
    enforce: "pre" as const, // Execute before Vite's default React compiler processes JSX
    transform(code: string, id: string) {
      // Process .tsx and .jsx files in the source tree, excluding node_modules and system files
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
    }
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    visualEngineVitePlugin(),
    react()
  ],
  optimizeDeps: {
    include: ["@visualengine/shared", "@visualengine/core", "@visualengine/sdk-runtime"]
  }
});
