import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  PageDraftStore,
  sanitizePageKey,
  sanitizePageDraftState
} from "./PageDraftStore";

describe("PageDraftStore validation", () => {
  it("accepts normal page paths and trims a trailing slash", () => {
    expect(sanitizePageKey("/")).toEqual({ ok: true, value: "/" });
    expect(sanitizePageKey("/about")).toEqual({ ok: true, value: "/about" });
    expect(sanitizePageKey("/docs/start/")).toEqual({ ok: true, value: "/docs/start" });
  });

  it("rejects unsafe or malformed page paths", () => {
    for (const page of [
      "",
      "about",
      "//evil.example/x",
      "/a/../b",
      "/a/./b",
      "/a b",
      "https://example.com/page",
      "/page?x=1",
      "/" + "a".repeat(300),
      "/bad<>"
    ]) {
      expect(sanitizePageKey(page).ok).toBe(false);
    }
    expect(sanitizePageKey(undefined).ok).toBe(false);
    expect(sanitizePageKey(42).ok).toBe(false);
  });

  it("accepts a valid draft state", () => {
    const result = sanitizePageDraftState({
      db: { settings: { bannerText: "Hello" }, user: { IsPremium: true, role: "Admin" } },
      offsets: { "ve:1": { x: 10, y: -5 } },
      styles: { "ve:1": { bold: true, italic: false } },
      styleOrigins: { "ve:1": { fontWeight: "800", fontStyle: "" } },
      overrides: {
        "src/App.tsx:App:p:10:2": {
          veId: "src/App.tsx:App:p:10:2",
          filePath: "src/App.tsx",
          status: "draft",
          text: "New text",
          oldText: "Old text",
          style: { color: "#fff", fontWeight: null }
        }
      }
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.overrides?.["src/App.tsx:App:p:10:2"].text).toBe("New text");
    }
  });

  it("rejects unknown fields and unsafe values", () => {
    expect(sanitizePageDraftState({ db: {}, extra: 1 }).ok).toBe(false);
    expect(sanitizePageDraftState(null).ok).toBe(false);
    expect(sanitizePageDraftState("text").ok).toBe(false);
    expect(sanitizePageDraftState({ db: { settings: { nested: { a: 1 } } } }).ok).toBe(false);
    expect(sanitizePageDraftState({ db: { settings: { text: "a\u0000b" } } }).ok).toBe(false);
    expect(sanitizePageDraftState({ offsets: { "ve:1": { x: "10", y: 0 } } }).ok).toBe(false);
    expect(sanitizePageDraftState({ offsets: { "ve:1": { x: Infinity, y: 0 } } }).ok).toBe(false);
    expect(sanitizePageDraftState({ styles: { "ve:1": { "bad key": true } } }).ok).toBe(false);
    expect(sanitizePageDraftState({ styles: { "ve:1": { bold: { a: 1 } } } }).ok).toBe(false);
    expect(sanitizePageDraftState({ styleOrigins: { "ve:1": { fontWeight: 800 } } }).ok).toBe(false);
    expect(sanitizePageDraftState({ styleOrigins: { "ve:1": { "bad key": "x" } } }).ok).toBe(false);
    expect(sanitizePageDraftState({ styleOrigins: { "ve:1": { fontWeight: "a\u0000b" } } }).ok).toBe(false);
    expect(
      sanitizePageDraftState({ overrides: { "ve:1": { veId: "ve:1", unknown: "x" } } }).ok
    ).toBe(false);
    expect(
      sanitizePageDraftState({ overrides: { "ve:1": { veId: "ve:1", style: { "bad key": 1 } } } }).ok
    ).toBe(false);
  });

  it("enforces draft map, comment and lock limits", () => {
    const manyOffsets: Record<string, { x: number; y: number }> = {};
    for (let i = 0; i < 501; i++) manyOffsets[`node:${i}`] = { x: i, y: i };
    expect(sanitizePageDraftState({ offsets: manyOffsets }).ok).toBe(false);

    const manyComments = Array.from({ length: 101 }, (_, i) => ({
      id: `c${i}`,
      veId: "node:1",
      text: "Short note"
    }));
    expect(sanitizePageDraftState({ comments: manyComments }).ok).toBe(false);

    expect(
      sanitizePageDraftState({
        comments: [{ id: "c1", veId: "node:1", text: "x".repeat(301) }]
      }).ok
    ).toBe(false);
    expect(
      sanitizePageDraftState({
        comments: [{ id: "c1", veId: "node:1", text: "   " }]
      }).ok
    ).toBe(false);
    expect(
      sanitizePageDraftState({
        comments: [{ id: "c1", veId: "node:1", text: "Looks good", author: "Alex" }]
      }).ok
    ).toBe(true);

    expect(sanitizePageDraftState({ author: "x".repeat(81) }).ok).toBe(false);
    expect(sanitizePageDraftState({ author: "Alex" }).ok).toBe(true);
    expect(
      sanitizePageDraftState({
        locks: { a: { locked: false, veId: "node:1" } }
      }).ok
    ).toBe(false);
    expect(
      sanitizePageDraftState({
        locks: { a: { locked: true, veId: "node:1", scope: "bad" } }
      }).ok
    ).toBe(false);
    expect(
      sanitizePageDraftState({
        locks: {
          a: { locked: true, veId: "node:1", scope: "path", filePath: "src/App.tsx", label: "Hero" }
        }
      }).ok
    ).toBe(true);
  });

  it("rejects prototype keys and oversized drafts", () => {
    const protoDb = JSON.parse('{"__proto__":{"x":1}}');
    expect(sanitizePageDraftState({ db: protoDb }).ok).toBe(false);
    const protoStyles = JSON.parse('{"ve:1":{"__proto__":true}}');
    expect(sanitizePageDraftState({ styles: protoStyles }).ok).toBe(false);

    const bigDb: Record<string, Record<string, string>> = {};
    for (let t = 0; t < 5; t++) {
      bigDb[`table${t}`] = {};
      for (let f = 0; f < 30; f++) {
        bigDb[`table${t}`][`field${f}`] = "x".repeat(1900);
      }
    }
    const big = sanitizePageDraftState({ db: bigDb });
    expect(big.ok).toBe(false);
    if (!big.ok) expect(big.error).toContain("too large");
  });
});

describe("PageDraftStore memory fallback", () => {
  const savedTenant = process.env.VISUALENGINE_TENANT_ID;

  beforeEach(() => {
    process.env.VISUALENGINE_TENANT_ID = "draft-test-tenant";
    PageDraftStore.resetForTests(true);
  });

  afterEach(() => {
    if (savedTenant === undefined) delete process.env.VISUALENGINE_TENANT_ID;
    else process.env.VISUALENGINE_TENANT_ID = savedTenant;
  });

  it("saves, reads and deletes a draft per page", async () => {
    const state = {
      db: { settings: { bannerText: "Saved draft" } },
      offsets: { "node:1": { x: 4, y: 8 } },
      styles: { "node:1": { bold: true } },
      styleOrigins: { "node:1": { fontWeight: "800" } }
    };
    const saved = await PageDraftStore.saveDraft("/", state);
    expect(saved).toEqual({ ok: true, persisted: false });

    const loaded = await PageDraftStore.getDraft("/");
    expect(loaded?.state).toEqual(state);
    expect(typeof loaded?.updatedAt).toBe("string");

    // Another page has its own draft.
    expect(await PageDraftStore.getDraft("/about")).toBeNull();

    // A second save replaces the first one.
    const nextState = { db: { settings: { bannerText: "New draft" } } };
    await PageDraftStore.saveDraft("/", nextState);
    expect((await PageDraftStore.getDraft("/"))?.state).toEqual(nextState);

    await PageDraftStore.deleteDraft("/");
    expect(await PageDraftStore.getDraft("/")).toBeNull();
  });

  it("keeps tenants apart", async () => {
    await PageDraftStore.saveDraft("/", { db: { settings: { bannerText: "Tenant A" } } });
    process.env.VISUALENGINE_TENANT_ID = "other-tenant";
    expect(await PageDraftStore.getDraft("/")).toBeNull();
    process.env.VISUALENGINE_TENANT_ID = "draft-test-tenant";
    expect((await PageDraftStore.getDraft("/"))?.state.db?.settings.bannerText).toBe("Tenant A");
  });
});
