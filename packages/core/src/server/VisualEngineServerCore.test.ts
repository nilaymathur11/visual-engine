import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as parser from "@babel/parser";
import traverse from "@babel/traverse";
import { VisualEngineServerCore } from "./VisualEngineServerCore";
import { GitSyncService } from "../sync/GitSyncService";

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

  it("keeps the formatting of lines that did not change", () => {
    const formatted = [
      "import {",
      "  Alpha,",
      "  Beta,",
      '} from "example";',
      "",
      "export function App() {",
      "  return (",
      '    <main className="page">',
      "      <h1 className=\"title\">Old text</h1>",
      "    </main>",
      "  );",
      "}",
      ""
    ].join("\n");

    const updated = VisualEngineServerCore.mutateCodeString(
      formatted,
      "src/App.tsx:App:h1:9:6",
      { text: "New text" }
    );

    expect(updated).toContain('import {\n  Alpha,\n  Beta,\n} from "example";');
    expect(updated).toContain('    <main className="page">\n');
    expect(updated).toContain("New text");
    expect(updated).not.toContain("Old text");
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

describe("GitSyncService.isValidBranchName", () => {
  it("accepts normal branch names", () => {
    for (const name of ["main", "develop", "release/1.2", "feature/login-page", "fix_123"]) {
      expect(GitSyncService.isValidBranchName(name)).toBe(true);
    }
  });

  it("rejects names GitHub would refuse or that break the API path", () => {
    for (const name of [
      "",
      " main",
      "main ",
      "-bad",
      "a..b",
      "a//b",
      "/main",
      "main/",
      "main.lock",
      "main.",
      "a b",
      "a~b",
      "a^b",
      "a:b",
      "a?b",
      "a*b",
      "a[b",
      "a\\b",
      "@{upstream}",
      "HEAD",
      "@",
      "x".repeat(201)
    ]) {
      expect(GitSyncService.isValidBranchName(name)).toBe(false);
    }
  });

  it("rejects non-string input", () => {
    expect(GitSyncService.isValidBranchName(undefined)).toBe(false);
    expect(GitSyncService.isValidBranchName(null)).toBe(false);
    expect(GitSyncService.isValidBranchName(42)).toBe(false);
  });
});

describe("VisualEngineServerCore.mutateCodeString style edits", () => {
  const code = [
    "export function App() {",
    "  return (",
    '    <h1 data-ve-id="src/App.tsx:App:h1:3:4" style={{ fontWeight: 800, color: "red" }}>Title</h1>',
    "  );",
    "}"
  ].join("\n");
  const veId = "src/App.tsx:App:h1:3:4";

  function parses(source: string) {
    return parser.parse(source, { sourceType: "module", plugins: ["jsx", "typescript"] });
  }

  it("merges a style change and keeps the other inline styles", () => {
    const updated = VisualEngineServerCore.mutateCodeString(code, veId, {
      style: { fontStyle: "italic" }
    });
    expect(updated).toContain("fontWeight");
    expect(updated).toContain("800");
    expect(updated).toContain("color");
    expect(updated).toContain('"red"');
    expect(updated).toContain("fontStyle");
    expect(updated).toContain('"italic"');
    expect(() => parses(updated)).not.toThrow();
  });

  it("replaces an existing style value", () => {
    const updated = VisualEngineServerCore.mutateCodeString(code, veId, {
      style: { fontWeight: "normal" }
    });
    expect(updated).toContain('"fontWeight": "normal"');
    expect(updated).not.toContain("800");
    expect(updated).toContain('"red"');
  });

  it("removes a style property when the value is null", () => {
    const updated = VisualEngineServerCore.mutateCodeString(code, veId, {
      style: { fontWeight: null }
    });
    expect(updated).not.toContain("fontWeight");
    expect(updated).toContain("color");
    expect(updated).toContain('"red"');
    expect(() => parses(updated)).not.toThrow();
  });

  it("removes the whole style attribute when no property is left", () => {
    const single = [
      "export function App() {",
      "  return (",
      '    <h1 data-ve-id="src/App.tsx:App:h1:3:4" style={{ fontStyle: "italic" }}>Title</h1>',
      "  );",
      "}"
    ].join("\n");
    const updated = VisualEngineServerCore.mutateCodeString(single, veId, {
      style: { fontStyle: null }
    });
    expect(updated).not.toContain("style=");
    expect(() => parses(updated)).not.toThrow();
  });

  it("adds a style attribute when the element has none", () => {
    const plain = [
      "export function App() {",
      "  return (",
      '    <h1 data-ve-id="src/App.tsx:App:h1:3:4">Title</h1>',
      "  );",
      "}"
    ].join("\n");
    const updated = VisualEngineServerCore.mutateCodeString(plain, veId, {
      style: { fontWeight: "bold" }
    });
    expect(updated).toContain('"fontWeight": "bold"');
    expect(() => parses(updated)).not.toThrow();
  });

  it("leaves the code unchanged when a removed style property was not there", () => {
    const plain = [
      "export function App() {",
      "  return (",
      '    <h1 data-ve-id="src/App.tsx:App:h1:3:4">Title</h1>',
      "  );",
      "}"
    ].join("\n");
    const updated = VisualEngineServerCore.mutateCodeString(plain, veId, {
      style: { fontWeight: null }
    });
    expect(updated).toBe(plain);
  });
});
