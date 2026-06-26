import React from "react";

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({ isOpen, title, message, onConfirm, onCancel }: ConfirmModalProps) {
  if (!isOpen) return null;

  return (
    <div
      data-testid="confirm-modal-overlay"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.6)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 10000
      }}
    >
      <div
        className="glass-panel glow-cyan"
        style={{
          width: "400px",
          padding: "20px",
          display: "flex",
          flexDirection: "column",
          gap: "16px",
          color: "#fafafa",
          boxShadow: "0 10px 30px rgba(0,0,0,0.5)"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <span style={{ fontSize: "20px" }}>⚠️</span>
          <h3
            style={{
              fontSize: "16px",
              fontWeight: 700,
              margin: 0,
              color: "hsl(var(--accent-cyan))"
            }}
          >
            {title}
          </h3>
        </div>

        <p style={{ fontSize: "14px", color: "#d1d5db", lineHeight: "1.5", margin: 0 }}>
          {message}
        </p>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px", marginTop: "4px" }}>
          <button
            data-testid="confirm-modal-cancel"
            onClick={onCancel}
            style={{
              backgroundColor: "transparent",
              color: "#fafafa",
              border: "1px solid #27272a",
              borderRadius: "6px",
              padding: "8px 16px",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
              transition: "background-color 0.2s"
            }}
            onMouseOver={(e) =>
              (e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.05)")
            }
            onMouseOut={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
          >
            Cancel
          </button>
          <button
            data-testid="confirm-modal-confirm"
            onClick={onConfirm}
            style={{
              backgroundColor: "hsl(var(--primary))",
              color: "#ffffff",
              border: "none",
              borderRadius: "6px",
              padding: "8px 18px",
              fontSize: "13px",
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: "0 0 10px hsl(var(--primary) / 0.4)",
              transition: "transform 0.2s"
            }}
            onMouseOver={(e) => (e.currentTarget.style.transform = "scale(1.02)")}
            onMouseOut={(e) => (e.currentTarget.style.transform = "scale(1)")}
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}
