import * as fs from "fs";
import * as path from "path";
import { AI_MODEL_ALLOWLIST, type AiProviderId } from "./ai";

export type SetupField = "repoUrl" | "token" | "aiProvider" | "aiKey" | "aiModel";

export interface SetupValidationSuccess {
  ok: true;
  values: Record<string, string>;
}

export interface SetupValidationFailure {
  ok: false;
  field: SetupField;
  error: string;
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const GITHUB_URL = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?\/?$/;
const GITHUB_SSH = /^git@github\.com:[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?$/;
const PROVIDERS: AiProviderId[] = ["openai", "anthropic", "gemini"];

function readLine(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  return typeof value === "string" ? value.trim() : "";
}

function hasBadChars(value: string): boolean {
  return CONTROL_CHARS.test(value);
}

/**
 * Checks the setup wizard values before anything is written or tested.
 * An empty value returns the field name, so the UI can show which field is wrong.
 */
export function validateSetupPayload(
  payload: Record<string, unknown>
): SetupValidationSuccess | SetupValidationFailure {
  const repoUrl = readLine(payload, "repoUrl");
  if (!repoUrl) {
    return { ok: false, field: "repoUrl", error: "Repository URL is required." };
  }
  if (repoUrl.length > 500 || hasBadChars(repoUrl) || !(GITHUB_URL.test(repoUrl) || GITHUB_SSH.test(repoUrl))) {
    return {
      ok: false,
      field: "repoUrl",
      error: "Repository URL must look like https://github.com/owner/repo."
    };
  }

  const token = readLine(payload, "token");
  if (!token) {
    return { ok: false, field: "token", error: "GitHub token is required." };
  }
  if (token.length > 500 || hasBadChars(token)) {
    return {
      ok: false,
      field: "token",
      error: "GitHub token must be one line of plain text."
    };
  }

  const providerRaw = readLine(payload, "aiProvider").toLowerCase();
  if (!providerRaw) {
    return { ok: false, field: "aiProvider", error: "AI provider is required." };
  }
  if (!PROVIDERS.includes(providerRaw as AiProviderId)) {
    return {
      ok: false,
      field: "aiProvider",
      error: "AI provider must be openai, anthropic or gemini."
    };
  }
  const provider = providerRaw as AiProviderId;

  const aiKey = readLine(payload, "aiKey");
  if (!aiKey) {
    return { ok: false, field: "aiKey", error: "AI key is required." };
  }
  if (aiKey.length > 500 || hasBadChars(aiKey)) {
    return { ok: false, field: "aiKey", error: "AI key must be one line of plain text." };
  }

  const allowedModels = AI_MODEL_ALLOWLIST[provider];
  const modelInput = readLine(payload, "aiModel");
  if (modelInput && !allowedModels.includes(modelInput)) {
    return {
      ok: false,
      field: "aiModel",
      error: `Model "${modelInput}" is not allowed for ${provider}.`
    };
  }
  const model = modelInput || allowedModels[0];

  return {
    ok: true,
    values: {
      GITHUB_REPO_URL: repoUrl,
      GITHUB_TOKEN: token,
      VISUALENGINE_AI_PROVIDER: provider,
      VISUALENGINE_AI_API_KEY: aiKey,
      VISUALENGINE_AI_MODEL: model
    }
  };
}

/**
 * Puts the new values into an existing .env text. Other lines and comments stay.
 * A key that is already there is replaced once. A missing key is added at the end.
 */
export function mergeEnvContent(existing: string, updates: Record<string, string>): string {
  const pending = new Map(Object.entries(updates));
  const written = new Set<string>();
  const lines = (existing || "").replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];

  for (const line of lines) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (match && Object.prototype.hasOwnProperty.call(updates, match[1])) {
      if (!written.has(match[1])) {
        out.push(`${match[1]}=${pending.get(match[1])}`);
        written.add(match[1]);
        pending.delete(match[1]);
      }
      continue;
    }
    out.push(line);
  }

  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  for (const [key, value] of pending) {
    out.push(`${key}=${value}`);
  }
  return `${out.join("\n")}\n`;
}

/**
 * Writes the values into <dir>/.env. It never logs the values.
 * The file gets owner-only permissions on new files.
 */
export function writeEnvFile(
  dir: string,
  updates: Record<string, string>
): { ok: boolean; path: string; keys: string[]; error?: string } {
  const filePath = path.join(dir, ".env");
  try {
    const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf-8") : "";
    const merged = mergeEnvContent(existing, updates);
    fs.writeFileSync(filePath, merged, { encoding: "utf-8", mode: 0o600 });
    try {
      if (process.platform !== "win32") fs.chmodSync(filePath, 0o600);
    } catch {
      // Permission change is a best effort; the file is already written.
    }
    return { ok: true, path: filePath, keys: Object.keys(updates) };
  } catch (err: unknown) {
    return {
      ok: false,
      path: filePath,
      keys: Object.keys(updates),
      error: err instanceof Error ? err.message : "Could not write .env."
    };
  }
}
