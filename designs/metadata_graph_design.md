# VisualEngine Metadata Graph Architecture Specification

This document details the architecture of the **Metadata Graph**. The Metadata Graph replaces traditional monolithic build manifests with an active, queryable property graph. It traces execution dependencies from a runtime browser DOM node (`UINode`) all the way down to physical source code, database resolvers, security rules, compliance constraints, and semantic AI metadata.

---

## 1. Graph Database Node & Edge Schema

We represent the metadata graph using a **Labeled Property Graph (LPG)** model (e.g. Neo4j).

```mermaid
graph TD
    UINode[UI Node] -->|INSTANTIATES| ReactComponent[React Component]
    ReactComponent -->|DEFINES_JSX| JSXElement[JSX Element]
    JSXElement -->|REPRESENTED_BY| ASTNode[AST Node]
    ReactComponent -->|EXPOSES| Prop[Prop]
    JSXElement -->|BINDS_PROP| Prop
    Prop -->|EVALUATES_VIA| Expression[Expression]
    Expression -->|RESOLVED_BY| StorageProvider[Storage Provider]

    UINode -->|RESTRICTED_BY| Permission[Permission]
    UINode -->|EMITS_METRICS| Analytics[Analytics]
    UINode -->|COMPLIES_WITH| Accessibility[Accessibility]

    ReactComponent -->|HAS_HISTORY| VersionHistory[Version History]
    ReactComponent -->|DESCRIBED_BY| AIMetadata[AI Metadata]
    ReactComponent -->|DEPENDS_ON| Dependency[Dependency]

    classDef node fill:#3B82F6,stroke:#1E3A8A,stroke-width:2px,color:#fff;
    class UINode,ReactComponent,JSXElement,ASTNode,Prop,Expression,StorageProvider,Permission,Analytics,Accessibility,VersionHistory,AIMetadata,Dependency node;
```

---

## 2. Exhaustive Node & Relationship Analysis

### A. Core Nodes & Properties

#### 1. `UINode`

- **Description**: Represents a concrete element in the browser layout. Identified by the injected compiler ID.
- **Properties**:
  - `id`: String (e.g. `src/components/Hero.tsx:HeroSection:h1_1_3`)
  - `domTag`: String (e.g. `"h1"`, `"div"`)
  - `xpath`: String (for layout debugging)

#### 2. `ReactComponent`

- **Description**: The logical React or Next.js component.
- **Properties**:
  - `name`: String (e.g. `"HeroSection"`)
  - `filePath`: String (e.g. `"src/components/Hero.tsx"`)
  - `renderType`: Enum (`"ClientComponent"`, `"ServerComponent"`)

#### 3. `JSXElement`

- **Description**: The JSX segment of code declaring this element.
- **Properties**:
  - `rawJSX`: String (e.g. `"<h1 className='text-3xl'>{title}</h1>"`)
  - `lineStart`: Integer
  - `lineEnd`: Integer

#### 4. `ASTNode`

- **Description**: The low-level SWC AST node representation.
- **Properties**:
  - `astType`: String (e.g. `"JSXOpeningElement"`)
  - `byteRange`: String (e.g. `"124:256"`)

#### 5. `Prop`

- **Description**: Input attributes declared by the component.
- **Properties**:
  - `name`: String (e.g. `"title"`)
  - `typeSignature`: String (e.g. `"string"`, `"boolean"`)
  - `required`: Boolean

#### 6. `Expression`

- **Description**: Evaluated variables, hook definitions, or dynamic states inside the component.
- **Properties**:
  - `code`: String (e.g. `"user.profile.name ?? 'Guest'"`)
  - `expressionType`: Enum (`"HookState"`, `"PropReference"`, `"DatabaseQuery"`, `"APIResponse"`)

#### 7. `StorageProvider`

- **Description**: The source of dynamic data (APIs, databases, translation files, Headless CMS).
- **Properties**:
  - `providerType`: Enum (`"Prisma"`, `"REST"`, `"GraphQL"`, `"I18n"`, `"Mock"`)
  - `targetEndpoint`: String (e.g. `"https://api.stripe.com/v1/customers"`)
  - `databaseTable`: String (e.g. `"users"`)

#### 8. `Permission`

- **Description**: Controls permissions for modifications of this node.
- **Properties**:
  - `allowedRoles`: String[] (e.g. `["Admin", "ContentEditor"]`)
  - `isLocked`: Boolean (prevents AI or visual overrides)

#### 9. `Analytics`

- **Description**: Links telemetry hooks directly to the UI component.
- **Properties**:
  - `trackingId`: String (e.g. `"btn_hero_cta"`)
  - `provider`: String (e.g. `"Segment"`, `"PostHog"`)
  - `eventMetrics`: JSON (click counts, conversions)

#### 10. `Accessibility`

- **Description**: Accessible Rich Internet Applications (ARIA) definitions.
- **Properties**:
  - `role`: String (e.g. `"button"`)
  - `ariaLabel`: String (e.g. `"Submit Form"`)
  - `tabIndex`: Integer

#### 11. `VersionHistory`

- **Description**: Audit track of modifications.
- **Properties**:
  - `versionId`: String
  - `lastModifiedBy`: String (user ID or email)
  - `gitCommitHash`: String
  - `changeDelta`: JSON (prop values before/after)

#### 12. `AIMetadata`

- **Description**: Context used by the AI engine to generate code changes safely.
- **Properties**:
  - `semanticDescription`: String (e.g. `"Promotional banner element highlighting pricing changes"`)
  - `vectorEmbedding`: Vector384 (for semantic search of components)
  - `safetyConstraints`: String (e.g. `"Do not remove the refund disclaimer under any circumstances"`)

#### 13. `Dependency`

- **Description**: Module imports and external libraries.
- **Properties**:
  - `packageName`: String (e.g. `"@radix-ui/react-dialog"`)
  - `versionRange`: String (e.g. `"^1.0.0"`)

---

### B. Structural Relationships (Edges)

1. `(UINode)-[:INSTANTIATES]->(ReactComponent)`
   - _Cardinality_: Many-to-One.
   - _Rationale_: Multiple instances of a component exist in the DOM, but they map back to a single React component declaration.
2. `(ReactComponent)-[:DEFINES_JSX]->(JSXElement)`
   - _Cardinality_: One-to-Many.
   - _Rationale_: A React component has multiple child JSX declarations inside its render body.
3. `(JSXElement)-[:REPRESENTED_BY]->(ASTNode)`
   - _Cardinality_: One-to-One.
   - _Rationale_: Integrates compiling mechanics, linking a code block to its raw parsed AST structure.
4. `(ReactComponent)-[:EXPOSES]->(Prop)`
   - _Cardinality_: One-to-Many.
   - _Rationale_: Component exposes input fields that control visual behavior.
5. `(JSXElement)-[:BINDS_PROP]->(Prop)`
   - _Cardinality_: Many-to-Many.
   - _Rationale_: Inner elements inside the JSX body reference component props.
6. `(Prop)-[:EVALUATES_VIA]->(Expression)`
   - _Cardinality_: One-to-One.
   - _Rationale_: Matches props to dynamic evaluations (e.g. hooks, databases).
7. `(Expression)-[:RESOLVED_BY]->(StorageProvider)`
   - _Cardinality_: Many-to-One.
   - _Rationale_: Connects code-level expressions to database queries or API requests.
8. `(UINode)-[:RESTRICTED_BY]->(Permission)`
   - _Cardinality_: Many-to-One.
   - _Rationale_: Enforces page-level or block-level role permissions.
9. `(UINode)-[:EMITS_METRICS]->(Analytics)`
   - _Cardinality_: One-to-Many.
   - _Rationale_: Links tracking points directly to DOM nodes.
10. `(UINode)-[:COMPLIES_WITH]->(Accessibility)`
    - _Cardinality_: One-to-One.
    - _Rationale_: Attaches accessibility rules and testing criteria to the node.
11. `(ReactComponent)-[:HAS_HISTORY]->(VersionHistory)`
    - _Cardinality_: One-to-Many.
    - _Rationale_: Retains logs of visual modifications over time.
12. `(ReactComponent)-[:DESCRIBED_BY]->(AIMetadata)`
    - _Cardinality_: One-to-One.
    - _Rationale_: Supplies instructions directly to the LLM context.
13. `(ReactComponent)-[:DEPENDS_ON]->(Dependency)`
    - _Cardinality_: Many-to-Many.
    - _Rationale_: Maps package imports to components.

---

## 3. Query Engine Specification

The Query Engine processes relational traversals. For instance: _When a content editor selects DOM Node "x" in the browser and updates a text value, resolve which database table and row this text is pulled from._

### Representative Cypher Query: DOM-to-Database Mapping

```cypher
MATCH (u:UINode {id: "src/components/Pricing.tsx:PricingCard:h3_2"})
      -[:INSTANTIATES]->(c:ReactComponent)
      -[:DEFINES_JSX]->(j:JSXElement)
      -[:BINDS_PROP]->(p:Prop)
      -[:EVALUATES_VIA]->(e:Expression)
      -[:RESOLVED_BY]->(s:StorageProvider)
RETURN c.filePath AS componentFile, p.name AS propName, e.code AS sourceExpression, s.databaseTable AS sqlTable, s.providerType AS provider
```

---

## 4. APIs & Synchronizations

### A. Graph Mutations (CI Schema Uploads)

- **REST Endpoint**: `POST /api/v1/graph/sync`
- **Trigger**: Executed during CI build phases.
- **Mechanism**: Compares compilation hashes. If a component file's hash matches an existing node, it is skipped. If different, we parse AST nodes and update the database representation.

```typescript
interface GraphSyncPayload {
  projectId: string;
  commitHash: string;
  nodes: Array<{
    type: "Component" | "Prop" | "Dependency";
    id: string;
    properties: Record<string, any>;
  }>;
  edges: Array<{
    from: string;
    to: string;
    relation: string;
  }>;
}
```

### B. Invalidation & Incremental Synchronization

To avoid slow database updates, visual changes are updated incrementally:

1. **Delta Patching**: Changes apply only to targeted AST segments (e.g. changing the label of a `<button>`).
2. **Dynamic Cache Verification**: The Query Engine invalidates the cache node for the modified `UINode` and its immediate parents. The underlying metadata relationships (Database tables, imports, rules) remain cached.

---

## 5. Caching Strategy

```mermaid
graph LR
    User[Client SDK] -->|Resolve Node Context| Edge[Edge Middleware / Cache]
    Edge -->|Cache Hit: sub-10ms response| User
    Edge -->|Cache Miss| API[Metadata Engine REST API]
    API -->|Read Database| DB[(Graph DB / Neo4j)]
    API -->|Write Redis Edge Cache| Edge
```

- **L1 Cache (Edge)**: Key-value database (Cloudflare KV) storing serialized JSON representation of component-to-endpoint linkages.
- **L2 Cache (Server)**: Redis caching structural traversals (paths of Cypher query results) using standard LRU invalidation.
- **Invalidation Key Structure**:
  `ve:cache:proj_{projectId}:node_{veId}`
