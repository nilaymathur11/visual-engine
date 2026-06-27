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
  fs.writeFileSync(localConfigPath, JSON.stringify(starterConfig, null, 2), "utf8");
}

// 2. Locate and auto-inject VisualEngine plugin into host's vite config
const configFiles = ["vite.config.ts", "vite.config.js"];
let configFilePath = null;
for (const file of configFiles) {
  const fullPath = path.join(projectRoot, file);
  if (fs.existsSync(fullPath)) {
    configFilePath = fullPath;
    break;
  }
}

if (configFilePath) {
  let content = fs.readFileSync(configFilePath, "utf8");
  if (!content.includes("visualEngineVitePlugin")) {
    console.log(`[VisualEngine Installer] Configuring ${path.basename(configFilePath)}...`);

    // Add import statement at top
    content = `import { visualEngineVitePlugin } from "@visualengine/provider-react";\n` + content;

    // Inject plugin
    if (content.includes("plugins: [")) {
      content = content.replace("plugins: [", "plugins: [\n    visualEngineVitePlugin(),");
    } else if (content.includes("plugins:[")) {
      content = content.replace("plugins:[", "plugins:[\n    visualEngineVitePlugin(),");
    }

    fs.writeFileSync(configFilePath, content, "utf8");
    console.log(`[VisualEngine Installer] Configured visualEngineVitePlugin successfully.`);
  }
}
