import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { vitePlugin } from "@visualengine/provider-react";

// https://vite.dev/config/
export default defineConfig({
  // Lets the publish test in README-SIMPLE.md part 10.5 send a non-local Host header.
  server: { allowedHosts: ["app.example.com"] },
  plugins: [vitePlugin(), react()]
});
