import React, { useState } from "react";

interface DocsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function DocsModal({ isOpen, onClose }: DocsModalProps) {
  const [activeTab, setActiveTab] = useState<"setup" | "ast" | "akg" | "editor" | "config">("setup");

  if (!isOpen) return null;

  return (
    <div
      data-testid="docs-modal-overlay"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.75)",
        backdropFilter: "blur(5px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 10000
      }}
      onClick={onClose}
    >
      <div
        className="glass-panel"
        style={{
          width: "820px",
          height: "560px",
          padding: "24px",
          display: "flex",
          flexDirection: "column",
          color: "#fafafa",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.5), 0 0 20px hsl(var(--primary) / 0.15)",
          gap: "20px",
          overflow: "hidden"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: "1px solid #27272a",
            paddingBottom: "16px"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span style={{ fontSize: "24px" }}>📖</span>
            <h3
              style={{
                fontSize: "18px",
                fontWeight: 700,
                margin: 0,
                color: "hsl(var(--accent-cyan))"
              }}
            >
              VisualEngine Core Engine Documentation
            </h3>
          </div>
          <button
            data-testid="close-docs-btn"
            onClick={onClose}
            style={{
              background: "transparent",
              color: "#a1a1aa",
              border: "none",
              fontSize: "18px",
              cursor: "pointer",
              padding: "4px"
            }}
            onMouseOver={(e) => (e.currentTarget.style.color = "#ffffff")}
            onMouseOut={(e) => (e.currentTarget.style.color = "#a1a1aa")}
          >
            ✕
          </button>
        </div>

        {/* Modal Body: Left Sidebar + Right Panel */}
        <div style={{ display: "flex", flex: 1, overflow: "hidden", gap: "20px" }}>
          {/* Tabs Side Navigation */}
          <div
            style={{
              width: "200px",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              borderRight: "1px solid #27272a",
              paddingRight: "16px"
            }}
          >
            <button
              onClick={() => setActiveTab("setup")}
              style={{
                textAlign: "left",
                padding: "10px 12px",
                borderRadius: "6px",
                border: "none",
                cursor: "pointer",
                fontSize: "12px",
                fontWeight: 600,
                backgroundColor: activeTab === "setup" ? "hsl(var(--primary))" : "transparent",
                color: activeTab === "setup" ? "#ffffff" : "#a1a1aa",
                transition: "all 0.2s"
              }}
            >
              🚀 Setup Guide
            </button>
            <button
              onClick={() => setActiveTab("ast")}
              style={{
                textAlign: "left",
                padding: "10px 12px",
                borderRadius: "6px",
                border: "none",
                cursor: "pointer",
                fontSize: "12px",
                fontWeight: 600,
                backgroundColor: activeTab === "ast" ? "hsl(var(--primary))" : "transparent",
                color: activeTab === "ast" ? "#ffffff" : "#a1a1aa",
                transition: "all 0.2s"
              }}
            >
              🧩 AST & Babel Plugin
            </button>
            <button
              onClick={() => setActiveTab("akg")}
              style={{
                textAlign: "left",
                padding: "10px 12px",
                borderRadius: "6px",
                border: "none",
                cursor: "pointer",
                fontSize: "12px",
                fontWeight: 600,
                backgroundColor: activeTab === "akg" ? "hsl(var(--primary))" : "transparent",
                color: activeTab === "akg" ? "#ffffff" : "#a1a1aa",
                transition: "all 0.2s"
              }}
            >
              🌐 Live AKG Engine
            </button>
            <button
              onClick={() => setActiveTab("editor")}
              style={{
                textAlign: "left",
                padding: "10px 12px",
                borderRadius: "6px",
                border: "none",
                cursor: "pointer",
                fontSize: "12px",
                fontWeight: 600,
                backgroundColor: activeTab === "editor" ? "hsl(var(--primary))" : "transparent",
                color: activeTab === "editor" ? "#ffffff" : "#a1a1aa",
                transition: "all 0.2s"
              }}
            >
              ✏️ Interactive Editor
            </button>
            <button
              onClick={() => setActiveTab("config")}
              style={{
                textAlign: "left",
                padding: "10px 12px",
                borderRadius: "6px",
                border: "none",
                cursor: "pointer",
                fontSize: "12px",
                fontWeight: 600,
                backgroundColor: activeTab === "config" ? "hsl(var(--primary))" : "transparent",
                color: activeTab === "config" ? "#ffffff" : "#a1a1aa",
                transition: "all 0.2s"
              }}
            >
              ⚙️ Scaling & Topology
            </button>
          </div>

          {/* Tab Contents Panel */}
          <div
            style={{
              flex: 1,
              overflowY: "auto",
              paddingRight: "8px",
              fontSize: "13px",
              color: "#d1d5db",
              lineHeight: "1.6"
            }}
          >
            {activeTab === "setup" && (
              <div>
                <h4 style={{ color: "#ffffff", fontSize: "15px", margin: "0 0 10px 0", fontWeight: 700 }}>
                  🚀 Plug-and-Play Setup
                </h4>
                <p style={{ margin: "0 0 12px 0" }}>
                  VisualEngine is designed to be completely zero-overhead and plug-and-play. Developers only need to wrap their application tree with the unified provider:
                </p>
                <pre
                  style={{
                    backgroundColor: "#09090b",
                    padding: "12px",
                    borderRadius: "6px",
                    border: "1px solid #27272a",
                    fontFamily: "var(--font-mono)",
                    fontSize: "11px",
                    color: "#e4e4e7",
                    overflowX: "auto",
                    margin: "0 0 16px 0"
                  }}
                >
{`// 1. Wrap App tree in provider
import { VisualEngine } from "@visualengine/core";

export default function App() {
  return (
    <VisualEngine db={db} setDb={setDb} offsets={offsets} setOffsets={setOffsets}>
      <Dashboard />
    </VisualEngine>
  );
}`}
                </pre>
                <p style={{ margin: "0 0 8px 0" }}>
                  No wrapper components or manual element tagging is needed! Our compile-time compiler plugin handles the rest under the hood.
                </p>
              </div>
            )}

            {activeTab === "ast" && (
              <div>
                <h4 style={{ color: "#ffffff", fontSize: "15px", margin: "0 0 10px 0", fontWeight: 700 }}>
                  🧩 Abstract Syntax Tree (AST) & Babel Plugin
                </h4>
                <p style={{ margin: "0 0 12px 0" }}>
                  <strong>What is an AST?</strong>
                  <br />
                  An Abstract Syntax Tree is a tree representation of the hierarchical structure of source code. Compilers parse text code into ASTs to understand its components.
                </p>
                <p style={{ margin: "0 0 12px 0" }}>
                  <strong>How instrumentation works:</strong>
                  <br />
                  During building (compilation), the <code>visualEngineBabelPlugin</code> analyzes the source code AST:
                </p>
                <ul style={{ paddingLeft: "20px", margin: "0 0 16px 0" }}>
                  <li style={{ marginBottom: "6px" }}>
                    It detects standard JSX elements that render variables bound to database schemas (e.g. <code>{"{db.settings.bannerText}"}</code>).
                  </li>
                  <li style={{ marginBottom: "6px" }}>
                    It automatically injects target metadata tags: <code>data-ve-id</code> (exact file position), <code>data-ve-db-table</code>, and <code>data-ve-db-column</code>.
                  </li>
                  <li style={{ marginBottom: "6px" }}>
                    This allows developers to write standard React JSX tags while the core engine gains complete structural context dynamically.
                  </li>
                </ul>
              </div>
            )}

            {activeTab === "akg" && (
              <div>
                <h4 style={{ color: "#ffffff", fontSize: "15px", margin: "0 0 10px 0", fontWeight: 700 }}>
                  🌐 Live Application Knowledge Graph (AKG)
                </h4>
                <p style={{ margin: "0 0 12px 0" }}>
                  <strong>What is the AKG?</strong>
                  <br />
                  The AKG is a visual tree/graph mapping routes, source files, component hierarchies, elements, and their bound database schemas.
                </p>
                <p style={{ margin: "0 0 12px 0" }}>
                  <strong>How we build it dynamically:</strong>
                </p>
                <ul style={{ paddingLeft: "20px", margin: "0 0 16px 0" }}>
                  <li style={{ marginBottom: "6px" }}>
                    At runtime, the core engine parses the active DOM elements inside the simulated canvas that carry <code>data-ve-id</code> attributes.
                  </li>
                  <li style={{ marginBottom: "6px" }}>
                    The <code>RuntimeKagCompiler.compileFromDom</code> hook parses each element's unique identifier (which encodes <code>filePath:component:tag:line:col</code>) to reconstruct their structural connections.
                  </li>
                  <li style={{ marginBottom: "6px" }}>
                    It maps elements to their declaring parent React Component, parent Page, active route, and binds them to Database Columns.
                  </li>
                </ul>
              </div>
            )}

            {activeTab === "editor" && (
              <div>
                <h4 style={{ color: "#ffffff", fontSize: "15px", margin: "0 0 10px 0", fontWeight: 700 }}>
                  ✏️ Interactive Editor Mechanics
                </h4>
                <p style={{ margin: "0 0 12px 0" }}>
                  When you are in **Edit Mode**, the core engine overlays mouse and pointer listeners directly onto the canvas to capture actions:
                </p>
                <ul style={{ paddingLeft: "20px", margin: "0 0 16px 0" }}>
                  <li style={{ marginBottom: "8px" }}>
                    <strong>Rectangular Marquee Selection</strong>: Drag-select overlapping elements. Bounding client rect math evaluates intersections and gathers relevant sub-graph context.
                  </li>
                  <li style={{ marginBottom: "8px" }}>
                    <strong>Double-Click Inline Editing</strong>: Double-clicking any database-bound element toggles its <code>contentEditable</code> attribute, allowing manual text overrides.
                  </li>
                  <li style={{ marginBottom: "8px" }}>
                    <strong>Free Position translation</strong>: Dragging the grab handle on selected elements translates their positions inline via <code>transform: translate(x, y)</code>.
                  </li>
                  <li style={{ marginBottom: "8px" }}>
                    <strong>Draft Transaction buffer</strong>: All mutations and layout offsets are buffered in draft states (<code>draftDb</code> and <code>draftOffsets</code>) until you explicitly click **Save Changes** at the bottom bar.
                  </li>
                </ul>
              </div>
            )}

            {activeTab === "config" && (
              <div>
                <h4 style={{ color: "hsl(var(--accent-cyan))", fontSize: "15px", margin: "0 0 10px 0", fontWeight: 700 }}>
                  ⚙️ Scaling Topologies & Secrets Resolution
                </h4>
                <p style={{ margin: "0 0 12px 0" }}>
                  To scale VisualEngine from a single local database (MVP) up to a massive sharded database and cache architecture (Netflix-scale), declare configurations in <code>visualengine.config.json</code>:
                </p>
                <pre style={{
                  backgroundColor: "rgba(0, 0, 0, 0.4)",
                  padding: "10px",
                  borderRadius: "6px",
                  fontSize: "11px",
                  color: "#d4d4d8",
                  overflowX: "auto",
                  margin: "0 0 12px 0",
                  border: "1px solid #27272a"
                }}>
{`{
  "scale": "large",
  "shards": {
    "region_us_east": {
      "connectionStringEnvVar": "DATABASE_URL_REGION_US_EAST"
    }
  },
  "cache": {
    "enabled": true,
    "provider": "redis",
    "redisUrlEnvVar": "REDIS_URL"
  }
}`}
                </pre>
                <p style={{ margin: "0 0 12px 0" }}>
                  <strong>Twelve-Factor Secrets Safety:</strong>
                  <br />
                  Never write raw connection passwords or tokens in configuration files. Instead, set environment variables (e.g. <code>DATABASE_URL_REGION_US_EAST</code>, <code>REDIS_URL</code>) in your server environments. The engine resolves them dynamically via <code>process.env</code> lookup.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
