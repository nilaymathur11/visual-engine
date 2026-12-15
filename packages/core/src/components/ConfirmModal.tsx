import React from "react";

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({ isOpen, title, message, onConfirm, onCancel }: ConfirmModalProps) {
  // Escape closes the dialog, like a normal dialog.
  React.useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      data-testid="confirm-modal-overlay"
      onClick={onCancel}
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
        padding: "12px",
        zIndex: 10000
      }}
    >
      <div
        className="glass-panel glow-cyan"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{
          width: "min(400px, calc(100vw - 24px))",
          padding: "20px",
          display: "flex",
          flexDirection: "column",
          gap: "16px",
          color: "hsl(var(--text-main, 240 10% 3.9%))",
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

        <p
          style={{
            fontSize: "14px",
            color: "hsl(var(--text-main, 240 10% 3.9%) / 0.8)",
            lineHeight: "1.5",
            margin: 0
          }}
        >
          {message}
        </p>

        <div style={{ display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: "12px", marginTop: "4px" }}>
          <button
            data-testid="confirm-modal-cancel"
            onClick={onCancel}
            style={{
              backgroundColor: "transparent",
              color: "hsl(var(--text-main, 240 10% 3.9%))",
              border: "1px solid hsl(var(--border))",
              borderRadius: "6px",
              padding: "8px 16px",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
              transition: "background-color 0.2s"
            }}
            onMouseOver={(e) =>
              (e.currentTarget.style.backgroundColor = "hsl(var(--text-main) / 0.06)")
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
