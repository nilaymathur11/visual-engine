import { createRequire } from "node:module";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Studio 1.0.8's CommonJS export loads Babel's traversal function on Node.
const { vitePlugin } = createRequire(import.meta.url)("@visualengine/studio/config");

export default defineConfig({
  plugins: [vitePlugin(), react(), tailwindcss()]
});
