# VisualEngine Monorepo Architecture Design

This document details the complete **Turborepo monorepo layout** for **VisualEngine**. The structure follows industry best practices (similar to Vercel, Prisma, and Turborepo) to maximize cache hits, isolate runtime concerns, and separate build-time utilities from edge/client runtimes.

---

## 1. Monorepo Directory Structure

```
/
├── turbo.json                  # Turborepo task runner configuration
├── package.json                # Monorepo root and workspace definition
├── pnpm-workspace.yaml         # PNPM workspaces configuration
├── tsconfig.json               # Root TypeScript configuration
│
├── apps/
│   ├── api/                    # Core microservice gateway and REST/gRPC API
│   ├── studio/                 # Visual Editor UI Canvas application (Studio)
│   ├── docs/                   # Nextra-based developer documentation
│   └── worker-compiler/        # Heavy AST compilation serverless worker
│
└── packages/
    ├── compiler/               # SWC-based build-time AST transformer (Rust/WASM)
    ├── runtime/                # Client-side component and prop interceptor (React/Next)
    ├── editor/                 # Visual overlay UI elements and drag-and-drop mechanics
    ├── graph/                  # Metadata schema analyzer and database syncer
    ├── sdk/                    # Dev-facing initialization package
    ├── storage-react/          # Client state overlay persistence package
    ├── storage-prisma/         # Database persistence provider (SQL/ORM integration)
    ├── storage-rest/           # HTTP/JSON persistence provider (External backend systems)
    ├── storage-i18n/           # Localization key provider and translation injector
    ├── ai/                     # LLM orchestration and sandbox compilation service
    ├── shared/                 # Common TS definitions, schemas, and utility functions
    ├── config-typescript/      # Shared strict TypeScript configuration bases
    └── config-eslint/          # Shared ESLint coding standard rules
```

---

## 2. Package Specifications & Rationales

Here is the breakdown of why each package/app exists, its core responsibilities, and how it fits into the execution flow.

### Applications (`apps/`)

#### 1. `apps/api`

- **Purpose**: The main API gateway for the platform. It handles authentication, tenancy, permissions, billing, and logs visual editor mutations.
- **Technology Stack**: NestJS, fastify, Prisma client, GraphQL, and gRPC.
- **Key Dependencies**: `packages/shared`, `packages/storage-prisma`, `packages/storage-rest`.

#### 2. `apps/studio`

- **Purpose**: The visual web editor interface. It houses the canvas shell, drag-and-drop palette, AI chat interface, style editors, history system, and multi-user cursors. It mounts the target user application inside a sandboxed Iframe.
- **Technology Stack**: Next.js (App Router), TailwindCSS, Radix UI, Monaco Editor (for inline code viewing), Yjs (CRDT synchronization).
- **Key Dependencies**: `packages/shared`, `packages/editor`, `packages/ai`.

#### 3. `apps/docs`

- **Purpose**: Public developer guides, API specifications, and installation documentation.
- **Technology Stack**: Next.js, Nextra, MDX.
- **Key Dependencies**: None.

#### 4. `apps/worker-compiler`

- **Purpose**: Offloads CPU-intensive AST analyses and code patches away from the main API gateway. It receives AST JSON files during CI builds and updates the centralized metadata graph.
- **Technology Stack**: Node.js, SWC core modules, Rust bindings.
- **Key Dependencies**: `packages/compiler`, `packages/graph`.

---

### Core Platform Packages (`packages/`)

#### 5. `packages/compiler`

- **Purpose**: An SWC-based compiler extension written in Rust and built for WASM/Node targets. It runs during project builds to inject uniquely generated `data-ve-id` values to code nodes and exports metadata models.
- **Technology Stack**: Rust, SWC API, WASM-pack.
- **Key Dependencies**: None.

#### 6. `packages/runtime`

- **Purpose**: Injected into the user's running application. It listens for `postMessage` calls from the outer Studio frame, maps incoming UI edits directly to component instances via the React Fiber tree, and updates the local React state.
- **Technology Stack**: TypeScript, custom React DevTools hooks.
- **Key Dependencies**: `packages/shared`.

#### 7. `packages/editor`

- **Purpose**: Provides the visual editing overlays (bounding boxes, resizing handles, selection frames) that float on top of the iframe. It runs in the host frame (`apps/studio`) to handle mouse tracking, click captures, and visual transformations.
- **Technology Stack**: React, Framer Motion, CSS.
- **Key Dependencies**: `packages/shared`.

#### 8. `packages/graph`

- **Purpose**: Maps how React components connect to internal states, GraphQL/REST endpoints, databases, and configuration systems. It exports code AST trees into a standardized component node schema.
- **Technology Stack**: TypeScript, Neo4j Driver, Zod.
- **Key Dependencies**: `packages/shared`.

#### 9. `packages/sdk`

- **Purpose**: The developer-facing bundle imported directly into user code (e.g. `import { VisualEngineProvider } from '@visualengine/sdk'`). It wraps the client runtime and registers the plugin configuration hooks.
- **Technology Stack**: TypeScript, React.
- **Key Dependencies**: `packages/runtime`, `packages/shared`.

#### 10. `packages/ai`

- **Purpose**: The engine responsible for compiling user requests ("make this hero section text twice as large") into concrete AST diffs. It runs code sandbox compilations to verify that LLM-generated changes build successfully.
- **Technology Stack**: LangChain, OpenAI/Anthropic/Gemini SDKs, Zod schema validation, SWC parser.
- **Key Dependencies**: `packages/compiler`, `packages/shared`.

---

### Storage & Persistence Providers (`packages/`)

To support arbitrary application configurations, we decouple _how_ visual edits are saved. Different environments use different storage drivers.

#### 11. `packages/storage-react`

- **Purpose**: Local-first storage adapter. Keeps visual overrides in browser memory, LocalStorage, or transient state. Ideal for quick sandboxes, local developer environments, and preview branches.
- **Key Dependencies**: `packages/shared`.

#### 12. `packages/storage-prisma`

- **Purpose**: Standard database storage adapter. Automatically parses the developer's Prisma schema and generates SQL overrides. When a content editor visually changes database-bound components, this package executes safe SQL mutations.
- **Key Dependencies**: `packages/shared`, Prisma Client.

#### 13. `packages/storage-rest`

- **Purpose**: API storage adapter. Integrates visual overrides with existing headless CMS backends (such as Contentful, Strapi, or Shopify Storefront) by translating visual mutations into REST API calls.
- **Key Dependencies**: `packages/shared`.

#### 14. `packages/storage-i18n`

- **Purpose**: Multi-language content storage adapter. Connects visual edits to translation catalogs (e.g. `next-i18next`, `react-intl`). When editing text, it overrides translation keys rather than hardcoding string primitives in the code AST.
- **Key Dependencies**: `packages/shared`.

---

### Shared Infrastructural Packages (`packages/`)

#### 15. `packages/shared`

- **Purpose**: Contains central schema validations, types, standard API definitions, custom helper functions, and error class structures used across the monorepo.
- **Technology Stack**: TypeScript, Zod.
- **Key Dependencies**: None.

#### 16. `packages/config-typescript`

- **Purpose**: Shared strict TSConfigs, assuring uniform type checking rules across every package.
- **Key Dependencies**: None.

#### 17. `packages/config-eslint`

- **Purpose**: Monorepo linting configurations, ensuring code quality, security rules, and dependency restrictions.
- **Key Dependencies**: None.

---

## 3. Package Dependency Graph

```mermaid
graph TD
    %% Applications
    api[apps/api]
    studio[apps/studio]
    worker[apps/worker-compiler]
    docs[apps/docs]

    %% Main packages
    compiler[packages/compiler]
    runtime[packages/runtime]
    editor[packages/editor]
    graph[packages/graph]
    sdk[packages/sdk]
    ai[packages/ai]
    shared[packages/shared]

    %% Storage adapters
    s_react[packages/storage-react]
    s_prisma[packages/storage-prisma]
    s_rest[packages/storage-rest]
    s_i18n[packages/storage-i18n]

    %% Connections
    api --> shared
    api --> s_prisma
    api --> s_rest

    studio --> shared
    studio --> editor
    studio --> ai

    worker --> compiler
    worker --> graph
    worker --> shared

    sdk --> runtime
    sdk --> shared

    runtime --> shared

    editor --> shared

    graph --> shared

    ai --> compiler
    ai --> shared

    s_react --> shared
    s_prisma --> shared
    s_rest --> shared
    s_i18n --> shared

    classDef app fill:#e11d48,stroke:#9f1239,stroke-width:2px,color:#fff;
    classDef pkg fill:#2563eb,stroke:#1e3a8a,stroke-width:2px,color:#fff;
    classDef storage fill:#0d9488,stroke:#115e59,stroke-width:2px,color:#fff;
    classDef shared fill:#4b5563,stroke:#1f2937,stroke-width:2px,color:#fff;

    class api,studio,worker,docs app;
    class compiler,runtime,editor,graph,sdk,ai pkg;
    class s_react,s_prisma,s_rest,s_i18n storage;
    class shared shared;
```

---

## 4. Turborepo Task Pipeline (`turbo.json`)

To enable absolute caching and fast local execution, `turbo.json` maps tasks ensuring packages build only when their internal or dependency files change.

```json
{
  "$schema": "https://turbo.build/schema.json",
  "globalDependencies": ["**/.env.*local"],
  "pipeline": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": [".next/**", "dist/**", "build/**"]
    },
    "lint": {
      "dependsOn": ["^build"],
      "outputs": []
    },
    "test": {
      "dependsOn": ["build"],
      "outputs": ["coverage/**"]
    },
    "dev": {
      "cache": false,
      "persistent": true
    }
  }
}
```

- `^build` guarantees that workspace dependencies are compiled before an application builds.
- Test executions utilize local output artifacts from the `build` pipeline step to ensure zero duplicate builds.
