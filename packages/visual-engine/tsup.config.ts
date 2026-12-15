import { defineConfig, Options } from "tsup";

/**
 * One package for the user, many packages for us.
 * Everything named `@visualengine/*` is copied into this build, so a user
 * installs `visual-engine` and gets the whole engine.
 * Real third-party libraries stay external and are listed as dependencies.
 */
const shared: Options = {
  format: ["esm", "cjs"],
  target: "es2022",
  splitting: false,
  sourcemap: false,
  clean: false,
  dts: false,
  external: [
    /^react($|\/)/,
    /^react-dom($|\/)/,
    /^node:/,
    "next",
    /^@babel\//,
    "@prisma/client",
    "@swc/core",
    "prisma",
    "glob",
    "ioredis",
    "lucide-react",
    "pg",
    "vite",
    "zod",
  ],
  noExternal: [/^@visualengine\//],
};

export default defineConfig([
  // Browser side: the editor, the sandbox and the runtime loader.
  {
    ...shared,
    entry: { index: "src/index.ts" },
    platform: "browser",
    clean: true,
    banner: { js: '"use client";' },
  },
  // Node side: the Vite, Next.js and Babel plugins. They read files and serve the API.
  {
    ...shared,
    entry: { config: "src/config.ts" },
    platform: "node",
  },
  // Types for both entries, rolled into one file per entry.
  {
    entry: { index: "src/index.ts", config: "src/config.ts" },
    format: ["esm"],
    dts: { only: true },
    clean: false,
  },
]);
