import type React from "react";

export interface UserContext {
  role: string;
  username?: string;
  [key: string]: any;
}

export interface ValidationResult {
  allowed: boolean;
  reason?: string;
}

export interface MinimalGraphNode {
  id: string;
  type: string;
  properties: Record<string, any>;
}

export interface MinimalGraphEdge {
  from: string;
  to: string;
  type: string;
}

export interface DraftStyle {
  bold?: boolean;
  italic?: boolean;
  color?: string;
  backgroundColor?: string;
}

export interface VisualCommand {
  id: string;
  type: "PROP_UPDATE" | "LAYOUT_DRAG" | "TOGGLE_DATABASE" | "CODE_MUTATION" | "STYLE_TOGGLE";
  targetVeId: string;
  payload: {
    field: string;
    oldValue: any;
    newValue: any;
    table?: string;
    filePath?: string;
    /** CSS property value before and after a style toggle, for code writes. */
    oldCssValue?: string;
    newCssValue?: string;
  };
  /** Time the change was made, in milliseconds. */
  timestamp?: number;
  /** All changes from one AI prompt share this id. */
  promptId?: string;
  /** Name of the editor who made the change. */
  author?: string;
}

/** A lock on one element or one file path, kept in the page draft. */
export interface DraftLock {
  locked: true;
  veId: string;
  filePath?: string;
  dbTable?: string;
  dbColumn?: string;
  scope?: "id" | "path";
  label?: string;
  lockedBy?: string;
  lockedAt?: number;
}

/** A short draft comment tied to one element. */
export interface DraftComment {
  id: string;
  veId: string;
  element?: string;
  text: string;
  author?: string;
  createdAt?: number;
}

export type AiMode = "edit" | "ask";

export interface AiEditItem {
  veId: string;
  text?: string;
  className?: string;
  style?: Record<string, string | number>;
  dbTable?: string;
  dbColumn?: string;
  dbValue?: string | number | boolean | null;
}

export interface AiPreviewRow {
  id: string;
  edit: AiEditItem;
  element: string;
  oldValue: string;
  newValue: string;
  status: "pending" | "accepted" | "rejected" | "stale";
  veId?: string;
  filePath?: string;
  oldText?: string;
  oldClassName?: string;
  oldStyleValues?: Record<string, string>;
  oldDbValue?: any;
}

export interface AiPreviewState {
  promptId: string;
  message: string;
  rows: AiPreviewRow[];
}

export interface AiProviderChoice {
  id: string;
  label: string;
  models: string[];
}

export interface AiChoices {
  success?: boolean;
  configured?: boolean;
  defaultProvider: string;
  defaultModel: string;
  providers: AiProviderChoice[];
  error?: string;
}

export interface LogEntry {
  type: "info" | "warn" | "error" | "success";
  text: string;
  time: string;
  /** Name of the editor who made the change. */
  author?: string;
}

export interface VisualEngineContextType {
  canvasViewport: "responsive" | "desktop" | "tablet" | "mobile";
  setCanvasViewport: (viewport: "responsive" | "desktop" | "tablet" | "mobile") => void;
  mode: "preview" | "edit";
  setMode: (mode: "preview" | "edit") => void;
  isAuthorized: boolean;
  secretKey: string | null;
  setSecretKey: (key: string | null) => void;
  selectedRole: string;
  setSelectedRole: (role: string) => void;
  /** Name shown in logs, history, drafts and the pull request body. */
  editorName: string;
  setEditorName: (name: string) => void;
  /** Element and path locks stored in the page draft. */
  lockedIds: Record<string, DraftLock>;
  toggleLock: (node: any) => void;
  isElementLocked: (veId: string) => boolean;
  isNodeLocked: (node: any) => boolean;
  /** Short comments stored in the page draft. */
  draftComments: DraftComment[];
  addDraftComment: (veId: string, element: string, text: string) => void;
  removeDraftComment: (id: string) => void;
  /** Short notice shown when a locked element blocks an edit. */
  lockNotice: string | null;
  showLockHint: (message?: string) => void;
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  intersectedNodes: string[];
  setIntersectedNodes: (nodes: string[]) => void;
  graphNodes: any[];
  setGraphNodes: React.Dispatch<React.SetStateAction<any[]>>;
  graphEdges: any[];
  setGraphEdges: React.Dispatch<React.SetStateAction<any[]>>;
  draftDb: any;
  setDraftDb: React.Dispatch<React.SetStateAction<any>>;
  draftOffsets: Record<string, { x: number; y: number }>;
  setDraftOffsets: React.Dispatch<React.SetStateAction<Record<string, { x: number; y: number }>>>;
  draftStyles: Record<string, DraftStyle>;
  setDraftStyles: React.Dispatch<React.SetStateAction<Record<string, DraftStyle>>>;
  executeDbMutation: (table: string, field: string, value: any, silent?: boolean) => boolean;
  pushHistoryCommand: (command: VisualCommand) => void;
  undoStack: VisualCommand[];
  redoStack: VisualCommand[];
  handleUndo: () => void;
  handleRedo: () => void;
  handleContextualUndo: () => void;
  handleContextualRedo: () => void;
  canContextualUndo: boolean;
  canContextualRedo: boolean;
  editLogs: LogEntry[];
  addLog: (type: "info" | "warn" | "error" | "success", text: string) => void;
  triggerConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    onCancel?: () => void
  ) => void;
  hasChanges: boolean;
  saveChanges: (skipConfirm?: boolean) => void;
  discardChanges: (skipConfirm?: boolean) => void;
  isAiLoading: boolean;
  setIsAiLoading: (loading: boolean) => void;
  aiPrompt: string;
  setAiPrompt: (prompt: string) => void;
  aiMode: AiMode;
  setAiMode: (mode: AiMode) => void;
  aiAnswer: string | null;
  aiAnswerError: string | null;
  aiPreview: AiPreviewState | null;
  openAiPreview: (message: string, edits: AiEditItem[]) => void;
  acceptAiPreviewRow: (rowId: string) => Promise<void>;
  rejectAiPreviewRow: (rowId: string) => void;
  closeAiPreview: () => void;
  undoLastAiPrompt: () => Promise<void>;
  canUndoLastPrompt: boolean;
  aiProvider: string;
  aiModel: string;
  setAiSelection: (provider: string, model: string) => void;
  getAiChoices: () => Promise<AiChoices>;
  isLexicalEdit: boolean;
  setIsLexicalEdit: (edit: boolean) => void;
  editorHeight: number;
  setEditorHeight: React.Dispatch<React.SetStateAction<number>>;
  focusedOldValue: any;
  setFocusedOldValue: (val: any) => void;
  popupPositionMode: "above" | "below";
  setPopupPositionMode: (mode: "above" | "below") => void;
  marqueeRect: { left: number; top: number; width: number; height: number } | null;
  setMarqueeRect: (
    rect: { left: number; top: number; width: number; height: number } | null
  ) => void;
  showAiPopup: boolean;
  setShowAiPopup: (show: boolean) => void;
  aiPopupPosition: { x: number; y: number } | null;
  setAiPopupPosition: (pos: { x: number; y: number } | null) => void;
  mutateCode: (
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
  ) => Promise<boolean>;
  publishChanges: () => void;
  /** Base branches loaded from GitHub for the publish target. */
  publishBranches: string[];
  publishBranch: string;
  setPublishBranch: (branch: string) => void;
  publishBranchesLoading: boolean;
  publishBranchError: string | null;
  /** True while the selected branch version loads for the canvas. */
  branchPreviewLoading: boolean;
  branchPreviewError: string | null;
  /** Number of visual changes applied from the selected branch. */
  branchPreviewCount: number;
  refreshPublishBranches: () => Promise<void>;
  /** Reverts the last published pull request for this tenant. */
  revertLastPublish: () => void;
  /** The pull request opened by the last publish in this session. */
  lastPullRequest: { url: string; title?: string | null; baseBranch?: string | null } | null;
  /** Studio settings panel open state. */
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  /** Setup wizard panel open state. */
  setupOpen: boolean;
  setSetupOpen: (open: boolean) => void;
  /** Saves setup values on localhost or returns copy mode on a deployed host. Never returns secrets. */
  saveSetup: (payload: {
    repoUrl: string;
    token: string;
    aiProvider: string;
    aiKey: string;
  }) => Promise<{
    success: boolean;
    saved?: boolean;
    written?: boolean;
    mode?: "local" | "copy";
    file?: string;
    keys?: string[];
    message?: string;
    field?: string;
    error?: string;
  }>;
  /** Sends one small AI prompt to check the server AI setup. */
  testAiSetup: (provider?: string) => Promise<{
    success: boolean;
    answer?: string;
    message?: string;
    error?: string;
    provider?: string;
    model?: string;
  }>;
  /** History panel open state. */
  historyOpen: boolean;
  setHistoryOpen: (open: boolean) => void;
  /** Undo one change and every change after it. */
  undoToCommand: (commandId: string) => void;
  /** Asks the server to check the GitHub token and repository. Never returns the token. */
  testGitHubConnection: () => Promise<{
    success: boolean;
    configured?: boolean;
    ok?: boolean;
    repo?: string;
    defaultBranch?: string;
    configuredBranch?: string;
    branchCount?: number;
    error?: string;
  }>;
  /**
   * Sends the selected elements and the user's words to the AI route on the
   * server. The AI key stays on the server and never reaches this code.
   */
  runAiPrompt: (
    prompt: string,
    targets: {
      veId: string;
      filePath?: string;
      tagName?: string;
      text?: string;
      dbTable?: string;
      dbColumn?: string;
    }[],
    options?: { action?: AiMode; pageSummary?: string }
  ) => Promise<{
    success: boolean;
    message?: string;
    answer?: string;
    edits?: AiEditItem[];
    provider?: string;
    model?: string;
    error?: string;
  }>;
}
