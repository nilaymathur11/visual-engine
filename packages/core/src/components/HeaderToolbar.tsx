import React from "react";
import { useVisualEngine } from "../context/VisualEngineContext";

interface HeaderToolbarProps {
  onOpenDocs: () => void;
}

export function HeaderToolbar({ onOpenDocs }: HeaderToolbarProps) {
  const { mode, setMode } = useVisualEngine();

  return (
    <div
      style={{
        height: "36px",
        background: "#f1f5f9",
        display: "flex",
        alignItems: "center",
        padding: "0 16px",
        borderBottom: "1px solid #e2e8f0",
        gap: "8px"
      }}
    >
      <div style={{ display: "flex", gap: "6px" }}>
        <span
          style={{
            width: "10px",
            height: "10px",
            borderRadius: "50%",
            background: "#f87171"
          }}
        ></span>
        <span
          style={{
            width: "10px",
            height: "10px",
            borderRadius: "50%",
            background: "#fbbf24"
          }}
        ></span>
        <span
          style={{
            width: "10px",
            height: "10px",
            borderRadius: "50%",
            background: "#34d399"
          }}
        ></span>
      </div>
      <div
        style={{
          flex: 1,
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          height: "22px",
          borderRadius: "4px",
          fontSize: "11px",
          display: "flex",
          alignItems: "center",
          padding: "0 10px",
          color: "#64748b"
        }}
      >
        http://localhost:3000/profile
      </div>
      {/* Dynamic Mode Toggle */}
      <div
        style={{
          display: "flex",
          background: "#e2e8f0",
          borderRadius: "6px",
          padding: "2px",
          gap: "2px"
        }}
      >
        <button
          data-testid="mode-toggle-preview"
          onClick={() => setMode("preview")}
          style={{
            padding: "2px 10px",
            fontSize: "11px",
            fontWeight: 600,
            borderRadius: "4px",
            border: "none",
            cursor: "pointer",
            backgroundColor: mode === "preview" ? "#ffffff" : "transparent",
            color: mode === "preview" ? "#0f172a" : "#64748b",
            boxShadow: mode === "preview" ? "0 1px 2px rgba(0,0,0,0.05)" : "none",
            transition: "all 0.2s"
          }}
        >
          Preview
        </button>
        <button
          data-testid="mode-toggle-edit"
          onClick={() => setMode("edit")}
          style={{
            padding: "2px 10px",
            fontSize: "11px",
            fontWeight: 600,
            borderRadius: "4px",
            border: "none",
            cursor: "pointer",
            backgroundColor: mode === "edit" ? "hsl(var(--primary))" : "transparent",
            color: mode === "edit" ? "#ffffff" : "#64748b",
            boxShadow: mode === "edit" ? "0 1px 2px rgba(0,0,0,0.15)" : "none",
            transition: "all 0.2s"
          }}
        >
          Edit Mode
        </button>
      </div>
      {/* Dynamic Docs Button */}
      {mode === "edit" && (
        <button
          data-testid="open-docs-btn"
          onClick={onOpenDocs}
          style={{
            background: "hsl(var(--primary))",
            color: "#ffffff",
            border: "none",
            borderRadius: "6px",
            padding: "4px 12px",
            fontSize: "11px",
            fontWeight: 600,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: "4px",
            boxShadow: "0 0 10px hsl(var(--primary) / 0.3)",
            transition: "transform 0.2s"
          }}
          onMouseOver={(e) => (e.currentTarget.style.transform = "scale(1.02)")}
          onMouseOut={(e) => (e.currentTarget.style.transform = "scale(1)")}
        >
          ❔ Engine Docs
        </button>
      )}
    </div>
  );
}
