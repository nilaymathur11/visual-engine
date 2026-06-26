# Implementation Plan - Marquee Selection, Floating AI Context Popup, Free Positioning, and Transaction Bar

We will upgrade the **MVP Studio Demo** (`apps/mvp-demo`) to introduce a professional Visual Edit Mode. When active, this mode enables mouse-drag rectangular marquee selections, overlays a floating contextual AI prompting box near the selection coordinates, highlights inline edit icons on intersected text nodes, allows free dragging of elements, and registers changes in a draft buffer managed by a Save/Discard transaction bar.

---

## Proposed UI & Functional Subsystems

### 1. Preview vs. Edit Mode Toggle

- **UI Location**: Placed in the top-right header:
  - A sliding switch or segmented control: `[ Preview Mode ]` vs `[ Visual Edit Mode ]`.
- **Behavior**:
  - **Preview Mode**: The canvas operates as a standard webpage (links click, hover effects are standard).
  - **Edit Mode**: Intercepts canvas mouse clicks/drags. Hovering over cards draws boundary lines, and mouse clicks trigger the selector.

### 2. Rectangular Marquee Selection

- **Behavior**: Clicking and dragging inside the canvas draws a cyan dashed marquee rectangle (`outline: 1px solid #00ffff`, `background: rgba(0, 255, 255, 0.08)`).
- **Math**: Track `mousedown` and `mousemove` coordinates relative to the canvas bounding rect.
- **Intersection Check**: On `mouseup`, calculate the marquee rect bounds and query elements in the canvas container. We use the browser's `getBoundingClientRect` to detect which nodes (Banner, Profile Username, Checklist, Password card) overlap the marquee:
  ```typescript
  const overlap = !(
    marquee.right < element.left ||
    marquee.left > element.right ||
    marquee.bottom < element.top ||
    marquee.top > element.bottom
  );
  ```
- **Text Node Detection**: If any intersected node contains editable text, display the edit pencil icon `✏️` directly above it.

### 3. Floating AI Agent Context Popup

- **UI Overlay**: On `mouseup`, if the marquee area has dimensions (e.g. width/height > 10px), position a floating glassmorphism card near the top-left of the selection.
- **Popup Content**:
  - A title: _"AI Agent: Edit Selection (${intersectedCount} nodes)"_.
  - An input field: _"What change would you like to make to this area?"_
  - A button: _"Submit to AI"_.
- **Context Bounds**: The AI receives only the sub-graph payload of the intersected elements, enforcing the bounded-context traversal rules.

### 4. Free Draggable Block Movement

- **Behavior**: In Edit Mode, selected cards can be dragged and moved freely around the window or canvas (using relative positioning offsets e.g. `transform: translate(x, y)`).
- **Implementation**:
  - Track `mousedown` on the drag handle `⠿` when a card is selected.
  - Dragging updates state offsets `offsets[cardId] = { x: deltaX, y: deltaY }`.
  - Render cards using these coordinate offsets.

### 5. Draft Transaction Bar (Save / Discard Changes)

- **Design Pattern**: To prevent premature writes, changes are buffered in a draft state:
  - `draftDb` (cloned database state)
  - `draftCardOrder` (cloned card ordering)
  - `draftOffsets` (cloned position offsets)
- **UI Bar**: A floating bottom bar appears when `hasChanges` is true:
  - Display: _"⚠️ Unsaved changes in visual draft."_
  - Button `[ Discard All ]`: promps confirm -> resets draft state to saved state.
  - Button `[ Save Changes ]`: prompts confirm -> commits draft state to main database state, writing to `localStorage` and outputting success telemetry logs.

---

## Proposed Changes

### [apps/mvp-demo](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/apps/mvp-demo)

#### [MODIFY] [App.tsx](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/apps/mvp-demo/src/App.tsx)

- Add draft states: `draftDb`, `draftCardOrder`, `draftOffsets`, and selection coordinates state.
- Add marquee drag handlers (`onMouseDown`, `onMouseMove`, `onMouseUp`) to the canvas container.
- Add bounding-rect overlapping algorithm to calculate intersected graph nodes.
- Add floating AI agent popup layout positioned relative to marquee coordinates.
- Implement free relative offset dragging on handles.
- Append the bottom Save/Discard transaction bar with confirmation dialogues.

#### [MODIFY] [index.css](file:///Users/nilaymathur/Desktop/Personal/untitled%20folder/apps/mvp-demo/src/index.css)

- Add styles for the selection marquee box.
- Add styles for the floating AI context popup menu and the transaction bar.

---

## Verification Plan

### Manual Verification

- Run Vite dev server.
- Switch to **Preview Mode**: verify canvas drag-select is inactive.
- Switch to **Edit Mode**:
  - Drag to select the Banner text. Verify selection box is visible, pencil icon appears, and floating AI popup shows up near the header.
  - Edit text inline or type an AI prompt. Verify that changes are shown on canvas but the bottom bar says _"Unsaved changes in visual draft"_.
  - Grab the drag handle of the User Info card, move it around, and verify it translates visually on the screen.
  - Click **Discard Changes** and verify layout/text reverts.
  - Drag-select again, execute edits/movement, click **Save Changes**, confirm the dialog, and refresh the browser. Verify that edits persist.
