import { describe, it, expect } from "vitest";
import {
  AI_MODEL_ALLOWLIST,
  AiNotConfiguredError,
  AiUpstreamError,
  buildAiMessages,
  callAiModel,
  getAiModelChoices,
  parseAiEdits,
  readAiSettings,
  resolveAiSelection
} from "./ai";

describe("readAiSettings", () => {
  it("reports not configured when no key is set", () => {
    const settings = readAiSettings({});
    expect(settings.configured).toBe(false);
    expect(settings.apiKey).toBe("");
  });

  it("reads an OpenAI-compatible key and base URL", () => {
    const settings = readAiSettings({
      VISUALENGINE_AI_API_KEY: "sk-test",
      VISUALENGINE_AI_BASE_URL: "https://api.openai.com/v1/",
      VISUALENGINE_AI_MODEL: "gpt-4o-mini"
    });
    expect(settings.provider).toBe("openai");
    expect(settings.baseUrl).toBe("https://api.openai.com/v1");
    expect(settings.model).toBe("gpt-4o-mini");
    expect(settings.configured).toBe(true);
  });

  it("picks Anthropic when the provider says so", () => {
    const settings = readAiSettings({
      VISUALENGINE_AI_API_KEY: "sk-ant",
      VISUALENGINE_AI_PROVIDER: "anthropic"
    });
    expect(settings.provider).toBe("anthropic");
    expect(settings.baseUrl).toBe("https://api.anthropic.com/v1");
    expect(settings.model).toContain("claude");
  });

  it("uses a cheap default model for each provider", () => {
    const openai = readAiSettings({ VISUALENGINE_AI_API_KEY: "sk-test" });
    const gemini = readAiSettings({
      VISUALENGINE_AI_API_KEY: "sk-gem",
      VISUALENGINE_AI_PROVIDER: "gemini"
    });
    const anthropic = readAiSettings({
      VISUALENGINE_AI_API_KEY: "sk-ant",
      VISUALENGINE_AI_PROVIDER: "anthropic"
    });
    expect(openai.model).toBe("gpt-4.1-mini");
    expect(gemini.model).toBe("gemini-3.5-flash-lite");
    expect(gemini.provider).toBe("gemini");
    expect(gemini.baseUrl).toBe("https://generativelanguage.googleapis.com/v1beta/openai");
    expect(anthropic.model).toBe("claude-haiku-5-5");
  });
});

describe("model allow-list", () => {
  const env = { VISUALENGINE_AI_API_KEY: "sk-test", VISUALENGINE_AI_PROVIDER: "openai" };

  it("lists only allowed providers and models", () => {
    const choices = getAiModelChoices(env);
    expect(choices.providers.map((p) => p.id)).toEqual(["openai", "anthropic", "gemini"]);
    for (const provider of choices.providers) {
      expect(provider.models).toEqual(AI_MODEL_ALLOWLIST[provider.id as keyof typeof AI_MODEL_ALLOWLIST]);
    }
    expect(choices.defaultProvider).toBe("openai");
    expect(choices.defaultModel).toBe("gpt-4.1-mini");
  });

  it("accepts an allowed provider and model", () => {
    expect(resolveAiSelection("anthropic", "claude-haiku-5-5", env)).toEqual({
      ok: true,
      provider: "anthropic",
      model: "claude-haiku-5-5"
    });
    expect(resolveAiSelection(undefined, undefined, env)).toEqual({
      ok: true,
      provider: "openai",
      model: "gpt-4.1-mini"
    });
    expect(resolveAiSelection("gemini", undefined, env)).toEqual({
      ok: true,
      provider: "gemini",
      model: "gemini-3.5-flash-lite"
    });
  });

  it("refuses a provider that is not in the allow-list", () => {
    const result = resolveAiSelection("unknown-provider", undefined, env);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("not allowed");
  });

  it("refuses a model that is not allowed for the provider", () => {
    const wrongProviderModel = resolveAiSelection("openai", "claude-haiku-5-5", env);
    expect(wrongProviderModel.ok).toBe(false);
    expect(wrongProviderModel.error).toContain("not allowed");
    const invented = resolveAiSelection("openai", "gpt-99-ultra", env);
    expect(invented.ok).toBe(false);
    expect(invented.error).toContain("not allowed");
  });

  it("keeps a custom configured model only for the configured provider", () => {
    const customEnv = {
      VISUALENGINE_AI_API_KEY: "sk-test",
      VISUALENGINE_AI_PROVIDER: "openai",
      VISUALENGINE_AI_MODEL: "my-local-model"
    };
    expect(resolveAiSelection("openai", "my-local-model", customEnv).ok).toBe(true);
    expect(resolveAiSelection("anthropic", "my-local-model", customEnv).ok).toBe(false);
    const choices = getAiModelChoices(customEnv);
    expect(choices.providers.find((p) => p.id === "openai")?.models).toContain("my-local-model");
    expect(choices.providers.find((p) => p.id === "anthropic")?.models).not.toContain("my-local-model");
  });
});

describe("buildAiMessages", () => {
  it("sends only the selected elements", () => {
    const { system, user } = buildAiMessages("make it red", [
      { veId: "src/App.tsx:App:h1:9:4", filePath: "src/App.tsx", tagName: "h1", text: "Hello" }
    ]);
    expect(system).toContain("JSON only");
    expect(user).toContain("src/App.tsx:App:h1:9:4");
    expect(user).toContain("make it red");
    expect(user).not.toContain("settings.bannerText");
  });

  it("shows a database column when the element is bound to one", () => {
    const { user } = buildAiMessages("uppercase", [
      {
        veId: "node:jsx:h1",
        filePath: "src/App.tsx",
        dbTable: "settings",
        dbColumn: "bannerText"
      }
    ]);
    expect(user).toContain("settings.bannerText");
  });
});

describe("parseAiEdits", () => {
  const allowed = ["src/App.tsx:App:h1:9:4"];

  it("keeps a safe text edit", () => {
    const answer = JSON.stringify({
      message: "Changed the heading.",
      edits: [{ veId: allowed[0], text: "New heading" }]
    });
    const result = parseAiEdits(answer, allowed);
    expect(result.edits).toHaveLength(1);
    expect(result.edits[0].text).toBe("New heading");
    expect(result.message).toBe("Changed the heading.");
  });

  it("drops an element the user did not select", () => {
    const answer = JSON.stringify({
      edits: [{ veId: "src/Other.tsx:App:h1:1:1", text: "Hacked" }]
    });
    expect(parseAiEdits(answer, allowed).edits).toHaveLength(0);
  });

  it("drops a text that carries a NUL byte", () => {
    const answer = JSON.stringify({ edits: [{ veId: allowed[0], text: "bad\u0000text" }] });
    expect(parseAiEdits(answer, allowed).edits).toHaveLength(0);
  });

  it("keeps a safe class name and style", () => {
    const answer = JSON.stringify({
      edits: [{ veId: allowed[0], className: "hero-title", style: { color: "#fff" } }]
    });
    const result = parseAiEdits(answer, allowed);
    expect(result.edits[0].className).toBe("hero-title");
    expect(result.edits[0].style).toEqual({ color: "#fff" });
  });

  it("reads a JSON answer inside a code fence", () => {
    const answer = "```json\n" + JSON.stringify({ edits: [{ veId: allowed[0], text: "Hi" }] }) + "\n```";
    expect(parseAiEdits(answer, allowed).edits).toHaveLength(1);
  });

  it("returns no edits for a broken answer", () => {
    const result = parseAiEdits("I cannot help with that.", allowed);
    expect(result.edits).toHaveLength(0);
  });

  it("drops an edit with no usable field", () => {
    const answer = JSON.stringify({ edits: [{ veId: allowed[0], junk: true }] });
    expect(parseAiEdits(answer, allowed).edits).toHaveLength(0);
  });

  it("caps the number of edits", () => {
    const edits = Array.from({ length: 40 }, (_, i) => ({ veId: allowed[0], text: `t${i}` }));
    const result = parseAiEdits(JSON.stringify({ edits }), allowed, 5);
    expect(result.edits).toHaveLength(5);
  });
});

describe("callAiModel", () => {
  const settings = readAiSettings({
    VISUALENGINE_AI_API_KEY: "sk-test",
    VISUALENGINE_AI_BASE_URL: "https://example.test/v1"
  });

  it("refuses to call when there is no key", async () => {
    await expect(
      callAiModel(readAiSettings({}), { system: "s", user: "u" })
    ).rejects.toBeInstanceOf(AiNotConfiguredError);
  });

  it("posts to the chat endpoint with the key in a header", async () => {
    let seenUrl = "";
    let seenAuth = "";
    const fakeFetch = async (url: string, init: any) => {
      seenUrl = url;
      seenAuth = init.headers.Authorization;
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: "{\"edits\":[]}" } }] })
      };
    };
    const text = await callAiModel(settings, { system: "s", user: "u" }, fakeFetch);
    expect(seenUrl).toBe("https://example.test/v1/chat/completions");
    expect(seenAuth).toBe("Bearer sk-test");
    expect(text).toContain("edits");
  });

  it("reports a provider error without leaking the key", async () => {
    const fakeFetch = async () => ({
      ok: false,
      status: 401,
      text: async () => "bad key"
    });
    const error = await callAiModel(settings, { system: "s", user: "u" }, fakeFetch).catch(
      (e) => e
    );
    expect(error).toBeInstanceOf(AiUpstreamError);
    expect(error.message).toContain("401");
    expect(error.message).not.toContain("sk-test");
  });
});
