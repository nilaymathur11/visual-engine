import React from "react";
import { useVisualEngine } from "../context/VisualEngineContext";

interface SelectionOverlayProps {
  hoveredRect: any;
  selectedRects: any[];
  isDraggingMarquee: boolean;
  marqueeStart: { x: number; y: number } | null;
  marqueeEnd: { x: number; y: number } | null;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  handleDragStart: (id: string, e: React.PointerEvent) => void;
}

export function SelectionOverlay({
  hoveredRect,
  selectedRects,
  isDraggingMarquee,
  marqueeStart,
  marqueeEnd,
  canvasRef,
  handleDragStart
}: SelectionOverlayProps) {
  const {
    intersectedNodes,
    marqueeRect,
    setIntersectedNodes,
    setSelectedNodeId,
    setShowAiPopup,
    setMarqueeRect
  } = useVisualEngine();

  const clearSelection = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setIntersectedNodes([]);
    setSelectedNodeId(null);
    setShowAiPopup(false);
    setMarqueeRect(null);
  };

  return (
    <>
      {hoveredRect && !intersectedNodes.includes(hoveredRect.id) && (
        <div
          className="ve-overlay hover-overlay"
          style={{
            position: "absolute",
            left: hoveredRect.left,
            top: hoveredRect.top,
            width: hoveredRect.width,
            height: hoveredRect.height,
            border: "1.5px dashed #a855f7",
            boxShadow: "0 0 0 1px rgba(0, 0, 0, 0.55)",
            pointerEvents: "none",
            zIndex: 9998
          }}
        />
      )}

      {selectedRects.map((rect) => (
        <div
          key={rect.id}
          data-ve-overlay-for={rect.id}
          className="ve-overlay selected-overlay"
          style={{
            position: "absolute",
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
            border: "2px solid #22d3ee",
            boxShadow: "0 0 0 1px rgba(0, 0, 0, 0.6), 0 0 12px rgba(34, 211, 238, 0.35)",
            pointerEvents: "none",
            zIndex: 9999
          }}
        >
          {/* Corner selection dots for high visibility on light & dark backgrounds */}
          {[
            { top: "-4px", left: "-4px" },
            { top: "-4px", right: "-4px" },
            { bottom: "-4px", left: "-4px" },
            { bottom: "-4px", right: "-4px" }
          ].map((pos, i) => (
            <span
              key={i}
              style={{
                position: "absolute",
                width: "8px",
                height: "8px",
                borderRadius: "2px",
                backgroundColor: "#22d3ee",
                border: "1.5px solid #09090b",
                ...pos
              }}
            />
          ))}
          {/* Drag Handle & Cancel Selection */}
          <div
            style={{
              position: "absolute",
              top: "-22px",
              right: 0,
              display: "flex",
              alignItems: "center",
              gap: "2px",
              pointerEvents: "auto"
            }}
          >
            <div
              className="drag-handle"
              style={{
                backgroundColor: "#22d3ee",
                color: "#000000",
                padding: "2px 6px",
                borderRadius: "4px 0 0 0",
                fontSize: "10px",
                fontWeight: "bold",
                cursor: "grab",
                touchAction: "none",
                display: "flex",
                alignItems: "center",
                gap: "4px"
              }}
              onPointerDown={(e) => handleDragStart(rect.id, e)}
            >
              ⠿ {rect.name}
            </div>
            <button
              type="button"
              title="Clear selection"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={clearSelection}
              style={{
                backgroundColor: "#09090b",
                color: "#22d3ee",
                border: "1px solid #22d3ee",
                borderBottom: "none",
                borderRadius: "0 4px 0 0",
                padding: "1px 6px",
                fontSize: "11px",
                fontWeight: 700,
                lineHeight: "16px",
                cursor: "pointer"
              }}
            >
              ×
            </button>
          </div>
        </div>
      ))}

      {isDraggingMarquee &&
        marqueeStart &&
        marqueeEnd &&
        (() => {
          const container = canvasRef.current;
          if (!container) return null;
          const containerRect = container.getBoundingClientRect();
          const left =
            Math.min(marqueeStart.x, marqueeEnd.x) -
            containerRect.left +
            container.scrollLeft;
          const top =
            Math.min(marqueeStart.y, marqueeEnd.y) - containerRect.top + container.scrollTop;
          const width = Math.abs(marqueeEnd.x - marqueeStart.x);
          const height = Math.abs(marqueeEnd.y - marqueeStart.y);
          return (
            <div
              className="selection-marquee"
              style={{
                position: "absolute",
                left: `${left}px`,
                top: `${top}px`,
                width: `${width}px`,
                height: `${height}px`,
                border: "2px dashed #22d3ee",
                backgroundColor: "rgba(34, 211, 238, 0.14)",
                boxShadow: "0 0 0 1px rgba(0, 0, 0, 0.55), 0 0 14px rgba(34, 211, 238, 0.45)",
                pointerEvents: "none",
                zIndex: 10000,
                borderRadius: "2px"
              }}
            />
          );
        })()}

      {!isDraggingMarquee && marqueeRect && (
        <div
          className="selection-marquee"
          style={{
            position: "absolute",
            left: `${marqueeRect.left}px`,
            top: `${marqueeRect.top}px`,
            width: `${marqueeRect.width}px`,
            height: `${marqueeRect.height}px`,
            border: "2px dashed #22d3ee",
            backgroundColor: "rgba(34, 211, 238, 0.14)",
            boxShadow: "0 0 0 1px rgba(0, 0, 0, 0.55), 0 0 14px rgba(34, 211, 238, 0.45)",
            pointerEvents: "none",
            zIndex: 10000,
            borderRadius: "2px"
          }}
        />
      )}
    </>
  );
}
