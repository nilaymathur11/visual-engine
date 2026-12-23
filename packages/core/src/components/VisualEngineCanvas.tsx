import React, { useRef, useState, useEffect } from "react";
import { useVisualEngine } from "../context/VisualEngineContext";
import { RuntimeKagCompiler } from "../compiler";
import { VisualEngineGuardrails } from "@visualengine/shared";
import { HeaderToolbar } from "./HeaderToolbar";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { AIPopup } from "./AIPopup";
import { SelectionOverlay } from "./SelectionOverlay";
import { useViewport } from "../hooks/useViewport";

interface VisualEngineCanvasProps {
  children: React.ReactNode;
}

export function VisualEngineCanvas({ children }: VisualEngineCanvasProps) {
  const {
    mode,
    selectedRole,
    selectedNodeId,
    setSelectedNodeId,
    intersectedNodes,
    setIntersectedNodes,
    graphNodes,
    setGraphNodes,
    graphEdges,
    setGraphEdges,
    draftDb,
    draftOffsets,
    setDraftOffsets,
    draftStyles,
    executeDbMutation,
    pushHistoryCommand,
    addLog,
    triggerConfirm,
    mutateCode,
    isAiLoading,
    setIsAiLoading,
    aiPrompt,
    setAiPrompt,
    aiMode,
    openAiPreview,
    setIsLexicalEdit,
    editorHeight,
    focusedOldValue,
    setFocusedOldValue,
    popupPositionMode,
    setPopupPositionMode,
    setMarqueeRect,
    showAiPopup,
    setShowAiPopup,
    setAiPopupPosition,
    canvasViewport,
    runAiPrompt,
    lockedIds,
    isElementLocked,
    showLockHint,
    draftComments
  } = useVisualEngine();

  const { isMobile, isNarrow } = useViewport();

  const canvasRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [leftPanePercentage, setLeftPanePercentage] = useState(55);
  const [isResizing, setIsResizing] = useState(false);
  const [scale, setScale] = useState(1);

  const viewportDimensions = {
    desktop: { width: 1440, height: 900 },
    tablet: { width: 820, height: 1180 },
    mobile: { width: 390, height: 844 }
  };

  useEffect(() => {
    if (!canvasRef.current || canvasViewport === "responsive") {
      setScale(1);
      return;
    }
    
    const updateScale = () => {
      if (!canvasRef.current) return;
      const { width: containerWidth, height: containerHeight } = canvasRef.current.getBoundingClientRect();
      const targetDim = viewportDimensions[canvasViewport as keyof typeof viewportDimensions];
      if (!targetDim) return;
      
      const padding = 60; // 30px padding on each side
      const scaleX = (containerWidth - padding) / targetDim.width;
      const scaleY = (containerHeight - padding) / targetDim.height;
      setScale(Math.min(scaleX, scaleY, 1));
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(canvasRef.current);
    return () => observer.disconnect();
  }, [canvasViewport, leftPanePercentage]);

  const startResizing = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing || !containerRef.current) return;
      const containerRect = containerRef.current.getBoundingClientRect();
      const relativeX = e.clientX - containerRect.left;
      const percentage = (relativeX / containerRect.width) * 100;
      setLeftPanePercentage(Math.max(30, Math.min(percentage, 80)));
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    if (isResizing) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
    }
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isResizing]);

  const [isDraggingMarquee, setIsDraggingMarquee] = useState(false);
  const [marqueeStart, setMarqueeStart] = useState<{ x: number; y: number } | null>(null);
  const [marqueeEnd, setMarqueeEnd] = useState<{ x: number; y: number } | null>(null);

  // Dynamic KAG Compiling Hook
  useEffect(() => {
    if (!canvasRef.current) return;
    const root = canvasRef.current;
    // Mirror the page-draft locks onto the DOM so the compiler marks nodes locked.
    root.querySelectorAll("[data-ve-id]").forEach((node) => {
      const id = node.getAttribute("data-ve-id") || "";
      if (id && isElementLocked(id)) node.setAttribute("data-ve-locked", "true");
      else node.removeAttribute("data-ve-locked");
    });
    const { nodes, edges } = RuntimeKagCompiler.compileFromDom(root);
    setGraphNodes(nodes);
    setGraphEdges(edges);
  }, [draftDb, draftOffsets, lockedIds, canvasRef, setGraphNodes, setGraphEdges]);

  // Helper: Get bounding rect of target element relative to canvas container (taking scroll into account)
  const getRelativeRect = (el: HTMLElement) => {
    if (!canvasRef.current) return null;
    const canvasRect = canvasRef.current.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();

    return {
      left: elRect.left - canvasRect.left + canvasRef.current.scrollLeft,
      top: elRect.top - canvasRect.top + canvasRef.current.scrollTop,
      width: elRect.width,
      height: elRect.height
    };
  };

  // State to track hovered element and selected outlines rects coordinates
  const [hoveredRect, setHoveredRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    id: string;
    name: string;
  } | null>(null);
  const [selectedRects, setSelectedRects] = useState<
    Array<{ left: number; top: number; width: number; height: number; id: string; name: string }>
  >([]);
  const [commentMarkers, setCommentMarkers] = useState<
    Array<{
      id: string;
      veId: string;
      left: number;
      top: number;
      count: number;
      title: string;
    }>
  >([]);

  // Small badges on elements that have draft comments.
  useEffect(() => {
    if (!canvasRef.current) return;
    const container = canvasRef.current;
    const update = () => {
      const byId = new Map<string, { count: number; texts: string[] }>();
      for (const comment of draftComments || []) {
        if (!comment || !comment.veId) continue;
        const current = byId.get(comment.veId) || { count: 0, texts: [] };
        current.count += 1;
        current.texts.push(comment.text);
        byId.set(comment.veId, current);
      }
      const markers: Array<{
        id: string;
        veId: string;
        left: number;
        top: number;
        count: number;
        title: string;
      }> = [];
      if (byId.size === 0) {
        setCommentMarkers(markers);
        return;
      }
      const containerRect = container.getBoundingClientRect();
      byId.forEach((info, veId) => {
        let el: HTMLElement | null = null;
        try {
          el = container.querySelector(
            `[data-ve-id="${CSS.escape(veId)}"]`
          ) as HTMLElement | null;
        } catch {}
        if (!el) return;
        const elRect = el.getBoundingClientRect();
        markers.push({
          id: veId,
          veId,
          left: elRect.left - containerRect.left + container.scrollLeft + elRect.width - 10,
          top: elRect.top - containerRect.top + container.scrollTop + 2,
          count: info.count,
          title: info.texts.join("\n")
        });
      });
      setCommentMarkers(markers);
    };
    update();
    container.addEventListener("scroll", update, { passive: true } as any);
    window.addEventListener("resize", update);
    return () => {
      container.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [draftComments, draftOffsets, draftStyles, graphNodes, selectedRole, mode, lockedIds]);

  // Local Drag State
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [dragStartMouse, setDragStartMouse] = useState<{ x: number; y: number } | null>(null);
  const [dragStartOffset, setDragStartOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Handle Drag Start (pointer events, so a finger works on touch screens)
  const handleDragStart = (id: string, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const targetNode = graphNodes.find((n) => n.properties.veId === id || n.id === id);
    const dragLockId = targetNode?.properties?.veId || id;
    if (isElementLocked(id) || (dragLockId && isElementLocked(dragLockId))) {
      addLog("error", `[Lock] Drag blocked: ${dragLockId} is locked.`);
      showLockHint();
      return;
    }
    if (targetNode) {
      const guardrailResult = VisualEngineGuardrails.validateMutation(
        targetNode,
        graphNodes,
        graphEdges,
        { role: selectedRole }
      );
      if (!guardrailResult.allowed) {
        addLog("error", `Layout mutation blocked: ${guardrailResult.reason}`);
        alert(
          `[VisualEngine Security Block] Cannot drag component. Reason: ${guardrailResult.reason}`
        );
        return;
      }
    }

    setActiveDragId(id);
    setDragStartMouse({ x: e.clientX, y: e.clientY });
    setDragStartOffset(draftOffsets[id] || { x: 0, y: 0 });
    addLog("info", `Started dragging element: ${id}`);
  };

  // Local Drag Move and Release Effect
  useEffect(() => {
    if (!activeDragId || !dragStartMouse) return;

    const handleMouseMove = (e: PointerEvent) => {
      const deltaX = e.clientX - dragStartMouse.x;
      const deltaY = e.clientY - dragStartMouse.y;

      const targetEl = canvasRef.current?.querySelector(
        `[data-ve-id="${activeDragId}"]`
      ) as HTMLElement | null;
      if (targetEl) {
        const currentX = dragStartOffset.x + deltaX;
        const currentY = dragStartOffset.y + deltaY;
        targetEl.style.transform = `translate(${currentX}px, ${currentY}px)`;
        if (
          targetEl.style.position !== "relative" &&
          targetEl.style.position !== "absolute" &&
          targetEl.style.position !== "fixed"
        ) {
          targetEl.style.position = "relative";
        }

        // Update overlay directly in sync
        const overlayEl = canvasRef.current?.querySelector(
          `[data-ve-overlay-for="${activeDragId}"]`
        ) as HTMLElement | null;
        if (overlayEl && canvasRef.current) {
          const canvasRect = canvasRef.current.getBoundingClientRect();
          const elRect = targetEl.getBoundingClientRect();
          overlayEl.style.left = `${elRect.left - canvasRect.left + canvasRef.current.scrollLeft}px`;
          overlayEl.style.top = `${elRect.top - canvasRect.top + canvasRef.current.scrollTop}px`;
        }
      }
    };

    const handleMouseUp = (e: PointerEvent) => {
      const deltaX = e.clientX - dragStartMouse.x;
      const deltaY = e.clientY - dragStartMouse.y;
      const finalOffset = {
        x: dragStartOffset.x + deltaX,
        y: dragStartOffset.y + deltaY
      };

      setDraftOffsets((prev) => ({
        ...prev,
        [activeDragId]: finalOffset
      }));

      if (dragStartOffset.x !== finalOffset.x || dragStartOffset.y !== finalOffset.y) {
        pushHistoryCommand({
          id: Math.random().toString(36).substr(2, 9),
          type: "LAYOUT_DRAG",
          targetVeId: activeDragId,
          payload: { field: activeDragId, oldValue: dragStartOffset, newValue: finalOffset }
        });
      }

      addLog("success", `[Layout Mutation] Moved element ${activeDragId}`);
      setActiveDragId(null);
      setDragStartMouse(null);
    };

    window.addEventListener("pointermove", handleMouseMove);
    window.addEventListener("pointerup", handleMouseUp);
    window.addEventListener("pointercancel", handleMouseUp);
    return () => {
      window.removeEventListener("pointermove", handleMouseMove);
      window.removeEventListener("pointerup", handleMouseUp);
      window.removeEventListener("pointercancel", handleMouseUp);
    };
  }, [activeDragId, dragStartMouse, dragStartOffset, setDraftOffsets, pushHistoryCommand, addLog]);

  // Elements that currently have a drag offset applied by this studio.
  const appliedOffsetsRef = React.useRef<Set<string>>(new Set());

  // Effect to apply draftOffsets to target elements
  useEffect(() => {
    const clearOffset = (veId: string) => {
      const el = canvasRef.current?.querySelector(`[data-ve-id="${veId}"]`) as HTMLElement | null;
      if (el) {
        el.style.transform = "";
        el.style.position = "";
      }
      appliedOffsetsRef.current.delete(veId);
    };

    if (mode === "preview") {
      // Clear offsets in preview mode
      [...appliedOffsetsRef.current, ...Object.keys(draftOffsets)].forEach(clearOffset);
      return;
    }

    // Clear offsets that were removed (for example after Discard).
    for (const veId of Array.from(appliedOffsetsRef.current)) {
      if (!draftOffsets[veId]) clearOffset(veId);
    }

    Object.entries(draftOffsets).forEach(([veId, offset]) => {
      const el = canvasRef.current?.querySelector(`[data-ve-id="${veId}"]`) as HTMLElement | null;
      if (el) {
        el.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
        if (
          el.style.position !== "relative" &&
          el.style.position !== "absolute" &&
          el.style.position !== "fixed"
        ) {
          el.style.position = "relative";
        }
        appliedOffsetsRef.current.add(veId);
      }
    });
  }, [draftOffsets, mode]);

  // Effect to apply draft bold, italic and color changes to target elements
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const elements = canvas.querySelectorAll<HTMLElement>("[data-ve-id]");
    elements.forEach((el) => {
      const veId = el.getAttribute("data-ve-id");
      if (!veId) return;
      const entry = draftStyles[veId];
      const apply = (
        key: "bold" | "italic",
        cssProp: "fontWeight" | "fontStyle",
        cssValue: string,
        offValue: string,
        dataKey: "veOrigFw" | "veOrigFs"
      ) => {
        const on = entry ? entry[key] : undefined;
        const hadOriginal = el.dataset[dataKey] !== undefined;
        if (mode === "preview" || on === undefined) {
          if (hadOriginal) {
            el.style[cssProp] = el.dataset[dataKey] || "";
            delete el.dataset[dataKey];
          }
          return;
        }
        if (!hadOriginal) {
          el.dataset[dataKey] = el.style[cssProp] || "";
        }
        el.style[cssProp] = on ? cssValue : offValue;
      };
      const applyColor = (
        key: "color" | "backgroundColor",
        cssProp: "color" | "backgroundColor",
        dataKey: "veOrigColor" | "veOrigBg"
      ) => {
        const value = entry ? entry[key] : undefined;
        const hadOriginal = el.dataset[dataKey] !== undefined;
        if (mode === "preview" || value === undefined) {
          if (hadOriginal) {
            (el.style as any)[cssProp] = el.dataset[dataKey] || "";
            delete el.dataset[dataKey];
          }
          return;
        }
        if (!hadOriginal) {
          el.dataset[dataKey] = (el.style as any)[cssProp] || "";
        }
        (el.style as any)[cssProp] = value;
      };
      apply("bold", "fontWeight", "bold", "normal", "veOrigFw");
      apply("italic", "fontStyle", "italic", "normal", "veOrigFs");
      applyColor("color", "color", "veOrigColor");
      applyColor("backgroundColor", "backgroundColor", "veOrigBg");
    });
  }, [draftStyles, mode, graphNodes]);

  // Sync selected outlines rects coordinates
  useEffect(() => {
    if (mode !== "edit" || intersectedNodes.length === 0 || !canvasRef.current) {
      setSelectedRects([]);
      return;
    }

    const rects: typeof selectedRects = [];
    intersectedNodes.forEach((id) => {
      const el = canvasRef.current?.querySelector(`[data-ve-id="${id}"]`) as HTMLElement | null;
      if (el) {
        const rect = getRelativeRect(el);
        if (rect) {
          const node = graphNodes.find((n) => n.id === id || n.properties.veId === id);
          const name = node
            ? node.properties.name || node.properties.tagName || "element"
            : "element";
          rects.push({
            ...rect,
            id,
            name
          });
        }
      }
    });
    setSelectedRects(rects);
  }, [intersectedNodes, mode, graphNodes, draftDb, draftOffsets]);

  // Handle MouseMove on Canvas to highlight hovered element
  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (mode !== "edit") return;

    const target = e.target as HTMLElement;
    if (
      target.closest(".selection-marquee") ||
      target.closest(".floating-ai-popup-wrapper") ||
      target.closest(".floating-ai-popup") ||
      target.closest(".ve-overlay")
    ) {
      setHoveredRect(null);
      return;
    }

    // Prefer the deepest semantic element under cursor if not yet tagged
    const semanticTarget = target.closest(
      "button, a, h1, h2, h3, h4, h5, h6, p, span, strong, em, label, input, textarea, li"
    ) as HTMLElement | null;
    if (semanticTarget && !semanticTarget.hasAttribute("data-ve-id") && canvasRef.current?.contains(semanticTarget)) {
      const pathPattern = window.location.pathname || "/";
      const pageFile = pathPattern === "/" ? "app/page.tsx" : `app${pathPattern}/page.tsx`;
      const tag = semanticTarget.tagName.toLowerCase();
      semanticTarget.setAttribute("data-ve-id", `${pageFile}:PageView:${tag}:${Date.now() % 100000}:1`);
    }

    // If clicking an SVG icon inside a button/link, select the parent button/link.
    const parentInteractive = target.closest("svg")
      ? (target.closest("button[data-ve-id], a[data-ve-id]") as HTMLElement | null)
      : null;
    const veEl = parentInteractive || (target.closest("[data-ve-id]") as HTMLElement | null);

    if (veEl && canvasRef.current) {
      if (veEl === canvasRef.current) {
        setHoveredRect(null);
        return;
      }

      const rect = getRelativeRect(veEl);
      if (rect) {
        const id = veEl.getAttribute("data-ve-id") || "";
        const node = graphNodes.find((n) => n.id === id || n.properties.veId === id);
        const name = node
          ? node.properties.name || node.properties.tagName || "element"
          : "element";
        setHoveredRect({
          ...rect,
          id,
          name
        });
      }
    } else {
      setHoveredRect(null);
    }
  };

  const handleCanvasMouseLeave = () => {
    setHoveredRect(null);
  };

  // Marquee mouse drag selection
  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (mode !== "edit") return;

    const target = e.target as HTMLElement;
    if (
      target.closest(".drag-handle") ||
      target.closest(".floating-ai-popup") ||
      target.closest(".inline-edit-input") ||
      target.closest(".ve-overlay")
    ) {
      return;
    }

    setIsDraggingMarquee(true);
    setMarqueeStart({ x: e.clientX, y: e.clientY });
    setMarqueeEnd({ x: e.clientX, y: e.clientY });
    setIntersectedNodes([]);
    setShowAiPopup(false);
    setMarqueeRect(null);
  };

  useEffect(() => {
    if (!isDraggingMarquee || !marqueeStart) return;

    const handleMouseMove = (e: MouseEvent) => {
      setMarqueeEnd({ x: e.clientX, y: e.clientY });
    };

    const handleMouseUp = (e: MouseEvent) => {
      if (!canvasRef.current) return;
      const container = canvasRef.current;
      const containerRect = container.getBoundingClientRect();
      const left = Math.min(marqueeStart.x, e.clientX);
      const top = Math.min(marqueeStart.y, e.clientY);
      const right = Math.max(marqueeStart.x, e.clientX);
      const bottom = Math.max(marqueeStart.y, e.clientY);

      const width = right - left;
      const height = bottom - top;

      if (width > 5 || height > 5) {
        const relLeft = left - containerRect.left + container.scrollLeft;
        const relTop = top - containerRect.top + container.scrollTop;

        setMarqueeRect({ left: relLeft, top: relTop, width, height });

        const elements = container.querySelectorAll("[data-ve-id]");
        const overlappingEls: HTMLElement[] = [];
        elements.forEach((el) => {
          const htmlEl = el as HTMLElement;
          if (
            htmlEl.closest(".ve-overlay") ||
            htmlEl.closest(".floating-ai-popup-wrapper") ||
            htmlEl.closest(".ve-portal-root") ||
            htmlEl.closest(".selection-marquee")
          ) {
            return;
          }
          const elRect = htmlEl.getBoundingClientRect();
          const overlap = !(
            elRect.right < left ||
            elRect.left > right ||
            elRect.bottom < top ||
            elRect.top > bottom
          );
          if (overlap && htmlEl.getAttribute("data-ve-id")) {
            overlappingEls.push(htmlEl);
          }
        });

        // Keep only the innermost overlapping elements so outer wrapper divs don't swallow leaf selections
        const innermostEls = overlappingEls.filter(
          (el) => !overlappingEls.some((other) => other !== el && el.contains(other))
        );
        const intersected = innermostEls
          .map((el) => el.getAttribute("data-ve-id"))
          .filter((id): id is string => !!id);

        if (intersected.length > 0) {
          setIntersectedNodes(intersected);
          setSelectedNodeId(intersected[0]);
          setShowAiPopup(true);
          const visibleTop = top - containerRect.top;
          setAiPopupPosition({ x: relLeft, y: relTop });
          setPopupPositionMode(visibleTop < 380 ? "below" : "above");
          setIsLexicalEdit(false);
          addLog("info", `Marquee selection: intersected ${intersected.length} nodes.`);
        } else {
          setIntersectedNodes([]);
          setShowAiPopup(false);
          setMarqueeRect(null);
        }
      } else {
        // Click selection. A mouseup outside the window can target window,
        // which has no getAttribute method.
        let targetEl = e.target as HTMLElement | null;
        if (!targetEl || typeof (targetEl as any).getAttribute !== "function") {
          setIntersectedNodes([]);
          setSelectedNodeId(null);
          setShowAiPopup(false);
          setMarqueeRect(null);
          return;
        }
        const interactiveAncestor = targetEl.closest("svg")
          ? (targetEl.closest("button[data-ve-id], a[data-ve-id]") as HTMLElement | null)
          : null;
        if (interactiveAncestor && container.contains(interactiveAncestor)) {
          targetEl = interactiveAncestor;
        }
        let clickedVeId: string | null = null;
        while (targetEl && targetEl !== container) {
          const id = targetEl.getAttribute("data-ve-id");
          if (id) {
            clickedVeId = id;
            break;
          }
          targetEl = targetEl.parentElement;
        }

        if (clickedVeId) {
          setIntersectedNodes([clickedVeId]);
          setSelectedNodeId(clickedVeId);
          setShowAiPopup(true);
          if (targetEl) {
            const elRect = targetEl.getBoundingClientRect();
            const relLeft = elRect.left - containerRect.left + container.scrollLeft;
            const relTop = elRect.top - containerRect.top + container.scrollTop;
            setMarqueeRect({
              left: relLeft,
              top: relTop,
              width: elRect.width,
              height: elRect.height
            });
            const visibleTop = elRect.top - containerRect.top;
            setAiPopupPosition({ x: relLeft, y: relTop });
            setPopupPositionMode(visibleTop < 380 ? "below" : "above");
            setIsLexicalEdit(false);
            addLog("info", `Clicked to select node: ${clickedVeId}`);
          }
        } else {
          setIntersectedNodes([]);
          setSelectedNodeId(null);
          setShowAiPopup(false);
          setMarqueeRect(null);
        }
      }

      setIsDraggingMarquee(false);
      setMarqueeStart(null);
      setMarqueeEnd(null);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [
    isDraggingMarquee,
    marqueeStart,
    setIntersectedNodes,
    setSelectedNodeId,
    setShowAiPopup,
    setAiPopupPosition,
    setPopupPositionMode,
    setIsLexicalEdit,
    addLog,
    setMarqueeRect
  ]);

  // Hook for global DOM dblclick inline editing
  useEffect(() => {
    if (mode !== "edit") return;

    const handleDblClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const editableEl = target.closest(
        "[data-ve-db-table][data-ve-db-column]"
      ) as HTMLElement | null;
      if (!editableEl) return;

      e.preventDefault();
      e.stopPropagation();

      const veId = editableEl.getAttribute("data-ve-id");
      const dbTable = editableEl.getAttribute("data-ve-db-table")!;
      const dbColumn = editableEl.getAttribute("data-ve-db-column")!;

      const targetNode = graphNodes.find((n) => n.properties.veId === veId || n.id === veId);
      if (!targetNode) return;

      const editLockId = targetNode.properties.veId || veId || "";
      if ((editLockId && isElementLocked(editLockId)) || (veId && isElementLocked(veId))) {
        addLog("error", "Double-click edit blocked: element is locked.");
        showLockHint();
        return;
      }

      const guardrailResult = VisualEngineGuardrails.validateMutation(
        targetNode,
        graphNodes,
        graphEdges,
        { role: selectedRole }
      );

      if (!guardrailResult.allowed) {
        addLog("error", `Double-click edit blocked: ${guardrailResult.reason}`);
        alert(`[VisualEngine Security Block] Edit rejected. Reason: ${guardrailResult.reason}`);
        return;
      }

      // Prevent turning container elements with child tags into inline editable text
      if (editableEl.children.length > 0) return;

      const originalValue = editableEl.innerText || "";
      editableEl.contentEditable = "true";
      editableEl.focus();

      const originalOutline = editableEl.style.outline;
      editableEl.style.outline = "2px solid hsl(var(--primary))";

      const finishEdit = () => {
        editableEl.contentEditable = "false";
        editableEl.style.outline = originalOutline;
        const newValue = editableEl.innerText || "";

        if (newValue !== originalValue) {
          triggerConfirm(
            "Save Inline Edit",
            `Are you sure you want to save value "${newValue}"?`,
            () => {
              setSelectedNodeId(targetNode.id);
              const success = executeDbMutation(dbTable, dbColumn, newValue, true);
              if (!success) {
                editableEl.innerText = originalValue;
              } else {
                pushHistoryCommand({
                  id: Math.random().toString(36).substr(2, 9),
                  type: "PROP_UPDATE",
                  targetVeId: targetNode.properties.veId || targetNode.id,
                  payload: {
                    field: dbColumn,
                    oldValue: originalValue,
                    newValue,
                    table: dbTable
                  }
                });
              }
            },
            () => {
              editableEl.innerText = originalValue;
            }
          );
        }

        editableEl.removeEventListener("blur", handleBlur);
        editableEl.removeEventListener("keydown", handleKeyDown);
      };

      const handleBlur = () => {
        finishEdit();
      };

      const handleKeyDown = (ke: KeyboardEvent) => {
        if (ke.key === "Enter") {
          ke.preventDefault();
          editableEl.blur();
        }
        if (ke.key === "Escape") {
          ke.preventDefault();
          editableEl.innerText = originalValue;
          editableEl.blur();
        }
      };

      editableEl.addEventListener("blur", handleBlur);
      editableEl.addEventListener("keydown", handleKeyDown);
    };

    const container = canvasRef.current;
    if (container) {
      container.addEventListener("dblclick", handleDblClick);
    }
    return () => {
      if (container) {
        container.removeEventListener("dblclick", handleDblClick);
      }
    };
  }, [
    mode,
    graphNodes,
    graphEdges,
    selectedRole,
    draftDb,
    setSelectedNodeId,
    executeDbMutation,
    pushHistoryCommand,
    triggerConfirm,
    addLog,
    isElementLocked,
    showLockHint
  ]);

  // Hook for portal redirection to trap Radix, Sonner, and Toast dialogs inside the canvas stage
  useEffect(() => {
    if (mode !== "edit") return;

    const originalAppend = document.body.appendChild;
    const originalInsertBefore = document.body.insertBefore;

    const redirectNode = (node: Node) => {
      if (node instanceof HTMLElement && node.classList.contains("ve-global-modal")) {
        return document.body;
      }
      if (
        node instanceof HTMLElement &&
        (node.getAttribute("data-radix-portal") !== null ||
          node.classList.contains("radix-portal") ||
          node.id.includes("portal") ||
          node.classList.contains("toaster") ||
          node.classList.contains("sonner") ||
          node.getAttribute("role") === "region" || // toast containers
          node.style.position === "fixed")
      ) {
        const portalRoot = document.querySelector(".ve-portal-root");
        if (portalRoot) {
          return portalRoot;
        }
      }
      return document.body;
    };

    document.body.appendChild = function <T extends Node>(node: T): T {
      const target = redirectNode(node);
      if (target !== document.body) {
        return target.appendChild(node);
      }
      return originalAppend.call(document.body, node) as T;
    };

    document.body.insertBefore = function <T extends Node>(node: T, child: Node | null): T {
      const target = redirectNode(node);
      if (target !== document.body) {
        return target.insertBefore(node, child) as T;
      }
      return originalInsertBefore.call(document.body, node, child) as T;
    };

    return () => {
      document.body.appendChild = originalAppend;
      document.body.insertBefore = originalInsertBefore;
    };
  }, [mode]);

  // Hook for theme isolation (Class MutationObserver)
  useEffect(() => {
    if (mode !== "edit") return;

    const html = document.documentElement;
    
    // Keep the studio on the theme chosen by the theme button (saved in localStorage).
    // Only touch the class when it really differs, so the observer cannot loop.
    const applyStudioTheme = () => {
      const saved =
        typeof window !== "undefined" ? window.localStorage.getItem("ve_theme") : null;
      if (saved === "light") {
        if (!html.classList.contains("light")) html.classList.add("light");
        if (html.classList.contains("dark")) html.classList.remove("dark");
      } else {
        if (!html.classList.contains("dark")) html.classList.add("dark");
        if (html.classList.contains("light")) html.classList.remove("light");
      }
    };

    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.attributeName === "class") {
          const currentClasses = Array.from(html.classList);
          const hasLight = currentClasses.includes("light");
          const hasDark = currentClasses.includes("dark");

          const stage = document.querySelector(".ve-stage-container");
          if (stage) {
            if (hasLight) {
              stage.classList.add("light");
              stage.classList.remove("dark");
            } else if (hasDark) {
              stage.classList.add("dark");
              stage.classList.remove("light");
            }
          }
          applyStudioTheme();
        }
      });
    });

    observer.observe(html, { attributes: true, attributeFilter: ["class"] });
    applyStudioTheme();

    return () => {
      observer.disconnect();
    };
  }, [mode]);

  const executeSelectionAiPrompt = async (modeOverride?: "edit" | "ask") => {
    const mode = modeOverride || aiMode || "edit";
    if (!aiPrompt.trim() || isAiLoading) return;
    setIsAiLoading(true);
    addLog("info", `[AI] Sending ${intersectedNodes.length} selected element(s) to the model (${mode}).`);

    // Only the selected elements leave the browser. No file paths, no other pages.
    const targets = intersectedNodes
      .map((nodeId) => {
        const n = graphNodes.find((g) => g.id === nodeId || g.properties.veId === nodeId);
        if (n) {
          return {
            veId: n.properties.veId || n.id,
            filePath: n.properties.filePath,
            tagName: n.properties.tagName,
            text: n.properties.textContent,
            dbTable: n.properties.dbTable,
            dbColumn: n.properties.dbColumn
          };
        }
        const domEl = document.querySelector(
          `[data-ve-id="${CSS.escape(nodeId)}"]`
        ) as HTMLElement | null;
        if (!domEl) return null;
        const directText = Array.from(domEl.childNodes)
          .filter((c) => c.nodeType === Node.TEXT_NODE)
          .map((c) => c.textContent?.trim() || "")
          .filter(Boolean)
          .join(" ");
        const text =
          domEl.children.length === 0 ? (domEl.innerText || domEl.textContent || "").trim() : directText;
        return {
          veId: nodeId,
          filePath: nodeId.split(":")[0] || "app/page.tsx",
          tagName: domEl.tagName.toLowerCase(),
          text,
          dbTable: domEl.getAttribute("data-ve-db-table") || undefined,
          dbColumn: domEl.getAttribute("data-ve-db-column") || undefined
        };
      })
      .filter((t): t is NonNullable<typeof t> => !!t && !!t.veId);

    if (mode === "edit") {
      const locks = Object.values(lockedIds || {});
      const hasLockedTarget =
        targets.some((target) => isElementLocked(target.veId)) ||
        targets.some(
          (target) =>
            target.dbTable &&
            target.dbColumn &&
            locks.some(
              (lock) => lock.dbTable === target.dbTable && lock.dbColumn === target.dbColumn
            )
        );
      if (hasLockedTarget) {
        addLog("error", "[Lock] AI edit blocked: selected element is locked.");
        showLockHint();
        setIsAiLoading(false);
        return;
      }
    }

    const pageSummary =
      mode === "ask"
        ? `Path: ${typeof window !== "undefined" ? window.location.pathname : "/"}; Title: ${
            typeof document !== "undefined" ? document.title : ""
          }; Elements: ${graphNodes.length}`.slice(0, 500)
        : undefined;

    try {
      const result = await runAiPrompt(aiPrompt, targets, { action: mode, pageSummary });

      if (!result.success) {
        addLog("error", `[AI] ${result.error}`);
        return;
      }

      if (mode === "ask") {
        if (result.answer) {
          addLog(
            "success",
            `[AI] Answer received from ${result.provider || "AI"} ${result.model || ""}.`.trim()
          );
        }
        setAiPrompt("");
        return;
      }

      if (!result.edits || result.edits.length === 0) {
        addLog("warn", `[AI] No change made. ${result.message || ""}`.trim());
        return;
      }

      // Show the edits first. Only accepted rows change the page or a file.
      openAiPreview(result.message || "", result.edits);
      setAiPrompt("");
      setShowAiPopup(false);
      setIntersectedNodes([]);
      setMarqueeRect(null);
    } finally {
      setIsAiLoading(false);
    }
  };

  return (
    <div
      className="ve-studio-root"
      style={{
        display: "flex",
        flexDirection: "column",
        // 100dvh follows the visible area on phones (dynamic browser bars).
        height: "100dvh",
        width: "100%",
        overflow: "hidden",
        backgroundColor: "hsl(var(--bg-main, 240 10% 3.9%))"
      }}
    >
      <TopBar />

      <div
        ref={containerRef}
        style={{
          display: "flex",
          flexDirection: isNarrow ? "column" : "row",
          flex: 1,
          overflow: "hidden",
          minHeight: 0,
          userSelect: isResizing ? "none" : "auto",
          cursor: isResizing ? "col-resize" : "default"
        }}
      >
        {/* Canvas pane. On tablets and phones it sits above the sidebar. */}
        <div
          style={{
            width: mode === "edit" && !isNarrow ? `${leftPanePercentage}%` : "100%",
            height: isNarrow && mode === "edit" ? (isMobile ? "46%" : "55%") : undefined,
            flexShrink: isNarrow ? 0 : 1,
            flexGrow: isNarrow ? 0 : 1,
            padding: isMobile ? "8px" : "20px",
            display: "flex",
            flexDirection: "column",
            backgroundColor: "hsl(var(--bg-main, 240 10% 3.9%))",
            overflow: "hidden",
            minWidth: 0
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "12px"
            }}
          >
            <h3
              style={{
                fontSize: isMobile ? "11px" : "14px",
                color: "hsl(var(--text-muted, 240 5% 65%))",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                margin: 0
              }}
            >
              1. Live Webpage Canvas
            </h3>
            {!isMobile && (
              <span
                style={{
                  fontSize: "12px",
                  color: "hsl(var(--accent-cyan, 180 100% 50%))",
                  background: "hsl(var(--accent-cyan, 180 100% 50%) / 0.1)",
                  padding: "2px 8px",
                  borderRadius: "4px"
                }}
              >
                Active Port:{" "}
                {typeof window !== "undefined"
                  ? window.location.port || (window.location.protocol === "https:" ? "443" : "80")
                  : "3000"}
              </span>
            )}
          </div>
 
          <div
            style={{
              flex: 1,
              backgroundColor: "transparent",
              borderRadius: "8px",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column"
            }}
          >
            {/* HeaderToolbar */}
            <HeaderToolbar />
 
            <div
              ref={canvasRef}
              className={mode === "edit" ? "ve-edit-canvas" : undefined}
              onMouseDown={handleCanvasMouseDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseLeave={handleCanvasMouseLeave}
              onClickCapture={(e) => {
                if (mode !== "edit") return;
                const target = e.target as HTMLElement | null;
                if (
                  target?.closest(".floating-ai-popup-wrapper") ||
                  target?.closest(".drag-handle") ||
                  target?.closest(".ve-overlay") ||
                  target?.isContentEditable
                ) {
                  return;
                }
                e.preventDefault();
                e.stopPropagation();
              }}
              style={{
                flex: 1,
                padding: isMobile ? "10px" : "30px",
                background: "transparent",
                overflow: "auto",
                position: "relative",
                cursor: mode === "edit" ? "crosshair" : "default",
                userSelect: mode === "edit" ? "none" : "auto",
                display: "flex",
                alignItems: canvasViewport !== "responsive" ? "center" : "flex-start",
                justifyContent: canvasViewport !== "responsive" ? "center" : "flex-start",
                minHeight: 0
              }}
            >
                            <SelectionOverlay
                hoveredRect={hoveredRect}
                selectedRects={selectedRects}
                isDraggingMarquee={isDraggingMarquee}
                marqueeStart={marqueeStart}
                marqueeEnd={marqueeEnd}
                canvasRef={canvasRef}
                handleDragStart={handleDragStart}
              />

              {mode === "edit" &&
                commentMarkers.map((marker) => (
                  <div
                    key={marker.id}
                    data-testid="comment-marker"
                    data-comment-target={marker.veId}
                    data-comment-count={marker.count}
                    title={marker.title}
                    className="ve-comment-marker"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedNodeId(marker.veId);
                      addLog(
                        "info",
                        `Selected element with ${marker.count} comment(s): ${marker.veId}`
                      );
                    }}
                    style={{
                      position: "absolute",
                      left: `${marker.left}px`,
                      top: `${marker.top}px`,
                      zIndex: 99998,
                      backgroundColor: "#f59e0b",
                      color: "#18181b",
                      border: "1px solid #fbbf24",
                      borderRadius: "10px",
                      padding: "1px 6px",
                      fontSize: "10px",
                      fontWeight: 700,
                      lineHeight: "16px",
                      pointerEvents: "auto",
                      cursor: "pointer",
                      userSelect: "none",
                      boxShadow: "0 2px 6px rgba(0,0,0,0.4)"
                    }}
                  >
                    💬 {marker.count}
                  </div>
                ))}

              <div
                className="ve-stage-container"
                style={
                  canvasViewport !== "responsive"
                    ? {
                        width: `${viewportDimensions[canvasViewport as keyof typeof viewportDimensions].width}px`,
                        height: `${viewportDimensions[canvasViewport as keyof typeof viewportDimensions].height}px`,
                        transform: `scale(${scale}) translate3d(0,0,0)`,
                        transformOrigin: "center center",
                        backgroundColor: "inherit",
                        position: "relative",
                        flexShrink: 0
                      }
                    : {
                        width: "100%",
                        height: "100%",
                        position: "relative",
                        transform: "translate3d(0,0,0)"
                      }
                }
              >
                {children}
                <div
                  className="ve-portal-root"
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    height: "100%",
                    pointerEvents: "none",
                    zIndex: 999999
                  }}
                />
              </div>
            </div>
          </div>
        </div>
 
        {/* Resizable Divider Bar (desktop only) */}
        {mode === "edit" && !isNarrow && (
          <div
            onMouseDown={startResizing}
            style={{
              width: "6px",
              cursor: "col-resize",
              backgroundColor: isResizing ? "hsl(var(--accent-cyan))" : "hsl(var(--border, 240 5% 18%))",
              transition: "background-color 0.15s",
              position: "relative",
              zIndex: 10,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0
            }}
            onMouseOver={(e) => {
              if (!isResizing) e.currentTarget.style.backgroundColor = "hsl(var(--text-muted, 240 5% 65%))";
            }}
            onMouseOut={(e) => {
              if (!isResizing) e.currentTarget.style.backgroundColor = "hsl(var(--border, 240 5% 18%))";
            }}
          >
            <div style={{ width: "2px", height: "24px", backgroundColor: "hsl(var(--text-muted, 240 5% 65%))", borderRadius: "1px" }}></div>
          </div>
        )}
 
        {/* Sidebar pane. Full width below the canvas on tablets and phones. */}
        {mode === "edit" && (
          <div
            style={
              isNarrow
                ? {
                    width: "100%",
                    flex: 1,
                    minHeight: 0,
                    display: "flex",
                    flexDirection: "column",
                    overflow: "hidden",
                    borderTop: "1px solid hsl(var(--border))"
                  }
                : {
                    width: `${100 - leftPanePercentage}%`,
                    height: "100%",
                    flexShrink: 0,
                    display: "flex",
                    flexDirection: "column",
                    overflow: "hidden"
                  }
            }
          >
            <div style={{ flexShrink: 0 }}>
              <AIPopup executeSelectionAiPrompt={executeSelectionAiPrompt} />
            </div>
            <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
              <Sidebar />
            </div>
          </div>
        )}
      </div>

    </div>
  );
}
