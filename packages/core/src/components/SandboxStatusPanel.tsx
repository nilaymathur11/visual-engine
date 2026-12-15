import React from "react";
import { useVESandbox } from "@visualengine/sdk-runtime";
import { FlaskConical, ShieldCheck, Play, Undo2, Redo2 } from "lucide-react";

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
        color: "hsl(var(--text-main))"
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "8px" }}>
        <FlaskConical size={14} style={{ color: "#818cf8" }} />
        <h4 style={{ color: "#818cf8", margin: 0, fontSize: "13px", fontWeight: 700 }}>
          VESandboxBoundary Active Interceptor
        </h4>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "8px",
          fontSize: "11px",
          color: "hsl(var(--text-muted))"
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span>Sandbox Db Banner:</span>
          <strong style={{ color: "hsl(var(--text-main))" }}>{sandbox.db?.settings?.bannerText || ""}</strong>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>Handshake Status:</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", color: "hsl(var(--accent-green))", fontWeight: "bold" }}>
            <ShieldCheck size={12} />
            <span>SECURE SUCCESSFUL</span>
          </span>
        </div>
        
        <div style={{ display: "flex", gap: "6px", marginTop: "6px" }}>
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
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              transition: "background 0.2s"
            }}
            onMouseOver={(e) => (e.currentTarget.style.background = "#4338ca")}
            onMouseOut={(e) => (e.currentTarget.style.background = "#4f46e5")}
          >
            <Play size={10} />
            <span>Apply SDK Mutation</span>
          </button>
          
          <button
            onClick={() => sandbox.undo()}
            style={{
              padding: "4px 8px",
              background: "hsl(var(--bg-panel, 240 10% 10%))",
              color: "hsl(var(--text-main))",
              border: "1px solid hsl(var(--border))",
              borderRadius: "4px",
              cursor: "pointer",
              fontSize: "10px",
              fontWeight: 600,
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              transition: "background 0.2s"
            }}
            onMouseOver={(e) => (e.currentTarget.style.backgroundColor = "hsl(var(--border))")}
            onMouseOut={(e) => (e.currentTarget.style.backgroundColor = "hsl(var(--bg-panel, 240 10% 10%))")}
          >
            <Undo2 size={10} />
            <span>Undo</span>
          </button>
          
          <button
            onClick={() => sandbox.redo()}
            style={{
              padding: "4px 8px",
              background: "hsl(var(--bg-panel, 240 10% 10%))",
              color: "hsl(var(--text-main))",
              border: "1px solid hsl(var(--border))",
              borderRadius: "4px",
              cursor: "pointer",
              fontSize: "10px",
              fontWeight: 600,
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              transition: "background 0.2s"
            }}
            onMouseOver={(e) => (e.currentTarget.style.backgroundColor = "hsl(var(--border))")}
            onMouseOut={(e) => (e.currentTarget.style.backgroundColor = "hsl(var(--bg-panel, 240 10% 10%))")}
          >
            <span>Redo</span>
            <Redo2 size={10} />
          </button>
        </div>
      </div>
    </div>
  );
}
