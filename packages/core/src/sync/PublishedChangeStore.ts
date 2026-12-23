import { ShardDirectory } from "../db-sync/ShardDirectory";
import { getSecret, getTenantId } from "../config/config";

export interface PublishedFileRecord {
  filePath: string;
  /** File content on the base branch before the publish. Null when the file is new. */
  oldContent: string | null;
  oldHash: string | null;
  /** SHA-256 of the file content after the publish. */
  newHash: string | null;
}

export interface PublishedChangeRecord {
  pullRequestNumber: number | null;
  pullRequestUrl: string | null;
  title: string;
  baseBranch: string;
  publishBranch: string;
  files: PublishedFileRecord[];
  publishedAt: string;
  revertedAt?: string | null;
}

function hasDatabaseUrl(): boolean {
  return Boolean(getSecret("DATABASE_URL") || getSecret("VISUALENGINE_DATABASE_URL"));
}

/**
 * Stores the last published pull request for each tenant, so /revert knows
 * which PR to undo and which old file content to put back.
 */
export class PublishedChangeStore {
  private static isInitialized = false;
  private static hasFallbackActivated = false;
  private static memoryStore: Record<string, PublishedChangeRecord> = {};

  private static storeKey(): string {
    return getTenantId();
  }

  private static async ensureTable(): Promise<void> {
    if (this.isInitialized || this.hasFallbackActivated) return;
    if (!hasDatabaseUrl()) {
      this.hasFallbackActivated = true;
      return;
    }
    const pool = ShardDirectory.getShardPool("default");
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS visualengine_publishes (
          tenant_id VARCHAR(100) PRIMARY KEY,
          pull_request_number INTEGER,
          pull_request_url TEXT,
          title TEXT,
          base_branch VARCHAR(200),
          publish_branch VARCHAR(200),
          files JSONB NOT NULL DEFAULT '[]'::jsonb,
          published_at TIMESTAMPTZ DEFAULT NOW(),
          reverted_at TIMESTAMPTZ
        );
      `);
      this.isInitialized = true;
    } catch (err: any) {
      this.hasFallbackActivated = true;
      console.warn(
        "[PublishedChangeStore] Database is offline or not configured. Publish history stays in memory for this session."
      );
    }
  }

  private static parseRow(row: any): PublishedChangeRecord {
    let files: PublishedFileRecord[] = [];
    if (Array.isArray(row.files)) {
      files = row.files;
    } else if (typeof row.files === "string") {
      try {
        const parsed = JSON.parse(row.files);
        if (Array.isArray(parsed)) files = parsed;
      } catch {}
    }
    return {
      pullRequestNumber:
        typeof row.pull_request_number === "number" ? row.pull_request_number : null,
      pullRequestUrl: typeof row.pull_request_url === "string" ? row.pull_request_url : null,
      title: typeof row.title === "string" ? row.title : "VisualEngine: visual edits",
      baseBranch: typeof row.base_branch === "string" ? row.base_branch : "main",
      publishBranch: typeof row.publish_branch === "string" ? row.publish_branch : "",
      files,
      publishedAt: row.published_at ? new Date(row.published_at).toISOString() : new Date().toISOString(),
      revertedAt: row.reverted_at ? new Date(row.reverted_at).toISOString() : null
    };
  }

  public static async saveLastPublished(record: PublishedChangeRecord): Promise<boolean> {
    await this.ensureTable();
    const tenant = this.storeKey();
    if (this.hasFallbackActivated) {
      this.memoryStore[tenant] = { ...record, revertedAt: null };
      return true;
    }
    const pool = ShardDirectory.getShardPool("default");
    try {
      await pool.query(
        `INSERT INTO visualengine_publishes
           (tenant_id, pull_request_number, pull_request_url, title, base_branch, publish_branch, files, published_at, reverted_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, NOW(), NULL)
         ON CONFLICT (tenant_id) DO UPDATE
         SET pull_request_number = EXCLUDED.pull_request_number,
             pull_request_url = EXCLUDED.pull_request_url,
             title = EXCLUDED.title,
             base_branch = EXCLUDED.base_branch,
             publish_branch = EXCLUDED.publish_branch,
             files = EXCLUDED.files,
             published_at = NOW(),
             reverted_at = NULL`,
        [
          tenant,
          record.pullRequestNumber,
          record.pullRequestUrl,
          record.title,
          record.baseBranch,
          record.publishBranch,
          JSON.stringify(record.files)
        ]
      );
      return true;
    } catch (err: any) {
      console.error("[PublishedChangeStore] Failed to save last publish:", err.message);
      this.memoryStore[tenant] = { ...record, revertedAt: null };
      return false;
    }
  }

  public static async getLastPublished(): Promise<PublishedChangeRecord | null> {
    await this.ensureTable();
    const tenant = this.storeKey();
    if (this.hasFallbackActivated) {
      return this.memoryStore[tenant] || null;
    }
    const pool = ShardDirectory.getShardPool("default");
    try {
      const res = await pool.query(
        "SELECT * FROM visualengine_publishes WHERE tenant_id = $1",
        [tenant]
      );
      if (!res.rows || res.rows.length === 0) return null;
      return this.parseRow(res.rows[0]);
    } catch (err: any) {
      console.warn("[PublishedChangeStore] Could not read the last publish:", err.message);
      return this.memoryStore[tenant] || null;
    }
  }

  public static async markReverted(): Promise<boolean> {
    await this.ensureTable();
    const tenant = this.storeKey();
    if (this.hasFallbackActivated) {
      const record = this.memoryStore[tenant];
      if (record) record.revertedAt = new Date().toISOString();
      return true;
    }
    const pool = ShardDirectory.getShardPool("default");
    try {
      await pool.query(
        "UPDATE visualengine_publishes SET reverted_at = NOW() WHERE tenant_id = $1",
        [tenant]
      );
      return true;
    } catch (err: any) {
      console.error("[PublishedChangeStore] Failed to mark publish reverted:", err.message);
      return false;
    }
  }

  /** Test hook: clears the in-memory store and forces memory mode. */
  public static resetForTests(forceMemory = true): void {
    this.memoryStore = {};
    this.isInitialized = false;
    this.hasFallbackActivated = forceMemory;
  }
}
