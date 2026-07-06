import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as babel from "@babel/core";
import * as fs from "fs";
import * as path from "path";
import { ReactKnowledgeProvider, visualEngineBabelPlugin } from "./index";
import { GraphCompilerContext } from "@visualengine/graph-core";
import { globalASTCache } from "./parser";

vi.mock("@visualengine/database", () => ({
  validateLicenseDirectly: vi.fn().mockImplementation(async (key: string) => {
    if (key === "INVALID_KEY") {
      return { valid: false, reason: "Invalid or missing API License Key" };
    }
    return { valid: true };
  })
}));

describe("VisualEngine Compiler tests", () => {
  const tempDir = path.join(__dirname, "../temp-test-workspace");

  beforeEach(() => {
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
    globalASTCache.clear();
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("should compile JSX nodes and inject data-ve-id properties using Babel Plugin", () => {
    const code = `
      import React from "react";
      export default function WelcomeCard() {
        return (
          <div className="card">
            <h1>Hello World</h1>
          </div>
        );
      }
    `;

    const result = babel.transformSync(code, {
      filename: "WelcomeCard.tsx",
      presets: [["@babel/preset-react", { runtime: "classic" }]],
      plugins: [visualEngineBabelPlugin("WelcomeCard.tsx")]
    });

    expect(result?.code).toContain('"data-ve-id": "WelcomeCard.tsx:WelcomeCard:div:');
    expect(result?.code).toContain('"data-ve-id": "WelcomeCard.tsx:WelcomeCard:h1:');
    expect(result?.code).toContain('"data-ve-file": "WelcomeCard.tsx"');
  });

  it("should auto-inject database metadata attributes for bindings", () => {
    const code = `
      import React from "react";
      export default function WelcomeCard({ db }) {
        return (
          <div className="card">
            <h1>{db.settings.bannerText}</h1>
            <input type="checkbox" checked={db.user.IsPremium} />
          </div>
        );
      }
    `;

    const result = babel.transformSync(code, {
      filename: "WelcomeCard.tsx",
      presets: [["@babel/preset-react", { runtime: "classic" }]],
      plugins: [visualEngineBabelPlugin("WelcomeCard.tsx")]
    });

    expect(result?.code).toContain('"data-ve-db-table": "settings"');
    expect(result?.code).toContain('"data-ve-db-column": "bannerText"');
    expect(result?.code).toContain('"data-ve-db-record-id": "rec_settings"');
    expect(result?.code).toContain('"data-ve-db-shard-id": "region_us_east"');
    expect(result?.code).toContain('"data-ve-db-table": "user"');
    expect(result?.code).toContain('"data-ve-db-column": "IsPremium"');
    expect(result?.code).toContain('"data-ve-db-record-id": "rec_user"');
    expect(result?.code).toContain('"data-ve-db-shard-id": "region_eu_west"');
  });

  it("should parse component structure and compile metadata nodes and edges via Provider", async () => {
    // Write a mock TSX component file
    const fileContent = `
      "use client"
      import { Button } from "@/components/ui/button";
      export function MainBanner({ title }: { title: string }) {
        return (
          <section className="banner">
            <h1>{title}</h1>
            <Button>Click Me</Button>
          </section>
        );
      }
    `;
    const targetFile = path.join(tempDir, "MainBanner.tsx");
    fs.writeFileSync(targetFile, fileContent);

    const provider = new ReactKnowledgeProvider();
    const context: GraphCompilerContext = {
      projectId: "test_project",
      commitHash: "commit_123",
      pnpmWorkspaceRoot: tempDir,
      apiKey: "VE_TEST_KEY_2026"
    };

    const contribution = await provider.execute(context);

    // Verify Component nodes
    const compNode = contribution.nodes.find((n) => n.type === "Component");
    expect(compNode).toBeDefined();
    expect(compNode?.properties.name).toBe("MainBanner");
    expect(compNode?.properties.isClientComponent).toBe(true);
    expect(compNode?.properties.isExported).toBe(true);

    // Verify JSXNode nodes
    const h1Node = contribution.nodes.find(
      (n) => n.type === "JSXNode" && n.properties.tagName === "h1"
    );
    expect(h1Node).toBeDefined();
    expect(h1Node?.properties.veId).toContain("MainBanner.tsx:MainBanner:h1:");

    // Verify Package nodes (External Component dependency)
    const buttonDepNode = contribution.nodes.find(
      (n) => n.type === "Package" && n.properties.name === "@/components/ui/button"
    );
    expect(buttonDepNode).toBeDefined();

    // Verify DECLARES_JSX edges
    const declaredEdge = contribution.edges.find(
      (e) => e.type === "DECLARES_JSX" && e.from === compNode?.id
    );
    expect(declaredEdge).toBeDefined();
  });

  it("should throw error if compiling graph with missing/invalid API License Key", async () => {
    const { KnowledgeGraphRegistry } = await import("@visualengine/graph-core");
    const registry = new KnowledgeGraphRegistry();
    const context = {
      projectId: "test_project",
      commitHash: "commit_123",
      pnpmWorkspaceRoot: tempDir,
      apiKey: "INVALID_KEY"
    };

    await expect(registry.compileGraph(context)).rejects.toThrow(
      "Invalid or missing API License Key"
    );
  });

  it("should parse file to SWC AST module using SWCParserAdapter", async () => {
    const fileContent = `
      export default function TestComp() {
        return <div>Test</div>;
      }
    `;
    const targetFile = path.join(tempDir, "TestComp.tsx");
    fs.writeFileSync(targetFile, fileContent);

    const { globalSWCCache } = await import("./swc-parser");
    const ast = globalSWCCache.getASTSync(targetFile);

    expect(ast.type).toBe("Module");
    expect(ast.body.length).toBeGreaterThan(0);
  });

  it("should extract Prisma DB bindings and handle explicit bindings & sensitive naming/comments", async () => {
    const fileContent = `
      // @ve-sensitive
      // @ve-lock
      export function PremiumDashboard() {
        const user = prisma.user.findUnique({ where: { id: "1" } });
        return (
          <div>
            {/* @ve-bind User.IsPremium */}
            <input type="checkbox" checked={user.IsPremium} />
            <input type="password" value="secret123" />
          </div>
        );
      }
    `;
    const targetFile = path.join(tempDir, "PremiumDashboard.tsx");
    fs.writeFileSync(targetFile, fileContent);

    const provider = new ReactKnowledgeProvider();
    const context: GraphCompilerContext = {
      projectId: "test_project",
      commitHash: "commit_123",
      pnpmWorkspaceRoot: tempDir,
      apiKey: "VE_TEST_KEY_2026"
    };

    const contribution = await provider.execute(context);

    // 1. Verify Component properties isSensitive & isLocked are set via comments
    const compNode = contribution.nodes.find((n) => n.type === "Component");
    expect(compNode).toBeDefined();
    expect(compNode?.properties.isSensitive).toBe(true);
    expect(compNode?.properties.isLocked).toBe(true);

    // 2. Verify explicit @ve-bind User.IsPremium DatabaseColumn is created and linked
    const dbColNode = contribution.nodes.find(
      (n) =>
        n.type === "DatabaseColumn" &&
        n.properties.dbTable === "User" &&
        n.properties.dbColumn === "IsPremium"
    );
    expect(dbColNode).toBeDefined();

    const isPremiumBindsEdge = contribution.edges.find(
      (e) => e.type === "BINDS_TO" && e.to === dbColNode?.id
    );
    expect(isPremiumBindsEdge).toBeDefined();

    // 3. Verify auto-detected Prisma binding from user.IsPremium
    // (both user.IsPremium expression and User.IsPremium comment resolve)
    const userDbColNode = contribution.nodes.find(
      (n) =>
        n.type === "DatabaseColumn" &&
        n.properties.dbTable === "user" &&
        n.properties.dbColumn === "IsPremium"
    );
    expect(userDbColNode).toBeDefined();

    // 4. Verify password input is marked sensitive due to name
    const passwordNode = contribution.nodes.find(
      (n) =>
        n.type === "JSXNode" &&
        n.properties.tagName === "input" &&
        n.properties.isSensitive === true
    );
    expect(passwordNode).toBeDefined();
  });

  it("should assert safety policies on mutations via VisualEngineGuardrails", async () => {
    const { VisualEngineGuardrails } = await import("@visualengine/shared");

    const allNodes = [
      {
        id: "comp_1",
        type: "Component",
        properties: { name: "SafeComponent", isSensitive: false, isLocked: false }
      },
      {
        id: "comp_2",
        type: "Component",
        properties: { name: "SecureComponent", isSensitive: true, isLocked: false }
      },
      {
        id: "jsx_1",
        type: "JSXNode",
        properties: {
          veId: "jsx_1",
          tagName: "div",
          isSensitive: false,
          isLocked: false,
          filePath: "src/Page.tsx"
        }
      },
      {
        id: "jsx_2",
        type: "JSXNode",
        properties: {
          veId: "jsx_2",
          tagName: "input",
          isSensitive: true,
          isLocked: false,
          filePath: "src/Page.tsx"
        }
      },
      {
        id: "jsx_3",
        type: "JSXNode",
        properties: {
          veId: "jsx_3",
          tagName: "input",
          isSensitive: false,
          isLocked: false,
          filePath: "src/auth/Page.tsx"
        }
      },
      {
        id: "db_col_1",
        type: "DatabaseColumn",
        properties: { dbTable: "user", dbColumn: "IsPremium", isSensitive: false, isLocked: false }
      },
      {
        id: "db_col_2",
        type: "DatabaseColumn",
        properties: {
          dbTable: "user",
          dbColumn: "passwordHash",
          isSensitive: true,
          isLocked: false
        }
      }
    ];

    const edges = [
      { from: "comp_1", to: "jsx_1", type: "DECLARES_JSX" },
      { from: "comp_2", to: "jsx_2", type: "DECLARES_JSX" },
      { from: "jsx_1", to: "db_col_1", type: "BINDS_TO" },
      { from: "jsx_1", to: "db_col_2", type: "BINDS_TO" } // bounds to sensitive db field
    ];

    // Case 1: Unauthorized role fails
    const userCtx = { role: "guest" };
    let res = VisualEngineGuardrails.validateMutation(allNodes[2], allNodes, edges, userCtx);
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain("unauthorized");

    // Case 2: Admin authorized for safe node
    const adminCtx = { role: "admin" };
    res = VisualEngineGuardrails.validateMutation(allNodes[2], allNodes, edges, adminCtx);
    // jsx_1 links to db_col_2 which is sensitive, so it should be blocked!
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain("sensitive");

    // Case 3: Block edit on sensitive node (jsx_2)
    res = VisualEngineGuardrails.validateMutation(allNodes[3], allNodes, edges, adminCtx);
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain("sensitive");

    // Case 4: Block edit on components declaring node inside a sensitive/blacklisted folder file path (jsx_3)
    res = VisualEngineGuardrails.validateMutation(allNodes[4], allNodes, edges, adminCtx);
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain("sensitive directories");

    // Case 5: Allowed mutation when clean
    const cleanNodes = [
      {
        id: "clean_comp",
        type: "Component",
        properties: { name: "Clean", isSensitive: false, isLocked: false }
      },
      {
        id: "clean_jsx",
        type: "JSXNode",
        properties: { veId: "clean_jsx", tagName: "p", filePath: "src/Landing.tsx" }
      },
      {
        id: "clean_db",
        type: "DatabaseColumn",
        properties: { dbTable: "products", dbColumn: "title", isSensitive: false }
      }
    ];
    const cleanEdges = [
      { from: "clean_comp", to: "clean_jsx", type: "DECLARES_JSX" },
      { from: "clean_jsx", to: "clean_db", type: "BINDS_TO" }
    ];
    res = VisualEngineGuardrails.validateMutation(cleanNodes[1], cleanNodes, cleanEdges, adminCtx);
    expect(res.allowed).toBe(true);
  });
});
