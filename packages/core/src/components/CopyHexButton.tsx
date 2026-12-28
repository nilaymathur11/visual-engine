"use client";

import * as React from "react";

export async function copyTextToClipboard(hex: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(hex);
      return true;
    } catch {
      // Fall through to legacy execCommand fallback when Clipboard API rejects
    }
  }

  if (typeof document === "undefined") {
    return false;
  }

  const input = document.createElement("input");
  input.value = hex;
  input.style.position = "absolute";
  input.style.left = "-9999px";
  document.body.appendChild(input);
  input.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(input);
  }
}

export function createCopyResetController(onReset: () => void, delayMs = 1500) {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clear = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const schedule = () => {
    clear();
    timer = setTimeout(() => {
      timer = null;
      onReset();
    }, delayMs);
  };

  return {
    schedule,
    clear,
    hasActiveTimer: () => timer !== null,
  };
}

/**
 * A small button that displays a hex colour string and copies it to the clipboard
 * when clicked. Shows a temporary "Copied" label for 1.5 s.
 */
export const CopyHexButton: React.FC<{ hex: string }> = ({ hex }) => {
  const [copied, setCopied] = React.useState(false);
  const controllerRef = React.useRef<ReturnType<typeof createCopyResetController> | null>(null);

  if (controllerRef.current === null) {
    controllerRef.current = createCopyResetController(() => setCopied(false), 1500);
  }

  React.useEffect(() => {
    const controller = controllerRef.current;
    return () => {
      controller?.clear();
    };
  }, []);

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(hex);
    if (ok) {
      setCopied(true);
      controllerRef.current?.schedule();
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
