# VisualEngine: Technical Architecture & System Handbook

This handbook details the technical design of VisualEngine. It explains how each system works, defines technical terms, and covers the engineering strategies chosen to balance performance, scalability, and code integrity.

---

## 1. Architectural Vision

Traditional site builders (like Webflow or Wix) lock developers into a proprietary environment. The user interface (UI) is converted into generated HTML/CSS that is difficult to maintain or integrate with custom code.

VisualEngine uses a **Bi-directional Source-of-Truth Sync**. The application source code (`TypeScript`, `React`, `JSX`) and the sharded SQL database tables remain the single source of truth. Changes made visually on the canvas mutate the source code on disk and the database records in real-time.

```mermaid
graph TD
    A[Visual Canvas Interface] -->|1. Mutate UI| B[Client Action Stack]
    B -->|2. POST Request| C[Server Middleware Core]
    C -->|3a. Parse & Rewrite AST| D[TypeScript Files on Disk]
    C -->|3b. Route SQL Write| E[Database Shards]
    E -->|4. Trigger Eviction| F[Redis Channel]
    F -->|5. Evict Cache| G[Client View Refresh]
    D -->|6. Compile Time Injection| A
```

---

## 2. Compile-Time AST Injection

### Technical Explanation: Abstract Syntax Tree (AST)
> **What is an AST?**
> An Abstract Syntax Tree is a tree representation of the structural syntax of source code written in a programming language. Each node in the tree denotes a construct occurring in the source code (e.g., a function declaration, a variable definition, or a JSX element). Compilers and transpilers (like Babel, SWC, or TypeScript) convert raw text files into ASTs to analyze, optimize, or transform code before generating the executable output.

### The Mechanism
During development compilation, the compiler plugin (`@visualengine/provider-react`) hooks into the bundling pipeline (e.g., Vite or Next.js). It parses all React/JSX files into an AST. Users get this plugin from one package: `visual-engine/config`. All `@visualengine/*` names are internal and are bundled into that package.

When it encounters a JSX opening element (like `<div>` or `<span>`), the plugin injects a unique layout locator tag: `data-ve-id`.

For example, this raw React code:
```tsx
export function WelcomeCard() {
  return (
    <h4 className="card-title">
      Welcome to your workspace
    </h4>
  );
}
```

Is transformed by the Babel plugin into:
```tsx
export function WelcomeCard() {
  return (
    <h4 
      className="card-title" 
      data-ve-id="src/components/WelcomeCard.tsx:WelcomeCard:h4:3:5"
    >
      Welcome to your workspace
    </h4>
  );
}
```

The coordinate structure represents:
`[file_path]:[parent_component_name]:[tag_type]:[start_line]:[start_column]`

### Design Strategy
* **Strategy:** Static compile-time tagging.
* **Why we use it:** Instead of dynamically generating IDs at runtime (which can shift if the layout changes), compile-time injection embeds static coordinate signatures directly into the rendered HTML elements.
* **Benefits:** 
  1. **Zero Runtime Overhead:** No dynamic tracking logic is executed while the user interacts with the app.
  2. **Absolute Coordinates:** The coordinates map directly back to a file path and character index on disk, ensuring precise code writes.

---

## 3. Application Knowledge Graph (AKG)

### Technical Explanation: Semantic Dependency Graph
> **What is a Semantic Dependency Graph?**
> A semantic graph is a network of nodes (entities) and edges (relationships) that represents structural and relational knowledge. In VisualEngine, the graph maps how pages, routes, React components, and HTML tags are linked.

### The Mechanism
When the browser initiates edit mode, the compiler engine (`RuntimeKagCompiler.compileFromDom`) traverses the DOM. It reads the `data-ve-id` attributes to dynamically construct the KAG graph.

```
       [Route: /dashboard]
               |
               v (renders)
     [Page: src/App.tsx]
               |
               v (declares)
  [Component: WelcomeCard]
               |
               v (renders tag)
       [JSXNode: h4]  <======>  [DB Binding: user.username]
```

The graph is compiled using nodes and relationship edges:
```typescript
interface GraphNode {
  id: string; // e.g. "node:component:WelcomeCard"
  type: "route" | "page" | "component" | "jsx";
  label: string;
  metadata: Record<string, any>;
}

interface GraphEdge {
  from: string;
  to: string;
  type: "RENDERS" | "DECLARES_JSX" | "BOUND_TO_DB";
}
```

### Design Strategy
* **Strategy:** Runtime Graph Compile via DOM Scraping.
* **Why we use it:** A graph allows us to resolve contextual relationships. If a user clicks an element, the engine queries the graph to find its parent component, its source file path, and whether it is bound to a database field.
* **Benefits:**
  1. **Relational Query Speed:** Finding parent components takes $O(1)$ time by traversing edges, rather than doing expensive DOM recursive searches.
  2. **Multi-layer Visual Selection:** The editor panel can show a breadcrumb trail (e.g., `Route > Page > Component > Element`) using graph relationship data.

---

## 4. Interactive Canvas & Selection Engine

### Technical Explanation: 2D Bounding Box Math
> **What is bounding box selection?**
> A mathematical algorithm that checks if two rectangular regions on a 2D plane overlap. We project the coordinate values to determine if marquee selections intersect.

### The Mechanism
The editor provides a marquee selection tool (drawn by dragging the mouse). The selection box's coordinates are matched against every rendered element's layout box:

```typescript
const isIntersecting = (rectA: DOMRect, rectB: ClientRect) => {
  return (
    rectA.left < rectB.right &&
    rectA.right > rectB.left &&
    rectA.top < rectB.bottom &&
    rectA.bottom > rectB.top
  );
};
```

### Technical Explanation: Leaf Text Extraction
When selecting a container (like a `<div>`), it contains child text nodes (`<span>`, `<h1>`, `<p>`). Directly editing the `<div>` would overwrite its children, destroying the layout structure.

VisualEngine uses **Leaf Node Extraction**. When a user selects a block, the engine filters out structural layout tags (`div`, `section`, `main`) and extracts only the leaf elements (elements with no child elements, containing raw text).

### Design Strategy
* **Strategy:** Isolation of User Interaction.
* **Why we use it:** Overlays are rendered on a separate canvas layout sitting above the application with `pointer-events: none` on inactive layers.
* **Benefits:** 
  1. **No Layout Disruption:** The application's native React events (hover, click, submit) are not blocked by the selection engine.
  2. **Granular Text Modification:** The leaf extraction pattern lists texts separately in a sidebar accordion, allowing users to modify texts individually.

---

## 5. Persistence & Synchronization Layer

### Technical Explanation: AST Transformation
> **What is AST Transformation?**
> When a text element is visually modified, the server receives the `data-ve-id` (e.g., `src/App.tsx:InnerApp:span:64:17`) and the new text value. The server reads `src/App.tsx`, converts the code into an AST, walks the tree to locate the node at line 64 and column 17, modifies its content, and writes the code back to disk.

```typescript
// How the AST Node is mutated in packages/core/src/server/VisualEngineServerCore.ts
traverse(ast, {
  JSXOpeningElement(pathNode: any) {
    const idAttr = pathNode.node.attributes.find(
      (attr) => attr.name.name === "data-ve-id"
    );
    if (idAttr.value.value === targetVeId) {
      const parent = pathNode.parent;
      parent.children = [t.jsxText(newTextValue)];
    }
  }
});
```

### Technical Explanation: Database Sharding
> **What is Database Sharding?**
> Sharding is a database architecture pattern where database records are partitioned across multiple database servers (shards). Each database shard has the same schema but stores a subset of the records.

VisualEngine routes updates using the `ShardDirectory`. It evaluates a shard identifier (e.g., `shard_1`) and matches it with a pool in a connection registry, preventing bottlenecks on a single database.

### Technical Explanation: Redis Invalidation (Cache Eviction)
> **What is Cache Invalidation?**
> Databases use cache layers (like Redis) to store frequently queried data. If a database record is modified, the cache becomes stale. Cache invalidation is the process of removing or updating stale cache entries so subsequent queries return the new data.

When a visual change updates a sharded table, the backend publishes an eviction message to a Redis Pub/Sub channel. Any active application servers listening to the channel immediately clear their local caches, forcing a fresh query on the next page render.

### Design Strategy
* **Strategy:** Transaction Draft Buffers.
* **Why we use it:** Changes are cached in a temporary draft registry (`draftDb` and `draftOffsets`) instead of being written immediately. When the user clicks **Publish**, the engine runs a batch mutation.
* **Benefits:**
  1. **High Code Safety:** Reduces write operations on files, avoiding code corruption from interrupted connections.
  2. **Undo/Redo Stack:** Enables developers to revert multiple edits locally before committing.

---

## 6. Access Control & Gateways

### Technical Explanation: Enterprise Gating Middleware
VisualEngine secures the editor workspace by intercepting requests at the server entry point. The canvas wrapper scripts are only injected if the request contains valid parameters:

* `ve_edit=true`
* `ve_secret=YOUR_VISUALENGINE_SECRET_KEY`

If the secret key matches the server-side environment configurations, the middleware injects:
```html
<script>window._ve_edit_authorized = true;</script>
```
The client-side canvas checks this global variable before loading the layout overlays.

### Design Strategy
* **Strategy:** Gateway Validation Gating.
* **Why we use it:** Validating keys at the server level ensures that no visual editor files are served to unauthorized public visitors.
* **Benefits:**
  1. **Secure Renders:** Prevents reverse-engineering of page coordinates.
  2. **Defense in Depth:** The editor UI is stripped out of the client build if unauthorized, leaving no security holes in production.
