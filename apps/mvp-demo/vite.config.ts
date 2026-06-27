import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { vitePlugin } from "@visualengine/provider-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vitePlugin(),
    react()
  ],
  optimizeDeps: {
    include: ["@visualengine/shared", "@visualengine/core", "@visualengine/sdk-runtime"],
    exclude: ["pg", "ioredis"]
  },
  build: {
    rollupOptions: {
      external: ["pg", "ioredis"]
    }
  }
});
