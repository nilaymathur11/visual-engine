import React from "react";
import { useVisualEngine } from "../context/VisualEngineContext";
import {
  Search,
  Lock,
  Unlock,
  ShieldCheck,
  ShieldAlert,
  Cpu,
  Database,
  Globe,
  Code
} from "lucide-react";

export function SelectedNodeInspector() {
  const { graphNodes, selectedNodeId } = useVisualEngine();

  const selectedNode = graphNodes.find(
    (n) => n.id === selectedNodeId || n.properties.veId === selectedNodeId
  );

  const getBadgeStyle = (type: string) => {
    switch (type) {
      case "Route":
        return { backgroundColor: "rgba(6, 182, 212, 0.12)", color: "#22d3ee", border: "1px solid rgba(6, 182, 212, 0.25)" };
      case "Page":
        return { backgroundColor: "rgba(59, 130, 246, 0.12)", color: "#60a5fa", border: "1px solid rgba(59, 130, 246, 0.25)" };
      case "Component":
        return { backgroundColor: "rgba(168, 85, 247, 0.12)", color: "#c084fc", border: "1px solid rgba(168, 85, 247, 0.25)" };
      case "JSXNode":
        return { backgroundColor: "rgba(245, 158, 11, 0.12)", color: "#fbbf24", border: "1px solid rgba(245, 158, 11, 0.25)" };
      case "DatabaseColumn":
        return { backgroundColor: "rgba(16, 185, 129, 0.12)", color: "#34d399", border: "1px solid rgba(16, 185, 129, 0.25)" };
      default:
        return { backgroundColor: "rgba(113, 113, 122, 0.12)", color: "#d4d4d8", border: "1px solid rgba(113, 113, 122, 0.25)" };
    }
  };

  return (
    <div
      style={{
        backgroundColor: "var(--bg-card, #111113)",
        border: "1px solid hsl(var(--border))",
        borderRadius: "8px",
        padding: "16px",
        marginTop: "16px",
        color: "hsl(var(--text-main))",
        display: "flex",
        flexDirection: "column"
      }}
    >
      <h3
        style={{
          fontSize: "12px",
          color: "hsl(var(--text-muted))",
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          margin: "0 0 12px 0",
          display: "flex",
          alignItems: "center",
          gap: "6px"
        }}
      >
        <Search size={12} style={{ color: "hsl(var(--accent-cyan))" }} />
        Inspector Panel
      </h3>

      {!selectedNode ? (
        <div style={{ color: "hsl(var(--text-muted))", fontSize: "12px", fontStyle: "italic", textAlign: "center", padding: "12px 0" }}>
          Select an element to view detailed properties
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          {/* Node Type and Name Header */}
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span
              style={{
                fontSize: "10px",
                fontWeight: 700,
                padding: "2px 6px",
                borderRadius: "4px",
                textTransform: "uppercase",
                ...getBadgeStyle(selectedNode.type)
              }}
            >
              {selectedNode.type}
            </span>
            <span
              style={{
                fontSize: "12px",
                fontWeight: 600,
                color: "hsl(var(--text-main))",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap"
              }}
              title={selectedNode.id}
            >
              {selectedNode.type === "Route"
                ? selectedNode.properties.pathPattern
                : selectedNode.type === "Page"
                  ? selectedNode.properties.filePath.split("/").pop()
                  : selectedNode.type === "Component"
                    ? selectedNode.properties.name
                    : selectedNode.type === "DatabaseColumn"
                      ? `${selectedNode.properties.dbTable}.${selectedNode.properties.dbColumn}`
                      : selectedNode.properties.tagName}
            </span>
          </div>

          <div
            style={{
              height: "1px",
              backgroundColor: "hsl(var(--border))",
              margin: "4px 0"
            }}
          />

          {/* Details list */}
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "11px" }}>
            {selectedNode.properties.filePath && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "hsl(var(--text-muted))" }}>File Path:</span>
                <span style={{ color: "hsl(var(--text-main))", wordBreak: "break-all", textAlign: "right", maxWidth: "70%", fontFamily: "var(--font-mono)", fontSize: "10px" }}>
                  {selectedNode.properties.filePath}
                </span>
              </div>
            )}

            {selectedNode.properties.lineStart !== undefined && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "hsl(var(--text-muted))" }}>Line Number:</span>
                <span style={{ color: "hsl(var(--text-main))", fontFamily: "var(--font-mono)" }}>{selectedNode.properties.lineStart}</span>
              </div>
            )}

            {/* Security Section */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "hsl(var(--text-muted))" }}>Sensitivity:</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                {selectedNode.properties.isSensitive ? (
                  <>
                    <Lock size={12} style={{ color: "hsl(var(--accent-red))" }} />
                    <span style={{ color: "hsl(var(--accent-red))", fontWeight: "bold" }}>Sensitive</span>
                  </>
                ) : (
                  <>
                    <Unlock size={12} style={{ color: "hsl(var(--text-muted))" }} />
                    <span style={{ color: "hsl(var(--text-muted))" }}>Public</span>
                  </>
                )}
              </span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "hsl(var(--text-muted))" }}>Permission Lock:</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                {selectedNode.properties.isLocked ? (
                  <>
                    <ShieldAlert size={12} style={{ color: "hsl(var(--accent-red))" }} />
                    <span style={{ color: "hsl(var(--accent-red))", fontWeight: "bold" }}>Locked</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck size={12} style={{ color: "hsl(var(--accent-green))" }} />
                    <span style={{ color: "hsl(var(--accent-green))" }}>Editable</span>
                  </>
                )}
              </span>
            </div>

            {/* Component client/server tag */}
            {selectedNode.type === "Component" && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "hsl(var(--text-muted))" }}>Render Context:</span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", color: "#c084fc" }}>
                  <Cpu size={12} />
                  <span>{selectedNode.properties.isClientComponent ? "Client Component" : "Server Component"}</span>
                </span>
              </div>
            )}

            {/* Database mapping details */}
            {selectedNode.type === "DatabaseColumn" && (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: "hsl(var(--text-muted))" }}>Table:</span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", color: "hsl(var(--accent-green))", fontWeight: 600 }}>
                    <Database size={12} />
                    <span>{selectedNode.properties.dbTable}</span>
                  </span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: "hsl(var(--text-muted))" }}>Column:</span>
                  <span style={{ color: "hsl(var(--accent-green))", fontWeight: 600 }}>{selectedNode.properties.dbColumn}</span>
                </div>
              </>
            )}

            {/* Route details */}
            {selectedNode.type === "Route" && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "hsl(var(--text-muted))" }}>Route Pattern:</span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", color: "#22d3ee" }}>
                  <Globe size={12} />
                  <span>{selectedNode.properties.pathPattern}</span>
                </span>
              </div>
            )}

            {/* JSXNode tag details */}
            {selectedNode.type === "JSXNode" && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "hsl(var(--text-muted))" }}>HTML Tag:</span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", color: "#fbbf24", fontFamily: "var(--font-mono)" }}>
                  <Code size={12} />
                  <span>&lt;{selectedNode.properties.tagName}&gt;</span>
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
