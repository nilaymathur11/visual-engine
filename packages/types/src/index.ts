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
  };
}

export interface LogEntry {
  type: "info" | "warn" | "error" | "success";
  text: string;
  time: string;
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
  draftStyles: Record<string, { bold?: boolean; italic?: boolean }>;
  setDraftStyles: React.Dispatch<
    React.SetStateAction<Record<string, { bold?: boolean; italic?: boolean }>>
  >;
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
    mutations: { text?: string; oldText?: string; className?: string; style?: Record<string, unknown> }
  ) => Promise<boolean>;
  publishChanges: () => void;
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
    }[]
  ) => Promise<{
    success: boolean;
    message?: string;
    edits?: {
      veId: string;
      text?: string;
      className?: string;
      style?: Record<string, string | number>;
      dbTable?: string;
      dbColumn?: string;
      dbValue?: string | number | boolean | null;
    }[];
    error?: string;
  }>;
}
