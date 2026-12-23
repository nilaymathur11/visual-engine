import React, { useState } from "react";
import { buildSetupPrompt, copyPlainText } from "./setupPrompt";

interface CopySetupPromptButtonProps {
  testId?: string;
}

/**
 * Copies one plain setup block. It never fills in a real key or token.
 * The prompt text is also shown in a read-only box as a fallback.
 */
export function CopySetupPromptButton({ testId = "copy-setup-prompt-button" }: CopySetupPromptButtonProps) {
  const [status, setStatus] = useState("");
  const prompt = buildSetupPrompt();

  const handleCopy = async () => {
    const ok = await copyPlainText(prompt);
    setStatus(ok ? "Copied setup prompt." : "Copy failed. Select the prompt text and copy it.");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
        <button
          type="button"
          data-testid={testId}
          onClick={handleCopy}
          style={{
            alignSelf: "flex-start",
            backgroundColor: "#18181b",
            color: "#e4e4e7",
            border: "1px solid #3f3f46",
            borderRadius: "6px",
            padding: "7px 12px",
            fontSize: "12px",
            fontWeight: 600,
            cursor: "pointer"
          }}
        >
          Copy setup prompt
        </button>
        {status && (
          <span
            data-testid="copy-setup-prompt-status"
            role="status"
            style={{ fontSize: "11px", color: status.startsWith("Copied") ? "#4ade80" : "#fca5a5" }}
          >
            {status}
          </span>
        )}
      </div>
      <textarea
        data-testid="setup-prompt-text"
        readOnly
        aria-label="Setup prompt text"
        value={prompt}
        rows={5}
        onFocus={(e) => e.currentTarget.select()}
        style={{
          width: "100%",
          boxSizing: "border-box",
          backgroundColor: "#111114",
          color: "#a1a1aa",
          border: "1px solid #27272a",
          borderRadius: "6px",
          padding: "8px",
          fontSize: "10px",
          fontFamily: "monospace",
          resize: "vertical"
        }}
      />
    </div>
  );
}
