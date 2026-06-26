# VisualEngine Runtime SDK Architecture Specification

This document details the architectural design of `@visualengine/sdk-runtime`. The SDK operates within the client application, enabling interactive visual editing, layout inspections, and real-time state manipulation when connected to the VisualEngine Studio, while remaining inert and lightweight in production environments.

---

## 1. Core SDK Architecture

To guarantee zero impact on standard site performance, the SDK employs a **two-stage bootstrap loader** and **global event delegation**.

```mermaid
graph TD
    A[App Entry: SDK Import] --> B{Is Studio Iframe or Dev Query Param?}
    B -->|No| C[Production Path: Loader Inert & Exited]
    B -->|Yes| D[Development Path: Load Edit Engine dynamic bundle]

    subgraph Edit Mode Engine (Dynamic Bundle)
        D --> E[Global Event Delegator]
        D --> F[React DOM / Fiber Inspector]
        D --> G[Canvas Overlay Renderer]
        D --> H[Command History Manager (Undo/Redo)]
        D --> I[Iframe postMessage Channel]
    end

    E -->|Captures Mouseover/Click| F
    F -->|Resolves data-ve-id & React Node| G
    G -->|Render absolute highlight frame| C1[Browser Canvas]
    I -->|Sync State & Actions| J[VisualEngine Studio Host]
```

---

## 2. Bootstrapping & Performance Optimizations

### Zero-Overhead Production Path

The primary bundle size is restricted using dynamic code-splitting.

- **The Loader (`index.ts`)**: A light-weight wrapper (~1.2KB) checking:
  1. If `window.self !== window.top` (running inside the Studio iframe).
  2. If the URL contains `?_ve_mode=edit`.
  3. If a preview cookie `ve_preview_session` is present.
- If none match, execution halts. The visual framework is tree-shaken and excluded from the user's primary bundle.
- If matching, the loader asynchronously downloads the edit engine:
  `import('./engine').then(m => m.bootstrapEditEngine())`

### Interaction Performance & Event Delegation

- **Event Listeners**: We do not add event listeners to individual DOM elements. Instead, the SDK registers single event listeners at the document root (`document.body.addEventListener`) for `mouseover`, `mouseout`, and `click`.
- **Reflow Avoidance**: Highlighting elements by modifying their border styles triggers page-wide layout recalculations. The SDK avoids this by drawing an absolute-positioned overlay (`<div id="ve-overlay-container">`) at the root of the document, matching targets via `getBoundingClientRect()` within a `requestAnimationFrame` loop.

---

## 3. Core Engine Systems

### A. Iframe Security & Authentication Channel

The SDK uses `window.postMessage` to communicate with the host visual editor canvas securely.

```typescript
class SecureChannel {
  private hostOrigin: string = "https://studio.visualengine.com";
  private isAuthorized = false;
  private isPlanExpired = false;

  constructor() {
    window.addEventListener("message", this.handleMessage.bind(this));
  }

  public sendMessage(type: string, payload: any) {
    if (!this.isAuthorized || this.isPlanExpired) return;
    window.parent.postMessage({ source: "ve-sdk", type, payload }, this.hostOrigin);
  }

  private handleMessage(event: MessageEvent) {
    if (event.origin !== this.hostOrigin) return; // Verify origin

    const { type, payload } = event.data;
    if (type === "HANDSHAKE_INIT") {
      this.validateSession(payload.token, payload.apiKey).then((res) => {
        this.isAuthorized = res.authorized;
        this.isPlanExpired = res.status === "EXPIRED";

        if (this.isPlanExpired) {
          this.sendMessage("PLAN_EXPIRED_ALERT", { message: "VisualEngine subscription expired." });
          this.showExpiredOverlay();
          return;
        }

        if (this.isAuthorized) {
          this.sendMessage("HANDSHAKE_ACK", { status: "ready" });
        }
      });
    }
  }

  private showExpiredOverlay() {
    const overlay = document.createElement("div");
    overlay.id = "ve-expired-overlay";
    overlay.style.cssText =
      "position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(9,9,11,0.95);z-index:999999;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;font-family:sans-serif;";
    overlay.innerHTML = `
      <div style="text-align:center;padding:24px;border:1px solid #27272a;background:#18181b;border-radius:8px;max-width:400px;">
        <h2 style="color:#ef4444;margin-bottom:12px;">VisualEngine License Expired</h2>
        <p style="color:#a1a1aa;font-size:14px;margin-bottom:20px;">The API key for this workspace is linked to an expired subscription. Please renew your plan to resume visual editing.</p>
        <a href="https://visualengine.com/billing" target="_blank" style="background:#4f46e5;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600;font-size:14px;">Renew Subscription</a>
      </div>
    `;
    document.body.appendChild(overlay);
  }
}
```

### B. Plug-and-Play Zero-Wrapper Interception

Instead of requiring manual component wrappers (`<VisualInlineText>` or `<VisualDraggableCard>`), the SDK intercepts raw DOM nodes tagged by the compiler with metadata attributes (`data-ve-id`, `data-ve-db-table`, `data-ve-db-column`).

#### 1. Dynamic Text Mutation (contentEditable Injection)

Double-clicking a text node tagged with `data-ve-id` and database attributes automatically toggles it into edit mode:

```typescript
export function enableInlineEditing(element: HTMLElement, onSave: (value: string) => void) {
  element.contentEditable = "true";
  element.focus();
  element.style.outline = "2px solid hsl(var(--accent-cyan))";
  element.style.borderRadius = "4px";

  const handleBlur = () => {
    element.contentEditable = "false";
    element.style.outline = "none";
    onSave(element.textContent || "");
    element.removeEventListener("blur", handleBlur);
    element.removeEventListener("keydown", handleKey);
  };

  const handleKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      element.blur();
    }
    if (e.key === "Escape") {
      element.textContent = element.dataset.veOriginalValue || "";
      element.blur();
    }
  };

  element.dataset.veOriginalValue = element.textContent || "";
  element.addEventListener("blur", handleBlur);
  element.addEventListener("keydown", handleKey);
}
```

#### 2. Runtime Drag & Position Updates

Draggable elements (like layouts or marked containers) translate dynamically in edit mode. When a drag action starts, the SDK updates the target style directly, bypassing framework re-render cycles during the drag interaction:

```typescript
export function updateElementOffset(veId: string, offset: { x: number; y: number }) {
  const el = document.querySelector(`[data-ve-id="${CSS.escape(veId)}"]`) as HTMLElement;
  if (el) {
    el.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
    el.style.transition = "none";
  }
}
```

---

## 4. State Modification & Undo/Redo Engine

The Command History Manager tracks actions locally inside a transaction log, utilizing **RFC 6902 JSON Patches** to support multi-step undo/redo histories.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Mutate : User Visual Drag/Text Edit
    Mutate --> ApplyPatch : Generate JSON Patch
    ApplyPatch --> PushStack : Add to Undo Stack, clear Redo Stack
    PushStack --> QueueAutosave : Trigger debounce timer
    QueueAutosave --> SyncRemote : Autosave fires (REST/WebSocket)
    SyncRemote --> Idle

    state UndoAction {
        PushStack --> PopUndo : Ctrl+Z key press
        PopUndo --> ApplyReversePatch : Apply Inverse JSON Patch
        ApplyReversePatch --> PushRedoStack : Save to Redo Stack
        PushRedoStack --> TriggerReRender : Update App DOM State
    }
```

### Undo / Redo Transaction Interface

```typescript
interface VisualChangeCommand {
  id: string; // Unique transaction UUID
  veId: string; // Target node ID
  forwardPatch: JsonPatchOperation[]; // Delta updates to apply
  reversePatch: JsonPatchOperation[]; // Delta updates to restore state
  timestamp: number;
}

class CommandHistoryManager {
  private undoStack: VisualChangeCommand[] = [];
  private redoStack: VisualChangeCommand[] = [];
  private autosaveDebounceMs = 1000;
  private timer: NodeJS.Timeout | null = null;

  public execute(command: VisualChangeCommand) {
    this.applyPatch(command.forwardPatch);
    this.undoStack.push(command);
    this.redoStack = []; // Reset Redo stack on new action
    this.scheduleAutosave();
  }

  public undo() {
    const cmd = this.undoStack.pop();
    if (!cmd) return;
    this.applyPatch(cmd.reversePatch);
    this.redoStack.push(cmd);
  }

  public redo() {
    const cmd = this.redoStack.pop();
    if (!cmd) return;
    this.applyPatch(cmd.forwardPatch);
    this.undoStack.push(cmd);
  }

  private scheduleAutosave() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flushChanges(), this.autosaveDebounceMs);
  }
}
```

---

## 5. UI Elements & Keyboard Controls

- **Selection Tool**: Left-clicking a component focuses its edit scope. Right-clicking displays a context menu containing parent elements.
- **Hover Highlight**: Tracks the user cursor. When passing over a DOM element containing a `data-ve-id`, the absolute overlay matches its bounds.
- **Keyboard Shortcuts Handler**:
  - `Cmd + Z` / `Ctrl + Z`: Undo.
  - `Cmd + Shift + Z` / `Ctrl + Y`: Redo.
  - `Escape`: Clear active selections.
  - `Arrow Keys`: Move spacing by `1px` (add `Shift` for `8px` movements).
  - `Backspace` / `Delete`: Remove selected component node.
