<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/logo.svg" />
    <img alt="VisualEngine" src=".github/assets/logo.svg" height="44" />
  </picture>
</p>

# VisualEngine

[![npm version](https://img.shields.io/npm/v/@visualengine/studio.svg)](https://www.npmjs.com/package/@visualengine/studio)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Website](https://img.shields.io/badge/Website-Live%20Docs-863bff)](https://visualengine-studio.vercel.app)

> 🌐 **Website & Interactive Docs:** [https://visualengine-studio.vercel.app](https://visualengine-studio.vercel.app)

**AI-first agentic coding directly on your live website — instead of describing UI changes to a text-only IDE.**

Click any element on your live React or Next.js page, prompt the AI agent (or edit inline), and hit Publish. VisualEngine writes that change into your real `.tsx` file via a GitHub Pull Request or into your database row — in the exact place the content lives.

No repo-wide grep. No CMS migration. No second copy of your site.
Your IDE stays for architecture and backend logic; your live site becomes the AI UI studio.

```
AI IDE today:  describe UI in text → agent greps files → guesses JSX → build → deploy → wait
VisualEngine:  click live element  → AKG-scoped AI     → edit JSX  → publish GitHub PR
```

## Why teams install this

| Your problem | What VisualEngine does |
|---|---|
| "In my AI IDE, I waste tokens describing which UI element to change." | Click the exact element on the live page. The **Application Knowledge Graph (AKG)** gives the AI only the selected DOM → AST node and its bindings — zero repo-wide grep. |
| "Marketing needs one word changed. It waits two days." | Click the word on the live page and edit inline or with AI. The change goes to the `.tsx` file as a GitHub PR, or to the database row if the text lives there. |
| "A page builder means we rebuild our site inside it." | You install one package and add one wrapper. Your JSX stays plain JSX. No new database for your content, no site import. |
| "A CMS stores a copy, and then the copy drifts." | There is no copy. The code stays the source of truth. A code change becomes a git branch and a pull request you can review. |
| "We cannot let a tool execute arbitrary code on the server." | Text is written as a plain string, never as code. Paths, table names, values and origins are checked. Writes are capped and rate limited. Publish never touches your main branch. |
| "Shipping an editor must not slow the site." | In production nothing is shown and no editor code runs, unless edit mode is on. Without it, the page renders exactly as before. |

**Who it is for:** React and Next.js teams that want AI-first visual coding directly on their live site — without IDE guesswork or CMS lock-in.

**Who it is not for:** sites that are not React, teams that want a full drag-and-drop site builder, or teams that want non-developers to own the whole app.

## Install in three steps

```bash
npm install @visualengine/studio   # or: pnpm add @visualengine/studio
```

```tsx
// 1. Tag your JSX at build time (vite.config.ts)
import { vitePlugin } from "@visualengine/studio/config";
export default { plugins: [vitePlugin()] };

// 2. Start the runtime once (main.tsx)
import { bootstrapVisualEngine } from "@visualengine/studio";
bootstrapVisualEngine();

// 3. Wrap your app root
import { VisualEngine } from "@visualengine/studio";
export default function App() {
  return (
    <VisualEngine db={db} setDb={setDb} offsets={offsets} setOffsets={setOffsets}>
      <Dashboard />
    </VisualEngine>
  );
}
```

Then open `?ve_edit=true` with your key.
Part 5 shows the full setup, and [README-SIMPLE.md](README-SIMPLE.md) explains every step with no prior knowledge.

## How it works: the Application Knowledge Graph (AKG)

The editor must know what is on the page. So the build compiles your app into a graph.
Every component, route, layout, import, design token, permission and environment variable becomes a node or an edge in one semantic graph.

That graph is the shared brain for the whole platform. Visual editors, AI agents, translation sync and security linters all read and write the same graph. Each one gets exact context instead of doing its own scan of your files.

The rest of this file describes that graph, the packages and their internals.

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
  - _Resolution_: We implemented an in-memory compiler cache server ([parser.ts](packages/provider-react/src/parser.ts)) to scan files once and reuse AST trees across all analytical routines.

---

## 3. Monorepo Structure

VisualEngine uses a Turborepo monorepo with `pnpm` workspaces.

**Only `packages/visual-engine` is published (as `@visualengine/studio`).** Its build copies the other 9 packages into itself, so one `pnpm add @visualengine/studio` gives a user the whole engine. The other packages carry `"private": true` and never reach npm.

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

The names in brackets are internal package names. Each one is `private`, and the build of `@visualengine/studio` copies it inside. A user of the published package never installs or imports these internal names.

### A. Graph Core (`@visualengine/graph-core`)

Located in [packages/graph-core](packages/graph-core). Defines the global type schemas and coordinate system.

- **`types.ts`** ([types.ts](packages/graph-core/src/types.ts)):
  - **Nodes (`NodeType`)**: Represents semantic entities including `Repository`, `Package`, `Route`, `Page`, `Layout`, `Component`, `JSXNode`, `DatabaseTable`, `TranslationKey`, and `Permission`.
  - **Edges (`RelationshipType`)**: Maps entity relations such as `CONTAINS_PACKAGE`, `DECLARES_ROUTE`, `RENDERS_PAGE`, `INSTANTIATES_COMPONENT`, `DECLARES_JSX`, and `DEPENDS_ON`.
  - **`ASTMetadataRef`**: Reference coordinates (`veId`, `sourceFile`, `lineStart`, `lineEnd`, `byteSpan`, `blobHash`) to map a node back to its exact code file position.
- **`registry.ts`** ([registry.ts](packages/graph-core/src/registry.ts)):
  - Manages registration of analyzer plugins.
  - Compiles contributions into a unified graph.
  - Asserts referential integrity (checks if edge `from` and `to` nodes actually exist).
  - **Licensing Check**: Enforces licensing status verification. Compilations fail if `apiKey` is invalid (for local development/testing, use: `VE_TEST_KEY_2026`).

---

### B. React Knowledge Provider (`@visualengine/provider-react`)

Located in [packages/provider-react](packages/provider-react). Implements AST scanners and compile-time code instrumentations.

- **`parser.ts`** ([parser.ts](packages/provider-react/src/parser.ts)):
  - **`ASTCacheServer`**: Implements in-memory parsing caches for Babel, tracking file modification times (`mtime`) to avoid disk read overheads.
- **`swc-parser.ts`** ([swc-parser.ts](packages/provider-react/src/swc-parser.ts)):
  - **`SWCParserAdapter`**: Ultra-fast TypeScript/JSX compiler parser using `@swc/core` for high-throughput scans.
- **`provider.ts`** ([provider.ts](packages/provider-react/src/provider.ts)):
  - **`visualEngineBabelPlugin`**: A compile-time visitor plugin that traverses JSX trees, identifies component blocks, and instruments DOM elements with unique identifiers (`data-ve-id` and `data-ve-file`) without injecting duplicate attributes.
  - **`ReactKnowledgeProvider`**: Analyzes imports, exports, and React function/variable component schemas, parsing component relationships (`DECLARES_JSX` and package dependency links).
- **`provider.test.ts`** ([provider.test.ts](packages/provider-react/src/provider.test.ts)):
  - Contains unit tests validating compiler outputs, AST transformations, Babel tags injection, SWC cache parsing, and licensing errors.

---

### C. Next.js Routing Provider (`@visualengine/provider-nextjs`)

Located in [packages/provider-nextjs](packages/provider-nextjs). Handles directory crawling.

- **`provider.ts`** ([provider.ts](packages/provider-nextjs/src/provider.ts)):
  - **App Router Scanning**: Scans for `app/**/page.tsx` and `app/**/layout.tsx` structures. Strips group structures like `(marketing)` and outputs route schemas, linking `Route` -[`RENDERS_PAGE`]-> `Page` and `Page` -[`DEPENDS_ON`]-> `Layout`.
  - **Pages Router Scanning**: Scans `pages/**/*.tsx` templates, excluding utility hooks (`_app`, `_document`) and `pages/api/**` blocks, resolving routes like `pages/blog/[id].tsx` to `/blog/[id]`.
- **`provider.test.ts`** ([provider.test.ts](packages/provider-nextjs/src/provider.test.ts)):
  - Tests folder structure parsing, dynamic parameter route deduction, layout hierarchies, and path patterns.

---

### D. Core Shared Utilities (`@visualengine/shared`)

Located in [packages/shared](packages/shared). Includes telemetry utilities, ontology types, validation logic, and structural guardrails.

- **`logger.ts`** ([logger.ts](packages/shared/src/logger.ts)):
  - JSON-based serverless-compatible logging engine containing namespaces and log-level triggers (`DEBUG`, `INFO`, `WARN`, `ERROR`) matching runtime environment configurations (`VE_LOG_LEVEL`).

---

### E. SDK Runtime (`@visualengine/sdk-runtime`)

Located in [packages/sdk-runtime](packages/sdk-runtime). A lightweight, plug-and-play package enabling runtime sandbox interventions, origin handshakes, and transaction history tracking.

- **`channel.ts`** ([channel.ts](packages/sdk-runtime/src/channel.ts)):
  - Implements the postMessage `SecureChannel` handshake and origin matching (`localhost` / `visualengine`).
  - Blocks window interaction with a glassmorphic `#ve-expired-overlay` when the licensing check fails or if the API key is not `VE_TEST_KEY_2026`.
- **`history.ts`** ([history.ts](packages/sdk-runtime/src/history.ts)):
  - Implements the `CommandHistoryManager` containing double queues for Undo/Redo tracking.
  - Applies RFC 6902 JSON Patch operations (`add`, `remove`, `replace`) immutably to client-side state buffers.
- **`sandbox.tsx`** ([sandbox.tsx](packages/sdk-runtime/src/sandbox.tsx)):
  - Provides the `<VESandboxBoundary>` context provider to safely intercept renders and override visual DB/offset properties.
- **`engine.ts`** ([engine.ts](packages/sdk-runtime/src/engine.ts)):
  - Houses edit-mode UI controllers, absolute indicators, and active frame listeners.

---

### F. MVP Demo Studio (`apps/mvp-demo`)

Located in [apps/mvp-demo](apps/mvp-demo). An interactive playground demonstrating runtime graph integration, guardrail validations, and advanced visual editing features:

- **Preview vs. Visual Edit Mode Switch**: A segmented control in the header lets developers toggle standard webpage behavior vs. interactive visual edit tools.
- **Keyboard shortcuts** are available under **More actions → Shortcuts** or by pressing `?` outside an editable field. Press `Escape` to close the list.
- **Drag Rectangular Selection Marquee**: Mouse dragging draws a cyan dashed marquee over the canvas. On mouse release, intersection math (calculated via `getBoundingClientRect`) identifies all overlapping AKG elements.
- **Floating AI Agent Context Popup**: Positions a glassmorphic prompting menu near the selection coordinates. Prompts are submitted to the AI with a token-saving bounded-context payload of only the selected elements.
- **Double-Click Inline Editing**: Double-clicking standard text nodes tagged with database binding metadata turns them `contentEditable` dynamically, committing database updates on blur/enter with confirmation modals.
- **Free Coordinate Position Translation**: Selection outline overlays show a draggable `⠿` handle. Dragging repositions elements freely by dynamically applying `transform: translate(x, y)` inline styles directly to target DOM nodes at 60fps.
- **Draft Transaction Bar**: Real-time visual edits (inline text modifications, checklist toggles, card translations, AI updates) are stored in draft buffers (`draftDb`, `draftOffsets`). A floating transaction bar prompts users to **Discard All** or **Save Changes** with confirmation dialogs, persisting changes to local storage only upon commit.

---

## 5. Plug-and-Play Setup & Internal Mechanics

### Installation

You install **one** package from npm (`@visualengine/studio`). The build copies every internal package into it, so you do not install `@visualengine/core` or other internal `@visualengine/*` names.

**Step 1 — install the package** in your app folder (the folder with your `package.json`):

```bash
npm install @visualengine/studio
# or
pnpm add @visualengine/studio
# or
yarn add @visualengine/studio
# or
bun add @visualengine/studio
```

Inside this repo the packages still link with `workspace:*`. Only `@visualengine/studio` is published.

What the one package gives you:

| Import | Use |
|---|---|
| `@visualengine/studio` | `VisualEngine` wrapper, `bootstrapVisualEngine`, the studio and the small server |
| `@visualengine/studio/config` | `vitePlugin`, `visualEnginePlugin`, `visualEngineBabelPlugin`, `withVisualEngine` (Next.js) |
| `@visualengine/studio/styles.css` | The studio stylesheet |

`vite`, `next` and `@prisma/client` are optional peer dependencies. Install the one your app already uses.

**Step 2 — add the plugin, the runtime and the styles.** The three steps below show where each one goes.

### Setup Guide

1. **Initialize SDK Loader**:
   In your root app entry point (e.g. `main.tsx` or `index.ts`), import and execute the bootstrap loader:

   ```typescript
   import { bootstrapVisualEngine } from "@visualengine/studio";

   // Initiates SDK and checks url query params/parent frames
   bootstrapVisualEngine();
   ```

2. **Wrap Canvas Provider**:
   Wrap your dynamic client app layouts using the unified `<VisualEngine>` wrapper inside your root component. This automatically initializes the state provider, sandbox boundary, and overlay interaction canvas:

   ```tsx
   import { VisualEngine } from "@visualengine/studio";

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

### Turn on the AI (bring your own key)

This is an open-source project, so there is no shared AI key. **You add your own key.**
Until you do, the AI prompt in the studio answers `AI is not configured` and changes nothing.

**Where the key goes.**

Put it in the `.env` file in the root of your app — the same folder as your `package.json`.
In this repo that file is `apps/mvp-demo/.env`.
The dev server reads that file only, and only when it starts. Restart after you change it.

```bash
# 1. Copy the template once (in this repo).
cp .env.example apps/mvp-demo/.env

# 2. Add your key.
VISUALENGINE_AI_API_KEY=your_key_here

# 3. Optional. "openai" (default), "gemini" or "anthropic".
VISUALENGINE_AI_PROVIDER=openai

# 4. Optional. Another address with the same API shape (proxy, local model).
VISUALENGINE_AI_BASE_URL=

# 5. Optional. Pick the model. The default is listed below.
VISUALENGINE_AI_MODEL=
```

**Which AI models we support.**

Two API shapes are supported: OpenAI `chat/completions` and Anthropic `messages`.
Any model from a provider that uses one of these shapes works. These are the names we test the docs against:

| Provider | `VISUALENGINE_AI_PROVIDER` | `VISUALENGINE_AI_BASE_URL` | Model names you can put in `VISUALENGINE_AI_MODEL` | Default |
|---|---|---|---|---|
| OpenAI | `openai` | leave empty | `gpt-4.1-mini`, `gpt-4.1`, `gpt-6.2-sol`, `gpt-6.3-astra` | `gpt-4.1-mini` |
| Google Gemini | `gemini` | leave empty | `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` |
| Anthropic (Claude) | `anthropic` | leave empty | `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5` | `claude-haiku-5-5` |
| BytePlus ModelArk | `openai` | the ModelArk endpoint | the endpoint id from your ModelArk console | none |
| OpenRouter | `openai` | `https://openrouter.ai/api/v1` | any model id from OpenRouter, e.g. `openai/gpt-4.1-mini` | none |
| Ollama (on your machine) | `openai` | `http://127.0.0.1:11434/v1` | a model you pulled, e.g. `llama3.1`, `qwen2.5-coder` | none |
| LM Studio (on your machine) | `openai` | `http://127.0.0.1:1234/v1` | the model you loaded | none |

A cheap, fast model is enough: the answer is a short JSON list of edits, not a long text.
If a model name is wrong, or a model is retired, the provider returns an error and the studio shows it in the log. Nothing is written.

**How a prompt runs.**

1. You drag a box over the page and type your words in the popup.
2. The studio sends your words and the selected elements to `POST /api/visualengine/ai`.
3. The server adds its own instructions, calls the model, and reads the JSON answer.
4. The server keeps only safe edits, and only for the elements you selected.
5. The studio applies each edit: a database value goes to the database, a code value goes to the `.tsx` file.

**Why the key is safe.**

- The key lives in the server env file. The browser never receives it.
- The request needs a session token, like every other write route.
- The prompt is capped at 2 000 characters, and at most 20 elements are sent.
- A veId the model invents is dropped.
- Text is cleaned like any other edit, so `{...}` stays text and never becomes code.
- Style keys and class names are checked before they touch the file.

The AI path works with any OpenAI-compatible endpoint (OpenAI, Google Gemini, BytePlus ModelArk, OpenRouter, Ollama, LM Studio) and with Anthropic. No SDK is needed.

---

## 6. Development Operations

### Workspace Setup

Install node dependencies across the workspace (this repository uses pnpm workspaces; `npm install` does not link the packages):

```bash
pnpm install
```

Create your environment file from the template and keep the local keys:

```bash
cp .env.example .env
```

### Database Setup (optional for the demo)

The studio runs without a database and keeps saved values in memory. For real database writes, start Postgres and Redis, then push the schema and seed a local license key:

```bash
docker compose up -d postgres redis
pnpm db:setup
```

The seed prints the development license key (`ve_pk_live_local_development_key` by default). Put it in `VISUALENGINE_SECRET_KEY` and open the studio with `?ve_edit=true&ve_secret=<key>`.

### Build Workspace Packages

Compile package sources:

```bash
pnpm build
```

`pnpm dev` builds the workspace packages first, so the demo can always resolve `@visualengine/core`.

Build only the public one-package bundle (`@visualengine/studio`):

```bash
pnpm --filter @visualengine/studio build
```

The bundle copies the private workspace packages inside itself, so a user installs one package: `npm install @visualengine/studio`.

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

Then open edit mode (the demo key works on localhost):

```
http://localhost:5173/?ve_edit=true&ve_secret=VE_TEST_KEY_2026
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
import { VisualEngine } from "@visualengine/studio";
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


---

## 8a. Large-Scale Operations

This section lists the server behaviour that makes a large install safe.

### Tenancy

Every workspace belongs to a tenant. The tenant comes from `VISUALENGINE_TENANT_ID`, or from `tenantId` in `visualengine.config.json`. Every override row carries `tenant_id`, and every query filters on it. Set the bound row ids per tenant with `VISUALENGINE_SETTINGS_RECORD_ID` and `VISUALENGINE_USER_RECORD_ID`.

### Session tokens

`POST /api/visualengine/auth` checks the license key once and returns a short-lived signed token (`sessionToken`). The client sends it in the `x-ve-token` header, or as `Authorization: Bearer <token>`. Every endpoint accepts the token or the raw key. Tokens last `VISUALENGINE_TOKEN_TTL_SECONDS` (default 900). Sign them with `VISUALENGINE_TOKEN_SECRET`.

### Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/visualengine/health` | Liveness. No auth. |
| GET | `/api/visualengine/ready` | Readiness. Checks the database. No auth. |
| GET | `/api/visualengine/metrics` | Counters and memory for this process. |
| POST | `/api/visualengine/auth` | License check, returns a session token. |
| GET | `/api/visualengine/config` | Workspace config. |
| GET | `/api/visualengine/branches` | Live branch list from GitHub, the default branch, repo name, and default PR title. |
| POST | `/api/visualengine/github-check` | Checks the GitHub repo and token for the Settings panel. No token in the reply. |
| GET | `/api/visualengine/db` | Bound rows and live overrides. |
| GET | `/api/visualengine/draft` | Saved page draft for one page path (`.db`, `.offsets`, `.styles`, `.styleOrigins`, `.author`, `.locks`, `.comments`). |
| POST | `/api/visualengine/draft` | Save or clear a page draft. Body: `{ page, draft }` or `{ page, clear: true }`. |
| DELETE | `/api/visualengine/draft` | Remove the saved page draft. Query: `page`. |
| POST | `/api/visualengine/mutate-code` | One visual edit. Local worktree or draft row. |
| POST | `/api/visualengine/save` | Batched write in one transaction. |
| POST | `/api/visualengine/publish` | Branch, commit and pull request. Saves the last published PR per tenant. |
| POST | `/api/visualengine/revert` | Creates a new branch from the last published PR's base branch, puts the old files back, and opens a revert PR. |
| POST | `/api/visualengine/setup` | Setup wizard save. Writes GitHub and AI values to the local `.env` on localhost, or returns copy mode on a deployed host. Never returns secrets. |
| GET | `/api/visualengine/ai/models` | Providers and model names the server allows, plus the default selection. |
| POST | `/api/visualengine/ai` | One AI prompt over the selected elements. `action: "answer"` asks a question and returns text; no edits. Needs `VISUALENGINE_AI_API_KEY`. |

### Publish flow

Publish never writes to the base branch:

1. Group drafts by file.
2. Reject a file whose hash changed after the draft was made (optimistic lock).
3. Commit each file to a new branch (`visualengine/publish-<timestamp>`).
4. Open a pull request into the target branch when `createPullRequest` is true. The Publish dialog gets the live branch list from GitHub. The user picks the target branch. The last picked branch for the repo is used first when it still exists, then the configured branch (`main`), then the GitHub default branch, then the first branch. A chosen branch that does not exist stops the publish.
5. Promote the drafts to live only when every file succeeds.

The publish body can also include `title` (up to 120 characters, one line), `note` (up to 500 characters), `authorName` (up to 80 characters), `comments` (each up to 300 characters) and `page` (the page path for lock checks).
The server checks these as plain text and puts the note, `Edited by: <name>` and the draft comments into the pull request body.
An empty title uses `git.pullRequestTitle` from `visualengine.config.json`, then `VisualEngine: visual edits`.

Publish also checks the locks stored in the page draft. It refuses an override for a locked element id, a locked database column, or a file path locked as a section, even if the request leaves the locks out.
The save route does the same check before any database write: a changed value for a locked database column, offset or style is refused.

The Publish dialog shows a read-only change list before Confirm: database rows, dragged elements, bold/italic, colors, image/link URLs, and code text.
Long values are cut with `…`, and an empty list says `No file changes`.
After a successful publish, the top bar shows a short link to the pull request until the next reload.
The Settings panel has a **Test GitHub connection** button. It shows the repo name, branch count, default branch, or a plain-word error.
The last picked branch is stored in browser `localStorage` as `ve_last_branch:<owner>/<repo>`.

### Revert the last publish

After a successful publish that opens a pull request, the server saves the last published PR for the tenant in `visualengine_publishes` (memory fallback when Postgres is offline). The record holds the PR number, its base branch, and for each committed file the old content, old hash and new hash.

In the top bar, **Revert PR** appears while the published PR link is shown. It asks for confirmation, then calls `POST /api/visualengine/revert`.
The route checks the PR state and refuses with a clear message if the PR is already merged or closed.
It reads each file from the PR's base branch and refuses if the file changed again after the publish (the hash is neither the old nor the published hash).
It then creates a branch (`visualengine/revert-<timestamp>`) from the PR's base branch, puts only that PR's old files back, and opens a revert pull request into the same base branch.
A file that the publish added is removed on the revert branch.

The revert branch is created from the base branch, the restored content matches the old file hash, and the revert PR targets the same base branch.

### Setup wizard, prompt and tour

In edit mode, the top bar has a **Setup** button. It opens a 3-step panel: repository URL and GitHub token, then AI provider and key, then a check step. The check calls `POST /api/visualengine/github-check` and one small `POST /api/visualengine/ai` answer call. An empty or bad value names the field that is wrong.

On localhost, `POST /api/visualengine/setup` writes the five values (`GITHUB_REPO_URL`, `GITHUB_TOKEN`, `VISUALENGINE_AI_PROVIDER`, `VISUALENGINE_AI_API_KEY`, `VISUALENGINE_AI_MODEL`) to `.env` and keeps all other lines. The values take effect for the current server right away. The reply and the logs never include the token or key.
On a deployed host the server does not write a file. The reply uses copy mode and the panel shows the values to copy into the server `.env` file.

Settings and the setup wizard both have a **Copy setup prompt** button. It copies one plain text block with install steps, env names and a `visualengine.config.json` example. It never fills in a real secret.

A first edit-mode load shows a 4-step tour: click an element, edit, undo, publish. **Skip**, **Done** or Escape closes it. The tour saves `ve_tour_done` in browser `localStorage`, so it shows once per browser.

GitHub calls retry on 429 and 5xx with exponential backoff.

### Saved page drafts

Studio keeps one draft for each tenant and page path.
The server stores it in the `visualengine_page_drafts` table when Postgres is ready.
If no database is reachable, it keeps the draft in memory and replies `persisted: false`; Studio also keeps a copy in browser `localStorage`.
A reload puts the draft back on the page: database text, drag positions, bold and italic, plus the editor name, element locks and draft comments.
Discard deletes the draft, its locks and its comments, and puts the page, the drag positions and the inline styles back.
Publish deletes the draft and clears its comments and locks after a successful publish.
Bold and italic also write `fontWeight` / `fontStyle` into the `.tsx` file through `/mutate-code` (local worktree or draft row).
The file edit keeps the other inline style values and removes a property when the value is `null`.

### Image, link, color, history and tree tools

Select an `img` or an `a` on the canvas and press **Edit**.
The popup shows **Image URL** (`src`) or **Link URL** (`href`).
The server allows only `http://`, `https://`, `mailto:`, `/path` and `#anchor` links.
It refuses `javascript:`, `data:` and `vbscript:` links with a clear error.

Text elements also have **Text** and **Fill** color inputs in the Edit view.
They write `color` and `backgroundColor` into the `.tsx` file, undo and redo work the same way as bold and italic, and the change preview lists them.
The server accepts hex, `rgb()`/`rgba()`, `hsl()`/`hsla()`, `var(--name)` and color keywords. Other values are refused.

**History** in the top bar lists session undo items with time, element and change type.
Click an item to undo it and every change after it.

Use the search box above the tree to filter by tag, text, `ve-id`, name, path or table column.
While you type, matching branches stay open and `No match` shows when nothing fits.

### AI preview, Ask, prompt undo and model choice

When the AI returns edits, Studio opens a review panel instead of applying them.
Each row shows the element, the old value and the new value, with **Accept** and **Reject** buttons.
Accept applies that row to the draft; Reject drops it; **Close** applies nothing.
If an element is removed or changed while the panel is open, the row says `Element changed, refresh` and Accept is off.

The AI popup has two tabs: **Edit** and **Ask**.
Ask sends the selected elements and a short page summary with `action: "answer"`.
The answer shows in the popup and never changes the page or a file.

Every change from one AI prompt carries the same `promptId`.
**Undo last prompt** in the top bar undoes every change from that prompt in one step.
Redo brings the whole prompt back in one step.

**Settings** lists the providers and model names the server allows.

### Editor name, element locks and draft comments

**Settings** has a **Your name** field. The name stays in browser `localStorage` as `ve_editor_name`.
Each edit log line, change history row, saved draft and the pull request body carries the name; the publish dialog shows `Publishing as: <name>`.

Select an element and use **Lock element** in the Inspector. Only **Admin** and **Owner** can lock or unlock; **User** and **Guest** see the button disabled with a role hint.
A locked element refuses double-click inline editing, popup edits, AI edits and drag, and shows a short lock hint.
Server checks read locks from the saved page draft, so `/save` and `/publish` refuse locked ids, locked database columns and locked paths.

Select an element and add a short comment in the Inspector (300 characters max).
A small comment marker sits on the element on the canvas, and the Publish dialog lists each comment.
After a successful publish, Studio clears the comments and removes the draft. Discard removes them with the draft too.

**History** in the top bar shows the editor name on each row, and the telemetry log prefixes each line with `[name]`.
The browser sends a provider id and model name with each AI request.
The server refuses a provider or model that is not on its short allow-list with HTTP 400.
The AI key stays on the server and is never sent to the page.

### Write path

`/save` builds one list of statements and sends them in one transaction. It accepts `db` (the demo shape) and `mutations` (`[{ table, column, recordId, value }]`). Table and column names are checked with a strict pattern. Send `idempotencyKey` and a retry returns the first result instead of writing twice.

### Limits

- 120 write requests per minute for each tenant and IP address. Extra requests get HTTP 429.
- Requests from another site get HTTP 403.
- Paths are resolved with `path.relative`, so `/app-evil` cannot pass as `/app`.
- Text becomes a JSX string literal, so a value like `{process.exit(1)}` can never run.
- Style keys and class names are checked against allow patterns.
- A text edit reprints the file with the Babel generator, so spacing can change. Review the pull request diff before you merge.

## 9. Contributing & Community

Contributions are welcome! Please review the following before getting started:

- [Contributing Guide](CONTRIBUTING.md) — Development setup, monorepo commands, and PR process
- [Code of Conduct](CODE_OF_CONDUCT.md) — Community standards and expectations
- [Security Policy](SECURITY.md) — How to report security vulnerabilities privately

---

## 10. License

This project is licensed under the [MIT License](LICENSE).
