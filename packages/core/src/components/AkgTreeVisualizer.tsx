import React, { useState, useEffect, useRef } from "react";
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
  Lock,
  Search,
  X
} from "lucide-react";

export function AkgTreeVisualizer() {
  const {
    graphNodes,
    graphEdges,
    selectedNodeId,
    setSelectedNodeId,
    setIntersectedNodes,
    setShowAiPopup,
    setMarqueeRect,
    draftDb
  } = useVisualEngine();

  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Collapsible Tree state
  const [expandedPaths, setExpandedPaths] = useState<Record<string, boolean>>({
    frontend: true,
    db: true
  });
  const [expandedNodeIds, setExpandedNodeIds] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState("");

  const toggleExpanded = (path: string) => {
    setExpandedPaths((prev) => ({
      ...prev,
      [path]: !prev[path]
    }));
  };

  const handleNodeClick = (node: any) => {
    setSelectedNodeId(node.id);
    setExpandedNodeIds((prev) => ({
      ...prev,
      [node.id]: !prev[node.id]
    }));

    let targetVeId: string | undefined = node.properties?.veId;
    if (!targetVeId && node.type === "DatabaseColumn") {
      const bindEdge = graphEdges.find((e) => e.type === "BINDS_TO" && e.to === node.id);
      if (bindEdge) {
        const boundNode = graphNodes.find((n) => n.id === bindEdge.from);
        targetVeId = boundNode?.properties?.veId;
      }
    }

    if (targetVeId) {
      setIntersectedNodes([targetVeId]);
      setShowAiPopup(false);
      setMarqueeRect(null);
      if (typeof document !== "undefined") {
        const domEl = document.querySelector(
          `[data-ve-id="${CSS.escape(targetVeId)}"]`
        ) as HTMLElement | null;
        domEl?.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
      }
    }

    rowRefs.current[node.id]?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const renderNodeDetails = (node: any) => {
    const props = node.properties || {};
    const veId = props.veId || node.id;
    let liveText = props.textContent || "";
    if (props.dbTable && props.dbColumn && draftDb?.[props.dbTable]?.[props.dbColumn] !== undefined) {
      liveText = String(draftDb[props.dbTable][props.dbColumn]);
    } else if (typeof document !== "undefined" && props.veId) {
      const domEl = document.querySelector(`[data-ve-id="${CSS.escape(props.veId)}"]`) as HTMLElement | null;
      if (domEl && domEl.children.length === 0 && domEl.innerText) {
        liveText = domEl.innerText.trim();
      }
    }

    const relatedEdges = graphEdges.filter((e) => e.from === node.id || e.to === node.id);

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          marginLeft: node.type === "JSXNode" ? "28px" : "18px",
          marginTop: "4px",
          marginBottom: "6px",
          padding: "8px 10px",
          backgroundColor: "hsl(var(--bg-panel, 240 10% 10%) / 0.6)",
          border: "1px solid hsl(var(--border))",
          borderRadius: "6px",
          fontSize: "11px",
          color: "hsl(var(--text-main))",
          display: "flex",
          flexDirection: "column",
          gap: "4px",
          fontFamily: "var(--font-mono, monospace)"
        }}
      >
        <div>
          <span style={{ color: "#71717a" }}>Type: </span>
          <span style={{ color: "hsl(var(--accent-cyan))" }}>{node.type}</span>
          {props.tagName && <span style={{ color: "hsl(var(--text-muted))" }}> (&lt;{props.tagName}&gt;)</span>}
        </div>
        {liveText && (
          <div style={{ wordBreak: "break-word" }}>
            <span style={{ color: "#71717a" }}>Text: </span>
            <span style={{ color: "hsl(var(--text-main))" }}>"{liveText.length > 140 ? `${liveText.slice(0, 140)}…` : liveText}"</span>
          </div>
        )}
        {props.filePath && (
          <div style={{ wordBreak: "break-all" }}>
            <span style={{ color: "#71717a" }}>File: </span>
            <span>{props.filePath}</span>
          </div>
        )}
        {props.dbTable && props.dbColumn && (
          <div>
            <span style={{ color: "#71717a" }}>DB Binding: </span>
            <span style={{ color: "hsl(var(--accent-green))" }}>{props.dbTable}.{props.dbColumn}</span>
          </div>
        )}
        <div style={{ wordBreak: "break-all" }}>
          <span style={{ color: "#71717a" }}>ID: </span>
          <span style={{ color: "hsl(var(--text-muted))" }}>{veId}</span>
        </div>
        {(props.isSensitive || props.isLocked) && (
          <div style={{ display: "flex", gap: "6px", marginTop: "2px" }}>
            {props.isSensitive && (
              <span style={{ color: "#fca5a5", background: "rgba(239,68,68,0.15)", padding: "1px 6px", borderRadius: "4px" }}>
                Sensitive
              </span>
            )}
            {props.isLocked && (
              <span style={{ color: "#fde047", background: "rgba(234,179,8,0.15)", padding: "1px 6px", borderRadius: "4px" }}>
                Locked
              </span>
            )}
          </div>
        )}
        {relatedEdges.length > 0 && (
          <div style={{ marginTop: "2px", color: "hsl(var(--text-muted))" }}>
            <span style={{ color: "#71717a" }}>Edges ({relatedEdges.length}): </span>
            {relatedEdges.slice(0, 4).map((e) => e.type).join(", ")}
            {relatedEdges.length > 4 ? ` +${relatedEdges.length - 4} more` : ""}
          </div>
        )}
      </div>
    );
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
    setExpandedNodeIds((prev) => (prev[node.id] ? prev : { ...prev, [node.id]: true }));
    requestAnimationFrame(() => {
      setTimeout(() => {
        rowRefs.current[node.id]?.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
      }, 80);
    });
  }, [selectedNodeId, graphNodes]);

  // Filter nodes by tag, text, veId, name, path or table column.
  const query = searchQuery.trim().toLowerCase();
  const isSearching = query.length > 0;
  const matchesSearch = (node: any) => {
    if (!isSearching) return true;
    const p = node.properties || {};
    const haystack = [
      node.type,
      node.id,
      p.tagName,
      p.textContent,
      p.veId,
      p.name,
      p.filePath,
      p.pathPattern,
      p.dbTable,
      p.dbColumn
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  };
  const frontendNodes = graphNodes.filter(
    (n) =>
      n.type === "Route" ||
      n.type === "Page" ||
      n.type === "Component" ||
      n.type === "JSXNode"
  );
  const dbNodes = graphNodes.filter((n) => n.type === "DatabaseColumn");
  const filteredFrontend = frontendNodes.filter(matchesSearch);
  const filteredDb = dbNodes.filter(matchesSearch);
  const noMatches = isSearching && filteredFrontend.length === 0 && filteredDb.length === 0;
  const showFrontend = !isSearching || filteredFrontend.length > 0;
  const showDb = !isSearching || filteredDb.length > 0;
  const frontendOpen = isSearching || !!expandedPaths["frontend"];
  const dbOpen = isSearching || !!expandedPaths["db"];

  return (
    <div
      style={{
        backgroundColor: "var(--bg-card, #111113)",
        border: "1px solid hsl(var(--border))",
        borderRadius: "8px",
        padding: "12px",
        marginBottom: "16px"
      }}
    >
      <div style={{ position: "relative", marginBottom: "10px" }}>
        <Search
          size={13}
          style={{
            position: "absolute",
            left: "8px",
            top: "50%",
            transform: "translateY(-50%)",
            color: "hsl(var(--text-muted))",
            pointerEvents: "none"
          }}
        />
        <input
          type="text"
          data-testid="tree-search-input"
          aria-label="Search tree"
          placeholder="Search tree..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setSearchQuery("");
          }}
          style={{
            width: "100%",
            boxSizing: "border-box",
            backgroundColor: "hsl(var(--bg-panel, 240 10% 10%) / 0.8)",
            color: "hsl(var(--text-main))",
            border: "1px solid hsl(var(--border))",
            borderRadius: "6px",
            padding: "6px 26px 6px 27px",
            fontSize: "11px",
            outline: "none"
          }}
        />
        {searchQuery && (
          <button
            type="button"
            data-testid="tree-search-clear"
            aria-label="Clear search"
            onClick={() => setSearchQuery("")}
            style={{
              position: "absolute",
              right: "5px",
              top: "50%",
              transform: "translateY(-50%)",
              background: "transparent",
              border: "none",
              color: "hsl(var(--text-muted))",
              cursor: "pointer",
              padding: "2px",
              display: "flex",
              alignItems: "center"
            }}
          >
            <X size={12} />
          </button>
        )}
      </div>

      <div className="tree-container">
        {/* FRONTEND WORKSPACE */}
        {showFrontend && (
        <div>
          <div
            className="tree-row"
            onClick={() => toggleExpanded("frontend")}
            style={{ fontWeight: 600, color: "hsl(var(--text-muted))", display: "flex", gap: "6px", alignItems: "center" }}
          >
            <ChevronDown
              size={13}
              style={{
                transform: frontendOpen ? "rotate(0deg)" : "rotate(-90deg)",
                transition: "transform 0.2s",
                color: "hsl(var(--text-muted))"
              }}
            />
            {frontendOpen ? (
              <FolderOpen size={14} style={{ color: "hsl(var(--accent-cyan))" }} />
            ) : (
              <Folder size={14} style={{ color: "hsl(var(--accent-cyan))" }} />
            )}
            <span className="tree-row-content">Frontend Workspace</span>
          </div>

          {frontendOpen && (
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
              {filteredFrontend.map((node) => {
                  const isSelected = selectedNodeId === node.id || selectedNodeId === node.properties?.veId;
                  const isNodeExpanded = !!expandedNodeIds[node.id];
                  return (
                    <div key={node.id} ref={(el) => { rowRefs.current[node.id] = el; }}>
                      <div
                        onClick={() => handleNodeClick(node)}
                        className={`tree-row ${isSelected ? "selected" : ""}`}
                        style={{ paddingLeft: node.type === "JSXNode" ? "16px" : "4px", display: "flex", alignItems: "center" }}
                      >
                        <ChevronDown
                          size={11}
                          style={{
                            transform: isNodeExpanded ? "rotate(0deg)" : "rotate(-90deg)",
                            transition: "transform 0.15s",
                            color: "hsl(var(--text-muted))",
                            marginRight: "4px",
                            flexShrink: 0
                          }}
                        />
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
                        <span className="tree-row-content" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {node.type === "Route"
                            ? `Route: ${node.properties.pathPattern}`
                            : node.type === "Page"
                              ? `Page: ${node.properties.filePath}`
                              : node.type === "Component"
                                ? `Component: ${node.properties.name}`
                                : (() => {
                                    const tag = node.properties.tagName;
                                    const rawText = (node.properties.textContent || "").trim().replace(/\s+/g, " ");
                                    if (rawText) {
                                      const preview = rawText.length > 28 ? `${rawText.slice(0, 28)}…` : rawText;
                                      return `${tag} · "${preview}"`;
                                    }
                                    return `${tag} (${node.properties.veId.split(":").slice(-2, -1)[0] || "el"})`;
                                  })()}
                        </span>
                      </div>
                      {isNodeExpanded && renderNodeDetails(node)}
                    </div>
                  );
                })}
            </div>
          )}
        </div>
        )}

        {noMatches && (
          <div
            data-testid="tree-no-match"
            style={{
              fontSize: "12px",
              color: "hsl(var(--text-muted))",
              padding: "10px 4px",
              textAlign: "center"
            }}
          >
            No match
          </div>
        )}

        {/* DATABASE SCHEMAS */}
        {showDb && (
        <div style={{ marginTop: "12px" }}>
          <div
            className="tree-row"
            onClick={() => toggleExpanded("db")}
            style={{ fontWeight: 600, color: "hsl(var(--text-muted))", display: "flex", gap: "6px", alignItems: "center" }}
          >
            <ChevronDown
              size={13}
              style={{
                transform: dbOpen ? "rotate(0deg)" : "rotate(-90deg)",
                transition: "transform 0.2s",
                color: "hsl(var(--text-muted))"
              }}
            />
            <Database size={14} style={{ color: "hsl(var(--accent-green))" }} />
            <span className="tree-row-content">Database Schema</span>
          </div>

          {dbOpen && (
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
              {filteredDb.map((node) => {
                  const isSelected = selectedNodeId === node.id || selectedNodeId === node.properties?.veId;
                  const isNodeExpanded = !!expandedNodeIds[node.id];
                  return (
                    <div key={node.id} ref={(el) => { rowRefs.current[node.id] = el; }}>
                      <div
                        onClick={() => handleNodeClick(node)}
                        className={`tree-row ${isSelected ? "selected" : ""}`}
                        style={{ display: "flex", alignItems: "center" }}
                      >
                        <ChevronDown
                          size={11}
                          style={{
                            transform: isNodeExpanded ? "rotate(0deg)" : "rotate(-90deg)",
                            transition: "transform 0.15s",
                            color: "hsl(var(--text-muted))",
                            marginRight: "4px",
                            flexShrink: 0
                          }}
                        />
                        <span className="tree-icon" style={{ display: "inline-flex", alignItems: "center", marginRight: "6px" }}>
                          <Key size={13} style={{ color: "hsl(var(--accent-green))" }} />
                        </span>
                        <span className="tree-row-content">
                          {node.properties.dbTable}.{node.properties.dbColumn}{" "}
                          {node.properties.isSensitive && <Lock size={11} style={{ color: "hsl(var(--accent-red))", marginLeft: "4px" }} />}
                        </span>
                      </div>
                      {isNodeExpanded && renderNodeDetails(node)}
                    </div>
                  );
                })}
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
