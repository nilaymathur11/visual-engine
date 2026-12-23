import React, { useCallback, useEffect, useState } from "react";
import ReactDOM from "react-dom";
import { useVisualEngine } from "../context/VisualEngineContext";

const TOUR_KEY = "ve_tour_done";

const TOUR_STEPS = [
  {
    title: "1. Click an element",
    body: "Click any text or block on the page. The editor shows the element and its file."
  },
  {
    title: "2. Edit it",
    body: "Double-click the text to change it, or use the AI box to say what you want. Changes stay in a draft."
  },
  {
    title: "3. Undo it",
    body: "Press Undo in the top bar to take the change back. Nothing is saved to your git repo yet."
  },
  {
    title: "4. Publish",
    body: "Press Publish to open a pull request on a new branch. You can review and merge it on GitHub. You can also press Revert PR later."
  }
];

/**
 * A short first-load tour for edit mode. It closes on Skip, Done or Escape,
 * and writes a localStorage flag so it shows only once per browser.
 */
export function DemoTour() {
  const { isAuthorized, mode } = useVisualEngine();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!isAuthorized || mode !== "edit") return;
    try {
      if (typeof window !== "undefined" && window.localStorage.getItem(TOUR_KEY) === "1") return;
    } catch {
      // If storage is blocked, still show the tour once in this page load.
    }
    setOpen(true);
  }, [isAuthorized, mode]);

  const close = useCallback(() => {
    setOpen(false);
    try {
      if (typeof window !== "undefined") window.localStorage.setItem(TOUR_KEY, "1");
    } catch {
      // Ignore storage errors. The tour is still closed in this page load.
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, close]);

  if (!open) return null;

  const current = TOUR_STEPS[step];
  const isLast = step === TOUR_STEPS.length - 1;

  const styleButton = (primary: boolean): React.CSSProperties => ({
    backgroundColor: primary ? "#6366f1" : "#18181b",
    color: primary ? "#ffffff" : "#e4e4e7",
    border: primary ? "none" : "1px solid #3f3f46",
    borderRadius: "6px",
    padding: "7px 12px",
    fontSize: "12px",
    fontWeight: 700,
    cursor: "pointer"
  });

  const tour = (
    <div
      data-testid="demo-tour-overlay"
      className="ve-global-modal"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.62)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "12px",
        zIndex: 2147483646,
        fontFamily: "Inter, system-ui, sans-serif"
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        data-testid="demo-tour"
        role="dialog"
        aria-modal="true"
        aria-label="VisualEngine quick tour"
        style={{
          width: "min(400px, calc(100vw - 24px))",
          boxSizing: "border-box",
          backgroundColor: "#09090b",
          color: "#fafafa",
          border: "1px solid #27272a",
          borderRadius: "12px",
          padding: "20px",
          boxShadow: "0 20px 40px rgba(0,0,0,0.7)",
          display: "flex",
          flexDirection: "column",
          gap: "12px"
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
          <span data-testid="demo-tour-progress" style={{ fontSize: "11px", color: "#22d3ee", fontWeight: 700 }}>
            Tour {step + 1} of {TOUR_STEPS.length}
          </span>
          <button
            type="button"
            data-testid="demo-tour-skip"
            onClick={close}
            style={{
              backgroundColor: "transparent",
              color: "#a1a1aa",
              border: "1px solid #3f3f46",
              borderRadius: "6px",
              padding: "4px 9px",
              fontSize: "11px",
              fontWeight: 600,
              cursor: "pointer"
            }}
          >
            Skip
          </button>
        </div>
        <h3 data-testid="demo-tour-title" style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#fafafa" }}>
          {current.title}
        </h3>
        <p data-testid="demo-tour-body" style={{ margin: 0, fontSize: "13px", lineHeight: "1.55", color: "#d4d4d8" }}>
          {current.body}
        </p>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginTop: "4px" }}>
          <button
            type="button"
            data-testid="demo-tour-back"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0}
            style={{
              ...styleButton(false),
              opacity: step === 0 ? 0.4 : 1,
              cursor: step === 0 ? "not-allowed" : "pointer"
            }}
          >
            Back
          </button>
          {isLast ? (
            <button type="button" data-testid="demo-tour-done" onClick={close} style={styleButton(true)}>
              Done
            </button>
          ) : (
            <button
              type="button"
              data-testid="demo-tour-next"
              onClick={() => setStep((s) => Math.min(TOUR_STEPS.length - 1, s + 1))}
              style={styleButton(true)}
            >
              Next
            </button>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document !== "undefined") {
    return ReactDOM.createPortal(tour, document.body);
  }
  return tour;
}
