import type { MinimalGraphNode, MinimalGraphEdge } from "@visualengine/shared";

export class RuntimeKagCompiler {
  /**
   * Helper to parse veId: "filePath:componentName:tagName:lineStart:colStart"
   * Handles Windows drive letters (colons) by splitting from the right side.
   */
  public static parseVeId(veId: string) {
    const parts = veId.split(":");
    if (parts.length < 5) return null;
    const colStart = parts.pop();
    const lineStart = parts.pop();
    const tagName = parts.pop();
    const componentName = parts.pop();
    const filePath = parts.join(":");
    return {
      filePath,
      componentName,
      tagName,
      lineStart: Number(lineStart),
      colStart: Number(colStart)
    };
  }

  /**
   * Dynamically scans DOM elements matching [data-ve-id] inside a container
   * and builds a minimal KAG.
   */
  public static compileFromDom(container: HTMLElement): {
    nodes: MinimalGraphNode[];
    edges: MinimalGraphEdge[];
  } {
    const nodes: MinimalGraphNode[] = [];
    const edges: MinimalGraphEdge[] = [];

    // 1. Generate Route Node
    const pathPattern = window.location.pathname || "/";
    const routeNodeId = `node:route:${pathPattern}`;
    nodes.push({
      id: routeNodeId,
      type: "Route",
      properties: { pathPattern }
    });

    // Find all annotated elements
    let elements = container.querySelectorAll("[data-ve-id]");
    const hasBuildTimeAst = container.querySelector("[data-ve-file]") !== null;

    // Fallback: if build-time Babel/SWC instrumentation didn't run (e.g. Next.js Turbopack),
    // auto-discover visible semantic DOM elements (including newly mounted ones).
    if (!hasBuildTimeAst) {
      const pageFile = pathPattern === "/" ? "app/page.tsx" : `app${pathPattern}/page.tsx`;
      const candidates = container.querySelectorAll(
        "header, nav, main, section, article, footer, aside, form, h1, h2, h3, h4, h5, h6, p, span, strong, em, b, i, small, code, li, a, button, label, input, textarea, select, img, div"
      );
      let idx = elements.length;
      candidates.forEach((node) => {
        const el = node as HTMLElement;
        if (el.hasAttribute("data-ve-id")) return;
        if (
          el.closest(".ve-overlay") ||
          el.closest(".floating-ai-popup-wrapper") ||
          el.closest(".ve-portal-root") ||
          el.closest(".selection-marquee")
        ) {
          return;
        }
        const tag = el.tagName.toLowerCase();
        if (tag === "div" && el.children.length === 0 && !el.textContent?.trim()) {
          return;
        }
        idx += 1;
        el.setAttribute("data-ve-id", `${pageFile}:PageView:${tag}:${idx}:1`);
      });
      elements = container.querySelectorAll("[data-ve-id]");
    }
    if (elements.length === 0) {
      return { nodes, edges };
    }

    // 2. Identify Page Node (using the file path of the first component element)
    const firstVeId = elements[0].getAttribute("data-ve-id");
    const parsedFirst = firstVeId ? this.parseVeId(firstVeId) : null;
    const pageFilePath = parsedFirst ? parsedFirst.filePath : "src/app/page.tsx";
    const pageNodeId = `node:page:${pageFilePath}`;

    nodes.push({
      id: pageNodeId,
      type: "Page",
      properties: { filePath: pageFilePath, routingType: "AppRouter" }
    });

    edges.push({
      from: routeNodeId,
      to: pageNodeId,
      type: "RENDERS_PAGE"
    });

    // Keep track of created components to prevent duplicates
    const createdComponents = new Set<string>();
    const createdDbColumns = new Set<string>();
    // A list can render the same source element many times. Keep one graph
    // node per source element so keys stay unique in the tree and editor.
    const seenVeIds = new Set<string>();

    elements.forEach((el) => {
      const veId = el.getAttribute("data-ve-id");
      if (!veId || seenVeIds.has(veId)) return;
      seenVeIds.add(veId);

      const parsed = this.parseVeId(veId);
      if (!parsed) return;

      const { filePath, componentName, tagName, lineStart, colStart } = parsed;

      // 3. Create Component Node if not already created
      const componentNodeId = `node:component:${componentName}`;
      if (!createdComponents.has(componentNodeId)) {
        nodes.push({
          id: componentNodeId,
          type: "Component",
          properties: {
            name: componentName,
            filePath,
            isClientComponent: true,
            isSensitive: el.getAttribute("data-ve-comp-sensitive") === "true",
            isLocked: el.getAttribute("data-ve-comp-locked") === "true"
          }
        });
        createdComponents.add(componentNodeId);
      }

      // 4. Create JSXNode Node
      const isSensitiveAttr = el.getAttribute("data-ve-sensitive") === "true";
      const isLockedAttr = el.getAttribute("data-ve-locked") === "true";
      const jsxNodeId = `node:jsx:${componentName}:${tagName}:${lineStart}:${colStart}`;
      const className = el.getAttribute("class") || "";
      const directText = Array.from(el.childNodes)
        .filter((c) => c.nodeType === Node.TEXT_NODE)
        .map((c) => c.textContent?.trim() || "")
        .filter(Boolean)
        .join(" ");
      const textContent =
        el.children.length === 0 ? (el.textContent ? el.textContent.trim() : "") : directText;
      const dbTable = el.getAttribute("data-ve-db-table");
      const dbColumn = el.getAttribute("data-ve-db-column");

      nodes.push({
        id: jsxNodeId,
        type: "JSXNode",
        properties: {
          veId,
          tagName,
          lineStart,
          filePath,
          isSensitive: isSensitiveAttr,
          isLocked: isLockedAttr,
          className,
          textContent,
          ...(dbTable && dbColumn
            ? {
                dbTable,
                dbColumn,
                dbRecordId: el.getAttribute("data-ve-db-record-id") || "rec_10293",
                dbShardId: el.getAttribute("data-ve-db-shard-id") || "region_us_east"
              }
            : {})
        }
      });

      // Connect Component -> JSXNode
      edges.push({
        from: componentNodeId,
        to: jsxNodeId,
        type: "DECLARES_JSX"
      });

      // 5. Create DatabaseColumn Node & Edge if bindings exist
      if (dbTable && dbColumn) {
        const dbNodeId = `node:database:${dbTable}:${dbColumn}`;
        if (!createdDbColumns.has(dbNodeId)) {
          nodes.push({
            id: dbNodeId,
            type: "DatabaseColumn",
            properties: {
              dbTable,
              dbColumn,
              dbRecordId: el.getAttribute("data-ve-db-record-id") || "rec_10293",
              dbShardId: el.getAttribute("data-ve-db-shard-id") || "region_us_east",
              isSensitive:
                el.getAttribute("data-ve-db-sensitive") === "true" || dbColumn === "passwordHash",
              isLocked: el.getAttribute("data-ve-db-locked") === "true"
            }
          });
          createdDbColumns.add(dbNodeId);
        }

        // Connect JSXNode -> DatabaseColumn
        edges.push({
          from: jsxNodeId,
          to: dbNodeId,
          type: "BINDS_TO"
        });
      }
    });

    return { nodes, edges };
  }
}
