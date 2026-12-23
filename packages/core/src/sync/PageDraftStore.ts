import { ShardDirectory } from "../db-sync/ShardDirectory";
import { getSecret, getTenantId } from "../config/config";
import type { DraftComment, DraftLock } from "@visualengine/types";

export interface PageDraftState {
  db?: Record<string, Record<string, string | number | boolean | null>>;
  offsets?: Record<string, { x: number; y: number }>;
  styles?: Record<string, Record<string, boolean | number | string>>;
  /** Inline style values from before the first edit, so Discard can restore them. */
  styleOrigins?: Record<string, Record<string, string>>;
  /** Name of the editor who saved this draft. */
  author?: string;
  /** Element and path locks. */
  locks?: Record<string, DraftLock>;
  /** Draft comments for the publish note. */
  comments?: DraftComment[];
  /** Code edits waiting for Publish. */
  overrides?: Record<string, Record<string, any>>;
}

export interface SavedPageDraft {
  state: PageDraftState;
  updatedAt: string;
}

export interface PageDraftSaveResult {
  ok: boolean;
  persisted: boolean;
  error?: string;
}

const MAX_PAGE_LENGTH = 300;
const MAX_DRAFT_BYTES = 200_000;
const MAX_KEYS = 500;
const PAGE_PATTERN = /^\/[A-Za-z0-9\-._~/%]*$/;
const BAD_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const STYLE_KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9]*$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * A page path only. No query string, no host, no parent segments.
 */
export function sanitizePageKey(page: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof page !== "string") return { ok: false, error: "Page must be a string" };
  if (page.length === 0 || page.length > MAX_PAGE_LENGTH) {
    return { ok: false, error: "Page path must be 1 to 300 characters" };
  }
  if (!PAGE_PATTERN.test(page)) {
    return { ok: false, error: "Page path contains unsupported characters" };
  }
  if (page.includes("//") || page.split("/").some((part) => part === ".." || part === ".")) {
    return { ok: false, error: "Page path is not safe" };
  }
  const clean = page.length > 1 ? page.replace(/\/+$/, "") || "/" : "/";
  return { ok: true, value: clean };
}

function sanitizeDb(value: unknown): Record<string, Record<string, string | number | boolean | null>> | null {
  if (!isPlainObject(value)) return null;
  const tables = Object.entries(value);
  if (tables.length > 50) return null;
  const output: Record<string, Record<string, string | number | boolean | null>> = {};
  for (const [table, row] of tables) {
    if (BAD_KEYS.has(table) || table.length > 100 || !isPlainObject(row)) return null;
    const fields = Object.entries(row);
    if (fields.length > 100) return null;
    const cleanRow: Record<string, string | number | boolean | null> = {};
    for (const [field, fieldValue] of fields) {
      if (BAD_KEYS.has(field) || field.length > 100) return null;
      if (
        fieldValue === null ||
        typeof fieldValue === "boolean" ||
        (typeof fieldValue === "number" && Number.isFinite(fieldValue)) ||
        (typeof fieldValue === "string" && fieldValue.length <= 2000 && !CONTROL_CHARS.test(fieldValue))
      ) {
        cleanRow[field] = fieldValue;
      } else {
        return null;
      }
    }
    output[table] = cleanRow;
  }
  return output;
}

function sanitizeOffsets(value: unknown): Record<string, { x: number; y: number }> | null {
  if (!isPlainObject(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > MAX_KEYS) return null;
  const output: Record<string, { x: number; y: number }> = {};
  for (const [key, offset] of entries) {
    if (BAD_KEYS.has(key) || key.length > 500 || !isPlainObject(offset)) return null;
    const x = offset.x;
    const y = offset.y;
    const okNumber = (n: unknown): n is number =>
      typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 100000;
    if (!okNumber(x) || !okNumber(y)) return null;
    output[key] = { x, y };
  }
  return output;
}

function sanitizeDraftAuthor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  if (name.length > 80 || CONTROL_CHARS.test(name)) return null;
  return name;
}

function sanitizeLocks(value: unknown): Record<string, DraftLock> | null {
  if (!isPlainObject(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > MAX_KEYS) return null;
  const output: Record<string, DraftLock> = {};
  for (const [key, entry] of entries) {
    if (BAD_KEYS.has(key) || key.length > 500 || !isPlainObject(entry)) return null;
    if (entry.locked !== true) return null;
    const veId = entry.veId;
    if (typeof veId !== "string" || veId.length === 0 || veId.length > 500 || CONTROL_CHARS.test(veId)) {
      return null;
    }
    const clean: DraftLock = { locked: true, veId };
    if (entry.filePath !== undefined) {
      if (
        typeof entry.filePath !== "string" ||
        entry.filePath.length > 500 ||
        CONTROL_CHARS.test(entry.filePath)
      ) {
        return null;
      }
      clean.filePath = entry.filePath;
    }
    for (const field of ["dbTable", "dbColumn"] as const) {
      const item = entry[field];
      if (item !== undefined) {
        if (typeof item !== "string" || item.length > 100 || CONTROL_CHARS.test(item)) return null;
        clean[field] = item;
      }
    }
    if (entry.scope !== undefined) {
      if (entry.scope !== "id" && entry.scope !== "path") return null;
      clean.scope = entry.scope;
    }
    if (entry.label !== undefined) {
      if (typeof entry.label !== "string" || entry.label.length > 200 || CONTROL_CHARS.test(entry.label)) {
        return null;
      }
      clean.label = entry.label;
    }
    if (entry.lockedBy !== undefined) {
      const by = sanitizeDraftAuthor(entry.lockedBy);
      if (by === null) return null;
      clean.lockedBy = by;
    }
    if (entry.lockedAt !== undefined) {
      if (typeof entry.lockedAt !== "number" || !Number.isFinite(entry.lockedAt)) return null;
      clean.lockedAt = entry.lockedAt;
    }
    output[key] = clean;
  }
  return output;
}

function sanitizeComments(value: unknown): DraftComment[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length > 100) return null;
  const output: DraftComment[] = [];
  for (const item of value) {
    if (!isPlainObject(item)) return null;
    const id = item.id;
    const veId = item.veId;
    const text = item.text;
    if (typeof id !== "string" || id.length === 0 || id.length > 100 || CONTROL_CHARS.test(id)) return null;
    if (typeof veId !== "string" || veId.length === 0 || veId.length > 500 || CONTROL_CHARS.test(veId)) {
      return null;
    }
    if (typeof text !== "string") return null;
    const trimmed = text.trim();
    if (trimmed.length === 0 || trimmed.length > 300 || CONTROL_CHARS.test(trimmed)) return null;
    const clean: DraftComment = { id, veId, text: trimmed };
    if (item.element !== undefined) {
      if (typeof item.element !== "string" || item.element.length > 200 || CONTROL_CHARS.test(item.element)) {
        return null;
      }
      clean.element = item.element;
    }
    if (item.author !== undefined) {
      const author = sanitizeDraftAuthor(item.author);
      if (author === null) return null;
      clean.author = author;
    }
    if (item.createdAt !== undefined) {
      if (typeof item.createdAt !== "number" || !Number.isFinite(item.createdAt)) return null;
      clean.createdAt = item.createdAt;
    }
    output.push(clean);
  }
  return output;
}

function sanitizeStyleOrigins(value: unknown): Record<string, Record<string, string>> | null {
  if (!isPlainObject(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > MAX_KEYS) return null;
  const output: Record<string, Record<string, string>> = {};
  for (const [veId, origins] of entries) {
    if (BAD_KEYS.has(veId) || veId.length > 500 || !isPlainObject(origins)) return null;
    const fields = Object.entries(origins);
    if (fields.length > 10) return null;
    const cleanOrigins: Record<string, string> = {};
    for (const [key, value] of fields) {
      if (!STYLE_KEY_PATTERN.test(key)) return null;
      if (typeof value !== "string" || value.length > 200 || CONTROL_CHARS.test(value)) return null;
      cleanOrigins[key] = value;
    }
    output[veId] = cleanOrigins;
  }
  return output;
}

function sanitizeOverrides(value: unknown): Record<string, Record<string, any>> | null {
  if (!isPlainObject(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > MAX_KEYS) return null;
  const output: Record<string, Record<string, any>> = {};
  const allowed = new Set([
    "veId",
    "filePath",
    "status",
    "text",
    "oldText",
    "className",
    "style",
    "src",
    "href"
  ]);
  const safeString = (item: unknown, max: number): item is string =>
    typeof item === "string" &&
    item.length <= max &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(item);
  for (const [veId, entry] of entries) {
    if (BAD_KEYS.has(veId) || veId.length > 500 || !isPlainObject(entry)) return null;
    const clean: Record<string, any> = {};
    for (const [key, fieldValue] of Object.entries(entry)) {
      if (BAD_KEYS.has(key) || !allowed.has(key)) return null;
      if (key === "style") {
        if (!isPlainObject(fieldValue)) return null;
        const styleEntries = Object.entries(fieldValue);
        if (styleEntries.length > 30) return null;
        const cleanStyle: Record<string, string | number | boolean | null> = {};
        for (const [styleKey, styleValue] of styleEntries) {
          if (!/^[a-zA-Z][a-zA-Z0-9-]*$/.test(styleKey)) return null;
          if (styleValue === null) {
            cleanStyle[styleKey] = null;
          } else if (typeof styleValue === "boolean") {
            cleanStyle[styleKey] = styleValue;
          } else if (typeof styleValue === "number" && Number.isFinite(styleValue)) {
            cleanStyle[styleKey] = styleValue;
          } else if (safeString(styleValue, 200)) {
            cleanStyle[styleKey] = styleValue;
          } else {
            return null;
          }
        }
        clean.style = cleanStyle;
      } else {
        const limit = key === "text" || key === "oldText" ? 4000 : 1000;
        if (!safeString(fieldValue, limit)) return null;
        clean[key] = fieldValue;
      }
    }
    output[veId] = clean;
  }
  return output;
}

function sanitizeStyles(value: unknown): Record<string, Record<string, boolean | number | string>> | null {
  if (!isPlainObject(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > MAX_KEYS) return null;
  const output: Record<string, Record<string, boolean | number | string>> = {};
  for (const [veId, style] of entries) {
    if (BAD_KEYS.has(veId) || veId.length > 500 || !isPlainObject(style)) return null;
    const fields = Object.entries(style);
    if (fields.length > 10) return null;
    const cleanStyle: Record<string, boolean | number | string> = {};
    for (const [key, styleValue] of fields) {
      if (!STYLE_KEY_PATTERN.test(key)) return null;
      if (typeof styleValue === "boolean") {
        cleanStyle[key] = styleValue;
      } else if (typeof styleValue === "number" && Number.isFinite(styleValue)) {
        cleanStyle[key] = styleValue;
      } else if (
        typeof styleValue === "string" &&
        styleValue.length <= 100 &&
        !CONTROL_CHARS.test(styleValue)
      ) {
        cleanStyle[key] = styleValue;
      } else {
        return null;
      }
    }
    output[veId] = cleanStyle;
  }
  return output;
}

/**
 * Checks and cleans a draft state from the browser.
 */
export function sanitizePageDraftState(
  draft: unknown
): { ok: true; value: PageDraftState } | { ok: false; error: string } {
  if (!isPlainObject(draft)) return { ok: false, error: "Draft must be an object" };
  const allowedFields = new Set([
    "db",
    "offsets",
    "styles",
    "styleOrigins",
    "author",
    "locks",
    "comments",
    "overrides"
  ]);
  for (const key of Object.keys(draft)) {
    if (!allowedFields.has(key)) {
      return { ok: false, error: `Unsupported draft field "${key}"` };
    }
  }
  let size = 0;
  try {
    size = JSON.stringify(draft).length;
  } catch {
    return { ok: false, error: "Draft is not valid JSON" };
  }
  if (size > MAX_DRAFT_BYTES) return { ok: false, error: "Draft is too large" };

  const clean: PageDraftState = {};
  if (draft.db !== undefined) {
    const db = sanitizeDb(draft.db);
    if (!db) return { ok: false, error: "Draft database values are invalid" };
    clean.db = db;
  }
  if (draft.offsets !== undefined) {
    const offsets = sanitizeOffsets(draft.offsets);
    if (!offsets) return { ok: false, error: "Draft layout offsets are invalid" };
    clean.offsets = offsets;
  }
  if (draft.styles !== undefined) {
    const styles = sanitizeStyles(draft.styles);
    if (!styles) return { ok: false, error: "Draft styles are invalid" };
    clean.styles = styles;
  }
  if (draft.styleOrigins !== undefined) {
    const origins = sanitizeStyleOrigins(draft.styleOrigins);
    if (!origins) return { ok: false, error: "Draft style origins are invalid" };
    clean.styleOrigins = origins;
  }
  if (draft.author !== undefined) {
    const author = sanitizeDraftAuthor(draft.author);
    if (author === null) return { ok: false, error: "Draft author name is invalid" };
    clean.author = author;
  }
  if (draft.locks !== undefined) {
    const locks = sanitizeLocks(draft.locks);
    if (!locks) return { ok: false, error: "Draft locks are invalid" };
    clean.locks = locks;
  }
  if (draft.comments !== undefined) {
    const comments = sanitizeComments(draft.comments);
    if (!comments) return { ok: false, error: "Draft comments are invalid" };
    clean.comments = comments;
  }
  if (draft.overrides !== undefined) {
    const overrides = sanitizeOverrides(draft.overrides);
    if (!overrides) return { ok: false, error: "Draft code overrides are invalid" };
    clean.overrides = overrides;
  }
  return { ok: true, value: clean };
}

function hasDatabaseUrl(): boolean {
  return Boolean(getSecret("DATABASE_URL") || getSecret("VISUALENGINE_DATABASE_URL"));
}

/**
 * Stores one draft per tenant and page.
 * Uses Postgres when it is reachable. Otherwise it keeps the draft in memory
 * for this process and replies persisted: false, so the browser can keep a copy.
 */
export class PageDraftStore {
  private static isInitialized = false;
  private static hasFallbackActivated = false;
  private static memoryStore: Record<string, SavedPageDraft> = {};

  private static storeKey(page: string): string {
    return `${getTenantId()}::${page}`;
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
        CREATE TABLE IF NOT EXISTS visualengine_page_drafts (
          tenant_id VARCHAR(100) NOT NULL,
          page VARCHAR(300) NOT NULL,
          state JSONB NOT NULL,
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          PRIMARY KEY (tenant_id, page)
        );
      `);
      this.isInitialized = true;
    } catch (err: any) {
      this.hasFallbackActivated = true;
      console.warn(
        "[PageDraftStore] Database is offline or not configured. Drafts stay in memory for this session."
      );
    }
  }

  public static async getDraft(page: string): Promise<SavedPageDraft | null> {
    await this.ensureTable();
    const tenant = getTenantId();
    const key = this.storeKey(page);

    if (this.hasFallbackActivated) {
      return this.memoryStore[key] || null;
    }

    const pool = ShardDirectory.getShardPool("default");
    try {
      const res = await pool.query(
        "SELECT state, updated_at FROM visualengine_page_drafts WHERE tenant_id = $1 AND page = $2",
        [tenant, page]
      );
      if (!res.rows || res.rows.length === 0) return null;
      const row = res.rows[0];
      const parsed = typeof row.state === "string" ? JSON.parse(row.state) : row.state;
      const checked = sanitizePageDraftState(parsed);
      if (!checked.ok) return null;
      return {
        state: checked.value,
        updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString()
      };
    } catch (err: any) {
      console.warn("[PageDraftStore] Could not read the saved draft:", err.message);
      return null;
    }
  }

  public static async saveDraft(page: string, state: PageDraftState): Promise<PageDraftSaveResult> {
    await this.ensureTable();
    const tenant = getTenantId();
    const key = this.storeKey(page);
    const updatedAt = new Date().toISOString();

    if (this.hasFallbackActivated) {
      this.memoryStore[key] = { state, updatedAt };
      return { ok: true, persisted: false };
    }

    const pool = ShardDirectory.getShardPool("default");
    try {
      await pool.query(
        `INSERT INTO visualengine_page_drafts (tenant_id, page, state, updated_at)
         VALUES ($1, $2, $3::jsonb, NOW())
         ON CONFLICT (tenant_id, page) DO UPDATE
         SET state = EXCLUDED.state, updated_at = NOW()`,
        [tenant, page, JSON.stringify(state)]
      );
      return { ok: true, persisted: true };
    } catch (err: any) {
      console.error("[PageDraftStore] Failed to save draft:", err.message);
      this.memoryStore[key] = { state, updatedAt };
      return { ok: true, persisted: false };
    }
  }

  public static async deleteDraft(page: string): Promise<PageDraftSaveResult> {
    await this.ensureTable();
    const tenant = getTenantId();
    const key = this.storeKey(page);
    delete this.memoryStore[key];

    if (this.hasFallbackActivated) {
      return { ok: true, persisted: false };
    }

    const pool = ShardDirectory.getShardPool("default");
    try {
      await pool.query(
        "DELETE FROM visualengine_page_drafts WHERE tenant_id = $1 AND page = $2",
        [tenant, page]
      );
      return { ok: true, persisted: true };
    } catch (err: any) {
      console.error("[PageDraftStore] Failed to delete draft:", err.message);
      return { ok: true, persisted: false };
    }
  }

  /** Test hook: clears the in-memory store and forces memory mode. */
  public static resetForTests(forceMemory = true): void {
    this.memoryStore = {};
    this.isInitialized = false;
    this.hasFallbackActivated = forceMemory;
  }
}
