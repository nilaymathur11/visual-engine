"use client";

import React, { useState, useEffect, useRef } from "react";
import { useVisualEngine } from "../context/VisualEngineContext";
import { useViewport } from "../hooks/useViewport";
import {
  Undo2,
  Redo2,
  FileText,
  AlertTriangle,
  RotateCcw,
  Sun,
  Moon,
  BookOpen,
  Keyboard,
  Monitor,
  Tablet,
  Smartphone,
  Maximize,
  Settings,
  GitPullRequest,
  GitBranch,
  History,
  Sparkles,
  MoreHorizontal,
  ShieldCheck,
  Eye
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "./ui/dropdown-menu";
import { ShortcutsDialog } from "./ShortcutsDialog";

interface TopBarProps {
  onOpenDocs?: () => void;
}

const VIEWPORTS = [
  { id: "responsive", label: "Responsive", icon: Maximize },
  { id: "desktop", label: "Desktop", icon: Monitor },
  { id: "tablet", label: "Tablet", icon: Tablet },
  { id: "mobile", label: "Mobile", icon: Smartphone }
] as const;

const ROLES = [
  { value: "guest", label: "Guest" },
  { value: "user", label: "User" },
  { value: "admin", label: "Admin" },
  { value: "owner", label: "Owner" }
];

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
    undoLastAiPrompt,
    canUndoLastPrompt,
    hasChanges,
    publishChanges,
    publishBranches,
    publishBranch,
    setPublishBranch,
    publishBranchesLoading,
    publishBranchError,
    branchPreviewLoading,
    branchPreviewError,
    branchPreviewCount,
    revertLastPublish,
    lastPullRequest,
    setSettingsOpen,
    setSetupOpen,
    setHistoryOpen,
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
  const shortcutsDialog = useRef<HTMLDialogElement>(null);
  const shortcutsSelected = useRef(false);
  const prNumber = lastPullRequest?.url?.match(/\/pull\/(\d+)/)?.[1];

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

  const activeViewport =
    VIEWPORTS.find((viewport) => viewport.id === canvasViewport) || VIEWPORTS[0];
  const ActiveViewportIcon = activeViewport.icon;
  const roleLabel = ROLES.find((role) => role.value === selectedRole)?.label || selectedRole;
  const branchOptions = publishBranches.length > 0 ? publishBranches : ["main"];
  const compact = isMobile || isNarrow;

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
        gap: isNarrow ? "8px" : "10px",
        padding: isMobile ? "6px 10px" : isNarrow ? "8px 12px" : "0 16px",
        color: "hsl(var(--text-main))",
        zIndex: 1000,
        userSelect: "none"
      }}
    >
      {/* Left: brand, mode and role */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: isMobile ? "6px" : "10px",
          minWidth: 0
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "7px" }}>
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
              fontSize: "13px",
              fontWeight: 800,
              letterSpacing: "0.01em",
              color: "hsl(var(--text-main))"
            }}
          >
            {isMobile ? "VE" : "VisualEngine"}
          </span>
        </div>

        {!isMobile && (
          <div style={{ height: "16px", width: "1px", backgroundColor: "hsl(var(--border))" }} />
        )}

        {/* Preview / Edit segmented control */}
        <div className="ve-topbar-group" role="group" aria-label="Editor mode">
          <button
            type="button"
            data-testid="mode-preview"
            className="ve-topbar-icon-button"
            onClick={() => setMode("preview")}
            style={{
              backgroundColor: mode === "preview" ? "rgba(255, 255, 255, 0.12)" : "transparent",
              color: mode === "preview" ? "hsl(var(--text-main))" : "hsl(var(--text-muted))"
            }}
          >
            Preview
          </button>
          <button
            type="button"
            data-testid="mode-edit"
            className="ve-topbar-icon-button"
            onClick={() => setMode("edit")}
            style={{
              backgroundColor: mode === "edit" ? "hsl(var(--primary))" : "transparent",
              color: "#ffffff"
            }}
          >
            Edit
          </button>
        </div>

        {mode === "edit" && (
          <>
            {!isMobile && (
              <div style={{ height: "16px", width: "1px", backgroundColor: "hsl(var(--border))" }} />
            )}
            <Select value={selectedRole} onValueChange={setSelectedRole}>
              <SelectTrigger
                data-testid="role-select"
                aria-label="Role"
                title="Role for locks and guardrails"
                style={{ maxWidth: "116px" }}
              >
                <SelectValue>
                  <ShieldCheck size={12} />
                  <span>{roleLabel}</span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((role) => (
                  <SelectItem key={role.value} value={role.value} data-testid={`role-${role.value}`}>
                    {role.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={canvasViewport}
              onValueChange={(value) =>
                setCanvasViewport(value as "responsive" | "desktop" | "tablet" | "mobile")
              }
            >
              <SelectTrigger
                data-testid="viewport-select"
                aria-label="Canvas viewport"
                title={`Canvas viewport: ${activeViewport.label}`}
              >
                <SelectValue>
                  <ActiveViewportIcon size={12} />
                  {!compact && <span>{activeViewport.label}</span>}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {VIEWPORTS.map((viewport) => {
                  const Icon = viewport.icon;
                  return (
                    <SelectItem
                      key={viewport.id}
                      value={viewport.id}
                      data-testid={`viewport-${viewport.id}`}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                        <Icon size={12} />
                        {viewport.label}
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </>
        )}
      </div>

      {/* Right: edit actions, branch, publish and overflow menu */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: isMobile ? "6px" : "8px"
        }}
      >
        {mode === "edit" && (
          <>
            <div className="ve-topbar-group" role="group" aria-label="History">
              <button
                type="button"
                className="ve-topbar-icon-button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                title="Undo change (⌘Z)"
                aria-label="Undo change"
              >
                <Undo2 size={13} />
                {!compact && <span>Undo</span>}
              </button>
              <button
                type="button"
                className="ve-topbar-icon-button"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                title="Redo change (⌘⇧Z)"
                aria-label="Redo change"
              >
                {!compact && <span>Redo</span>}
                <Redo2 size={13} />
              </button>
            </div>

            <span
              data-testid="draft-status"
              className="ve-draft-pill"
              data-dirty={hasChanges ? "true" : "false"}
              title={
                hasChanges
                  ? "Draft changes are not published yet"
                  : "No draft changes to publish"
              }
            >
              <span
                aria-hidden="true"
                style={{
                  width: "6px",
                  height: "6px",
                  borderRadius: "999px",
                  backgroundColor: hasChanges ? "#818cf8" : "#71717a"
                }}
              />
              {compact ? (hasChanges ? "Draft" : "Saved") : hasChanges ? "Draft unsaved" : "Saved"}
            </span>

            {/* Branch picker next to Publish */}
            <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
              <Select
                value={publishBranch || branchOptions[0]}
                onValueChange={(value) => {
                  setPublishBranch(value);
                  addLog("info", `[Publisher] Target branch set to ${value}.`);
                }}
                disabled={publishBranchesLoading}
              >
                <SelectTrigger
                  data-testid="topbar-branch-select"
                  aria-label="Target branch"
                  title={
                    publishBranchError
                      ? `Target branch. ${publishBranchError}`
                      : branchPreviewLoading
                        ? `Loading ${publishBranch || branchOptions[0]} version...`
                        : branchPreviewError
                          ? `Could not show branch version. ${branchPreviewError}`
                          : branchPreviewCount > 0
                            ? `Showing ${branchPreviewCount} change${branchPreviewCount === 1 ? "" : "s"} from ${publishBranch}`
                            : "Base branch for the pull request"
                  }
                  style={{ maxWidth: compact ? "78px" : "150px" }}
                >
                  <SelectValue>
                    <GitBranch size={12} />
                    <span>{publishBranchesLoading ? "Loading..." : publishBranch || branchOptions[0]}</span>
                    {branchPreviewCount > 0 && !branchPreviewLoading && (
                      <span
                        data-testid="branch-preview-indicator"
                        title={`Showing branch version with ${branchPreviewCount} change${branchPreviewCount === 1 ? "" : "s"}`}
                        style={{ display: "inline-flex", color: "#818cf8" }}
                      >
                        <Eye size={11} />
                      </span>
                    )}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {branchOptions.map((name) => (
                    <SelectItem key={name} value={name} data-testid={`branch-option-${name}`}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {(publishBranchError || branchPreviewError) && (
                <span
                  data-testid="topbar-branch-error"
                  title={publishBranchError || branchPreviewError || undefined}
                  style={{ display: "inline-flex", color: "#fbbf24" }}
                >
                  <AlertTriangle size={13} />
                </span>
              )}
            </div>
          </>
        )}

        {lastPullRequest?.url && mode === "edit" && (
          <a
            data-testid="topbar-pr-link"
            href={lastPullRequest.url}
            target="_blank"
            rel="noopener noreferrer"
            title={lastPullRequest.title || "Open pull request"}
            style={{
              backgroundColor: "rgba(74, 222, 128, 0.12)",
              color: "#4ade80",
              border: "1px solid rgba(74, 222, 128, 0.35)",
              borderRadius: "6px",
              padding: "5px 9px",
              fontSize: "11px",
              fontWeight: 700,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "4px",
              textDecoration: "none"
            }}
          >
            <GitPullRequest size={13} />
            <span>{isMobile ? "PR" : prNumber ? `PR #${prNumber}` : "PR"}</span>
          </a>
        )}

        {/* One overflow menu for secondary actions */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              data-testid="topbar-more-button"
              className="ve-topbar-icon-button"
              title="More actions"
              aria-label="More actions"
              style={{
                height: "28px",
                width: "30px",
                padding: 0,
                border: "1px solid hsl(var(--border))",
                background: "rgba(255, 255, 255, 0.03)"
              }}
            >
              <MoreHorizontal size={15} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={() => {
              if (!shortcutsSelected.current) return;
              shortcutsSelected.current = false;
              // Let Radix restore focus to More actions before the dialog records its opener.
              queueMicrotask(() => shortcutsDialog.current?.showModal());
            }}
          >
            {mode === "edit" && (
              <>
                <DropdownMenuLabel>Canvas</DropdownMenuLabel>
                <DropdownMenuItem
                  data-testid="select-page-button"
                  onSelect={handleSelectPage}
                >
                  <FileText size={13} />
                  Select entire page
                </DropdownMenuItem>
                <DropdownMenuItem
                  data-testid="undo-last-prompt"
                  disabled={!canUndoLastPrompt}
                  onSelect={() => void undoLastAiPrompt()}
                >
                  <Sparkles size={13} />
                  Undo last prompt
                </DropdownMenuItem>
                <DropdownMenuItem
                  data-testid="open-history-button"
                  onSelect={() => setHistoryOpen(true)}
                >
                  <History size={13} />
                  History
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Project</DropdownMenuLabel>
                <DropdownMenuItem
                  data-testid="open-setup-button"
                  onSelect={() => setSetupOpen(true)}
                >
                  <Sparkles size={13} />
                  Setup wizard
                </DropdownMenuItem>
                <DropdownMenuItem
                  data-testid="open-settings-button"
                  onSelect={() => setSettingsOpen(true)}
                >
                  <Settings size={13} />
                  Settings
                </DropdownMenuItem>
              </>
            )}

            {lastPullRequest?.url && mode === "edit" && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  data-testid="revert-last-publish-button"
                  onSelect={() => revertLastPublish()}
                >
                  <RotateCcw size={13} />
                  Revert last PR
                </DropdownMenuItem>
              </>
            )}

            <DropdownMenuSeparator />
            <DropdownMenuItem data-testid="topbar-theme-toggle" onSelect={toggleTheme}>
              {theme === "dark" ? <Sun size={13} /> : <Moon size={13} />}
              {theme === "dark" ? "Light theme" : "Dark theme"}
            </DropdownMenuItem>
            <DropdownMenuItem
              aria-haspopup="dialog"
              aria-keyshortcuts="?"
              onSelect={() => {
                shortcutsSelected.current = true;
              }}
            >
              <Keyboard size={13} />
              Shortcuts
              <kbd aria-hidden="true" style={{ marginLeft: "auto" }}>?</kbd>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a
                data-testid="topbar-docs-link"
                href="https://visualengine-studio.vercel.app"
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (onOpenDocs) {
                    e.preventDefault();
                    onOpenDocs();
                  }
                }}
              >
                <BookOpen size={13} />
                Docs
              </a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <ShortcutsDialog dialogRef={shortcutsDialog} />

        {mode === "edit" && (
          <button
            type="button"
            data-testid="publish-button"
            className="ve-topbar-publish"
            onClick={publishChanges}
            disabled={!hasChanges}
            title={
              hasChanges
                ? `Publish draft changes into ${publishBranch || branchOptions[0]}`
                : "No draft changes to publish"
            }
          >
            <GitPullRequest size={14} />
            <span>Publish</span>
          </button>
        )}
      </div>
    </header>
  );
}
