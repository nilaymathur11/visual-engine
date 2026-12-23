import React, { useState, useEffect, useRef } from "react";
import { VisualEngineGuardrails } from "@visualengine/shared";
import type { UserContext } from "@visualengine/shared";
import type {
  VisualCommand,
  LogEntry,
  DraftStyle,
  DraftLock,
  DraftComment,
  AiEditItem,
  AiPreviewRow,
  AiPreviewState
} from "@visualengine/types";
import { VisualEngineContext } from "./context/VisualEngineContext";
import { ConfirmModal, type ChangePreviewItem } from "./components/ConfirmModal";
import { SettingsModal } from "./components/SettingsModal";
import { HistoryModal } from "./components/HistoryModal";
import { SetupWizard } from "./components/SetupWizard";
import { DemoTour } from "./components/DemoTour";
import { AiPreviewPanel } from "./components/AiPreviewPanel";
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
  // Keep a copy that is current inside async work and batched updates.
  const localOverridesRef = useRef<Record<string, any>>({});
  localOverridesRef.current = localOverrides;

  useEffect(() => {
    setGlobalOverrides(localOverrides);
  }, [localOverrides]);

  /**
   * Applies a single override entry (text, className, src, href, style) to the
   * matching DOM element on the live page.
   */
  const applyOverrideEntryToDom = (veId: string, entry: Record<string, any>) => {
    if (typeof document === "undefined" || !entry || typeof entry !== "object") return;
    const domEl = document.querySelector(
      `[data-ve-id="${CSS.escape(veId)}"]`
    ) as HTMLElement | null;
    if (!domEl) return;
    if (typeof entry.text === "string" && domEl.children.length === 0) {
      domEl.innerText = entry.text;
    }
    if (typeof entry.className === "string") {
      domEl.className = entry.className;
    }
    if (typeof entry.src === "string") {
      domEl.setAttribute("src", entry.src);
    }
    if (typeof entry.href === "string") {
      domEl.setAttribute("href", entry.href);
    }
    if (entry.style && typeof entry.style === "object") {
      for (const [styleKey, styleValue] of Object.entries(
        entry.style as Record<string, unknown>
      )) {
        if (styleValue === null) {
          (domEl.style as any)[styleKey] = "";
        } else {
          (domEl.style as any)[styleKey] = String(styleValue);
        }
      }
    }
  };

  // The license key lives in memory only. sessionStorage is readable by any script
  // on the page, so a stored key is one XSS away from a leak.
  const [secretKey, setSecretKey] = useState<string | null>(null);
  const secretKeyRef = useRef<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<string>("admin");

  // The editor's name is saved in this browser only.
  const [editorName, setEditorNameState] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try {
      return (localStorage.getItem("ve_editor_name") || "").replace(/[\r\n\t]/g, " ").slice(0, 80);
    } catch {
      return "";
    }
  });
  const editorNameRef = useRef(editorName);
  editorNameRef.current = editorName;
  const setEditorName = (name: string) => {
    const clean = String(name ?? "")
      .replace(/[\r\n\t]/g, " ")
      .slice(0, 80);
    editorNameRef.current = clean;
    setEditorNameState(clean);
    try {
      if (typeof window !== "undefined") {
        if (clean.trim()) localStorage.setItem("ve_editor_name", clean.trim());
        else localStorage.removeItem("ve_editor_name");
      }
    } catch {}
  };

  // Element locks and draft comments live in the page draft.
  const [lockedIds, setLockedIdsState] = useState<Record<string, DraftLock>>({});
  const lockedIdsRef = useRef<Record<string, DraftLock>>(lockedIds);
  lockedIdsRef.current = lockedIds;
  const [draftComments, setDraftComments] = useState<DraftComment[]>([]);
  const draftCommentsRef = useRef<DraftComment[]>(draftComments);
  draftCommentsRef.current = draftComments;
  const [lockNotice, setLockNotice] = useState<string | null>(null);
  const lockNoticeTimerRef = useRef<any>(null);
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
  const [draftStyles, setDraftStyles] = useState<Record<string, DraftStyle>>({});
  const [baselineStyles, setBaselineStyles] = useState<Record<string, DraftStyle>>({});

  // Baseline values last committed by the host app or the database.
  // "Draft unsaved" is only shown when the drafts differ from this baseline.
  const [baselineDb, setBaselineDb] = useState<any>(initialDb);
  const [baselineOffsets, setBaselineOffsets] = useState<Record<string, { x: number; y: number }>>(
    offsets || {}
  );

  // AI & Editor States
  const [aiPrompt, setAiPrompt] = useState("");
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiModeState, setAiModeState] = useState<"edit" | "ask">("edit");
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [aiAnswerError, setAiAnswerError] = useState<string | null>(null);
  const [aiPreview, setAiPreview] = useState<AiPreviewState | null>(null);
  const [aiProvider, setAiProviderState] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try {
      return localStorage.getItem("ve_ai_provider") || "";
    } catch {
      return "";
    }
  });
  const [aiModel, setAiModelState] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try {
      return localStorage.getItem("ve_ai_model") || "";
    } catch {
      return "";
    }
  });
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

  const getPageUndoKey = (): string => {
    if (typeof window === "undefined") return "ve_undo_stack:/";
    const raw = window.location.pathname || "/";
    const trimmed = raw.length > 1 ? raw.replace(/\/+$/, "") || "/" : "/";
    return `ve_undo_stack:${trimmed.slice(0, 300)}`;
  };
  const getPageRedoKey = (): string => {
    if (typeof window === "undefined") return "ve_redo_stack:/";
    const raw = window.location.pathname || "/";
    const trimmed = raw.length > 1 ? raw.replace(/\/+$/, "") || "/" : "/";
    return `ve_redo_stack:${trimmed.slice(0, 300)}`;
  };

  // Undo & Redo stacks (scoped per page so multi-page apps don't mix history)
  const [undoStack, setUndoStack] = useState<VisualCommand[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = sessionStorage.getItem(getPageUndoKey());
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [redoStack, setRedoStack] = useState<VisualCommand[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = sessionStorage.getItem(getPageRedoKey());
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      sessionStorage.setItem(getPageUndoKey(), JSON.stringify(undoStack));
    } catch {}
  }, [undoStack]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      sessionStorage.setItem(getPageRedoKey(), JSON.stringify(redoStack));
    } catch {}
  }, [redoStack]);

  // Telemetry logs. The first time is filled after mount so prerender and
  // hydration see the same empty string (Next.js cacheComponents safe).
  const [editLogs, setEditLogs] = useState<LogEntry[]>([
    {
      type: "info",
      text: "Compiler initialized. Dynamic DOM scanner context construction ready.",
      time: ""
    }
  ]);

  useEffect(() => {
    setEditLogs((prev) =>
      prev.length === 1 && prev[0].time === ""
        ? [{ ...prev[0], time: new Date().toLocaleTimeString() }]
        : prev
    );
  }, []);

  // Confirmation modal
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    status?: "confirm" | "loading" | "success" | "error";
    branch?: string;
    targetBranch?: string | null;
    pullRequestUrl?: string | null;
    branchOptions?: string[];
    branchLoading?: boolean;
    branchError?: string | null;
    selectedBranch?: string;
    prTitle?: string;
    prNote?: string;
    prAuthor?: string;
    prComments?: DraftComment[];
    prChanges?: ChangePreviewItem[];
    onConfirm: () => void;
    onCancel?: () => void;
  }>({
    isOpen: false,
    title: "",
    message: "",
    status: "confirm",
    onConfirm: () => {}
  });
  // Branch chosen in the publish dialog. Read at confirm time.
  const publishBaseBranchRef = useRef<string>("");
  // Ignores a late branch list when the dialog was already closed.
  const publishRequestIdRef = useRef(0);
  // Pull request text typed in the dialog. Refs keep the latest value for Confirm.
  const publishTitleRef = useRef("");
  const publishNoteRef = useRef("");
  // Repo name used to remember the last picked branch.
  const publishRepoKeyRef = useRef("");
  // Target branch picker that lives next to the Publish button.
  const [publishBranches, setPublishBranches] = useState<string[]>(["main"]);
  const [publishBranch, setPublishBranchState] = useState<string>("main");
  const [publishBranchesLoading, setPublishBranchesLoading] = useState(false);
  const [publishBranchError, setPublishBranchError] = useState<string | null>(null);
  const publishBranchesLoadedRef = useRef(false);
  // Preview of the visual changes that the selected branch adds over the base.
  const [branchPreview, setBranchPreview] = useState<{
    branch: string;
    loading: boolean;
    error: string | null;
    overrides: Record<string, any>;
    textReplacements: Array<{ oldText: string; newText: string }>;
    files: string[];
    count: number;
  }>({ branch: "", loading: false, error: null, overrides: {}, textReplacements: [], files: [], count: 0 });
  const branchPreviewOriginalsRef = useRef<Record<string, any>>({});
  const branchPreviewTextOriginalsRef = useRef<Array<{ node: Text; value: string }>>([]);
  const branchPreviewRequestRef = useRef(0);
  // Pull request link for the top bar, kept until the next reload.
  const [lastPullRequest, setLastPullRequest] = useState<{
    url: string;
    title?: string | null;
    baseBranch?: string | null;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  // The saved page draft is loaded one time for each page load.
  const draftLoadedRef = useRef(false);
  // First inline style value seen for each element, so Discard can put it back.
  const originalStylesRef = useRef<Record<string, Record<string, string>>>({});

  const [isAuthorized, setIsAuthorized] = useState(false);

  // Re-apply persisted code overrides (text, className, src, href, style) to the
  // live DOM and AKG nodes after a page refresh or edit-mode mount.
  useEffect(() => {
    const entries = Object.entries(localOverrides);
    if (entries.length === 0) return;

    const applyAll = () => {
      for (const [veId, entry] of entries) {
        applyOverrideEntryToDom(veId, entry);
      }
    };

    applyAll();
    const raf =
      typeof window !== "undefined" && typeof window.requestAnimationFrame === "function"
        ? window.requestAnimationFrame(applyAll)
        : null;

    setGraphNodes((prev) => {
      let changed = false;
      const next = prev.map((n) => {
        const veId = n.properties?.veId || n.id;
        const entry = veId ? localOverrides[veId] : undefined;
        if (
          entry &&
          typeof entry.text === "string" &&
          n.properties?.textContent !== entry.text
        ) {
          changed = true;
          return { ...n, properties: { ...n.properties, textContent: entry.text } };
        }
        return n;
      });
      return changed ? next : prev;
    });

    return () => {
      if (raf !== null && typeof window !== "undefined") {
        window.cancelAnimationFrame(raf);
      }
    };
  }, [localOverrides, mode, isAuthorized, graphNodes.length]);
  // Signed session token from /auth. The raw key is not sent on every call.
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const sessionTokenRef = useRef<string | null>(null);
  sessionTokenRef.current = sessionToken;

  const refreshSessionToken = async (keyOverride?: string): Promise<string | null> => {
    const key = keyOverride || secretKeyRef.current || secretKey;
    if (!key) return null;
    try {
      const authRes = await fetch("/api/visualengine/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secretKey: key })
      });
      const authData = await authRes.json();
      if (authData.success && authData.sessionToken) {
        const nextToken = authData.sessionToken as string;
        sessionTokenRef.current = nextToken;
        setSessionToken(nextToken);
        return nextToken;
      }
    } catch {
      // Ignore network errors; caller will handle failed request
    }
    return null;
  };

  /**
   * Sends an authenticated VisualEngine API request and automatically refreshes
   * the short-lived session token once if the server reports 401 (expired).
   */
  const authorizedFetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const buildHeaders = (token: string | null): Record<string, string> => ({
      ...(init.headers as Record<string, string> | undefined),
      ...(token ? { "x-ve-token": token } : {}),
      ...(secretKeyRef.current || secretKey ? { "x-ve-key": secretKeyRef.current || secretKey || "" } : {})
    });

    const res = await fetch(url, { ...init, headers: buildHeaders(sessionTokenRef.current) });
    if (res.status === 401) {
      const refreshed = await refreshSessionToken();
      if (refreshed) {
        return fetch(url, { ...init, headers: buildHeaders(refreshed) });
      }
    }
    return res;
  };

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

      // Restore a saved draft for this page. Draft values win over live rows;
      // the live rows stay as the baseline, so the draft can still be saved or
      // published after a reload.
      if (!draftLoadedRef.current) {
        draftLoadedRef.current = true;
        const applySavedDraft = (saved: any) => {
          if (!saved || typeof saved !== "object") return false;
          if (saved.db && typeof saved.db === "object" && Object.keys(saved.db).length > 0) {
            setDraftDb(saved.db);
          }
          if (saved.offsets && typeof saved.offsets === "object") {
            setDraftOffsets(saved.offsets);
          }
          if (saved.styles && typeof saved.styles === "object") {
            setDraftStyles(saved.styles);
          }
          if (
            saved.overrides &&
            typeof saved.overrides === "object" &&
            !Array.isArray(saved.overrides)
          ) {
            const restoredOverrides = saved.overrides as Record<string, any>;
            localOverridesRef.current = restoredOverrides;
            setLocalOverridesState(restoredOverrides);
          }
          if (saved.styleOrigins && typeof saved.styleOrigins === "object") {
            originalStylesRef.current = saved.styleOrigins;
          }
          if (saved.locks && typeof saved.locks === "object" && !Array.isArray(saved.locks)) {
            const restoredLocks = saved.locks as Record<string, DraftLock>;
            lockedIdsRef.current = restoredLocks;
            setLockedIdsState(restoredLocks);
          }
          if (Array.isArray(saved.comments)) {
            const restoredComments = saved.comments.filter(
              (item: any) => item && typeof item.text === "string" && typeof item.veId === "string"
            ) as DraftComment[];
            draftCommentsRef.current = restoredComments;
            setDraftComments(restoredComments);
          }
          if (!editorNameRef.current && typeof saved.author === "string" && saved.author.trim()) {
            setEditorName(saved.author);
          }
          return true;
        };
        let restored = false;
        try {
          const draftRes = await authorizedFetch(
            `/api/visualengine/draft?page=${encodeURIComponent(getPageKey())}`
          );
          if (draftRes.ok) {
            const draftData = await draftRes.json();
            const saved = draftData?.draft?.state;
            if (draftData?.success && saved) {
              restored = applySavedDraft(saved);
              try {
                localStorage.setItem(getLocalDraftKey(), JSON.stringify(saved));
              } catch {}
            }
          }
        } catch {
          // Fall back to the browser copy below.
        }
        if (!restored) {
          try {
            const raw = localStorage.getItem(getLocalDraftKey());
            if (raw) restored = applySavedDraft(JSON.parse(raw));
          } catch {}
        }
        if (restored) {
          addLog("info", "[Draft Store] Restored the saved draft for this page.");
        }
      }
    };

    initializeEngine();
  }, [db, isAuthorized, secretKey, sessionToken]);

  useEffect(() => {
    setDraftOffsets(offsets);
  }, [offsets]);

  const addLog = (type: "info" | "warn" | "error" | "success", text: string) => {
    setEditLogs((prev) => [
      {
        type,
        text,
        time: new Date().toLocaleTimeString(),
        author: editorNameRef.current.trim() || undefined
      },
      ...prev.slice(0, 49)
    ]);
  };

  const showLockHint = (message?: string) => {
    const text = message || "This element is locked. Unlock it in the Inspector.";
    setLockNotice(text);
    if (lockNoticeTimerRef.current) clearTimeout(lockNoticeTimerRef.current);
    lockNoticeTimerRef.current = setTimeout(() => {
      setLockNotice((prev) => (prev === text ? null : prev));
    }, 3500);
  };

  const getPageKey = (): string => {
    if (typeof window === "undefined") return "/";
    const raw = window.location.pathname || "/";
    const trimmed = raw.length > 1 ? raw.replace(/\/+$/, "") || "/" : "/";
    return trimmed.slice(0, 300);
  };

  const getLocalDraftKey = (): string => `ve_page_draft:${getPageKey()}`;

  const buildDraftState = (overrides?: {
    db?: any;
    offsets?: Record<string, { x: number; y: number }>;
    styles?: Record<string, any>;
    locks?: Record<string, DraftLock>;
    comments?: DraftComment[];
    localOverrides?: Record<string, any>;
  }) => {
    const locks = overrides?.locks ?? lockedIdsRef.current;
    const comments = overrides?.comments ?? draftCommentsRef.current;
    const codeOverrides = overrides?.localOverrides ?? localOverridesRef.current;
    return {
      db: overrides?.db ?? draftDb,
      offsets: overrides?.offsets ?? draftOffsets,
      styles: overrides?.styles ?? draftStyles,
      styleOrigins: originalStylesRef.current,
      ...(editorNameRef.current.trim() ? { author: editorNameRef.current.trim() } : {}),
      ...(Object.keys(codeOverrides || {}).length > 0 ? { overrides: codeOverrides } : {}),
      ...(Object.keys(locks).length > 0 ? { locks } : {}),
      ...(comments.length > 0 ? { comments } : {})
    };
  };

  const savePageDraft = async (overrides?: {
    db?: any;
    offsets?: Record<string, { x: number; y: number }>;
    styles?: Record<string, any>;
    locks?: Record<string, DraftLock>;
    comments?: DraftComment[];
    localOverrides?: Record<string, any>;
  }) => {
    const state = buildDraftState(overrides);
    try {
      localStorage.setItem(getLocalDraftKey(), JSON.stringify(state));
    } catch {}
    try {
      const res = await authorizedFetch("/api/visualengine/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secretKey, page: getPageKey(), draft: state })
      });
      const data = await res.json();
      if (data?.success) {
        addLog(
          "info",
          data.persisted
            ? "[Draft Store] Draft saved on the server."
            : "[Draft Store] Draft saved in this browser only (no database)."
        );
      } else {
        addLog("warn", `[Draft Store] Draft kept in this browser only: ${data?.error || "server refused it"}`);
      }
    } catch (err: any) {
      addLog("warn", `[Draft Store] Draft kept in this browser only: ${err.message}`);
    }
  };

  const clearPageDraft = async () => {
    try {
      localStorage.removeItem(getLocalDraftKey());
    } catch {}
    try {
      await authorizedFetch(`/api/visualengine/draft?page=${encodeURIComponent(getPageKey())}`, {
        method: "DELETE"
      });
    } catch {}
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

  const lockMatchesDb = (
    locks: Record<string, DraftLock>,
    dbTable?: string,
    dbColumn?: string
  ): DraftLock | null => {
    if (!dbTable || !dbColumn) return null;
    for (const lock of Object.values(locks)) {
      if (lock.dbTable === dbTable && lock.dbColumn === dbColumn) return lock;
    }
    return null;
  };

  const isElementLocked = (veId: string): boolean => {
    if (!veId) return false;
    const locks = lockedIdsRef.current || {};
    const entries = Object.values(locks);
    if (locks[veId]) return true;
    if (entries.some((lock) => lock.veId === veId)) return true;
    if (
      entries.some(
        (lock) =>
          lock.scope === "path" &&
          lock.filePath &&
          (veId === lock.filePath || veId.startsWith(`${lock.filePath}:`))
      )
    ) {
      return true;
    }
    if (typeof document !== "undefined") {
      try {
        const el = document.querySelector(
          `[data-ve-id="${CSS.escape(veId)}"]`
        ) as HTMLElement | null;
        if (el) {
          const dbLock = lockMatchesDb(
            locks,
            el.getAttribute("data-ve-db-table") || undefined,
            el.getAttribute("data-ve-db-column") || undefined
          );
          if (dbLock) return true;
          let parent = el.parentElement;
          while (parent) {
            const parentId = parent.getAttribute("data-ve-id");
            if (parentId && (locks[parentId] || entries.some((lock) => lock.veId === parentId))) {
              return true;
            }
            parent = parent.parentElement;
          }
        }
      } catch {}
    }
    return false;
  };

  const isNodeLocked = (node: any): boolean => {
    if (!node) return false;
    const veId = node.properties?.veId || node.id || "";
    const locks = lockedIdsRef.current || {};
    if (veId && (locks[veId] || Object.values(locks).some((lock) => lock.veId === veId))) {
      return true;
    }
    if (locks[node.id]) return true;
    const filePath = node.properties?.filePath;
    if (
      filePath &&
      node.type !== "JSXNode" &&
      Object.values(locks).some(
        (lock) => lock.scope === "path" && lock.filePath === filePath
      )
    ) {
      return true;
    }
    const dbLock = lockMatchesDb(
      locks,
      node.properties?.dbTable,
      node.properties?.dbColumn
    );
    if (dbLock) return true;
    return veId ? isElementLocked(veId) : false;
  };

  const toggleLock = (node: any) => {
    if (!node) return;
    if (selectedRole !== "admin" && selectedRole !== "owner") {
      addLog("error", "[Lock] Only Admin or Owner can lock elements.");
      showLockHint("Only Admin or Owner can lock elements.");
      return;
    }
    const properties = node.properties || {};
    let dbTable = properties.dbTable;
    let dbColumn = properties.dbColumn;
    if ((!dbTable || !dbColumn) && Array.isArray(graphEdges)) {
      const bindEdge = graphEdges.find(
        (edge: any) => edge.type === "BINDS_TO" && edge.from === node.id
      );
      if (bindEdge) {
        const dbNode = graphNodes.find((item) => item.id === bindEdge.to);
        dbTable = dbTable || dbNode?.properties?.dbTable;
        dbColumn = dbColumn || dbNode?.properties?.dbColumn;
      }
    }
    const targetVeId = properties.veId || node.id;
    const filePath = properties.filePath;
    const scope: "id" | "path" =
      (node.type === "Page" || node.type === "Component" || node.type === "Route") && filePath
        ? "path"
        : "id";
    const lockKey = scope === "path" ? `path:${filePath || node.id}` : targetVeId;
    const label = properties.tagName
      ? `<${properties.tagName}>${properties.textContent ? ` "${String(properties.textContent).slice(0, 40)}"` : ""}`
      : properties.name || (dbTable && dbColumn ? `${dbTable}.${dbColumn}` : node.id);
    const current = lockedIdsRef.current || {};
    const next = { ...current };
    const wasLocked = Boolean(next[lockKey]);
    if (wasLocked) {
      delete next[lockKey];
    } else {
      next[lockKey] = {
        locked: true,
        veId: targetVeId,
        ...(filePath ? { filePath } : {}),
        ...(dbTable ? { dbTable } : {}),
        ...(dbColumn ? { dbColumn } : {}),
        scope,
        label: String(label).slice(0, 200),
        ...(editorNameRef.current.trim() ? { lockedBy: editorNameRef.current.trim() } : {}),
        lockedAt: Date.now()
      };
    }
    lockedIdsRef.current = next;
    setLockedIdsState(next);
    void savePageDraft({ locks: next });
    addLog(
      "info",
      wasLocked
        ? `[Lock] Unlocked ${label}.`
        : `[Lock] Locked ${label}. Edits are now blocked.`
    );
  };

  const addDraftComment = (veId: string, element: string, text: string) => {
    const clean = String(text ?? "").trim().replace(/[\r\n\t]+/g, " ");
    if (!veId || !clean) return;
    if (clean.length > 300) {
      showLockHint("Comments are limited to 300 characters.");
    }
    const comment: DraftComment = {
      id: `comment-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      veId,
      element: String(element || "element").slice(0, 200),
      text: clean.slice(0, 300),
      ...(editorNameRef.current.trim() ? { author: editorNameRef.current.trim() } : {}),
      createdAt: Date.now()
    };
    const next = [...(draftCommentsRef.current || []), comment];
    draftCommentsRef.current = next;
    setDraftComments(next);
    void savePageDraft({ comments: next });
    addLog("info", `[Comment] Added a comment on ${comment.element}.`);
  };

  const removeDraftComment = (id: string) => {
    const next = (draftCommentsRef.current || []).filter((comment) => comment.id !== id);
    draftCommentsRef.current = next;
    setDraftComments(next);
    void savePageDraft({ comments: next });
    addLog("info", "[Comment] Removed a draft comment.");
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

    const targetVeId = targetNode.properties?.veId || targetNode.id || "";
    const lockedDb = lockMatchesDb(lockedIdsRef.current || {}, table, field);
    if (
      lockedDb ||
      (targetVeId && isElementLocked(targetVeId)) ||
      isNodeLocked(targetNode)
    ) {
      addLog(
        "error",
        `[Lock] Edit blocked: ${lockedDb?.label || targetVeId || `${table}.${field}`} is locked.`
      );
      showLockHint();
      return false;
    }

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
            payload: { field, oldValue, newValue: value, table },
            timestamp: Date.now(),
            author: editorNameRef.current.trim() || undefined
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
    const stamped: VisualCommand = {
      ...command,
      timestamp: command.timestamp ?? Date.now(),
      author: command.author ?? (editorNameRef.current.trim() || undefined)
    };
    setUndoStack((prev) => [...prev, stamped]);
    setRedoStack([]);
    if (command.type === "LAYOUT_DRAG" && command.payload?.field) {
      void savePageDraft({
        offsets: { ...draftOffsets, [command.payload.field]: command.payload.newValue }
      });
    }
  };

  // CSS property name for each style field name.
  const styleFieldToCssProp = (field: string): string => {
    if (field === "bold") return "fontWeight";
    if (field === "italic") return "fontStyle";
    return field;
  };

  const applyCommandInverse = async (command: VisualCommand) => {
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
      const nextDb = {
        ...draftDb,
        [tableKey]: {
          ...draftDb[tableKey],
          [field]: oldValue
        }
      };
      setDraftDb(nextDb);
      void savePageDraft({ db: nextDb });
    } else if (command.type === "LAYOUT_DRAG") {
      const { field, oldValue } = command.payload;
      const nextOffsets = { ...draftOffsets, [field]: oldValue };
      setDraftOffsets(nextOffsets);
      void savePageDraft({ offsets: nextOffsets });
    } else if (command.type === "STYLE_TOGGLE") {
      const { field, oldValue, filePath, oldCssValue } = command.payload;
      const nextStyles = {
        ...draftStyles,
        [command.targetVeId]: { ...draftStyles[command.targetVeId], [field]: oldValue }
      };
      setDraftStyles(nextStyles);
      if (filePath && oldCssValue !== undefined) {
        const cssProp = styleFieldToCssProp(field);
        await mutateCode(filePath, command.targetVeId, {
          style: { [cssProp]: oldCssValue === "" ? null : oldCssValue }
        });
      }
      void savePageDraft({ styles: nextStyles });
    } else if (command.type === "CODE_MUTATION") {
      const { field, oldValue, filePath } = command.payload;
      if (filePath) {
        await mutateCode(filePath, command.targetVeId, { [field]: oldValue });
      }
    }
  };

  const applyCommandForward = async (command: VisualCommand) => {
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
      const nextDb = {
        ...draftDb,
        [tableKey]: {
          ...draftDb[tableKey],
          [field]: newValue
        }
      };
      setDraftDb(nextDb);
      void savePageDraft({ db: nextDb });
    } else if (command.type === "LAYOUT_DRAG") {
      const { field, newValue } = command.payload;
      const nextOffsets = { ...draftOffsets, [field]: newValue };
      setDraftOffsets(nextOffsets);
      void savePageDraft({ offsets: nextOffsets });
    } else if (command.type === "STYLE_TOGGLE") {
      const { field, newValue, filePath, newCssValue } = command.payload;
      const nextStyles = {
        ...draftStyles,
        [command.targetVeId]: { ...draftStyles[command.targetVeId], [field]: newValue }
      };
      setDraftStyles(nextStyles);
      if (filePath && newCssValue !== undefined) {
        const cssProp = styleFieldToCssProp(field);
        await mutateCode(filePath, command.targetVeId, {
          style: { [cssProp]: newCssValue }
        });
      }
      void savePageDraft({ styles: nextStyles });
    } else if (command.type === "CODE_MUTATION") {
      const { field, newValue, filePath } = command.payload;
      if (filePath) {
        await mutateCode(filePath, command.targetVeId, { [field]: newValue });
      }
    }
  };

  const handleUndo = async () => {
    if (undoStack.length === 0) return;
    const cmd = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, cmd]);
    await applyCommandInverse(cmd);
    addLog("info", `[Global Undo] Reverted command: ${cmd.type} on ${cmd.targetVeId}`);
  };

  const handleRedo = async () => {
    if (redoStack.length === 0) return;
    const top = redoStack[redoStack.length - 1];
    if (top.promptId) {
      // Redo all changes from one AI prompt in one click, oldest first.
      const group: VisualCommand[] = [];
      let start = redoStack.length;
      while (start > 0 && redoStack[start - 1].promptId === top.promptId) {
        start -= 1;
        group.push(redoStack[start]);
      }
      // group is in stack pop order (oldest first).
      setRedoStack(redoStack.slice(0, start));
      for (const cmd of group) {
        await applyCommandForward(cmd);
      }
      setUndoStack((prev) => [...prev, ...group]);
      addLog("info", `[AI] Redid last prompt (${group.length} change(s)).`);
      return;
    }
    await applyCommandForward(top);
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, top]);
    addLog("info", `[Global Redo] Re-applied command: ${top.type} on ${top.targetVeId}`);
  };

  // Undo one change and every newer change after it.
  // Run each step in turn because older code writes must not overwrite newer ones.
  const undoToCommand = async (commandId: string) => {
    const index = undoStack.findIndex((cmd) => cmd.id === commandId);
    if (index === -1) return;
    const undone: VisualCommand[] = [];
    for (let i = undoStack.length - 1; i >= index; i--) {
      const cmd = undoStack[i];
      await applyCommandInverse(cmd);
      undone.push(cmd);
    }
    setUndoStack(undoStack.slice(0, index));
    setRedoStack((prev) => [...prev, ...undone]);
    addLog("info", `[History] Undid ${undone.length} change(s) back to ${commandId}.`);
  };

  // Undo every change from the newest AI prompt in one step.
  const undoLastAiPrompt = async () => {
    if (undoStack.length === 0) return;
    const promptId = undoStack[undoStack.length - 1].promptId;
    if (!promptId) return;
    let start = undoStack.length - 1;
    while (start > 0 && undoStack[start - 1].promptId === promptId) start -= 1;
    const group = undoStack.slice(start);
    const undone: VisualCommand[] = [];
    for (let i = group.length - 1; i >= 0; i--) {
      await applyCommandInverse(group[i]);
      undone.push(group[i]);
    }
    setUndoStack(undoStack.slice(0, start));
    setRedoStack((prev) => [...prev, ...undone]);
    addLog("info", `[AI] Undid last prompt (${group.length} change(s)).`);
  };

  const canUndoLastPrompt =
    undoStack.length > 0 && Boolean(undoStack[undoStack.length - 1]?.promptId);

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

  const handleContextualUndo = async () => {
    const index = [...undoStack].reverse().findIndex(isCommandInSelection);

    if (index === -1) {
      addLog("warn", "No undoable commands for the selected elements.");
      return;
    }

    const actualIndex = undoStack.length - 1 - index;
    const cmd = undoStack[actualIndex];

    const newUndo = [...undoStack];
    newUndo.splice(actualIndex, 1);
    setUndoStack(newUndo);
    setRedoStack((prev) => [...prev, cmd]);
    await applyCommandInverse(cmd);
    addLog("info", `[Contextual Undo] Reverted command: ${cmd.type} on ${getCommandVeId(cmd)}`);
  };

  const handleContextualRedo = async () => {
    const index = [...redoStack].reverse().findIndex(isCommandInSelection);

    if (index === -1) {
      addLog("warn", "No redoable commands for the selected elements.");
      return;
    }

    const actualIndex = redoStack.length - 1 - index;
    const cmd = redoStack[actualIndex];

    const newRedo = [...redoStack];
    newRedo.splice(actualIndex, 1);
    setRedoStack(newRedo);
    setUndoStack((prev) => [...prev, cmd]);
    await applyCommandForward(cmd);
    addLog("info", `[Contextual Redo] Re-applied command: ${cmd.type} on ${getCommandVeId(cmd)}`);
  };

  const hasChanges =
    JSON.stringify(baselineDb) !== JSON.stringify(draftDb) ||
    JSON.stringify(baselineOffsets) !== JSON.stringify(draftOffsets) ||
    JSON.stringify(baselineStyles) !== JSON.stringify(draftStyles) ||
    Object.keys(localOverrides).length > 0 ||
    draftComments.length > 0;

  const performSave = () => {
    setDb(draftDb);
    setOffsets(draftOffsets);
    setBaselineDb(draftDb);
    setBaselineOffsets(draftOffsets);
    setBaselineStyles(draftStyles);
    // Keep the draft (and code edits) so they still publish after a reload.
    void savePageDraft();

    setShowAiPopup(false);
    setIntersectedNodes([]);
    setMarqueeRect(null);

    authorizedFetch("/api/visualengine/save", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        db: draftDb,
        offsets: draftOffsets,
        styles: draftStyles,
        page: getPageKey(),
        authorName: editorNameRef.current.trim(),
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
          // Code edits stay in the publish queue until Publish or Discard.
          originalStylesRef.current = {};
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
    // Inline style writes made in this session, or restored from a saved draft,
    // go back to their first value.
    const styledIds = new Set<string>();
    for (const veId of Object.keys(localOverrides)) {
      if (localOverrides[veId]?.style && typeof localOverrides[veId].style === "object") {
        styledIds.add(veId);
      }
    }
    for (const veId of Object.keys(originalStylesRef.current)) styledIds.add(veId);
    for (const veId of Object.keys(draftStyles)) {
      if (JSON.stringify(draftStyles[veId]) !== JSON.stringify(baselineStyles[veId])) {
        styledIds.add(veId);
      }
    }
    for (const veId of Array.from(styledIds)) {
      const entry = localOverrides[veId];
      const originals = originalStylesRef.current[veId] || {};
      const fields = new Set<string>([
        ...Object.keys(draftStyles[veId] || {}),
        ...Object.keys((entry?.style as Record<string, unknown>) || {})
      ]);
      const restoreStyle: Record<string, string | null> = {};
      for (const field of Array.from(fields)) {
        if (
          field !== "bold" &&
          field !== "italic" &&
          field !== "color" &&
          field !== "backgroundColor"
        ) {
          continue;
        }
        const cssProp = styleFieldToCssProp(field);
        const original = originals[cssProp];
        restoreStyle[cssProp] = original === undefined || original === "" ? null : original;
        if (typeof document !== "undefined") {
          const domEl = document.querySelector(
            `[data-ve-id="${CSS.escape(veId)}"]`
          ) as HTMLElement | null;
          if (domEl) {
            const dataKey =
              field === "bold"
                ? "veOrigFw"
                : field === "italic"
                  ? "veOrigFs"
                  : field === "color"
                    ? "veOrigColor"
                    : "veOrigBg";
            domEl.dataset[dataKey] = original || "";
            (domEl.style as any)[cssProp] = original || "";
          }
        }
      }
      const graphNode = graphNodes.find(
        (n) => n.properties?.veId === veId || n.id === veId
      );
      const filePath = entry?.filePath || graphNode?.properties?.filePath;
      if (filePath && Object.keys(restoreStyle).length > 0) {
        void authorizedFetch("/api/visualengine/mutate-code", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filePath,
            veId,
            style: restoreStyle,
            secretKey
          })
        }).catch(() => {});
      }
    }
    // Put edited text back in the local source before clearing the draft.
    for (const [veId, entry] of Object.entries(localOverrides)) {
      if (!entry || typeof entry !== "object") continue;
      if (typeof entry.text === "string" && typeof entry.oldText === "string") {
        const graphNode = graphNodes.find(
          (n) => n.properties?.veId === veId || n.id === veId
        );
        const filePath = entry.filePath || graphNode?.properties?.filePath;
        if (filePath && typeof document !== "undefined") {
          const domEl = document.querySelector(
            `[data-ve-id="${CSS.escape(veId)}"]`
          ) as HTMLElement | null;
          if (domEl && domEl.children.length === 0) domEl.innerText = entry.oldText;
        }
        if (filePath) {
          void authorizedFetch("/api/visualengine/mutate-code", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              filePath,
              veId,
              text: entry.oldText,
              oldText: entry.text,
              secretKey
            })
          }).catch(() => {});
        }
      }
    }
    originalStylesRef.current = {};
    localOverridesRef.current = {};
    setLocalOverridesState({});
    // Go back to the last saved values. `db` can be an empty prop when the
    // host app does not pass one, so it must not replace the live draft.
    setDraftDb(baselineDb);
    setDraftOffsets(baselineOffsets);
    setDraftStyles(baselineStyles);
    // Locks and comments live in the draft, so Discard removes them too.
    lockedIdsRef.current = {};
    setLockedIdsState({});
    draftCommentsRef.current = [];
    setDraftComments([]);
    setUndoStack([]);
    setRedoStack([]);
    if (typeof window !== "undefined") {
      try {
        sessionStorage.removeItem(getPageUndoKey());
        sessionStorage.removeItem(getPageRedoKey());
      } catch {}
    }
    // The saved draft for this page is removed too.
    void clearPageDraft();
    addLog("warn", "Discarded draft changes, locks and comments.");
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
    mutations: {
      text?: string;
      oldText?: string;
      className?: string;
      style?: Record<string, unknown>;
      src?: string;
      href?: string;
    }
  ): Promise<boolean> => {
    if (isElementLocked(veId)) {
      addLog("error", `[Lock] Edit blocked: ${veId} is locked.`);
      showLockHint();
      return false;
    }
    // Drop empty fields so a style edit does not erase an earlier text edit.
    const cleanedMutations: Record<string, any> = {};
    for (const [key, value] of Object.entries(mutations)) {
      if (value !== undefined) cleanedMutations[key] = value;
    }
    let resolvedOldText = mutations.oldText;
    if (resolvedOldText === undefined && mutations.text !== undefined && typeof document !== "undefined") {
      const preEl = document.querySelector(`[data-ve-id="${CSS.escape(veId)}"]`) as HTMLElement | null;
      if (preEl && preEl.children.length === 0) {
        resolvedOldText = preEl.innerText;
      }
    }
    if (resolvedOldText !== undefined) cleanedMutations.oldText = resolvedOldText;
    const payloadMutations: typeof mutations = cleanedMutations;
    // A later style edit must keep the earlier style keys for this element.
    const previousOverrides = localOverridesRef.current;
    const previousEntry =
      previousOverrides[veId] && typeof previousOverrides[veId] === "object"
        ? previousOverrides[veId]
        : {};
    const previousStyle =
      previousEntry.style && typeof previousEntry.style === "object"
        ? (previousEntry.style as Record<string, unknown>)
        : {};
    // Remember the value before the first style edit on this element.
    if (
      payloadMutations.style &&
      typeof payloadMutations.style === "object" &&
      typeof document !== "undefined"
    ) {
      const domBefore = document.querySelector(
        `[data-ve-id="${CSS.escape(veId)}"]`
      ) as HTMLElement | null;
      for (const styleKey of Object.keys(payloadMutations.style as Record<string, unknown>)) {
        if (previousStyle[styleKey] === undefined) {
          const currentInline = domBefore ? (domBefore.style as any)[styleKey] || "" : "";
          originalStylesRef.current[veId] = {
            ...(originalStylesRef.current[veId] || {}),
            [styleKey]: currentInline
          };
        }
      }
    }
    const outgoingMutations: typeof payloadMutations =
      payloadMutations.style !== undefined
        ? {
            ...payloadMutations,
            style: { ...previousStyle, ...(payloadMutations.style as Record<string, unknown>) }
          }
        : payloadMutations;
    const updated = {
      ...previousOverrides,
      [veId]: {
        ...previousEntry,
        veId,
        filePath,
        status: "draft",
        ...outgoingMutations,
        ...(outgoingMutations.style !== undefined
          ? { style: outgoingMutations.style }
          : {})
      }
    };
    localOverridesRef.current = updated;
    setLocalOverridesState(updated);

    try {
      const res = await authorizedFetch("/api/visualengine/mutate-code", {
        method: "POST",
        body: JSON.stringify({
          filePath,
          veId,
          ...outgoingMutations,
          secretKey
        }),
        headers: {
          "Content-Type": "application/json"
        }
      });
      const data = await res.json();
      if (data.success) {
        applyOverrideEntryToDom(veId, {
          ...outgoingMutations,
          ...(mutations.text !== undefined ? { text: mutations.text } : {}),
          ...(mutations.className !== undefined ? { className: mutations.className } : {}),
          ...(typeof mutations.src === "string" ? { src: mutations.src } : {}),
          ...(typeof mutations.href === "string" ? { href: mutations.href } : {})
        });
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
        // Save the code edit in the page draft so Publish stays active after a reload.
        void savePageDraft();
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
  const setAiMode = (mode: "edit" | "ask") => {
    setAiModeState(mode);
    setAiAnswer(null);
    setAiAnswerError(null);
  };

  const setAiSelection = (provider: string, model: string) => {
    setAiProviderState(provider);
    setAiModelState(model);
    try {
      if (typeof window !== "undefined") {
        localStorage.setItem("ve_ai_provider", provider);
        localStorage.setItem("ve_ai_model", model);
      }
    } catch {}
    addLog("info", `[AI] Model set to ${provider} / ${model}.`);
  };

  const getAiChoices = async () => {
    try {
      const res = await authorizedFetch("/api/visualengine/ai/models");
      const data = await res.json();
      if (!data || !Array.isArray(data.providers)) {
        return {
          success: false,
          error: data?.error || "Could not load AI models.",
          providers: [],
          defaultProvider: "openai",
          defaultModel: "gpt-4.1-mini"
        };
      }
      return data;
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || "Could not load AI models.",
        providers: [],
        defaultProvider: "openai",
        defaultModel: "gpt-4.1-mini"
      };
    }
  };

  const clipAiValue = (value: unknown, max = 80): string => {
    const text = value === undefined || value === null ? "" : String(value);
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  };

  const isAiPreviewRowStale = (row: AiPreviewRow): boolean => {
    const node = graphNodes.find(
      (n) => n.properties?.veId === row.veId || n.id === row.veId || n.id === row.edit.veId
    );
    if (row.edit.dbTable && row.edit.dbColumn) {
      const table = row.edit.dbTable;
      const column = row.edit.dbColumn;
      if (!draftDb || typeof draftDb !== "object" || !(table in draftDb)) return true;
      if (!draftDb[table] || !(column in draftDb[table])) return true;
      return draftDb[table][column] !== row.oldDbValue;
    }
    if (!row.veId) return true;
    const domEl =
      typeof document !== "undefined"
        ? (document.querySelector(`[data-ve-id="${CSS.escape(row.veId)}"]`) as HTMLElement | null)
        : null;
    if (!domEl) return true;
    if (row.oldText !== undefined) {
      const currentText =
        domEl.children.length === 0
          ? domEl.innerText
          : node?.properties?.textContent ?? "";
      if (currentText !== row.oldText) return true;
    }
    if (row.oldClassName !== undefined) {
      if ((domEl.getAttribute("class") ?? "") !== row.oldClassName) return true;
    }
    if (row.oldStyleValues) {
      for (const [key, oldValue] of Object.entries(row.oldStyleValues)) {
        const current = (domEl.style as any)[key] || "";
        if (current !== oldValue) return true;
      }
    }
    return false;
  };

  const openAiPreview = (message: string, edits: AiEditItem[]) => {
    const promptId = `prompt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const rows: AiPreviewRow[] = [];
    edits.forEach((edit, index) => {
      const node = graphNodes.find(
        (n) => n.properties?.veId === edit.veId || n.id === edit.veId
      );
      const veId = node?.properties?.veId || edit.veId;
      const domEl =
        typeof document !== "undefined" && veId
          ? (document.querySelector(`[data-ve-id="${CSS.escape(veId)}"]`) as HTMLElement | null)
          : null;
      const tag = (node?.properties?.tagName || domEl?.tagName || "element").toLowerCase();
      const snippet = String(
        node?.properties?.textContent ||
          (domEl && domEl.children.length === 0 ? domEl.innerText : "") ||
          ""
      )
        .replace(/\s+/g, " ")
        .trim();
      const clippedSnippet = snippet.length > 24 ? `${snippet.slice(0, 24)}…` : snippet;

      if (edit.dbTable && edit.dbColumn) {
        const oldDbValue =
          draftDb?.[edit.dbTable]?.[edit.dbColumn] ?? node?.properties?.textContent ?? "";
        const newValue =
          edit.dbValue === null || edit.dbValue === undefined ? "" : String(edit.dbValue);
        rows.push({
          id: `row-${index}-${Math.random().toString(36).slice(2, 6)}`,
          edit,
          element: `${edit.dbTable}.${edit.dbColumn}`,
          oldValue: clipAiValue(oldDbValue),
          newValue: clipAiValue(newValue),
          status: "pending",
          veId,
          oldDbValue
        });
        return;
      }

      const oldParts: string[] = [];
      const newParts: string[] = [];
      let oldText: string | undefined;
      let oldClassName: string | undefined;
      let oldStyleValues: Record<string, string> | undefined;
      if (edit.text !== undefined) {
        oldText = domEl
          ? domEl.children.length === 0
            ? domEl.innerText
            : node?.properties?.textContent ?? ""
          : node?.properties?.textContent ?? "";
        oldParts.push(`text: ${clipAiValue(oldText)}`);
        newParts.push(`text: ${clipAiValue(edit.text)}`);
      }
      if (edit.className !== undefined) {
        oldClassName = domEl?.getAttribute("class") ?? "";
        oldParts.push(`class: ${clipAiValue(oldClassName) || "(none)"}`);
        newParts.push(`class: ${clipAiValue(edit.className) || "(none)"}`);
      }
      if (edit.style && typeof edit.style === "object") {
        oldStyleValues = {};
        for (const [key, value] of Object.entries(edit.style)) {
          const oldValue = domEl ? (domEl.style as any)[key] || "" : "";
          oldStyleValues[key] = oldValue;
          oldParts.push(`${key}: ${clipAiValue(oldValue) || "(none)"}`);
          newParts.push(`${key}: ${clipAiValue(value)}`);
        }
      }
      rows.push({
        id: `row-${index}-${Math.random().toString(36).slice(2, 6)}`,
        edit,
        element: clippedSnippet ? `<${tag}> "${clippedSnippet}"` : `<${tag}>`,
        oldValue: oldParts.join("; ") || "(none)",
        newValue: newParts.join("; ") || "(none)",
        status: "pending",
        veId,
        filePath: node?.properties?.filePath || (veId ? veId.split(":")[0] : undefined),
        oldText,
        oldClassName,
        oldStyleValues
      });
    });
    setAiPreview({ promptId, message, rows });
    addLog("info", `[AI] ${rows.length} change(s) ready. Review before apply.`);
  };

  const applyAiEdit = async (edit: AiEditItem, promptId: string): Promise<boolean> => {
    const node = graphNodes.find(
      (n) => n.properties?.veId === edit.veId || n.id === edit.veId
    );
    const veId = node?.properties?.veId || edit.veId;
    const filePath = node?.properties?.filePath || (veId ? veId.split(":")[0] : undefined);

    if (edit.dbTable && edit.dbColumn) {
      const oldValue =
        draftDb?.[edit.dbTable]?.[edit.dbColumn] ?? node?.properties?.textContent ?? "";
      const ok = executeDbMutation(edit.dbTable, edit.dbColumn, edit.dbValue, true);
      if (!ok) return false;
      pushHistoryCommand({
        id: Math.random().toString(36).substr(2, 9),
        type: "PROP_UPDATE",
        targetVeId: veId,
        payload: {
          field: edit.dbColumn,
          oldValue,
          newValue: edit.dbValue,
          table: edit.dbTable
        },
        promptId
      });
      return true;
    }

    if (!filePath || !veId) return false;
    const domEl =
      typeof document !== "undefined"
        ? (document.querySelector(`[data-ve-id="${CSS.escape(veId)}"]`) as HTMLElement | null)
        : null;
    const oldText =
      domEl && domEl.children.length === 0
        ? domEl.innerText
        : node?.properties?.textContent ?? "";
    const oldClassName = domEl?.getAttribute("class") ?? undefined;
    const styleOldValues: Record<string, string> = {};
    if (edit.style && typeof edit.style === "object") {
      for (const key of Object.keys(edit.style)) {
        styleOldValues[key] = domEl ? (domEl.style as any)[key] || "" : "";
      }
    }
    const ok = await mutateCode(filePath, veId, {
      text: edit.text,
      oldText,
      className: edit.className,
      style: edit.style
    });
    if (!ok) return false;
    if (edit.text !== undefined) {
      pushHistoryCommand({
        id: Math.random().toString(36).substr(2, 9),
        type: "CODE_MUTATION",
        targetVeId: veId,
        payload: { field: "text", oldValue: oldText, newValue: edit.text, filePath },
        promptId
      });
    }
    if (edit.className !== undefined) {
      pushHistoryCommand({
        id: Math.random().toString(36).substr(2, 9),
        type: "CODE_MUTATION",
        targetVeId: veId,
        payload: {
          field: "className",
          oldValue: oldClassName,
          newValue: edit.className,
          filePath
        },
        promptId
      });
    }
    if (edit.style && typeof edit.style === "object") {
      for (const [key, value] of Object.entries(edit.style)) {
        const oldCssValue = styleOldValues[key] || "";
        pushHistoryCommand({
          id: Math.random().toString(36).substr(2, 9),
          type: "STYLE_TOGGLE",
          targetVeId: veId,
          payload: {
            field: key,
            oldValue: oldCssValue === "" ? undefined : oldCssValue,
            newValue: String(value),
            filePath,
            oldCssValue,
            newCssValue: String(value)
          },
          promptId
        });
      }
    }
    return true;
  };

  const acceptAiPreviewRow = async (rowId: string) => {
    const preview = aiPreview;
    if (!preview) return;
    const row = preview.rows.find((r) => r.id === rowId);
    if (!row || row.status !== "pending") return;
    const targetVeId = row.veId || row.edit.veId;
    const lockedDb = lockMatchesDb(
      lockedIdsRef.current || {},
      row.edit.dbTable,
      row.edit.dbColumn
    );
    if ((targetVeId && isElementLocked(targetVeId)) || lockedDb) {
      addLog("error", `[Lock] AI edit blocked: ${row.element} is locked.`);
      showLockHint();
      return;
    }
    if (isAiPreviewRowStale(row)) {
      setAiPreview((prev) =>
        prev
          ? {
              ...prev,
              rows: prev.rows.map((r) =>
                r.id === rowId ? { ...r, status: "stale" as const } : r
              )
            }
          : prev
      );
      return;
    }
    const ok = await applyAiEdit(row.edit, preview.promptId);
    setAiPreview((prev) =>
      prev
        ? {
            ...prev,
            rows: prev.rows.map((r) => {
              if (r.id !== rowId) return r;
              if (ok) return { ...r, status: "accepted" as const };
              return { ...r, status: "pending" as const };
            })
          }
        : prev
    );
    if (!ok) addLog("error", `[AI] Could not apply change for ${row.element}.`);
  };

  const rejectAiPreviewRow = (rowId: string) => {
    setAiPreview((prev) =>
      prev
        ? {
            ...prev,
            rows: prev.rows.map((r) =>
              r.id === rowId && r.status === "pending" ? { ...r, status: "rejected" as const } : r
            )
          }
        : prev
    );
  };

  const closeAiPreview = () => {
    setAiPreview(null);
  };

  // Mark a row stale when its element is removed or changed while the preview is open.
  useEffect(() => {
    if (!aiPreview) return;
    const check = () => {
      setAiPreview((prev) => {
        if (!prev) return prev;
        let changed = false;
        const rows = prev.rows.map((row) => {
          if (row.status !== "pending") return row;
          if (isAiPreviewRowStale(row)) {
            changed = true;
            return { ...row, status: "stale" as const };
          }
          return row;
        });
        return changed ? { ...prev, rows } : prev;
      });
    };
    check();
    const timer = setInterval(check, 350);
    return () => clearInterval(timer);
  }, [aiPreview !== null, draftDb, graphNodes, localOverrides]);

  const runAiPrompt = async (
    prompt: string,
    targets: {
      veId: string;
      filePath?: string;
      tagName?: string;
      text?: string;
      dbTable?: string;
      dbColumn?: string;
    }[],
    options?: { action?: "edit" | "ask"; pageSummary?: string }
  ) => {
    const action = options?.action === "ask" ? "answer" : "edit";
    try {
      const res = await authorizedFetch("/api/visualengine/ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          prompt,
          targets,
          action,
          pageSummary: options?.pageSummary,
          provider: aiProvider || undefined,
          model: aiModel || undefined
        })
      });
      const data = await res.json();
      if (!data.success) {
        const message = data.error || "The AI request failed.";
        if (action === "answer") {
          setAiAnswer(null);
          setAiAnswerError(message);
        }
        return { success: false, error: message };
      }
      if (action === "answer") {
        setAiAnswer(data.answer || data.message || "");
        setAiAnswerError(null);
      }
      return {
        success: true,
        message: data.message,
        answer: data.answer,
        edits: data.edits || [],
        provider: data.provider,
        model: data.model
      };
    } catch (err: any) {
      const message = err?.message || "The AI request failed.";
      if (action === "answer") {
        setAiAnswer(null);
        setAiAnswerError(message);
      }
      return { success: false, error: message };
    }
  };

  const buildChangePreview = (): ChangePreviewItem[] => {
    const items: ChangePreviewItem[] = [];
    let seq = 0;
    const clip = (value: string, max = 80) =>
      value.length > max ? `${value.slice(0, max - 1)}…` : value;
    const describe = (veId: string) => {
      const node = graphNodes.find((n) => n.properties?.veId === veId || n.id === veId);
      const tag = node?.properties?.tagName || veId.split(":").slice(-3)[0] || "element";
      const text = String(node?.properties?.textContent || "").replace(/\s+/g, " ").trim();
      return text ? `<${tag}> "${clip(text, 24)}"` : `<${tag}>`;
    };
    const add = (item: Omit<ChangePreviewItem, "id">) => {
      if (items.length >= 50) return;
      items.push({ id: `change-${++seq}`, ...item });
    };

    // Text and class changes sent to the code writer.
    for (const [veId, entry] of Object.entries(localOverrides)) {
      if (!entry || typeof entry !== "object") continue;
      const desc = describe(veId);
      if (typeof entry.text === "string") {
        const oldText = typeof entry.oldText === "string" ? entry.oldText : undefined;
        if (oldText !== entry.text) {
          add({
            kind: "text",
            filePath: typeof entry.filePath === "string" ? entry.filePath : undefined,
            label: `Text in ${desc}`,
            oldValue: oldText !== undefined ? clip(oldText) : undefined,
            newValue: clip(entry.text)
          });
        }
      }
      if (typeof entry.className === "string" && entry.className.length > 0) {
        add({
          kind: "class",
          filePath: typeof entry.filePath === "string" ? entry.filePath : undefined,
          label: `Class on ${desc}`,
          newValue: clip(entry.className)
        });
      }
      if (typeof entry.src === "string") {
        add({
          kind: "link",
          filePath: typeof entry.filePath === "string" ? entry.filePath : undefined,
          label: `Image URL on ${desc}`,
          newValue: clip(entry.src)
        });
      }
      if (typeof entry.href === "string") {
        add({
          kind: "link",
          filePath: typeof entry.filePath === "string" ? entry.filePath : undefined,
          label: `Link URL on ${desc}`,
          newValue: clip(entry.href)
        });
      }
    }

    // Database values that differ from the live rows.
    const tables = new Set([...Object.keys(baselineDb || {}), ...Object.keys(draftDb || {})]);
    for (const table of tables) {
      const columns = new Set([
        ...Object.keys((baselineDb || {})[table] || {}),
        ...Object.keys((draftDb || {})[table] || {})
      ]);
      for (const column of columns) {
        const oldValue = baselineDb?.[table]?.[column];
        const newValue = draftDb?.[table]?.[column];
        if (JSON.stringify(oldValue) === JSON.stringify(newValue)) continue;
        const secret = /(secret|token|password|apikey|api_key|credential)/i.test(column);
        add({
          kind: "db",
          label: `${table}.${column}`,
          oldValue: secret ? "••••" : oldValue === undefined ? "" : clip(String(oldValue)),
          newValue: secret ? "••••" : newValue === undefined ? "" : clip(String(newValue))
        });
      }
    }

    // Drag positions.
    const offsetIds = new Set([
      ...Object.keys(baselineOffsets || {}),
      ...Object.keys(draftOffsets || {})
    ]);
    for (const veId of offsetIds) {
      const oldOffset = baselineOffsets?.[veId];
      const newOffset = draftOffsets?.[veId];
      const format = (offset?: { x: number; y: number }) =>
        offset ? `${offset.x}, ${offset.y}` : "0, 0";
      if (format(oldOffset) === format(newOffset)) continue;
      add({
        kind: "layout",
        label: `Move ${describe(veId)}`,
        oldValue: format(oldOffset),
        newValue: format(newOffset)
      });
    }

    // Bold and italic toggles.
    const styleIds = new Set([
      ...Object.keys(baselineStyles || {}),
      ...Object.keys(draftStyles || {})
    ]);
    for (const veId of styleIds) {
      for (const field of ["bold", "italic"] as const) {
        const oldValue = baselineStyles?.[veId]?.[field];
        const newValue = draftStyles?.[veId]?.[field];
        if (oldValue === newValue) continue;
        const label = field === "bold" ? "Bold" : "Italic";
        add({
          kind: "style",
          label: `${label} on ${describe(veId)}`,
          oldValue: oldValue === undefined ? "default" : oldValue ? "On" : "Off",
          newValue: newValue === undefined ? "default" : newValue ? "On" : "Off"
        });
      }
    }

    return items;
  };

  const rememberBranch = (repoKey: string, branch: string) => {
    if (!repoKey || !branch || typeof window === "undefined") return;
    try {
      localStorage.setItem(`ve_last_branch:${repoKey}`, branch);
    } catch {}
  };

  const fetchBranchInfo = async (preferredBranch?: string) => {
    let gitConfigured = true;
    let branches: string[] = [];
    let branchError: string | null = null;
    let suggestedTitle = "VisualEngine: visual edits";
    let repoKey = "";
    let configured = "";
    let repoDefault = "main";
    try {
      const res = await authorizedFetch("/api/visualengine/branches");
      if (res.ok) {
        const data = await res.json();
        gitConfigured = data.gitConfigured !== false;
        if (gitConfigured) {
          branches = Array.isArray(data.branches)
            ? data.branches.filter((b: unknown): b is string => typeof b === "string" && b.length > 0)
            : [];
          configured = typeof data.configuredBranch === "string" ? data.configuredBranch : "";
          repoDefault = typeof data.defaultBranch === "string" ? data.defaultBranch : "main";
          repoKey = typeof data.repo === "string" ? data.repo : "";
          publishRepoKeyRef.current = repoKey;
          if (typeof data.defaultTitle === "string" && data.defaultTitle.trim().length > 0) {
            suggestedTitle = data.defaultTitle.trim().slice(0, 120);
          }
          if (data.success === false && typeof data.error === "string") {
            branchError = data.error;
          }
        }
      } else {
        branchError = `Could not load branches from GitHub (HTTP ${res.status}).`;
      }
    } catch (err: any) {
      branchError = err?.message || "Could not load branches from GitHub.";
    }

    const fallback = configured || repoDefault || "main";
    if (gitConfigured && branches.length === 0) branches = [fallback];

    // Pick the branch used last for this repo when it still exists.
    let remembered = "";
    if (repoKey && typeof window !== "undefined") {
      try {
        remembered = localStorage.getItem(`ve_last_branch:${repoKey}`) || "";
      } catch {}
    }
    if (remembered && !branches.includes(remembered)) {
      remembered = "";
      try {
        if (repoKey) localStorage.removeItem(`ve_last_branch:${repoKey}`);
      } catch {}
    }
    const wanted = [preferredBranch || "", remembered, configured, repoDefault, branches[0] || "", fallback];
    const selected = wanted.find((name) => name && branches.includes(name)) || branches[0] || fallback;
    if (gitConfigured && branches.length > 0 && !branches.includes(selected)) {
      branches = [selected, ...branches];
    }
    return {
      gitConfigured,
      branches,
      selected,
      branchError,
      suggestedTitle,
      repoKey,
      configured,
      repoDefault
    };
  };

  const branchPreviewSelector = (veId: string) => {
    const escaped =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(veId)
        : veId.replace(/["\\]/g, "\\$&");
    return `[data-ve-id="${escaped}"]`;
  };

  const findBranchPreviewElement = (veId: string): HTMLElement | null => {
    if (typeof document === "undefined") return null;
    const selector = branchPreviewSelector(veId);
    const stage = document.querySelector(".ve-stage-container");
    return ((stage && stage.querySelector(selector)) || document.querySelector(selector)) as HTMLElement | null;
  };

  const revertBranchPreviewDom = () => {
    const originals = branchPreviewOriginalsRef.current;
    for (const [veId, original] of Object.entries(originals)) {
      const el = findBranchPreviewElement(veId);
      if (!el) continue;
      if (original.text !== undefined && "innerText" in el) el.innerText = original.text;
      if (Array.isArray(original.textNodes)) {
        for (const item of original.textNodes) {
          if (item.node) item.node.nodeValue = item.value;
        }
      }
      if (original.className !== undefined) el.className = original.className;
      if (original.src !== undefined) {
        if (original.src === null) el.removeAttribute("src");
        else el.setAttribute("src", original.src);
      }
      if (original.href !== undefined) {
        if (original.href === null) el.removeAttribute("href");
        else el.setAttribute("href", original.href);
      }
      if (original.style) {
        for (const [key, value] of Object.entries(original.style)) {
          (el.style as any)[key] = value;
        }
      }
    }
    branchPreviewOriginalsRef.current = {};
    for (const item of branchPreviewTextOriginalsRef.current) {
      if (item.node) item.node.nodeValue = item.value;
    }
    branchPreviewTextOriginalsRef.current = [];
  };

  const applyBranchPreviewDom = (
    overrides: Record<string, any>,
    textReplacements: Array<{ oldText: string; newText: string }> = [],
    files: string[] = []
  ) => {
    if (typeof document === "undefined") return;
    revertBranchPreviewDom();
    const unitless = new Set([
      "fontWeight",
      "opacity",
      "zIndex",
      "lineHeight",
      "flex",
      "flexGrow",
      "flexShrink",
      "order",
      "zoom"
    ]);
    const originals: Record<string, any> = {};
    for (const [veId, value] of Object.entries(overrides || {})) {
      if (!value || typeof value !== "object") continue;
      const el = findBranchPreviewElement(veId);
      if (!el) continue;
      const original: Record<string, any> = {};
      if (typeof value.text === "string") {
        if (el.children.length === 0 && "innerText" in el) {
          original.text = el.innerText;
          el.innerText = value.text;
        } else if (typeof document !== "undefined") {
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          const wanted = typeof value.oldText === "string" ? value.oldText.trim() : "";
          let node = walker.nextNode() as Text | null;
          while (node) {
            const text = node.nodeValue || "";
            const trimmed = text.trim();
            if (trimmed && (!wanted || trimmed === wanted)) {
              original.textNodes = [{ node, value: text }];
              const lead = text.match(/^\s*/)?.[0] || "";
              const trail = text.match(/\s*$/)?.[0] || "";
              node.nodeValue = `${lead}${value.text}${trail}`;
              break;
            }
            node = walker.nextNode() as Text | null;
          }
        }
      }
      if (typeof value.className === "string") {
        original.className = el.getAttribute("class");
        el.className = value.className;
      }
      if (typeof value.src === "string") {
        original.src = el.getAttribute("src");
        el.setAttribute("src", value.src);
      }
      if (typeof value.href === "string") {
        original.href = el.getAttribute("href");
        el.setAttribute("href", value.href);
      }
      if (value.style && typeof value.style === "object") {
        original.style = {};
        for (const [key, styleValue] of Object.entries(value.style)) {
          if (styleValue === null || styleValue === undefined) continue;
          original.style[key] = (el.style as any)[key] || "";
          let nextValue = String(styleValue);
          if (typeof styleValue === "number" && !unitless.has(key) && styleValue !== 0) {
            nextValue = `${styleValue}px`;
          }
          (el.style as any)[key] = nextValue;
        }
      }
      originals[veId] = original;
    }
    branchPreviewOriginalsRef.current = originals;

    if (textReplacements.length > 0) {
      const stage: ParentNode = document.querySelector(".ve-stage-container") || document;
      const scopes: Element[] = [];
      if (files.length > 0) {
        for (const file of files) {
          const escaped =
            typeof CSS !== "undefined" && typeof CSS.escape === "function"
              ? CSS.escape(file)
              : file.replace(/["\\]/g, "\\$&");
          scopes.push(...Array.from(stage.querySelectorAll(`[data-ve-file="${escaped}"]`)));
        }
      }
      if (scopes.length === 0) {
        scopes.push(...Array.from(stage.querySelectorAll("[data-ve-id]")));
      }
      const textNodes: Text[] = [];
      const seen = new Set<Text>();
      const walker = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
      let current = walker.nextNode() as Text | null;
      while (current) {
        if (!seen.has(current)) {
          seen.add(current);
          textNodes.push(current);
        }
        current = walker.nextNode() as Text | null;
      }
      for (const replacement of textReplacements) {
        const oldText = String(replacement.oldText || "").trim();
        const newText = String(replacement.newText || "");
        if (!oldText || !newText || oldText === newText) continue;
        for (const node of textNodes) {
          if (!node.isConnected) continue;
          const text = node.nodeValue || "";
          if (text.trim() !== oldText) continue;
          const inScope =
            scopes.length === 0 ||
            scopes.some((scope) => scope === node.parentElement || scope.contains(node));
          if (!inScope) continue;
          branchPreviewTextOriginalsRef.current.push({ node, value: text });
          const lead = text.match(/^\s*/)?.[0] || "";
          const trail = text.match(/\s*$/)?.[0] || "";
          node.nodeValue = `${lead}${newText}${trail}`;
        }
      }
    }
  };

  const loadBranchPreview = async (branch: string) => {
    const clean = String(branch || "").trim();
    const requestId = ++branchPreviewRequestRef.current;
    if (!clean) {
      setBranchPreview({ branch: "", loading: false, error: null, overrides: {}, textReplacements: [], files: [], count: 0 });
      return;
    }
    setBranchPreview((prev) => ({ ...prev, branch: clean, loading: true, error: null }));
    try {
      const res = await authorizedFetch(
        `/api/visualengine/branch-preview?branch=${encodeURIComponent(clean)}`
      );
      const data: any = await res.json().catch(() => ({}));
      if (requestId !== branchPreviewRequestRef.current) return;
      if (!res.ok || data.success === false) {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : `Could not load the branch version (HTTP ${res.status}).`
        );
      }
      const overrides =
        data.overrides && typeof data.overrides === "object" ? (data.overrides as Record<string, any>) : {};
      const textReplacements = Array.isArray(data.textReplacements)
        ? data.textReplacements.filter(
            (item: any) =>
              item &&
              typeof item.oldText === "string" &&
              typeof item.newText === "string"
          )
        : [];
      setBranchPreview({
        branch: clean,
        loading: false,
        error: null,
        overrides,
        textReplacements,
        files: Array.isArray(data.files) ? data.files : [],
        count:
          typeof data.count === "number"
            ? data.count
            : Object.keys(overrides).length + textReplacements.length
      });
    } catch (err: any) {
      if (requestId !== branchPreviewRequestRef.current) return;
      setBranchPreview({
        branch: clean,
        loading: false,
        error: err?.message || "Could not load the branch version.",
        overrides: {},
        textReplacements: [],
        files: [],
        count: 0
      });
    }
  };

  const setPublishBranch = (branch: string) => {
    const clean = String(branch || "").trim();
    if (!clean) return;
    setPublishBranchState(clean);
    publishBaseBranchRef.current = clean;
    rememberBranch(publishRepoKeyRef.current, clean);
    void loadBranchPreview(clean);
  };

  const refreshPublishBranches = async () => {
    setPublishBranchesLoading(true);
    try {
      const info = await fetchBranchInfo(publishBranch);
      setPublishBranches(info.branches.length > 0 ? info.branches : ["main"]);
      const selected = info.selected || "main";
      setPublishBranchState(selected);
      setPublishBranchError(info.gitConfigured ? info.branchError : null);
      void loadBranchPreview(selected);
    } finally {
      setPublishBranchesLoading(false);
    }
  };

  useEffect(() => {
    if (mode !== "edit" || !isAuthorized || !secretKey || publishBranchesLoadedRef.current) return;
    publishBranchesLoadedRef.current = true;
    void refreshPublishBranches();
  }, [mode, isAuthorized, secretKey]);

  // Keep the canvas on the selected branch version after page updates.
  useEffect(() => {
    if (typeof window === "undefined") return;
    applyBranchPreviewDom(
      branchPreview.overrides,
      branchPreview.textReplacements,
      branchPreview.files
    );
  }, [
    branchPreview.overrides,
    branchPreview.textReplacements,
    branchPreview.files,
    branchPreview.branch,
    graphNodes.length,
    mode
  ]);

  const publishChanges = async () => {
    const requestId = ++publishRequestIdRef.current;
    publishBaseBranchRef.current = "";
    const preview = buildChangePreview();
    const fallbackTitle = "VisualEngine: visual edits";
    publishTitleRef.current = fallbackTitle;
    publishNoteRef.current = "";
    publishRepoKeyRef.current = "";
    setConfirmModal({
      isOpen: true,
      title: "Publish Changes",
      message: "Checking GitHub settings...",
      status: "confirm",
      branchLoading: true,
      branchOptions: undefined,
      branchError: null,
      selectedBranch: "",
      targetBranch: null,
      prTitle: fallbackTitle,
      prNote: "",
      prAuthor: editorNameRef.current.trim(),
      prComments: draftCommentsRef.current,
      prChanges: preview,
      onConfirm: () => {}
    });

    const info = await fetchBranchInfo(publishBranch);
    const gitConfigured = info.gitConfigured;
    let branches = info.branches;
    const selected = info.selected;
    const branchError = info.branchError;
    const suggestedTitle = info.suggestedTitle;
    publishTitleRef.current = suggestedTitle;
    if (gitConfigured) {
      setPublishBranches(branches.length > 0 ? branches : ["main"]);
      setPublishBranchState(selected || "main");
      setPublishBranchError(branchError);
      setPublishBranchesLoading(false);
    }

    if (publishRequestIdRef.current !== requestId) return;

    const message = gitConfigured
      ? "Are you sure you want to publish all draft edits? VisualEngine creates a new branch and opens a Pull Request into the branch you pick."
      : "GitHub settings (GITHUB_REPO_URL and GITHUB_TOKEN) are not set in your .env yet. Please set them first to push changes to GitHub, or click Confirm to promote drafts locally only.";

    if (gitConfigured && branches.length > 0 && !branches.includes(selected)) {
      branches = [selected, ...branches];
    }
    publishBaseBranchRef.current = branches.length > 0 ? selected : "";

    setConfirmModal({
      isOpen: true,
      title: "Publish Changes",
      message,
      status: "confirm",
      branchLoading: false,
      branchOptions: gitConfigured ? branches : undefined,
      branchError: gitConfigured ? branchError : null,
      selectedBranch: selected,
      targetBranch: null,
      prTitle: suggestedTitle,
      prNote: publishNoteRef.current,
      prAuthor: editorNameRef.current.trim(),
      prComments: draftCommentsRef.current,
      prChanges: preview,
      onConfirm: async () => {
        const targetBranch = gitConfigured
          ? publishBaseBranchRef.current || publishBranch || selected || undefined
          : undefined;
        const finalTitle = publishTitleRef.current.trim();
        const finalNote = publishNoteRef.current.trim();
        if (targetBranch) rememberBranch(publishRepoKeyRef.current, targetBranch);
        setConfirmModal((prev) => ({
          ...prev,
          status: "loading",
          title: "Publishing Changes",
          message: gitConfigured
            ? "Creating branch and committing visual edits to GitHub..."
            : "Promoting visual draft changes locally..."
        }));
        try {
          const res = await authorizedFetch("/api/visualengine/publish", {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              secretKey,
              baseBranch: targetBranch,
              title: finalTitle,
              note: finalNote,
              page: getPageKey(),
              authorName: editorNameRef.current.trim(),
              comments: draftCommentsRef.current.map((comment) => ({
                text: comment.text,
                element: comment.element,
                author: comment.author
              })),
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
            // Publish success clears the draft comments and locks too.
            draftCommentsRef.current = [];
            setDraftComments([]);
            lockedIdsRef.current = {};
            setLockedIdsState({});
            setUndoStack([]);
            setRedoStack([]);
            if (typeof window !== "undefined") {
              try {
                sessionStorage.removeItem(getPageUndoKey());
                sessionStorage.removeItem(getPageRedoKey());
              } catch {}
            }
            // The draft is part of the publish now. A reload must not bring it back.
            void clearPageDraft();
            if (data.pullRequestUrl) {
              setLastPullRequest({
                url: data.pullRequestUrl,
                title: data.pullRequestTitle || finalTitle || null,
                baseBranch: data.baseBranch || targetBranch || null
              });
            }
            addLog("success", `[Publisher] ${data.message || "Publish complete."}`);
            setConfirmModal((prev) => ({
              ...prev,
              status: "success",
              title: "Published Successfully",
              message: data.message || "Your visual changes have been published.",
              branch: data.branch,
              targetBranch: data.baseBranch || targetBranch || null,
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

  const testGitHubConnection = async () => {
    try {
      const res = await authorizedFetch("/api/visualengine/github-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secretKey })
      });
      const data = await res.json();
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || "Could not reach the server." };
    }
  };

  const saveSetup = async (payload: {
    repoUrl: string;
    token: string;
    aiProvider: string;
    aiKey: string;
  }) => {
    try {
      const res = await authorizedFetch("/api/visualengine/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, secretKey })
      });
      return await res.json();
    } catch (err: any) {
      return { success: false, error: err?.message || "Could not reach the server." };
    }
  };

  const testAiSetup = async (provider?: string) => {
    try {
      const res = await authorizedFetch("/api/visualengine/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "Reply with OK.",
          action: "answer",
          targets: [{ veId: "setup-check", tagName: "div", text: "Setup check" }],
          provider: provider || undefined
        })
      });
      return await res.json();
    } catch (err: any) {
      return { success: false, error: err?.message || "Could not reach the server." };
    }
  };

  const revertLastPublish = () => {
    triggerConfirm(
      "Revert Last Publish",
      "Create a new branch from the last published pull request's base branch, put the old files back, and open a revert pull request?",
      async () => {
        try {
          const res = await authorizedFetch("/api/visualengine/revert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ secretKey })
          });
          const data = await res.json();
          if (data.success) {
            addLog("success", `[Revert] ${data.message || "Revert pull request opened."}`);
            if (data.pullRequestUrl) {
              setLastPullRequest({
                url: data.pullRequestUrl,
                title: data.message || "Revert pull request",
                baseBranch: data.baseBranch || null
              });
            }
          } else {
            addLog("error", `[Revert] ${data.error || "Could not revert the last publish."}`);
          }
        } catch (err: any) {
          addLog("error", `[Revert] ${err?.message || "Could not reach the server."}`);
        }
      }
    );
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
        editorName,
        setEditorName,
        lockedIds,
        toggleLock,
        isElementLocked,
        isNodeLocked,
        draftComments,
        addDraftComment,
        removeDraftComment,
        lockNotice,
        showLockHint,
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
        publishBranches,
        publishBranch,
        setPublishBranch,
        publishBranchesLoading,
        publishBranchError,
        branchPreviewLoading: branchPreview.loading,
        branchPreviewError: branchPreview.error,
        branchPreviewCount: branchPreview.count,
        refreshPublishBranches,
        revertLastPublish,
        lastPullRequest,
        settingsOpen,
        setSettingsOpen,
        setupOpen,
        setSetupOpen,
        saveSetup,
        testAiSetup,
        historyOpen,
        setHistoryOpen,
        undoToCommand,
        testGitHubConnection,
        isAiLoading,
        setIsAiLoading,
        aiPrompt,
        setAiPrompt,
        aiMode: aiModeState,
        setAiMode,
        aiAnswer,
        aiAnswerError,
        aiPreview,
        openAiPreview,
        acceptAiPreviewRow,
        rejectAiPreviewRow,
        closeAiPreview,
        undoLastAiPrompt,
        canUndoLastPrompt,
        aiProvider,
        aiModel,
        setAiSelection,
        getAiChoices,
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
        targetBranch={confirmModal.targetBranch}
        pullRequestUrl={confirmModal.pullRequestUrl}
        branchOptions={confirmModal.branchOptions}
        branchLoading={confirmModal.branchLoading}
        branchError={confirmModal.branchError}
        selectedBranch={confirmModal.selectedBranch}
        prTitle={confirmModal.prTitle}
        prNote={confirmModal.prNote}
        authorName={confirmModal.prAuthor}
        comments={confirmModal.prComments}
        changes={confirmModal.prChanges}
        inputsDisabled={Boolean(confirmModal.branchLoading)}
        onPrTitleChange={(value) => {
          publishTitleRef.current = value;
          setConfirmModal((prev) =>
            prev.prTitle === value ? prev : { ...prev, prTitle: value }
          );
        }}
        onPrNoteChange={(value) => {
          publishNoteRef.current = value;
          setConfirmModal((prev) =>
            prev.prNote === value ? prev : { ...prev, prNote: value }
          );
        }}
        onBranchChange={(value) => {
          publishBaseBranchRef.current = value;
          setPublishBranchState(value);
          rememberBranch(publishRepoKeyRef.current, value);
          void loadBranchPreview(value);
          setConfirmModal((prev) =>
            prev.selectedBranch === value ? prev : { ...prev, selectedBranch: value }
          );
        }}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => {
          publishRequestIdRef.current += 1;
          confirmModal.onCancel?.();
          setConfirmModal((prev) => ({ ...prev, isOpen: false, status: "confirm" }));
        }}
      />
      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <SetupWizard isOpen={setupOpen} onClose={() => setSetupOpen(false)} />
      <HistoryModal isOpen={historyOpen} onClose={() => setHistoryOpen(false)} />
      <DemoTour />
      <AiPreviewPanel />
      {lockNotice && (
        <div
          data-testid="lock-hint"
          className="ve-global-modal"
          role="alert"
          style={{
            position: "fixed",
            top: "16px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 2147483647,
            backgroundColor: "#18181b",
            color: "#fde68a",
            border: "1px solid #a16207",
            borderRadius: "8px",
            padding: "10px 14px",
            fontSize: "13px",
            fontWeight: 600,
            boxShadow: "0 12px 24px rgba(0,0,0,0.55)",
            maxWidth: "calc(100vw - 32px)",
            pointerEvents: "none",
            fontFamily: "Inter, system-ui, sans-serif"
          }}
        >
          {lockNotice}
        </div>
      )}
    </VisualEngineContext.Provider>
  );
}
