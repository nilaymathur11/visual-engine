# VisualEngine Compiler Plugin Architecture Specification

This document defines the technical specification for `@visualengine/compiler`—a production-grade compiler plugin designed to run within the Next.js (Webpack/Turbopack) and Vite build pipelines. It leverages **SWC** (written in Rust) as the primary execution path and **Babel** as a fallback.

---

## 1. The Compilation Pipeline

The compilation pipeline operates as a multi-pass scanner and transformer. It processes source code files (`.tsx`, `.jsx`, `.ts`, `.js`) and outputs both an instrumented AST and a detailed metadata graph.

```mermaid
flowchart TD
    A[Source File: TSX/JSX] --> B[Phase 1: Lexical Analysis & Parsing]
    B --> C[Phase 2: Semantic Analysis & Context Scoping]
    C --> D[Phase 3: Symbol Table & Import/Export Resolution]
    D --> E[Phase 4: AST Transformation & ID Injection]
    E --> F[Phase 5: Code Generation]
    D --> G[Phase 6: Metadata Graph Construction]

    subgraph Scope Detection (Phase 2)
        C1["Detect 'use client' Directive"]
        C2[Track Hooks: useState, useEffect]
        C3[Identify Server vs Client Components]
        C --> C1 & C2 & C3
    end

    subgraph Transformation & Injection (Phase 4)
        E1[Generate Deterministic Hash ID]
        E2[Inject data-ve-id & metadata attributes]
        E3[Wrap Dynamic Expressions]
        E --> E1 & E2 & E3
    end

    F --> Out1[Instrumented Target Code]
    G --> Out2[Metadata Graph Fragment]
```

---

## 2. Phase-by-Phase Compiler Architecture

### Phase 1: Lexical Analysis & Parsing

Using SWC's parser or Babel's `@babel/parser`, the raw source code string is converted into a concrete Syntax Tree (CST) and then into an Abstract Syntax Tree (AST).

- **SWC Configuration**: Parses target ECMAScript version (ESNext), enabling TypeScript and JSX syntax support.
- **Token Tracking**: Retains source span data (byte positions, lines, columns) to preserve exact character locations.

### Phase 2: Semantic Analysis & Context Scoping

The compiler performs a pre-pass traversal of the AST to identify block levels, component definitions, and React-specific contexts.

```rust
// Representative SWC Rust structures for analysis
pub struct SemanticAnalyzer {
    pub current_scope: ScopeType,
    pub is_client_component: bool,
    pub components: Vec<ComponentInfo>,
}

pub enum ScopeType {
    Module,
    FunctionComponent { name: String },
    ArrowComponent { name: String },
    HelperFunction,
    Block,
}
```

1. **RSC vs. RCC Identification**:
   - Scans the module header for the existence of `"use client"` or `"use server"` string literal directives.
   - If `"use client"` is detected, the file is flagged as a **Client Component**.
   - If missing, the compiler infers it as a **Server Component** (Next.js default).
2. **Component Boundary Detection**:
   - Identifies function declarations (`FunctionDecl`) and variable declarations with arrow functions (`ArrowExpr`) that start with an uppercase letter and return a JSX element (`JSXElement` or `JSXFragment`).
3. **Hook Analyzer**:
   - Within a component's scope, tracks all hook invocations (`CallExpr` referencing identifiers starting with `use`).
   - Logs Hook state assignments (e.g. `const [count, setCount] = useState(0)`) to link visual bindings to the state variables.

---

### Phase 3: Symbol Table & Import/Export Resolution

Builds a map of all dependencies and interfaces within the file to construct structural relationships.

- **Imports**: Maps external packages (e.g. `@radix-ui/react-dialog`, `lucide-react`) to the component instances inside the JSX tree. This allows the visual canvas to understand which component library controls a specific element.
- **Exports**: Logs default and named exports, noting their TypeScript type signatures.
- **Props Extraction**: Evaluates the TypeScript AST declarations associated with the component's input parameters.

```typescript
// Standardized compiler output format for component props
interface PropMetadata {
  name: string;
  type: "string" | "number" | "boolean" | "union" | "object" | "function";
  unionValues?: string[];
  required: boolean;
  defaultValue?: any;
}
```

---

### Phase 4: AST Transformation & ID Injection

The transformer modifies the AST in-place. It injects metadata attributes into every JSX element to connect the browser DOM back to the editor shell.

#### Node ID Calculation (Immutable IDs)

To avoid shifting IDs when files are edited, we compute a deterministic path-based hash that remains stable even if comments are added or removed:
$$\text{Hash} = \text{MD5}(\text{RepositoryURI} + \text{RelativeFilePath} + \text{ParentComponentHierarchy} + \text{ElementTagName} + \text{ElementPositionIndex})$$

- **Dynamic Array Iteration Handling**: When loops are encountered (e.g., `items.map((item, index) => <Card key={item.id} />)`), static compile-time IDs fail because the elements are generated dynamically at runtime. The compiler intercepts dynamic returns and appends the runtime loop index or JSX `key` variable to the ID:
  `data-ve-id={ "card_static_id" + "_" + (item.key ?? index) }`

```rust
// Rust implementation snippet of the SWC transform visitor
impl VisitMut for VisualEngineTransformer {
    fn visit_mut_jsx_opening_element(&mut self, el: &mut JSXOpeningElement) {
        el.visit_mut_children_with(self);

        // Generate deterministic ID
        let ve_id = self.generate_deterministic_id(&el);

        // Construct dynamic attribute: data-ve-id="hash"
        let ve_id_attr = JSXAttr {
            span: DUMMY_SP,
            name: JSXAttrName::Ident(Ident::new("data-ve-id".into(), DUMMY_SP)),
            value: Some(JSXAttrValue::Lit(Lit::Str(Str {
                span: DUMMY_SP,
                value: ve_id.into(),
                raw: None,
            }))),
        };
        el.attrs.push(JSXAttrOrSpread::JSXAttr(ve_id_attr));
    }
}
```

---

### Phase 5: Code Generation

Generates target JavaScript/TypeScript code along with sourcemaps. Next.js consumes the instrumented output, serving it directly to the local dev server or target deployment.

---

### Phase 6: Metadata Graph Construction

During compilation, the compiler generates a structural JSON file detailing the relationships inside the component module:

```json
{
  "file": "src/components/Hero.tsx",
  "hash": "file_sh256_hash",
  "type": "ClientComponent",
  "exports": ["HeroSection"],
  "components": [
    {
      "name": "HeroSection",
      "props": {
        "title": { "type": "string", "required": true },
        "theme": { "type": "union", "values": ["light", "dark"], "required": false }
      },
      "hooks": [{ "name": "useState", "stateVariable": "activeSlide", "setter": "setActiveSlide" }],
      "dataFetches": [],
      "elements": [
        {
          "veId": "src/components/Hero.tsx:HeroSection:h1_1",
          "tag": "h1",
          "propsBound": ["title"],
          "bindings": {
            "children": "props.title"
          }
        }
      ]
    }
  ]
}
```

---

## 3. Advanced Features

### Dynamic Expressions Resolution

When dynamic expressions are embedded inside JSX (e.g., `<p>{user.name ?? 'Guest'}</p>`), the compiler automatically wraps them in a tracking utility component:
`<p>{_ve_trace('user.name', user.name ?? 'Guest', 've-id-123')}</p>`
This tracking utility logs the runtime value of the expression, allowing the Visual Studio to display current evaluation states and bind it to visual inputs.

### Incremental Compilation & Caching Strategy

To prevent slowing down the build, compilation is optimized:

- **AST Caching**: Evaluates file hash states. If a file's MD5 checksum has not changed, the compiler skips parsing and pulls the cached AST and metadata JSON directly from the Turborepo compilation cache.
- **Component Dependency Isolation**: Only recompiles components that are directly affected by modification trees, leveraging dependency import chains.

### Hot Module Replacement (HMR) & Fast Refresh Integration

When the Visual Studio generates a code patch:

1. The compiler applies the AST patch in-memory.
2. The HMR framework pushes the specific module delta to the running app.
3. The Runtime SDK intercepts the HMR state refresh, **re-injecting existing state variables** into the newly loaded component instance using local caches. This guarantees the page layout is updated instantly without reloading the entire page or losing active component states.
