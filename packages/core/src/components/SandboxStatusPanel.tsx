import React from "react";
import { useVESandbox } from "@visualengine/sdk-runtime";

export function SandboxStatusPanel() {
  const sandbox = useVESandbox();

  if (!sandbox) return null;

  return (
    <div
      style={{
        marginTop: "16px",
        padding: "12px",
        borderRadius: "8px",
        background: "rgba(99, 102, 241, 0.05)",
        border: "1px dashed rgba(99, 102, 241, 0.3)",
        color: "#ffffff"
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "8px" }}>
        <span style={{ fontSize: "14px" }}>🧪</span>
        <h4 style={{ color: "#818cf8", margin: 0, fontSize: "13px", fontWeight: 700 }}>
          VESandboxBoundary Active Interceptor
        </h4>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "6px",
          fontSize: "11px",
          color: "#a1a1aa"
        }}
      >
        <div>
          Sandbox Db Banner: <strong style={{ color: "#ffffff" }}>{sandbox.db.settings.bannerText}</strong>
        </div>
        <div>
          Handshake Status:{" "}
          <strong style={{ color: "#34d399" }}>SECURE HANDSHAKE SUCCESSFUL</strong>
        </div>
        <div style={{ display: "flex", gap: "8px", marginTop: "6px" }}>
          <button
            onClick={() =>
              sandbox.applyMutation({
                op: "replace",
                path: "/db/settings/bannerText",
                value: "SDK Intercept Banner Update"
              })
            }
            style={{
              padding: "4px 8px",
              background: "#4f46e5",
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
              fontSize: "10px",
              fontWeight: 600,
              transition: "background 0.2s"
            }}
            onMouseOver={(e) => (e.currentTarget.style.background = "#4338ca")}
            onMouseOut={(e) => (e.currentTarget.style.background = "#4f46e5")}
          >
            Apply SDK Mutation
          </button>
          <button
            onClick={() => sandbox.undo()}
            style={{
              padding: "4px 8px",
              background: "#27272a",
              color: "#e4e4e7",
              border: "1px solid #3f3f46",
              borderRadius: "4px",
              cursor: "pointer",
              fontSize: "10px",
              fontWeight: 600,
              transition: "background 0.2s"
            }}
            onMouseOver={(e) => (e.currentTarget.style.background = "#3f3f46")}
            onMouseOut={(e) => (e.currentTarget.style.background = "#27272a")}
          >
            SDK Undo
          </button>
          <button
            onClick={() => sandbox.redo()}
            style={{
              padding: "4px 8px",
              background: "#27272a",
              color: "#e4e4e7",
              border: "1px solid #3f3f46",
              borderRadius: "4px",
              cursor: "pointer",
              fontSize: "10px",
              fontWeight: 600,
              transition: "background 0.2s"
            }}
            onMouseOver={(e) => (e.currentTarget.style.background = "#3f3f46")}
            onMouseOut={(e) => (e.currentTarget.style.background = "#27272a")}
          >
            SDK Redo
          </button>
        </div>
      </div>
    </div>
  );
}
