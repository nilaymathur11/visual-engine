# VisualEngine Platform Documentation

Welcome to the official developer guide for the **VisualEngine Application Knowledge Graph (AKG)**. This documentation provides a comprehensive breakdown of the architecture, implementation standards, and integration patterns of VisualEngine.

---

## 1. Executive Platform Vision

VisualEngine bridges the gap between static code representation and live, visual canvas experiences. By instrumenting the React/Next.js application AST at build time, VisualEngine compiles a semantic, bi-directional relationship graph (the Application Knowledge Graph) that links live browser DOM nodes directly back to:
1. **Source Code Files** (`.tsx`, `.jsx` file paths, tag names, line & column markers).
2. **Database Schemas** (PostgreSQL/Prisma databases, tables, columns, and sharded write endpoints).

---

## 2. Platform Architecture

VisualEngine is structured as a monorepo consisting of the following key layers:

```mermaid
graph TD
    ClientApp[Client React/Next.js App] --> |Instrumented by| BabelPlugin[Babel/SWC AST Plugin]
    BabelPlugin --> |Injects data-ve-id| DOM[Webpage DOM Elements]
    DOM --> |Marquee Selection| VisualCanvas[VisualEngine Canvas & AI Popup]
    VisualCanvas --> |API Mutate Request| ServerCore[VisualEngine Server Core]
    ServerCore --> |Writes JSX| Disk[Local Source Files]
    ServerCore --> |Executes SQL| DB[Postgres database Shards]
```

### A. The AST Compiler Plugins (`@visualengine/provider-react` & `@visualengine/provider-nextjs`)
* **Build-time Instrumentation**: Instruments JSX tags during compilation using Babel or SWC parsers.
* **Metadata Injection**: Injects unique identifiers (`data-ve-id`) into DOM nodes pointing to their exact file paths, component wrappers, tags, and line offsets (e.g., `data-ve-id="src/App.tsx:InnerApp:h4:60:15"`).
* **Database Bindings Parser**: Automatically detects comment tags or explicitly mapped properties (`data-ve-db-table`, `data-ve-db-column`) to bind rendering attributes directly to database records.

### B. The Unified Graph Core (`@visualengine/graph-core`)
* **Index Mapping**: Builds a semantic graph of nodes and edges connecting structural blocks (routes, pages, components, layout boxes, database tables, and sensitive attributes).
* **Visual Verification**: Renders the live Application Knowledge Graph (AKG) representation alongside the canvas for developers to trace dependencies in real time.

### C. The Server Core Interceptor (`VisualEngineServerCore`)
* **Disk Writer**: Mutates local source code elements securely using dynamic AST tree rewrites (SWC/Babel AST modifications) to preserve developer code structure and styles.
* **Database Router**: Translates UI modifications into secure SQL queries and executes them against the proper PostgreSQL database shard.

---

## 3. Core Feature Walkthrough

### A. Live Canvas Marquee Selection
* **Visual Hover Boundaries**: Highlights the currently hovered and clicked components with an interactive bounding marquee.
* **Multi-Element Contextual Inspector**: If multiple elements are selected together, the manual editor dynamically compiles a clean selection accordion, letting the developer preview tags and select which specific leaf text node they want to edit.

### B. Dynamic AI & Manual Editing
* **Manual Lexical Editor**: Provides real-time bold/italic text modifiers and text area overrides.
  * *Database Bindings*: Updates are applied directly via Prisma/SQL mutations.
  * *Static Elements*: Changes are written back to the source `.tsx` files via code mutation APIs.
* **AI Optimizer Prompt**: Translates human prompts (e.g., `"make this header uppercase and bold"`) into inline code mutations using Babel AST builders.

### C. Contextual History Tracking (Undo & Redo)
* Tracks every mutation in a command log stack (`PROP_UPDATE`, `CODE_MUTATION`, `LAYOUT_DRAG`).
* The popup dashboard checks the active history stack dynamically; the Undo and Redo options are locked (`disabled`) if no historical commands target the currently selected nodes.

### D. Production Gating & Host Gating
* Gating does not rely on local browser storage or basic modals.
* Access is validated purely at the server request level by parsing host headers and validating query strings (`ve_edit=true`, `ve_secret=...`) against a strict domain authorization keys map.
* Modifying or removing parameters from the browser address bar immediately locks the canvas and revokes editor access.

---

## 4. Configuration Schema (`visualengine.config.json`)

Configure your environment keys, sandbox endpoints, and shard configurations in the workspace root configuration file:

```json
{
  "sandbox": {
    "port": 5173,
    "activePort": 3000
  },
  "domainKeys": {
    "localhost": "admin123",
    "production.domain.com": "prod_secret_key_98765"
  },
  "shards": {
    "default": {
      "connectionStringEnvVar": "DATABASE_URL"
    },
    "region_us_east": {
      "connectionStringEnvVar": "DATABASE_URL_US_EAST"
    }
  }
}
```

---

## 5. Quickstart Integration

### Step 1: Add the VisualEngine Wrapper
Add the main visual engine wrapper at the root of your application (`src/App.tsx`):

```tsx
import { VisualEngine } from "@visualengine/core";

export default function App() {
  return (
    <VisualEngine>
      <MainAppLayout />
    </VisualEngine>
  );
}
```

### Step 2: Bootstrap the Runtime
Add the bootstrapper gate before rendering your client app to set up communication channels:

```tsx
import { bootstrapVisualEngine } from "@visualengine/sdk-runtime";

bootstrapVisualEngine();
```
