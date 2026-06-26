# VisualEngine Storage Provider Architecture Specification

This document details the architecture for the **Storage Provider Engine**. Built similarly to **Prisma Database Connectors/Adapters**, this system defines a unified interface for reading, updating, validating, previewing, rolling back, and auditing visual changes across arbitrary backends (filesystems, databases, headless CMS platforms, and APIs).

---

## 1. Core Adapter Architecture

VisualEngine abstracts storage interactions behind a strongly typed, pluggable **Storage Adapter Interface**. Developers configure their active adapter in `visualengine.config.ts`.

```mermaid
graph TD
    A[Visual Studio / SDK Client] -->|Visual Mutations| B[Storage Orchestration Engine]
    B -->|Resolve Active Adapter| C{Storage Adapter Manager}

    C -->|React Source Adapter| D[File System: AST Transform]
    C -->|Prisma / Supabase Adapter| E[Database Table Mutation]
    C -->|CMS Contentful/Sanity Adapter| F[Headless CMS API]
    C -->|I18n Translation Adapter| G[JSON / YAML Files]
    C -->|Custom Developer Adapter| H[Developer Proxy / Custom Code]

    D & E & F & G & H -->|Expose Standard Contract| I[Read / Update / Rollback / Validate / Preview / History]
```

---

## 2. Core Storage Adapter Interface (TypeScript Contract)

Every adapter—whether core or custom—must implement the `StorageAdapter` interface.

```typescript
export interface StorageAdapterContext {
  projectId: string;
  branchName: string;
  userId?: string;
  environment: "development" | "preview" | "production";
}

export interface ReadParams {
  veId: string;
  locator: string; // File path, table name, or CMS content type
}

export interface UpdateParams<T = any> {
  veId: string;
  locator: string;
  value: T;
}

export interface HistoryEntry {
  versionId: string;
  timestamp: number;
  actorId: string;
  delta: any;
  rollbackPayload: any;
}

export interface ValidationResult {
  isValid: boolean;
  errors?: Array<{
    field: string;
    message: string;
    code: string;
  }>;
}

export interface StorageAdapter<TConfig = any> {
  name: string;
  initialize(config: TConfig): Promise<void>;

  // Exposes Core Hooks
  read(params: ReadParams, context: StorageAdapterContext): Promise<any>;

  update(params: UpdateParams, context: StorageAdapterContext): Promise<any>;

  rollback(versionId: string, context: StorageAdapterContext): Promise<void>;

  validate(params: UpdateParams, context: StorageAdapterContext): Promise<ValidationResult>;

  preview(params: UpdateParams, context: StorageAdapterContext): Promise<any>;

  history(veId: string, context: StorageAdapterContext): Promise<HistoryEntry[]>;
}
```

---

## 3. Detailed Provider Specifications

### 1. React Source Provider

- **Target**: Local TSX/JSX file nodes.
- **Mechanism**: Leverages the AST transformer compiler package to parse target code, locate the matching `data-ve-id`, and mutate the node tree.
- **Rollback**: Leverages Git (performs `git checkout -- <filepath>` or restores AST backups).

### 2. Prisma / Supabase Provider

- **Target**: Relational databases (PostgreSQL, SQLite, MySQL) mapped via Prisma schemas.
- **Mechanism**: Operates by mapping component variables to database schemas. It executes dynamic SQL updates using parameterized queries:
  `prisma[tableName].update({ where: { id: recordId }, data: { [columnName]: value } })`
- **Validate**: Validates input shapes against the database column constraints and Prisma schema validation types.

### 3. REST & GraphQL API Provider

- **Target**: External backend API systems.
- **Mechanism**: Translates visual updates into REST requests (`PATCH /api/v1/resource/:id`) or GraphQL mutations (`mutation { updateResource(id: $id, input: $input) }`) using pre-configured endpoints and request headers.

### 4. Markdown & MDX Provider

- **Target**: Static content files (`.md`, `.mdx`).
- **Mechanism**:
  - For frontmatter variables, parses YAML headers using Gray-Matter and saves modified key-value pairs.
  - For content body components, parses MDX trees using Unified/Remark to change content structures.

### 5. Translation Files Provider (JSON & YAML)

- **Target**: Multi-language key-value bundles (e.g. `locales/en/common.json`, `locales/es/common.yaml`).
- **Mechanism**: Reads target translation dictionaries, mutates nested key structures (`home.hero.title = value`), and writes back to disk while keeping original file layouts.

### 6. Headless CMS Providers (Contentful & Sanity)

- **Target**: Visual entities in cloud CMS schemas.
- **Mechanism**: Connects to the CMS management API using client API tokens, checks out drafts, publishes revisions, and fetches updated layouts.

---

## 4. Custom Storage Adapter Registration

Developers register custom database adapters or corporate headless CMS platforms directly in their local system config:

### Example Configuration: `visualengine.config.ts`

```typescript
import { defineConfig } from "@visualengine/sdk";
import { PrismaStorageAdapter } from "@visualengine/storage-prisma";
import { db } from "./src/lib/db";

// Example of a custom corporate CMS adapter
class CustomCMSAdapter implements StorageAdapter {
  name = "corporate-custom-cms";

  async initialize() {
    // Authenticate with internal APIs
  }

  async read(params: ReadParams) {
    return fetch(`https://cms.internal.net/api/v1/content/${params.veId}`).then((r) => r.json());
  }

  async update(params: UpdateParams) {
    return fetch(`https://cms.internal.net/api/v1/content/${params.veId}`, {
      method: "PATCH",
      body: JSON.stringify({ field: params.locator, value: params.value }),
      headers: { "Content-Type": "application/json" }
    });
  }

  async validate(params: UpdateParams) {
    const isOk = params.value.length > 0;
    return {
      isValid: isOk,
      errors: isOk ? [] : [{ field: "content", message: "Value cannot be empty", code: "EMPTY" }]
    };
  }

  async rollback(versionId: string) {
    // Execute custom rollback endpoint
  }

  async preview(params: UpdateParams) {
    // Generate transient state overlay
    return { ...params.value, isPreview: true };
  }

  async history(veId: string) {
    return []; // Return custom audit trail
  }
}

export default defineConfig({
  projectId: "proj_corp_marketing",
  // Configure fallback adapters per file/schema type
  adapters: [new PrismaStorageAdapter({ prismaClient: db }), new CustomCMSAdapter()]
});
```

---

## 5. Preview Sandboxes & Safe Validations

VisualEngine prevents visual editors from breaking running websites:

```mermaid
flowchart TD
    A[Visual Edit Request] --> B[Validate Schema Inputs]
    B -->|Validation Fails| C[Return Error to UI Panel]
    B -->|Validation Passes| D[Execute Dry-Run Preview]

    D --> E[Is Preview Render Valid?]
    E -->|No: UI Breaks/Renders Null| F[Report Runtime Error, halt]
    E -->|Yes: Render Success| G[Allow editor to Commit Change]
```

1. **Schema Check**: Input is validated against TS interfaces or database properties. For example, if a field expects a `number` and the editor enters a `string`, the validation phase throws a validation error before mutating database rows.
2. **Dynamic Preview Run**: The changes are generated as a transient state payload (`preview()`) sent via WebSocket. The Runtime SDK renders the component with this transient payload in memory.
3. **Crash Prevention**: If the preview render throws an unhandled error inside React (e.g. invalid map indices, missing object keys), the SDK intercepts the render failure via React Error Boundary overlays and halts the update.
