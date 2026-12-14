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
  const { intersectedNodes, marqueeRect } = useVisualEngine();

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
            border: "1px dashed hsl(var(--primary))",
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
            border: "2px solid hsl(var(--accent-cyan))",
            pointerEvents: "none",
            zIndex: 9999
          }}
        >
          {/* Drag Handle button */}
          <div
            className="drag-handle"
            style={{
              position: "absolute",
              top: "-22px",
              right: 0,
              backgroundColor: "hsl(var(--accent-cyan))",
              color: "#000000",
              padding: "2px 6px",
              borderRadius: "4px 4px 0 0",
              fontSize: "10px",
              fontWeight: "bold",
              cursor: "grab",
              pointerEvents: "auto",
              // Let a finger drag the handle without scrolling the canvas.
              touchAction: "none",
              display: "flex",
              alignItems: "center",
              gap: "4px"
            }}
            onPointerDown={(e) => handleDragStart(rect.id, e)}
          >
            ⠿ {rect.name}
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
                left: `${left}px`,
                top: `${top}px`,
                width: `${width}px`,
                height: `${height}px`
              }}
            />
          );
        })()}

      {!isDraggingMarquee && marqueeRect && (
        <div
          className="selection-marquee"
          style={{
            left: `${marqueeRect.left}px`,
            top: `${marqueeRect.top}px`,
            width: `${marqueeRect.width}px`,
            height: `${marqueeRect.height}px`
          }}
        />
      )}
    </>
  );
}
