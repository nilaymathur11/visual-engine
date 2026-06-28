import React, { useState } from "react";

interface DocsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type TabType =
  | "intro"
  | "install"
  | "ast"
  | "akg"
  | "binding"
  | "editing"
  | "selection"
  | "sharding"
  | "caching"
  | "gating";

export function DocsModal({ isOpen, onClose }: DocsModalProps) {
  const [activeTab, setActiveTab] = useState<TabType>("intro");

  if (!isOpen) return null;

  const renderTabContent = () => {
    switch (activeTab) {
      case "intro":
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
              <span style={{ fontSize: "20px" }}>🚀</span>
              <h2 style={{ fontSize: "22px", fontWeight: 800, color: "#ffffff", margin: 0 }}>
                Introduction
              </h2>
            </div>
            <p style={{ fontSize: "14px", color: "#94a3b8", marginBottom: "20px" }}>
              VisualEngine is a developer-centric bi-directional editing canvas and semantic indexing engine.
              By linking your browser DOM directly back to your local TypeScript files and SQL databases, 
              VisualEngine enables developers to edit webpages visually, compile live database updates, 
              and write code modifications directly back to disk.
            </p>

            <div
              style={{
                backgroundColor: "rgba(6, 182, 212, 0.05)",
                borderLeft: "4px solid #06b6d4",
                borderRadius: "4px",
                padding: "14px 16px",
                marginBottom: "24px"
              }}
            >
              <h5 style={{ color: "#22d3ee", margin: "0 0 6px 0", fontSize: "13px", fontWeight: 700 }}>
                💡 CORE PHILOSOPHY
              </h5>
              <p style={{ color: "#e2e8f0", margin: 0, fontSize: "12.5px", lineHeight: 1.5 }}>
                No drag-and-drop builder lock-in. Your code remains the single source of truth.
                VisualEngine operates by parsing and rewriting standard React Abstract Syntax Trees (ASTs) on the fly, 
                retaining all formatting, formatting comments, styles, and custom logic intact.
              </p>
            </div>

            <h3 style={{ fontSize: "16px", fontWeight: 700, color: "#ffffff", marginBottom: "12px" }}>
              How it works
            </h3>
            <ol style={{ paddingLeft: "20px", color: "#cbd5e1", fontSize: "13px", lineHeight: 1.6 }}>
              <li style={{ marginBottom: "8px" }}>
                <strong>Compile-Time AST Injection:</strong> Babel/SWC plugins inspect JSX tags and inject structural metadata attributes (file paths, column locations, schemas) as DOM attributes.
              </li>
              <li style={{ marginBottom: "8px" }}>
                <strong>Runtime Knowledge Graph:</strong> The browser client reads the DOM layout to build a real-time semantic dependency graph linking elements to their code and DB structures.
              </li>
              <li style={{ marginBottom: "8px" }}>
                <strong>Disk/DB Sync:</strong> Visual canvas modifications triggers server-side AST mutations on disk files and SQL queries to sharded database connections.
              </li>
            </ol>
          </div>
        );

      case "install":
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
              <span style={{ fontSize: "20px" }}>📦</span>
              <h2 style={{ fontSize: "22px", fontWeight: 800, color: "#ffffff", margin: 0 }}>
                Installation & Setup
              </h2>
            </div>
            <p style={{ fontSize: "14px", color: "#94a3b8", marginBottom: "16px" }}>
              VisualEngine is designed to be easily integrated into standard Vite, Webpack, React, and Next.js applications.
            </p>

            <h3 style={{ fontSize: "14px", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
              1. Add Monorepo Workspace Dependencies
            </h3>
            <pre style={{
              backgroundColor: "#09090b",
              padding: "12px",
              borderRadius: "6px",
              border: "1px solid #27272a",
              fontFamily: "var(--font-mono), monospace",
              fontSize: "12px",
              color: "#38bdf8",
              overflowX: "auto",
              marginBottom: "20px"
            }}>
              {`pnpm add @visualengine/core @visualengine/sdk-runtime`}
            </pre>

            <h3 style={{ fontSize: "14px", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
              2. Add Vite Plugin (`vite.config.ts`)
            </h3>
            <p style={{ fontSize: "13px", color: "#cbd5e1", marginBottom: "8px" }}>
              Register the react-provider compiler plugin to enable automatic AST metadata tagging:
            </p>
            <pre style={{
              backgroundColor: "#09090b",
              padding: "12px",
              borderRadius: "6px",
              border: "1px solid #27272a",
              fontFamily: "var(--font-mono), monospace",
              fontSize: "11.5px",
              color: "#e2e8f0",
              overflowX: "auto",
              marginBottom: "20px"
            }}>
{`import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { visualEnginePlugin } from "@visualengine/provider-react";

export default defineConfig({
  plugins: [
    react(),
    visualEnginePlugin() // Injects data-ve-id tags
  ]
});`}
            </pre>

            <h3 style={{ fontSize: "14px", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
              3. Bootstrap & Core Wrapper Setup
            </h3>
            <pre style={{
              backgroundColor: "#09090b",
              padding: "12px",
              borderRadius: "6px",
              border: "1px solid #27272a",
              fontFamily: "var(--font-mono), monospace",
              fontSize: "11.5px",
              color: "#e2e8f0",
              overflowX: "auto",
              marginBottom: "20px"
            }}>
{`// src/main.tsx
import { bootstrapVisualEngine } from "@visualengine/sdk-runtime";
bootstrapVisualEngine(); // Initialized before react renders

// src/App.tsx
import { VisualEngine } from "@visualengine/core";

export default function App() {
  return (
    <VisualEngine>
      <InnerDashboard />
    </VisualEngine>
  );
}`}
            </pre>
          </div>
        );

      case "ast":
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
              <span style={{ fontSize: "20px" }}>🧩</span>
              <h2 style={{ fontSize: "22px", fontWeight: 800, color: "#ffffff", margin: 0 }}>
                Abstract Syntax Tree (AST) compiler
              </h2>
            </div>
            <p style={{ fontSize: "14px", color: "#94a3b8", marginBottom: "16px" }}>
              During development compilation, the VisualEngine compiler plugin scans react components and transforms elements into annotated nodes.
            </p>

            <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#ffffff", marginBottom: "10px" }}>
              Dynamic DOM Attribute Annotation
            </h3>
            <p style={{ fontSize: "13px", color: "#cbd5e1", marginBottom: "12px" }}>
              The compiler translates static JSX text tags into dynamic components carrying unique <code>data-ve-id</code> properties.
            </p>

            <div style={{ display: "flex", gap: "12px", marginBottom: "20px" }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: "11px", color: "#94a3b8", fontWeight: 700, textTransform: "uppercase", marginBottom: "4px" }}>Before Compilation (JSX)</div>
                <pre style={{
                  backgroundColor: "#09090b",
                  padding: "10px",
                  borderRadius: "6px",
                  border: "1px solid #27272a",
                  fontFamily: "var(--font-mono), monospace",
                  fontSize: "11px",
                  color: "#f43f5e",
                  margin: 0
                }}>
{`<h4 className="title">
  User Profile Settings
</h4>`}
                </pre>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: "11px", color: "#94a3b8", fontWeight: 700, textTransform: "uppercase", marginBottom: "4px" }}>After Compilation (DOM)</div>
                <pre style={{
                  backgroundColor: "#09090b",
                  padding: "10px",
                  borderRadius: "6px",
                  border: "1px solid #27272a",
                  fontFamily: "var(--font-mono), monospace",
                  fontSize: "11px",
                  color: "#10b981",
                  margin: 0
                }}>
{`<h4 
  class="title"
  data-ve-id="src/App.tsx:InnerApp:h4:59:15"
>
  User Profile Settings
</h4>`}
                </pre>
              </div>
            </div>

            <div
              style={{
                backgroundColor: "rgba(234, 179, 8, 0.05)",
                borderLeft: "4px solid #eab308",
                borderRadius: "4px",
                padding: "12px 14px",
                marginBottom: "16px"
              }}
            >
              <h5 style={{ color: "#facc15", margin: "0 0 4px 0", fontSize: "13px", fontWeight: 700 }}>
                ⚠️ CODE INTEGRITY SAFEGUARDS
              </h5>
              <p style={{ color: "#cbd5e1", margin: 0, fontSize: "12px", lineHeight: 1.5 }}>
                When you save changes on the canvas, the server core reads the coordinate tags (file path, line, col) in the <code>data-ve-id</code> to parse the source file's exact Babel AST node, mutate only its children nodes, and overwrite the file. Formatting and surrounding blocks are untouched.
              </p>
            </div>
          </div>
        );

      case "akg":
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
              <span style={{ fontSize: "20px" }}>🌐</span>
              <h2 style={{ fontSize: "22px", fontWeight: 800, color: "#ffffff", margin: 0 }}>
                Application Knowledge Graph (AKG)
              </h2>
            </div>
            <p style={{ fontSize: "14px", color: "#94a3b8", marginBottom: "16px" }}>
              The AKG is a runtime-compiled semantic index of your front-end components, layout hierarchy, and data bindings.
            </p>

            <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
              Graph Node Architecture
            </h3>
            <p style={{ fontSize: "13px", color: "#cbd5e1", marginBottom: "12px" }}>
              The AKG organizes your page structures into four distinct node typologies:
            </p>
            <ul style={{ paddingLeft: "20px", color: "#cbd5e1", fontSize: "12.5px", lineHeight: 1.6, marginBottom: "20px" }}>
              <li style={{ marginBottom: "6px" }}>
                <strong style={{ color: "#38bdf8" }}>Route Nodes:</strong> The logical endpoints mapped from router configs (e.g. <code>Route: /profile</code>).
              </li>
              <li style={{ marginBottom: "6px" }}>
                <strong style={{ color: "#c084fc" }}>Page Nodes:</strong> The high-level TSX layout files responding to routes (e.g. <code>Page: src/App.tsx</code>).
              </li>
              <li style={{ marginBottom: "6px" }}>
                <strong style={{ color: "#f472b6" }}>Component Nodes:</strong> Functional component subdivisions inside files (e.g. <code>Component: InnerApp</code>).
              </li>
              <li style={{ marginBottom: "6px" }}>
                <strong style={{ color: "#22d3ee" }}>JSXNode Elements:</strong> Individual DOM tags that carry data-ve-ids or database bindings (e.g. <code>div (4)</code>, <code>h4</code>, <code>span</code>).
              </li>
            </ul>

            <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
              Live AKG Compiler Engine
            </h3>
            <p style={{ fontSize: "13px", color: "#cbd5e1", marginBottom: "8px" }}>
              At startup, <code>RuntimeKagCompiler.compileFromDom</code> loops through elements with a <code>data-ve-id</code> attribute and parses their metadata string to generate graph structures:
            </p>
            <pre style={{
              backgroundColor: "#09090b",
              padding: "12px",
              borderRadius: "6px",
              border: "1px solid #27272a",
              fontFamily: "var(--font-mono), monospace",
              fontSize: "11px",
              color: "#e2e8f0",
              overflowX: "auto"
            }}>
{`// How DOM coordinates map to graph nodes:
const parsed = parseVeId(el.getAttribute("data-ve-id"));
const jsxNodeId = \`node:jsx:\${parsed.componentName}:\${parsed.tagName}:\${parsed.lineStart}\`;
const compNodeId = \`node:component:\${parsed.componentName}\`;

// Edges connect them:
edges.push({
  from: compNodeId,
  to: jsxNodeId,
  type: "DECLARES_JSX"
});`}
            </pre>
          </div>
        );

      case "binding":
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
              <span style={{ fontSize: "20px" }}>🧬</span>
              <h2 style={{ fontSize: "22px", fontWeight: 800, color: "#ffffff", margin: 0 }}>
                Bi-directional Data Binding
              </h2>
            </div>
            <p style={{ fontSize: "14px", color: "#94a3b8", marginBottom: "16px" }}>
              VisualEngine automatically links your UI fields to database columns. Changing a bound field inside the canvas updates the backing record immediately.
            </p>

            <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
              Schema Bindings via JSX Injection
            </h3>
            <p style={{ fontSize: "13px", color: "#cbd5e1", marginBottom: "12px" }}>
              The compiler plugin parses variables that evaluate keys matching your local state context properties:
            </p>

            <pre style={{
              backgroundColor: "#09090b",
              padding: "12px",
              borderRadius: "6px",
              border: "1px solid #27272a",
              fontFamily: "var(--font-mono), monospace",
              fontSize: "11.5px",
              color: "#e2e8f0",
              overflowX: "auto",
              marginBottom: "20px"
            }}>
{`// Source Code JSX:
<span style={{ fontWeight: "bold" }}>
  {draftDb.user.username}
</span>

// Evaluated DOM Attributes:
<span 
  data-ve-id="src/App.tsx:InnerApp:span:64:17"
  data-ve-db-table="user"
  data-ve-db-column="username"
>
  nilay_mathur
</span>`}
            </pre>

            <div
              style={{
                backgroundColor: "rgba(6, 182, 212, 0.05)",
                borderLeft: "4px solid #06b6d4",
                borderRadius: "4px",
                padding: "12px 14px",
                marginBottom: "16px"
              }}
            >
              <h5 style={{ color: "#22d3ee", margin: "0 0 4px 0", fontSize: "13px", fontWeight: 700 }}>
                ⚡ AUTOMATIC SCHEMA DISCOVERY
              </h5>
              <p style={{ color: "#cbd5e1", margin: 0, fontSize: "12px", lineHeight: 1.5 }}>
                When you modify a text element carrying <code>data-ve-db-table</code> and <code>data-ve-db-column</code>, the engine skips disk file writes. Instead, it fires a database update query against the SQL table and column resolved from the target attributes.
              </p>
            </div>
          </div>
        );

      case "editing":
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
              <span style={{ fontSize: "20px" }}>✏️</span>
              <h2 style={{ fontSize: "22px", fontWeight: 800, color: "#ffffff", margin: 0 }}>
                Edit Mode & Transaction History
              </h2>
            </div>
            <p style={{ fontSize: "14px", color: "#94a3b8", marginBottom: "16px" }}>
              Edit Mode toggles the pointer capture engine, letting you perform drag operations, text modifications, and AI prompts within a draft transaction sandbox.
            </p>

            <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
              Transaction Buffers & Draft states
            </h3>
            <p style={{ fontSize: "13px", color: "#cbd5e1", marginBottom: "12px" }}>
              Changes are never written immediately to production files or SQL records. Updates are collected in a draft buffer:
            </p>
            <ul style={{ paddingLeft: "20px", color: "#cbd5e1", fontSize: "12.5px", lineHeight: 1.6, marginBottom: "20px" }}>
              <li style={{ marginBottom: "6px" }}>
                <strong>draftDb:</strong> Holds localized key-value changes targeting database bindings.
              </li>
              <li style={{ marginBottom: "6px" }}>
                <strong>draftOffsets:</strong> Caches dynamic drag coordinates for absolute layouts.
              </li>
              <li style={{ marginBottom: "6px" }}>
                <strong>codeMutations:</strong> Gathers raw JSX text adjustments.
              </li>
            </ul>

            <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
              Undo & Redo Command Stack
            </h3>
            <p style={{ fontSize: "13px", color: "#cbd5e1", marginBottom: "8px" }}>
              Every canvas operation logs a command entry. The dashboard dynamically updates its action buttons, locking the Undo/Redo operations if no actions target the currently active elements.
            </p>
            <pre style={{
              backgroundColor: "#09090b",
              padding: "12px",
              borderRadius: "6px",
              border: "1px solid #27272a",
              fontFamily: "var(--font-mono), monospace",
              fontSize: "11px",
              color: "#e2e8f0",
              overflowX: "auto"
            }}>
{`interface MutationCommand {
  type: "TEXT_MUTATION" | "LAYOUT_DRAG";
  targetVeId: string;
  oldValue: string | { x: number; y: number };
  newValue: string | { x: number; y: number };
}`}
            </pre>
          </div>
        );

      case "selection":
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
              <span style={{ fontSize: "20px" }}>📐</span>
              <h2 style={{ fontSize: "22px", fontWeight: 800, color: "#ffffff", margin: 0 }}>
                Selection, Marquee & Alignment
              </h2>
            </div>
            <p style={{ fontSize: "14px", color: "#94a3b8", marginBottom: "16px" }}>
              VisualEngine provides high-fidelity selection marquees to pinpoint layout layers without interfering with DOM event bubbling.
            </p>

            <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
              Marquee Selection Engine
            </h3>
            <p style={{ fontSize: "13px", color: "#cbd5e1", marginBottom: "12px" }}>
              Dragging your mouse compiles coordinate bounds (top, left, width, height) relative to the canvas workspace viewport. 
              The layout engine executes 2D coordinate box intersection math to select items:
            </p>
            <pre style={{
              backgroundColor: "#09090b",
              padding: "12px",
              borderRadius: "6px",
              border: "1px solid #27272a",
              fontFamily: "var(--font-mono), monospace",
              fontSize: "11px",
              color: "#cbd5e1",
              overflowX: "auto",
              marginBottom: "16px"
            }}>
{`// Collision Box intersection logic:
const matches = domElements.filter(el => {
  const r = el.getBoundingClientRect();
  return (
    r.left >= marquee.left &&
    r.right <= marquee.right &&
    r.top >= marquee.top &&
    r.bottom <= marquee.bottom
  );
});`}
            </pre>

            <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
              Leaf Text Extraction accordion
            </h3>
            <p style={{ fontSize: "13px", color: "#cbd5e1", marginBottom: "12px" }}>
              If you drag-select a block (or click "Select Entire Page"), VisualEngine filters out structural containers like <code>div</code>. It compiles a clean leaf text accordion containing only standard text components (`h1`, `span`, `p`, etc.), letting you modify independent strings separately.
            </p>
          </div>
        );

      case "sharding":
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
              <span style={{ fontSize: "20px" }}>⚙️</span>
              <h2 style={{ fontSize: "22px", fontWeight: 800, color: "#ffffff", margin: 0 }}>
                Database Sharding Router
              </h2>
            </div>
            <p style={{ fontSize: "14px", color: "#94a3b8", marginBottom: "16px" }}>
              For high-scale production, VisualEngine routes schema updates across multiple PostgreSQL shards using the <code>ShardDirectory</code>.
            </p>

            <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
              Dynamic Connection Pooling
            </h3>
            <p style={{ fontSize: "13px", color: "#cbd5e1", marginBottom: "12px" }}>
              Connections are established lazily on the first query request using the resolved environment connection string credentials:
            </p>
            <pre style={{
              backgroundColor: "#09090b",
              padding: "12px",
              borderRadius: "6px",
              border: "1px solid #27272a",
              fontFamily: "var(--font-mono), monospace",
              fontSize: "11.5px",
              color: "#e2e8f0",
              overflowX: "auto",
              marginBottom: "16px"
            }}>
{`// packages/core/src/db-sync/ShardDirectory.ts
const envVarName = \`DATABASE_URL_\${shardId.toUpperCase()}\`;
const connectionString = process.env[envVarName] || process.env.DATABASE_URL;

const pool = new Pool({
  connectionString: connectionString,
  max: 10,
  idleTimeoutMillis: 30000
});`}
            </pre>

            <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
              Local Development Memory Fallback
            </h3>
            <p style={{ fontSize: "13px", color: "#cbd5e1", marginBottom: "8px" }}>
              To prevent terminal log spam and ECONNREFUSED alerts during database-less testing, VisualEngine automatically falls back to an in-memory session registry when database services are offline.
            </p>
          </div>
        );

      case "caching":
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
              <span style={{ fontSize: "20px" }}>⚡</span>
              <h2 style={{ fontSize: "22px", fontWeight: 800, color: "#ffffff", margin: 0 }}>
                Redis Cache Invalidation
              </h2>
            </div>
            <p style={{ fontSize: "14px", color: "#94a3b8", marginBottom: "16px" }}>
              When database structures are modified on the visual canvas, active client application cache layers must be updated to prevent stale UI renders.
            </p>

            <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
              Active Eviction broadcasts
            </h3>
            <p style={{ fontSize: "13px", color: "#cbd5e1", marginBottom: "12px" }}>
              The <code>CacheInvalidationService</code> initiates Redis key evictions using pattern-matching channels:
            </p>
            <pre style={{
              backgroundColor: "#09090b",
              padding: "12px",
              borderRadius: "6px",
              border: "1px solid #27272a",
              fontFamily: "var(--font-mono), monospace",
              fontSize: "11px",
              color: "#e2e8f0",
              overflowX: "auto",
              marginBottom: "16px"
            }}>
{`// packages/core/src/db-sync/CacheInvalidationService.ts
const redis = new Redis(process.env.REDIS_URL);

// Broadcast cache eviction
await redis.publish(
  "cache:eviction:channel",
  JSON.stringify({ table, rowKey, timestamp: Date.now() })
);`}
            </pre>

            <p style={{ fontSize: "13px", color: "#cbd5e1" }}>
              All running Next.js/React servers listening to this channel immediately clear their local caches for the evicted table structures, guaranteeing real-time global consistency.
            </p>
          </div>
        );

      case "gating":
        return (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
              <span style={{ fontSize: "20px" }}>🔒</span>
              <h2 style={{ fontSize: "22px", fontWeight: 800, color: "#ffffff", margin: 0 }}>
                Enterprise Domain Gating
              </h2>
            </div>
            <p style={{ fontSize: "14px", color: "#94a3b8", marginBottom: "16px" }}>
              VisualEngine provides strict authorization gates. Access is validated purely at the request level to secure canvas editing functionality.
            </p>

            <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
              Query String & Host Header Verification
            </h3>
            <p style={{ fontSize: "13px", color: "#cbd5e1", marginBottom: "12px" }}>
              The engine matches request coordinates against a mapping of approved hosts and passwords in <code>visualengine.config.json</code>:
            </p>
            <pre style={{
              backgroundColor: "#09090b",
              padding: "12px",
              borderRadius: "6px",
              border: "1px solid #27272a",
              fontFamily: "var(--font-mono), monospace",
              fontSize: "11px",
              color: "#cbd5e1",
              overflowX: "auto",
              marginBottom: "16px"
            }}>
{`// Security check query matches:
const hostname = request.headers.host;
const secretKey = request.query.ve_secret;
const expectedKey = config.domainKeys[hostname];

if (!expectedKey || secretKey !== expectedKey) {
  // Access revoked. Canvas overlay is stripped.
  throw new Error("Unauthorized host gateway access");
}`}
            </pre>

            <div
              style={{
                backgroundColor: "rgba(239, 68, 68, 0.05)",
                borderLeft: "4px solid #ef4444",
                borderRadius: "4px",
                padding: "12px 14px",
                marginBottom: "16px"
              }}
            >
              <h5 style={{ color: "#f87171", margin: "0 0 4px 0", fontSize: "13px", fontWeight: 700 }}>
                🚨 HOST TAMPERING PROTECTION
              </h5>
              <p style={{ color: "#cbd5e1", margin: 0, fontSize: "12px", lineHeight: 1.5 }}>
                If you modify the URL parameters in the address bar to remove the secret token, the frontend's security runtime immediately invalidates the session context, wiping all editor bindings and clearing active canvas states.
              </p>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div
      data-testid="docs-modal-overlay"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(9, 9, 11, 0.85)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 11000
      }}
      onClick={onClose}
    >
      <div
        className="glass-panel"
        style={{
          width: "960px",
          height: "640px",
          padding: "24px",
          display: "flex",
          flexDirection: "column",
          color: "#fafafa",
          backgroundColor: "#09090b",
          border: "1px solid #27272a",
          borderRadius: "12px",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.6), 0 0 30px rgba(6, 182, 212, 0.1)",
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
            <span style={{ fontSize: "22px" }}>⚡</span>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <h3
                style={{
                  fontSize: "16px",
                  fontWeight: 800,
                  margin: 0,
                  color: "#ffffff"
                }}
              >
                VisualEngine Documentation
              </h3>
              <span style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                v1.0.0 • Architecture & Integration Portal
              </span>
            </div>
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
        <div style={{ display: "flex", flex: 1, overflow: "hidden", gap: "24px" }}>
          {/* Tabs Side Navigation */}
          <div
            style={{
              width: "220px",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              borderRight: "1px solid #27272a",
              paddingRight: "16px",
              overflowY: "auto"
            }}
          >
            <div style={{ fontSize: "10px", fontWeight: 700, color: "#64748b", padding: "8px 12px 4px 12px", letterSpacing: "0.05em" }}>GETTING STARTED</div>
            <button
              onClick={() => setActiveTab("intro")}
              style={tabButtonStyle(activeTab === "intro")}
            >
              🚀 Introduction
            </button>
            <button
              onClick={() => setActiveTab("install")}
              style={tabButtonStyle(activeTab === "install")}
            >
              📦 Installation & Setup
            </button>

            <div style={{ fontSize: "10px", fontWeight: 700, color: "#64748b", padding: "16px 12px 4px 12px", letterSpacing: "0.05em" }}>CORE ARCHITECTURE</div>
            <button
              onClick={() => setActiveTab("ast")}
              style={tabButtonStyle(activeTab === "ast")}
            >
              🧩 AST Compiler
            </button>
            <button
              onClick={() => setActiveTab("akg")}
              style={tabButtonStyle(activeTab === "akg")}
            >
              🌐 Live AKG Engine
            </button>
            <button
              onClick={() => setActiveTab("binding")}
              style={tabButtonStyle(activeTab === "binding")}
            >
              🧬 Bi-directional Bindings
            </button>

            <div style={{ fontSize: "10px", fontWeight: 700, color: "#64748b", padding: "16px 12px 4px 12px", letterSpacing: "0.05em" }}>INTERACTIVE CANVAS</div>
            <button
              onClick={() => setActiveTab("editing")}
              style={tabButtonStyle(activeTab === "editing")}
            >
              ✏️ Edit Mode & History
            </button>
            <button
              onClick={() => setActiveTab("selection")}
              style={tabButtonStyle(activeTab === "selection")}
            >
              📐 Selection & Marquee
            </button>

            <div style={{ fontSize: "10px", fontWeight: 700, color: "#64748b", padding: "16px 12px 4px 12px", letterSpacing: "0.05em" }}>SCALING & SECURITY</div>
            <button
              onClick={() => setActiveTab("sharding")}
              style={tabButtonStyle(activeTab === "sharding")}
            >
              ⚙️ DB Sharding Router
            </button>
            <button
              onClick={() => setActiveTab("caching")}
              style={tabButtonStyle(activeTab === "caching")}
            >
              ⚡ Redis Evictions
            </button>
            <button
              onClick={() => setActiveTab("gating")}
              style={tabButtonStyle(activeTab === "gating")}
            >
              🔒 Enterprise Gating
            </button>
          </div>

          {/* Tab Contents Panel */}
          <div
            style={{
              flex: 1,
              overflowY: "auto",
              paddingRight: "8px",
              fontSize: "13px",
              color: "#cbd5e1",
              lineHeight: "1.6"
            }}
          >
            {renderTabContent()}
          </div>
        </div>
      </div>
    </div>
  );
}

function tabButtonStyle(isActive: boolean): React.CSSProperties {
  return {
    textAlign: "left",
    padding: "8px 12px",
    borderRadius: "6px",
    border: "none",
    cursor: "pointer",
    fontSize: "12px",
    fontWeight: isActive ? 700 : 500,
    backgroundColor: isActive ? "rgba(6, 182, 212, 0.15)" : "transparent",
    color: isActive ? "#22d3ee" : "#94a3b8",
    transition: "all 0.15s",
    display: "flex",
    alignItems: "center",
    gap: "6px"
  };
}
