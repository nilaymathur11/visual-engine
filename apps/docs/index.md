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

## 5. Security & Licensing Architecture

VisualEngine leverages a secure, direct-to-database licensing validation flow. The client-facing libraries and backend middlewares run license verification natively without making slow, external API requests to our dashboard:

- **Client Configuration**: Clients only need to set one environment variable in their project `.env` file:
  ```env
  VISUALENGINE_SECRET_KEY=ve_pk_live_your_api_key_here
  ```
- **Prisma Direct Query**: The engine uses the `@visualengine/database` package to establish a direct connection to our secure PostgreSQL registry. It hashes the client's API key with SHA-256 at runtime, compares it with the database records, and validates that the current hostname domain is whitelisted.
- **Zero Mock Bypass Hook**: The platform strictly enforces active database checks in both development and production. No mock keys, file fallbacks, or bypass tokens exist in the production builds.

---

## 6. Installation & Quickstart Integration

You only need to install a single package in your target application:

```bash
npm install visual-engine
```

---

### A. React Applications (Vite / CRA / Webpack)

Depending on your build environment, register the compiler plugin:

- **Vite (React, Vue, Svelte, Solid, etc.)**: You just add `visualEnginePlugin()` from `visual-engine/config`. The plugin handles file interception and AST rewriting automatically.
- **Next.js**: You just wrap your config with `withVisualEngine()` from `visual-engine/config`.
- **Webpack**: You can use a single webpack loader.

#### If using Vite:
Register it in your `vite.config.ts`:
```typescript
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react"; // Or "@vitejs/plugin-react-swc"
import { visualEnginePlugin } from "visual-engine/config";

export default defineConfig({
  plugins: [
    visualEnginePlugin(),
    react()
  ]
});
```

#### If using Webpack / Create React App:
Register the Webpack plugin directly inside your `webpack.config.js` loaders:
```javascript
const { visualEnginePlugin } = require("visual-engine");
```

2. **Wrap your Root Component**:
   In your root app entry point (e.g. `src/main.tsx` or `src/App.tsx`):
   ```tsx
   import React from "react";
   import { VisualEngine, bootstrapVisualEngine } from "visual-engine";

   // Initialize runtime communication channel
   bootstrapVisualEngine();

   export default function App() {
     return (
       <VisualEngine>
         <MainAppLayout />
       </VisualEngine>
     );
   }
   ```

---

### B. Next.js Applications (App Router & Pages Router)

Next.js projects do not use Vite. Instead, VisualEngine's Babel transformer is automatically injected into Next.js's native Webpack compiler pipeline at build-time using the `withVisualEngine` configuration wrapper in `next.config.js`:

1. **Register the Next.js AST Plugin**:
   In your `next.config.js` or `next.config.mjs`, wrap your configuration:
   ```javascript
   import { withVisualEngine } from "visual-engine/config";

   /** @type {import('next').NextConfig} */
   const nextConfig = {
     reactStrictMode: true,
   };

   export default withVisualEngine(nextConfig);
   ```

2. **Add the Layout Provider**:
   In your root layout (`app/layout.tsx`):
   ```tsx
   import { VisualEngine, bootstrapVisualEngine } from "visual-engine";

   bootstrapVisualEngine();

   export default function RootLayout({ children }: { children: React.ReactNode }) {
     return (
       <html lang="en">
         <body>
           <VisualEngine>
             {children}
           </VisualEngine>
         </body>
       </html>
     );
   }
   ```

### C. Vue & Custom AST Frameworks

To integrate VisualEngine in other environments (like Vue, Svelte, or SolidJS):

1. **Install core packages**:
   ```bash
   npm install visual-engine
   ```

2. **AST Node Instrumentation**:
   You must compile custom attributes into your DOM nodes during build time (via Vite/Rollup/PostCSS plugins). Every visual element must contain:
   - `data-ve-id`: A unique descriptor formatted as `[relative_file_path]:[component_name]:[tag_name]:[start_line]:[start_column]`.
   - `data-ve-db-table`: (Optional) Table name if bound to database sync.
   - `data-ve-db-column`: (Optional) Column name.

3. **Bootstrap on client load**:
   ```javascript
   import { bootstrapVisualEngine } from "visual-engine";
   bootstrapVisualEngine();
   ```


