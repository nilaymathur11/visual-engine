# VisualEngine: AI-Native Website Infrastructure Platform

## System Architecture & Specification

This document defines the complete technical architecture for **VisualEngine**, a next-generation website infrastructure platform that enables visual editing of any standard React or Next.js application without manual code tagging or annotations.

---

## 1. High-Level Architecture

VisualEngine operates at the intersection of build-time compilation, runtime client instrumentation, and a cloud-based visual schema canvas. It automatically traces DOM nodes back to their source code representation, database models, API calls, and associated design tokens.

### Core Architecture Flow

```mermaid
graph TD
    subgraph Local Development / CI
        A[Git Repository] --> B[Next.js / React App]
        B --> C["VisualEngine Compiler (SWC / Babel)"]
        C --> D["Instrumented Build Output"]
        C -->|Schema Extraction| E["Build-Time Metadata Graph"]
    end

    subgraph VisualEngine Edge Platform
        D --> F["Global CDN / Edge (Vercel/Cloudflare)"]
        E -->|Schema Push| G["Central Metadata Engine"]
        F -->|Inject Runtime SDK| H["Hydrated Browser Session"]
    end

    subgraph VisualEngine Studio (Visual Editor Canvas)
        H -->|postMessage API / WSS| I["Visual Studio UI (Iframe Outer Shell)"]
        I -->|Direct AST Patches| J["AI Code Synthesis Engine"]
        J -->|PR/Commit| A
        G -->|Resolve Connections| I
    end

    classDef primary fill:#4F46E5,stroke:#fff,stroke-width:2px,color:#fff;
    classDef secondary fill:#0EA5E9,stroke:#fff,stroke-width:2px,color:#fff;
    class A,B,C,D,E primary;
    class F,G,H secondary;
```

1. **The Compiler** parses the code during local development or CI, injecting source location identifiers (attributes like `data-ve-id`) into the AST, and builds a dependency map mapping components to state declarations, network fetches, and CSS variables.
2. **The Metadata Graph** receives the exported static schema, storing it in a high-performance database representing components, types, and database queries.
3. **The Runtime SDK** runs inside the browser, capturing clicks, drags, and text edits, matching target DOM elements to their `data-ve-id` and synchronizing real-time mutations with the visual editor shell.
4. **The Editor & AI Engines** receive visual edits, translate them into code AST patches, and write the modifications directly back to the code repository or deploy them instantly via edge middleware.

---

## 2. Microservice Architecture

VisualEngine relies on a decoupled, event-driven microservices architecture built with TypeScript (NestJS), Rust (for AST processing), and Go (for the live event stream/collaboration engine).

```mermaid
graph LR
    subgraph Public Gateway
        GW[API Gateway / Envoy]
    end

    subgraph Core Microservices
        MS_Auth[Auth & Tenant Service]
        MS_Comp[Compiler API & Compilation Worker]
        MS_Meta[Metadata Graph Service]
        MS_Collab[Real-Time Collaboration Engine]
        MS_AI[AI Reasoning & Code Generation Service]
        MS_Assets[Asset Optimization & Storage Service]
    end

    subgraph Data Layer
        DB_Core[(PostgreSQL: Tenants, Users, Versions)]
        DB_Graph[(Neo4j: Metadata Graph Database)]
        Redis[(Redis: Real-time States & Queue)]
        S3[S3 / R2 Asset Bucket]
    end

    GW --> MS_Auth
    GW --> MS_Comp
    GW --> MS_Meta
    GW --> MS_Collab
    GW --> MS_AI
    GW --> MS_Assets

    MS_Auth --> DB_Core
    MS_Comp --> Redis
    MS_Meta --> DB_Graph
    MS_Collab --> Redis
    MS_AI --> DB_Graph
    MS_Assets --> S3

    MS_Collab -.->|WebSocket / CRDT| GW
```

### Microservice Descriptions

- **API Gateway (Envoy):** Handles JWT validation, rate limiting, request routing, and SSL termination.
- **Compiler API & Worker (Rust/Go):** Processes uploaded codebundles/AST files, builds localized representations of components, and checks formatting validity.
- **Metadata Graph Service (NestJS/Neo4j):** Resolves connections between React component files, state variables, database queries, and external APIs.
- **Real-Time Collaboration Engine (Go):** Uses Yjs (CRDTs) over WebSockets to synchronize multiple editors working in the same visual canvas.
- **AI Reasoning Service (Python/FastAPI):** Combines AST representations, runtime schemas, and layout measurements to write code changes via LLM.
- **Asset Optimization Service (NodeJS):** Stores, resizes, and serves static files (images, fonts, videos) via a global CDN.

---

## 3. Monorepo Structure & Packages

The project uses **Turborepo** to manage its TypeScript and Rust modules, guaranteeing sub-millisecond caching and code reuse between the compiler, CLI, and visual editor.

```
/
├── apps/
│   ├── studio/              # The Visual Studio Canvas React/Next.js SPA
│   ├── api-gateway/         # NestJS Gateway service
│   ├── documentation/       # Developer docs (Nextra/MDX)
│   └── compiler-service/    # Worker service for deep AST analysis
├── packages/
│   ├── compiler/            # Rust/WASM-based SWC plugin & Babel fallback
│   ├── sdk-runtime/         # Zero-config runtime visual injector (React/Next)
│   ├── metadata-extractor/  # Extractor running in build phases to map dependencies
│   ├── types/               # Shared TypeScript schemas
│   ├── ui-core/             # Shared Design System for Studio & overlays
│   └── cli/                 # `npx visualengine` command-line deployment tool
├── cargo.toml               # Cargo workspace file for compiler parts
├── turbo.json               # Turborepo task pipeline configuration
└── package.json             # Root monorepo configuration
```

### Dependency Graph

```mermaid
graph TD
    cli[cli] --> compiler[compiler]
    cli --> metadata-extractor[metadata-extractor]
    sdk-runtime[sdk-runtime] --> metadata-extractor
    studio[apps/studio] --> ui-core[ui-core]
    studio --> types[types]
    compiler-service[apps/compiler-service] --> compiler
```

---

## 4. Compiler Architecture

The compiler is the heart of the zero-config capability. Instead of requiring developers to manually write edit wrappers, the VisualEngine compiler hooks directly into the Next.js/React build engine via a **Rust-based SWC Plugin**.

```mermaid
graph TD
    subgraph Build Pipeline
        A[React Source File] --> B[SWC Lexer]
        B --> C[AST Generation]
        C --> D[SWC Custom Visitor]
        D -->|Inject data-ve-id| E[Instrumented AST]
        D -->|Extract Props & Imports| F[Metadata Extraction]
        E --> G[Code Generator]
        G --> H[Hydrated Web Bundle]
    end

    subgraph SWC Custom Visitor Operation
        I[Analyze JSXElement] --> J{Has tag name or JSXIdentifier?}
        J -->|Yes| K[Calculate Line, Col, File Hash]
        K --> L[Generate Unique Node ID `VE_HASH`]
        L --> M[Insert data-ve-id='VE_HASH' to attributes]
    end
```

### AST Transformation Specification

For every JSX tag, the compiler computes a deterministic node identifier:
$$\text{VE\_ID} = \text{SHA-256}(\text{FilePath} \mathbin{\Vert} \text{ComponentName} \mathbin{\Vert} \text{StartLine} \mathbin{\Vert} \text{StartColumn})$$

#### Before Compilation:

```tsx
export default function Hero({ title }: { title: string }) {
  return (
    <section className="bg-slate-900 p-8">
      <h1 className="text-4xl text-white">{title}</h1>
    </section>
  );
}
```

#### After Compilation:

```tsx
export default function Hero({ title }: { title: string }) {
  return (
    <section
      className="bg-slate-900 p-8"
      data-ve-id="src/components/Hero.tsx:Hero:3:5"
      data-ve-file="src/components/Hero.tsx"
    >
      <h1
        className="text-4xl text-white"
        data-ve-id="src/components/Hero.tsx:Hero:4:7"
        data-ve-file="src/components/Hero.tsx"
      >
        {title}
      </h1>
    </section>
  );
}
```

---

## 5. Runtime SDK Architecture

The Runtime SDK acts as a bidirectional bridge inside the visual workspace. It is automatically enabled in preview environments via edge middleware injection or via a zero-config wrapping of the Next.js `_app.tsx` / `layout.tsx`.

```mermaid
sequenceDiagram
    autonumber
    actor Creator as Content Editor
    participant Frame as Canvas Iframe (User App + SDK)
    participant Studio as Studio Parent Shell
    participant WS as Collaboration Socket

    Creator->>Studio: Selects Title Text Element
    Studio->>Frame: window.postMessage("HIGHLIGHT_NODE", { veId: "Hero:4:7" })
    Frame->>Frame: Resolve DOM Node & Draw Highlight Overlay
    Creator->>Studio: Double-clicks & changes text to "Build Fast"
    Studio->>Frame: window.postMessage("UPDATE_PROP", { veId: "Hero:4:7", prop: "children", value: "Build Fast" })
    Frame->>Frame: Intercept Context/State Provider & Trigger Re-render
    Frame->>WS: Push update (CRDT state mutation)
    WS-->>Studio: Broadcast changes to active collaborators
```

### DOM-to-Source Mapping Details

1. **Selection Resolver:** When hovering over the user's running app inside the Studio iframe, the SDK captures the target DOM element.
2. **Path Reconstruction:** The SDK reads `data-ve-id` and climbs the DOM hierarchy. If a child lacks a `data-ve-id`, it uses its parent's ID combined with a query path (e.g., `[data-ve-id="Hero:3:5"] > div:nth-child(2)`).
3. **Prop Interception (React DevTools Hook):** The SDK hooks into standard React DevTools hook (`__REACT_DEVTOOLS_GLOBAL_HOOK__`) to discover the fiber node matching the DOM target. This yields access to active state hooks, component props, and runtime variables, enabling **instant visual re-renders** without reloading the page.

---

## 6. Metadata Graph Architecture

The Metadata Graph maps how visual changes in the DOM connect to physical changes in files, variables, design tokens, databases, and third-party APIs.

```mermaid
erDiagram
    ReactComponent ||--o{ PropDefinition : defines
    ReactComponent ||--o{ DataFetchDependency : executes
    ReactComponent ||--|| PhysicalFile : resides_in
    DataFetchDependency }o--|| DatabaseSchema : queries
    DataFetchDependency }o--|| ApiEndpoint : calls
    PropDefinition ||--o{ DesignToken : constrained_by
```

### Graph Database Node Models (Neo4j Schema Example)

- `(:Component { name: "Hero", file: "src/components/Hero.tsx", lineStart: 1, lineEnd: 12 })`
- `(:Prop { name: "title", type: "string", required: true, fallback: "Default Hero" })`
- `(:DatabaseQuery { statement: "prisma.user.findMany()", schemaTable: "User" })`
- `(:DesignToken { category: "color", token: "colors.slate.900", value: "#0f172a" })`

_Edges represent relationships:_

- `(c:Component)-[:DEFINES]->(p:Prop)`
- `(c:Component)-[:DEPENDS_ON]->(q:DatabaseQuery)`
- `(p:Prop)-[:BINDS_TO]->(t:DesignToken)`

---

## 7. AI Architecture

The VisualEngine AI system implements a secure, self-correcting feedback loop for editing code. It does not blindly overwrite files; rather, it resolves user actions, reasons about AST changes, performs semantic patches, and verifies that the output compiles.

```mermaid
graph TD
    A[Visual Edit Request] --> B[Visual SDK Delta]
    B --> C[AI Orchestration Engine]
    C -->|Fetch Context| D[Metadata Graph Service]
    D -->|Get Component AST & Schemas| C
    C --> E[LLM Prompt Assembly]
    E --> F[LLM Inference (Claude / Gemini)]
    F --> G[Generate AST Patch (JSON)]
    G --> H[AST Transformation Engine]
    H -->|Apply Patch| I[Verify Compilation (In-Memory SWC)]
    I -->|Compilation Fails| J[Error Feedback Loop]
    J -->|Inject Errors to Prompt| E
    I -->|Compilation Success| K[Git PR / Edge Static Deployment]
```

### AI Pipeline Stages

1. **Semantic Selection:** When the user highlights a node and says "Move the button underneath the heading and make it primary", the AI Engine pulls the AST of that specific component, the types of the button component, and active tailwind config variables.
2. **Context Compilation:** Context is formatted into a compact representation including:
   - Component AST snippet.
   - Available React components from the design system.
   - Design tokens (colors, spacings, layout grids).
3. **In-Memory AST Sandbox:** The compiler verifies changes inside a sandboxed WASM runtime. If syntax errors or React validation issues occur (e.g., using a non-existent prop), the engine loops back to the LLM with the error logs for immediate correction.

---

## 8. Storage & Database Architecture

We decouple system transactions from heavy visual layouts. Dynamic data routes through high-performance databases, while page edits and compiled assets map through optimized caches.

```mermaid
graph LR
    subgraph Data Stores
        PG[(PostgreSQL)]
        N4J[(Neo4j)]
        R2[(S3/R2 Asset Storage)]
        KV[(Cloudflare KV)]
    end

    subgraph Use Cases
        PG -->|Tenant Config, Billing, Users, PR Logs| Client1[Core Services]
        N4J -->|AST Maps, Component Nodes, Dependency Graphs| Client2[Metadata Resolver]
        R2 -->|Optimized User Uploads, Images, SVGs| Client3[Asset Delivery]
        KV -->|JSON AST Edge-Overlays (Sub-10ms delivery)| Client4[Runtime Renderers]
    end
```

### Database Schema (PostgreSQL DDL)

```sql
-- Core Tenants
CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL,
    api_key VARCHAR(255) UNIQUE NOT NULL, -- License API check key
    plan_status VARCHAR(50) NOT NULL DEFAULT 'ACTIVE', -- ACTIVE, EXPIRED, SUSPENDED
    plan_expires_at TIMESTAMP WITH TIME ZONE, -- Expiration gate timestamp
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Projects linked to VCS
CREATE TABLE projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    repo_url VARCHAR(255) NOT NULL,
    default_branch VARCHAR(100) DEFAULT 'main',
    metadata_graph_version INT DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Virtual Canvas Deployments (Live visual overrides)
CREATE TABLE visual_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    branch_name VARCHAR(100) NOT NULL,
    ve_id VARCHAR(255) NOT NULL, -- Target Component AST Id
    override_payload JSONB NOT NULL, -- Prop/style overrides
    active BOOLEAN DEFAULT TRUE,
    created_by UUID,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Audit log for SOC-2 Compliance
CREATE TABLE visual_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    actor_email VARCHAR(255) NOT NULL,
    action_type VARCHAR(100) NOT NULL, -- e.g., 'PROP_UPDATE', 'COMPONENT_MOVE'
    file_modified VARCHAR(512),
    git_pr_url VARCHAR(512),
    raw_delta JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
```

---

## 9. Event System

VisualEngine handles high-throughput interaction data using a decoupled event bus (Apache Kafka or AWS EventBridge) ensuring low-latency workspace syncing.

```mermaid
sequenceDiagram
    participant User as Collaborator Client
    participant API as Collab Service (Go)
    participant Redis as Redis Pub/Sub
    participant Bus as Event Bus (Kafka)
    participant DB as Postgres Writer

    User->>API: Send Cursor Position / Change Delta
    API->>Redis: Publish (Channel: Project_ID)
    Redis-->>User: Broadcast to other active clients (sub-20ms)
    API->>Bus: Queue Event (Event: "CANVAS_MUTATED")
    Bus->>DB: Process audit logs and override tables in batches
```

### Event Payload Schema

```json
{
  "eventId": "evt_01j7p8z5c6m94z1w2y3x4v5u6t",
  "projectId": "proj_8829f7ac-30cd-4b13-a442-990a8813bcfe",
  "actor": {
    "userId": "user_4a2c918b",
    "email": "sarah@design.io"
  },
  "eventType": "COMPONENT_PROP_MUTATION",
  "timestamp": "2026-06-25T15:15:00Z",
  "payload": {
    "targetVeId": "src/components/Hero.tsx:Hero:4:7",
    "propName": "title",
    "oldValue": "Old Title",
    "newValue": "Next-Gen AI Website Builder",
    "resolutionMode": "EDGE_OVERLAY"
  }
}
```

---

## 10. Plugin System

To allow enterprise extensibility, developers can inject middleware hooks into both compilation processes and data serialization queries.

### Plugin Types & Hooks

```mermaid
graph LR
    subgraph Compiler Plugins
        A[ast-transform-in] -->|Inject Custom Attributes| B[Compiler Engine]
        B -->|Export Custom AST JSON| C[ast-transform-out]
    end

    subgraph Data Resolvers
        D[query-intercept] -->|Pre-fetch Schema resolution| E[Metadata Engine]
        E -->|Post-process visual bindings| F[data-hydrator]
    end
```

### Plugin Interfaces Example (TypeScript Definitions)

```typescript
export interface VisualEngineCompilerPlugin {
  name: string;
  onASTVisit?(node: JSXElement, context: VisitorContext): JSXElement | void;
  onSchemaExport?(schema: ComponentMetadataGraph): Promise<ComponentMetadataGraph>;
}

export interface VisualEngineDataResolverPlugin {
  name: string;
  // Intercept data requests before they hit the editor interface to format third-party integrations
  resolveBindings?(rawQuery: string, sourceComponent: string): Promise<ResolvedBindingType>;
}
```

---

## 11. API Design

We publish standardized gRPC interfaces for microservice-to-microservice communication, and REST/GraphQL APIs for browser/CLI operations.

### Developer API Specs

#### 1. Push Metadata Graph (Used by compiler CI task)

- **Endpoint:** `POST /api/v1/projects/:projectId/metadata`
- **Headers:** `Authorization: Bearer <cli-token>`
- **Payload:**

```json
{
  "version": "1.0.4",
  "commitHash": "9af8c21b33230a104",
  "components": [
    {
      "veId": "src/components/Button.tsx:Button:1:1",
      "name": "Button",
      "filePath": "src/components/Button.tsx",
      "props": {
        "variant": { "type": "union", "values": ["primary", "secondary"], "required": false },
        "label": { "type": "string", "required": true }
      }
    }
  ]
}
```

- **Response:** `202 Accepted`

#### 2. Get DOM Override Layers (Used by Edge Middleware/Runtime SDK)

- **Endpoint:** `GET /api/v1/projects/:projectId/overrides?branch=main`
- **Headers:** `X-VE-Project-Secret: <secret-token>`
- **Response:**

```json
{
  "overrides": {
    "src/components/Hero.tsx:Hero:4:7": {
      "props": {
        "title": "Welcome to the Future of Code"
      },
      "style": {
        "color": "rgb(99, 102, 241)"
      }
    }
  }
}
```

---

## 12. Deployment Architecture

VisualEngine leverages global edge computing networks (such as Vercel Edge Middleware or Cloudflare Workers) to serve visual overrides in under 15ms.

```mermaid
graph TD
    subgraph Client Request
        User[End User Browser]
    end

    subgraph Edge CDN Layer
        Worker[Cloudflare Workers / Next.js Edge Middleware]
        StaticCDN[S3/R2 Static Assets CDN]
    end

    subgraph Core Platform
        EdgeDB[(Cloudflare KV / Redis Global Cache)]
        CoreApp[Main Application Cluster]
    end

    User -->|1. Get /page| Worker
    Worker -->|2. Check for Overrides| EdgeDB
    EdgeDB -->|3. Overrides JSON| Worker
    Worker -->|4. Pull original HTML from Origin| CoreApp
    Worker -->|5. Merge Overrides & HTML| Worker
    Worker -->|6. Return Hydrated HTML| User
```

### Static vs Dynamic Overrides

1. **Dynamic Dev/Preview Mode:** Mutations are dynamically fetched by the SDK in real-time from Cloudflare KV.
2. **Production Mode (Static Sync):** During production deployments, the edge middleware does not query databases. Instead, when a user publishes edits from the Studio, **VisualEngine automatically triggers a new Git Commit / Pull Request** back into the developer's source repository, executing the standard build pipeline (Jamstack) for optimal load times.

---

## 13. Security & Sandboxing

A primary risk in direct visual-to-code architectures is third-party code injection, malicious UI modifications, or compromised repositories.

### Security Framework

```mermaid
graph TD
    subgraph Iframe Sandboxing
        A[Iframe Editor Shell] -->|Strict postMessage Channel Verification| B[User App Runtime]
        B -->|Limited Origin Execution| C[Browser DOM]
    end

    subgraph AST Injection Protection
        D[User AST patch Request] --> E[AST Syntax Scanner]
        E -->|Regex & Node White-list checks| F{Safe Nodes only?}
        F -->|No: Malicious Script node block| G[Reject request / Alert Admin]
        F -->|Yes| H[Apply to Codebase]
    end
```

### Key Security Policies

1. **Source Code Protections:** Studio uses a secure token system linking GitHub/GitLab apps with isolated permissions. We only have access to write specifically parsed file extensions (`.tsx`, `.jsx`, `.css`).
2. **Iframe Isolation:** The parent canvas blocks frame breakout via CSP (`Content-Security-Policy`). Communication uses trusted postMessage channels checking `event.origin` patterns rigorously.
3. **Database Access Isolation:** The SDK running on client apps cannot access database credentials directly. Any queries mapping to dynamic components route through backend proxy endpoints managed with JWT token authentication.

---

## 14. Scaling & Performance Strategy

VisualEngine scales horizontally to handle hundreds of millions of monthly pageviews across client websites, keeping latency low.

### Scalability Best Practices

- **Edge Caching:** Resolve overlay structures in Redis/Cloudflare KV geographically. Compute visual overrides within edge handlers, eliminating origin database hits.
- **Batch Compilation:** Split code transformations during git push webhooks into Serverless worker queues (AWS Lambda or GCP Cloud Run), isolating processor-intensive AST parsing.
- **Real-time Delta Compression:** Instead of passing complete AST JSON payloads over WebSocket channels, serialize edits using binary protobuf specifications and Yjs delta models, decreasing network payload sizes by up to 90%.
- **Prisma Engine Acceleration:** Use database proxy layers (e.g., Prisma Accelerate or Supabase Connection Poolers) to support spikes in data-hydration requests from visual dynamic widgets.
