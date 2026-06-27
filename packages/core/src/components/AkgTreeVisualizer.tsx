import React, { useState, useEffect } from "react";
import { useVisualEngine } from "../context/VisualEngineContext";
import {
  ChevronDown,
  Folder,
  FolderOpen,
  Globe,
  FileText,
  Component,
  FileCode,
  Database,
  Key,
  Lock
} from "lucide-react";

export function AkgTreeVisualizer() {
  const { graphNodes, selectedNodeId, setSelectedNodeId } = useVisualEngine();

  // Collapsible Tree state
  const [expandedPaths, setExpandedPaths] = useState<Record<string, boolean>>({
    frontend: true,
    db: true
  });

  const toggleExpanded = (path: string) => {
    setExpandedPaths((prev) => ({
      ...prev,
      [path]: !prev[path]
    }));
  };

  // Auto-expand folder when a node is selected
  useEffect(() => {
    if (!selectedNodeId) return;
    const node = graphNodes.find(
      (n) => n.id === selectedNodeId || n.properties?.veId === selectedNodeId
    );
    if (!node) return;

    if (
      node.type === "Route" ||
      node.type === "Page" ||
      node.type === "Component" ||
      node.type === "JSXNode"
    ) {
      setExpandedPaths((prev) => ({ ...prev, frontend: true }));
    } else if (node.type === "DatabaseColumn") {
      setExpandedPaths((prev) => ({ ...prev, db: true }));
    }
  }, [selectedNodeId, graphNodes]);

  return (
    <div
      style={{
        flex: 1,
        backgroundColor: "var(--bg-card, #111113)",
        border: "1px solid hsl(var(--border))",
        borderRadius: "8px",
        padding: "12px",
        overflowY: "auto"
      }}
    >
      <div className="tree-container">
        {/* FRONTEND WORKSPACE */}
        <div>
          <div
            className="tree-row"
            onClick={() => toggleExpanded("frontend")}
            style={{ fontWeight: 600, color: "hsl(var(--text-muted))", display: "flex", gap: "6px", alignItems: "center" }}
          >
            <ChevronDown
              size={13}
              style={{
                transform: expandedPaths["frontend"] ? "rotate(0deg)" : "rotate(-90deg)",
                transition: "transform 0.2s",
                color: "hsl(var(--text-muted))"
              }}
            />
            {expandedPaths["frontend"] ? (
              <FolderOpen size={14} style={{ color: "hsl(var(--accent-cyan))" }} />
            ) : (
              <Folder size={14} style={{ color: "hsl(var(--accent-cyan))" }} />
            )}
            <span className="tree-row-content">Frontend Workspace</span>
          </div>

          {expandedPaths["frontend"] && (
            <div
              style={{
                paddingLeft: "16px",
                borderLeft: "1px solid hsl(var(--border))",
                marginLeft: "8px",
                marginTop: "4px",
                display: "flex",
                flexDirection: "column",
                gap: "2px"
              }}
            >
              {graphNodes
                .filter(
                  (n) =>
                    n.type === "Route" ||
                    n.type === "Page" ||
                    n.type === "Component" ||
                    n.type === "JSXNode"
                )
                .map((node) => {
                  const isSelected = selectedNodeId === node.id || selectedNodeId === node.properties?.veId;
                  return (
                    <div
                      key={node.id}
                      onClick={() => setSelectedNodeId(node.id)}
                      className={`tree-row ${isSelected ? "selected" : ""}`}
                      style={{ paddingLeft: node.type === "JSXNode" ? "16px" : "4px" }}
                    >
                      <span className="tree-icon" style={{ display: "inline-flex", alignItems: "center", marginRight: "6px" }}>
                        {node.type === "Route" ? (
                          <Globe size={13} style={{ color: "#22d3ee" }} />
                        ) : node.type === "Page" ? (
                          <FileText size={13} style={{ color: "#60a5fa" }} />
                        ) : node.type === "Component" ? (
                          <Component size={13} style={{ color: "#c084fc" }} />
                        ) : (
                          <FileCode size={13} style={{ color: "#fbbf24" }} />
                        )}
                      </span>
                      <span className="tree-row-content">
                        {node.type === "Route"
                          ? `Route: ${node.properties.pathPattern}`
                          : node.type === "Page"
                            ? `Page: ${node.properties.filePath}`
                            : node.type === "Component"
                              ? `Component: ${node.properties.name}`
                              : `${node.properties.tagName} (${node.properties.veId.split(":").pop()})`}
                      </span>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        {/* DATABASE SCHEMAS */}
        <div style={{ marginTop: "12px" }}>
          <div
            className="tree-row"
            onClick={() => toggleExpanded("db")}
            style={{ fontWeight: 600, color: "hsl(var(--text-muted))", display: "flex", gap: "6px", alignItems: "center" }}
          >
            <ChevronDown
              size={13}
              style={{
                transform: expandedPaths["db"] ? "rotate(0deg)" : "rotate(-90deg)",
                transition: "transform 0.2s",
                color: "hsl(var(--text-muted))"
              }}
            />
            <Database size={14} style={{ color: "hsl(var(--accent-green))" }} />
            <span className="tree-row-content">Database Schema</span>
          </div>

          {expandedPaths["db"] && (
            <div
              style={{
                paddingLeft: "16px",
                borderLeft: "1px solid hsl(var(--border))",
                marginLeft: "8px",
                marginTop: "4px",
                display: "flex",
                flexDirection: "column",
                gap: "2px"
              }}
            >
              {graphNodes
                .filter((n) => n.type === "DatabaseColumn")
                .map((node) => {
                  const isSelected = selectedNodeId === node.id || selectedNodeId === node.properties?.veId;
                  return (
                    <div
                      key={node.id}
                      onClick={() => setSelectedNodeId(node.id)}
                      className={`tree-row ${isSelected ? "selected" : ""}`}
                    >
                      <span className="tree-icon" style={{ display: "inline-flex", alignItems: "center", marginRight: "6px" }}>
                        <Key size={13} style={{ color: "hsl(var(--accent-green))" }} />
                      </span>
                      <span className="tree-row-content">
                        {node.properties.dbTable}.{node.properties.dbColumn}{" "}
                        {node.properties.isSensitive && <Lock size={11} style={{ color: "hsl(var(--accent-red))", marginLeft: "4px" }} />}
                      </span>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
