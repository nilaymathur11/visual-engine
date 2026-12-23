import { ShardDirectory } from "../db-sync/ShardDirectory";
import { getTenantId } from "../config/config";

export interface OverrideData {
  veId: string;
  filePath: string;
  status: "draft" | "live" | "retired";
  text?: string;
  className?: string;
  style?: Record<string, unknown>;
  src?: string;
  href?: string;
  /** SHA-256 of the file content this draft was made from. */
  fileHash?: string;
  tenantId?: string;
}

export interface OverrideMutation {
  text?: string;
  className?: string;
  style?: Record<string, unknown>;
  src?: string;
  href?: string;
}

export class OverrideRegistry {
  private static isInitialized = false;
  private static hasFallbackActivated = false;
  private static localMemoryStore: Record<string, OverrideData> = {};

  private static tenantKey(): string {
    return getTenantId();
  }

  private static storeKey(veId: string): string {
    return `${this.tenantKey()}::${veId}`;
  }

  private static async ensureTable() {
    if (this.isInitialized || this.hasFallbackActivated) return;
    const pool = ShardDirectory.getShardPool("default");
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS visualengine_overrides (
          tenant_id VARCHAR(100) NOT NULL DEFAULT 'default',
          ve_id VARCHAR(255) NOT NULL,
          file_path VARCHAR(255) NOT NULL,
          status VARCHAR(50) NOT NULL,
          text TEXT,
          class_name TEXT,
          style TEXT,
          src TEXT,
          href TEXT,
          file_hash VARCHAR(64),
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          PRIMARY KEY (tenant_id, ve_id)
        );
      `);
      // Older installs have the table without the new columns.
      await pool.query(
        `ALTER TABLE visualengine_overrides ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(100) NOT NULL DEFAULT 'default'`
      );
      await pool.query(
        `ALTER TABLE visualengine_overrides ADD COLUMN IF NOT EXISTS file_hash VARCHAR(64)`
      );
      await pool.query(
        `ALTER TABLE visualengine_overrides ADD COLUMN IF NOT EXISTS src TEXT`
      );
      await pool.query(
        `ALTER TABLE visualengine_overrides ADD COLUMN IF NOT EXISTS href TEXT`
      );
      this.isInitialized = true;
    } catch (err: any) {
      this.hasFallbackActivated = true;
      console.log(
        "[OverrideRegistry] Database is offline or not configured. VisualEngine will store active session overrides in local runtime memory."
      );
    }
  }

  public static async registerOverride(
    veId: string,
    filePath: string,
    mutations: OverrideMutation,
    status: "draft" | "live",
    fileHash?: string
  ): Promise<boolean> {
    const ok = await this.registerOverrides([{ veId, filePath, mutations, status, fileHash }]);
    return ok;
  }

  /**
   * Writes many overrides in one round trip.
   */
  public static async registerOverrides(
    entries: Array<{
      veId: string;
      filePath: string;
      mutations: OverrideMutation;
      status: "draft" | "live";
      fileHash?: string;
    }>
  ): Promise<boolean> {
    if (entries.length === 0) return true;
    await this.ensureTable();

    if (this.hasFallbackActivated) {
      for (const entry of entries) {
        this.localMemoryStore[this.storeKey(entry.veId)] = {
          veId: entry.veId,
          filePath: entry.filePath,
          status: entry.status,
          text: entry.mutations.text || undefined,
          className: entry.mutations.className || undefined,
          style: entry.mutations.style,
          src: entry.mutations.src || undefined,
          href: entry.mutations.href || undefined,
          fileHash: entry.fileHash,
          tenantId: this.tenantKey()
        };
      }
      return true;
    }

    const pool = ShardDirectory.getShardPool("default");
    const values: unknown[] = [];
    const placeholders: string[] = [];
    const tenant = this.tenantKey();

    entries.forEach((entry, index) => {
      const base = index * 9;
      placeholders.push(
        `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9})`
      );
      values.push(
        tenant,
        entry.veId,
        entry.filePath,
        entry.status,
        entry.mutations.text || null,
        entry.mutations.className || null,
        entry.mutations.style ? JSON.stringify(entry.mutations.style) : null,
        entry.mutations.src || null,
        entry.mutations.href || null
      );
    });

    try {
      await pool.query(
        `INSERT INTO visualengine_overrides (tenant_id, ve_id, file_path, status, text, class_name, style, src, href)
         VALUES ${placeholders.join(", ")}
         ON CONFLICT (tenant_id, ve_id) DO UPDATE
         SET file_path = EXCLUDED.file_path,
             status = EXCLUDED.status,
             text = EXCLUDED.text,
             class_name = EXCLUDED.class_name,
             style = EXCLUDED.style,
             src = EXCLUDED.src,
             href = EXCLUDED.href,
             updated_at = NOW()`,
        values
      );
      return true;
    } catch (err: any) {
      console.error("[OverrideRegistry] Failed to save overrides:", err.message);
      return false;
    }
  }

  public static async getOverridesByStatus(
    status: "draft" | "live"
  ): Promise<Record<string, OverrideData>> {
    await this.ensureTable();
    const tenant = this.tenantKey();

    if (this.hasFallbackActivated) {
      const output: Record<string, OverrideData> = {};
      for (const key in this.localMemoryStore) {
        const entry = this.localMemoryStore[key];
        if (entry.status === status && (entry.tenantId || "default") === tenant) {
          output[entry.veId] = entry;
        }
      }
      return output;
    }

    const pool = ShardDirectory.getShardPool("default");
    try {
      const res = await pool.query(
        `SELECT ve_id, file_path, status, text, class_name, style, src, href, file_hash
         FROM visualengine_overrides
         WHERE status = $1 AND tenant_id = $2`,
        [status, tenant]
      );
      const output: Record<string, OverrideData> = {};
      for (const row of res.rows) {
        let styleObj: Record<string, unknown> | undefined;
        if (row.style) {
          try {
            styleObj = JSON.parse(row.style);
          } catch {}
        }
        output[row.ve_id] = {
          veId: row.ve_id,
          filePath: row.file_path,
          status: row.status as any,
          text: row.text || undefined,
          className: row.class_name || undefined,
          style: styleObj,
          src: row.src || undefined,
          href: row.href || undefined,
          fileHash: row.file_hash || undefined,
          tenantId: tenant
        };
      }
      return output;
    } catch (err: any) {
      console.warn(`[OverrideRegistry] Failed to fetch ${status} overrides:`, err.message);
      return {};
    }
  }

  public static async promoteDrafts(): Promise<boolean> {
    await this.ensureTable();
    const tenant = this.tenantKey();

    if (this.hasFallbackActivated) {
      for (const key in this.localMemoryStore) {
        const entry = this.localMemoryStore[key];
        if (entry.status === "draft" && (entry.tenantId || "default") === tenant) {
          entry.status = "live";
        }
      }
      return true;
    }

    const pool = ShardDirectory.getShardPool("default");
    try {
      await pool.query(
        `UPDATE visualengine_overrides SET status = 'live', updated_at = NOW()
         WHERE status = 'draft' AND tenant_id = $1`,
        [tenant]
      );
      return true;
    } catch (err: any) {
      console.error("[OverrideRegistry] Failed to promote draft overrides:", err.message);
      return false;
    }
  }

  public static async retireOverrides(filePaths: string[]): Promise<boolean> {
    if (filePaths.length === 0) return true;
    await this.ensureTable();
    const tenant = this.tenantKey();

    if (this.hasFallbackActivated) {
      for (const key in this.localMemoryStore) {
        const entry = this.localMemoryStore[key];
        if (
          filePaths.includes(entry.filePath) &&
          (entry.tenantId || "default") === tenant
        ) {
          entry.status = "retired";
        }
      }
      return true;
    }

    const pool = ShardDirectory.getShardPool("default");
    try {
      const placeholders = filePaths.map((_, i) => `$${i + 2}`).join(", ");
      await pool.query(
        `UPDATE visualengine_overrides SET status = 'retired', updated_at = NOW()
         WHERE tenant_id = $1 AND file_path IN (${placeholders})`,
        [tenant, ...filePaths]
      );
      return true;
    } catch (err: any) {
      console.error("[OverrideRegistry] Failed to retire overrides:", err.message);
      return false;
    }
  }

  /** Test hook: clears the in-memory store. */
  public static resetForTests(): void {
    this.localMemoryStore = {};
    this.isInitialized = false;
    this.hasFallbackActivated = false;
  }
}
