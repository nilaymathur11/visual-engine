export interface JsonPatchOperation {
  op: "add" | "remove" | "replace";
  path: string;
  value?: any;
}

export class CommandHistoryManager {
  private undoStack: JsonPatchOperation[][] = [];
  private redoStack: JsonPatchOperation[][] = [];

  constructor() {}

  push(patches: JsonPatchOperation[]) {
    this.undoStack.push(patches);
    this.redoStack = []; // Clear redo stack on new actions
  }

  undo(): JsonPatchOperation[] | null {
    const patches = this.undoStack.pop();
    if (patches) {
      this.redoStack.push(patches);
      return patches;
    }
    return null;
  }

  redo(): JsonPatchOperation[] | null {
    const patches = this.redoStack.pop();
    if (patches) {
      this.undoStack.push(patches);
      return patches;
    }
    return null;
  }

  clear() {
    this.undoStack = [];
    this.redoStack = [];
  }

  getUndoStack(): JsonPatchOperation[][] {
    return this.undoStack;
  }

  getRedoStack(): JsonPatchOperation[][] {
    return this.redoStack;
  }
}

export function applyPatches(obj: any, patches: JsonPatchOperation[]): any {
  // Deep copy the original object
  const newObj = JSON.parse(JSON.stringify(obj));
  for (const patch of patches) {
    applySinglePatch(newObj, patch);
  }
  return newObj;
}

function applySinglePatch(obj: any, patch: JsonPatchOperation): void {
  const parts = patch.path.split("/").filter((p) => p !== "");
  if (parts.length === 0) return;

  let current = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (!(part in current)) {
      current[part] = {};
    }
    current = current[part];
  }

  const lastPart = parts[parts.length - 1];
  if (patch.op === "add" || patch.op === "replace") {
    current[lastPart] = patch.value;
  } else if (patch.op === "remove") {
    delete current[lastPart];
  }
}
