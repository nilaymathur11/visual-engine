import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom";
import { useVisualEngine } from "../context/VisualEngineContext";
import type { VisualCommand } from "@visualengine/types";
import {
  changeType,
  filterHistory,
  historyFilters,
  historyValue,
  type HistoryFilter
} from "./historyFilter";

interface HistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const changeLabels = {
  DB: "Database change",
  Move: "Move element",
  Style: "Style change",
  Code: "Code change"
};

function valueText(value: unknown): string {
  const text = historyValue(value);
  return text.length > 32 ? `${text.slice(0, 31)}…` : text;
}

function timeText(timestamp?: number): string {
  if (!timestamp) return "—";
  try {
    return new Date(timestamp).toLocaleTimeString([], { hour12: false });
  } catch {
    return "—";
  }
}

function elementText(cmd: VisualCommand): string {
  if (cmd.type === "PROP_UPDATE" || cmd.type === "TOGGLE_DATABASE") {
    return cmd.payload.table ? `${cmd.payload.table}.${cmd.payload.field}` : cmd.payload.field;
  }
  const raw = cmd.targetVeId || "";
  return raw.length > 44 ? `…${raw.slice(-44)}` : raw;
}

export function HistoryModal({ isOpen, onClose }: HistoryModalProps) {
  return isOpen ? <HistoryDialog onClose={onClose} /> : null;
}

function HistoryDialog({ onClose }: Pick<HistoryModalProps, "onClose">) {
  const { undoStack, undoToCommand } = useVisualEngine();
  const [filter, setFilter] = useState<HistoryFilter>("All");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const items = filterHistory(undoStack, filter, search);
  const count = items.length === undoStack.length ? items.length : `${items.length} of ${undoStack.length}`;

  const modal = (
    <div
      data-testid="history-modal-overlay"
      className="ve-global-modal"
      onClick={onClose}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.72)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "12px",
        zIndex: 2147483647
      }}
    >
      <div
        data-testid="history-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Change History"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(460px, calc(100vw - 24px))",
          maxHeight: "calc(100vh - 24px)",
          overflowY: "auto",
          boxSizing: "border-box",
          padding: "22px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
          backgroundColor: "#09090b",
          border: "1px solid #27272a",
          borderRadius: "12px",
          color: "#fafafa",
          boxShadow: "0 20px 40px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.04)",
          fontFamily: "Inter, system-ui, sans-serif"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
          <h3 style={{ fontSize: "16px", fontWeight: 700, margin: 0, color: "#22d3ee" }}>
            Change History ({count})
          </h3>
          <button
            type="button"
            data-testid="history-modal-close"
            onClick={onClose}
            aria-label="Close history"
            style={{
              backgroundColor: "#18181b",
              color: "#e4e4e7",
              border: "1px solid #3f3f46",
              borderRadius: "6px",
              padding: "5px 10px",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer"
            }}
          >
            Close
          </button>
        </div>

        <p style={{ fontSize: "12px", lineHeight: "1.5", color: "#a1a1aa", margin: 0 }}>
          Click a change to undo it and every newer change, including hidden ones.
        </p>

        {undoStack.length > 0 && (
          <>
            <input
              type="search"
              aria-label="Search change history"
              placeholder="Search by element, field or value"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                // Keep native text undo/redo out of the editor's window shortcuts.
                if ((e.ctrlKey || e.metaKey) && (e.code === "KeyZ" || e.code === "KeyY")) {
                  e.stopPropagation();
                }
              }}
              style={{
                backgroundColor: "#111114",
                color: "#fafafa",
                border: "1px solid #3f3f46",
                borderRadius: "6px",
                padding: "8px 10px",
                fontSize: "13px",
                flexShrink: 0
              }}
            />
            <div
              role="group"
              aria-label="Change type"
              style={{ display: "flex", gap: "6px", flexWrap: "wrap", flexShrink: 0 }}
            >
              {historyFilters.map((type) => (
                <button
                  key={type}
                  type="button"
                  aria-pressed={filter === type}
                  onClick={() => setFilter(type)}
                  style={{
                    backgroundColor: filter === type ? "#22d3ee" : "#18181b",
                    color: filter === type ? "#09090b" : "#e4e4e7",
                    border: "1px solid #3f3f46",
                    borderRadius: "16px",
                    padding: "6px 8px",
                    fontSize: "12px",
                    fontWeight: 600,
                    cursor: "pointer"
                  }}
                >
                  {type}
                </button>
              ))}
            </div>
          </>
        )}

        {items.length === 0 ? (
          <div role="status" data-testid="history-empty" style={{ fontSize: "12px", color: "#a1a1aa", padding: "8px 0" }}>
            {undoStack.length ? "No matching changes" : "No changes in this session yet."}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "6px", overflowY: "auto", minHeight: "60px" }}>
            {items.map((cmd) => (
              <button
                key={cmd.id}
                type="button"
                data-testid="history-item"
                onClick={() => undoToCommand(cmd.id)}
                title="Undo this change and every newer change"
                style={{
                  textAlign: "left",
                  backgroundColor: "#111114",
                  color: "#e4e4e7",
                  border: "1px solid #27272a",
                  borderRadius: "8px",
                  padding: "8px 10px",
                  cursor: "pointer",
                  display: "flex",
                  flexShrink: 0,
                  flexDirection: "column",
                  gap: "2px",
                  fontFamily: "Inter, system-ui, sans-serif"
                }}
                onMouseOver={(e) => (e.currentTarget.style.borderColor = "#22d3ee")}
                onMouseOut={(e) => (e.currentTarget.style.borderColor = "#27272a")}
              >
                <span style={{ display: "flex", justifyContent: "space-between", gap: "8px", fontSize: "12px", fontWeight: 700 }}>
                  <span style={{ color: "#22d3ee" }}>{changeLabels[changeType[cmd.type]]}</span>
                  <span style={{ color: "#71717a", fontFamily: "monospace", fontWeight: 500 }}>
                    {timeText(cmd.timestamp)}
                  </span>
                </span>
                <span style={{ fontSize: "11px", color: "#a1a1aa", fontFamily: "monospace", wordBreak: "break-all" }}>
                  {elementText(cmd)}
                </span>
                {cmd.author ? (
                  <span data-testid="history-author" style={{ fontSize: "11px", color: "#a1a1aa" }}>
                    by {cmd.author}
                  </span>
                ) : null}
                {(cmd.payload.oldValue !== undefined || cmd.payload.newValue !== undefined) && (
                  <span style={{ fontSize: "11px", fontFamily: "monospace", color: "#71717a", wordBreak: "break-word" }}>
                    {valueText(cmd.payload.oldValue)}
                    {cmd.payload.oldValue !== undefined && cmd.payload.newValue !== undefined ? " → " : ""}
                    {valueText(cmd.payload.newValue)}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document !== "undefined") {
    return ReactDOM.createPortal(modal, document.body);
  }
  return modal;
}
