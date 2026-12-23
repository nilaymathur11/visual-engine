import type { PageDraftState } from "../sync/PageDraftStore";

type LockRecord = NonNullable<PageDraftState["locks"]>[string];
type StoredState = PageDraftState | undefined;

function lockEntries(locks: Record<string, LockRecord> | undefined): Array<[string, LockRecord]> {
  if (!locks || typeof locks !== "object") return [];
  return Object.entries(locks).filter(([, lock]) => !!lock);
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function isLockedId(entries: Array<[string, LockRecord]>, id: string): LockRecord | null {
  for (const [key, lock] of entries) {
    if (key === id || lock.veId === id) return lock;
  }
  return null;
}

function isLockedPath(entries: Array<[string, LockRecord]>, filePath: string): LockRecord | null {
  for (const [, lock] of entries) {
    if (lock.scope === "path" && lock.filePath && lock.filePath === filePath) return lock;
  }
  return null;
}

function findDbLock(
  entries: Array<[string, LockRecord]>,
  table: string,
  column: string
): LockRecord | null {
  for (const [, lock] of entries) {
    if (lock.dbTable === table && lock.dbColumn === column) return lock;
  }
  return null;
}

/**
 * Refuses a save that changes a locked database value, layout offset, style
 * or mutation. Unchanged values pass so locking one element does not block
 * saving the rest of the draft.
 */
export function findSaveLockConflict(
  locks: Record<string, LockRecord> | undefined,
  stored: StoredState,
  payload: Record<string, any>
): string | null {
  const entries = lockEntries(locks);
  if (entries.length === 0) return null;

  const checkDbValue = (table: string, column: string, value: unknown): string | null => {
    const lock = findDbLock(entries, table, column);
    if (!lock) return null;
    const storedValue = stored?.db?.[table]?.[column];
    if (storedValue !== undefined && sameValue(storedValue, value)) return null;
    return `Save refused: ${table}.${column} is locked.`;
  };

  if (payload.db && typeof payload.db === "object" && !Array.isArray(payload.db)) {
    for (const [table, row] of Object.entries(payload.db as Record<string, unknown>)) {
      if (!row || typeof row !== "object" || Array.isArray(row)) continue;
      for (const [column, value] of Object.entries(row as Record<string, unknown>)) {
        const conflict = checkDbValue(table, column, value);
        if (conflict) return conflict;
      }
    }
  }

  if (Array.isArray(payload.mutations)) {
    for (const mutation of payload.mutations) {
      if (!mutation || typeof mutation !== "object") continue;
      const { table, column, value } = mutation as Record<string, unknown>;
      if (typeof table !== "string" || typeof column !== "string") continue;
      const conflict = checkDbValue(table, column, value);
      if (conflict) return conflict;
    }
  }

  for (const kind of ["offsets", "styles"] as const) {
    const value = payload[kind];
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    for (const [id, entry] of Object.entries(value as Record<string, unknown>)) {
      const lock = isLockedId(entries, id);
      if (!lock) continue;
      const storedEntry = stored?.[kind]?.[id];
      if (storedEntry !== undefined && sameValue(storedEntry, entry)) continue;
      return `Save refused: ${kind} for locked element ${lock.label || lock.veId} cannot change.`;
    }
  }

  if (payload.overrides && typeof payload.overrides === "object" && !Array.isArray(payload.overrides)) {
    for (const [key, entry] of Object.entries(payload.overrides as Record<string, unknown>)) {
      const veId = entry && typeof entry === "object" ? (entry as any).veId || key : key;
      const lock = isLockedId(entries, String(veId));
      if (lock) return `Save refused: element ${lock.label || lock.veId} is locked.`;
    }
  }

  return null;
}

/**
 * Refuses a publish that carries a change for a locked element id, a locked
 * database column, or a path locked as a section. The server reads the locks
 * from the stored page draft, not from the request body.
 */
export function findPublishLockConflict(
  locks: Record<string, LockRecord> | undefined,
  payload: Record<string, any>
): string | null {
  const entries = lockEntries(locks);
  if (entries.length === 0) return null;

  const checkOverrides = () => {
    if (!payload.overrides || typeof payload.overrides !== "object" || Array.isArray(payload.overrides)) {
      return null;
    }
    for (const [key, value] of Object.entries(payload.overrides as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue;
      const entry = value as Record<string, any>;
      const veId = String(entry.veId || key);
      const filePath = typeof entry.filePath === "string" ? entry.filePath : "";
      const lock = isLockedId(entries, veId) || (filePath ? isLockedPath(entries, filePath) : null);
      if (lock) {
        return `Publish refused: ${lock.label || lock.veId} is locked. Unlock it first.`;
      }
    }
    return null;
  };

  const overrideConflict = checkOverrides();
  if (overrideConflict) return overrideConflict;

  for (const kind of ["offsets", "styles"] as const) {
    const value = payload[kind];
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    for (const id of Object.keys(value as Record<string, unknown>)) {
      const lock = isLockedId(entries, id);
      if (lock) {
        return `Publish refused: ${lock.label || lock.veId} is locked. Unlock it first.`;
      }
    }
  }

  if (payload.db && typeof payload.db === "object" && !Array.isArray(payload.db)) {
    for (const [table, row] of Object.entries(payload.db as Record<string, unknown>)) {
      if (!row || typeof row !== "object" || Array.isArray(row)) continue;
      for (const column of Object.keys(row as Record<string, unknown>)) {
        const lock = findDbLock(entries, table, column);
        if (lock) {
          return `Publish refused: ${table}.${column} is locked. Unlock it first.`;
        }
      }
    }
  }

  return null;
}
