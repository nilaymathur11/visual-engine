#!/usr/bin/env node
/**
 * Checks the real services that the app needs: Postgres, Redis, GitHub and Cloudflare.
 *
 * Usage (from the repo root):
 *   pnpm check:infra                 read-only checks
 *   pnpm check:infra --github-write  also create and delete a test branch on GitHub
 *   pnpm check:infra --cdn           also send a real Cloudflare cache purge (costs one purge)
 *
 * The script reads process.env and apps/mvp-demo/.env. It never prints a secret value.
 */
import * as fs from "fs";
import * as path from "path";
import pg from "pg";
import Redis from "ioredis";

const argv = process.argv.slice(2);
const WITH_GITHUB_WRITE = argv.includes("--github-write");
const WITH_CDN = argv.includes("--cdn");

const root = process.cwd();
const results = [];
let failed = false;

function ok(name, detail) {
  results.push({ status: "PASS", name, detail });
}

function warn(name, detail) {
  results.push({ status: "SKIP", name, detail });
}

function bad(name, detail) {
  results.push({ status: "FAIL", name, detail });
  failed = true;
}

/** Reads simple KEY=VALUE lines from a .env file, without printing the values. */
function loadEnvFile(file) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) return [];
  const loaded = [];
  for (const line of fs.readFileSync(full, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (!(key in process.env) && value) {
      process.env[key] = value;
      loaded.push(key);
    }
  }
  return loaded;
}

// The app .env wins, because the dev server reads that file.
const fromAppEnv = loadEnvFile("apps/mvp-demo/.env");
const fromRootEnv = loadEnvFile(".env");

// The dev server runs inside apps/mvp-demo, so it reads only that .env file.
const appOnlyKeys = ["GITHUB_REPO_URL", "GITHUB_TOKEN", "DATABASE_URL", "REDIS_URL"];
const strandedKeys = appOnlyKeys.filter(
  (key) => fromRootEnv.includes(key) && !fromAppEnv.includes(key) && !process.env[`SHELL_${key}`]
);
if (strandedKeys.length > 0) {
  warn(
    "Env file location",
    `the dev server reads apps/mvp-demo/.env only. Copy ${strandedKeys.join(", ")} there.`
  );
}

const configPath = fs.existsSync(path.join(root, "apps/mvp-demo/visualengine.config.json"))
  ? path.join(root, "apps/mvp-demo/visualengine.config.json")
  : path.join(root, "visualengine.config.json");
const config = fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, "utf-8")) : {};
const cacheEnabled = Boolean(config.cache?.enabled);

// ---------------------------------------------------------------- Postgres
async function checkPostgres() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    return warn("Postgres", "DATABASE_URL is empty, the app will use memory instead.");
  }

  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    const version = await client.query("SELECT version()");
    ok("Postgres connect", version.rows[0].version.split(",")[0]);

    for (const table of ["settings", "user", "visualengine_overrides"]) {
      const exists = await client.query("SELECT to_regclass($1) AS name", [table]);
      if (!exists.rows[0].name) {
        warn(`Postgres table ${table}`, "missing. Start the app once to create it.");
        continue;
      }
      const count = await client.query(`SELECT COUNT(*)::int AS n FROM "${table}"`);
      ok(`Postgres table ${table}`, `${count.rows[0].n} row(s)`);
    }
  } catch (err) {
    bad("Postgres", err.message);
  } finally {
    await client.end().catch(() => {});
  }
}

// ------------------------------------------------------------------- Redis
async function checkRedis() {
  const url = process.env.REDIS_URL || "redis://localhost:6379";
  if (!cacheEnabled) {
    return warn(
      "Redis",
      `cache.enabled is false in ${path.basename(configPath)}. No key will be deleted.`
    );
  }

  const redis = new Redis(url, {
    maxRetriesPerRequest: 1,
    connectTimeout: 3000,
    lazyConnect: true
  });
  redis.on("error", () => {});
  try {
    await redis.connect();
    ok("Redis connect", await redis.ping());

    const key = "ve:infra:check";
    await redis.set(key, "1");
    const value = await redis.get(key);
    await redis.del(key);
    if (value === "1") ok("Redis set/get/del", "key written and removed");
    else bad("Redis set/get/del", "the value did not come back");
  } catch (err) {
    bad("Redis", err.message);
  } finally {
    redis.disconnect();
  }
}

// ------------------------------------------------------------------ GitHub
async function github(pathname, token, init = {}) {
  return fetch(`https://api.github.com${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      ...(init.headers || {})
    }
  });
}

async function checkGitHub() {
  const token = process.env.GITHUB_TOKEN;
  const repoUrl = process.env.GITHUB_REPO_URL;
  const git = config.git || {};

  if (!token || !repoUrl) {
    return warn(
      "GitHub",
      "GITHUB_TOKEN or GITHUB_REPO_URL is empty. Publish will only promote files locally."
    );
  }
  if (git.provider !== "github") {
    return warn("GitHub", `git.provider is "${git.provider}", so the GitHub path is off.`);
  }

  const match = repoUrl.match(/github\.com[/:]([^/]+)\/([^/.]+)/);
  if (!match) return bad("GitHub", "GITHUB_REPO_URL does not look like a github.com URL.");
  const [, owner, repo] = match;
  const base = git.branch || "main";

  try {
    const me = await github("/user", token);
    if (!me.ok) return bad("GitHub token", `GET /user returned HTTP ${me.status}`);
    const login = (await me.json()).login;
    ok("GitHub token", `signed in as ${login}`);

    const repoRes = await github(`/repos/${owner}/${repo}`, token);
    if (!repoRes.ok) {
      return bad(
        "GitHub repo access",
        `GET /repos/${owner}/${repo} returned HTTP ${repoRes.status}`
      );
    }
    const repoData = await repoRes.json();
    const push = repoData.permissions?.push ? "push allowed" : "read only";
    ok("GitHub repo access", `${owner}/${repo}, ${push}, base "${base}"`);

    const ref = await github(
      `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(base)}`,
      token
    );
    if (!ref.ok) {
      warn("GitHub base branch", `"${base}" not found (HTTP ${ref.status}). Check git.branch.`);
    } else {
      const sha = (await ref.json()).object.sha.slice(0, 7);
      ok("GitHub base branch", `${base} at ${sha}`);
    }

    if (!WITH_GITHUB_WRITE) {
      return warn(
        "GitHub write",
        "skipped. Add --github-write to create and delete a test branch."
      );
    }
    if (!repoData.permissions?.push) {
      return bad("GitHub write", "the token has no push permission (needs Contents: write).");
    }

    const testBranch = `visualengine/check-${Date.now()}`;
    const baseSha = (await ref.json()).object.sha;
    const create = await github(`/repos/${owner}/${repo}/git/refs`, token, {
      method: "POST",
      body: JSON.stringify({ ref: `refs/heads/${testBranch}`, sha: baseSha })
    });
    if (create.status !== 201) {
      return bad("GitHub write", `branch create returned HTTP ${create.status}`);
    }
    const remove = await github(
      `/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(testBranch)}`,
      token,
      { method: "DELETE" }
    );
    if (remove.status === 204) ok("GitHub write", `created and deleted ${testBranch}`);
    else bad("GitHub write", `branch delete returned HTTP ${remove.status}`);
  } catch (err) {
    bad("GitHub", err.message);
  }
}

// -------------------------------------------------------------- Cloudflare
async function checkCloudflare() {
  const zoneId = process.env.CLOUDFLARE_ZONE_ID;
  const apiKey = process.env.CLOUDFLARE_API_KEY;
  if (!zoneId || !apiKey) {
    return warn("Cloudflare", "CLOUDFLARE_ZONE_ID or CLOUDFLARE_API_KEY is empty.");
  }
  if (!WITH_CDN) {
    return warn("Cloudflare", "keys found. Add --cdn to send a real purge of one URL.");
  }
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ files: ["https://example.com/ve-infra-check"] })
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.success) ok("Cloudflare purge", "one URL purged");
    else bad("Cloudflare purge", `HTTP ${res.status} ${JSON.stringify(body.errors || [])}`);
  } catch (err) {
    bad("Cloudflare purge", err.message);
  }
}

await checkPostgres();
await checkRedis();
await checkGitHub();
await checkCloudflare();

console.log("\nVisualEngine infrastructure check\n");
for (const row of results) {
  console.log(`  ${row.status.padEnd(4)}  ${row.name.padEnd(26)} ${row.detail || ""}`);
}
console.log("");
console.log(
  failed
    ? "Some checks failed. Read the lines marked FAIL above."
    : "No check failed. Lines marked SKIP are off or not set."
);
process.exit(failed ? 1 : 0);
