export { VESandboxContext, VESandboxBoundary, useVESandbox } from "./sandbox.js";
export type { VESandboxContextType } from "./sandbox.js";
export { CommandHistoryManager } from "./history.js";
export type { JsonPatchOperation } from "./history.js";
export { SecureChannel } from "./channel.js";

// Bootloader function that host app calls
export function bootstrapVisualEngine() {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  const isEditMode =
    params.get("_ve_mode") === "edit" ||
    window.name === "ve-editor-frame" ||
    window.self !== window.top;

  if (isEditMode) {
    // Dynamic import to keep production tree-shakeable and inert
    import("./engine.js")
      .then(({ initEngine }) => {
        initEngine();
      })
      .catch((err) => {
        console.error("Failed to load VisualEngine development engine:", err);
      });
  }
}
