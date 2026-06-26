# VisualEngine AI Agent Architecture Specification

This document details the architectural design for the **AI Reasoning & Code Generation Engine** (`packages/ai`). Unlike general-purpose AI coding assistants that search codebases blindly, VisualEngine's AI operates inside a **visually bounded context window** using metadata resolved from the active workspace.

---

## 1. The Bounded Context Loop

Because the **Metadata Graph** contains comprehensive data flow maps, the AI receives a structured context payload directly targeting the selected visual element. This eliminates search latency and limits code modification risks.

```mermaid
graph TD
    A[Visual Prompt: 'Make heading red & shift CTA below it'] --> B[Resolve Selected data-ve-id]
    B --> C[Query Metadata Graph]
    C --> D[Assemble Bounded Context Frame]

    subgraph Context Frame Payload
        D1[Component AST Snippet]
        D2[Props & TypeScript Interfaces]
        D3[Design Tokens / CSS Schema]
        D4[Storage Provider Schema]
        D5[Permissions & Safety Rules]
    end

    D --> E[Prompt Constructor]
    E --> F[LLM Inference Engine]
    F -->|Output AST Mutator JSON| G[WASM Compilation Sandbox]

    G -->|Syntax Error / Type Check Fail| H[Re-inject Errors to Prompt]
    H --> E

    G -->|Success| I[Visual Diff Preview / Branch PR]
```

---

## 2. Context Retrieval & Prompt Construction

The Prompt Constructor merges user styling requests with structural component schemas into a structured prompt context.

### Context Frame JSON Payload Structure

```json
{
  "nodeId": "src/components/Hero.tsx:HeroSection:h1_2",
  "sourceCode": {
    "filePath": "src/components/Hero.tsx",
    "lineRange": "12:18",
    "snippet": "<h1 className=\"text-3xl font-bold text-slate-900\">\n  {title}\n</h1>"
  },
  "context": {
    "parentComponent": "HeroSection",
    "exposedProps": {
      "title": { "type": "string" },
      "theme": { "type": "light | dark" }
    },
    "tokens": {
      "colors": ["red-500", "slate-900", "indigo-600"],
      "spacing": ["mt-2", "mt-4", "p-4"]
    }
  },
  "storage": {
    "providerType": "Translation",
    "locator": "home.hero.title",
    "currentValue": "Welcome to our portal"
  },
  "rules": {
    "accessibilityConstraints": "Must retain minimum contrast ratio of 4.5:1",
    "permissions": { "write": true }
  }
}
```

### System Instructions

The system prompt restricts LLM code generations, enforcing:

1. **No Code Re-writing**: The LLM must not output the entire file, only the mutated AST branches.
2. **Design Token Integrity**: Custom styles must align with available design token schemas.
3. **Storage Boundary Enforcement**: Direct database-bound values must be updated via the Storage Provider, rather than replacing expression values with static strings inside the JSX tree.

---

## 3. Sandboxed AST Mutators & Validation

To ensure compilation safety, code changes route through a sandboxed validation process.

```mermaid
flowchart TD
    A[LLM Response: Code Delta] --> B[Parse AST Mutator JSON]
    B --> C[Apply changes in-memory via SWC WASM]
    C --> D{Does it Compile?}

    D -->|No: TS error or Syntax error| E[Capture Error Messages]
    E -->|Loopback| F[Refine Prompt with Error Logs]
    F --> A

    D -->|Yes| G[Run Static Analyzers]
    G --> H{Accessibility Check Passes?}

    H -->|No| F
    H -->|Yes| I[Generate Target Code Diff]
```

### AST Mutator Schema

The LLM outputs transformations in a structured format:

```json
{
  "transactionId": "tx_99201",
  "actions": [
    {
      "action": "UPDATE_ATTRIBUTES",
      "targetVeId": "src/components/Hero.tsx:HeroSection:h1_2",
      "attributes": {
        "className": "text-3xl font-bold text-red-500"
      }
    },
    {
      "action": "MOVE_NODE",
      "targetVeId": "src/components/Hero.tsx:HeroSection:button_1",
      "newParentVeId": "src/components/Hero.tsx:HeroSection:div_3",
      "insertIndex": 2
    }
  ]
}
```

---

## 4. Diffs, PR Pipelines & Rollbacks

Once changes compile successfully in the WASM sandbox, the engine structures deployments and version control integrations.

### 1. Diff Generation

- Generates standard Unified Diff formats (`.diff` / `.patch`).
- Integrates visual side-by-side previews, rendering original vs modified components simultaneously.

### 2. Git & Pull Request (PR) Generator

- The workspace agent pushes the verified code changes to a new branch: `ve-edit/patch-{uuid}`.
- Creates a Pull Request using the GitHub/GitLab Integration API:
  - **PR Title**: `Visual Edit: Layout adjustment on HeroSection`
  - **PR Body**: Detailed changelog specifying modified properties, design token updates, and accessibility scoring.
  - **Auto-Assignee**: Assigns the developer who owns the modified files (derived from `git blame`).

### 3. Deployment Previews

- Triggers incremental edge deployment builds (Vercel Preview URL or Cloudflare Page Preview).
- The Preview URL is pushed to the Studio review panel. Editors and developers can preview changes in a live environment before merging PRs into production branches.

### 4. Rollback Pipelines

- **One-Click Revert**: If changes fail, the engine triggers visual rollbacks:
  - **Production Overlay rollback**: Immediately updates Edge KV values to hide changes in-production.
  - **Source repository rollback**: Executes standard git reverts (`git revert <commit_hash>`) on deployment branches.
