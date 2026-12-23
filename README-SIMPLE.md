# VisualEngine — the simple guide

This file explains the project like you are five years old.

---

## 1. What is this project?

Think of a web page you built. You want to change one word on it.
Today you open the code file, find the word, change it, save, and wait.

VisualEngine lets you click the word on the page and type a new one.
Then it saves the change in the right place for you:

- **In the code file** — the real `.tsx` file on your disk, so the change is in git like any other edit.
- **In the database** — the text lives in a table, so one change shows on every page for every user.

There are two halves:

1. **The studio** — the overlay you see in the browser (top bar, sidebar, click targets).
2. **The small server** — it runs inside the dev server and does the careful work: check who you are, check the path, check the text, write the file, write the row.

The server half is the part that must be safe at big scale, because it writes files and database rows for many people. Most of this repo is about that half.

### Use it in your own app

You install **one** package from npm, in your app folder (the folder with your `package.json`):

```bash
npm install visual-engine
# or
pnpm add visual-engine
```

That one package holds everything: the studio, the small server, the plugins and the styles. You never install a name that starts with `@visualengine/`. Those names only exist inside this repo.

---

## 2. Words you will see

| Word                      | What it really means                                                                                     | Like…                                                     |
| ------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| **Monorepo**              | One git repo that holds many small projects.                                                             | One big house with many rooms.                            |
| **Package**               | One small project inside the repo, with its own `package.json`.                                          | One room with its own door.                               |
| **Workspace**             | pnpm's word for "these folders are packages of one repo".                                                | The list of rooms on the door.                            |
| **pnpm**                  | The tool that installs libraries and links the packages.                                                 | The moving truck that brings the boxes.                   |
| **Turborepo** ("turbo")   | The tool that runs `build` and `test` in every package, in the right order, and remembers the result.    | A foreman who tells each worker what to do first.         |
| **TypeScript**            | JavaScript with types. A type says "this is a text, not a number".                                       | Labels on boxes so you do not put soup in the tool box.   |
| **React**                 | The library that draws the page from small pieces called components.                                     | Lego bricks that snap together.                           |
| **JSX / TSX**             | The HTML-like text inside React code, e.g. `<h1>Hello</h1>`.                                             | The picture on the Lego box.                              |
| **AST**                   | "Abstract Syntax Tree". A tree of the code's structure, made by a parser.                                | The same picture, but as a plan of bricks.                |
| **Babel / SWC**           | Tools that read code into an AST and write it back out.                                                  | A machine that takes apart the Lego and rebuilds it.      |
| **Node.js**               | The program that runs JavaScript outside a browser, on your computer.                                    | The motor that spins the machine.                         |
| **Vite**                  | The dev server for the demo app. It serves the page and reloads it fast.                                 | The tap that pours the page into the browser.             |
| **Dev server**            | The local server you start with `pnpm dev`. It only runs while you work.                                 | A toy kitchen, not the real restaurant.                   |
| **API route**             | A URL the studio calls to ask the server to do something.                                                | A service window.                                         |
| **token** (session token) | A short note, signed by the server, that says "this person may edit". It stops working after 15 minutes. | A wristband for the party.                                |
| **HMAC**                  | A way to sign a note with a secret, so nobody can fake it.                                               | A wax stamp only you can press.                           |
| **tenant**                | One customer's space. Their rows and their files stay apart from other customers'.                       | Your own drawer with your name on it.                     |
| **idempotency**           | Sending the same request twice has the same effect as once.                                              | Pressing the lift button five times still opens one door. |
| **rate limit**            | A cap on how many requests one client may send per minute.                                               | One scoop of ice cream per kid, per minute.               |
| **PostgreSQL** (Postgres) | A real database. It keeps rows in tables on disk.                                                        | A very tidy cupboard with labelled shelves.               |
| **Prisma**                | The tool that describes the tables in code and talks to Postgres.                                        | The list of shelves, plus the hands that fetch.           |
| **Redis**                 | A fast memory store. Here it holds a cache that can be cleared at once.                                  | A whiteboard you can wipe.                                |
| **Docker**                | A box that runs Postgres and Redis for you on your computer.                                             | A lunch box with the food already inside.                 |
| **Vitest**                | The tool that runs the tests.                                                                            | The teacher who checks the homework.                      |
| **AI key**                | A secret word you get from an AI company. The server uses it to ask the AI for an answer.                 | A key to the library. Only the librarian takes you in.    |
| **AI provider**           | The company or program that runs the AI.                                                                 | The librarian.                                             |
| **test**                  | A small program that calls your code and says "this answer must be this".                                | A question with the answer on the back.                   |

---

## 3. Where everything lives

```
visual-engine/
├── apps/
│   ├── mvp-demo/        The demo app you open in the browser (Vite + React).
│   └── docs/            The docs site (small markdown build).
├── packages/
│   ├── core/            The studio UI + the small API server. Most work is here.
│   ├── provider-react/  Reads React code, tags each element, finds DB bindings.
│   ├── provider-nextjs/ Reads the Next.js folders to find routes and pages.
│   ├── graph-core/      The graph shapes (nodes, edges) and the compile registry.
│   ├── sdk-runtime/     Browser helpers: secure channel, undo/redo history.
│   ├── schema/          Prisma schema, migrations, seed script.
│   ├── shared/          Logger and guardrails used by many packages.
│   ├── types/           Shared TypeScript types, e.g. the studio context.
│   ├── database/        Database access and the licence check.
│   └── visual-engine/   The only package we publish. The build copies the other 9 inside it.
├── docker-compose.yml   Postgres + Redis, for the database path.
├── turbo.json           Build/test order and caching rules.
├── visualengine.config.json   Tenant, git, cache settings.
├── .env.example         Every setting the server reads, with notes.
└── README.md            The long technical README.
```

Inside `packages/core/src/`:

| Folder        | Holds                                                          |
| ------------- | -------------------------------------------------------------- |
| `components/` | The studio UI: top bar, sidebar, canvas, overlay, edit button. |
| `server/`     | The API: routes, security checks, tokens, metrics, tests.      |
| `config/`     | Reads the settings and the `.env` values.                      |
| `db-sync/`    | Talks to Postgres and Redis.                                   |
| `sync/`       | Git publish, override registry, pull requests.                 |
| `hooks/`      | React hooks used by the studio.                                |

---

## 4. One edit, step by step

1. You open `http://localhost:5173/?ve_edit=true&ve_secret=YOUR_KEY`.
2. A Vite plugin runs on the HTML and calls the server. The server checks the key. If the key is good, it puts `window._ve_edit_authorized = true` into the page head.
3. The studio reads that flag. With the flag, the studio shows itself. Without it, no studio.
4. The studio asks `POST /api/visualengine/auth` for a session token. It sends the key once.
5. The studio loads `GET /api/visualengine/config` and `GET /api/visualengine/db` **with the token**, not the key.
6. You click a heading and type new words.
7. If the words are plain text, the studio calls `POST /api/visualengine/save`. The server checks the table name, the column name and the text, then writes one row inside one transaction.
8. If the words live in the code file, the studio calls `POST /api/visualengine/mutate-code`. The server checks the file path, parses the file, swaps the text as a **string literal** (so `{...}` cannot become code), writes the file, and returns a hash.
9. Later you press Publish: `POST /api/visualengine/publish`. It either promotes the change locally, or makes a branch and opens a pull request on GitHub.

Images and links use the same file step. The server allows only `http://`, `https://`, `mailto:`, `/path` and `#anchor` links. It refuses `javascript:` and `data:` links. Color changes write a hex color to the file. The **History** panel can undo back to an earlier change. The tree search box filters by tag, text or id.

When the AI sends changes, a panel shows each change first. Press **Accept** to apply one row, or **Reject** to drop it. Press **Close** to apply nothing. If the element changed while the panel is open, the row says `Element changed, refresh`. The **Ask** tab asks a question and shows the answer; it does not change the page. **Undo last prompt** undoes every change from one AI prompt in one step. **Settings** lists the AI providers and models the server allows.

**Settings** also has a **Your name** box. Your name is saved in this browser. It shows on each edit log line, each History row, each saved draft and in the pull request text.

In the Inspector you can press **Lock element**. Only **Admin** and **Owner** can do this. A locked element will not change by double-click, popup edit, AI edit or drag. The server also says no when a saved or published change touches a locked element.

You can also add short comments on the selected element (300 characters max). A small comment marker shows on the element. The Publish dialog lists the comments, and the comments go into the pull request text. After a good publish, the comments are cleared. If you press Discard, the comments go away with the draft.

After you publish, the top bar shows the pull request link and a **Revert PR** button. Press it and confirm. The server looks up the last published pull request for your workspace. It makes a new branch from that pull request's base branch, puts the old files back, and opens a revert pull request. It only touches the files from that publish. It says no if the file changed again after the publish, or if the pull request is already merged or closed. The old file content and hashes stay on the server in the `visualengine_publishes` table (or in memory when Postgres is offline).

On your first edit-mode visit, a short tour shows 4 steps: click an element, edit it, undo the change, and publish. Press **Next** and **Back** to move. Press **Skip**, **Done** or Escape to close it. The tour stays closed after that, because the browser stores a small flag named `ve_tour_done`.

The top bar also has a **Setup** button. It opens a 3-step panel. Step 1 asks for your repository URL and GitHub token. Step 2 asks for your AI provider and key. Step 3 saves the values and runs two checks: the GitHub check and one small AI call. If a value is missing, the panel says which field is wrong. On localhost, the values go into your `.env` file. The server reply and the logs never show your token or key. On a deployed site the server may not be able to write `.env`, so the panel shows the values for you to copy into your server `.env` file.

**Settings** and the setup wizard have a **Copy setup prompt** button. It copies one plain text block with the install steps, the environment variable names and a config example. You can paste it into another AI tool. It never contains a real key or token.

Every write route does the same checks first: same origin, rate limit, valid token, safe path, safe text, safe SQL names.

---

## 5. Why each tool is here

| Tool               | Why we use it                                                                                                                                                  |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **pnpm**           | It links the 10 local packages with `workspace:*`, so the demo uses the source code of every package without publishing. It also saves disk.                   |
| **tsup**           | It packs the 9 internal packages into the one `visual-engine` build. A user installs one name, not ten.                                                        |
| **Turborepo**      | One command builds and tests every package in order, and skips work that did not change.                                                                       |
| **TypeScript**     | Most bugs here are wrong shapes: a number where a text goes, a missing field. Types catch them before the app runs.                                            |
| **React**          | The studio is UI. React lets us render the overlay from small parts.                                                                                           |
| **Babel**          | We must edit code without breaking it. Babel gives us the AST, so we change one node and regenerate the file. Text goes in as a string literal, never as code. |
| **SWC**            | A faster parser for big repos, used to scan files for the graph.                                                                                               |
| **Vite plugin**    | The dev server already sees every request. Hooking into it means the API needs no extra port and no extra process.                                             |
| **Node `http`**    | The routes are small. A full web framework would add weight and hide the details.                                                                              |
| **HMAC tokens**    | We do not want the licence key in every request. A signed, 15-minute token limits the damage if it leaks.                                                      |
| **Postgres**       | Edits must survive a restart and be visible to every user. That is a table, not a browser.                                                                     |
| **Prisma**         | It keeps the table shapes in one file and generates typed queries.                                                                                             |
| **Redis**          | After a change, cached pages must be cleared fast. Redis holds the key list.                                                                                   |
| **Docker Compose** | New developers get Postgres and Redis with one command, the same version every time.                                                                           |
| **Vitest**         | It runs in the same TypeScript world as the code, and needs no build step for tests.                                                                           |

---

## 5b. Turn on the AI (you add your own key)

The floating AI prompt in the studio needs an AI key. This project is open source, so no key comes with it. **You add your own.**

Without a key, the prompt says `AI is not configured` and changes nothing. That is on purpose: it never pretends to work.

1. Install the package: `npm install visual-engine`.
2. Make an account at an AI company and copy your API key.
3. Open the `.env` file in your app root (the same folder as `package.json`).
   In this repo the file is `apps/mvp-demo/.env`.
4. Add this line:

```bash
VISUALENGINE_AI_API_KEY=your_key_here
```

5. Restart the dev server. It reads `.env` only when it starts.

Other settings are optional. Set them only if you need them:

| Setting                    | What it does                                                       |
| -------------------------- | ------------------------------------------------------------------ |
| `VISUALENGINE_AI_PROVIDER` | `openai` (default), `gemini` or `anthropic`.                       |
| `VISUALENGINE_AI_BASE_URL` | Another address that speaks the same language, e.g. a local model. |
| `VISUALENGINE_AI_MODEL`    | Which model to use. Default is set for you.                        |

### Which AI models we support

We speak two API shapes: OpenAI `chat/completions` and Anthropic `messages`.
Any model from a provider that uses one of these shapes works.

| Company | `VISUALENGINE_AI_PROVIDER` | Model names for `VISUALENGINE_AI_MODEL` | Default |
| ------- | -------------------------- | --------------------------------------- | ------- |
| OpenAI | `openai` | `gpt-4.1-mini`, `gpt-4.1`, `gpt-6.2-sol`, `gpt-6.3-astra` | `gpt-4.1-mini` |
| Google Gemini | `gemini` | `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` |
| Anthropic (Claude) | `anthropic` | `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5` | `claude-haiku-5-5` |
| BytePlus ModelArk | `openai` | the endpoint id from your console | none |
| OpenRouter | `openai` | any OpenRouter id, e.g. `openai/gpt-4.1-mini` | none |
| Ollama (on your machine) | `openai` | a model you pulled, e.g. `llama3.1` | none |
| LM Studio (on your machine) | `openai` | the model you loaded | none |

For the last four rows you also set `VISUALENGINE_AI_BASE_URL`:

| Company | `VISUALENGINE_AI_BASE_URL` |
| ------- | -------------------------- |
| OpenAI | leave empty |
| Google Gemini | leave empty |
| Anthropic | leave empty |
| BytePlus ModelArk | the ModelArk endpoint address |
| OpenRouter | `https://openrouter.ai/api/v1` |
| Ollama | `http://127.0.0.1:11434/v1` |
| LM Studio | `http://127.0.0.1:1234/v1` |

A cheap, fast model is enough. The model only sends back a short list of changes.
If the model name is wrong, you see the provider's error in the studio log. Nothing gets written.

What happens when you use it:

1. You drag a box over the page and type your words.
2. The page sends your words and **only the selected elements** to the server.
3. The server calls the AI with its own instructions. The key stays on the server.
4. The server keeps only safe changes, and only for the elements you selected.
5. A change to a database value goes to the database. A change to a code value goes to the `.tsx` file.

You can see each step in the studio log: `[AI] Sending ... element(s)`, then `[AI] ... change(s) applied`.

---

## 6. Run it on your computer

You need Node 20 or newer, and pnpm 9.

```bash
# 1. Install everything once
pnpm install

# 2. Make your env file
cp .env.example apps/mvp-demo/.env
#    then set VISUALENGINE_SECRET_KEY to a key you choose, e.g. VE_TEST_KEY_2026

# 3. Build the packages (the demo reads packages/core/dist)
pnpm build

# 4. Start the demo app
cd apps/mvp-demo && pnpm dev --port 5173 --strictPort
```

Open `http://localhost:5173/?ve_edit=true&ve_secret=VE_TEST_KEY_2026`.

The database is **optional**. With no `DATABASE_URL`, the server uses memory and the demo still works. To use Postgres and Redis:

```bash
docker compose up -d postgres redis
pnpm db:setup      # create tables, add demo rows
```

After you change code in `packages/core`, do this or the browser keeps old code:

```bash
pnpm build
rm -rf apps/mvp-demo/node_modules/.vite
# restart the dev server
```

---

## 7. Tests: what, how, and where to add them

### 7.1 What a test is

A test is a small function that calls your code and checks the answer.
`expect(a).toBe(b)` means "I expect `a` to be `b`".

We use **Vitest**. The words you need:

- `describe("name", ...)` — a group of tests, like a chapter.
- `it("does a thing", ...)` — one single test.
- `expect(...)` — the check. If the check fails, Vitest shows a red line.

### 7.2 Where we keep them

**Rule: the test file sits next to the code it tests, in the same folder.**
The name is the source file name plus `.test.ts`.

| Code file                              | Its test file                                  |
| -------------------------------------- | ---------------------------------------------- |
| `packages/core/src/server/security.ts` | `packages/core/src/server/security.test.ts`    |
| `packages/core/src/server/metrics.ts`  | tested inside `security.test.ts`               |
| `packages/provider-react/src/index.ts` | `packages/provider-react/src/provider.test.ts` |

No `tests/` folder. No config file. Vitest finds every `*.test.ts` by itself.

Tests exist today in: `packages/core`, `packages/provider-react`, `packages/provider-nextjs`, `packages/sdk-runtime`.

### 7.3 One rule to make a test run

Turborepo runs the test only if that package has a `test` script.
Open the package's `package.json` and check these two lines:

```json
{
  "scripts": { "test": "vitest run" },
  "devDependencies": { "vitest": "^1.6.0" }
}
```

If the package has both, `pnpm test` will run it. If not, add them, then run `pnpm install`.

### 7.4 How to run them

```bash
pnpm test                                     # every package (turbo)
pnpm --filter @visualengine/core test         # one package
pnpm --filter @visualengine/core test security.test.ts   # one file
cd packages/core && npx vitest               # watch mode, re-runs on save
```

`vitest run` runs once and exits. Plain `vitest` watches your files.

### 7.5 How to add your own test — step by step

1. Pick the function you want to protect. Say you want to check `sanitizeText` in `packages/core/src/server/security.ts`.
2. In the **same folder**, make a file `security.test.ts` (or add to it if it exists).
3. Import the function and the Vitest words.
4. Write one `describe`, then one `it` per behaviour: one test for the good case, one for the bad case.
5. Run `pnpm --filter @visualengine/core test`.

Copy this shape:

```ts
import { describe, it, expect } from "vitest";
import { sanitizeText } from "./security";

describe("sanitizeText", () => {
  // Happy path: normal words must pass.
  it("keeps normal words", () => {
    expect(sanitizeText("Hello world").value).toBe("Hello world");
  });

  // Sad path: a break must be blocked.
  it("rejects a NUL byte", () => {
    expect(sanitizeText("bad\u0000text").ok).toBe(false);
  });
});
```

### 7.6 Rules we follow in tests

- **No database, no Redis, no network.** Tests must pass on a fresh machine. Use real temp folders (`fs.mkdtempSync`) and delete them after.
- **One idea per test.** If a test fails, its name should tell you what broke.
- **Test the reason, not the wording.** Check `ok === false`, not the full error text.
- **A bug gets a test first.** Write the test that fails, then fix the code. The test stays as a guard.

### 7.7 What the current tests protect

| Test file                                                 | Protects                                                                                                                                                         |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/server/security.test.ts`               | Path escape (`../`, symlink, `/tmp/ve-app-evil`), text/class/style cleaning, origin check, rate limit, idempotency, metrics, token signing and expiry, `sha256`. |
| `packages/core/src/server/VisualEngineServerCore.test.ts` | `veId` parsing, code edits by line/column and by `data-ve-id`, "dangerous text stays a string", the localhost licence check.                                     |
| `packages/provider-react/src/provider.test.ts`            | Babel tagging plugin, DB binding scan, graph nodes and edges, guardrails, licence errors, SWC parse.                                                             |
| `packages/sdk-runtime/src/index.test.ts`                  | Undo/redo history, JSON patch, secure channel key check.                                                                                                         |

---

## 8. Test the running app by hand

Start the demo first (part 6). Then:

```bash
# 1. Is the server alive? Always 200, no key needed.
curl -i http://localhost:5173/api/visualengine/health

# 2. Is it ready for real traffic? 200 with Postgres, 503 without.
curl -i http://localhost:5173/api/visualengine/ready

# 3. What has it counted so far?
curl -s http://localhost:5173/api/visualengine/metrics

# 4. Get a session token (use your own key)
curl -s -X POST http://localhost:5173/api/visualengine/auth \
  -H 'Content-Type: application/json' \
  -d '{"secretKey":"VE_TEST_KEY_2026"}'

# 5. Call a read route with only the token, no key
curl -i http://localhost:5173/api/visualengine/config -H 'x-ve-token: PASTE_TOKEN_HERE'

# 6. Try to break it: a path that climbs out, and a table name that is SQL
curl -s -X POST http://localhost:5173/api/visualengine/mutate-code \
  -H 'Content-Type: application/json' \
  -d '{"filePath":"../../etc/passwd.tsx","veId":"x","text":"hi","secretKey":"VE_TEST_KEY_2026"}'
curl -s -X POST http://localhost:5173/api/visualengine/save \
  -H 'Content-Type: application/json' \
  -d '{"table":"settings; DROP TABLE user","column":"bannerText","value":"hi","secretKey":"VE_TEST_KEY_2026"}'
```

Then, in the browser:

- Open `?ve_edit=true&ve_secret=VE_TEST_KEY_2026` → the studio shows.
- Click Preview → the studio hides, a small **Edit Mode** pill shows → click it → the studio comes back.
- Open the page with no query string → no studio, no pill.
- Click a heading, type new words, press Save → check the file or the row.
- Press Undo → the old words come back.

---

## 9. Safety rules the server follows, and why

| Rule                                                       | Why                                                                                                                   |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Check the path with `path.relative`, then with `realpath`  | `replace("../", "")` is easy to beat. `path.relative` plus `realpath` also stops symlinks that point outside the app. |
| Only allow `.tsx`, `.ts`, `.jsx`, `.js`, `.css`            | A wrong extension can overwrite a script or a key file.                                                               |
| Write text as a **string literal**                         | If we wrote raw text, a user typing `{process.exit(1)}` would run code on the server.                                 |
| Clean class names and style keys                           | Text goes into JSX. A `"` or `{` there can break the file or inject an attribute.                                     |
| Check the `Origin` header                                  | Another website must not drive your editor while you are logged in. This is CSRF protection.                          |
| Rate limit each tenant and IP                              | One broken client must not fill the disk or the database.                                                             |
| Sign a token with HMAC and a short life                    | The licence key stays out of every request. A leaked token dies in 15 minutes.                                        |
| Validate the table and column name, then quote them        | Values are passed as parameters, but a table name cannot be. So we allow only `[a-zA-Z0-9_]` and wrap it in quotes.   |
| One transaction per save (BEGIN / COMMIT / ROLLBACK)       | A save must not leave half a change in the database.                                                                  |
| Remember an idempotency key                                | A double click or a retry must not write twice.                                                                       |
| Compare a file hash before publish                         | If the file changed since you looked, the publish stops instead of overwriting someone.                               |
| Cap each body at 256 KB (`onJsonBody`)                     | A 2 GB body would fill memory and stop the server for everyone.                                                       |
| Accept one JSON object, nothing else                       | An array or a broken body is rejected before any handler runs.                                                        |
| Accept only plain column values                            | A string, number, boolean or null reaches SQL. An object or an array cannot.                                          |
| Check the tenant inside the token                          | A token signed for tenant A must not open tenant B.                                                                   |
| Keep the licence key in memory, not in `sessionStorage`    | Any script on the page can read `sessionStorage`. A key in memory dies with the tab.                                  |
| Compare origins by parsed host, not by substring           | `endsWith`/`includes` would accept `evil-localhost.com`. The channel compares the real host name.                     |
| Keep the `*` licence domain off by default                 | A key marked `*` works on any site. It now needs `VISUALENGINE_ALLOW_WILDCARD_DOMAIN=true`.                           |
| Require `x-ve-admin-secret` to create a licence            | Without it, anyone who finds `/api/register` can mint free keys.                                                      |
| Send `nosniff`, `DENY`, `no-referrer`, `no-store`          | These headers stop MIME sniffing, framing and caching of API replies.                                                 |
| Redact `secret`, `token`, `password`, `apikey` from config | A key pasted into `visualengine.config.json` never reaches the browser.                                               |
| Keep database errors in the log, not in the reply          | A SQL message can name tables and columns.                                                                            |
| Log only the first 8 characters of a key                   | A full key in a log file is a leaked key.                                                                             |
| Return HTTP 401 on a failed auth                           | A monitor or a proxy can see a denied call. A 200 with an error body looks like success.                              |
| Send the key in `x-ve-key`, not in the URL                 | A URL is copied into access logs, browser history and the `Referer` header. The studio sends a header now.            |
| Keep the AI key on the server                              | A key in the browser is a key anyone can steal. The browser asks the server, and the server asks the AI.               |
| Send only the selected elements to the AI                  | The model gets a small list, not your repo. That costs less and touches nothing you did not select.                    |
| Drop an AI edit for an element you did not select          | A model can invent an id. An invented id must never change a file.                                                     |
| Clean AI text like any other edit                          | The answer comes from outside. It gets the same checks as a typed word.                                                |

---

## 10. Turn on the real Postgres, Redis and GitHub paths

By default the demo runs with no database and no Redis. To test the real paths, do the four steps below.

### 10.1 Add the settings in the right file

The dev server runs inside `apps/mvp-demo`, so it reads **`apps/mvp-demo/.env` only**.
The root `.env` is **not** read by the dev server. This is the most common reason a value "does nothing".

Add these lines to `apps/mvp-demo/.env`:

```bash
# Postgres and Redis (the docker-compose.yml starts both)
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/visualengine
REDIS_URL=redis://localhost:6379

# GitHub publish (fine-grained token)
GITHUB_REPO_URL=https://github.com/YOUR_NAME/YOUR_REPO.git
GITHUB_TOKEN=github_pat_xxxxxxxxxxxxxxxxx

# Tenant and key
VISUALENGINE_TENANT_ID=demo-tenant
VISUALENGINE_SECRET_KEY=VE_TEST_KEY_2026
```

Then turn the switches on in `apps/mvp-demo/visualengine.config.json`:

```json
"cache": { "enabled": true, "provider": "redis", "redisUrlEnvVar": "REDIS_URL" },
"git": {
  "provider": "github",
  "repoUrlEnvVar": "GITHUB_REPO_URL",
  "branch": "main",
  "tokenEnvVar": "GITHUB_TOKEN",
  "createPullRequest": true
}
```

`cache.enabled` is `true` in this repo now. Set it back to `false` if you do not run Redis, or a save waits about 2 seconds on a dead connection.

For a GitHub token: GitHub → **Settings** → **Developer settings** → **Fine-grained tokens** → **New token**.
Give it **Contents: Read and write** and **Pull requests: Read and write** on your repo.

### 10.2 Check everything with one command

From the repo root:

```bash
pnpm check:infra                 # read-only checks
pnpm check:infra --github-write  # also create and delete a test branch
pnpm check:infra --cdn           # also send one real Cloudflare purge
```

It reads `.env` and `apps/mvp-demo/.env`, then prints a line for each check:

- **PASS** — the service answered.
- **SKIP** — the switch is off, or the value is missing.
- **FAIL** — the service answered with an error. The script exits with code 1.

### 10.3 Start the services and load the database

```bash
docker compose up -d postgres redis   # start both containers
pnpm db:setup                          # create the licence tables, add one key
```

Start the demo with the values in the shell (this wins over `.env`):

```bash
cd apps/mvp-demo
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/visualengine \
REDIS_URL=redis://localhost:6379 \
VISUALENGINE_SECRET_KEY=VE_TEST_KEY_2026 \
VISUALENGINE_TENANT_ID=demo-tenant \
pnpm dev --port 5173 --strictPort
```

### 10.4 Test the Postgres write and the Redis eviction

The app stores your banner text in the `settings` table and keeps a cache copy under the key `settings:details:rec_settings_01`.
A save must change the row and delete the key.

```bash
# 1. Put a stale value in the cache by hand
docker compose exec -T redis redis-cli SET 'settings:details:rec_settings_01' 'old banner'

# 2. Get a token
TOKEN=$(curl -s -X POST http://localhost:5173/api/visualengine/auth \
  -H 'Content-Type: application/json' -d '{"secretKey":"VE_TEST_KEY_2026"}' \
  | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).sessionToken))")

# 3. Save through the token
curl -s -X POST http://localhost:5173/api/visualengine/save \
  -H 'Content-Type: application/json' -H "x-ve-token: $TOKEN" \
  -d '{"idempotencyKey":"test-001","db":{"settings":{"bannerText":"Saved by Postgres"}}}'

# 4. The key must be gone: 0 means deleted, 1 means still there
docker compose exec -T redis redis-cli EXISTS 'settings:details:rec_settings_01'

# 5. The row must hold the new text
docker compose exec -T postgres psql -U postgres -d visualengine -t -c 'SELECT bannerText FROM settings;'

# 6. The same idempotency key returns the first result, and writes nothing
curl -s -X POST http://localhost:5173/api/visualengine/save \
  -H 'Content-Type: application/json' -H "x-ve-token: $TOKEN" \
  -d '{"idempotencyKey":"test-001","db":{"settings":{"bannerText":"Saved by Postgres"}}}'

# 7. A bad second statement must roll back the first one
curl -s -X POST http://localhost:5173/api/visualengine/save \
  -H 'Content-Type: application/json' -H "x-ve-token: $TOKEN" \
  -d '{"db":{"settings":{"bannerText":"SHOULD ROLL BACK"}},"mutations":[{"table":"NoSuchTable","column":"x","value":1}]}'
docker compose exec -T postgres psql -U postgres -d visualengine -t -c 'SELECT bannerText FROM settings;'
```

What the server wrote in its log on this machine:

```
[CacheInvalidationService] Evicting Redis cache key: settings:details:rec_settings_01
[CacheInvalidationService] Successfully deleted Redis key: settings:details:rec_settings_01
```

### 10.5 Test the GitHub publish

Three rules explain why publish never reached GitHub before:

1. **The host must not be local.** With `localhost` the server promotes the drafts on disk and stops there. It never calls GitHub. This is on purpose.
2. **The settings must be in `apps/mvp-demo/.env`.** An empty `GITHUB_REPO_URL` or `GITHUB_TOKEN` gives `Git is not configured`.
3. **A draft must exist.** Only a non-local request writes a draft row to `visualengine_overrides`.

So a local test needs a **Host header that is not localhost**.
The demo `vite.config.ts` now allows `app.example.com` for this reason.

```bash
# 1. Create a draft as a remote host. Path starts at the repo root here.
curl -s -X POST http://localhost:5173/api/visualengine/mutate-code \
  -H 'Host: app.example.com' -H 'Origin: https://app.example.com' \
  -H 'Content-Type: application/json' -H "x-ve-token: $TOKEN" \
  -d '{"filePath":"apps/mvp-demo/src/App.tsx","veId":"apps/mvp-demo/src/App.tsx:InnerApp:h1:22:8","text":"Draft for GitHub publish"}'

# 2. Check that the draft is in Postgres
docker compose exec -T postgres psql -U postgres -d visualengine \
  -c 'SELECT tenant_id, status, text FROM visualengine_overrides;'

# 3. Publish. It makes a branch and opens a pull request.
curl -s -X POST http://localhost:5173/api/visualengine/publish \
  -H 'Host: app.example.com' -H 'Origin: https://app.example.com' \
  -H 'Content-Type: application/json' -H "x-ve-token: $TOKEN" -d '{}'
```

The reply names the branch and the pull request:

```json
{
  "success": true,
  "branch": "visualengine/publish-1234567890",
  "pullRequestUrl": "https://github.com/you/repo/pull/7"
}
```

Add `"baseBranch":"develop"` in the publish body to merge the pull request into another branch.
Without it, publish uses the branch set in `visualengine.config.json` (`main` by default).
In the Studio, the Publish dialog loads the live branch list from GitHub and lets the user pick the target branch.
The branch list endpoint is `GET /api/visualengine/branches`.
A target branch that does not exist on GitHub stops the publish with a clear error.

The reply also contains `"baseBranch"`.
The publish body can also contain `"title"` (one line, up to 120 characters) and `"note"` (up to 500 characters).
The server puts them into the pull request title and body.
An empty title uses the title from `visualengine.config.json`, then `VisualEngine: visual edits`.
Before Confirm, the Publish dialog lists the changes: database rows, moves, bold or italic, and text changes.
After a publish, the top bar shows a short link to the pull request until you reload.
Studio remembers the last branch you picked for the repo in the browser.
If that branch is gone from GitHub later, Studio picks the default branch again.
The **Settings** button opens a panel with **Test GitHub connection**.
It shows the repo name, branch count, default branch, or a clear error.
The token stays on the server and never reaches the page.
Then open the pull request on GitHub and look at the diff.
If a file changed after the draft was made, publish stops with `Conflict: the file changed after this draft was made`.
That is the file-hash check at work.

With a real tunnel (`cloudflared tunnel --url http://localhost:5173`), add the tunnel host to `server.allowedHosts` in `apps/mvp-demo/vite.config.ts` and use that host in the two `curl` headers.

On this machine, GitHub answered every call with `Bad credentials` (HTTP 401). Make a new fine-grained token and check it with one command before you retry the publish:

```bash
GITHUB_REPO_URL=https://github.com/nilaymathur11/visual-engine.git pnpm check:infra --github-write
```

`PASS GitHub write` means the token can create and delete a branch. Then restart the dev server, because it reads `apps/mvp-demo/.env` only at startup.
You do not need a separate repo for the demo: the publish path uses the repo URL you set, and `apps/mvp-demo/src/App.tsx` already exists in the visual-engine repo.

### 10.6 Cloudflare purge

`CacheInvalidationService` also purges the CDN route when `pageUrl` is present.
It reads `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_API_KEY` even when `cdn.enabled` is `false`, so a demo save can try a real purge and log `Cloudflare Purge API error status: 404`.
Delete those two keys from the env file to keep the log quiet, or set real keys and `"cdn": { "enabled": true }` to test a real purge.

The `pnpm check:infra --cdn` flag sends one real purge, which costs one purge from your plan.

### 10.7 Saved drafts

Studio keeps one draft for each page path.
Press **Save** and the draft goes to `/api/visualengine/draft`.
After a reload, Studio puts the draft back: text, drag positions, and bold or italic.
Press **Discard** and Studio removes the draft and puts the page back as it was.
Press **Publish** and Studio removes the draft after the publish succeeds.
Bold and italic also go into the `.tsx` file when you toggle them.
If the database is not ready, the server keeps the draft in memory and replies `"persisted": false`.
Studio also keeps a copy in the browser, so the draft still comes back after a reload.

---

## 11. What is not done yet

- No queue or worker fleet. Writes run inside the dev server process.
- No SSO. Identity comes from the licence key and the signed token.
- No real-time collaboration (CRDT).
- No graph database. The graph is compiled in memory.
- The Postgres write, the transaction rollback and the Redis key delete **were tested** on 2026-12-14 with real containers (see part 10.4).
- The GitHub branch and pull request path is **written and reachable**, but **no successful publish was seen**. The token in `apps/mvp-demo/.env` is answered with `Bad credentials` (HTTP 401), so GitHub refused every call. Part 10.5 shows the retry. The failure paths were seen: `Git is not configured` when the settings sat in the wrong `.env`, and a clean error when GitHub said no.
- A real Cloudflare purge was never seen. The keys on this machine are invalid, so the reply was HTTP 404.
- A text edit reprints the whole file with Babel. Spacing can shift (53 lines changed in a 199-line file). The change is correct, but the diff looks big.
- Page drafts go to the `visualengine_page_drafts` table when Postgres is reachable and to memory otherwise. On localhost, code edits are also written straight to the local source file.
- The saved-draft table `visualengine_page_drafts` was **not seen live in Postgres**. Postgres was down, so the browser test used the memory fallback and the browser copy. The API and the discard step were seen in a browser on 2026-12-22.
- The admin dashboard (`apps/dashboard`) is a placeholder.

### 11.1 What is still outside the code

No code can promise "nobody can hack this". These parts are **not** in the repo, and each client needs them:

- **HTTPS.** The dev server speaks plain HTTP. Put the app behind a proxy or a host that gives you TLS.
- **A WAF and edge rate limits.** Cloudflare or a load balancer should block floods before they reach Node.
- **Dependency scanning.** Run `pnpm audit` and a bot such as Dependabot on every pull request.
- **Secret scanning.** Turn on GitHub secret scanning, and never commit `.env`.
- **A Content-Security-Policy for the page.** The API sets headers, but the HTML page is served by Vite or your host.
- **Penetration test.** A paid review of the live deployment finds what a code review cannot.
- **Log and alert review.** The server counts blocked calls in `/api/visualengine/metrics`. Nobody watches them yet.
- **The `ve_secret` value in the page URL.** The page needs the key in the URL to start the studio, so it still lands in access logs and history. A follow-up should trade that URL key for an `HttpOnly` cookie and remove it from the address bar.

What was tested on 2026-12-14: the headers, the 400 and 413 body replies, the wrong-tenant token, the traversal block and the value-shape block. What was **not** tested: the admin secret on a running dashboard, the wildcard gate against a live licence row, and the new sessionStorage removal in a browser.
