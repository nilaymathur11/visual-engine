import React, { useRef, useState, useEffect } from "react";
import { useVisualEngine } from "../context/VisualEngineContext";
import { RuntimeKagCompiler } from "../compiler";
import { VisualEngineGuardrails } from "@visualengine/shared";
import { HeaderToolbar } from "./HeaderToolbar";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { AIPopup } from "./AIPopup";
import { SelectionOverlay } from "./SelectionOverlay";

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
    canvasViewport
  } = useVisualEngine();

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

  // Handle Drag Start
  const handleDragStart = (id: string, e: React.MouseEvent) => {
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

  // Local Drag MouseMove and MouseUp Effect
  useEffect(() => {
    if (!activeDragId || !dragStartMouse) return;

    const handleMouseMove = (e: MouseEvent) => {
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

    const handleMouseUp = (e: MouseEvent) => {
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

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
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
    const veEl = target.closest("[data-ve-id]") as HTMLElement | null;

    if (veEl && canvasRef.current) {
      if (
        veEl === canvasRef.current ||
        veEl.closest(".selection-marquee") ||
        veEl.closest(".floating-ai-popup") ||
        veEl.closest(".ve-overlay")
      ) {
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
        const intersected: string[] = [];
        elements.forEach((el) => {
          const elRect = el.getBoundingClientRect();
          const overlap = !(
            elRect.right < left ||
            elRect.left > right ||
            elRect.bottom < top ||
            elRect.top > bottom
          );
          const veId = el.getAttribute("data-ve-id");
          if (overlap && veId) {
            intersected.push(veId);
          }
        });

        if (intersected.length > 0) {
          setIntersectedNodes(intersected);
          setSelectedNodeId(intersected[0]);
          setShowAiPopup(true);
          setAiPopupPosition({ x: relLeft, y: relTop });
          setPopupPositionMode(relTop < 240 ? "below" : "above");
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
            setAiPopupPosition({ x: relLeft, y: relTop });
            setPopupPositionMode(relTop < 240 ? "below" : "above");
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
    
    const forceStudioDark = () => {
      if (!html.classList.contains("dark")) {
        html.classList.add("dark");
      }
      if (html.classList.contains("light")) {
        html.classList.remove("light");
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
          forceStudioDark();
        }
      });
    });

    observer.observe(html, { attributes: true, attributeFilter: ["class"] });
    forceStudioDark();

    return () => {
      observer.disconnect();
    };
  }, [mode]);

  const executeSelectionAiPrompt = () => {
    if (!aiPrompt.trim()) return;
    setIsAiLoading(true);
    addLog("info", `[AI Engine] Visual selection prompt: "${aiPrompt}"`);

    setTimeout(() => {
      let success = false;
      const promptLower = aiPrompt.toLowerCase();

      intersectedNodes.forEach((nodeId) => {
        const node = graphNodes.find((n) => n.id === nodeId || n.properties.veId === nodeId);
        if (!node) return;

        let isCodeMutation = false;
        let className: string | undefined;
        let style: Record<string, unknown> | undefined;
        let text: string | undefined;

        if (promptLower.includes("class") || promptLower.includes("classname")) {
          const classMatch = aiPrompt.match(/(?:class|classname)\s+(?:name\s+)?(?:to\s+)?['"]?([^'"]+)['"]?/i);
          if (classMatch) {
            className = classMatch[1].trim();
            isCodeMutation = true;
          }
        }

        if (promptLower.includes("text") || promptLower.includes("content") || promptLower.includes("write")) {
          const textMatch = aiPrompt.match(/(?:text|content|write)\s+(?:to\s+)?['"]?([^'"]+)['"]?/i);
          if (textMatch) {
            text = textMatch[1].trim();
            isCodeMutation = true;
          }
        }

        if (promptLower.includes("style") || promptLower.includes("padding") || promptLower.includes("color") || promptLower.includes("background")) {
          style = {};
          if (promptLower.includes("color to")) {
            const m = aiPrompt.match(/color to\s+['"]?([^'"]+)['"]?/i);
            if (m) style.color = m[1].trim();
          }
          if (promptLower.includes("background to")) {
            const m = aiPrompt.match(/background to\s+['"]?([^'"]+)['"]?/i);
            if (m) style.backgroundColor = m[1].trim();
          }
          if (promptLower.includes("padding to")) {
            const m = aiPrompt.match(/padding to\s+['"]?([^'"]+)['"]?/i);
            if (m) style.padding = m[1].trim();
          }
          if (Object.keys(style).length > 0) {
            isCodeMutation = true;
          } else {
            style = undefined;
          }
        }

        if (isCodeMutation && node.properties.filePath && node.properties.veId) {
          const field = text !== undefined ? "text" : className !== undefined ? "className" : "style";
          const oldValue = field === "text"
            ? (node.properties.textContent || "")
            : field === "className"
            ? (node.properties.className || "")
            : (node.properties.style || {});
          const newValue = field === "text" ? text : field === "className" ? className : style;

          mutateCode(node.properties.filePath, node.properties.veId, { className, style, text }).then((ok) => {
            if (ok) {
              addLog("success", `[AI Code Optimizer] AST element overrides applied successfully.`);
              pushHistoryCommand({
                id: Math.random().toString(36).substr(2, 9),
                type: "CODE_MUTATION",
                targetVeId: node.properties.veId,
                payload: {
                  field,
                  oldValue,
                  newValue,
                  filePath: node.properties.filePath
                }
              });
            }
          });
          success = true;
          return;
        }

        if (node.type === "Page") {
          let newBanner = draftDb.settings.bannerText;
          const oldBanner = newBanner;
          if (promptLower.includes("uppercase") || promptLower.includes("caps")) {
            newBanner = String(newBanner).toUpperCase();
          } else if (promptLower.includes("french")) {
            newBanner = "Bienvenue sur visualengine-demo";
          } else if (promptLower.includes("spanish")) {
            newBanner = "Bienvenido a visualengine-demo";
          } else {
            newBanner = aiPrompt;
          }
          
          const mutateSuccess = executeDbMutation("settings", "bannerText", newBanner, true);
          if (mutateSuccess) {
            pushHistoryCommand({
              id: Math.random().toString(36).substr(2, 9),
              type: "PROP_UPDATE",
              targetVeId: node.id,
              payload: { field: "bannerText", oldValue: oldBanner, newValue: newBanner, table: "settings" }
            });
            
            if (promptLower.includes("premium") || promptLower.includes("vip")) {
              const oldPremium = draftDb.user.IsPremium;
              executeDbMutation("user", "IsPremium", true, true);
              pushHistoryCommand({
                id: Math.random().toString(36).substr(2, 9),
                type: "PROP_UPDATE",
                targetVeId: "node:database:user:IsPremium",
                payload: { field: "IsPremium", oldValue: oldPremium, newValue: true, table: "user" }
              });
            }
            
            success = true;
            addLog("success", `[AI Page Optimizer] Completed page-wide AST and DB mutation overlays.`);
          }
          return;
        }

        const guardrailResult = VisualEngineGuardrails.validateMutation(
          node,
          graphNodes,
          graphEdges,
          { role: selectedRole }
        );

        if (!guardrailResult.allowed) {
          addLog(
            "error",
            `AI mutation blocked on sensitive node ${nodeId}: ${guardrailResult.reason}`
          );
          return;
        }

        const table = node.properties.dbTable || (node.id.includes("h1") ? "settings" : "user");
        const field =
          node.properties.dbColumn || (node.id.includes("h1") ? "bannerText" : "username");
        const oldValue = draftDb[table]?.[field];

        if (oldValue !== undefined) {
          let newValue = oldValue;
          if (promptLower.includes("uppercase") || promptLower.includes("caps")) {
            newValue = String(oldValue).toUpperCase();
          } else if (promptLower.includes("french")) {
            newValue = "Bienvenue sur visualengine-demo";
          } else if (promptLower.includes("spanish")) {
            newValue = "Bienvenido a visualengine-demo";
          } else {
            newValue = aiPrompt;
          }

          const mutateSuccess = executeDbMutation(table, field, newValue, true);
          if (mutateSuccess) {
            pushHistoryCommand({
              id: Math.random().toString(36).substr(2, 9),
              type: "PROP_UPDATE",
              targetVeId: node.id,
              payload: { field, oldValue, newValue, table }
            });
            success = true;
            addLog(
              "success",
              `[AI Engine] Applied selection patch: SET [${table}.${field}] = "${newValue}"`
            );
          }
        }
      });

      setIsAiLoading(false);
      if (success) {
        setAiPrompt("");
        setShowAiPopup(false);
        setIntersectedNodes([]);
        setMarqueeRect(null);
      } else {
        addLog(
          "error",
          `[AI Engine] Prompt did not target any valid writable element in selection.`
        );
      }
    }, 1000);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden", backgroundColor: "#0c0c0e" }}>
      <TopBar />

      <div
        ref={containerRef}
        style={{
          display: "flex",
          flex: 1,
          overflow: "hidden",
          minHeight: 0,
          userSelect: isResizing ? "none" : "auto",
          cursor: isResizing ? "col-resize" : "default"
        }}
      >
        {/* Left Pane: Canvas container */}
        <div
          style={{
            width: mode === "edit" ? `${leftPanePercentage}%` : "100%",
            flexShrink: 0,
            padding: "20px",
            display: "flex",
            flexDirection: "column",
            backgroundColor: "#0c0c0e",
            overflow: "hidden"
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
                fontSize: "14px",
                color: "#a1a1aa",
                textTransform: "uppercase",
                letterSpacing: "0.05em"
              }}
            >
              1. Live Webpage Canvas
            </h3>
            <span
              style={{
                fontSize: "12px",
                color: "#00ffff",
                background: "rgba(0, 255, 255, 0.08)",
                padding: "2px 8px",
                borderRadius: "4px"
              }}
            >
              Active Port: 3000
            </span>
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
              style={{
                flex: 1,
                padding: "30px",
                background: "transparent",
                overflow: "auto",
                position: "relative",
                cursor: mode === "edit" ? "crosshair" : "default",
                userSelect: mode === "edit" ? "none" : "auto",
                display: "flex",
                alignItems: canvasViewport !== "responsive" ? "center" : "flex-start",
                justifyContent: canvasViewport !== "responsive" ? "center" : "flex-start"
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
 
        {/* Resizable Divider Bar */}
        {mode === "edit" && (
          <div
            onMouseDown={startResizing}
            style={{
              width: "6px",
              cursor: "col-resize",
              backgroundColor: isResizing ? "hsl(var(--accent-cyan))" : "#27272a",
              transition: "background-color 0.15s",
              position: "relative",
              zIndex: 10,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0
            }}
            onMouseOver={(e) => {
              if (!isResizing) e.currentTarget.style.backgroundColor = "#52525b";
            }}
            onMouseOut={(e) => {
              if (!isResizing) e.currentTarget.style.backgroundColor = "#27272a";
            }}
          >
            <div style={{ width: "2px", height: "24px", backgroundColor: "#a1a1aa", borderRadius: "1px" }}></div>
          </div>
        )}
 
        {/* Right Pane: Graph visualizer drawer */}
        {mode === "edit" && (
          <div style={{ width: `${100 - leftPanePercentage}%`, height: "100%", flexShrink: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <Sidebar />
          </div>
        )}
      </div>

    </div>
  );
}
