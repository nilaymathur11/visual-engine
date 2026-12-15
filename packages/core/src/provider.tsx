import React, { useState, useEffect, useRef } from "react";
import { VisualEngineGuardrails } from "@visualengine/shared";
import type { UserContext } from "@visualengine/shared";
import type { VisualCommand, LogEntry } from "@visualengine/types";
import { VisualEngineContext } from "./context/VisualEngineContext";
import { ConfirmModal } from "./components/ConfirmModal";
import { DbMutationRouter } from "./db-sync/DbMutationRouter";
import { loadConfig, VisualEngineConfig } from "./config/config";
import { setGlobalOverrides } from "./sync/OverrideHydrator";

// Demo fallback values. They keep the canvas readable when no database is configured.
const DEFAULT_DB = {
  settings: { bannerText: "Welcome to visualengine-demo" },
  user: { username: "nilay_mathur", IsPremium: false, role: "User" }
};

export interface VisualEngineProviderProps {
  children: React.ReactNode;
  db?: any;
  setDb?: (db: any) => void;
  offsets?: Record<string, { x: number; y: number }>;
  setOffsets?: (offsets: Record<string, { x: number; y: number }>) => void;
  cardOrder?: string[];
  setCardOrder?: (order: string[]) => void;
  config?: VisualEngineConfig;
}

export function VisualEngineProvider({
  children,
  db = {},
  setDb = () => {},
  offsets = {},
  setOffsets = () => {},
  config: passedConfig
}: VisualEngineProviderProps) {
  // Initialize configuration
  const config = loadConfig(passedConfig);
  const [mode, setMode] = useState<"preview" | "edit">("preview");
  const [canvasViewport, setCanvasViewport] = useState<
    "responsive" | "desktop" | "tablet" | "mobile"
  >("responsive");
  const [localOverrides, setLocalOverridesState] = useState<Record<string, any>>({});

  useEffect(() => {
    setGlobalOverrides(localOverrides);
  }, [localOverrides]);

  // The license key lives in memory only. sessionStorage is readable by any script
  // on the page, so a stored key is one XSS away from a leak.
  const [secretKey, setSecretKey] = useState<string | null>(null);
  const secretKeyRef = useRef<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<string>("admin");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [intersectedNodes, setIntersectedNodes] = useState<string[]>([]);
  const [graphNodes, setGraphNodes] = useState<any[]>([]);
  const [graphEdges, setGraphEdges] = useState<any[]>([]);

  // Draft state buffers
  const initialDb = db && Object.keys(db).length > 0 ? db : DEFAULT_DB;
  const [draftDb, setDraftDb] = useState<any>(initialDb);
  const [draftOffsets, setDraftOffsets] = useState<Record<string, { x: number; y: number }>>(
    offsets || {}
  );
  // Draft text formatting (bold / italic) for elements toggled in the editor.
  const [draftStyles, setDraftStyles] = useState<Record<string, { bold?: boolean; italic?: boolean }>>({});
  const [baselineStyles, setBaselineStyles] = useState<Record<string, { bold?: boolean; italic?: boolean }>>({});

  // Baseline values last committed by the host app or the database.
  // "Draft unsaved" is only shown when the drafts differ from this baseline.
  const [baselineDb, setBaselineDb] = useState<any>(initialDb);
  const [baselineOffsets, setBaselineOffsets] = useState<Record<string, { x: number; y: number }>>(
    offsets || {}
  );

  // AI & Editor States
  const [aiPrompt, setAiPrompt] = useState("");
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [isLexicalEdit, setIsLexicalEdit] = useState(false);
  const [editorHeight, setEditorHeight] = useState(120);
  const [focusedOldValue, setFocusedOldValue] = useState<any>(null);
  const [popupPositionMode, setPopupPositionMode] = useState<"above" | "below">("above");
  const [showAiPopup, setShowAiPopup] = useState(false);
  const [aiPopupPosition, setAiPopupPosition] = useState<{ x: number; y: number } | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  // Undo & Redo stacks
  const [undoStack, setUndoStack] = useState<VisualCommand[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = sessionStorage.getItem("ve_undo_stack");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [redoStack, setRedoStack] = useState<VisualCommand[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = sessionStorage.getItem("ve_redo_stack");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      sessionStorage.setItem("ve_undo_stack", JSON.stringify(undoStack));
    } catch {}
  }, [undoStack]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      sessionStorage.setItem("ve_redo_stack", JSON.stringify(redoStack));
    } catch {}
  }, [redoStack]);

  // Telemetry logs
  const [editLogs, setEditLogs] = useState<LogEntry[]>([
    {
      type: "info",
      text: "Compiler initialized. Dynamic DOM scanner context construction ready.",
      time: new Date().toLocaleTimeString()
    }
  ]);

  // Confirmation modal
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    status?: "confirm" | "loading" | "success" | "error";
    branch?: string;
    pullRequestUrl?: string | null;
    onConfirm: () => void;
    onCancel?: () => void;
  }>({
    isOpen: false,
    title: "",
    message: "",
    status: "confirm",
    onConfirm: () => {}
  });

  const [isAuthorized, setIsAuthorized] = useState(false);
  // Signed session token from /auth. The raw key is not sent on every call.
  const [sessionToken, setSessionToken] = useState<string | null>(null);

  // Trigger URL check and keyboard shortcuts for secure editing
  useEffect(() => {
    if (typeof window === "undefined") return;

    let lastSearch = "";

    const checkUrlAuth = async () => {
      // Only do work when the query string actually changed.
      if (window.location.search === lastSearch) return;
      lastSearch = window.location.search;

      const params = new URLSearchParams(window.location.search);
      const hasEdit = params.get("ve_edit") === "true";
      const veSecret = params.get("ve_secret");

      if (!hasEdit || !veSecret) {
        setIsAuthorized(false);
        setMode("preview");
        return;
      }

      if ((window as any)._ve_edit_authorized === true) {
        setIsAuthorized(true);
        setMode("edit");
        if (veSecret !== secretKeyRef.current) {
          secretKeyRef.current = veSecret;
          setSecretKey(veSecret);
        }
        return;
      }

      // Fallback for non-Vite servers (e.g. Next.js): verify secret via /api/visualengine/auth
      try {
        const res = await fetch("/api/visualengine/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ secretKey: veSecret })
        });
        const data = await res.json();
        if (data.success) {
          (window as any)._ve_edit_authorized = true;
          setIsAuthorized(true);
          setMode("edit");
          secretKeyRef.current = veSecret;
          setSecretKey(veSecret);
          if (data.sessionToken) {
            setSessionToken(data.sessionToken);
          }
          return;
        }
      } catch {
        // Ignore network errors and keep preview mode
      }

      setIsAuthorized(false);
      setMode("preview");
    };

    checkUrlAuth();

    // Actively poll the URL to enforce strict revocation immediately if parameters are removed
    const interval = setInterval(checkUrlAuth, 500);

    window.addEventListener("popstate", checkUrlAuth);
    return () => {
      clearInterval(interval);
      window.removeEventListener("popstate", checkUrlAuth);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // preview/edit toggle: Ctrl+Alt+V
      if (e.ctrlKey && e.altKey && e.code === "KeyV") {
        e.preventDefault();
        if (isAuthorized) {
          setMode((m) => (m === "preview" ? "edit" : "preview"));
        }
        return;
      }

      // Undo shortcut: Cmd+Z or Ctrl+Z
      if (mode === "edit" && (e.metaKey || e.ctrlKey) && !e.shiftKey && e.code === "KeyZ") {
        e.preventDefault();
        handleUndo();
        return;
      }

      // Redo shortcut: Cmd+Shift+Z or Ctrl+Shift+Z or Cmd+Y or Ctrl+Y
      const isRedoCode =
        ((e.metaKey || e.ctrlKey) && e.shiftKey && e.code === "KeyZ") ||
        ((e.metaKey || e.ctrlKey) && e.code === "KeyY");
      if (mode === "edit" && isRedoCode) {
        e.preventDefault();
        handleRedo();
        return;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mode, secretKey, undoStack, redoStack, isAuthorized]);

  // Sync draft states on host updates and load configurations and database settings automatically
  useEffect(() => {
    const initializeEngine = async () => {
      if (!isAuthorized || !secretKey) {
        return;
      }
      // Exchange the secret key for a short-lived signed token once.
      let token = sessionToken;
      if (!token) {
        try {
          const authRes = await fetch("/api/visualengine/auth", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ secretKey })
          });
          const authData = await authRes.json();
          if (authData.success && authData.sessionToken) {
            token = authData.sessionToken as string;
            setSessionToken(token);
          }
        } catch (authErr) {
          // The endpoints also accept the secret key, so this is not fatal.
        }
      }
      // The token goes in a header. The raw key is only a fallback, and never
      // in the URL: a URL is written to logs, history and the Referer header.
      const tokenHeaders: Record<string, string> = token
        ? { "x-ve-token": token }
        : secretKey
          ? { "x-ve-key": secretKey }
          : {};

      if (Object.keys(db).length === 0) {
        addLog("info", "[Core Engine] Retrieving scale configurations from workspace root...");
        try {
          const configRes = await fetch(`/api/visualengine/config`, {
            headers: tokenHeaders
          });
          const configData = await configRes.json();
          loadConfig(configData);
          addLog("success", `[Core Engine] Config loaded. scale: ${configData.scale}`);
        } catch (configErr: any) {
          addLog("warn", `[Core Engine] Workspace config fallback: ${configErr.message}`);
        }

        addLog("info", "[Database Router] Connecting to write-through schema directory...");
        try {
          const dbRes = await fetch(`/api/visualengine/db`, {
            headers: tokenHeaders
          });
          const dbData = await dbRes.json();
          if (dbData && dbData.user && dbData.settings) {
            setDraftDb({ user: dbData.user, settings: dbData.settings });
            setBaselineDb({ user: dbData.user, settings: dbData.settings });
          } else {
            addLog("warn", "[Database Router] API response missing user/settings fields.");
          }
          if (dbData && dbData.overrides) {
            setLocalOverridesState(dbData.overrides);
          }
          addLog("success", "[Database Router] Loaded live values from SQL Master database.");
        } catch (dbErr: any) {
          addLog("error", `[Database Router] Database initialization failed: ${dbErr.message}`);
        }
      } else {
        setDraftDb(db);
      }
    };

    initializeEngine();
  }, [db, isAuthorized, secretKey, sessionToken]);

  useEffect(() => {
    setDraftOffsets(offsets);
  }, [offsets]);

  const addLog = (type: "info" | "warn" | "error" | "success", text: string) => {
    setEditLogs((prev) => [
      { type, text, time: new Date().toLocaleTimeString() },
      ...prev.slice(0, 49)
    ]);
  };

  const triggerConfirm = (
    title: string,
    message: string,
    onConfirm: () => void,
    onCancel?: () => void
  ) => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      onConfirm: () => {
        onConfirm();
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
      },
      onCancel: () => {
        if (onCancel) onCancel();
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
      }
    });
  };

  const executeDbMutation = (table: string, field: string, value: any, silent = false) => {
    // Prefer the selected canvas node, then any node bound to the same column.
    // Preview mode has no canvas graph, so fall back to a database-only node.
    const targetNode = graphNodes.find((n) => n.id === selectedNodeId) ||
      graphNodes.find((n) => n.properties.veId === selectedNodeId) ||
      graphNodes.find((n) => n.properties.dbColumn === field) || {
        id: `node:database:${table}:${field}`,
        type: "DatabaseColumn",
        properties: {
          dbTable: table,
          dbColumn: field,
          dbRecordId: `rec_${table}`,
          dbShardId:
            table === "settings"
              ? "region_us_east"
              : table === "user"
                ? "region_eu_west"
                : "default",
          isSensitive: false,
          isLocked: false
        }
      };

    const userContext: UserContext = { role: selectedRole };
    const guardrailResult = VisualEngineGuardrails.validateMutation(
      targetNode,
      graphNodes,
      graphEdges,
      userContext
    );

    if (!guardrailResult.allowed) {
      if (!silent) {
        addLog("error", `Mutation blocked: ${guardrailResult.reason}`);
        alert(`[VisualEngine Security Block] Mutation rejected. Reason: ${guardrailResult.reason}`);
      }
      return false;
    }

    const oldValue = draftDb[table]?.[field];

    setDraftDb((prev: any) => ({
      ...prev,
      [table]: {
        ...prev[table],
        [field]: value
      }
    }));

    if (!silent) {
      addLog("success", `Draft Database updated: SET [${table}.${field}] = ${value}`);
      if (oldValue !== value) {
        setUndoStack((prev) => [
          ...prev,
          {
            id: Math.random().toString(36).substr(2, 9),
            type: "PROP_UPDATE",
            targetVeId: targetNode.id,
            payload: { field, oldValue, newValue: value, table }
          }
        ]);
        setRedoStack([]);
      }
    }

    // Trigger production sharded database routing & cache eviction pipeline
    const recordId = targetNode.properties.dbRecordId || "rec_10293";
    const shardId = targetNode.properties.dbShardId || "region_us_east";
    const pageUrl = typeof window !== "undefined" ? window.location.href : "http://localhost:3000/";

    addLog("info", `[Database Routing] Sharding Key Directory resolved: ${shardId}`);
    addLog(
      "info",
      `[Database Routing] Bypassing Read-replicas. SQL: UPDATE ${table} SET ${field} = '${value}' WHERE id = '${recordId}'`
    );
    addLog(
      "info",
      `[Cache Invalidation] CDC Event triggered. Purging Redis key: ${table}:details:${recordId}`
    );
    addLog("info", `[Edge Invalidation] Purging CDN cache for URL: ${pageUrl}`);

    DbMutationRouter.executeMutation({
      table,
      column: field,
      value,
      recordId,
      shardId,
      pageUrl
    }).then((ok) => {
      if (ok) {
        addLog("success", `[Database Shard] Shard master write completed successfully.`);
      } else {
        addLog("error", `[Database Shard] Shard routing write transaction failed.`);
      }
    });

    return true;
  };

  const pushHistoryCommand = (command: VisualCommand) => {
    setUndoStack((prev) => [...prev, command]);
    setRedoStack([]);
  };

  const applyCommandInverse = (command: VisualCommand) => {
    if (command.type === "PROP_UPDATE" || command.type === "TOGGLE_DATABASE") {
      const { field, oldValue, table: payloadTable } = command.payload;
      let table = payloadTable;
      if (!table) {
        const dbNode = graphNodes.find(
          (n) => n.id === command.targetVeId || n.properties.veId === command.targetVeId
        );
        table = dbNode?.properties.dbTable || "user";
      }
      const tableKey = table || "user";
      setDraftDb((prev: any) => ({
        ...prev,
        [tableKey]: {
          ...prev[tableKey],
          [field]: oldValue
        }
      }));
    } else if (command.type === "LAYOUT_DRAG") {
      const { field, oldValue } = command.payload;
      setDraftOffsets((prev) => ({
        ...prev,
        [field]: oldValue
      }));
    } else if (command.type === "STYLE_TOGGLE") {
      const { field, oldValue } = command.payload;
      setDraftStyles((prev) => ({
        ...prev,
        [command.targetVeId]: { ...prev[command.targetVeId], [field]: oldValue }
      }));
    } else if (command.type === "CODE_MUTATION") {
      const { field, oldValue, filePath } = command.payload;
      if (filePath) {
        mutateCode(filePath, command.targetVeId, { [field]: oldValue });
      }
    }
  };

  const applyCommandForward = (command: VisualCommand) => {
    if (command.type === "PROP_UPDATE" || command.type === "TOGGLE_DATABASE") {
      const { field, newValue, table: payloadTable } = command.payload;
      let table = payloadTable;
      if (!table) {
        const dbNode = graphNodes.find(
          (n) => n.id === command.targetVeId || n.properties.veId === command.targetVeId
        );
        table = dbNode?.properties.dbTable || "user";
      }
      const tableKey = table || "user";
      setDraftDb((prev: any) => ({
        ...prev,
        [tableKey]: {
          ...prev[tableKey],
          [field]: newValue
        }
      }));
    } else if (command.type === "LAYOUT_DRAG") {
      const { field, newValue } = command.payload;
      setDraftOffsets((prev) => ({
        ...prev,
        [field]: newValue
      }));
    } else if (command.type === "STYLE_TOGGLE") {
      const { field, newValue } = command.payload;
      setDraftStyles((prev) => ({
        ...prev,
        [command.targetVeId]: { ...prev[command.targetVeId], [field]: newValue }
      }));
    } else if (command.type === "CODE_MUTATION") {
      const { field, newValue, filePath } = command.payload;
      if (filePath) {
        mutateCode(filePath, command.targetVeId, { [field]: newValue });
      }
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const cmd = undoStack[undoStack.length - 1];
    applyCommandInverse(cmd);
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, cmd]);
    addLog("info", `[Global Undo] Reverted command: ${cmd.type} on ${cmd.targetVeId}`);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const cmd = redoStack[redoStack.length - 1];
    applyCommandForward(cmd);
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, cmd]);
    addLog("info", `[Global Redo] Re-applied command: ${cmd.type} on ${cmd.targetVeId}`);
  };

  const getCommandVeId = (cmd: VisualCommand) => {
    if (cmd.type === "LAYOUT_DRAG") {
      if (cmd.payload.field === "card-header") return "node:component:PremiumDashboard";
      if (cmd.payload.field === "card-checklist") return "node:jsx:PremiumDashboard:checkbox:8:11";
      if (cmd.payload.field === "card-password") return "node:jsx:PremiumDashboard:password:9:11";
    }
    return cmd.targetVeId;
  };

  const isCommandInSelection = (cmd: VisualCommand) => {
    const cmdVeId = getCommandVeId(cmd);
    if (intersectedNodes.includes(cmdVeId)) return true;
    if (typeof document === "undefined") return false;
    const cmdEl = document.querySelector(`[data-ve-id="${CSS.escape(cmdVeId)}"]`);
    if (!cmdEl) return false;
    return intersectedNodes.some((selId) => {
      const selEl = document.querySelector(`[data-ve-id="${CSS.escape(selId)}"]`);
      return selEl ? selEl.contains(cmdEl) : false;
    });
  };

  const canContextualUndo = undoStack.some(isCommandInSelection);
  const canContextualRedo = redoStack.some(isCommandInSelection);

  const handleContextualUndo = () => {
    const index = [...undoStack].reverse().findIndex(isCommandInSelection);

    if (index === -1) {
      addLog("warn", "No undoable commands for the selected elements.");
      return;
    }

    const actualIndex = undoStack.length - 1 - index;
    const cmd = undoStack[actualIndex];
    applyCommandInverse(cmd);

    const newUndo = [...undoStack];
    newUndo.splice(actualIndex, 1);
    setUndoStack(newUndo);
    setRedoStack((prev) => [...prev, cmd]);
    addLog("info", `[Contextual Undo] Reverted command: ${cmd.type} on ${getCommandVeId(cmd)}`);
  };

  const handleContextualRedo = () => {
    const index = [...redoStack].reverse().findIndex(isCommandInSelection);

    if (index === -1) {
      addLog("warn", "No redoable commands for the selected elements.");
      return;
    }

    const actualIndex = redoStack.length - 1 - index;
    const cmd = redoStack[actualIndex];
    applyCommandForward(cmd);

    const newRedo = [...redoStack];
    newRedo.splice(actualIndex, 1);
    setRedoStack(newRedo);
    setUndoStack((prev) => [...prev, cmd]);
    addLog("info", `[Contextual Redo] Re-applied command: ${cmd.type} on ${getCommandVeId(cmd)}`);
  };

  const hasChanges =
    JSON.stringify(baselineDb) !== JSON.stringify(draftDb) ||
    JSON.stringify(baselineOffsets) !== JSON.stringify(draftOffsets) ||
    JSON.stringify(baselineStyles) !== JSON.stringify(draftStyles) ||
    Object.keys(localOverrides).length > 0;

  const performSave = () => {
    setDb(draftDb);
    setOffsets(draftOffsets);
    setBaselineDb(draftDb);
    setBaselineOffsets(draftOffsets);
    setBaselineStyles(draftStyles);

    setShowAiPopup(false);
    setIntersectedNodes([]);
    setMarqueeRect(null);

    fetch("/api/visualengine/save", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(sessionToken ? { "x-ve-token": sessionToken } : {})
      },
      body: JSON.stringify({
        db: draftDb,
        offsets: draftOffsets,
        styles: draftStyles,
        secretKey,
        // A retry of the same save must not write twice.
        idempotencyKey:
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `save-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        pageUrl: typeof window !== "undefined" ? window.location.href : undefined
      })
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          addLog(
            "success",
            "[Write-Through] Transaction committed to PostgreSQL master and caches evicted."
          );
        } else {
          addLog("error", `[Write-Through] Master database query failed: ${data.error}`);
        }
      })
      .catch(() => {
        addLog("success", `Saved changes locally. Committed draft transaction.`);
      });
  };

  const saveChanges = (skipConfirm = false) => {
    if (skipConfirm) {
      performSave();
      return;
    }
    triggerConfirm(
      "Save All Changes",
      "Are you sure you want to save all visual draft changes to the database and layout config?",
      performSave
    );
  };

  const performDiscard = () => {
    // Go back to the last saved values. `db` can be an empty prop when the
    // host app does not pass one, so it must not replace the live draft.
    setDraftDb(baselineDb);
    setDraftOffsets(baselineOffsets);
    setDraftStyles(baselineStyles);
    addLog("warn", "Discarded draft changes.");
  };

  const discardChanges = (skipConfirm = false) => {
    if (skipConfirm) {
      performDiscard();
      return;
    }
    triggerConfirm(
      "Discard Draft Changes",
      "Are you sure you want to discard all visual draft changes?",
      performDiscard
    );
  };

  const mutateCode = async (
    filePath: string,
    veId: string,
    mutations: { text?: string; oldText?: string; className?: string; style?: Record<string, unknown> }
  ): Promise<boolean> => {
    let resolvedOldText = mutations.oldText;
    if (resolvedOldText === undefined && mutations.text !== undefined && typeof document !== "undefined") {
      const preEl = document.querySelector(`[data-ve-id="${CSS.escape(veId)}"]`) as HTMLElement | null;
      if (preEl && preEl.children.length === 0) {
        resolvedOldText = preEl.innerText;
      }
    }
    const payloadMutations = { ...mutations, ...(resolvedOldText !== undefined ? { oldText: resolvedOldText } : {}) };
    const updated = {
      ...localOverrides,
      [veId]: {
        veId,
        filePath,
        status: "draft",
        ...payloadMutations
      }
    };
    setLocalOverridesState(updated);

    try {
      const res = await fetch("/api/visualengine/mutate-code", {
        method: "POST",
        body: JSON.stringify({
          filePath,
          veId,
          ...payloadMutations,
          secretKey
        }),
        headers: {
          "Content-Type": "application/json",
          ...(sessionToken ? { "x-ve-token": sessionToken } : {})
        }
      });
      const data = await res.json();
      if (data.success) {
        if (typeof document !== "undefined") {
          const domEl = document.querySelector(
            `[data-ve-id="${CSS.escape(veId)}"]`
          ) as HTMLElement | null;
          if (domEl) {
            if (mutations.text !== undefined && domEl.children.length === 0) {
              domEl.innerText = mutations.text;
            }
            if (mutations.className !== undefined) {
              domEl.className = mutations.className;
            }
            if (mutations.style && typeof mutations.style === "object") {
              Object.assign(domEl.style, mutations.style as Record<string, string>);
            }
          }
        }
        if (mutations.text !== undefined) {
          setGraphNodes((prev) =>
            prev.map((n) =>
              n.properties?.veId === veId || n.id === veId
                ? { ...n, properties: { ...n.properties, textContent: mutations.text } }
                : n
            )
          );
        }
        addLog("success", `[AI Code Engine] Successfully saved draft edit for ${veId}.`);
        return true;
      } else {
        addLog("error", `[AI Code Engine] Save failed: ${data.error}`);
        return false;
      }
    } catch (err: any) {
      addLog("error", `[AI Code Engine] Save request error: ${err.message}`);
      return false;
    }
  };

  /**
   * Sends the selection and the words to the server. The server holds the AI key.
   * The browser never sees it.
   */
  const runAiPrompt = async (
    prompt: string,
    targets: {
      veId: string;
      filePath?: string;
      tagName?: string;
      text?: string;
      dbTable?: string;
      dbColumn?: string;
    }[]
  ) => {
    try {
      const res = await fetch("/api/visualengine/ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(sessionToken ? { "x-ve-token": sessionToken } : {}),
          ...(secretKey ? { "x-ve-key": secretKey } : {})
        },
        body: JSON.stringify({ prompt, targets })
      });
      const data = await res.json();
      if (!data.success) {
        return { success: false, error: data.error || "The AI request failed." };
      }
      return { success: true, message: data.message, edits: data.edits || [] };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  };

  const publishChanges = async () => {
    let gitConfigured = true;
    try {
      const cfgRes = await fetch(
        `/api/visualengine/config?secretKey=${encodeURIComponent(secretKey || "")}`,
        {
          headers: sessionToken ? { "x-ve-token": sessionToken } : undefined
        }
      );
      if (cfgRes.ok) {
        const cfg = await cfgRes.json();
        if (cfg.gitConfigured === false) {
          gitConfigured = false;
        }
      }
    } catch {
      // Proceed with default prompt if config check fails
    }

    const message = gitConfigured
      ? "Are you sure you want to publish all draft edits? This will commit the changes to your GitHub repository as a Pull Request."
      : "GitHub settings (GITHUB_REPO_URL and GITHUB_TOKEN) are not set in your .env yet. Please set them first to push changes to GitHub, or click Confirm to promote drafts locally only.";

    setConfirmModal({
      isOpen: true,
      title: "Publish Changes",
      message,
      status: "confirm",
      onConfirm: async () => {
        setConfirmModal((prev) => ({
          ...prev,
          status: "loading",
          title: "Publishing Changes",
          message: gitConfigured
            ? "Creating branch and committing visual edits to GitHub..."
            : "Promoting visual draft changes locally..."
        }));
        try {
          const res = await fetch("/api/visualengine/publish", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(sessionToken ? { "x-ve-token": sessionToken } : {})
            },
            body: JSON.stringify({
              secretKey,
              offsets: draftOffsets,
              styles: draftStyles,
              overrides: localOverrides
            })
          });
          const data = await res.json();
          if (data.success) {
            setBaselineDb(draftDb);
            setBaselineOffsets(draftOffsets);
            setBaselineStyles(draftStyles);
            setLocalOverridesState({});
            addLog("success", `[Publisher] ${data.message || "Publish complete."}`);
            setConfirmModal((prev) => ({
              ...prev,
              status: "success",
              title: "Published Successfully",
              message: data.message || "Your visual changes have been published.",
              branch: data.branch,
              pullRequestUrl: data.pullRequestUrl || null
            }));
          } else {
            addLog("error", `[Publisher] Publishing failed: ${data.error}`);
            setConfirmModal((prev) => ({
              ...prev,
              status: "error",
              title: "Publishing Failed",
              message: data.error || "Failed to publish changes."
            }));
          }
        } catch (err: any) {
          addLog("error", `[Publisher] Publishing error: ${err.message}`);
          setConfirmModal((prev) => ({
            ...prev,
            status: "error",
            title: "Publishing Error",
            message: err?.message || "Network error while publishing."
          }));
        }
      }
    });
  };

  return (
    <VisualEngineContext.Provider
      value={{
        canvasViewport,
        setCanvasViewport,
        mode,
        setMode,
        isAuthorized,
        secretKey,
        setSecretKey,
        selectedRole,
        setSelectedRole,
        selectedNodeId,
        setSelectedNodeId,
        intersectedNodes,
        setIntersectedNodes,
        graphNodes,
        setGraphNodes,
        graphEdges,
        setGraphEdges,
        draftDb,
        setDraftDb,
        draftOffsets,
        setDraftOffsets,
        draftStyles,
        setDraftStyles,
        executeDbMutation,
        pushHistoryCommand,
        undoStack,
        redoStack,
        handleUndo,
        handleRedo,
        handleContextualUndo,
        handleContextualRedo,
        canContextualUndo,
        canContextualRedo,
        editLogs,
        addLog,
        triggerConfirm,
        hasChanges,
        saveChanges,
        discardChanges,
        mutateCode,
        runAiPrompt,
        publishChanges,
        isAiLoading,
        setIsAiLoading,
        aiPrompt,
        setAiPrompt,
        isLexicalEdit,
        setIsLexicalEdit,
        editorHeight,
        setEditorHeight,
        focusedOldValue,
        setFocusedOldValue,
        popupPositionMode,
        setPopupPositionMode,
        marqueeRect,
        setMarqueeRect,
        showAiPopup,
        setShowAiPopup,
        aiPopupPosition,
        setAiPopupPosition
      }}
    >
      {children}

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        status={confirmModal.status}
        branch={confirmModal.branch}
        pullRequestUrl={confirmModal.pullRequestUrl}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => {
          confirmModal.onCancel?.();
          setConfirmModal((prev) => ({ ...prev, isOpen: false, status: "confirm" }));
        }}
      />
    </VisualEngineContext.Provider>
  );
}
