export interface ShardConfig {
  connectionStringEnvVar: string;
  replicas?: string[];
}

export interface VisualEngineConfig {
  scale: "small" | "medium" | "large";
  /** Tenant that owns this workspace. Large installs run one workspace per tenant. */
  tenantId?: string;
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
    /** Branch prefix used by each publish. */
    publishBranchPrefix?: string;
    /** Branch prefix used by each revert. */
    revertBranchPrefix?: string;
    /** Open a pull request after the commit. */
    createPullRequest?: boolean;
    /** Title used for the pull request. */
    pullRequestTitle?: string;
  };
  licensing?: {
    /** Life time of a signed session token, in seconds. */
    tokenTtlSeconds?: number;
  };
  /** Record ids of the bound rows. Override them per tenant. */
  records?: {
    settingsId?: string;
    userId?: string;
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
    tenantId: "default",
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
    },
    licensing: {
      tokenTtlSeconds: 900
    },
    records: {
      settingsId: "rec_settings_01",
      userId: "rec_user_98213"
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

/**
 * Tenant that owns the current process. Every row and query carries it.
 */
export function getTenantId(): string {
  return getSecret("VISUALENGINE_TENANT_ID") || loadConfig().tenantId || "default";
}

/**
 * Record ids of the bound rows. Env wins, then the config file, then the demo ids.
 */
export function getRecordIds(): { settingsId: string; userId: string } {
  const config = loadConfig();
  return {
    settingsId:
      getSecret("VISUALENGINE_SETTINGS_RECORD_ID") || config.records?.settingsId || "rec_settings_01",
    userId: getSecret("VISUALENGINE_USER_RECORD_ID") || config.records?.userId || "rec_user_98213"
  };
}

/**
 * Secret used to sign session tokens.
 */
export function getTokenSecret(): string | undefined {
  return (
    getSecret("VISUALENGINE_TOKEN_SECRET") ||
    getSecret("VISUALENGINE_SECRET_KEY") ||
    undefined
  );
}

export function getTokenTtlSeconds(): number {
  const raw = getSecret("VISUALENGINE_TOKEN_TTL_SECONDS");
  const parsed = raw ? Number(raw) : NaN;
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return loadConfig().licensing?.tokenTtlSeconds || 900;
}
