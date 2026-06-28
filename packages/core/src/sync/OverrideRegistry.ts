import { ShardDirectory } from "../db-sync/ShardDirectory";

export interface OverrideData {
  veId: string;
  filePath: string;
  status: "draft" | "live" | "retired";
  text?: string;
  className?: string;
  style?: Record<string, unknown>;
}

export class OverrideRegistry {
  private static isInitialized = false;
  private static hasFallbackActivated = false;
  private static localMemoryStore: Record<string, OverrideData> = {};

  private static async ensureTable() {
    if (this.isInitialized || this.hasFallbackActivated) return;
    const pool = ShardDirectory.getShardPool("default");
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS visualengine_overrides (
          ve_id VARCHAR(255) PRIMARY KEY,
          file_path VARCHAR(255) NOT NULL,
          status VARCHAR(50) NOT NULL,
          text TEXT,
          class_name TEXT,
          style TEXT
        );
      `);
      this.isInitialized = true;
    } catch (err: any) {
      this.hasFallbackActivated = true;
      console.log("[OverrideRegistry] Database is offline or not configured. VisualEngine will store active session overrides in local runtime memory.");
    }
  }

  public static async registerOverride(
    veId: string,
    filePath: string,
    mutations: { text?: string; className?: string; style?: Record<string, unknown> },
    status: "draft" | "live"
  ): Promise<boolean> {
    await this.ensureTable();
    if (this.hasFallbackActivated) {
      this.localMemoryStore[veId] = {
        veId,
        filePath,
        status,
        text: mutations.text || undefined,
        className: mutations.className || undefined,
        style: mutations.style
      };
      return true;
    }
    const pool = ShardDirectory.getShardPool("default");
    const styleStr = mutations.style ? JSON.stringify(mutations.style) : null;
    try {
      await pool.query(
        `INSERT INTO visualengine_overrides (ve_id, file_path, status, text, class_name, style)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (ve_id) DO UPDATE
         SET status = $3, text = $4, class_name = $5, style = $6`,
        [veId, filePath, status, mutations.text || null, mutations.className || null, styleStr]
      );
      return true;
    } catch (err: any) {
      console.error("[OverrideRegistry] Failed to save override:", err.message);
      return false;
    }
  }

  public static async getOverridesByStatus(status: "draft" | "live"): Promise<Record<string, OverrideData>> {
    await this.ensureTable();
    if (this.hasFallbackActivated) {
      const output: Record<string, OverrideData> = {};
      for (const key in this.localMemoryStore) {
        if (this.localMemoryStore[key].status === status) {
          output[key] = this.localMemoryStore[key];
        }
      }
      return output;
    }
    const pool = ShardDirectory.getShardPool("default");
    try {
      const res = await pool.query(
        "SELECT ve_id, file_path, status, text, class_name, style FROM visualengine_overrides WHERE status = $1",
        [status]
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
          style: styleObj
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
    if (this.hasFallbackActivated) {
      for (const key in this.localMemoryStore) {
        if (this.localMemoryStore[key].status === "draft") {
          this.localMemoryStore[key].status = "live";
        }
      }
      return true;
    }
    const pool = ShardDirectory.getShardPool("default");
    try {
      await pool.query("UPDATE visualengine_overrides SET status = 'live' WHERE status = 'draft'");
      return true;
    } catch (err: any) {
      console.error("[OverrideRegistry] Failed to promote draft overrides:", err.message);
      return false;
    }
  }

  public static async retireOverrides(filePaths: string[]): Promise<boolean> {
    if (filePaths.length === 0) return true;
    await this.ensureTable();
    if (this.hasFallbackActivated) {
      for (const key in this.localMemoryStore) {
        if (filePaths.includes(this.localMemoryStore[key].filePath)) {
          this.localMemoryStore[key].status = "retired";
        }
      }
      return true;
    }
    const pool = ShardDirectory.getShardPool("default");
    try {
      const placeholders = filePaths.map((_, i) => `$${i + 1}`).join(", ");
      await pool.query(
        `UPDATE visualengine_overrides SET status = 'retired' WHERE file_path IN (${placeholders})`,
        filePaths
      );
      return true;
    } catch (err: any) {
      console.error("[OverrideRegistry] Failed to retire overrides:", err.message);
      return false;
    }
  }
}
