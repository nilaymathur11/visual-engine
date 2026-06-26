import React, { useState, useEffect } from "react";
import { VisualEngineGuardrails } from "@visualengine/shared";
import type { UserContext } from "@visualengine/shared";
import { VisualCommand, LogEntry } from "@visualengine/types";
import { VisualEngineContext } from "./context/VisualEngineContext";
import { ConfirmModal } from "./components/ConfirmModal";

export interface VisualEngineProviderProps {
  children: React.ReactNode;
  db: any;
  setDb: (db: any) => void;
  offsets: Record<string, { x: number; y: number }>;
  setOffsets: (offsets: Record<string, { x: number; y: number }>) => void;
  cardOrder?: string[];
  setCardOrder?: (order: string[]) => void;
}

export function VisualEngineProvider({
  children,
  db,
  setDb,
  offsets,
  setOffsets
}: VisualEngineProviderProps) {
  const [mode, setMode] = useState<"preview" | "edit">("edit");
  const [selectedRole, setSelectedRole] = useState<string>("admin");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [intersectedNodes, setIntersectedNodes] = useState<string[]>([]);
  const [graphNodes, setGraphNodes] = useState<any[]>([]);
  const [graphEdges, setGraphEdges] = useState<any[]>([]);

  // Draft state buffers
  const [draftDb, setDraftDb] = useState<any>(db);
  const [draftOffsets, setDraftOffsets] =
    useState<Record<string, { x: number; y: number }>>(offsets);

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
  const [undoStack, setUndoStack] = useState<VisualCommand[]>([]);
  const [redoStack, setRedoStack] = useState<VisualCommand[]>([]);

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
    onConfirm: () => void;
    onCancel?: () => void;
  }>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => {}
  });

  // Sync draft states on host updates
  useEffect(() => {
    setDraftDb(db);
  }, [db]);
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
    const targetNode =
      graphNodes.find((n) => n.id === selectedNodeId) ||
      graphNodes.find((n) => n.properties.veId === selectedNodeId) ||
      graphNodes.find((n) => n.properties.dbColumn === field);

    if (!targetNode) return false;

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

    setDraftDb((prev: any) => ({
      ...prev,
      [table]: {
        ...prev[table],
        [field]: value
      }
    }));

    if (!silent) {
      addLog("success", `Draft Database updated: SET [${table}.${field}] = ${value}`);
    }
    return true;
  };

  const pushHistoryCommand = (command: VisualCommand) => {
    setUndoStack((prev) => [...prev, command]);
    setRedoStack([]);
  };

  const applyCommandInverse = (command: VisualCommand) => {
    if (command.type === "PROP_UPDATE" || command.type === "TOGGLE_DATABASE") {
      const { field, oldValue } = command.payload;
      const dbNode = graphNodes.find(
        (n) => n.id === command.targetVeId || n.properties.veId === command.targetVeId
      );
      const table = dbNode?.properties.dbTable || "user";
      setDraftDb((prev: any) => ({
        ...prev,
        [table]: {
          ...prev[table],
          [field]: oldValue
        }
      }));
    } else if (command.type === "LAYOUT_DRAG") {
      const { field, oldValue } = command.payload;
      setDraftOffsets((prev) => ({
        ...prev,
        [field]: oldValue
      }));
    }
  };

  const applyCommandForward = (command: VisualCommand) => {
    if (command.type === "PROP_UPDATE" || command.type === "TOGGLE_DATABASE") {
      const { field, newValue } = command.payload;
      const dbNode = graphNodes.find(
        (n) => n.id === command.targetVeId || n.properties.veId === command.targetVeId
      );
      const table = dbNode?.properties.dbTable || "user";
      setDraftDb((prev: any) => ({
        ...prev,
        [table]: {
          ...prev[table],
          [field]: newValue
        }
      }));
    } else if (command.type === "LAYOUT_DRAG") {
      const { field, newValue } = command.payload;
      setDraftOffsets((prev) => ({
        ...prev,
        [field]: newValue
      }));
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

  const handleContextualUndo = () => {
    const getCommandVeId = (cmd: VisualCommand) => {
      if (cmd.type === "LAYOUT_DRAG") {
        if (cmd.payload.field === "card-header") return "node:component:PremiumDashboard";
        if (cmd.payload.field === "card-checklist")
          return "node:jsx:PremiumDashboard:checkbox:8:11";
        if (cmd.payload.field === "card-password") return "node:jsx:PremiumDashboard:password:9:11";
      }
      return cmd.targetVeId;
    };

    const index = [...undoStack]
      .reverse()
      .findIndex((cmd) => intersectedNodes.includes(getCommandVeId(cmd)));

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
    const getCommandVeId = (cmd: VisualCommand) => {
      if (cmd.type === "LAYOUT_DRAG") {
        if (cmd.payload.field === "card-header") return "node:component:PremiumDashboard";
        if (cmd.payload.field === "card-checklist")
          return "node:jsx:PremiumDashboard:checkbox:8:11";
        if (cmd.payload.field === "card-password") return "node:jsx:PremiumDashboard:password:9:11";
      }
      return cmd.targetVeId;
    };

    const index = [...redoStack]
      .reverse()
      .findIndex((cmd) => intersectedNodes.includes(getCommandVeId(cmd)));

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
    JSON.stringify(db) !== JSON.stringify(draftDb) ||
    JSON.stringify(offsets) !== JSON.stringify(draftOffsets);

  const saveChanges = () => {
    triggerConfirm(
      "Save All Changes",
      "Are you sure you want to save all visual draft changes to the database and layout config?",
      () => {
        setDb(draftDb);
        setOffsets(draftOffsets);
        addLog("success", "Saved changes! Committed draft transaction.");
      }
    );
  };

  const discardChanges = () => {
    triggerConfirm(
      "Discard Draft Changes",
      "Are you sure you want to discard all visual draft changes?",
      () => {
        setDraftDb(db);
        setDraftOffsets(offsets);
        addLog("warn", "Discarded draft changes.");
      }
    );
  };

  return (
    <VisualEngineContext.Provider
      value={{
        mode,
        setMode,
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
        executeDbMutation,
        pushHistoryCommand,
        undoStack,
        redoStack,
        handleUndo,
        handleRedo,
        handleContextualUndo,
        handleContextualRedo,
        editLogs,
        addLog,
        triggerConfirm,
        hasChanges,
        saveChanges,
        discardChanges,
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
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </VisualEngineContext.Provider>
  );
}
