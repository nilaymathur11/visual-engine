import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as fs from "fs";
import * as path from "path";
import { NextJsRouteProvider } from "./provider";
import { GraphCompilerContext } from "@visualengine/graph-core";

vi.mock("@visualengine/database", () => ({
  validateLicenseDirectly: vi.fn().mockImplementation(async (key: string) => {
    if (key === "INVALID_KEY") {
      return { valid: false, reason: "Invalid or missing API License Key" };
    }
    return { valid: true };
  })
}));

describe("NextJsRouteProvider tests", () => {
  const tempDir = path.join(__dirname, "../temp-test-workspace");

  beforeEach(() => {
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("should extract App Router structures, routes, and layout dependency connections", async () => {
    // 1. Create a mock App Router file structure
    const appDir = path.join(tempDir, "app/dashboard/settings");
    fs.mkdirSync(appDir, { recursive: true });
    fs.writeFileSync(
      path.join(appDir, "page.tsx"),
      "export default function Page() { return null; }"
    );
    fs.writeFileSync(
      path.join(appDir, "layout.tsx"),
      "export default function Layout({ children }: any) { return children; }"
    );

    const provider = new NextJsRouteProvider();
    const context: GraphCompilerContext = {
      projectId: "next_app",
      commitHash: "commit_abc",
      pnpmWorkspaceRoot: tempDir,
      apiKey: "VE_TEST_KEY_2026"
    };

    const contribution = await provider.execute(context);

    // Verify Route node
    const routeNode = contribution.nodes.find(
      (n) => n.type === "Route" && n.properties.pathPattern === "/dashboard/settings"
    );
    expect(routeNode).toBeDefined();

    // Verify Page node
    const pageNode = contribution.nodes.find(
      (n) => n.type === "Page" && n.properties.routingType === "AppRouter"
    );
    expect(pageNode).toBeDefined();

    // Verify Layout node
    const layoutNode = contribution.nodes.find((n) => n.type === "Layout");
    expect(layoutNode).toBeDefined();

    // Verify RENDERS_PAGE edges
    const rendersPageEdge = contribution.edges.find(
      (e) => e.type === "RENDERS_PAGE" && e.from === routeNode?.id && e.to === pageNode?.id
    );
    expect(rendersPageEdge).toBeDefined();

    // Verify DEPENDS_ON edges
    const nestedLayoutEdge = contribution.edges.find(
      (e) => e.type === "DEPENDS_ON" && e.from === pageNode?.id && e.to === layoutNode?.id
    );
    expect(nestedLayoutEdge).toBeDefined();
  });

  it("should extract Pages Router structures and routes", async () => {
    // 2. Create a mock Pages Router file structure
    const pagesDir = path.join(tempDir, "pages/blog");
    fs.mkdirSync(pagesDir, { recursive: true });
    fs.writeFileSync(
      path.join(pagesDir, "[id].tsx"),
      "export default function BlogPost() { return null; }"
    );

    const provider = new NextJsRouteProvider();
    const context: GraphCompilerContext = {
      projectId: "next_pages",
      commitHash: "commit_xyz",
      pnpmWorkspaceRoot: tempDir,
      apiKey: "VE_TEST_KEY_2026"
    };

    const contribution = await provider.execute(context);

    // Verify Route node
    const routeNode = contribution.nodes.find(
      (n) => n.type === "Route" && n.properties.pathPattern === "/blog/[id]"
    );
    expect(routeNode).toBeDefined();

    // Verify Page node
    const pageNode = contribution.nodes.find(
      (n) => n.type === "Page" && n.properties.routingType === "PagesRouter"
    );
    expect(pageNode).toBeDefined();
  });
});
