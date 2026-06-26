import React from "react";
import { useVisualEngine } from "../context/VisualEngineContext";

export function SelectedNodeInspector() {
  const { graphNodes, selectedNodeId } = useVisualEngine();

  const selectedNode = graphNodes.find(
    (n) => n.id === selectedNodeId || n.properties.veId === selectedNodeId
  );

  const getBadgeStyle = (type: string) => {
    switch (type) {
      case "Route":
        return { backgroundColor: "rgba(6, 182, 212, 0.15)", color: "#22d3ee", border: "1px solid rgba(6, 182, 212, 0.3)" };
      case "Page":
        return { backgroundColor: "rgba(59, 130, 246, 0.15)", color: "#60a5fa", border: "1px solid rgba(59, 130, 246, 0.3)" };
      case "Component":
        return { backgroundColor: "rgba(168, 85, 247, 0.15)", color: "#c084fc", border: "1px solid rgba(168, 85, 247, 0.3)" };
      case "JSXNode":
        return { backgroundColor: "rgba(245, 158, 11, 0.15)", color: "#fbbf24", border: "1px solid rgba(245, 158, 11, 0.3)" };
      case "DatabaseColumn":
        return { backgroundColor: "rgba(16, 185, 129, 0.15)", color: "#34d399", border: "1px solid rgba(16, 185, 129, 0.3)" };
      default:
        return { backgroundColor: "rgba(113, 113, 122, 0.15)", color: "#d4d4d8", border: "1px solid rgba(113, 113, 122, 0.3)" };
    }
  };

  return (
    <div
      style={{
        backgroundColor: "#111113",
        border: "1px solid #27272a",
        borderRadius: "8px",
        padding: "16px",
        marginTop: "16px",
        color: "#ffffff",
        display: "flex",
        flexDirection: "column"
      }}
    >
      <h3
        style={{
          fontSize: "12px",
          color: "#a1a1aa",
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          margin: "0 0 12px 0",
          display: "flex",
          alignItems: "center",
          gap: "6px"
        }}
      >
        <span>🔍</span> Inspector Panel
      </h3>

      {!selectedNode ? (
        <div style={{ color: "#71717a", fontSize: "12px", fontStyle: "italic", textAlign: "center", padding: "12px 0" }}>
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
                color: "#e4e4e7",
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
              backgroundColor: "#27272a",
              margin: "4px 0"
            }}
          />

          {/* Details list */}
          <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "11px" }}>
            {selectedNode.properties.filePath && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#71717a" }}>File Path:</span>
                <span style={{ color: "#e4e4e7", wordBreak: "break-all", textAlign: "right", maxWidth: "70%" }}>
                  {selectedNode.properties.filePath}
                </span>
              </div>
            )}

            {selectedNode.properties.lineStart !== undefined && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#71717a" }}>Line Number:</span>
                <span style={{ color: "#e4e4e7" }}>{selectedNode.properties.lineStart}</span>
              </div>
            )}

            {/* Security Section */}
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#71717a" }}>Sensitivity:</span>
              <span>
                {selectedNode.properties.isSensitive ? (
                  <span style={{ color: "#f87171", fontWeight: "bold" }}>🔒 Sensitive</span>
                ) : (
                  <span style={{ color: "#a1a1aa" }}>🔓 Public</span>
                )}
              </span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#71717a" }}>Permission Lock:</span>
              <span>
                {selectedNode.properties.isLocked ? (
                  <span style={{ color: "#ef4444", fontWeight: "bold" }}>⛔ Locked</span>
                ) : (
                  <span style={{ color: "#34d399" }}>🛡️ Editable</span>
                )}
              </span>
            </div>

            {/* Component client/server tag */}
            {selectedNode.type === "Component" && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#71717a" }}>Render Context:</span>
                <span style={{ color: "#c084fc" }}>
                  {selectedNode.properties.isClientComponent ? "Client Component 🧩" : "Server Component ⚙️"}
                </span>
              </div>
            )}

            {/* Database mapping details */}
            {selectedNode.type === "DatabaseColumn" && (
              <>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "#71717a" }}>Table:</span>
                  <span style={{ color: "#34d399", fontWeight: 600 }}>{selectedNode.properties.dbTable}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "#71717a" }}>Column:</span>
                  <span style={{ color: "#34d399", fontWeight: 600 }}>{selectedNode.properties.dbColumn}</span>
                </div>
              </>
            )}

            {/* Route details */}
            {selectedNode.type === "Route" && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#71717a" }}>Route Pattern:</span>
                <span style={{ color: "#22d3ee" }}>{selectedNode.properties.pathPattern}</span>
              </div>
            )}

            {/* JSXNode tag details */}
            {selectedNode.type === "JSXNode" && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#71717a" }}>HTML Tag:</span>
                <span style={{ color: "#fbbf24", fontFamily: "monospace" }}>&lt;{selectedNode.properties.tagName}&gt;</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
