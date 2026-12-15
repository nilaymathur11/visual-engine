import React from "react";
import ReactDOM from "react-dom";

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  status?: "confirm" | "loading" | "success" | "error";
  branch?: string;
  pullRequestUrl?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  isOpen,
  title,
  message,
  status = "confirm",
  branch,
  pullRequestUrl,
  onConfirm,
  onCancel
}: ConfirmModalProps) {
  // Escape closes the dialog when not loading.
  React.useEffect(() => {
    if (!isOpen || status === "loading") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, status, onCancel]);

  if (!isOpen) return null;

  const modal = (
    <div
      data-testid="confirm-modal-overlay"
      className="ve-global-modal"
      onClick={() => {
        if (status !== "loading") onCancel();
      }}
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
      <style>{`@keyframes ve-spin { to { transform: rotate(360deg); } }`}</style>
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{
          width: "min(420px, calc(100vw - 24px))",
          padding: "22px",
          display: "flex",
          flexDirection: "column",
          gap: "16px",
          backgroundColor: "#09090b",
          border: "1px solid #27272a",
          borderRadius: "12px",
          color: "#fafafa",
          boxShadow: "0 20px 40px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.04)",
          fontFamily: "Inter, system-ui, sans-serif"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          {status === "loading" ? (
            <span
              style={{
                width: "18px",
                height: "18px",
                borderRadius: "50%",
                border: "2.5px solid rgba(34, 211, 238, 0.25)",
                borderTopColor: "#22d3ee",
                animation: "ve-spin 0.8s linear infinite",
                flexShrink: 0
              }}
            />
          ) : (
            <span style={{ fontSize: "20px" }}>
              {status === "success" ? "✅" : status === "error" ? "❌" : "⚠️"}
            </span>
          )}
          <h3
            style={{
              fontSize: "16px",
              fontWeight: 700,
              margin: 0,
              color:
                status === "success"
                  ? "#4ade80"
                  : status === "error"
                    ? "#f87171"
                    : "#22d3ee"
            }}
          >
            {title}
          </h3>
        </div>

        <p
          style={{
            fontSize: "14px",
            color: "#d4d4d8",
            lineHeight: "1.5",
            margin: 0,
            wordBreak: "break-word"
          }}
        >
          {message}
        </p>

        {status === "success" && branch && (
          <div
            style={{
              backgroundColor: "#111114",
              border: "1px solid #27272a",
              borderRadius: "8px",
              padding: "10px 12px",
              fontSize: "12px",
              fontFamily: "monospace",
              display: "flex",
              flexDirection: "column",
              gap: "6px"
            }}
          >
            <div>
              <span style={{ color: "#71717a" }}>Branch: </span>
              <span style={{ color: "#22d3ee", fontWeight: 600 }}>{branch}</span>
            </div>
            {pullRequestUrl && (
              <a
                href={pullRequestUrl}
                target="_blank"
                rel="noreferrer"
                style={{ color: "#818cf8", textDecoration: "underline", fontWeight: 600 }}
              >
                View Pull Request on GitHub →
              </a>
            )}
          </div>
        )}

        {status !== "loading" && (
          <div style={{ display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: "12px", marginTop: "4px" }}>
            {status === "confirm" ? (
              <>
                <button
                  data-testid="confirm-modal-cancel"
                  onClick={onCancel}
                  style={{
                    backgroundColor: "#18181b",
                    color: "#e4e4e7",
                    border: "1px solid #3f3f46",
                    borderRadius: "6px",
                    padding: "8px 16px",
                    fontSize: "13px",
                    fontWeight: 600,
                    cursor: "pointer"
                  }}
                >
                  Cancel
                </button>
                <button
                  data-testid="confirm-modal-confirm"
                  onClick={onConfirm}
                  style={{
                    backgroundColor: "#6366f1",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "6px",
                    padding: "8px 18px",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: "pointer",
                    boxShadow: "0 0 12px rgba(99, 102, 241, 0.4)"
                  }}
                >
                  Confirm
                </button>
              </>
            ) : (
              <button
                data-testid="confirm-modal-close"
                onClick={onCancel}
                style={{
                  backgroundColor: "#6366f1",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "6px",
                  padding: "8px 18px",
                  fontSize: "13px",
                  fontWeight: 700,
                  cursor: "pointer"
                }}
              >
                Done
              </button>
            )}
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
