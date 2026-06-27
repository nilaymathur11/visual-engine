import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { visualEngineVitePlugin } from "@visualengine/provider-react";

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
