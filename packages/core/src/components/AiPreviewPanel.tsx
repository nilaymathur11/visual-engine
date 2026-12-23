import React from "react";
import { useVisualEngine } from "../context/VisualEngineContext";

/**
 * Shows AI edits before they land in the draft.
 * Accept applies one row; Reject drops it; Close leaves unaccepted rows out.
 */
export function AiPreviewPanel() {
  const { aiPreview, acceptAiPreviewRow, rejectAiPreviewRow, closeAiPreview } =
    useVisualEngine();

  if (!aiPreview) return null;

  const pendingCount = aiPreview.rows.filter((row) => row.status === "pending").length;

  return (
    <div
      data-testid="ai-preview-panel"
      role="dialog"
      aria-label="AI changes ready"
      style={{
        position: "fixed",
        right: "16px",
        bottom: "16px",
        width: "min(430px, calc(100vw - 24px))",
        maxHeight: "calc(100vh - 100px)",
        overflowY: "auto",
        boxSizing: "border-box",
        padding: "16px",
        display: "flex",
        flexDirection: "column",
        gap: "10px",
        backgroundColor: "#09090b",
        border: "1px solid #27272a",
        borderRadius: "12px",
        color: "#fafafa",
        boxShadow: "0 20px 40px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,255,255,0.04)",
        fontFamily: "Inter, system-ui, sans-serif",
        zIndex: 2147483646
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
          <span style={{ fontSize: "13px", fontWeight: 700, color: "#22d3ee" }}>
            AI changes ready
          </span>
          <span data-testid="ai-preview-summary" style={{ fontSize: "11px", color: "#a1a1aa" }}>
            {pendingCount} pending · {aiPreview.rows.length} total
          </span>
        </div>
        <button
          type="button"
          data-testid="ai-preview-close"
          onClick={closeAiPreview}
          style={{
            backgroundColor: "#18181b",
            color: "#e4e4e7",
            border: "1px solid #3f3f46",
            borderRadius: "6px",
            padding: "5px 10px",
            fontSize: "11px",
            fontWeight: 600,
            cursor: "pointer"
          }}
        >
          Close
        </button>
      </div>

      {aiPreview.message && (
        <p
          data-testid="ai-preview-message"
          style={{ margin: 0, fontSize: "12px", lineHeight: "1.5", color: "#d4d4d8" }}
        >
          {aiPreview.message}
        </p>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        {aiPreview.rows.map((row) => {
          const stale = row.status === "stale";
          return (
            <div
              key={row.id}
              data-testid="ai-preview-row"
              data-status={row.status}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "5px",
                padding: "9px 10px",
                backgroundColor: "#111114",
                border: `1px solid ${stale ? "#7f1d1d" : row.status === "accepted" ? "#166534" : "#27272a"}`,
                borderRadius: "8px"
              }}
            >
              <div
                data-testid="ai-preview-element"
                style={{ fontSize: "12px", fontWeight: 700, color: "#fafafa", wordBreak: "break-word" }}
              >
                {row.element}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "2px", fontSize: "11px", fontFamily: "monospace" }}>
                <span data-testid="ai-preview-old" style={{ color: "#a1a1aa", wordBreak: "break-word" }}>
                  <span style={{ color: "#71717a" }}>Old: </span>
                  {row.oldValue}
                </span>
                <span data-testid="ai-preview-new" style={{ color: "#e4e4e7", wordBreak: "break-word" }}>
                  <span style={{ color: "#71717a" }}>New: </span>
                  {row.newValue}
                </span>
              </div>

              {stale && (
                <div
                  data-testid="ai-preview-stale"
                  style={{ fontSize: "11px", fontWeight: 600, color: "#fca5a5" }}
                >
                  Element changed, refresh
                </div>
              )}

              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "2px" }}>
                <button
                  type="button"
                  data-testid="ai-preview-accept"
                  disabled={row.status !== "pending"}
                  onClick={() => void acceptAiPreviewRow(row.id)}
                  style={{
                    backgroundColor: row.status === "pending" ? "#22d3ee" : "#18181b",
                    color: row.status === "pending" ? "#09090b" : "#71717a",
                    border: row.status === "pending" ? "none" : "1px solid #27272a",
                    borderRadius: "6px",
                    padding: "5px 10px",
                    fontSize: "11px",
                    fontWeight: 700,
                    cursor: row.status === "pending" ? "pointer" : "not-allowed"
                  }}
                >
                  Accept
                </button>
                <button
                  type="button"
                  data-testid="ai-preview-reject"
                  disabled={row.status !== "pending"}
                  onClick={() => rejectAiPreviewRow(row.id)}
                  style={{
                    backgroundColor: "transparent",
                    color: row.status === "pending" ? "#e4e4e7" : "#71717a",
                    border: "1px solid #3f3f46",
                    borderRadius: "6px",
                    padding: "5px 10px",
                    fontSize: "11px",
                    fontWeight: 600,
                    cursor: row.status === "pending" ? "pointer" : "not-allowed"
                  }}
                >
                  Reject
                </button>
                {row.status === "accepted" && (
                  <span data-testid="ai-preview-applied" style={{ fontSize: "11px", fontWeight: 600, color: "#4ade80" }}>
                    Applied
                  </span>
                )}
                {row.status === "rejected" && (
                  <span data-testid="ai-preview-rejected" style={{ fontSize: "11px", fontWeight: 600, color: "#a1a1aa" }}>
                    Rejected
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <p style={{ margin: 0, fontSize: "11px", color: "#71717a", lineHeight: "1.5" }}>
        Closing this panel applies nothing. Accepted rows stay in the draft.
      </p>
    </div>
  );
}
