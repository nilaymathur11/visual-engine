import { sanitizeClassName, sanitizeStyle, sanitizeText } from "./security";

/**
 * The AI editor, server side.
 *
 * The browser never sees the AI key. The studio sends the selected elements
 * and the user's words to `/api/visualengine/ai`. This file reads the key from
 * the environment, calls the model, and checks the answer before it can change
 * a file.
 *
 * Works with any OpenAI-compatible endpoint (OpenAI, Google Gemini, BytePlus ModelArk,
 * OpenRouter, a local server) and with Anthropic.
 */

export type AiProviderId = "openai" | "anthropic" | "gemini";

export interface AiSettings {
  configured: boolean;
  provider: AiProviderId;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface AiModelChoice {
  id: AiProviderId;
  label: string;
  models: string[];
}

/** Short list of models the server allows for each provider. */
export const AI_MODEL_ALLOWLIST: Record<AiProviderId, string[]> = {
  openai: ["gpt-4.1-mini", "gpt-4.1", "gpt-4o-mini"],
  anthropic: ["claude-haiku-5-5", "claude-sonnet-4-5", "claude-opus-4-1"],
  gemini: ["gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-pro"]
};

const AI_PROVIDER_LABELS: Record<AiProviderId, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  gemini: "Gemini"
};

function defaultBaseUrl(provider: AiProviderId): string {
  if (provider === "anthropic") return "https://api.anthropic.com/v1";
  if (provider === "gemini") return "https://generativelanguage.googleapis.com/v1beta/openai";
  return "https://api.openai.com/v1";
}

/** Providers and model names the Studio may choose from. */
export function getAiModelChoices(
  env: Record<string, string | undefined> = process.env
): { providers: AiModelChoice[]; defaultProvider: AiProviderId; defaultModel: string } {
  const settings = readAiSettings(env);
  const providers = (Object.keys(AI_MODEL_ALLOWLIST) as AiProviderId[]).map((id) => {
    const models = [...AI_MODEL_ALLOWLIST[id]];
    if (id === settings.provider && !models.includes(settings.model)) {
      models.unshift(settings.model);
    }
    return { id, label: AI_PROVIDER_LABELS[id], models };
  });
  return { providers, defaultProvider: settings.provider, defaultModel: settings.model };
}

/** Checks the provider and model sent by the browser against the allow-list. */
export function resolveAiSelection(
  providerInput: unknown,
  modelInput: unknown,
  env: Record<string, string | undefined> = process.env
): { ok: boolean; provider: AiProviderId; model: string; error?: string } {
  const settings = readAiSettings(env);
  const providerRaw =
    typeof providerInput === "string" && providerInput.trim()
      ? providerInput.trim().toLowerCase()
      : settings.provider;
  if (!(providerRaw in AI_MODEL_ALLOWLIST)) {
    return {
      ok: false,
      provider: settings.provider,
      model: settings.model,
      error: `Provider "${providerRaw}" is not allowed.`
    };
  }
  const provider = providerRaw as AiProviderId;
  const allowedModels = [...AI_MODEL_ALLOWLIST[provider]];
  if (provider === settings.provider && !allowedModels.includes(settings.model)) {
    allowedModels.push(settings.model);
  }
  const model =
    typeof modelInput === "string" && modelInput.trim()
      ? modelInput.trim()
      : provider === settings.provider
        ? settings.model
        : allowedModels[0];
  if (!allowedModels.includes(model)) {
    return {
      ok: false,
      provider,
      model,
      error: `Model "${model}" is not allowed for ${provider}.`
    };
  }
  return { ok: true, provider, model };
}

/** Builds call settings for the selected provider and model. The key stays on the server. */
export function withAiSelection(
  base: AiSettings,
  selection: { provider: AiProviderId; model: string },
  env: Record<string, string | undefined> = process.env
): AiSettings {
  if (selection.provider === base.provider) {
    return { ...base, provider: selection.provider, model: selection.model };
  }
  // The key and custom base URL belong to the configured provider. Use the
  // official URL when the user picks a different provider.
  const rawBaseUrl = (env.VISUALENGINE_AI_BASE_URL || "").trim();
  const customBase = /^https?:\/\//i.test(rawBaseUrl) ? rawBaseUrl.replace(/\/+$/, "") : "";
  return {
    ...base,
    provider: selection.provider,
    model: selection.model,
    baseUrl: selection.provider === "openai" && customBase ? customBase : defaultBaseUrl(selection.provider)
  };
}

export interface AiTarget {
  veId: string;
  filePath?: string;
  tagName?: string;
  text?: string;
  dbTable?: string;
  dbColumn?: string;
}

export interface AiEdit {
  veId: string;
  text?: string;
  className?: string;
  style?: Record<string, string | number>;
  dbTable?: string;
  dbColumn?: string;
  dbValue?: string | number | boolean | null;
}

export class AiNotConfiguredError extends Error {
  code = "AI_NOT_CONFIGURED";
  constructor() {
    super(
      "AI is not configured. Add VISUALENGINE_AI_API_KEY to your .env file, then restart the dev server."
    );
  }
}

export class AiUpstreamError extends Error {
  code = "AI_UPSTREAM_ERROR";
}

// Cheap, fast models: an edit returns a short JSON list, not a long answer.
// Any other model name works too: set VISUALENGINE_AI_MODEL.
const DEFAULT_MODELS = {
  openai: "gpt-4.1-mini",
  anthropic: "claude-haiku-5-5",
  gemini: "gemini-3.5-flash-lite"
} as const;

/** Reads the AI settings from the environment. Never returns the key to a client. */
export function readAiSettings(env: Record<string, string | undefined> = process.env): AiSettings {
  const apiKey = (env.VISUALENGINE_AI_API_KEY || "").trim();
  const rawProvider = (env.VISUALENGINE_AI_PROVIDER || "").toLowerCase().trim();
  // A value that is not a URL (for example a pasted API key) is ignored, so the
  // provider default is used instead of crashing on "Failed to parse URL".
  const rawBaseUrl = (env.VISUALENGINE_AI_BASE_URL || "").trim();
  const baseUrl = /^https?:\/\//i.test(rawBaseUrl) ? rawBaseUrl : "";

  let provider: "openai" | "anthropic" | "gemini";
  if (rawProvider === "anthropic" || rawProvider === "claude") {
    provider = "anthropic";
  } else if (rawProvider === "gemini" || rawProvider === "google") {
    provider = "gemini";
  } else if (rawProvider === "openai" || rawProvider === "compatible" || rawProvider === "") {
    // A custom base URL with the OpenAI shape is the most common case.
    if (baseUrl.includes("anthropic.com")) {
      provider = "anthropic";
    } else if (baseUrl.includes("generativelanguage.googleapis.com")) {
      provider = "gemini";
    } else {
      provider = "openai";
    }
  } else {
    provider = "openai";
  }

  const defaultBase = defaultBaseUrl(provider);

  return {
    configured: apiKey.length > 0,
    provider,
    baseUrl: (baseUrl || defaultBase).replace(/\/+$/, ""),
    model: (env.VISUALENGINE_AI_MODEL || "").trim() || DEFAULT_MODELS[provider],
    apiKey
  };
}

/** The instructions sent to the model. Kept short: the context is the selection only. */
export function buildAiMessages(prompt: string, targets: AiTarget[]) {
  const system = [
    "You edit a React page through a small list of DOM elements.",
    "Answer with JSON only. No text outside the JSON.",
    'Shape: {"message": "short note for the user", "edits": [{"veId": "...", "text": "...", "className": "...", "style": {"color": "#fff"}}]}',
    "Rules:",
    "- Use only the veId values given to you. Never invent one.",
    "- Send only the fields you change. Leave the others out.",
    "- `text` is plain text. Never send code, JSX, or a function.",
    "- `className` is a space separated list of CSS classes.",
    "- `style` is a small map of CSS properties to values.",
    "- For a database row, add dbTable, dbColumn and dbValue instead of text.",
    "- If you cannot change anything, answer with an empty edits list and say why in message."
  ].join("\n");

  const elements = targets.map((t) => ({
    veId: t.veId,
    file: t.filePath,
    tag: t.tagName,
    text: t.text,
    db: t.dbTable && t.dbColumn ? `${t.dbTable}.${t.dbColumn}` : undefined
  }));

  const user = [
    "Selected elements:",
    JSON.stringify(elements),
    "",
    "Request:",
    prompt
  ].join("\n");

  return { system, user };
}

/** Instructions for an Ask question. The model answers in text, not edits. */
export function buildAskMessages(prompt: string, targets: AiTarget[], pageSummary = "") {
  const system = [
    "You answer questions about a React page and its selected DOM elements.",
    "Do not edit anything. Do not return JSON. Answer in plain text in 1 to 4 short sentences.",
    "Use only the selected element data and page summary given to you. If the answer is not there, say so."
  ].join("\n");
  const elements = targets.map((t) => ({
    veId: t.veId,
    file: t.filePath,
    tag: t.tagName,
    text: t.text,
    db: t.dbTable && t.dbColumn ? `${t.dbTable}.${t.dbColumn}` : undefined
  }));
  const user = [
    "Page summary:",
    pageSummary || "(none)",
    "",
    "Selected elements:",
    JSON.stringify(elements),
    "",
    "Question:",
    prompt
  ].join("\n");
  return { system, user };
}

/** Keeps the model answer as small plain text. */
export function parseAiAnswer(raw: string): string {
  const text = sanitizeText((raw || "").trim());
  const value = text.ok ? text.value || "" : "";
  return value.slice(0, 2000);
}

/**
 * Reads the model answer and keeps only safe edits.
 * A bad field is dropped. An unknown veId is dropped. Nothing is guessed.
 */
export function parseAiEdits(
  raw: string,
  allowedVeIds: string[],
  maxEdits = 20
): { message: string; edits: AiEdit[] } {
  const allowed = new Set(allowedVeIds);
  const cleaned: AiEdit[] = [];
  let message = "";

  const jsonText = extractJson(raw);
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { message: "The model did not return JSON.", edits: [] };
  }

  const body = parsed as { message?: unknown; edits?: unknown };
  if (typeof body?.message === "string") {
    const safeMessage = sanitizeText(body.message);
    const value = safeMessage.ok ? (safeMessage.value ?? "") : "";
    message = value.slice(0, 300);
  }
  const rawEdits = body?.edits;
  if (!Array.isArray(rawEdits)) return { message, edits: [] };

  for (const entry of rawEdits.slice(0, maxEdits)) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const veId = typeof item.veId === "string" ? item.veId : "";
    if (!allowed.has(veId)) continue;

    const edit: AiEdit = { veId };

    if (item.text !== undefined) {
      const text = sanitizeText(item.text);
      if (text.ok) edit.text = text.value;
    }
    if (item.className !== undefined) {
      const className = sanitizeClassName(item.className);
      if (className.ok) edit.className = className.value;
    }
    if (item.style !== undefined) {
      const style = sanitizeStyle(item.style);
      const safeStyle = style.ok ? style.value : undefined;
      if (safeStyle && Object.keys(safeStyle).length > 0) edit.style = safeStyle;
    }
    if (typeof item.dbTable === "string" && typeof item.dbColumn === "string") {
      const table = sanitizeClassName(item.dbTable);
      const column = sanitizeClassName(item.dbColumn);
      const value = item.dbValue;
      const safeValue =
        typeof value === "string" || typeof value === "number" || typeof value === "boolean"
          ? value
          : null;
      if (table.ok && column.ok && safeValue !== undefined) {
        edit.dbTable = table.value;
        edit.dbColumn = column.value;
        edit.dbValue = typeof safeValue === "string" ? safeValue.slice(0, 2000) : safeValue;
      }
    }

    if (
      edit.text === undefined &&
      edit.className === undefined &&
      edit.style === undefined &&
      edit.dbTable === undefined
    ) {
      continue;
    }
    cleaned.push(edit);
  }

  return { message, edits: cleaned };
}

/** Finds the JSON object inside a model answer, even with ```json fences around it. */
function extractJson(raw: string): string {
  const text = (raw || "").trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1].trim() : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) return body;
  return body.slice(start, end + 1);
}

type FetchLike = (url: string, init?: any) => Promise<any>;

/**
 * Sends one request to the model and returns the text answer.
 * `fetchImpl` is a parameter so tests need no network.
 */
export async function callAiModel(
  settings: AiSettings,
  messages: { system: string; user: string },
  fetchImpl: FetchLike = fetch
): Promise<string> {
  if (!settings.configured) throw new AiNotConfiguredError();

  const url =
    settings.provider === "anthropic"
      ? `${settings.baseUrl}/messages`
      : `${settings.baseUrl}/chat/completions`;

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  let body: Record<string, unknown>;

  if (settings.provider === "anthropic") {
    headers["x-api-key"] = settings.apiKey;
    headers["anthropic-version"] = "2023-06-01";
    body = {
      model: settings.model,
      max_tokens: 1024,
      system: messages.system,
      messages: [{ role: "user", content: messages.user }]
    };
  } else {
    headers["Authorization"] = `Bearer ${settings.apiKey}`;
    body = {
      model: settings.model,
      temperature: 0,
      messages: [
        { role: "system", content: messages.system },
        { role: "user", content: messages.user }
      ]
    };
  }

  const response = await fetchImpl(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new AiUpstreamError(
      `The AI provider said no (HTTP ${response.status}). ${detail.slice(0, 200)}`.trim()
    );
  }

  const data: any = await response.json();
  const text =
    settings.provider === "anthropic"
      ? data?.content?.[0]?.text
      : data?.choices?.[0]?.message?.content;

  if (typeof text !== "string") {
    throw new AiUpstreamError("The AI provider sent an answer without text.");
  }
  return text;
}
