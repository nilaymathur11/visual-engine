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
    runAiPrompt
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
    if (canvasRef.current) {
      const { nodes, edges } = RuntimeKagCompiler.compileFromDom(canvasRef.current);
      setGraphNodes(nodes);
      setGraphEdges(edges);
    }
  }, [draftDb, draftOffsets, canvasRef, setGraphNodes, setGraphEdges]);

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

  // Local Drag State
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [dragStartMouse, setDragStartMouse] = useState<{ x: number; y: number } | null>(null);
  const [dragStartOffset, setDragStartOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Handle Drag Start (pointer events, so a finger works on touch screens)
  const handleDragStart = (id: string, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const targetNode = graphNodes.find((n) => n.properties.veId === id || n.id === id);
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

  // Effect to apply draftOffsets to target elements
  useEffect(() => {
    if (mode === "preview") {
      // Clear offsets in preview mode
      Object.keys(draftOffsets).forEach((veId) => {
        const el = canvasRef.current?.querySelector(`[data-ve-id="${veId}"]`) as HTMLElement | null;
        if (el) {
          el.style.transform = "";
          el.style.position = "";
        }
      });
      return;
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
      }
    });
  }, [draftOffsets, mode]);

  // Effect to apply draft bold / italic formatting to target elements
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
      apply("bold", "fontWeight", "bold", "normal", "veOrigFw");
      apply("italic", "fontStyle", "italic", "normal", "veOrigFs");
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

    const veEl = target.closest("[data-ve-id]") as HTMLElement | null;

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
      target.tagName === "INPUT" ||
      target.tagName === "BUTTON" ||
      target.tagName === "SELECT" ||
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
        // Click selection
        let targetEl = e.target as HTMLElement | null;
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
              const success = executeDbMutation(dbTable, dbColumn, newValue);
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
    addLog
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

  const executeSelectionAiPrompt = async () => {
    if (!aiPrompt.trim() || isAiLoading) return;
    setIsAiLoading(true);
    addLog("info", `[AI] Sending ${intersectedNodes.length} selected element(s) to the model.`);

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

    try {
      const result = await runAiPrompt(aiPrompt, targets);

      if (!result.success) {
        addLog("error", `[AI] ${result.error}`);
        return;
      }
      if (!result.edits || result.edits.length === 0) {
        addLog("warn", `[AI] No change made. ${result.message || ""}`.trim());
        return;
      }

      let applied = 0;
      for (const edit of result.edits) {
        const node = graphNodes.find(
          (n) => n.properties.veId === edit.veId || n.id === edit.veId
        );
        const veId = node?.properties.veId || edit.veId;
        const filePath = node?.properties.filePath || (veId ? veId.split(":")[0] : undefined);

        // A value that lives in the database goes to the database.
        if (edit.dbTable && edit.dbColumn) {
          const oldValue =
            draftDb?.[edit.dbTable]?.[edit.dbColumn] ?? node?.properties.textContent ?? "";
          const ok = executeDbMutation(edit.dbTable, edit.dbColumn, edit.dbValue, true);
          if (ok) {
            pushHistoryCommand({
              id: Math.random().toString(36).substr(2, 9),
              type: "PROP_UPDATE",
              targetVeId: veId,
              payload: {
                field: edit.dbColumn,
                oldValue,
                newValue: edit.dbValue,
                table: edit.dbTable
              }
            });
            applied += 1;
          }
          continue;
        }

        if (!filePath || !veId) continue;
        const domEl = document.querySelector(
          `[data-ve-id="${CSS.escape(veId)}"]`
        ) as HTMLElement | null;
        const oldText =
          domEl && domEl.children.length === 0
            ? domEl.innerText
            : (node?.properties.textContent ?? "");
        const oldClassName = domEl?.getAttribute("class") ?? undefined;
        const ok = await mutateCode(filePath, veId, {
          text: edit.text,
          oldText,
          className: edit.className,
          style: edit.style
        });
        if (ok) {
          if (domEl) {
            if (edit.text !== undefined && domEl.children.length === 0) {
              domEl.innerText = edit.text;
            }
            if (edit.className !== undefined) {
              domEl.className = edit.className;
            }
            if (edit.style && typeof edit.style === "object") {
              Object.assign(domEl.style, edit.style);
            }
          }
          if (edit.text !== undefined) {
            pushHistoryCommand({
              id: Math.random().toString(36).substr(2, 9),
              type: "CODE_MUTATION",
              targetVeId: veId,
              payload: {
                field: "text",
                oldValue: oldText,
                newValue: edit.text,
                filePath
              }
            });
          } else if (edit.className !== undefined) {
            pushHistoryCommand({
              id: Math.random().toString(36).substr(2, 9),
              type: "CODE_MUTATION",
              targetVeId: veId,
              payload: {
                field: "className",
                oldValue: oldClassName,
                newValue: edit.className,
                filePath
              }
            });
          }
          applied += 1;
        }
      }

      if (applied > 0) {
        addLog("success", `[AI] ${applied} change(s) applied. ${result.message || ""}`.trim());
        setAiPrompt("");
        setShowAiPopup(false);
        setIntersectedNodes([]);
        setMarqueeRect(null);
      } else {
        addLog("error", "[AI] The model answered, but no change matched this selection.");
      }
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
 
              <AIPopup executeSelectionAiPrompt={executeSelectionAiPrompt} />
 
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
            <Sidebar />
          </div>
        )}
      </div>

    </div>
  );
}
