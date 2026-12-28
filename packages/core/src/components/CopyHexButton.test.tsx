import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CopyHexButton, copyTextToClipboard, createCopyResetController } from "./CopyHexButton";

describe("CopyHexButton", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("renders the hex color value and accessible copy label", () => {
    const html = renderToStaticMarkup(React.createElement(CopyHexButton, { hex: "#a1b2c3" }));
    expect(html).toContain("#a1b2c3");
    expect(html).toContain('aria-label="Copy colour #a1b2c3"');
  });

  it("copies hex via navigator.clipboard when available", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });

    const ok = await copyTextToClipboard("#a1b2c3");
    expect(ok).toBe(true);
    expect(writeText).toHaveBeenCalledWith("#a1b2c3");
  });

  it("returns false gracefully when clipboard rejects and no DOM fallback exists", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });

    const ok = await copyTextToClipboard("#a1b2c3");
    expect(ok).toBe(false);
    expect(writeText).toHaveBeenCalledWith("#a1b2c3");
  });

  it("resets timeout on repeated clicks and clears active timer on unmount", () => {
    const onReset = vi.fn();
    const controller = createCopyResetController(onReset, 1500);

    controller.schedule();
    expect(controller.hasActiveTimer()).toBe(true);

    // Repeated click after 1000ms resets the 1500ms timer
    vi.advanceTimersByTime(1000);
    controller.schedule();
    expect(onReset).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(onReset).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(controller.hasActiveTimer()).toBe(false);

    // Clear on unmount cancels pending reset
    controller.schedule();
    expect(controller.hasActiveTimer()).toBe(true);
    controller.clear();
    expect(controller.hasActiveTimer()).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
