import React from "react";
import { useVisualEngine } from "../context/VisualEngineContext";

interface AIPopupProps {
  executeSelectionAiPrompt: () => void;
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
    executeDbMutation,
    pushHistoryCommand,
    editorHeight,
    setEditorHeight,
    focusedOldValue,
    setFocusedOldValue,
    aiPrompt,
    setAiPrompt,
    handleContextualUndo,
    handleContextualRedo,
    setShowAiPopup
  } = useVisualEngine();

  if (!showAiPopup || !aiPopupPosition || intersectedNodes.length === 0) return null;

  const hasTextNode = intersectedNodes.some((nodeId) => {
    const node = graphNodes.find((n) => n.id === nodeId || n.properties.veId === nodeId);
    return (
      node?.type === "Component" || node?.id.includes("h1") || node?.properties.tagName === "h1"
    );
  });

  return (
    <div
      className="floating-ai-popup"
      style={{
        left: `${aiPopupPosition.x}px`,
        top: `${aiPopupPosition.y}px`,
        transform:
          popupPositionMode === "above"
            ? "translateY(-100%) translateY(-12px)"
            : `translateY(${marqueeRect ? marqueeRect.height : 0}px) translateY(12px)`
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>

      {isAiLoading ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px 0",
            gap: "10px"
          }}
        >
          <div
            style={{
              width: "24px",
              height: "24px",
              borderRadius: "50%",
              border: "2px solid rgba(0, 255, 255, 0.2)",
              borderTopColor: "#00ffff",
              animation: "spin 0.8s linear infinite"
            }}
          ></div>
          <span style={{ fontSize: "11px", color: "#a1a1aa", fontWeight: 500 }}>
            AI Reasoning... saving tokens...
          </span>
        </div>
      ) : isLexicalEdit ? (
        // Manual Lexical Editor view
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center"
            }}
          >
            <button
              onClick={() => setIsLexicalEdit(false)}
              style={{
                background: "transparent",
                border: "none",
                color: "#00ffff",
                cursor: "pointer",
                fontSize: "11px",
                padding: 0,
                fontWeight: 600
              }}
            >
              ← Back to Prompt
            </button>
            <span style={{ fontSize: "11px", fontWeight: 700, color: "#fafafa" }}>
              Lexical Rich Editor
            </span>
          </div>

          <div
            style={{
              display: "flex",
              gap: "6px",
              alignItems: "center",
              borderBottom: "1px solid #27272a",
              paddingBottom: "6px"
            }}
          >
            <button
              onClick={() => {
                const textNodeId = intersectedNodes.find(
                  (id) =>
                    id.includes("h1") ||
                    id.includes("component") ||
                    id.includes("element")
                );
                if (textNodeId) {
                  const node = graphNodes.find((n) => n.id === textNodeId);
                  const field = node?.properties.dbColumn || "bannerText";
                  const table = node?.properties.dbTable || "settings";
                  const oldValue = draftDb[table]?.[field] || "";
                  const newValue = `**${oldValue}**`;
                  executeDbMutation(table, field, newValue, true);
                  pushHistoryCommand({
                    id: Math.random().toString(36).substr(2, 9),
                    type: "PROP_UPDATE",
                    targetVeId: textNodeId,
                    payload: { field, oldValue, newValue }
                  });
                }
              }}
              style={{
                background: "#27272a",
                color: "#fafafa",
                border: "1px solid #3f3f46",
                borderRadius: "4px",
                width: "24px",
                height: "24px",
                fontSize: "11px",
                fontWeight: "bold",
                cursor: "pointer"
              }}
            >
              B
            </button>
            <button
              onClick={() => {
                const textNodeId = intersectedNodes.find(
                  (id) =>
                    id.includes("h1") ||
                    id.includes("component") ||
                    id.includes("element")
                );
                if (textNodeId) {
                  const node = graphNodes.find((n) => n.id === textNodeId);
                  const field = node?.properties.dbColumn || "bannerText";
                  const table = node?.properties.dbTable || "settings";
                  const oldValue = draftDb[table]?.[field] || "";
                  const newValue = `*${oldValue}*`;
                  executeDbMutation(table, field, newValue, true);
                  pushHistoryCommand({
                    id: Math.random().toString(36).substr(2, 9),
                    type: "PROP_UPDATE",
                    targetVeId: textNodeId,
                    payload: { field, oldValue, newValue }
                  });
                }
              }}
              style={{
                background: "#27272a",
                color: "#fafafa",
                border: "1px solid #3f3f46",
                borderRadius: "4px",
                width: "24px",
                height: "24px",
                fontSize: "11px",
                fontStyle: "italic",
                cursor: "pointer"
              }}
            >
              I
            </button>
            <button
              onClick={() => setEditorHeight((h) => Math.min(300, h + 20))}
              style={{
                background: "#27272a",
                color: "#fafafa",
                border: "1px solid #3f3f46",
                borderRadius: "4px",
                padding: "0 6px",
                height: "24px",
                fontSize: "10px",
                cursor: "pointer"
              }}
            >
              H+
            </button>
            <button
              onClick={() => setEditorHeight((h) => Math.max(60, h - 20))}
              style={{
                background: "#27272a",
                color: "#fafafa",
                border: "1px solid #3f3f46",
                borderRadius: "4px",
                padding: "0 6px",
                height: "24px",
                fontSize: "10px",
                cursor: "pointer"
              }}
            >
              H-
            </button>
          </div>

          {(() => {
            const textNodeId = intersectedNodes.find(
              (id) =>
                id.includes("h1") || id.includes("component") || id.includes("element")
            );
            if (!textNodeId)
              return <div style={{ fontSize: "11px", color: "#a1a1aa" }}>No text.</div>;
            const node = graphNodes.find((n) => n.id === textNodeId);
            const field = node?.properties.dbColumn || "bannerText";
            const table = node?.properties.dbTable || "settings";
            const currentValue = draftDb[table]?.[field] || "";

            return (
              <textarea
                value={currentValue}
                onFocus={(e) => setFocusedOldValue(e.target.value)}
                onChange={(e) => executeDbMutation(table, field, e.target.value, true)}
                onBlur={(e) => {
                  if (focusedOldValue !== e.target.value) {
                    pushHistoryCommand({
                      id: Math.random().toString(36).substr(2, 9),
                      type: "PROP_UPDATE",
                      targetVeId: textNodeId,
                      payload: {
                        field,
                        oldValue: focusedOldValue,
                        newValue: e.target.value
                      }
                    });
                  }
                }}
                style={{
                  width: "100%",
                  height: `${editorHeight}px`,
                  backgroundColor: "#09090b",
                  color: "#fafafa",
                  border: "1px solid #27272a",
                  borderRadius: "6px",
                  padding: "8px",
                  fontSize: "12px",
                  outline: "none",
                  resize: "none"
                }}
              />
            );
          })()}
        </div>
      ) : (
        // Default prompt UI
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center"
            }}
          >
            <span style={{ fontSize: "11px", fontWeight: 700, color: "#00ffff" }}>
              {intersectedNodes.length === 1 && intersectedNodes[0].startsWith("node:page:")
                ? "🌐 AI Page-Wide Optimizer"
                : `AI Agent Selection (${intersectedNodes.length})`}
            </span>
            <button
              onClick={() => {
                setShowAiPopup(false);
                setIntersectedNodes([]);
                setMarqueeRect(null);
              }}
              style={{
                background: "transparent",
                border: "none",
                color: "#a1a1aa",
                cursor: "pointer",
                fontSize: "12px"
              }}
            >
              ✕
            </button>
          </div>

          <div style={{ fontSize: "10px", color: "#a1a1aa" }}>
            {intersectedNodes.length === 1 && intersectedNodes[0].startsWith("node:page:")
              ? "Targeting entire page layout & database schemas"
              : `Selected: ${intersectedNodes.map((id) => id.replace("node:", "")).join(", ")}`}
          </div>

          <input
            type="text"
            placeholder={
              intersectedNodes.length === 1 && intersectedNodes[0].startsWith("node:page:")
                ? "Ask AI to redesign page (e.g. translate, capitalize)..."
                : "Ask AI to modify selection..."
            }
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !isAiLoading) executeSelectionAiPrompt();
            }}
            style={{
              backgroundColor: "#09090b",
              color: "#fafafa",
              border: "1px solid #27272a",
              padding: "6px 10px",
              borderRadius: "4px",
              fontSize: "12px",
              outline: "none"
            }}
          />

          <div style={{ display: "flex", gap: "6px" }}>
            <button
              onClick={executeSelectionAiPrompt}
              disabled={isAiLoading || !aiPrompt.trim()}
              style={{
                backgroundColor: isAiLoading ? "#27272a" : "#6366f1",
                color: "#fafafa",
                border: "none",
                padding: "6px 12px",
                borderRadius: "4px",
                fontSize: "12px",
                fontWeight: 600,
                flex: 1,
                cursor: isAiLoading || !aiPrompt.trim() ? "not-allowed" : "pointer"
              }}
            >
              Submit to AI
            </button>
            {hasTextNode && (
              <button
                onClick={() => setIsLexicalEdit(true)}
                style={{
                  backgroundColor: "#27272a",
                  color: "#fafafa",
                  border: "1px solid #3f3f46",
                  padding: "6px 12px",
                  borderRadius: "4px",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer"
                }}
              >
                ✏️ Edit
              </button>
            )}
          </div>
        </div>
      )}

      <div
        style={{
          display: "flex",
          gap: "10px",
          justifyContent: "flex-end",
          marginTop: "4px",
          borderTop: "1px solid #27272a",
          paddingTop: "6px"
        }}
      >
        <button
          onClick={handleContextualUndo}
          style={{
            background: "transparent",
            color: "#00ffff",
            border: "none",
            cursor: "pointer",
            fontSize: "11px",
            display: "flex",
            alignItems: "center",
            gap: "3px",
            padding: 0
          }}
        >
          ↩️ Undo Section
        </button>
        <button
          onClick={handleContextualRedo}
          style={{
            background: "transparent",
            color: "#00ffff",
            border: "none",
            cursor: "pointer",
            fontSize: "11px",
            display: "flex",
            alignItems: "center",
            gap: "3px",
            padding: 0
          }}
        >
          ↪️ Redo Section
        </button>
      </div>
    </div>
  );
}
