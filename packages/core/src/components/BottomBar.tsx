import React from "react";
import { useVisualEngine } from "../context/VisualEngineContext";

export function BottomBar() {
  const { hasChanges, mode, discardChanges, saveChanges } = useVisualEngine();

  if (!hasChanges || mode !== "edit") return null;

  return (
    <div className="transaction-bar">
      <span
        style={{
          fontSize: "13px",
          color: "hsl(var(--accent-cyan))",
          display: "flex",
          alignItems: "center",
          gap: "6px"
        }}
      >
        <span>⚠️</span>
        <span>Unsaved draft transaction changes</span>
      </span>
      <button
        onClick={discardChanges}
        style={{
          backgroundColor: "transparent",
          color: "#f43f5e",
          border: "1px solid rgba(244, 63, 94, 0.4)",
          borderRadius: "9999px",
          padding: "6px 16px",
          fontSize: "12px",
          fontWeight: 600,
          cursor: "pointer"
        }}
      >
        Discard All
      </button>
      <button
        onClick={saveChanges}
        style={{
          backgroundColor: "hsl(var(--primary))",
          color: "#ffffff",
          border: "none",
          borderRadius: "9999px",
          padding: "6px 18px",
          fontSize: "12px",
          fontWeight: 700,
          cursor: "pointer",
          boxShadow: "0 0 10px hsl(var(--primary) / 0.4)"
        }}
      >
        Save Changes
      </button>
    </div>
  );
}
