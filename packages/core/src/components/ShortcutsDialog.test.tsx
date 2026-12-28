import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isShortcutsKey, ShortcutsDialog } from "./ShortcutsDialog";

describe("keyboard shortcuts", () => {
  function questionMark(target: Partial<HTMLElement> = {}, keys: Partial<KeyboardEvent> = {}) {
    return { key: "?", composedPath: () => [target], ...keys } as KeyboardEvent;
  }

  it("accepts ? with or without Shift, depending on the keyboard layout", () => {
    expect(isShortcutsKey(questionMark())).toBe(true);
    expect(isShortcutsKey(questionMark({ tagName: "BUTTON" }, { shiftKey: true }))).toBe(true);
    expect(isShortcutsKey(questionMark({}, { key: "/" }))).toBe(false);
  });

  it.each(["INPUT", "TEXTAREA", "SELECT"])("leaves %s alone", (tagName) => {
    expect(isShortcutsKey(questionMark({ tagName }))).toBe(false);
  });

  it("ignores descendants of editable content", () => {
    expect(isShortcutsKey(questionMark({ tagName: "SPAN", isContentEditable: true }))).toBe(false);
  });

  it("respects modified, composing, repeated and already handled keystrokes", () => {
    for (const flag of [
      "altKey",
      "ctrlKey",
      "metaKey",
      "isComposing",
      "repeat",
      "defaultPrevented"
    ]) {
      expect(isShortcutsKey(questionMark({}, { [flag]: true }))).toBe(false);
    }
  });

  it("renders a named native dialog with both redo bindings", () => {
    const markup = renderToStaticMarkup(<ShortcutsDialog dialogRef={React.createRef()} />);
    const titleId = markup.match(/<dialog[^>]*aria-labelledby="([^"]+)"/)?.[1];
    expect(titleId).toBeTruthy();
    expect(markup).toContain(`<h2 id="${titleId}">Keyboard shortcuts</h2>`);
    expect(markup).toContain("Shift + Z");
    expect(markup).toContain("Ctrl/Cmd + Y");
  });
});
