# VisualEngine SaaS Dashboard UI Architecture

This document defines the layout, page designs, and navigation models for the **VisualEngine SaaS Dashboard** (`apps/studio`). The interface is designed following high-fidelity, command-driven patterns inspired by **Vercel** and **Linear**—utilizing ultra-fine borders (0.5px), high-contrast monochrome design tokens, command menu integration, and real-time state feedback.

---

## 1. Grid Layout & Core Navigation Shell

The dashboard uses a persistent grid layout, dividing the application into a collapsible sidebar, a top breadcrumb navigation bar with global search, and a scrollable content canvas.

```
+-----------------------------------------------------------------------------------+
|  [VE Logo]  /  My Organization  /  [Project Selector v]          [Search Cmd+K] (?)|
+-------------------+---------------------------------------------------------------+
|  SIDEBAR          |  BREADCRUMBS: Projects > Marketing-Site > Settings            |
|                   +---------------------------------------------------------------+
|  - Projects       |                                                               |
|  - Deployments    |  MAIN CONTENT CANVAS                                          |
|  - Graph Explorer |                                                               |
|  - Storage        |  [ Page-Specific Cards, Stats, Data Tables, or Workspaces ]    |
|  - AI Assistant   |                                                               |
|  - Analytics      |                                                               |
|  - Team & Roles   |                                                               |
|  - Billing        |                                                               |
|  - Audit Logs     |                                                               |
|  - Settings       |                                                               |
+-------------------+---------------------------------------------------------------+
|  User Profile (v) |  Status: Edge Network Online [OK]                 v1.0.4      |
+-------------------+---------------------------------------------------+-----------+
```

### Global Command Menu (`Cmd + K` or `Ctrl + K`)

Like Linear, a floating dialog overrides the interface when triggered:

- **Actions**: "Create New Project", "Configure Storage Provider", "Audit Recent PRs", "View Live Graph".
- **Navigation**: Jump immediately to any page, workspace branch, or specific component file.

---

## 2. Page-by-Page UI/UX Specifications

### 1. Projects Dashboard

- **UI Design**: A card grid listing connected code repositories.
- **Metadata displayed**:
  - Git repository name (with active GitHub integration badge).
  - Active branches (e.g., `main`, `staging`, `dev`).
  - Metadata Graph Status (e.g., `Healthy: 124 Components mapped`).
  - Edge Sync Status: `Active (24 dynamic overrides live)`.
- **UX Action**: Clicking a project opens the Visual Editor workspace.

---

### 2. Deployments Log

- **UI Design**: Linear timeline similar to Vercel's deployment log.
- **Key Metrics**:
  - Status (e.g., `Ready`, `Building`, `Failed`).
  - Branch and Commit Hash (linked directly to GitHub).
  - Preview URL link.
  - Time elapsed and bundle weight metadata.
- **UX Action**: Detailed logs view for tracking CI/CD execution outputs.

---

### 3. Visual Editor Canvas

- **UI Design**: The Figma-style interactive workspace (detailed in `editor_design.md`).
- **Panels**: Left navigator tree, Center sandboxed browser viewport, Right layout/typography properties inspector.
- **Features**: Live cursor overlays for concurrent editors, inline text boxes, drag-and-drop handles.

---

### 4. Metadata Graph Explorer

- **UI Design**: An interactive 2D node-link diagram rendering the dependency graph of React components and storage hooks.

```
[Search node...] (Select Component v)

     (Page Container)
           |
     (Hero Section) ----------- [process.env.TITLE] (Env Var)
      /          \
  (Header)     (CTA Button)
                  |
            [users.clicks] (PostHog Event Tracker)
```

- **UX Action**: Hovering nodes displays source code definitions, type schemas, and execution statistics. Excellent for tracing why an input binds to a specific SQL table or translation key.

---

### 5. Storage Providers Configuration

- **UI Design**: Card grid showing active storage connectors.
- **Sections**:
  - **React Source Files**: Target local code directories.
  - **Database Connectors**: Active Prisma / Supabase instances showing query limits and connection strings.
  - **CMS APIs**: Contentful/Sanity integrations with API credentials status.
  - **Localization Catalog**: i18n JSON paths.
- **UX Action**: Clicking "Add Provider" opens a wizard template to insert API keys and validation rules.

---

### 6. AI Assistant Panel

- **UI Design**: Multi-column split interface.
- **Left Column**: System Prompts configurations and Custom Styling Instructions (e.g. _"Never use plain blue; always use company brand indigo hex"_).
- **Right Column**: LLM Model selector (Claude 3.5 Sonnet, Gemini Pro, Custom fine-tuned models) and safety guardrail settings (contrast ratios, HTML sanitation rules).

---

### 7. Version History & Commit Review

- **UI Design**: Standard commit-log interface.
- **Features**:
  - Visual Diffing: Side-by-side snapshot comparison of styling overrides.
  - Code Diffing: Color-coded git changes (`+` and `-` additions).
  - Commit Rollback Button: Instantly reverts the codebase to selected versions.

---

### 8. Analytics & Performance Dashboard

- **UI Design**: Metric charts rendering real-time performance indicators:
  - Edge API response latency (p99 distributions).
  - Cache hit rate percentages (Cloudflare KV vs Origin requests).
  - Frequency of visual mutations by user / team member.
  - Core Web Vitals impacts (LCP, FID, CLS scores of compiled pages).

---

### 9. Team Roster (Users & Permissions)

- **UI Design**: Spreadsheet-like data grid.
- **Roles Available**:
  - `Owner`: Full write permissions to code, DB connections, and billing.
  - `Developer`: Manages code imports, storage hooks, and compiler scopes.
  - `Designer`: Visual layout edits, color tuning, design tokens editing.
  - `Content Editor`: Text edits and asset uploads. Restricted from changing component layouts or styles.

---

### 10. Billing & Usage Metrics

- **UI Design**: Visual usage bars charting monthly usage against tier limits.
- **Metrics**:
  - AST compilation runs.
  - AI tokens consumed.
  - Edge API bandwidth.
  - Active users count.

---

### 11. Audit Logs (SOC-2 Compliance)

- **UI Design**: A read-only event table.
- **Columns**:
  - **Event**: e.g., `PROVIDER_DELETED`, `VISUAL_PR_CREATED`.
  - **Actor**: User email and IP address.
  - **Target File**: File path or database reference.
  - **Timestamp**.

---

### 12. Workspace Settings

- **UI Design**: Sidebar-in-sidebar interface.
- **Settings sections**:
  - Git Provider Linkages (GitHub App authorization status).
  - Webhook Triggers: Trigger actions when visual changes publish.
  - Environment Variables overrides.
  - Developer Tokens (REST API access credentials).
