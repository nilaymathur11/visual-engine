import React from "react";
import { useVisualEngine } from "../context/VisualEngineContext";
import { Sparkles, Globe, X, Pencil, Undo2, Redo2, ArrowLeft, Save, AlertTriangle } from "lucide-react";

interface AIPopupProps {
  executeSelectionAiPrompt: (mode?: "edit" | "ask") => void;
}

function rgbToHex(value: string): string {
  const match = value.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (!match) return "#ffffff";
  return (
    "#" +
    [match[1], match[2], match[3]]
      .map((part) => Math.max(0, Math.min(255, Number(part))).toString(16).padStart(2, "0"))
      .join("")
  );
}

function checkUrlValue(value: string): string | null {
  const url = value.trim();
  if (!url) return "URL cannot be empty.";
  if (url.length > 2048) return "URL is too long.";
  if (/\s/.test(url)) return "URL must not contain spaces.";
  const lower = url.toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("data:") || lower.startsWith("vbscript:")) {
    return "Use http://, https://, mailto:, / or # links only.";
  }
  const allowed =
    lower.startsWith("http://") ||
    lower.startsWith("https://") ||
    lower.startsWith("mailto:") ||
    (url.startsWith("/") && !url.startsWith("//")) ||
    url.startsWith("#");
  return allowed ? null : "Use http://, https://, mailto:, / or # links only.";
}

export function AIPopup({ executeSelectionAiPrompt }: AIPopupProps) {
  const {
    showAiPopup,
    aiPopupPosition,
    intersectedNodes,
    setIntersectedNodes,
    popupPositionMode,
    marqueeRect,
    setMarqueeRect,
    isAiLoading,
    isLexicalEdit,
    setIsLexicalEdit,
    graphNodes,
    draftDb,
    draftStyles,
    setDraftStyles,
    executeDbMutation,
    pushHistoryCommand,
    editorHeight,
    setEditorHeight,
    focusedOldValue,
    setFocusedOldValue,
    aiPrompt,
    setAiPrompt,
    aiMode,
    setAiMode,
    aiAnswer,
    aiAnswerError,
    handleContextualUndo,
    handleContextualRedo,
    canContextualUndo,
    canContextualRedo,
    setShowAiPopup,
    hasChanges,
    discardChanges,
    saveChanges,
    mutateCode,
    addLog,
    showLockHint,
    isElementLocked,
    lockedIds
  } = useVisualEngine();

  const popupRef = React.useRef<HTMLDivElement>(null);
  const [confirmAction, setConfirmAction] = React.useState<"save" | "discard" | null>(null);
  const [localTextDraft, setLocalTextDraft] = React.useState<string | null>(null);
  const [selectedEditNodeId, setSelectedEditNodeId] = React.useState<string | null>(null);
  const [isBgEdit, setIsBgEdit] = React.useState(false);
  const [bgDraftColor, setBgDraftColor] = React.useState("#ffffff");
  const [bgHexInput, setBgHexInput] = React.useState("#ffffff");
  const bgPreviewOrigRef = React.useRef<{ veId: string; inlineBg: string } | null>(null);
  const bgAppliedRef = React.useRef(false);

  React.useEffect(() => {
    setLocalTextDraft(null);
    setSelectedEditNodeId(null);
    setIsBgEdit(false);
  }, [intersectedNodes]);

  const [urlInput, setUrlInput] = React.useState("");
  const [urlError, setUrlError] = React.useState<string | null>(null);

  const selectedNodes = intersectedNodes
    .map((id) => graphNodes.find((n) => n.id === id || n.properties.veId === id))
    .filter((n): n is any => !!n);
  const isBlockedByLock = (node: any): boolean => {
    if (!node) return false;
    const veId = node.properties?.veId || node.id || "";
    if (veId && isElementLocked(veId)) return true;
    const dbTable = node.properties?.dbTable;
    const dbColumn = node.properties?.dbColumn;
    return Boolean(
      dbTable &&
        dbColumn &&
        Object.values(lockedIds || {}).some(
          (lock) => lock.dbTable === dbTable && lock.dbColumn === dbColumn
        )
    );
  };
  const selectedLocked = selectedNodes.some(isBlockedByLock);
  const urlNodes = selectedNodes.filter((n) =>
    ["img", "a"].includes(n.properties?.tagName?.toLowerCase())
  );
  const activeUrlNode = urlNodes[0];
  const activeUrlTag = activeUrlNode?.properties?.tagName?.toLowerCase() || "";
  const activeUrlAttr: "src" | "href" = activeUrlTag === "img" ? "src" : "href";
  const activeUrlVeId = activeUrlNode?.properties?.veId || activeUrlNode?.id || "";
  const activeUrlFilePath =
    activeUrlNode?.properties?.filePath || (activeUrlVeId ? activeUrlVeId.split(":")[0] : "");

  React.useEffect(() => {
    if (!showAiPopup || !activeUrlVeId) {
      setUrlInput("");
      setUrlError(null);
      return;
    }
    const el =
      typeof document !== "undefined"
        ? (document.querySelector(`[data-ve-id="${CSS.escape(activeUrlVeId)}"]`) as HTMLElement | null)
        : null;
    setUrlInput(el?.getAttribute(activeUrlAttr) || "");
    setUrlError(null);
  }, [activeUrlVeId, activeUrlAttr, showAiPopup, isLexicalEdit]);

  const isTransparentBg = (rawBg: string) =>
    !rawBg || rawBg === "transparent" || /^rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)$/.test(rawBg);

  const bgCandidates = selectedNodes.flatMap((node) => {
    const veId = node.properties?.veId || node.id || "";
    const el =
      typeof document !== "undefined" && veId
        ? (document.querySelector(`[data-ve-id="${CSS.escape(veId)}"]`) as HTMLElement | null)
        : null;
    const list: { node: any; veId: string; rawBg: string; hasBg: boolean }[] = [];
    const checkEl = (candidateNode: any, candidateVeId: string, candidateEl: HTMLElement | null) => {
      const rawBg =
        candidateEl && typeof window !== "undefined"
          ? window.getComputedStyle(candidateEl).backgroundColor || ""
          : "";
      const hasDraftBg = Boolean(candidateVeId && draftStyles[candidateVeId]?.backgroundColor);
      const hasComputedBg = Boolean(rawBg && !isTransparentBg(rawBg));
      list.push({
        node: candidateNode,
        veId: candidateVeId,
        rawBg,
        hasBg: hasDraftBg || hasComputedBg
      });
    };
    checkEl(node, veId, el);
    // If the user clicked a label/icon inside a styled <button>, also expose the parent button's background.
    const parentBtn = el ? (el.closest("button[data-ve-id]") as HTMLElement | null) : null;
    const parentBtnId = parentBtn?.getAttribute("data-ve-id") || "";
    if (parentBtn && parentBtnId && parentBtnId !== veId) {
      const parentNode = graphNodes.find((n) => n.id === parentBtnId || n.properties?.veId === parentBtnId);
      if (parentNode) {
        checkEl(parentNode, parentBtnId, parentBtn);
      }
    }
    return list;
  });
  const activeBgCandidate = bgCandidates.find((c) => c.hasBg) || null;
  const activeBgNode = activeBgCandidate?.node || null;
  const activeBgVeId = activeBgCandidate?.veId || "";
  const activeBgCurrentHex = activeBgVeId
    ? draftStyles[activeBgVeId]?.backgroundColor ||
      (activeBgCandidate?.rawBg && !isTransparentBg(activeBgCandidate.rawBg)
        ? rgbToHex(activeBgCandidate.rawBg)
        : "#ffffff")
    : "#ffffff";
  const hasBgColor = Boolean(activeBgNode);

  // Live preview background color on the target DOM element while isBgEdit is open,
  // restoring the original inline style if the user closes/cancels without clicking Apply.
  React.useEffect(() => {
    if (!showAiPopup || !isBgEdit || !activeBgVeId || typeof document === "undefined") return;
    const domEl = document.querySelector(
      `[data-ve-id="${CSS.escape(activeBgVeId)}"]`
    ) as HTMLElement | null;
    if (!domEl) return;

    if (!bgPreviewOrigRef.current || bgPreviewOrigRef.current.veId !== activeBgVeId) {
      bgPreviewOrigRef.current = {
        veId: activeBgVeId,
        inlineBg: domEl.style.backgroundColor || ""
      };
      bgAppliedRef.current = false;
    }

    if (/^#[0-9a-fA-F]{6}$/.test(bgDraftColor)) {
      domEl.style.backgroundColor = bgDraftColor;
    }
  }, [showAiPopup, isBgEdit, activeBgVeId, bgDraftColor]);

  React.useEffect(() => {
    if (showAiPopup && isBgEdit) return;
    if (bgPreviewOrigRef.current && !bgAppliedRef.current && typeof document !== "undefined") {
      const domEl = document.querySelector(
        `[data-ve-id="${CSS.escape(bgPreviewOrigRef.current.veId)}"]`
      ) as HTMLElement | null;
      if (domEl) {
        domEl.style.backgroundColor = bgPreviewOrigRef.current.inlineBg;
      }
    }
    bgPreviewOrigRef.current = null;
    bgAppliedRef.current = false;
  }, [showAiPopup, isBgEdit]);

  if (!showAiPopup || !aiPopupPosition || intersectedNodes.length === 0) return null;

  const textNodes = selectedNodes.filter((n) => {
    const isTextTag = [
      "h1", "h2", "h3", "h4", "h5", "h6", "p", "span", "label", "a", "button", "small", "strong", "em"
    ].includes(n.properties.tagName?.toLowerCase());
    const hasDbBinding = !!(n.properties.dbTable && n.properties.dbColumn);
    return isTextTag || hasDbBinding;
  });

  const hasTextNode = textNodes.length > 0;
  const hasUrlNode = urlNodes.length > 0;

  // Bold and Italic change the real look of the selected element.
  // The change stays in the draft until the user saves or discards it.
  const toggleTextStyle = (field: "bold" | "italic") => {
    const activeNode =
      textNodes.find(
        (n) => n.id === selectedEditNodeId || n.properties.veId === selectedEditNodeId
      ) || textNodes[0];
    if (!activeNode) return;
    if (isBlockedByLock(activeNode)) {
      addLog("error", "[Lock] Style edit blocked: element is locked.");
      showLockHint();
      return;
    }
    const veId = activeNode.properties.veId || activeNode.id;
    const el = document.querySelector(`[data-ve-id="${CSS.escape(veId)}"]`) as HTMLElement | null;
    const cs = el ? getComputedStyle(el) : null;
    const looksBold = cs
      ? cs.fontWeight === "bold" || parseInt(cs.fontWeight, 10) >= 600
      : false;
    const looksItalic = cs ? cs.fontStyle === "italic" || cs.fontStyle === "oblique" : false;
    const computed = field === "bold" ? looksBold : looksItalic;
    const stored = draftStyles[veId]?.[field];
    const current = stored !== undefined ? stored : computed;
    const next = !current;
    const cssProp = field === "bold" ? "fontWeight" : "fontStyle";
    const cssOn = field === "bold" ? "bold" : "italic";
    const nextCssValue = next ? cssOn : "normal";
    // Value before this toggle, so undo puts it back exactly.
    const oldCssValue = el ? (el.style as any)[cssProp] || "" : "";
    const filePath = activeNode.properties.filePath || "";
    setDraftStyles((prev) => ({
      ...prev,
      [veId]: { ...prev[veId], [field]: next }
    }));
    pushHistoryCommand({
      id: Math.random().toString(36).substr(2, 9),
      type: "STYLE_TOGGLE",
      targetVeId: veId,
      payload: {
        field,
        oldValue: stored,
        newValue: next,
        filePath,
        oldCssValue,
        newCssValue: nextCssValue
      }
    });
    // Write the change into the .tsx file too. Empty old value means no inline value.
    if (filePath) {
      mutateCode(filePath, veId, { style: { [cssProp]: nextCssValue } });
    }
  };

  // Text color or background color for the active element.
  const setElementColor = (
    field: "color" | "backgroundColor",
    value: string,
    targetNodeOverride?: any
  ) => {
    if (!/^#[0-9a-fA-F]{6}$/.test(value)) return;
    const activeNode =
      targetNodeOverride ||
      textNodes.find(
        (n) => n.id === selectedEditNodeId || n.properties.veId === selectedEditNodeId
      ) ||
      textNodes[0];
    if (!activeNode) return;
    if (isBlockedByLock(activeNode)) {
      addLog("error", "[Lock] Color edit blocked: element is locked.");
      showLockHint();
      return;
    }
    const veId = activeNode.properties.veId || activeNode.id;
    const filePath = activeNode.properties.filePath || "";
    const el =
      typeof document !== "undefined"
        ? (document.querySelector(`[data-ve-id="${CSS.escape(veId)}"]`) as HTMLElement | null)
        : null;
    const stored = draftStyles[veId]?.[field];
    const oldCssValue = el ? (el.style as any)[field] || "" : "";
    setDraftStyles((prev) => ({
      ...prev,
      [veId]: { ...prev[veId], [field]: value }
    }));
    pushHistoryCommand({
      id: Math.random().toString(36).substr(2, 9),
      type: "STYLE_TOGGLE",
      targetVeId: veId,
      payload: {
        field,
        oldValue: stored,
        newValue: value,
        filePath,
        oldCssValue,
        newCssValue: value
      }
    });
    if (filePath) {
      mutateCode(filePath, veId, { style: { [field]: value } });
    }
  };

  const resetElementBackground = (targetNode: any) => {
    if (!targetNode) return;
    if (isBlockedByLock(targetNode)) {
      addLog("error", "[Lock] Background reset blocked: element is locked.");
      showLockHint();
      return;
    }
    const veId = targetNode.properties?.veId || targetNode.id;
    const filePath = targetNode.properties?.filePath || "";
    const el =
      typeof document !== "undefined"
        ? (document.querySelector(`[data-ve-id="${CSS.escape(veId)}"]`) as HTMLElement | null)
        : null;
    const stored = draftStyles[veId]?.backgroundColor;
    const oldCssValue = el ? el.style.backgroundColor || "" : "";
    setDraftStyles((prev) => {
      const nextEntry = { ...(prev[veId] || {}) };
      delete nextEntry.backgroundColor;
      return { ...prev, [veId]: nextEntry };
    });
    pushHistoryCommand({
      id: Math.random().toString(36).substr(2, 9),
      type: "STYLE_TOGGLE",
      targetVeId: veId,
      payload: {
        field: "backgroundColor",
        oldValue: stored,
        newValue: undefined,
        filePath,
        oldCssValue,
        newCssValue: ""
      }
    });
    if (filePath) {
      mutateCode(filePath, veId, { style: { backgroundColor: null } });
    }
  };

  // Change the src of an image or the href of a link.
  const applyUrlEdit = async () => {
    if (!activeUrlNode) return;
    if (isBlockedByLock(activeUrlNode)) {
      addLog("error", "[Lock] URL edit blocked: element is locked.");
      showLockHint();
      return;
    }
    const veId = activeUrlVeId;
    const filePath = activeUrlFilePath;
    const attr = activeUrlAttr;
    const error = checkUrlValue(urlInput);
    if (error) {
      setUrlError(error);
      return;
    }
    const nextValue = urlInput.trim();
    const el =
      typeof document !== "undefined" && veId
        ? (document.querySelector(`[data-ve-id="${CSS.escape(veId)}"]`) as HTMLElement | null)
        : null;
    const oldValue = el?.getAttribute(attr) || "";
    if (oldValue === nextValue) {
      setUrlError(null);
      return;
    }
    if (!filePath || !veId) {
      setUrlError("This element has no source file.");
      return;
    }
    setUrlError(null);
    const ok = await mutateCode(filePath, veId, { [attr]: nextValue });
    if (ok) {
      pushHistoryCommand({
        id: Math.random().toString(36).substr(2, 9),
        type: "CODE_MUTATION",
        targetVeId: veId,
        payload: { field: attr, oldValue, newValue: nextValue, filePath }
      });
      setUrlInput(nextValue);
    } else {
      setUrlError("The server refused this URL. Use http://, https://, mailto:, / or # links only.");
    }
  };

  const isPageWide = intersectedNodes.length === 1 && intersectedNodes[0].startsWith("node:page:");

  const popupSurfaceBg = "hsl(var(--bg-card, 240 6% 10%))";
  const popupBorder = "1px solid hsl(var(--border, 240 5% 18%))";
  const popupShadow = "none";

  return (
    <div
      ref={popupRef}
      className="floating-ai-popup-wrapper"
      style={{
        position: "relative",
        width: "100%",
        boxSizing: "border-box",
        padding: "12px 12px 8px 12px",
        borderBottom: "1px solid hsl(var(--border, 240 5% 18%))",
        backgroundColor: "hsl(var(--bg-main, 240 10% 3.9%))",
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        fontFamily: "Inter, system-ui, sans-serif",
        flexShrink: 0
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onMouseUp={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        .ai-popup-btn:hover {
          opacity: 0.9;
        }
        .ai-popup-btn-secondary:hover {
          background-color: #27272a !important;
        }
        .ai-popup-btn-danger:hover {
          background-color: #fee2e2 !important;
          color: #991b1b !important;
        }
      `}</style>

      {/* Main Inner Modal Container */}
      <div
        className="floating-ai-popup"
        style={{
          position: "relative",
          width: "100%",
          boxSizing: "border-box",
          backgroundColor: popupSurfaceBg,
          border: popupBorder,
          borderRadius: "10px",
          padding: "14px",
          boxShadow: popupShadow,
          color: "#fafafa",
          display: "flex",
          flexDirection: "column",
          maxHeight: "min(380px, 46vh)",
          overflowY: "auto",
          gap: "10px",
          pointerEvents: "auto"
        }}
      >

      {isAiLoading ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px 0",
            gap: "12px"
          }}
        >
          <div
            style={{
              width: "28px",
              height: "28px",
              borderRadius: "50%",
              border: "2px solid rgba(99, 102, 241, 0.2)",
              borderTopColor: "#6366f1",
              animation: "spin 0.8s linear infinite"
            }}
          ></div>
          <span style={{ fontSize: "12px", color: "#a1a1aa", fontWeight: 500 }}>
            AI Agent reasoning...
          </span>
        </div>
      ) : isBgEdit && activeBgNode ? (
        // Inline Background Color Editor view (replaces Ask AI screen)
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center"
            }}
          >
            <button
              type="button"
              onClick={() => setIsBgEdit(false)}
              className="ai-popup-btn"
              style={{
                background: "transparent",
                border: "none",
                color: "#a1a1aa",
                cursor: "pointer",
                fontSize: "12px",
                padding: 0,
                fontWeight: 500,
                display: "flex",
                alignItems: "center",
                gap: "4px"
              }}
            >
              <ArrowLeft size={12} />
              <span>Back to Prompt</span>
            </button>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span
                style={{
                  fontSize: "10px",
                  fontFamily: "monospace",
                  color: "#22d3ee",
                  backgroundColor: "rgba(34, 211, 238, 0.1)",
                  border: "1px solid rgba(34, 211, 238, 0.25)",
                  borderRadius: "4px",
                  padding: "2px 6px"
                }}
              >
                &lt;{activeBgNode.properties?.tagName || "element"}&gt;
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsBgEdit(false);
                  setShowAiPopup(false);
                  setIntersectedNodes([]);
                  setMarqueeRect(null);
                }}
                className="ai-popup-btn"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#71717a",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  padding: 0
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div style={{ fontSize: "12px", fontWeight: 600, color: "#fafafa" }}>
            Background Color
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <input
              type="color"
              data-testid="bg-modal-color-picker"
              aria-label="Background color picker"
              value={bgDraftColor}
              onChange={(e) => {
                setBgDraftColor(e.target.value);
                setBgHexInput(e.target.value);
              }}
              style={{
                width: "42px",
                height: "34px",
                padding: 0,
                border: "1px solid #27272a",
                borderRadius: "6px",
                background: "#18181b",
                cursor: "pointer",
                flexShrink: 0
              }}
            />
            <input
              type="text"
              data-testid="bg-modal-hex-input"
              aria-label="Background hex color"
              value={bgHexInput}
              onChange={(e) => {
                const val = e.target.value;
                setBgHexInput(val);
                if (/^#[0-9a-fA-F]{6}$/.test(val.trim())) {
                  setBgDraftColor(val.trim());
                }
              }}
              placeholder="#000000"
              style={{
                flex: 1,
                backgroundColor: "#111114",
                border: "1px solid #27272a",
                borderRadius: "6px",
                padding: "7px 10px",
                color: "#fafafa",
                fontSize: "13px",
                fontFamily: "monospace",
                outline: "none"
              }}
            />
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {[
              "#09090b",
              "#18181b",
              "#ffffff",
              "#6366f1",
              "#863bff",
              "#22d3ee",
              "#10b981",
              "#ef4444"
            ].map((swatch) => (
              <button
                key={swatch}
                type="button"
                onClick={() => {
                  setBgDraftColor(swatch);
                  setBgHexInput(swatch);
                }}
                title={swatch}
                style={{
                  width: "24px",
                  height: "24px",
                  borderRadius: "6px",
                  backgroundColor: swatch,
                  border:
                    bgDraftColor.toLowerCase() === swatch
                      ? "2px solid #22d3ee"
                      : "1px solid #3f3f46",
                  cursor: "pointer"
                }}
              />
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "2px" }}>
            {draftStyles[activeBgVeId]?.backgroundColor ? (
              <button
                type="button"
                onClick={() => {
                  bgAppliedRef.current = true;
                  if (bgPreviewOrigRef.current && typeof document !== "undefined") {
                    const domEl = document.querySelector(
                      `[data-ve-id="${CSS.escape(bgPreviewOrigRef.current.veId)}"]`
                    ) as HTMLElement | null;
                    if (domEl) {
                      domEl.style.backgroundColor = bgPreviewOrigRef.current.inlineBg;
                    }
                  }
                  resetElementBackground(activeBgNode);
                  setIsBgEdit(false);
                }}
                style={{
                  backgroundColor: "transparent",
                  color: "#f87171",
                  border: "1px solid rgba(248, 113, 113, 0.3)",
                  borderRadius: "6px",
                  padding: "6px 10px",
                  fontSize: "12px",
                  fontWeight: 500,
                  cursor: "pointer"
                }}
              >
                Reset
              </button>
            ) : (
              <span />
            )}
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                onClick={() => setIsBgEdit(false)}
                className="ai-popup-btn-secondary"
                style={{
                  backgroundColor: "#18181b",
                  color: "#e4e4e7",
                  border: "1px solid #27272a",
                  borderRadius: "6px",
                  padding: "6px 12px",
                  fontSize: "12px",
                  fontWeight: 500,
                  cursor: "pointer"
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="bg-modal-apply-btn"
                onClick={() => {
                  const targetHex = /^#[0-9a-fA-F]{6}$/.test(bgHexInput.trim())
                    ? bgHexInput.trim()
                    : bgDraftColor;
                  bgAppliedRef.current = true;
                  if (bgPreviewOrigRef.current && typeof document !== "undefined") {
                    const domEl = document.querySelector(
                      `[data-ve-id="${CSS.escape(bgPreviewOrigRef.current.veId)}"]`
                    ) as HTMLElement | null;
                    if (domEl) {
                      domEl.style.backgroundColor = bgPreviewOrigRef.current.inlineBg;
                    }
                  }
                  setElementColor("backgroundColor", targetHex, activeBgNode);
                  setIsBgEdit(false);
                }}
                className="ai-popup-btn"
                style={{
                  backgroundColor: "#6366f1",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "6px",
                  padding: "6px 14px",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer"
                }}
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      ) : isLexicalEdit ? (
        // Manual Lexical Editor view
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center"
            }}
          >
            <button
              onClick={() => setIsLexicalEdit(false)}
              className="ai-popup-btn"
              style={{
                background: "transparent",
                border: "none",
                color: "#a1a1aa",
                cursor: "pointer",
                fontSize: "12px",
                padding: 0,
                fontWeight: 500,
                display: "flex",
                alignItems: "center",
                gap: "4px"
              }}
            >
              <ArrowLeft size={12} />
              <span>Back to Prompt</span>
            </button>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "12px", fontWeight: 600, color: "#fafafa" }}>
                Lexical Editor
              </span>
              <button
                onClick={() => {
                  setShowAiPopup(false);
                  setIntersectedNodes([]);
                  setMarqueeRect(null);
                }}
                className="ai-popup-btn"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#71717a",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  padding: 0
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {textNodes.length > 0 && (
            <>
          <div
            style={{
              display: "flex",
              gap: "6px",
              alignItems: "center",
              borderBottom: "1px solid #27272a",
              paddingBottom: "8px"
            }}
          >
            <button
              onClick={() => toggleTextStyle("bold")}
              title="Bold"
              style={{
                background: "#18181b",
                color: "#fafafa",
                border: "1px solid #27272a",
                borderRadius: "6px",
                width: "28px",
                height: "28px",
                fontSize: "12px",
                fontWeight: "bold",
                cursor: "pointer"
              }}
            >
              B
            </button>
            <button
              onClick={() => toggleTextStyle("italic")}
              title="Italic"
              style={{
                background: "#18181b",
                color: "#fafafa",
                border: "1px solid #27272a",
                borderRadius: "6px",
                width: "28px",
                height: "28px",
                fontSize: "12px",
                fontStyle: "italic",
                cursor: "pointer"
              }}
            >
              I
            </button>
            <div style={{ flex: 1 }} />
            <button
              onClick={() => setEditorHeight((h) => Math.min(300, h + 20))}
              style={{
                background: "#18181b",
                color: "#a1a1aa",
                border: "1px solid #27272a",
                borderRadius: "6px",
                padding: "0 8px",
                height: "28px",
                fontSize: "11px",
                cursor: "pointer"
              }}
            >
              Size +
            </button>
            <button
              onClick={() => setEditorHeight((h) => Math.max(60, h - 20))}
              style={{
                background: "#18181b",
                color: "#a1a1aa",
                border: "1px solid #27272a",
                borderRadius: "6px",
                padding: "0 8px",
                height: "28px",
                fontSize: "11px",
                cursor: "pointer"
              }}
            >
              Size -
            </button>
          </div>

          {(() => {
            const activeColorNode =
              textNodes.find(
                (n) => n.id === selectedEditNodeId || n.properties.veId === selectedEditNodeId
              ) || textNodes[0];
            const colorVeId = activeColorNode.properties.veId || activeColorNode.id;
            const colorEl =
              typeof document !== "undefined" && colorVeId
                ? (document.querySelector(`[data-ve-id="${CSS.escape(colorVeId)}"]`) as HTMLElement | null)
                : null;
            const computed = colorEl ? window.getComputedStyle(colorEl) : null;
            const draftEntry = draftStyles[colorVeId] || {};
            const textColor = draftEntry.color || rgbToHex(computed?.color || "");
            return (
              <div
                data-testid="popup-color-row"
                style={{
                  display: "flex",
                  gap: "12px",
                  alignItems: "center",
                  borderBottom: "1px solid #27272a",
                  paddingBottom: "8px"
                }}
              >
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "11px",
                    color: "#a1a1aa"
                  }}
                >
                  Text Color
                  <input
                    type="color"
                    data-testid="popup-color-text"
                    aria-label="Text color"
                    value={textColor}
                    onChange={(e) => setElementColor("color", e.target.value)}
                    style={{
                      width: "28px",
                      height: "22px",
                      padding: 0,
                      border: "1px solid #27272a",
                      borderRadius: "4px",
                      background: "#18181b",
                      cursor: "pointer"
                    }}
                  />
                  <span style={{ fontSize: "11px", fontFamily: "monospace", color: "#71717a" }}>
                    {textColor}
                  </span>
                </label>
              </div>
            );
          })()}
            </>
          )}

          {activeUrlNode && (
            <div
              data-testid="popup-url-editor"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                borderBottom: "1px solid #27272a",
                paddingBottom: "8px"
              }}
            >
              <label
                style={{
                  fontSize: "11px",
                  fontWeight: 600,
                  color: "#a1a1aa"
                }}
              >
                {activeUrlTag === "img" ? "Image URL" : "Link URL"}
              </label>
              <div style={{ display: "flex", gap: "6px" }}>
                <input
                  type="text"
                  data-testid="popup-url-input"
                  aria-label={activeUrlTag === "img" ? "Image URL" : "Link URL"}
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (urlError) setUrlError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      applyUrlEdit();
                    }
                  }}
                  placeholder={
                    activeUrlTag === "img"
                      ? "https://... or /logo.svg"
                      : "https://... or /page or #section"
                  }
                  style={{
                    flex: 1,
                    minWidth: 0,
                    backgroundColor: "#09090b",
                    color: "#fafafa",
                    border: "1px solid #27272a",
                    borderRadius: "6px",
                    padding: "6px 8px",
                    fontSize: "12px",
                    outline: "none"
                  }}
                />
                <button
                  type="button"
                  data-testid="popup-url-apply"
                  onClick={applyUrlEdit}
                  className="ai-popup-btn"
                  style={{
                    backgroundColor: "#22d3ee",
                    color: "#09090b",
                    border: "none",
                    borderRadius: "6px",
                    padding: "6px 10px",
                    fontSize: "12px",
                    fontWeight: 700,
                    cursor: "pointer"
                  }}
                >
                  Apply
                </button>
              </div>
              {urlError && (
                <span data-testid="popup-url-error" style={{ fontSize: "11px", color: "#f87171" }}>
                  {urlError}
                </span>
              )}
            </div>
          )}

          {(() => {
            if (textNodes.length === 0) {
              if (activeUrlNode) return null;
              return <div style={{ fontSize: "12px", color: "#71717a", padding: "8px" }}>No editable field selected.</div>;
            }

            const activeNode = textNodes.find(n => n.id === selectedEditNodeId || n.properties.veId === selectedEditNodeId) || textNodes[0];
            const textNodeId = activeNode.properties.veId || activeNode.id;
            const dbTable = activeNode.properties.dbTable;
            const dbColumn = activeNode.properties.dbColumn;
            const filePath = activeNode.properties.filePath || "";
            const veId = activeNode.properties.veId || "";

            let isCodeOverride = false;
            let currentValue = "";

            if (dbTable && dbColumn) {
              currentValue = draftDb[dbTable]?.[dbColumn] || "";
            } else {
              isCodeOverride = true;
              const liveDomEl =
                typeof document !== "undefined" && veId
                  ? (document.querySelector(`[data-ve-id="${CSS.escape(veId)}"]`) as HTMLElement | null)
                  : null;
              currentValue =
                liveDomEl && liveDomEl.children.length === 0
                  ? liveDomEl.innerText
                  : (activeNode.properties.textContent || "");
            }

            const displayValue = localTextDraft !== null ? localTextDraft : currentValue;

            return (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px", width: "100%" }}>
                {textNodes.length > 1 && (
                  <div style={{ marginBottom: "4px" }}>
                    <div style={{ fontSize: "11px", color: "#71717a", marginBottom: "6px", fontWeight: 600 }}>
                      Selected Text Elements ({textNodes.length}):
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                        maxHeight: "95px",
                        overflowY: "auto",
                        paddingRight: "2px"
                      }}
                    >
                      {textNodes.map((n) => {
                        const targetId = n.properties.veId || n.id;
                        const isSelected = targetId === textNodeId;
                        const label = n.properties.tagName
                          ? `<${n.properties.tagName.toLowerCase()}>`
                          : n.type;
                        const snippet = n.properties.textContent || n.properties.name || "Empty text";
                        const truncatedSnippet = snippet.length > 22 ? snippet.substring(0, 22) + "..." : snippet;

                        return (
                          <button
                            key={n.id}
                            onClick={() => {
                              setSelectedEditNodeId(targetId);
                              setLocalTextDraft(null);
                            }}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              width: "100%",
                              padding: "6px 8px",
                              backgroundColor: isSelected ? "rgba(34, 211, 238, 0.08)" : "#18181b",
                              border: isSelected ? "1px solid #22d3ee" : "1px solid #27272a",
                              borderRadius: "6px",
                              color: isSelected ? "#fafafa" : "#a1a1aa",
                              fontSize: "11px",
                              cursor: "pointer",
                              textAlign: "left",
                              transition: "all 0.15s ease"
                            }}
                          >
                            <span style={{ fontWeight: 600, color: isSelected ? "#22d3ee" : "#71717a" }}>
                              {label}
                            </span>
                            <span style={{ fontSize: "11px", color: isSelected ? "#fafafa" : "#71717a" }}>
                              {truncatedSnippet}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <textarea
                  value={displayValue}
                  onFocus={(e) => setFocusedOldValue(e.target.value)}
                  onChange={(e) => {
                    setLocalTextDraft(e.target.value);
                  }}
                  style={{
                    width: "100%",
                    height: `${editorHeight}px`,
                    backgroundColor: "#09090b",
                    color: "#fafafa",
                    border: "1px solid #27272a",
                    borderRadius: "6px",
                    padding: "8px",
                    fontSize: "13px",
                    outline: "none",
                    resize: "none",
                    fontFamily: "inherit"
                  }}
                />
              </div>
            );
          })()}
        </div>
      ) : (
        // Default prompt UI
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              {isPageWide ? (
                <Globe size={14} style={{ color: "#6366f1" }} />
              ) : (
                <Sparkles size={14} style={{ color: "#6366f1" }} />
              )}
              <span style={{ fontSize: "13px", fontWeight: 600, color: "#fafafa" }}>
                {isPageWide
                  ? "AI Page Optimizer"
                  : `AI Agent Selection (${intersectedNodes.length})`}
              </span>
            </div>
            <button
              onClick={() => {
                setShowAiPopup(false);
                setIntersectedNodes([]);
                setMarqueeRect(null);
              }}
              className="ai-popup-btn"
              style={{
                background: "transparent",
                border: "none",
                color: "#71717a",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                padding: 0
              }}
            >
              <X size={16} />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="AI mode"
            style={{
              display: "flex",
              gap: "2px",
              backgroundColor: "#18181b",
              border: "1px solid #27272a",
              borderRadius: "6px",
              padding: "2px",
              alignSelf: "flex-start"
            }}
          >
            {([
              { id: "edit", label: "Edit" },
              { id: "ask", label: "Ask" }
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                data-testid={`ai-tab-${tab.id}`}
                aria-selected={aiMode === tab.id}
                onClick={() => setAiMode(tab.id)}
                style={{
                  backgroundColor: aiMode === tab.id ? "#27272a" : "transparent",
                  color: aiMode === tab.id ? "#fafafa" : "#a1a1aa",
                  border: "none",
                  borderRadius: "4px",
                  padding: "4px 10px",
                  fontSize: "11px",
                  fontWeight: 600,
                  cursor: "pointer"
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div style={{ fontSize: "11px", color: "#71717a" }}>
            {isPageWide
              ? "Targeting entire page layout & database schemas"
              : `Selected: ${intersectedNodes.map((id) => id.replace("node:", "")).join(", ")}`}
          </div>

          {selectedLocked && (
            <div data-testid="popup-lock-notice" style={{ fontSize: "11px", color: "#fbbf24", fontWeight: 600 }}>
              Locked. Unlock it in the Inspector to edit.
            </div>
          )}

          <textarea
            rows={1}
            placeholder={
              aiMode === "ask"
                ? "Ask about the selected element..."
                : isPageWide
                  ? "Ask AI to redesign the page..."
                  : "Ask AI to modify selection..."
            }
            name="visualengine-ai-prompt"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            data-lpignore="true"
            data-1p-ignore="true"
            data-bwignore="true"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !isAiLoading) {
                e.preventDefault();
                executeSelectionAiPrompt(aiMode);
              }
            }}
            style={{
              backgroundColor: "#09090b",
              color: "#fafafa",
              border: "1px solid #27272a",
              padding: "8px 12px",
              borderRadius: "6px",
              fontSize: "13px",
              fontFamily: "inherit",
              lineHeight: "1.4",
              resize: "none",
              overflow: "hidden",
              outline: "none"
            }}
          />

          {aiMode === "ask" && (aiAnswer || aiAnswerError) && (
            <div
              data-testid="ai-answer-box"
              style={{
                backgroundColor: "#111114",
                border: "1px solid #27272a",
                borderRadius: "6px",
                padding: "8px 10px",
                fontSize: "12px",
                lineHeight: "1.5",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word"
              }}
            >
              {aiAnswerError ? (
                <span data-testid="ai-answer-error" style={{ color: "#fca5a5" }}>
                  {aiAnswerError}
                </span>
              ) : (
                <span data-testid="ai-answer" style={{ color: "#e4e4e7" }}>
                  {aiAnswer}
                </span>
              )}
            </div>
          )}

          <div style={{ display: "flex", gap: "8px" }}>
            <button
              onClick={() => {
                if (aiMode === "edit" && selectedLocked) {
                  addLog("error", "[Lock] AI edit blocked: selected element is locked.");
                  showLockHint();
                  return;
                }
                executeSelectionAiPrompt(aiMode);
              }}
              disabled={isAiLoading || !aiPrompt.trim()}
              className="ai-popup-btn"
              style={{
                backgroundColor: isAiLoading || !aiPrompt.trim() ? "#18181b" : "#fafafa",
                color: isAiLoading || !aiPrompt.trim() ? "#71717a" : "#09090b",
                border: isAiLoading || !aiPrompt.trim() ? "1px solid #27272a" : "none",
                padding: "8px 14px",
                borderRadius: "6px",
                fontSize: "13px",
                fontWeight: 600,
                flex: 1,
                cursor: isAiLoading || !aiPrompt.trim() ? "not-allowed" : "pointer"
              }}
            >
              {aiMode === "ask" ? "Ask AI" : "Submit to AI"}
            </button>
            {(hasTextNode || hasUrlNode) && aiMode === "edit" && (
              <button
                onClick={() => {
                  if (selectedLocked) {
                    addLog("error", "[Lock] Edit blocked: element is locked.");
                    showLockHint();
                    return;
                  }
                  setIsLexicalEdit(true);
                }}
                className="ai-popup-btn-secondary"
                style={{
                  backgroundColor: "transparent",
                  color: "#fafafa",
                  border: "1px solid #27272a",
                  padding: "8px 12px",
                  borderRadius: "6px",
                  fontSize: "13px",
                  fontWeight: 500,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                <Pencil size={13} />
                <span>Edit</span>
              </button>
            )}
            {hasBgColor && aiMode === "edit" && (
              <button
                type="button"
                data-testid="open-bg-modal-btn"
                onClick={() => {
                  if (activeBgNode && isBlockedByLock(activeBgNode)) {
                    addLog("error", "[Lock] Background edit blocked: element is locked.");
                    showLockHint();
                    return;
                  }
                  setBgDraftColor(activeBgCurrentHex);
                  setBgHexInput(activeBgCurrentHex);
                  setIsBgEdit(true);
                }}
                className="ai-popup-btn-secondary"
                title="Edit Background Color"
                style={{
                  backgroundColor: "transparent",
                  color: "#fafafa",
                  border: "1px solid #27272a",
                  padding: "8px 10px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontWeight: 500,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                <span
                  style={{
                    width: "12px",
                    height: "12px",
                    borderRadius: "3px",
                    backgroundColor: activeBgCurrentHex,
                    border: "1px solid rgba(255,255,255,0.3)",
                    flexShrink: 0
                  }}
                />
                <span>BG</span>
              </button>
            )}
          </div>
        </div>
      )}

      <div
        style={{
          display: "flex",
          gap: "12px",
          justifyContent: "flex-end",
          marginTop: "4px",
          borderTop: "1px solid #27272a",
          paddingTop: "10px"
        }}
      >
        <button
          onClick={handleContextualUndo}
          disabled={!canContextualUndo}
          className="ai-popup-btn"
          style={{
            background: "transparent",
            color: canContextualUndo ? "#a1a1aa" : "#4b5563",
            border: "none",
            cursor: canContextualUndo ? "pointer" : "not-allowed",
            opacity: canContextualUndo ? 1 : 0.5,
            fontSize: "11px",
            display: "flex",
            alignItems: "center",
            gap: "4px",
            padding: 0
          }}
        >
          <Undo2 size={12} />
          <span>Undo</span>
        </button>
        <button
          onClick={handleContextualRedo}
          disabled={!canContextualRedo}
          className="ai-popup-btn"
          style={{
            background: "transparent",
            color: canContextualRedo ? "#a1a1aa" : "#4b5563",
            border: "none",
            cursor: canContextualRedo ? "pointer" : "not-allowed",
            opacity: canContextualRedo ? 1 : 0.5,
            fontSize: "11px",
            display: "flex",
            alignItems: "center",
            gap: "4px",
            padding: 0
          }}
        >
          <Redo2 size={12} />
          <span>Redo</span>
        </button>
      </div>
    </div>

    {/* Free-floating Save & Discard Controls Block in the Air */}
    {(hasChanges || (isLexicalEdit && localTextDraft !== null)) && (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          backgroundColor: popupSurfaceBg,
          backdropFilter: "blur(12px)",
          border: popupBorder,
          borderRadius: "10px",
          padding: "10px 14px",
          boxShadow: popupShadow,
          pointerEvents: "auto"
        }}
      >
        {confirmAction ? (
          <>
            <span style={{ fontSize: "11px", color: "#fafafa", fontWeight: 600 }}>
              {confirmAction === "save" ? "Save draft changes?" : "Discard all drafts?"}
            </span>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                onClick={() => setConfirmAction(null)}
                className="ai-popup-btn-secondary"
                style={{
                  backgroundColor: "transparent",
                  color: "#a1a1aa",
                  border: "1px solid #3f3f46",
                  borderRadius: "6px",
                  padding: "4px 10px",
                  fontSize: "11px",
                  fontWeight: 600,
                  cursor: "pointer"
                }}
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const action = confirmAction;
                  setConfirmAction(null);
                  if (action === "save") {
                    if (isLexicalEdit && localTextDraft !== null) {
                      const activeNode =
                        textNodes.find(
                          (n) => n.id === selectedEditNodeId || n.properties.veId === selectedEditNodeId
                        ) || textNodes[0];
                      if (activeNode && isBlockedByLock(activeNode)) {
                        addLog("error", "[Lock] Inline edit blocked: element is locked.");
                        showLockHint();
                        setLocalTextDraft(null);
                        setConfirmAction(null);
                        return;
                      }
                      const dbTable = activeNode?.properties?.dbTable;
                      const dbColumn = activeNode?.properties?.dbColumn;
                      const fp = activeNode?.properties?.filePath;
                      const vid = activeNode?.properties?.veId;
                      const tid = vid || activeNode?.id || "";
                      const oldVal =
                        focusedOldValue ??
                        (dbTable && dbColumn ? draftDb?.[dbTable]?.[dbColumn] : activeNode?.properties?.textContent) ??
                        "";
                      if (dbTable && dbColumn) {
                        executeDbMutation(dbTable, dbColumn, localTextDraft, true);
                        pushHistoryCommand({
                          id: Math.random().toString(36).substr(2, 9),
                          type: "PROP_UPDATE",
                          targetVeId: tid,
                          payload: { field: dbColumn, oldValue: oldVal, newValue: localTextDraft, table: dbTable }
                        });
                      } else if (fp && vid) {
                        await mutateCode(fp, vid, { text: localTextDraft, oldText: String(oldVal) });
                        pushHistoryCommand({
                          id: Math.random().toString(36).substr(2, 9),
                          type: "CODE_MUTATION",
                          targetVeId: vid,
                          payload: { field: "text", oldValue: oldVal, newValue: localTextDraft, filePath: fp }
                        });
                      }
                      setLocalTextDraft(null);
                    }
                    saveChanges(true);
                  } else {
                    setLocalTextDraft(null);
                    discardChanges(true);
                  }
                }}
                className="ai-popup-btn"
                style={{
                  backgroundColor: confirmAction === "discard" ? "#ef4444" : "#06b6d4",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "6px",
                  padding: "4px 12px",
                  fontSize: "11px",
                  fontWeight: 700,
                  cursor: "pointer"
                }}
              >
                Confirm
              </button>
            </div>
          </>
        ) : (
          <>
            <span style={{ fontSize: "11px", display: "flex", alignItems: "center", gap: "4px" }}>
              <AlertTriangle size={13} style={{ color: "#22d3ee" }} />
              <span style={{ color: "#22d3ee", fontWeight: 600 }}>Unsaved draft</span>
            </span>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                onClick={() => setConfirmAction("discard")}
                className="ai-popup-btn-secondary"
                style={{
                  backgroundColor: "transparent",
                  color: "#ef4444",
                  border: "1px solid rgba(239, 68, 68, 0.4)",
                  borderRadius: "6px",
                  padding: "4px 10px",
                  fontSize: "11px",
                  fontWeight: 600,
                  cursor: "pointer"
                }}
              >
                Discard
              </button>
              <button
                onClick={() => setConfirmAction("save")}
                className="ai-popup-btn"
                style={{
                  backgroundColor: "#06b6d4",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "6px",
                  padding: "4px 12px",
                  fontSize: "11px",
                  fontWeight: 700,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                  boxShadow: "0 0 10px rgba(6, 182, 212, 0.3)"
                }}
              >
                <Save size={12} />
                <span>Save</span>
              </button>
            </div>
          </>
        )}
      </div>
    )}
  </div>
  );
}
