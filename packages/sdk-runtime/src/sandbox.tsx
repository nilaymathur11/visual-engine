import React, { createContext, useContext, useState, useEffect } from "react";
import { CommandHistoryManager, JsonPatchOperation, applyPatches } from "./history.js";

export interface VESandboxContextType {
  historyManager: CommandHistoryManager;
  patches: JsonPatchOperation[];
  db: any;
  offsets: Record<string, { x: number; y: number }>;
  applyMutation: (patch: JsonPatchOperation) => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
}

export const VESandboxContext = createContext<VESandboxContextType | null>(null);

export function useVESandbox() {
  const context = useContext(VESandboxContext);
  if (!context) {
    throw new Error("useVESandbox must be used within a VESandboxBoundary");
  }
  return context;
}

interface VESandboxBoundaryProps {
  children: React.ReactNode;
  initialDb: any;
  initialOffsets: Record<string, { x: number; y: number }>;
  onSave?: (db: any, offsets: Record<string, { x: number; y: number }>) => void;
}

export function VESandboxBoundary({
  children,
  initialDb,
  initialOffsets,
  onSave
}: VESandboxBoundaryProps) {
  const [historyManager] = useState(() => new CommandHistoryManager());
  const [db, setDb] = useState(initialDb);
  const [offsets, setOffsets] = useState(initialOffsets);
  const [patches, setPatches] = useState<JsonPatchOperation[]>([]);

  // Update states if initial values change from host app
  useEffect(() => {
    setDb(initialDb);
  }, [initialDb]);

  useEffect(() => {
    setOffsets(initialOffsets);
  }, [initialOffsets]);

  const applyMutation = (patch: JsonPatchOperation) => {
    historyManager.push([patch]);
    setPatches(historyManager.getUndoStack().flat());

    if (patch.path.startsWith("/db/")) {
      const parts = patch.path.split("/").slice(2); // e.g., ["user", "username"]
      if (parts.length === 2) {
        const [table, field] = parts;
        setDb((prev: any) => ({
          ...prev,
          [table]: {
            ...prev[table],
            [field]: patch.value
          }
        }));
      }
    } else if (patch.path.startsWith("/offsets/")) {
      const cardId = patch.path.split("/")[2];
      setOffsets((prev) => ({
        ...prev,
        [cardId]: patch.value
      }));
    }
  };

  const undo = () => {
    const undone = historyManager.undo();
    if (undone) {
      rebuildStateFromHistory();
    }
  };

  const redo = () => {
    const redone = historyManager.redo();
    if (redone) {
      rebuildStateFromHistory();
    }
  };

  const reset = () => {
    historyManager.clear();
    setPatches([]);
    setDb(initialDb);
    setOffsets(initialOffsets);
  };

  const rebuildStateFromHistory = () => {
    let currentDb = JSON.parse(JSON.stringify(initialDb));
    let currentOffsets = JSON.parse(JSON.stringify(initialOffsets));

    const activePatches = historyManager.getUndoStack().flat();
    setPatches(activePatches);

    for (const patch of activePatches) {
      if (patch.path.startsWith("/db/")) {
        const parts = patch.path.split("/").slice(2);
        if (parts.length === 2) {
          const [table, field] = parts;
          currentDb = {
            ...currentDb,
            [table]: {
              ...currentDb[table],
              [field]: patch.value
            }
          };
        }
      } else if (patch.path.startsWith("/offsets/")) {
        const cardId = patch.path.split("/")[2];
        currentOffsets = {
          ...currentOffsets,
          [cardId]: patch.value
        };
      }
    }

    setDb(currentDb);
    setOffsets(currentOffsets);
  };

  return (
    <VESandboxContext.Provider
      value={{
        historyManager,
        patches,
        db,
        offsets,
        applyMutation,
        undo,
        redo,
        reset
      }}
    >
      {children}
    </VESandboxContext.Provider>
  );
}
