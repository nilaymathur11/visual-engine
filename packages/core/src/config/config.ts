export interface ShardConfig {
  connectionStringEnvVar: string;
  replicas?: string[];
}

export interface VisualEngineConfig {
  scale: "small" | "medium" | "large";
  shards?: Record<string, ShardConfig>;
  cache?: {
    enabled: boolean;
    provider: "redis" | "memcached";
    redisUrlEnvVar?: string;
  };
  cdn?: {
    enabled: boolean;
    provider: "cloudflare" | "fastly";
    zoneIdEnvVar?: string;
    apiKeyEnvVar?: string;
  };
  secretKeyEnvVar?: string;
  git?: {
    provider: "github" | "gitlab";
    repoUrlEnvVar?: string;
    branch?: string;
    tokenEnvVar?: string;
  };
}

let loadedConfig: VisualEngineConfig | null = null;

/**
 * Loads the VisualEngine configuration structure.
 * Supports manual injection (e.g. from the React provider boundary props)
 * and falls back on environment resolution.
 */
export function loadConfig(customConfig?: VisualEngineConfig): VisualEngineConfig {
  if (customConfig) {
    loadedConfig = customConfig;
    return loadedConfig;
  }

  if (loadedConfig) return loadedConfig;

  // Fallback to safe defaults (small scale development mode)
  loadedConfig = {
    scale: "small",
    secretKeyEnvVar: "VISUALENGINE_SECRET_KEY",
    shards: {
      default: {
        connectionStringEnvVar: "DATABASE_URL"
      }
    },
    cache: {
      enabled: false,
      provider: "redis"
    },
    cdn: {
      enabled: false,
      provider: "cloudflare"
    }
  };

  return loadedConfig;
}

/**
 * Resolves the secret value from the system environment keys.
 * This guarantees secrets (like db passwords, API keys) are kept in process.env and never hardcoded in configs.
 */
export function getSecret(envVarName: string): string | undefined {
  if (typeof process !== "undefined" && process.env) {
    return process.env[envVarName];
  }
  return undefined;
}
