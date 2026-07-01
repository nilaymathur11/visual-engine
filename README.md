# VisualEngine: The Application Knowledge Graph Platform

VisualEngine is an enterprise-grade platform designed to compile web applications into an active, queryable, real-time **Application Knowledge Graph (AKG)**. Instead of treating codebases as static text, VisualEngine treats them as relational databases. Every component, routing path, layout, import tree, design token, permission model, and environment variable is modeled as a node or edge in a semantic knowledge graph.

This graph serves as the central orchestrator for the entire platform. Visual page editors, AI software engineering agents, localization sync engines, and security linters all consume and mutate the same central graph, ensuring perfect architectural alignment and preventing duplicate static code analysis.

---

## 1. Core Architecture Philosophy

1. **Every Web Application Contains Knowledge**: That knowledge should not vanish post-compilation. Our compiler extracts and continuously builds a semantic representation of the application structure, serving as the single source of truth.
2. **Decoupled Knowledge Providers**: Modular analyzers (React, Next.js, Database schemas, styles, translations) execute in a single pass to construct nodes and edges, preserving CPU cycles and memory.
3. **Visually Bounded AI Engine**: AI coding agents do not search directories blindly. Instead, they query the Graph API to acquire a precise, contextual subgraph representing the elements they need to edit, executing safe and targeted AST modifications.
4. **IP Protection & Licensing Gate**: The platform implements a compile-time and run-time security license check. Execution is guarded by a valid licensing key.
5. **No Direct Fiber Manipulation**: Editing overlays and runtime previews do not hack the React Fiber directly. We utilize a safe sandbox provider boundary context system to overlay runtime variations.

---

## 2. Professional Architecture Design Review (Google/Meta/Vercel/Anthropic Standard)

During our architectural design review, the following key engineering trade-offs and optimizations were identified and implemented:

- **Graph Scale & Write-Locks**: Storing thousands of low-level JSX leaf nodes inside a single global database graph index would cause massive write-locks and scale issues.
  - _Resolution_: We store high-level structural indices (routes, layouts, components) in the database graph. Low-level AST details (byte spans, line numbers, and inline styles) are offloaded to content-addressed static JSON blobs (`blobHash`) hosted on CDN/S3.
- **ESLint Workspace Resolution**: In monorepos using strict non-flat installations, shared lint packages fail to locate plugins if resolved from caller directories.
  - _Resolution_: We use `@rushstack/eslint-patch/modern-module-resolution` to resolve plugins relative to the configuration file itself rather than the workspace root.
- **Compiler Performance**: Reading file contents multiple times for Babel and SWC parsing degrades builder performance.
  - _Resolution_: We implemented an in-memory compiler cache server ([parser.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/provider-react/src/parser.ts)) to scan files once and reuse AST trees across all analytical routines.

---

## 3. Monorepo Structure

VisualEngine uses a Turborepo monorepo with `pnpm` workspaces.

```
/
├── apps/
│   ├── docs/                     # Documentation workspace
│   └── mvp-demo/                 # Demo/host application workspace
│
├── packages/
│   ├── config-eslint/            # Shared, patch-resolved ESLint rules
│   ├── core/                     # Visual engine core providers and canvas overlay
│   ├── graph-core/               # Core ontology, schemas, and orchestrator registry
│   ├── provider-nextjs/          # Next.js directory and App/Pages router crawling
│   ├── provider-react/           # React AST parser, SWC adapter, and Babel tagging plugin
│   ├── sdk-runtime/              # Client-side plug-and-play SDK runtime
│   └── shared/                   # Common JSON structured logging utilities and guardrails
```

---

## 4. In-depth Package Breakdown

### A. Graph Core (`@visualengine/graph-core`)

Located in [packages/graph-core](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/graph-core). Defines the global type schemas and coordinate system.

- **`types.ts`** ([types.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/graph-core/src/types.ts)):
  - **Nodes (`NodeType`)**: Represents semantic entities including `Repository`, `Package`, `Route`, `Page`, `Layout`, `Component`, `JSXNode`, `DatabaseTable`, `TranslationKey`, and `Permission`.
  - **Edges (`RelationshipType`)**: Maps entity relations such as `CONTAINS_PACKAGE`, `DECLARES_ROUTE`, `RENDERS_PAGE`, `INSTANTIATES_COMPONENT`, `DECLARES_JSX`, and `DEPENDS_ON`.
  - **`ASTMetadataRef`**: Reference coordinates (`veId`, `sourceFile`, `lineStart`, `lineEnd`, `byteSpan`, `blobHash`) to map a node back to its exact code file position.
- **`registry.ts`** ([registry.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/graph-core/src/registry.ts)):
  - Manages registration of analyzer plugins.
  - Compiles contributions into a unified graph.
  - Asserts referential integrity (checks if edge `from` and `to` nodes actually exist).
  - **Licensing Check**: Enforces licensing status verification. Compilations fail if `apiKey` is invalid (for local development/testing, use: `VE_TEST_KEY_2026`).

---

### B. React Knowledge Provider (`@visualengine/provider-react`)

Located in [packages/provider-react](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/provider-react). Implements AST scanners and compile-time code instrumentations.

- **`parser.ts`** ([parser.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/provider-react/src/parser.ts)):
  - **`ASTCacheServer`**: Implements in-memory parsing caches for Babel, tracking file modification times (`mtime`) to avoid disk read overheads.
- **`swc-parser.ts`** ([swc-parser.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/provider-react/src/swc-parser.ts)):
  - **`SWCParserAdapter`**: Ultra-fast TypeScript/JSX compiler parser using `@swc/core` for high-throughput scans.
- **`provider.ts`** ([provider.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/provider-react/src/provider.ts)):
  - **`visualEngineBabelPlugin`**: A compile-time visitor plugin that traverses JSX trees, identifies component blocks, and instruments DOM elements with unique identifiers (`data-ve-id` and `data-ve-file`) without injecting duplicate attributes.
  - **`ReactKnowledgeProvider`**: Analyzes imports, exports, and React function/variable component schemas, parsing component relationships (`DECLARES_JSX` and package dependency links).
- **`provider.test.ts`** ([provider.test.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/provider-react/src/provider.test.ts)):
  - Contains unit tests validating compiler outputs, AST transformations, Babel tags injection, SWC cache parsing, and licensing errors.

---

### C. Next.js Routing Provider (`@visualengine/provider-nextjs`)

Located in [packages/provider-nextjs](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/provider-nextjs). Handles directory crawling.

- **`provider.ts`** ([provider.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/provider-nextjs/src/provider.ts)):
  - **App Router Scanning**: Scans for `app/**/page.tsx` and `app/**/layout.tsx` structures. Strips group structures like `(marketing)` and outputs route schemas, linking `Route` -[`RENDERS_PAGE`]-> `Page` and `Page` -[`DEPENDS_ON`]-> `Layout`.
  - **Pages Router Scanning**: Scans `pages/**/*.tsx` templates, excluding utility hooks (`_app`, `_document`) and `pages/api/**` blocks, resolving routes like `pages/blog/[id].tsx` to `/blog/[id]`.
- **`provider.test.ts`** ([provider.test.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/provider-nextjs/src/provider.test.ts)):
  - Tests folder structure parsing, dynamic parameter route deduction, layout hierarchies, and path patterns.

---

### D. Core Shared Utilities (`@visualengine/shared`)

Located in [packages/shared](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/shared). Includes telemetry utilities, ontology types, validation logic, and structural guardrails.

- **`logger.ts`** ([logger.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/shared/src/logger.ts)):
  - JSON-based serverless-compatible logging engine containing namespaces and log-level triggers (`DEBUG`, `INFO`, `WARN`, `ERROR`) matching runtime environment configurations (`VE_LOG_LEVEL`).

---

### E. SDK Runtime (`@visualengine/sdk-runtime`)

Located in [packages/sdk-runtime](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/sdk-runtime). A lightweight, plug-and-play package enabling runtime sandbox interventions, origin handshakes, and transaction history tracking.

- **`channel.ts`** ([channel.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/sdk-runtime/src/channel.ts)):
  - Implements the postMessage `SecureChannel` handshake and origin matching (`localhost` / `visualengine`).
  - Blocks window interaction with a glassmorphic `#ve-expired-overlay` when the licensing check fails or if the API key is not `VE_TEST_KEY_2026`.
- **`history.ts`** ([history.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/sdk-runtime/src/history.ts)):
  - Implements the `CommandHistoryManager` containing double queues for Undo/Redo tracking.
  - Applies RFC 6902 JSON Patch operations (`add`, `remove`, `replace`) immutably to client-side state buffers.
- **`sandbox.tsx`** ([sandbox.tsx](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/sdk-runtime/src/sandbox.tsx)):
  - Provides the `<VESandboxBoundary>` context provider to safely intercept renders and override visual DB/offset properties.
- **`engine.ts`** ([engine.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/sdk-runtime/src/engine.ts)):
  - Houses edit-mode UI controllers, absolute indicators, and active frame listeners.

---

### F. MVP Demo Studio (`apps/mvp-demo`)

Located in [apps/mvp-demo](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/apps/mvp-demo). An interactive playground demonstrating runtime graph integration, guardrail validations, and advanced visual editing features:

- **Preview vs. Visual Edit Mode Switch**: A segmented control in the header lets developers toggle standard webpage behavior vs. interactive visual edit tools.
- **Drag Rectangular Selection Marquee**: Mouse dragging draws a cyan dashed marquee over the canvas. On mouse release, intersection math (calculated via `getBoundingClientRect`) identifies all overlapping AKG elements.
- **Floating AI Agent Context Popup**: Positions a glassmorphic prompting menu near the selection coordinates. Prompts are submitted to the AI with a token-saving bounded-context payload of only the selected elements.
- **Double-Click Inline Editing**: Double-clicking standard text nodes tagged with database binding metadata turns them `contentEditable` dynamically, committing database updates on blur/enter with confirmation modals.
- **Free Coordinate Position Translation**: Selection outline overlays show a draggable `⠿` handle. Dragging repositions elements freely by dynamically applying `transform: translate(x, y)` inline styles directly to target DOM nodes at 60fps.
- **Draft Transaction Bar**: Real-time visual edits (inline text modifications, checklist toggles, card translations, AI updates) are stored in draft buffers (`draftDb`, `draftOffsets`). A floating transaction bar prompts users to **Discard All** or **Save Changes** with confirmation dialogs, persisting changes to local storage only upon commit.

---

## 5. Plug-and-Play Setup & Internal Mechanics

### Installation

Add the Core and SDK Runtime packages as dependencies to your host website workspace `package.json`:

```json
"@visualengine/core": "workspace:*",
"@visualengine/sdk-runtime": "workspace:*"
```

### Setup Guide

1. **Initialize SDK Loader**:
   In your root app entry point (e.g. `main.tsx` or `index.ts`), import and execute the bootstrap loader:

   ```typescript
   import { bootstrapVisualEngine } from "@visualengine/sdk-runtime";

   // Initiates SDK and checks url query params/parent frames
   bootstrapVisualEngine();
   ```

2. **Wrap Canvas Provider**:
   Wrap your dynamic client app layouts using the unified `<VisualEngine>` wrapper inside your root component. This automatically initializes the state provider, sandbox boundary, and overlay interaction canvas:

   ```tsx
   import { VisualEngine } from "@visualengine/core";

   export default function App() {
     return (
       <VisualEngine db={db} setDb={setDb} offsets={offsets} setOffsets={setOffsets}>
         <Dashboard />
       </VisualEngine>
     );
   }
   ```

3. **Write Standard JSX**:
   Within `<Dashboard />`, write standard HTML/JSX tags without any custom wrappers. The build-time Babel/SWC plugins automatically analyze database bindings (like `{db.settings.bannerText}`) and inject matching telemetry metadata attributes:
   ```tsx
   export function Dashboard() {
     return (
       <div className="card">
         <h1>{db.settings.bannerText}</h1>
         <p>
           Logged in as: <strong>{db.user.username}</strong>
         </p>
       </div>
     );
   }
   ```

### Internal Mechanics

- **Zero Production Overhead & Access Gating**:
  By default, the VisualEngine UI is completely hidden. It is only activated if edit mode is requested (`?ve_edit=true`) and a valid secret key is provided (`?ve_secret=YOUR_SECRET_KEY`), which is validated strictly on the server-side. Once authorized, the client is granted an editing session. Otherwise, the page renders exactly as a normal static page.
- **Origin Validation & Secure handshake**:
  When loaded in edit mode, the SDK opens a `SecureChannel` postMessage listener. The parent frame must send a valid `VE_HANDSHAKE` token containing the API key `VE_TEST_KEY_2026`. If missing or invalid (e.g. `EXPIRED_KEY`), the SDK immediately halts rendering and overlays an interactive expired license screen block.
- **Immutability & History Operations**:
  Canvas edits emit standard RFC 6902 JSON Patches (`op: "replace"`, `path: "/db/settings/bannerText"`). The boundary captures and applies patches immutably, pushing actions to the `CommandHistoryManager`. Users can call `sandbox.undo()` or `sandbox.redo()` to step through history buffers seamlessly.

---

## 6. Development Operations

### Workspace Setup

Install node dependencies across the workspace:

```bash
pnpm install
```

### Build Workspace Packages

Compile package sources:

```bash
pnpm build
```

### Run Code Linter

Verify code style and TypeScript rules:

```bash
pnpm lint
```

### Format Codebase

Re-format codebase files using Prettier:

```bash
pnpm format
```

### Run Unit Tests

Execute unit tests:

```bash
pnpm test
```

### Run MVP Demo Studio

Launch the interactive visual MVP Studio demo app locally:

```bash
pnpm --filter @visualengine/mvp-demo dev
```

---

## 7. Implementation Status & Roadmap

### Phase 0 — Foundation (Completed)

- [x] Configure Turborepo pipelines & PNPM workspaces.
- [x] Setup workspace configurations (ESLint, Prettier, Typescript).
- [x] Add Huskey pre-commit compilation and testing verification hook.
- [x] Establish Changesets versioning.
- [x] Construct Docker/Docker-Compose prune workflow configurations.
- [x] Initialize common logs utilities.

### Phase 1 — Compiler & MVP Studio (Completed)

- [x] Core schema ontology (Nodes & Edges) with Zod validators.
- [x] AST Single-Pass Cache Parser (Babel & SWC parsing structures).
- [x] Babel JSX Instrumenter plugin tagging component nodes.
- [x] Next.js Router crawler capturing Pages and App router files.
- [x] Graph Compile Orchestrator Registry verifying referential edges.
- [x] Highest-level API Key Security Verification Gate.
- [x] Live Database data bindings (`BINDS_TO`) & Prisma ORM query detection.
- [x] Sensitive elements & locking annotations auto-detection (`@ve-sensitive`, `@ve-lock`).
- [x] Visual mutation guardrails validation engine (`VisualEngineGuardrails`).
- [x] Interactive Collapsible Tree Visualizer mapping compiled AKG nodes.
- [x] Preview & Visual Edit Mode Switch in Studio header.
- [x] Drag Rectangular Marquee Selection calculation and bounding overlays.
- [x] Bounded-context Floating AI Prompt overlay menu.
- [x] Free drag translations of components relative to coordinates.
- [x] Bottom Transaction Bar buffering uncommitted changes in draft state.

### Phase 2 — Runtime SDK (Completed)

- [x] Create `@visualengine/sdk-runtime` workspace package.
- [x] Implement SDK Runtime `loader` fetching editing configuration.
- [x] Setup iframe `SecureChannel` handshake checking origin frame URLs.
- [x] Render block overlay warning window when session/license key is `EXPIRED`.
- [x] Implement `VESandboxContext` wrapper boundary capturing node renders.

### Phase 3 — Overlay Mutation Engine (Completed)

- [x] Add `CommandHistoryManager` inside SDK Runtime handling undo/redo logic.
- [x] Implement RFC 6902 JSON Patches transformations.

### Phase 4 — Validation (Completed)

- [x] Compile a mock Next.js application, instrument it, and verify the graph queries.
- [x] Verify live compilation/operations inside the `mvp-demo` host website.

### Phase 5 — Production Git-Sync & Dynamic Hot-Reload (Completed)

- [x] Create standalone, premium visual documentation page (`docs.html`).
- [x] Server-side access gating via URL query parameters (`?ve_edit=true&ve_secret=YOUR_SECRET`) and session storage checks.
- [x] Secure environment single secret key prompts (`AuthModal.tsx`) and API token check middleware.
- [x] In-memory global AST/JSX override compiler interceptor (`_ve_getOverride(...)`).
- [x] Programmatic repository GitSyncService committing layout modifications directly to GitHub.
- [x] Automated post-install setup script editing Vite, Next.js, and Webpack configs automatically.
- [x] Cleaned up all developer manual configs inside client projects.

---

## 8. High-Scale Distributed Sharding & Cache Invalidation (Netflix-Grade)

VisualEngine includes a production-ready write-through database router and cache invalidation pipeline designed to scale to massive microservice architectures.

### Setup Configurations: `visualengine.config.json`
To define your scale topologies and configure database shard paths securely, place a `visualengine.config.json` file at the root of your application project folder:

```json
{
  "scale": "large",
  "secretKeyEnvVar": "VISUALENGINE_SECRET_KEY",
  "shards": {
    "default": {
      "connectionStringEnvVar": "DATABASE_URL"
    },
    "region_us_east": {
      "connectionStringEnvVar": "DATABASE_URL_REGION_US_EAST"
    },
    "region_eu_west": {
      "connectionStringEnvVar": "DATABASE_URL_REGION_EU_WEST"
    }
  },
  "cache": {
    "enabled": true,
    "provider": "redis",
    "redisUrlEnvVar": "REDIS_URL"
  },
  "cdn": {
    "enabled": true,
    "provider": "cloudflare",
    "zoneIdEnvVar": "CLOUDFLARE_ZONE_ID",
    "apiKeyEnvVar": "CLOUDFLARE_API_KEY"
  },
  "git": {
    "provider": "github",
    "repoUrlEnvVar": "GITHUB_REPO_URL",
    "branch": "main",
    "tokenEnvVar": "GITHUB_TOKEN"
  }
}
```

### Twelve-Factor Secret Resolution
To prevent credentials leakages, **never write database passwords, tokens, or API keys in configuration files**. Instead:
1. Map configuration keys to **environment variable reference names** (e.g. `"connectionStringEnvVar": "DATABASE_URL_REGION_US_EAST"`).
2. Set these variables dynamically in your server environments. The engine resolves values via safe `process.env` lookups at runtime.

### Client-Side Environment Variables
Integrating applications only need to set the following environment variables:

- **`VISUALENGINE_SECRET_KEY`**: (Required) Your VisualEngine API / License key (e.g., `ve_pk_live_...`). This is required to authorize the visual overlays and execute server mutation requests.
- **`VISUALENGINE_LICENSE_SERVER`**: (Optional) Overrides the default validation server URL (`https://visual-engine-licensing.vercel.app/api/validate`).

### Backwards Compatibility (Single DB & Small Projects)
For smaller projects (like our `mvp-demo` app), this feature works **out of the box with zero configuration**:
- If no configurations are specified, the router defaults to your local primary pool (`DATABASE_URL` fallback).
- If Redis and Cloudflare environment keys are absent, the invalidation processes log eviction cycles transparently to the console logger, allowing seamless local development.

### How to Pass Config in React Code
Simply pass the configurations schema object as a prop to the visual editor context wrapper:
```tsx
import { VisualEngine } from "@visualengine/core";
import visualConfig from "./visualengine.config.json";

export default function App() {
  return (
    <VisualEngine 
      db={db} 
      setDb={setDb} 
      offsets={offsets} 
      setOffsets={setOffsets}
      config={visualConfig}
    >
      <InnerApp />
    </VisualEngine>
  );
}
```

