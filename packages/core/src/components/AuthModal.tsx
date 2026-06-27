import React, { useState } from "react";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticate: (key: string) => Promise<boolean>;
}

export function AuthModal({ isOpen, onClose, onAuthenticate }: AuthModalProps) {
  const [keyInput, setKeyInput] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim()) return;

    setIsLoading(true);
    setErrorMsg("");

    try {
      const isSuccess = await onAuthenticate(keyInput.trim());
      if (isSuccess) {
        setKeyInput("");
        onClose();
      } else {
        setErrorMsg("Invalid secret key. Access denied.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to authenticate.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div style={{
      position: "fixed",
      inset: 0,
      zIndex: 99999,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(0, 0, 0, 0.75)",
      backdropFilter: "blur(8px)",
      fontFamily: "'Inter', sans-serif"
    }}>
      <div style={{
        width: "100%",
        maxWidth: "400px",
        padding: "32px",
        borderRadius: "20px",
        background: "rgba(30, 30, 40, 0.9)",
        border: "1px solid rgba(255, 255, 255, 0.1)",
        boxShadow: "0 20px 45px rgba(0, 0, 0, 0.5)",
        color: "#fff",
        textAlign: "center",
        animation: "scaleIn 0.3s cubic-bezier(0.16, 1, 0.3, 1)"
      }}>
        <div style={{ fontSize: "36px", marginBottom: "16px" }}>🔒</div>
        <h2 style={{ fontSize: "20px", fontWeight: 600, margin: "0 0 8px 0" }}>Enter Editor Secret</h2>
        <p style={{ fontSize: "14px", color: "#aaa", margin: "0 0 24px 0" }}>
          Please verify your VisualEngine Secret Key to access page customization options.
        </p>

        <form onSubmit={handleSubmit}>
          <input
            type="password"
            placeholder="••••••••••••••••"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            disabled={isLoading}
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "14px 16px",
              borderRadius: "12px",
              border: "1px solid rgba(255, 255, 255, 0.15)",
              backgroundColor: "rgba(10, 10, 15, 0.5)",
              color: "#fff",
              fontSize: "16px",
              textAlign: "center",
              outline: "none",
              marginBottom: "16px",
              transition: "border-color 0.2s"
            }}
            onFocus={(e) => (e.target.style.borderColor = "#6366f1")}
            onBlur={(e) => (e.target.style.borderColor = "rgba(255, 255, 255, 0.15)")}
          />

          {errorMsg && (
            <div style={{
              color: "#ef4444",
              fontSize: "13px",
              marginBottom: "16px",
              fontWeight: 500
            }}>
              ⚠️ {errorMsg}
            </div>
          )}

          <div style={{ display: "flex", gap: "12px" }}>
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              style={{
                flex: 1,
                padding: "12px",
                borderRadius: "10px",
                backgroundColor: "rgba(255, 255, 255, 0.08)",
                color: "#fff",
                border: "none",
                fontSize: "14px",
                fontWeight: 500,
                cursor: "pointer"
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              style={{
                flex: 1,
                padding: "12px",
                borderRadius: "10px",
                backgroundColor: "#6366f1",
                color: "#fff",
                border: "none",
                fontSize: "14px",
                fontWeight: 500,
                cursor: "pointer",
                boxShadow: "0 4px 12px rgba(99, 102, 241, 0.3)"
              }}
            >
              {isLoading ? "Unlocking..." : "Verify & Unlock"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
