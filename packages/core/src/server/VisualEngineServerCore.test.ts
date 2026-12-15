import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as parser from "@babel/parser";
import traverse from "@babel/traverse";
import { VisualEngineServerCore } from "./VisualEngineServerCore";

describe("VisualEngineServerCore.parseVeId", () => {
  it("splits a veId and keeps colons inside the file path", () => {
    const parsed = VisualEngineServerCore.parseVeId("C:/app/src/App.tsx:InnerApp:h1:12:5");
    expect(parsed).toEqual({
      filePath: "C:/app/src/App.tsx",
      tagName: "h1",
      lineStart: 12,
      colStart: 5
    });
  });

  it("returns null for malformed ids", () => {
    expect(VisualEngineServerCore.parseVeId("not-a-ve-id")).toBeNull();
  });
});

describe("VisualEngineServerCore.mutateCodeString", () => {
  const code = [
    "export function App() {",
    "  return (",
    '    <h1 className="title">Old text</h1>',
    "  );",
    "}"
  ].join("\n");

  it("mutates an element found by its line and column (no data-ve-id on disk)", () => {
    const updated = VisualEngineServerCore.mutateCodeString(code, "src/App.tsx:App:h1:3:4", {
      text: "New text",
      className: "new-title"
    });

    expect(updated).toContain('className="new-title"');
    expect(updated).toContain("New text");
    expect(updated).not.toContain("Old text");
  });

  it("still mutates by data-ve-id when the attribute exists", () => {
    const tagged = [
      "export function App() {",
      "  return (",
      '    <span data-ve-id="src/Other.tsx:App:span:9:9">Hello</span>',
      "  );",
      "}"
    ].join("\n");

    const updated = VisualEngineServerCore.mutateCodeString(
      tagged,
      "src/Other.tsx:App:span:9:9",
      { text: "Hello world" }
    );

    expect(updated).toContain("Hello world");
  });

  it("writes dangerous text as a string literal, not as code", () => {
    const updated = VisualEngineServerCore.mutateCodeString(
      code,
      "src/App.tsx:App:h1:3:4",
      { text: "{process.exit(1)}" }
    );

    // Re-parse the result: a string literal adds no function call.
    const ast = parser.parse(updated, { sourceType: "module", plugins: ["jsx", "typescript"] });
    let callCount = 0;
    traverse(ast, {
      CallExpression() {
        callCount += 1;
      }
    });

    expect(callCount).toBe(0);
    expect(updated).toContain("process.exit(1)");
  });

  it("leaves the code unchanged when nothing matches", () => {
    const updated = VisualEngineServerCore.mutateCodeString(code, "src/App.tsx:App:h1:40:4", {
      text: "Nope"
    });
    expect(updated).toBe(code);
  });
});

describe("VisualEngineServerCore license check", () => {
  const previousKey = process.env.VISUALENGINE_SECRET_KEY;

  beforeEach(() => {
    process.env.VISUALENGINE_SECRET_KEY = "VE_TEST_KEY_2026";
  });

  afterEach(() => {
    if (previousKey === undefined) {
      delete process.env.VISUALENGINE_SECRET_KEY;
    } else {
      process.env.VISUALENGINE_SECRET_KEY = previousKey;
    }
  });

  it("accepts the environment secret for localhost", async () => {
    await expect(
      VisualEngineServerCore.validateLicenseOnline("VE_TEST_KEY_2026", "localhost:5173")
    ).resolves.toBe(true);
  });

  it("rejects a different key on localhost", async () => {
    await expect(
      VisualEngineServerCore.validateLicenseOnline("wrong-key", "localhost:5173")
    ).resolves.toBe(false);
  });

  it("accepts the environment secret on a deployed domain when no license DB is set", async () => {
    await expect(
      VisualEngineServerCore.validateLicenseOnline("VE_TEST_KEY_2026", "dripcheck-beta.vercel.app")
    ).resolves.toBe(true);
  });

  it("rejects a wrong key on a deployed domain", async () => {
    await expect(
      VisualEngineServerCore.validateLicenseOnline("wrong-key", "dripcheck-beta.vercel.app")
    ).resolves.toBe(false);
  });
});
