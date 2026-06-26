# VisualEngine Automatic Source Detection Specification

This document details the architectural design for the **Automatic Source Detection Engine** within `@visualengine/compiler`. The engine implements static data-flow analysis to trace runtime JSX elements, variables, and props back to their underlying storage engines (Files, Databases, REST/GraphQL APIs, CMS frameworks, Environment Variables, or Translation keys) without requiring developer tags.

---

## 1. Lineage Traversal Pipeline

Automatic Source Detection uses a **Def-Use Chain Analysis** algorithm (similar to optimizing compiler passes in LLVM or the TypeScript compiler type-checker) to track variable assignments from the rendering node back to its source declaration.

```mermaid
graph TD
    A[JSX Expression Node] --> B[Parse Expression Identifiers]
    B --> C[Traverse AST Scopes Upwards]
    C --> D{Where is the Identifier declared?}

    D -->|Local Variable| E[Analyze Value Assignment Expression]
    D -->|Function Prop| F[Climb AST to Component Call-Site]
    D -->|External Module Import| G[Analyze Import Statement Package Name]

    E --> H[Match Signature Rules Engine]
    F --> C
    G --> H

    H -->|Match process.env| I[Environment Variables]
    H -->|Match useTranslation/t| J[Translation Files]
    H -->|Match prisma/supabase| K[Database]
    H -->|Match fetch/axios/useQuery| L[REST / GraphQL APIs]
    H -->|Match contentful/sanity| M[Headless CMS]
    H -->|Match static literal string| N[React Source]
```

---

## 2. AST Scoped Variable Scanners & Classification Rules

The compiler evaluates the variable declaration node shape (`VariableDeclarator`, `FunctionDeclaration`, or `ImportDeclaration`) matching the definition against specific rule signatures:

### 1. React Source (Hardcoded Code)

- **Signature**: Literal values defined inline or imports from local module files that contain static configurations.
- **AST Shape**: `Literal` (String, Number, Boolean) or static `JSXElement` node structures.
- **Example**:
  ```tsx
  const title = "Welcome to VisualEngine"; // Literal String -> React Source
  ```

### 2. Environment Variables

- **Signature**: Variables parsed via Node.js or Vite environment properties.
- **AST Shape**: Member expressions starting with `process.env` or `import.meta.env`.
- **Example**:
  ```tsx
  const apiSecret = process.env.API_SECRET; // Environment Variables
  ```

### 3. Translation Systems

- **Signature**: Expressions calling translation hooks or using localization keys.
- **AST Shape**: Function calls naming hooks (e.g. `useTranslation`, `useIntl`) or variables initialized by translators (e.g. `t("home.title")`, `i18n.t(...)`).
- **Example**:
  ```tsx
  const { t } = useTranslation();
  const title = t("home.welcome_message"); // Translation Files
  ```

### 4. Database (ORM / SQL clients)

- **Signature**: Imports calling database execution methods.
- **AST Shape**: Variable declarations initialized by DB client instances (`prisma`, `supabase`, `db`, `drizzle`, `pg`).
- **Example**:
  ```tsx
  import { db } from "@/db";
  const user = await db.select().from(users); // Database (Drizzle / Postgres)
  ```

### 5. REST & GraphQL APIs

- **Signature**: Network queries fetching data asynchronously.
- **AST Shape**:
  - Functions executing standard AJAX fetches (`fetch(...)`, `axios.get(...)`).
  - Calls to API query hooks (`useQuery`, `useSWR`).
- **Example**:
  ```tsx
  const { data } = useQuery("/api/v1/user", fetcher); // REST API
  ```

### 6. Headless CMS Systems

- **Signature**: SDK clients importing external headless CMS packages.
- **AST Shape**: Modules imported from known CMS packages (`contentful`, `@sanity/client`, `sanity`, `@cosmicjs/sdk`).
- **Example**:
  ```tsx
  import { client } from "@/lib/sanity";
  const post = await client.fetch(`*[_type == "post"]`); // Headless CMS
  ```

### 7. Markdown & MDX

- **Signature**: Files loaded via markdown compilers or content layer generators.
- **AST Shape**: Imports of `.md` / `.mdx` files, or variables initialized by static builders (`contentlayer`, `next-mdx-remote`).
- **Example**:
  ```tsx
  import IntroMarkdown from "./intro.md"; // Markdown
  ```

### 8. Design Tokens

- **Signature**: Color grids or style configurations binding to CSS classes.
- **AST Shape**: Tailwind utility classes or custom theme configuration imports (e.g., `theme.colors.primary`).
- **Example**:
  ```tsx
  const cardStyle = "bg-primary text-slate-100 p-4"; // Design Tokens
  ```

---

## 3. Propagation & Context Mapping in Server Components (RSC)

Next.js Server Components run on the server and propagate data down to client-side layouts. The compiler tracks data flows across these module boundaries:

### Data Flow Propagation Example

```tsx
// src/app/page.tsx (Server Component)
import { db } from "@/db";
import { UserCard } from "./UserCard";

export default async function Page() {
  const profile = await db.query.users.findFirst(); // Target: Database
  return (
    <main>
      <UserCard userData={profile} />
    </main>
  );
}

// src/app/UserCard.tsx (Client Component)
("use client");
export function UserCard({ userData }) {
  return (
    <div className="card">
      <h3>{userData.name}</h3> {/* Traced to: Database (users.name) */}
    </div>
  );
}
```

### Compiler Context Propagation Algorithm

1. **Compilation Step 1 (`page.tsx`)**: The compiler parses the Server Component, tracing `profile` to `db.query.users.findFirst()`. It builds a **lineage context edge**:
   `[UserCard].props.userData` $\rightarrow$ `Database(users)`
2. **Compilation Step 2 (`UserCard.tsx`)**: In the Client Component, the compiler matches `{userData.name}` back to the component prop definition `props.userData.name`.
3. **Compilation Step 3 (Inter-Module Merge)**: The metadata graph connects these two steps. At runtime, the element `<h3>{userData.name}</h3>` resolves to its database origin: **Database table `users`, column `name`**, allowing editing directly back to the database.

---

## 4. Edge Cases requiring Manual Annotations

While the compiler resolves **~95% of standard code patterns** automatically, certain dynamic structures require developer hints:

### 1. Dynamic Indirection

When variables are passed through deep helper functions or dynamic closures:

```tsx
const data = getDynamicData(props.id); // Indirection -> Trace fails
```

### 2. Multi-Source Merges

When an object is composed of multiple data sources:

```tsx
const heading = isHoliday ? process.env.HOLIDAY_TXT : t("default_txt");
```

### Annotation syntax (Opt-in Developer Decorators)

When the compiler encounters an edge case, developers add standard JSDoc comments or inline attributes to guide the system:

```tsx
// Using JSDoc hints
/** @ve-source Database(users.bio) */
const userBio = getBioString(user);

// Or JSX properties
<p data-ve-source="Database(users.bio)">{userBio}</p>;
```
