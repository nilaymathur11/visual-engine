# VisualEngine Studio Layout & UX Design

This document details the interface layout, structural panels, and user experience (UX) flows for **VisualEngine Studio**, an enterprise-grade visual editor operating on live running websites. The interface is optimized for collaboration, responsiveness, and direct visual styling constraints.

---

## 1. Studio Interface Layout

The workspace is organized into a four-region layout, following professional design system patterns (similar to Figma and Vercel).

```
+--------------------------------------------------------------------------------+
| [VE] Project: Marketing-Site  [Branch: main]       <Preview | Edit>  [Publish] |
+-----------------------+--------------------------------+-----------------------+
|                       | Breakpoints: [Desktop] [Tablet] [Mobile]               |
|  LEFT PANEL:          +--------------------------------+  RIGHT PANEL:         |
|  - Component Tree     |                                |  - Props Inspector    |
|  - Layout Outlines    |          CENTER CANVAS         |  - Style Controls     |
|  - Layers             |                                |    * Spacing (Box)    |
|  - Assets / Design    |        (Sandboxed Iframe       |    * Typography       |
|    Tokens Library     |          of Client App)        |  - Version History    |
|  - Comments & Feed    |                                |  - AI Suggest Panel   |
|                       |                                |                       |
+-----------------------+--------------------------------+-----------------------+
|  FOOTER: Status, Active Selection path, Terminal console, Live Collaborators   |
+--------------------------------------------------------------------------------+
```

### Key UI Subsystems

#### 1. Left Panel (Navigator & Assets)

- **Layers View**: Displays the physical React Component structure (JSX hierarchy) derived from the compiler metadata graph, not just raw DOM elements.
- **Component Library**: Houses standard components from the developer's shared UI packages (`@visualengine/ui-core` or custom imports) ready for drag-and-drop.
- **Design Tokens Library**: Visualizes design token colors, typography scales, border radii, and spacing configs defined by the Tailwind or CSS framework.

#### 2. Center Canvas (Interactive Viewport)

- **Sandbox Iframe**: Displays the target page. The Runtime SDK executes within this frame, intercepting mouse inputs and updating layout rendering.
- **Viewport Controls**: Allows pixel-accurate resizing and emulation of custom device breakpoints (e.g. 375px for mobile, 1024px for tablet, 1440px for desktop).
- **Floating Tools Toolbar**:
  - `V` (Select): Hover and click elements.
  - `T` (Text): Click to edit text nodes inline.
  - `C` (Comment): Pin collaboration feedback threads directly to DOM node coordinates.
  - `A` (AI Assist): Prompt-based edits.

#### 3. Right Panel (Properties & Styles Inspector)

- **Component Inspector**: Lists exposed React Props (parsed at build time). String fields generate text inputs, booleans generate toggles, unions generate dropdown selections.
- **Styles Panel**: Contains spacing models (visual margin/padding box models), typography controls (font families, weight, size bounds), and layout controllers (Flexbox direction, spacing, alignments). Styling binds directly to design tokens where possible (e.g., selecting `bg-primary` instead of hardcoding `#0f172a`).
- **Version History**: Tracks visual patches, allowing rollbacks and showing structural diffs before deployment.

---

## 2. Interactive UX Flows

### Flow 1: Zero-Wrapper Inline Text Editing

This flow maps how a content designer modifies text by turning the target DOM element contentEditable on the fly.

```mermaid
sequenceDiagram
    actor Designer as User Designer
    participant Studio as Studio Canvas Shell
    participant SDK as Runtime SDK (Iframe)
    participant DOM as Live DOM Element

    Designer->>Studio: Clicks "Select" (V) & double-clicks Hero Heading
    Studio->>SDK: postMessage("START_INLINE_EDIT", { veId: "Hero:h1" })
    SDK->>DOM: Set contentEditable = true, style.outline = active
    DOM->>Designer: Shows text caret + inline highlight
    Designer->>DOM: Edits text: "Build Visually without Wrappers"
    Designer->>Studio: Clicks outer canvas area (Blur)
    SDK->>DOM: Read textContent, Set contentEditable = false
    SDK->>Studio: postMessage("TEXT_MUTATED", { veId: "Hero:h1", value: "Build Visually without Wrappers" })
    Studio->>Studio: Buffer change in draftDb, update visual state
```

---

### Flow 2: Zero-Wrapper Drag & Translate Positioning

This flow details how elements are moved on canvas using direct DOM transform style updates.

```mermaid
sequenceDiagram
    actor Designer as User Designer
    participant Studio as Studio Canvas Shell
    participant SDK as Runtime SDK (Iframe)
    participant DOM as Live DOM Element

    Designer->>Studio: Grabs component drag handle ⠿
    Designer->>Studio: Drags mouse to translate component location
    Loop Mouse Dragging
        Studio->>SDK: postMessage("DRAG_MOVE", { veId: "Card:div", offset: {x, y} })
        SDK->>DOM: Update style.transform = translate(x, y) directly
        DOM->>Designer: Renders smooth element translation at 60fps
    end
    Designer->>Studio: Releases mouse button
    Studio->>Studio: Buffer final offset in draftOffsets
```

---

### Flow 3: Version Control, Collaboration Comments & Publish Mode

```mermaid
flowchart TD
    A[Designer completes visual changes] --> B[Clicks Review / Compare Mode]
    B --> C[Show visual side-by-side split comparison]
    B --> D[Show Git Code diff representation]
    C & D --> E{Create Pull Request or Deploy directly?}
    E -->|Git PR| F[Push AST changes as a Branch PR to GitHub]
    E -->|Deploy| G[Save visual overrides to Edge KV / Deploy live]

    subgraph Comment & Feedback loop
        H[Collaborator leaves comment on Hero button] --> I[Pin comment to data-ve-id]
        I --> J[Notify Developer / Designer in app]
        J --> K[Designer resolves issue visually]
    end
```

---

## 3. Dark Mode & Professional Enterprise UI

The interface supports both **Dark Mode** and **Light Mode** using a unified HSL tokens system, emphasizing deep slates, clean borders, and clear micro-animations.

### HSL Color Tokens System (Dark Mode Specification)

- **Background Canvas (`bg-canvas`)**: `hsl(240, 10%, 3.9%)` (Pure dark slate)
- **Background Panels (`bg-panel`)**: `hsl(240, 10%, 6%)` (Elevated dark gray)
- **Border Lines (`border-ui`)**: `hsl(240, 5.9%, 15%)` (Subtle boundary borders)
- **Primary Branding (`brand-primary`)**: `hsl(263.4, 70%, 50.4%)` (Deep indigo)
- **Highlight Element (`highlight-box`)**: `hsl(200.5, 95%, 45.3%)` (Vibrant cyan frame overlay)

### Interface Typography

- **Primary font**: `Inter` or `Geist Sans` for clean, professional layout definitions.
- **Monospace font**: `Geist Mono` or `Fira Code` within schema code diff panels.

---

## 4. Keyboard Shortcuts Specification

To allow workflow speed matching Figma standards:

- **Tool Toggles**:
  - `V`: Select / Navigate tool
  - `T`: Inline text editor
  - `C`: Comments mode tool
  - `I`: Inspect element details
- **Layout Adjustments**:
  - `Esc`: Deselect active node
  - `Delete` / `Backspace`: Remove selected node
  - `Arrow Keys`: Move spacing by `1px` (add `Shift` for `8px` movements)
- **Command Pipelines**:
  - `Cmd + Z` / `Ctrl + Z`: Undo last action
  - `Cmd + Shift + Z` / `Ctrl + Y`: Redo last action
  - `Cmd + S` / `Ctrl + S`: Trigger manual project version save checkpoint
  - `Cmd + B`: Toggle left panel visibility
  - `Cmd + \`: Toggle layout border highlights
