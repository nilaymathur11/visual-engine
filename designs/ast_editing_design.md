# VisualEngine AST Editing Engine Specification

This document details the architectural design for the **AST Editing Engine** within `@visualengine/compiler`. The engine executes visual mutations by modifying Abstract Syntax Trees (AST) in memory. It enforces deterministic modifications, preserves developer comments, manages imports/exports, and outputs clean diffs without relying on fragile string search-and-replace patterns.

---

## 1. The AST Mutation Pipeline

The compiler utilizes a Rust-based SWC parser to translate visual modifications (e.g. adding a class, moving a JSX node, or updating props) into precise syntactic mutations.

```mermaid
flowchart TD
    A[Visual Mutator JSON] --> B[Parse Target Source File to AST]
    B --> C[Extract Code Comments Map]
    C --> D[Initialize SWC Mutation Visitor]

    subgraph Mutation Execution (Visitor Traversal)
        D --> E{Match Node data-ve-id?}
        E -->|Yes| F[Apply Node Transformation]
        E -->|No| G[Continue Depth-First Traversal]
    end

    F --> H[Re-attach Comments Map using Node Spans]
    H --> I[Generate Source Code String]
    I --> J[Run Formatter Compiler Pass: dprint/Prettier]
    J --> K[Generate Unified Git Diff]
```

---

## 2. Supported AST Operations

### A. JSX Node Modifications

- **Updating Attributes**: Locates the `JSXOpeningElement`, scans attributes. If the attribute exists, mutates its value (`StringLiteral` or `JSXExpressionContainer`). If absent, appends a new `JSXAttr` to the attributes array.
- **Component Insertion & Nesting**: Parses the new component snippet into a target AST fragment, and inserts it at the specified index inside the parent's `children` array.
- **Reordering (Drag-and-Drop)**: Mutates the parent's child array by splicing the target node from its original index and inserting it at the new destination index.

```rust
// Rust implementation pattern for AST visitor updates
pub struct ASTModifier {
    pub target_ve_id: String,
    pub new_className: Option<String>,
}

impl VisitMut for ASTModifier {
    fn visit_mut_jsx_element(&mut self, node: &mut JSXElement) {
        // 1. Traverse child nodes first
        node.visit_mut_children_with(self);

        // 2. Identify the target node matching data-ve-id
        if self.has_matching_id(&node.opening) {
            if let Some(ref new_class) = self.new_className {
                self.update_class_name(&mut node.opening, new_class);
            }
        }
    }
}
```

---

### B. Auto-Import Resolution & Module Injections

When inserting a new component (e.g. dropping a `Button` into a file), the engine scans the module header to prevent import duplication:

1. **Import Scanner**: Scans all `ImportDeclaration` nodes to check if `Button` is imported from the target package (e.g. `@/components/ui/button`).
2. **Import Injection**:
   - If the import is missing, it appends a new `ImportDeclaration` to the top of the file:
     `import { Button } from "@/components/ui/button"`
   - If a named import exists from the same module (e.g., `import { Input } from "@/components/ui/button"`), the engine mutates the statement to include the new specifier:
     `import { Input, Button } from "@/components/ui/button"`

---

### C. Type Checking & TypeScript Integration

To prevent compilation failures:

- When mapping props, the engine reads TypeScript definitions (`TSInterfaceDeclaration` or `TSTypeAliasDeclaration`) associated with the component.
- If a visual editor passes a prop type that violates the interface (e.g., passing a string to a prop declared as `boolean`), the engine catches the error during the WASM compiler validation pass and rejects the edit.

---

## 3. Preserving Formatting & Code Comments

A key problem with automated AST code generation is that parsers often discard code comments and rewrite original developer formatting. VisualEngine solves this using a two-pass parser-formatter:

### 1. Span-Based Comment Preservation

SWC isolates comments in a global side-table map indexed by byte-spans (`BytePos`).

- **The Parser** extracts comments into a separate thread-safe database: `SwcCommentsMap`.
- **The Transformer** tracks the byte span of modified AST nodes.
- **The Printer** looks up the modified node spans inside the comments map, reconstructing leading and trailing comments (e.g., `// TODO:`, `/* comment */`) around the newly generated JavaScript string.

### 2. Formatting Normalization

After generating the code string, the engine formats the output using an integrated compiler pass (**dprint** or **Prettier**) to match the project's original configuration (`.prettierrc` or `dprint.json`). This ensures that visual edits do not cause noisy spacing/formatting changes in Git histories.

---

## 4. Deterministic Output Strategy

To guarantee that the exact same visual change yields the exact same code output, the editing engine enforces:

1. **Deterministic Hashing**: Component layout structures and attribute keys are sorted alphabetically when written back, preventing variable order shuffles.
2. **Local Scope Isolation**: The Visitor only mutates nodes matching the target ID, ensuring that unrelated parts of the file remain untouched.
3. **AST-to-AST Diffs**: Before updating the file, the engine generates an in-memory unified diff using the Myers Diff Algorithm, comparing the original source formatting with the new output.

```diff
  export default function Hero() {
    return (
-     <section className="bg-slate-900 p-8">
+     <section className="bg-red-500 p-8" data-ve-id="Hero:section_1">
        {/* Important header comment */}
        <h1 className="text-4xl text-white">Welcome</h1>
      </section>
    );
  }
```

_Notice that the developer comments and surrounding spaces are preserved intact._
