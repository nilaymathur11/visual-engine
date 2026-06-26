# Walkthrough - Database Bindings, Sensitivity, and Guardrails (Phase 1, Step 3)

We have completed **Phase 1 — Compiler / Step 3: Implement DB Bindings, Sensitivity, and Guardrails**. The platform's ingestion pipeline now maps database flow bindings and marks elements with editing permissions. Additionally, a shared validation engine blocks runtime updates to locked/sensitive fields or paths.

---

## 1. Ontology Extension (`@visualengine/graph-core`)

Updated Zod types and coordinator registries:

- [types.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/graph-core/src/types.ts): Added the `BINDS_TO` relationship type to `RelationshipTypeSchema` to connect visual elements to live database fields.

---

## 2. In-Memory Data Flow Scanners (`@visualengine/provider-react`)

Upgraded the React AST scanner to extract data bindings and sensitivity rules:

- [provider.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/provider-react/src/provider.ts):
  - **Prisma Declarations**: Scans variables initialized from Prisma query calls (e.g. `prisma.user.findUnique`) and maps the table associations.
  - **Dynamic DB Bindings**: Detects expression bindings (e.g. `{user.IsPremium}`) on JSX attributes and links them to target database tables/columns via `BINDS_TO` edges.
  - **Explicit Comment Bindings**: Scans sibling JSX comments for explicit binds (e.g., `{/* @ve-bind User.IsPremium */}`) and maps database column nodes.
  - **Annotation-based Guardrails**: Identifies component or element-level comments containing `@ve-sensitive` or `@ve-lock` to set `isSensitive: true` and `isLocked: true`.
  - **Auto-detected Sensitivity**: Flags password/secret/token attributes and tags them automatically as sensitive.

---

## 3. Shared Security Gate (`@visualengine/shared`)

Created the core validation logic for visual mutations:

- [guardrails.ts](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/packages/shared/src/guardrails.ts): Implements `VisualEngineGuardrails.validateMutation()`. It evaluates user permission context against the AKG structure, blocking visual changes if:
  1. The user's role is not authorized (`admin` or `owner`).
  2. The target element or parent Component is marked `isSensitive` or `isLocked`.
  3. The element maps to a sensitive/locked database column (e.g., `passwordHash`).
  4. The file path targets blocked system directories (e.g., `/auth`, `/admin`).

---

## 4. Verification & Testing Outputs

### Passing Unit Tests

All tests compile, format, and execute successfully (8 total tests):

```bash
$ pnpm test
• turbo 2.10.0

   • Next.js Routing Scanner Tests
     ✓ packages/provider-nextjs/src/provider.test.ts (2 tests) - 11ms passed

   • React AST / DB-Bindings / Guardrails Tests
     ✓ packages/provider-react/src/provider.test.ts (6 tests) - 75ms passed

 Tasks:    7 successful, 7 total
```

Tested Scenarios:

1. **Comment Annotations**: Verified `@ve-sensitive` and `@ve-lock` apply sensitivity/lock properties to compiled components.
2. **Database Data Bindings**: Checked that Prisma definitions and explicit comments create `DatabaseColumn` nodes and correct `BINDS_TO` edges.
3. **Sensitive Names**: Confirmed password elements are auto-detected and marked sensitive.
4. **Guardrail Logic**: Verified that `VisualEngineGuardrails` blocks non-admin updates, sensitive component modifications, blacklisted folders, and sensitive database columns.
