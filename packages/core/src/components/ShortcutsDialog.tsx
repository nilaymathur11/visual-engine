"use client";

import React, { useEffect, useId } from "react";
import { X } from "lucide-react";

const shortcuts = [
  ["Show shortcuts", "?"],
  ["Switch Edit / Preview", "Ctrl + Alt + V"],
  ["Undo in Edit mode", "Ctrl/Cmd + Z"],
  ["Redo in Edit mode", "Ctrl/Cmd + Shift + Z", "Ctrl/Cmd + Y"],
  ["Finish inline editing", "Enter"],
  ["Send a prompt", "Enter"],
  ["New line in a prompt", "Shift + Enter"],
  ["Close a dialog or cancel inline editing", "Esc"]
];

export function isShortcutsKey(event: KeyboardEvent) {
  if (
    event.key !== "?" ||
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey
  ) {
    return false;
  }

  const target = event.composedPath()[0] as HTMLElement | undefined;
  return (
    !target?.isContentEditable && !["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "")
  );
}

export function ShortcutsDialog({
  dialogRef
}: {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
}) {
  const titleId = useId();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isShortcutsKey(event)) return;
      const overlay = document.querySelector(
        'dialog[open], [role="dialog"][aria-modal="true"]:not([hidden]), .ve-dropdown-content, .ve-select-content'
      );
      if (overlay) return;
      event.preventDefault();
      dialogRef.current?.showModal();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialogRef]);

  return (
    <dialog
      ref={dialogRef}
      className="ve-shortcuts"
      aria-labelledby={titleId}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="ve-shortcuts-heading">
        <h2 id={titleId}>Keyboard shortcuts</h2>
        <button
          type="button"
          className="ve-topbar-icon-button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close shortcuts"
        >
          <X size={16} />
        </button>
      </div>
      <dl>
        {shortcuts.map(([action, ...keys]) => (
          <div key={action}>
            <dt>{action}</dt>
            <dd>
              {keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </dialog>
  );
}
