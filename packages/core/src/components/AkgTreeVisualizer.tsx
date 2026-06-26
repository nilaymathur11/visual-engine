import React, { useState, useEffect } from "react";
import { useVisualEngine } from "../context/VisualEngineContext";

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
        backgroundColor: "#111113",
        border: "1px solid #27272a",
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
            style={{ fontWeight: 600, color: "#a1a1aa" }}
          >
            <span className={`tree-arrow ${expandedPaths["frontend"] ? "" : "collapsed"}`}>
              ▼
            </span>
            <span className="tree-icon">📂</span>
            <span className="tree-row-content">Frontend Workspace</span>
          </div>

          {expandedPaths["frontend"] && (
            <div
              style={{
                paddingLeft: "16px",
                borderLeft: "1px solid #27272a",
                marginLeft: "8px",
                marginTop: "4px"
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
                      <span className="tree-icon">
                        {node.type === "Route"
                          ? "🌐"
                          : node.type === "Page"
                            ? "📄"
                            : node.type === "Component"
                              ? "🧩"
                              : "📝"}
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
            style={{ fontWeight: 600, color: "#a1a1aa" }}
          >
            <span className={`tree-arrow ${expandedPaths["db"] ? "" : "collapsed"}`}>▼</span>
            <span className="tree-icon">🗄️</span>
            <span className="tree-row-content">Database Schema</span>
          </div>

          {expandedPaths["db"] && (
            <div
              style={{
                paddingLeft: "16px",
                borderLeft: "1px solid #27272a",
                marginLeft: "8px",
                marginTop: "4px"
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
                      <span className="tree-icon">🔑</span>
                      <span className="tree-row-content">
                        {node.properties.dbTable}.{node.properties.dbColumn}{" "}
                        {node.properties.isSensitive ? "🔒" : ""}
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
