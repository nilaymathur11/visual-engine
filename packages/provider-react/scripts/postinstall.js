const fs = require("fs");
const path = require("path");

const projectRoot = process.env.INIT_CWD || process.cwd();

let pkg = {};
try {
  pkg = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
} catch (e) {}

// Skip auto-installation if we are inside our own core development workspace
if (pkg.name === "visualengine-monorepo" || pkg.name === "@visualengine/provider-react") {
  console.log("[VisualEngine Installer] Running inside monorepo source. Skipping installer scripts.");
  process.exit(0);
}

// 1. Auto-generate starter visualengine.config.json if missing
const localConfigPath = path.join(projectRoot, "visualengine.config.json");
if (!fs.existsSync(localConfigPath)) {
  console.log("[VisualEngine Installer] Creating default visualengine.config.json...");
  const starterConfig = {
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
  };
  fs.writeFileSync(localConfigPath, JSON.stringify(starterConfig, null, 2), "utf-8");
}

// 2. Scan and auto-configure Vite, Webpack, or Next.js configurations

// A. Vite configuration update
const viteFiles = ["vite.config.ts", "vite.config.js"];
let vitePath = null;
for (const file of viteFiles) {
  const fullPath = path.join(projectRoot, file);
  if (fs.existsSync(fullPath)) {
    vitePath = fullPath;
    break;
  }
}

if (vitePath) {
  let content = fs.readFileSync(vitePath, "utf8");
  if (!content.includes("vitePlugin")) {
    console.log(`[VisualEngine Installer] Configuring Vite in ${path.basename(vitePath)}...`);
    content = `import { vitePlugin } from "@visualengine/provider-react";\n` + content;
    if (content.includes("plugins: [")) {
      content = content.replace("plugins: [", "plugins: [\n    vitePlugin(),");
    } else if (content.includes("plugins:['")) {
      content = content.replace("plugins:[", "plugins:[\n    vitePlugin(),");
    }
    fs.writeFileSync(vitePath, content, "utf8");
    console.log("[VisualEngine Installer] Configured Vite plugin successfully.");
  }
}

// B. Next.js configuration update
const nextFiles = ["next.config.js", "next.config.mjs"];
let nextPath = null;
for (const file of nextFiles) {
  const fullPath = path.join(projectRoot, file);
  if (fs.existsSync(fullPath)) {
    nextPath = fullPath;
    break;
  }
}

if (nextPath) {
  let content = fs.readFileSync(nextPath, "utf8");
  if (!content.includes("nextPlugin")) {
    console.log(`[VisualEngine Installer] Configuring Next.js in ${path.basename(nextPath)}...`);
    if (path.extname(nextPath) === ".js") {
      content = `const { nextPlugin } = require("@visualengine/provider-react");\n` + content;
      if (content.includes("module.exports =")) {
        content = content.replace(/module\.exports\s*=\s*(.*);?/, "module.exports = nextPlugin($1);");
      }
    } else {
      content = `import { nextPlugin } from "@visualengine/provider-react";\n` + content;
      if (content.includes("export default")) {
        content = content.replace(/export\s+default\s+(.*);?/, "export default nextPlugin($1);");
      }
    }
    fs.writeFileSync(nextPath, content, "utf8");
    console.log("[VisualEngine Installer] Configured Next.js wrapper successfully.");
  }
}

// C. Webpack configuration update
const webpackPath = path.join(projectRoot, "webpack.config.js");
if (fs.existsSync(webpackPath)) {
  let content = fs.readFileSync(webpackPath, "utf8");
  if (!content.includes("webpackPlugin")) {
    console.log("[VisualEngine Installer] Configuring Webpack in webpack.config.js...");
    content = `const { webpackPlugin } = require("@visualengine/provider-react");\n` + content;
    if (content.includes("plugins: [")) {
      content = content.replace("plugins: [", "plugins: [\n    webpackPlugin(),");
    }
    fs.writeFileSync(webpackPath, content, "utf8");
    console.log("[VisualEngine Installer] Configured Webpack plugin successfully.");
  }
}
