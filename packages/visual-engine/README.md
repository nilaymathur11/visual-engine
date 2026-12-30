<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nilaymathur11/visual-engine/main/.github/assets/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/nilaymathur11/visual-engine/main/.github/assets/logo.svg" />
    <img alt="VisualEngine" src="https://raw.githubusercontent.com/nilaymathur11/visual-engine/main/.github/assets/logo.svg" height="44" />
  </picture>
</p>

# @visualengine/studio

[![npm version](https://img.shields.io/npm/v/@visualengine/studio.svg)](https://www.npmjs.com/package/@visualengine/studio)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://github.com/nilaymathur11/visual-engine/blob/main/LICENSE)
[![Website](https://img.shields.io/badge/Website-Live%20Docs-863bff)](https://visualengine-studio.vercel.app)

**AI-first agentic coding directly on your live website — instead of describing UI changes to a text-only IDE.**

Click any element on your live React or Next.js page, prompt the AI agent (or edit inline), and publish the change directly to your `.tsx` source file as a GitHub Pull Request — or to your database row.

```bash
pnpm add @visualengine/studio
```

Traditional AI IDEs make you describe visual changes in prose while the agent greps dozens of files and guesses which JSX element you meant. VisualEngine compiles your app into an **Application Knowledge Graph (AKG)** so the AI receives the exact selected DOM → AST node and ships clean, reviewable PRs. Your JSX stays plain JSX, and git stays the source of truth.

## Why use it

- **Point at your live site, don't grep your repo.** Click the exact element on screen and prompt the AI or edit inline. The change lands in the `.tsx` file (via GitHub PR) or in the database row when the text lives there.
- **Graph-scoped AI context.** Your app is compiled into an Application Knowledge Graph, so an agent receives only the selected elements and their bindings instead of burning tokens searching the whole repo.
- **One dependency, three imports.** A build plugin, one start call and a wrapper. Your components do not change.
- **Zero overhead in production.** With edit mode off, the page renders as before and no editor code runs.
- **Safe writes.** Text is written as a string literal, so `{process.exit(1)}` can never run. Paths, table names, values and origins are checked. Bodies are capped. Writes are rate limited per tenant.
- **Publish makes a pull request.** You get a branch and a diff. Your main branch is never written to.

## Install

```bash
pnpm add @visualengine/studio
# or
npm i @visualengine/studio
```

Peer dependencies: `react` and `react-dom` 19. `vite`, `next` and `@prisma/client` are optional: install the one your app already uses.

Everything is inside this package: the editor, the small server, the build plugins and the stylesheet. You never need to install internal `@visualengine/*` packages separately.

## Use

**1. Tag your JSX at build time.** In `vite.config.ts`:

```ts
import { vitePlugin } from "@visualengine/studio/config";

export default {
  plugins: [vitePlugin()],
};
```

**2. Start the runtime once**, in `main.tsx`:

```ts
import { bootstrapVisualEngine } from "@visualengine/studio";

bootstrapVisualEngine();
```

**3. Wrap your app root:**

```tsx
import { VisualEngine } from "@visualengine/studio";

export default function App() {
  return (
    <VisualEngine db={db} setDb={setDb} offsets={offsets} setOffsets={setOffsets}>
      <Dashboard />
    </VisualEngine>
  );
}
```

**4. Set your key** on the server, then open the page in edit mode:

```bash
VISUALENGINE_SECRET_KEY=your_key_here
# The AI prompt needs your own AI key. Nothing works without it.
VISUALENGINE_AI_API_KEY=your_ai_key_here
```

```
http://localhost:5173/?ve_edit=true
```

### Next.js Pages Router

**1. Tag your JSX at build time.** In `next.config.mjs`:

```js
import { withVisualEngine } from "@visualengine/studio/config";

export default withVisualEngine({
  // your existing Next.js config
});
```

**2. Wrap the app in `pages/_app.tsx`.** This file renders every page, so one wrapper covers all routes. Next.js accepts global stylesheets from `node_modules` here too, so import the studio stylesheet in the same file:

```tsx
import type { AppProps } from "next/app";
import { VisualEngine } from "@visualengine/studio";
import "@visualengine/studio/styles.css";

export default function App({ Component, pageProps }: AppProps) {
  return (
    <VisualEngine>
      <Component {...pageProps} />
    </VisualEngine>
  );
}
```

`VisualEngine` calls `bootstrapVisualEngine()` when it mounts, so you do not need to call it yourself. Pass `db`, `setDb`, `offsets` and `setOffsets` as in step 3 above if your pages keep that state. Then set your keys as in step 4 and open any page with `?ve_edit=true`, for example `http://localhost:3000/?ve_edit=true`.

## What you get

| Import | Use |
|---|---|
| `@visualengine/studio` | `VisualEngine` wrapper and `bootstrapVisualEngine` |
| `@visualengine/studio/config` | `vitePlugin`, `visualEnginePlugin`, `visualEngineBabelPlugin`, `withVisualEngine` (Next.js) |

## AI prompt

The floating AI prompt calls your model through the small server. The key stays on the server.

Put the key in the `.env` file at the root of your app (the same folder as `package.json`), then restart the dev server.

| Variable | Use |
|---|---|
| `VISUALENGINE_AI_API_KEY` | Your key. Required for the AI prompt. |
| `VISUALENGINE_AI_PROVIDER` | `openai` (default), `gemini` or `anthropic`. |
| `VISUALENGINE_AI_BASE_URL` | Another OpenAI-compatible address, e.g. a local model. |
| `VISUALENGINE_AI_MODEL` | The model name. The default is set for you. |

Without a key the route answers `AI is not configured` and changes nothing.

### Models

Two API shapes work: OpenAI `chat/completions` and Anthropic `messages`.

| Provider | `VISUALENGINE_AI_PROVIDER` | `VISUALENGINE_AI_BASE_URL` | Models | Default |
|---|---|---|---|---|
| OpenAI | `openai` | empty | `gpt-4.1-mini`, `gpt-4.1`, `gpt-6.2-sol`, `gpt-6.3-astra` | `gpt-4.1-mini` |
| Google Gemini | `gemini` | empty | `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` |
| Anthropic | `anthropic` | empty | `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5` | `claude-haiku-5-5` |
| OpenRouter | `openai` | `https://openrouter.ai/api/v1` | any OpenRouter id | none |
| Ollama | `openai` | `http://127.0.0.1:11434/v1` | a model you pulled | none |
| LM Studio | `openai` | `http://127.0.0.1:1234/v1` | the model you loaded | none |

A cheap, fast model is enough.

## Requirements

- React 19 or newer
- A Vite or Next.js app
- Node 20 or newer on the machine that runs the small API server

## Links

- Full guide, with every step and every safety rule: [README.md](https://github.com/nilaymathur11/visual-engine/blob/main/README.md)
- Beginner guide: [README-SIMPLE.md](https://github.com/nilaymathur11/visual-engine/blob/main/README-SIMPLE.md)
- Report a security problem: [SECURITY.md](https://github.com/nilaymathur11/visual-engine/blob/main/SECURITY.md)

## License

MIT
