import React, { useState, useEffect } from "react";
import { useVisualEngine } from "../context/VisualEngineContext";
import { useViewport } from "../hooks/useViewport";
import {
  Undo2,
  Redo2,
  FileText,
  AlertTriangle,
  RotateCcw,
  Save,
  Sun,
  Moon,
  BookOpen,
  Globe,
  Monitor,
  Tablet,
  Smartphone,
  Maximize
} from "lucide-react";

interface TopBarProps {
  onOpenDocs?: () => void;
}

export function TopBar({ onOpenDocs }: TopBarProps) {
  const {
    canvasViewport,
    setCanvasViewport,
    mode,
    setMode,
    selectedRole,
    setSelectedRole,
    undoStack,
    redoStack,
    handleUndo,
    handleRedo,
    hasChanges,
    saveChanges,
    discardChanges,
    publishChanges,
    graphNodes,
    setSelectedNodeId,
    setIntersectedNodes,
    setShowAiPopup,
    setAiPopupPosition,
    setPopupPositionMode,
    setIsLexicalEdit,
    setMarqueeRect,
    addLog
  } = useVisualEngine();

  const { isMobile, isNarrow } = useViewport();

  // Dark/Light Mode state
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    if (typeof window !== "undefined") {
      return document.documentElement.classList.contains("light") ? "light" : "dark";
    }
    return "dark";
  });

  useEffect(() => {
    const savedTheme = localStorage.getItem("ve_theme");
    if (savedTheme === "light") {
      document.documentElement.classList.add("light");
      setTheme("light");
    } else {
      document.documentElement.classList.remove("light");
      setTheme("dark");
    }
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    if (nextTheme === "light") {
      document.documentElement.classList.add("light");
      localStorage.setItem("ve_theme", "light");
    } else {
      document.documentElement.classList.remove("light");
      localStorage.setItem("ve_theme", "dark");
    }
    addLog("info", `Switched theme to ${nextTheme} mode.`);
  };

  const handleSelectPage = () => {
    const pageNode = graphNodes.find((n) => n.type === "Page");
    if (pageNode) {
      setSelectedNodeId(pageNode.id);
      setIntersectedNodes([pageNode.id]);
      setShowAiPopup(true);
      setPopupPositionMode("below");
      setAiPopupPosition({ x: window.innerWidth / 2 - 140, y: 60 });
      setIsLexicalEdit(false);
      setMarqueeRect(null);
      addLog("info", "Selected full page workspace node.");
    } else {
      addLog("error", "No active Page node discovered in AST.");
    }
  };

  return (
    <header
      style={{
        minHeight: "48px",
        background: "var(--tg-header-bg, rgba(10, 10, 12, 0.95))",
        backdropFilter: "blur(12px)",
        borderBottom: "1px solid hsl(var(--border))",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: isNarrow ? "wrap" : "nowrap",
        gap: isNarrow ? "8px" : "0",
        padding: isMobile ? "6px 10px" : isNarrow ? "8px 12px" : "0 20px",
        color: "hsl(var(--text-main))",
        zIndex: 1000,
        userSelect: "none"
      }}
    >
      {/* Left Section: Branding, Mode & Role selectors */}
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: isMobile ? "8px" : "16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <svg width="20" height="20" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="ve-topbar-bg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#863bff" />
                <stop offset="1" stopColor="#4f46e5" />
              </linearGradient>
            </defs>
            <rect width="32" height="32" rx="8" fill="url(#ve-topbar-bg)" />
            <path d="M8 9 L16 23 L24 9" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <circle cx="16" cy="23" r="2.5" fill="#22d3ee" />
          </svg>
          <span
            style={{
              fontSize: "14px",
              fontWeight: 800,
              letterSpacing: "0.02em",
              color: "hsl(var(--text-main))"
            }}
          >
            {isMobile ? "VE Studio" : "VisualEngine Studio"}
          </span>
        </div>

        {!isMobile && (
          <div style={{ height: "16px", width: "1px", backgroundColor: "hsl(var(--border))" }}></div>
        )}

        {/* Mode toggle */}
        <div
          style={{
            display: "flex",
            background: "rgba(255, 255, 255, 0.05)",
            borderRadius: "6px",
            padding: "2px",
            gap: "2px",
            border: "1px solid hsl(var(--border))"
          }}
        >
          <button
            onClick={() => setMode("preview")}
            style={{
              padding: "3px 10px",
              fontSize: "11px",
              fontWeight: 600,
              borderRadius: "4px",
              border: "none",
              cursor: "pointer",
              backgroundColor: mode === "preview" ? "rgba(255, 255, 255, 0.1)" : "transparent",
              color: mode === "preview" ? "hsl(var(--text-main))" : "hsl(var(--text-muted))",
              transition: "all 0.2s"
            }}
          >
            Preview
          </button>
          <button
            onClick={() => setMode("edit")}
            style={{
              padding: "3px 10px",
              fontSize: "11px",
              fontWeight: 600,
              borderRadius: "4px",
              border: "none",
              cursor: "pointer",
              backgroundColor: mode === "edit" ? "hsl(var(--primary))" : "transparent",
              color: "#ffffff",
              transition: "all 0.2s"
            }}
          >
            Edit Mode
          </button>
        </div>

        {/* Role dropdown */}
        {mode === "edit" && (
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            {!isMobile && (
              <span style={{ fontSize: "11px", color: "hsl(var(--text-muted))" }}>Role:</span>
            )}
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value)}
              style={{
                backgroundColor: "rgba(255, 255, 255, 0.05)",
                border: "1px solid hsl(var(--border))",
                borderRadius: "4px",
                padding: "2px 6px",
                color: "hsl(var(--text-main))",
                fontSize: "11px",
                outline: "none",
                cursor: "pointer"
              }}
            >
              {/* Values must match the role names used by the guardrails. */}
              <option value="guest">Guest</option>
              <option value="user">User</option>
              <option value="admin">Admin</option>
              <option value="owner">Owner</option>
            </select>
          </div>
        )}
      </div>

      {/* Center Section: Core Actions (Undo/Redo & Select Page) */}
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: isMobile ? "6px" : "12px" }}>
        {mode === "edit" && (
          <>
            <div
              style={{
                display: "flex",
                background: "rgba(255, 255, 255, 0.03)",
                border: "1px solid hsl(var(--border))",
                borderRadius: "6px",
                padding: "2px",
                gap: "2px"
              }}
            >
              {[
                { id: "responsive", icon: Maximize, label: "Responsive" },
                { id: "desktop", icon: Monitor, label: "PC" },
                { id: "tablet", icon: Tablet, label: "Tablet" },
                { id: "mobile", icon: Smartphone, label: "Mobile" },
              ].map((vp) => (
                <button
                  key={vp.id}
                  onClick={() => setCanvasViewport(vp.id as any)}
                  style={{
                    backgroundColor: canvasViewport === vp.id ? "rgba(255, 255, 255, 0.1)" : "transparent",
                    color: canvasViewport === vp.id ? "hsl(var(--text-main))" : "hsl(var(--text-muted))",
                    border: "none",
                    borderRadius: "4px",
                    padding: "4px 8px",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    cursor: "pointer",
                    transition: "all 0.2s"
                  }}
                  title={vp.label}
                >
                  <vp.icon size={13} />
                </button>
              ))}
            </div>
            
            <div style={{ height: "16px", width: "1px", backgroundColor: "hsl(var(--border))" }}></div>

            <div
              style={{
                display: "flex",
                background: "rgba(255, 255, 255, 0.03)",
                border: "1px solid hsl(var(--border))",
                borderRadius: "6px",
                padding: "2px",
                gap: "2px"
              }}
            >
              <button
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                style={{
                  backgroundColor: "transparent",
                  border: "none",
                  borderRadius: "4px",
                  padding: "4px 8px",
                  color: undoStack.length === 0 ? "rgba(255,255,255,0.2)" : "hsl(var(--text-main))",
                  fontSize: "11px",
                  fontWeight: 600,
                  cursor: undoStack.length === 0 ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  transition: "background 0.2s"
                }}
                onMouseOver={(e) => {
                  if (undoStack.length > 0) e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.08)";
                }}
                onMouseOut={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                }}
                title="Undo change (⌘Z)"
              >
                <Undo2 size={13} />
                {!isMobile && <span>Undo</span>}
              </button>
              <div style={{ width: "1px", background: "hsl(var(--border))", margin: "2px 0" }}></div>
              <button
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                style={{
                  backgroundColor: "transparent",
                  border: "none",
                  borderRadius: "4px",
                  padding: "4px 8px",
                  color: redoStack.length === 0 ? "rgba(255,255,255,0.2)" : "hsl(var(--text-main))",
                  fontSize: "11px",
                  fontWeight: 600,
                  cursor: redoStack.length === 0 ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  transition: "background 0.2s"
                }}
                onMouseOver={(e) => {
                  if (redoStack.length > 0) e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.08)";
                }}
                onMouseOut={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                }}
                title="Redo change (⌘⇧Z)"
              >
                {!isMobile && <span>Redo</span>}
                <Redo2 size={13} />
              </button>
            </div>

            <button
              onClick={handleSelectPage}
              style={{
                backgroundColor: "rgba(255, 255, 255, 0.03)",
                border: "1px solid hsl(var(--border))",
                borderRadius: "6px",
                padding: "5px 12px",
                color: "hsl(var(--text-main))",
                fontSize: "11px",
                fontWeight: 600,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "6px",
                transition: "all 0.2s"
              }}
              onMouseOver={(e) => {
                e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.08)";
                e.currentTarget.style.borderColor = "hsl(var(--accent-cyan))";
              }}
              onMouseOut={(e) => {
                e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.03)";
                e.currentTarget.style.borderColor = "hsl(var(--border))";
              }}
            >
              <FileText size={13} />
              {!isMobile && <span>Select Entire Page</span>}
            </button>
          </>
        )}
      </div>

      {/* Right Section: Theme Toggle & Transaction controls */}
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: isMobile ? "6px" : "12px" }}>
        {/* Dark/Light mode selector */}
        <button
          onClick={toggleTheme}
          style={{
            background: "rgba(255, 255, 255, 0.03)",
            border: "1px solid hsl(var(--border))",
            borderRadius: "6px",
            width: "28px",
            height: "28px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "hsl(var(--text-main))",
            cursor: "pointer",
            transition: "background 0.2s"
          }}
          onMouseOver={(e) => (e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.08)")}
          onMouseOut={(e) => (e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.03)")}
          title={theme === "dark" ? "Switch to Light Mode" : "Switch to Night Mode"}
        >
          {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
        </button>

        {mode === "edit" && (
          <a
            href="https://visualengine-studio.vercel.app"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              if (onOpenDocs) {
                e.preventDefault();
                onOpenDocs();
              }
            }}
            style={{
              backgroundColor: "transparent",
              color: "hsl(var(--text-main))",
              border: "1px solid hsl(var(--border))",
              borderRadius: "6px",
              padding: "5px 10px",
              fontSize: "11px",
              fontWeight: 600,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "4px",
              textDecoration: "none",
              transition: "background 0.2s"
            }}
            onMouseOver={(e) => (e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.08)")}
            onMouseOut={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
          >
            <BookOpen size={13} />
            {!isMobile && <span>Docs</span>}
          </a>
        )}

        {!isMobile && (
          <div style={{ height: "16px", width: "1px", backgroundColor: "hsl(var(--border))" }}></div>
        )}

        {!isMobile &&
          (hasChanges && mode === "edit" ? (
            <span style={{ fontSize: "11px", color: "hsl(var(--accent-cyan))" }}>Draft unsaved</span>
          ) : (
            <span style={{ fontSize: "11px", color: "hsl(var(--text-muted))" }}>Synced</span>
          ))}

        {mode === "edit" && (
          <button
            onClick={publishChanges}
            disabled={!hasChanges}
            title={hasChanges ? "Publish draft changes" : "No draft changes to publish"}
            style={{
              backgroundColor: hasChanges ? "#6366f1" : "#27272a",
              color: hasChanges ? "#ffffff" : "#71717a",
              border: "none",
              borderRadius: "6px",
              padding: "5px 14px",
              fontSize: "11px",
              fontWeight: 700,
              cursor: hasChanges ? "pointer" : "not-allowed",
              opacity: hasChanges ? 1 : 0.55,
              display: "flex",
              alignItems: "center",
              gap: "4px",
              boxShadow: hasChanges ? "0 0 10px rgba(99, 102, 241, 0.4)" : "none",
              marginLeft: isMobile ? "0" : "10px"
            }}
          >
            <Globe size={13} />
            <span>Publish</span>
          </button>
        )}
      </div>
    </header>
  );
}
