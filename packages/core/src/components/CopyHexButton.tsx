"use client";

import * as React from "react";

/**
 * A small button that displays a hex colour string and copies it to the clipboard
 * when clicked. Shows a temporary "Copied" label for 1.5 s.
 */
export const CopyHexButton: React.FC<{ hex: string }> = ({ hex }) => {
  const [copied, setCopied] = React.useState(false);
  const timeoutRef = React.useRef<NodeJS.Timeout | null>(null);

  const reset = React.useCallback(() => {
    setCopied(false);
    timeoutRef.current = null;
  }, []);

  React.useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const handleCopy = async () => {
    // Prefer the modern Clipboard API
    if (navigator?.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(hex);
        setCopied(true);
        timeoutRef.current = setTimeout(reset, 1500);
        return;
      } catch (_) {
        // fall‑through to legacy method
      }
    }

    // Legacy fallback using a hidden input element
    const input = document.createElement("input");
    input.value = hex;
    input.style.position = "absolute";
    input.style.left = "-9999px";
    document.body.appendChild(input);
    input.select();
    try {
      const successful = document.execCommand("copy");
      if (successful) {
        setCopied(true);
        timeoutRef.current = setTimeout(reset, 1500);
      }
    } catch (_) {
      // silently ignore copy failures
    } finally {
      document.body.removeChild(input);
    }
  };

  return (
    <button
      type="button"
      className={`popup-color-text popup-color-copy ${copied ? "copied" : ""}`.trim()}
      onClick={handleCopy}
      aria-label={copied ? "Copied" : `Copy colour ${hex}`}
    >
      {copied ? "Copied" : hex}
    </button>
  );
};
