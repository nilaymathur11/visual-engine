# VisualEngine: The Application Knowledge Graph Platform

## Core Platform Architecture & System Specification

This document details the refactored architecture of **VisualEngine**, transforming it from a visual website editor into an **Application Knowledge Graph Platform**. The codebase is treated as an active semantic database. All subsystems (Visual Editor, AI Software Engineer, Localization, Security, Accessibility) act as consumers of a queryable, real-time graph mapping the entire lifecycle of the application.

---

## 1. Platform High-Level Architecture

The platform decouples code analysis (ingested by pluggable **Knowledge Providers**) from application experiences (served to **Graph Consumers**). The central source of truth is the queryable **Application Knowledge Graph (AKG)**.

```mermaid
graph TD
    subgraph Build & Code ingestion (Knowledge Providers)
        A[Git Repository] --> B[NextJS Provider]
        A --> C[Tailwind Provider]
        A --> D[Prisma Provider]
        A --> E[TypeScript Provider]
    end

    subgraph Orchestration
        B & C & D & E --> F[Graph Compiler Engine]
    end

    subgraph Platform Database (The Core)
        F -->|Incremental Sync| G[(Application Knowledge Graph)]
    end

    subgraph Application Ecosystem (Graph Consumers)
        G -->|Subscription / Webhook / Query| H[Visual Editor Studio]
        G -->|Subgraph Context Frame| I[AI Coding Agent]
        G -->|Audit Log Tracing| J[SOC-2 Security Scanner]
        G -->|Visual Changes Edge Overlay| K[Edge Deployment Middleware]
        G -->|Dynamic Translation Sync| L[Localization Platform]
    end

    classDef provider fill:#10B981,stroke:#047857,stroke-width:2px,color:#fff;
    classDef core fill:#4F46E5,stroke:#3730A3,stroke-width:2px,color:#fff;
    classDef consumer fill:#06B6D4,stroke:#0891B2,stroke-width:2px,color:#fff;
    class B,C,D,E provider;
    class G core;
    class H,I,J,K,L consumer;
```

---

## 2. Graph Schema Design (The System Ontology)

The AKG stores every element of a project, from organizational governance down to AST byte positions and design variables.

```mermaid
erDiagram
    Repository ||--|{ Package : contains
    Package ||--|{ Route : defines
    Route ||--o| Page : renders
    Page ||--o{ Component : instantiates
    Component ||--o{ JSXNode : contains
    JSXNode ||--|| RenderedDOMNode : matches
    JSXNode ||--o{ DynamicExpression : evaluates
    DynamicExpression }o--|| APIEndpoint : queries
    DynamicExpression }o--|| DatabaseTable : updates
    DatabaseTable ||--|{ DatabaseColumn : defines
    Component }o--|| DesignToken : styled_by
    Component }o--|| Owner : assigned_to
    Component }o--|| Permission : guarded_by
```

### Node Schema Definitions

#### 1. `Repository`

- **Properties**: `id: UUID`, `url: String`, `gitProvider: Enum`, `branch: String`, `headCommit: String`

#### 2. `Package`

- **Properties**: `id: String`, `name: String`, `version: String`, `packageJsonPath: String`

#### 3. `Route`

- **Properties**: `id: String`, `pathPattern: String`, `routeType: Enum(AppRouter, PageRouter, API)`

#### 4. `Page` & `Layout`

- **Properties**: `id: String`, `filePath: String`, `isLayout: Boolean`, `serverSideRendered: Boolean`

#### 5. `Component`

- **Properties**: `id: String`, `name: String`, `filePath: String`, `renderMode: Enum(ServerComponent, ClientComponent)`, `typeSignature: TSDeclaration`

#### 6. `JSXNode` & `RenderedDOMNode`

- **Properties**: `veId: String`, `tagName: String`, `lineStart: Int`, `lineEnd: Int`, `byteSpan: String`

#### 7. `DynamicExpression`

- **Properties**: `codeExpression: String`, `inferredType: String`, `evaluationContext: Enum(HookState, PropParam)`

#### 8. `APIEndpoint` & `DatabaseTable/Column`

- **Properties**: `endpointUrl: String`, `method: String`, `dbTable: String`, `dbColumn: String`, `ormProvider: String`

#### 9. `DesignToken`

- **Properties**: `tokenName: String`, `tokenValue: String`, `tokenCategory: Enum(Color, Spacing, Font)`

#### 10. `Owner` & `Permission`

- **Properties**: `email: String`, `department: String`, `allowedRoles: String[]`, `isLocked: Boolean`

#### 11. `FeatureFlag`

- **Properties**: `flagKey: String`, `provider: String`, `defaultValue: Boolean`

---

## 3. Knowledge Provider Architecture

A **Knowledge Provider** is a decoupled module running during local compilation or CI, scanning directories to register nodes and edges.

### Programmatic Provider Interface (`packages/graph-core`)

```typescript
export interface GraphCompilerContext {
  projectId: string;
  commitHash: string;
  pnpmWorkspaceRoot: string;
}

export interface GraphNodeDefinition {
  type: string;
  id: string;
  properties: Record<string, any>;
}

export interface GraphEdgeDefinition {
  fromNodeId: string;
  toNodeId: string;
  relationType: string;
  properties?: Record<string, any>;
}

export interface KnowledgeContribution {
  nodes: GraphNodeDefinition[];
  edges: GraphEdgeDefinition[];
}

export interface KnowledgeProvider {
  name: string;
  version: string;

  // Scans file structure and contributes nodes/edges to the compiler core
  execute(
    context: GraphCompilerContext,
    onProgress: (msg: string) => void
  ): Promise<KnowledgeContribution>;
}
```

### Next.js Route Provider Example (Programmatic Sketch)

```typescript
export class NextJsRouteProvider implements KnowledgeProvider {
  name = "nextjs-route-provider";
  version = "1.0.0";

  async execute(context: GraphCompilerContext): Promise<KnowledgeContribution> {
    const contribution: KnowledgeContribution = { nodes: [], edges: [] };

    // 1. Scan filesystem directories to locate app router directories (e.g. page.tsx)
    const appDir = path.join(context.pnpmWorkspaceRoot, "app");
    const routeDirs = await glob("**/page.tsx", { cwd: appDir });

    for (const file of routeDirs) {
      const routePath = "/" + file.replace(/\/page\.tsx$/, "").replace(/\(.*\)\/?/g, "");
      const pageNodeId = `node:page:${file}`;

      contribution.nodes.push({
        type: "Page",
        id: pageNodeId,
        properties: { filePath: file, pathPattern: routePath, routeType: "AppRouter" }
      });

      // 2. Link Page to the root Repository node
      contribution.edges.push({
        fromNodeId: `node:repository:${context.projectId}`,
        toNodeId: pageNodeId,
        relationType: "DECLARES_ROUTE"
      });
    }

    return contribution;
  }
}
```

---

## 4. Graph Query Engine (VEQL - VisualEngine Query Language)

To resolve connections rapidly, the platform implements a standardized Language-Server-like query pipeline called **VEQL** (translating underneath to Cypher/GraphQL schemas).

### Graph Query API Specs

#### 1. Resolve Component Dependencies (Impact Analysis)

- **Endpoint**: `POST /api/v1/graph/query`
- **VEQL Syntax**: `FIND nodes OF TYPE Component DEPENDED_ON_BY Component WHERE name = 'Button'`
- **Cypher equivalent**:

```cypher
MATCH (target:Component {name: "Button"})<-[:DEPENDS_ON*1..]-(dependent:Component)
RETURN dependent.name, dependent.filePath
```

#### 2. DOM-to-Database Traversal (Used by Visual Editor & AI)

- **Endpoint**: `POST /api/v1/graph/query`
- **VEQL Syntax**: `FIND DatabaseColumn LINKED_TO UINode WHERE id = 'src/app/page.tsx:HeroSection:h1_2'`
- **Cypher equivalent**:

```cypher
MATCH (u:UINode {id: "src/app/page.tsx:HeroSection:h1_2"})
      -[:INSTANTIATES]->(:Component)
      -[:EVALUATES]->(:DynamicExpression)
      -[:QUERIES]->(col:DatabaseColumn)
RETURN col.dbTable, col.dbColumn, col.ormProvider
```

---

## 5. Bounded AI Agent Interaction (No Blind Repos Scan)

VisualEngine AI Agents do not scan full directories. Instead, when an editor asks to modify a visual card, the agent requests a **Subgraph Context Frame** centered around the target element.

```mermaid
sequenceDiagram
    participant Agent as AI Coding Agent
    participant Graph as Knowledge Graph Query API
    participant WS as Workspace File System

    Agent->>Graph: Query Subgraph for Target Node "HeroSection:h1_2"
    Graph-->>Agent: Return Subgraph Frame (Component AST, Prop interfaces, Design tokens, dbTable)
    Agent->>Agent: Check Permissions node: User allowed to modify? (Yes)
    Agent->>Agent: Generate Code patch instructions matching Design Tokens
    Agent->>WS: Apply AST mutation to target file path
```

### Context Frame Composition

By fetching the subgraph directly, the AI context contains only the relevant components, design tokens, database models, and types, reducing LLM token consumption by 90% and resolving hallucination risks.

---

## 6. Monorepo Workspace Refactoring

To support the Application Knowledge Graph Platform, our Monorepo packages are refactored:

```
/
├── apps/
│   ├── graph-server/           # Neo4j Graph DB orchestration & VEQL compiler service
│   ├── studio-editor/          # Client Visual Editor dashboard (Product #1)
│   └── compiler-cli/           # CLI tool linking providers and compiling graphs
│
└── packages/
    ├── graph-core/             # Core TypeScript node interfaces & provider registries
    ├── graph-client/           # SDK Client for querying the platform
    ├── provider-react/         # Component and JSX AST Knowledge Provider
    ├── provider-nextjs/        # Page routes, layouts, and RSC boundaries Provider
    ├── provider-tailwind/      # CSS Variables and Tailwind class bindings Provider
    ├── provider-prisma/        # Database mappings, columns, and model relations Provider
    ├── provider-git/           # Git blames, ownership structures, commits history Provider
    ├── provider-analytics/     # PostHog/Segment tracking integrations Provider
    ├── consumer-sdk/           # Standard hook interface for third-party graph plugins
    └── shared/                 # Common schemas, types, and validations
```

---

## 7. Versioning & Distributed Synchronization

### Git-like Graph Versioning

- Graph entries are versioned using transaction branches mirroring developer git repositories:
  `ve:graph:proj_{projectId}:branch_{branchName}`
- When a developer pushes a git commit, the compilation CI runs providers and pushes a **Graph Mutation Delta** (`commitGraphTransaction`).
- If a visual editor modifies values, it creates a **Virtual Graph Commit** storing style overrides inside Cloudflare KV. When approved, this virtual commit executes an automated Git Pull Request, bringing code back in sync.

### Subscriptions & Webhook Triggers

External plugins subscribe to change streams via WebSockets or Webhook payloads:

- **Trigger**: `node.dbTable = 'users'` modification.
- **Result**: Emits `GRAPH_CHANGED` event payload to synchronization services, enabling instant hot-reloads of analytics pipelines or documentation.
