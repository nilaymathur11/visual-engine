# Contributing to VisualEngine

Thank you for your interest in contributing to **VisualEngine**! We welcome bug reports, feature suggestions, documentation improvements, and pull requests from the community.

Please read our [Code of Conduct](CODE_OF_CONDUCT.md) before participating.

---

## Finding a First Issue

New contributors can pick up beginner-friendly tasks labeled `good first issue`:
https://github.com/nilaymathur11/visual-engine/labels/good%20first%20issue

To verify your environment, run the core package tests:

```bash
pnpm --filter @visualengine/core test
```

---

## Development Setup

### Prerequisites

- **Node.js**: `>= 20`
- **pnpm**: `9.1.0` (recommended via Corepack: `corepack enable`)

### 1. Fork & Clone

```bash
git clone https://github.com/<your-username>/visual-engine.git
cd visual-engine
```

### 2. Install Dependencies

```bash
pnpm install
```

### 3. Environment Variables

If you are running apps or database packages locally, copy `.env.example` to `.env` (or `.env.local`) and fill in any required local values. Never commit `.env` files or secrets.

---

## Common Commands

This repository is a **Turborepo** monorepo using **pnpm workspaces**:

| Command | Description |
| :--- | :--- |
| `pnpm build` | Build all packages and apps via Turborepo |
| `pnpm test` | Run unit tests (Vitest) across packages |
| `pnpm lint` | Run ESLint across all workspaces |
| `pnpm format` | Format code with Prettier |
| `pnpm --filter @visualengine/mvp-demo dev` | Start the MVP Demo Studio locally |
| `pnpm --filter @visualengine/dashboard dev` | Start the Dashboard app locally |
| `pnpm --filter visual-engine build` | Build the one published package (bundles the 9 private ones) |

### What gets published

Only `packages/visual-engine` goes to npm. The other 9 packages carry `"private": true`, and the `visual-engine` build copies them inside itself. Do not remove that flag, and do not add `@visualengine/*` to the dependencies of the published package: the user must install one name only.

### Pre-Commit Hooks

This repo uses **Husky** to run `pnpm turbo run lint test build` before commits. Make sure your changes pass lint, tests, and build before pushing.

---

## Making Changes & Submitting a Pull Request

1. **Create a branch** from `main`:
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. **Keep changes focused**: Small, well-scoped PRs are easier to review and merge.
3. **Add or update tests** for new functionality or bug fixes (`packages/*/src/*.test.ts`).
4. **Update documentation** if you change public APIs, CLI flags, or configuration options.
5. **Run checks locally**:
   ```bash
   pnpm lint && pnpm test && pnpm build
   ```
6. **Add a Changeset** (if modifying publishable packages):
   ```bash
   pnpm changeset
   ```
7. **Open a Pull Request** against `main` and fill out the PR template checklist.

---

## Reporting Bugs & Requesting Features

- **Bugs**: Use the [Bug Report](.github/ISSUE_TEMPLATE/bug_report.yml) template and include reproduction steps, expected vs. actual behavior, and your Node/pnpm/OS versions.
- **Features**: Use the [Feature Request](.github/ISSUE_TEMPLATE/feature_request.yml) template and describe the problem you are trying to solve.
- **Questions & Ideas**: Use [GitHub Discussions](https://github.com/nilaymathur11/visual-engine/discussions) for general Q&A and architectural discussions.
- **Security Vulnerabilities**: Do **not** open a public issue. See [SECURITY.md](SECURITY.md).
