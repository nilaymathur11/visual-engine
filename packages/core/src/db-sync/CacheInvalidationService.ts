import { loadConfig, getSecret } from "../config/config";

export interface Redis {
  del(key: string): Promise<any>;
  quit(): Promise<void>;
  on(event: string, listener: (...args: any[]) => void): void;
}

const reqFn = typeof window === "undefined" ? (typeof module !== "undefined" && typeof module.require === "function" ? module.require.bind(module) : undefined) : undefined;
const RedisConstructor = reqFn ? reqFn("io" + "redis") : null;

export interface CacheEvictionRequest {
  table: string;
  recordId: string;
  pageUrl?: string;
}

export class CacheInvalidationService {
  private static redisClient: Redis | null = null;

  /**
   * Lazily initializes the Redis connection pool.
   */
  private static getRedisClient(): Redis {
    if (this.redisClient) return this.redisClient;

    const config = loadConfig();
    const redisUrl =
      (config.cache?.redisUrlEnvVar && getSecret(config.cache.redisUrlEnvVar)) ||
      getSecret("REDIS_URL") ||
      "redis://localhost:6379";
    
    if (!getSecret("REDIS_URL") && (!config.cache?.redisUrlEnvVar || !getSecret(config.cache.redisUrlEnvVar))) {
      console.warn("[CacheInvalidationService] Redis connection URL not set. Falling back to localhost.");
    }

    if (!RedisConstructor) {
      return {
        del: async () => {},
        quit: async () => {},
        on: () => {}
      } as unknown as Redis;
    }

    const client = new RedisConstructor(redisUrl, {
      maxRetriesPerRequest: 1,
      connectTimeout: 2000
    });

    client.on("error", (err: Error) => {
      console.error("[CacheInvalidationService] Redis connection error:", err);
    });

    this.redisClient = client;
    return client;
  }

  /**
   * Invalidates caches (both Redis Key-Value store and Cloudflare CDN edges).
   */
  public static async invalidateCache(request: CacheEvictionRequest): Promise<void> {
    const { table, recordId, pageUrl } = request;
    const redisKey = `${table}:details:${recordId}`;
    const config = loadConfig();

    if (config.cache?.enabled) {
      console.log(`[CacheInvalidationService] Evicting Redis cache key: ${redisKey}`);
      // 1. Evict key from Redis cluster
      try {
        const redis = this.getRedisClient();
        await redis.del(redisKey);
        console.log(`[CacheInvalidationService] Successfully deleted Redis key: ${redisKey}`);
      } catch (redisErr: any) {
        console.warn(`[CacheInvalidationService] Redis key deletion skipped/failed locally. Reason: ${redisErr.message}`);
      }
    } else {
      console.log(`[CacheInvalidationService] Redis cache invalidation bypassed (disabled in config).`);
    }

    // 2. Trigger Cloudflare / Fastly CDN edge route invalidation
    let zoneId: string | undefined;
    let apiKey: string | undefined;

    if (config.cdn?.enabled && config.cdn.provider === "cloudflare") {
      zoneId = config.cdn.zoneIdEnvVar ? getSecret(config.cdn.zoneIdEnvVar) : undefined;
      apiKey = config.cdn.apiKeyEnvVar ? getSecret(config.cdn.apiKeyEnvVar) : undefined;
    } else {
      // Fallback lookup
      zoneId = getSecret("CLOUDFLARE_ZONE_ID");
      apiKey = getSecret("CLOUDFLARE_API_KEY");
    }

    if (pageUrl && zoneId && apiKey) {
      console.log(`[CacheInvalidationService] Purging Cloudflare CDN Edge cache for route: ${pageUrl}`);
      try {
        const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${apiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ files: [pageUrl] })
        });
        if (response.ok) {
          console.log(`[CacheInvalidationService] Cloudflare CDN Cache Purge accepted successfully.`);
        } else {
          console.error(`[CacheInvalidationService] Cloudflare Purge API error status: ${response.status}`);
        }
      } catch (cdnErr: any) {
        console.error("[CacheInvalidationService] Cloudflare CDN Purge request failed:", cdnErr.message);
      }
    } else {
      console.log(`[CacheInvalidationService] CDN purge skipped (missing keys/url or disabled in config).`);
    }
  }

  /**
   * Closes the active Redis client connection.
   */
  public static async disconnectRedis(): Promise<void> {
    if (this.redisClient) {
      try {
        await this.redisClient.quit();
        this.redisClient = null;
        console.log("[CacheInvalidationService] Redis client disconnected.");
      } catch (err) {
        console.error("[CacheInvalidationService] Error disconnecting Redis client:", err);
      }
    }
  }
}
