import { loadConfig, getSecret } from "../config/config";

export interface Pool {
  query(text: string, values?: any[]): Promise<any>;
  on(event: string, listener: (...args: any[]) => void): void;
  end(): Promise<void>;
}

const reqFn = typeof window === "undefined" ? (typeof module !== "undefined" && typeof module.require === "function" ? module.require.bind(module) : undefined) : undefined;
const PoolConstructor = reqFn ? reqFn("p" + "g").Pool : null;

export class ShardDirectory {
  private static pools: Map<string, Pool> = new Map();

  /**
   * Resolves the primary master write pool matching the shard key.
   * If a connection does not exist, it lazily creates and caches it.
   */
  public static getShardPool(shardId: string): Pool {
    const cachedPool = this.pools.get(shardId);
    if (cachedPool) return cachedPool;

    const config = loadConfig();
    let connectionString: string | undefined;

    const shardConfig = config.shards?.[shardId];
    if (shardConfig) {
      connectionString = getSecret(shardConfig.connectionStringEnvVar);
    } else {
      // Fallback lookup
      const envVarName = `DATABASE_URL_${shardId.toUpperCase()}`;
      connectionString = getSecret(envVarName) || getSecret("DATABASE_URL");
    }

    if (!connectionString) {
      console.warn(`[ShardDirectory] No connection string resolved for Shard ${shardId}. Using fallback.`);
    }

    if (!PoolConstructor) {
      return {
        query: async () => ({ rows: [] }),
        on: () => {},
        end: async () => {}
      } as unknown as Pool;
    }

    const pool = new PoolConstructor({
      connectionString: connectionString || "postgresql://localhost:5432/postgres",
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 2000
    });

    pool.on("error", (err: Error) => {
      console.error(`[ShardDirectory] Database Shard [${shardId}] Pool Error:`, err);
    });

    this.pools.set(shardId, pool);
    return pool;
  }

  /**
   * Registers a database connection pool manually (useful for setup or testing).
   */
  public static registerPool(shardId: string, pool: Pool): void {
    this.pools.set(shardId, pool);
  }

  /**
   * Closes all connection pools gracefully on system shutdown.
   */
  public static async closeAll(): Promise<void> {
    for (const [shardId, pool] of this.pools.entries()) {
      try {
        await pool.end();
        console.log(`[ShardDirectory] Shard pool [${shardId}] closed successfully.`);
      } catch (err) {
        console.error(`[ShardDirectory] Error closing pool [${shardId}]:`, err);
      }
    }
    this.pools.clear();
  }
}
