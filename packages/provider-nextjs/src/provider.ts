import * as path from "path";
import { glob } from "glob";
import {
  KnowledgeProvider,
  GraphCompilerContext,
  KnowledgeContribution
} from "@visualengine/graph-core";

export class NextJsRouteProvider implements KnowledgeProvider {
  public readonly name = "nextjs-route-provider";
  public readonly version = "1.0.0";

  public async execute(context: GraphCompilerContext): Promise<KnowledgeContribution> {
    const contribution: KnowledgeContribution = { nodes: [], edges: [] };
    const root = context.pnpmWorkspaceRoot;

    // 1. App Router Scanning: Scan for app/**/page.tsx and app/**/layout.tsx
    const appDirPattern = path.join(root, "**/app/**/page.{tsx,jsx,js}");
    const appPageFiles = await glob(appDirPattern, {
      ignore: ["**/node_modules/**", "**/dist/**", "**/.next/**", "**/build/**"]
    });

    for (const file of appPageFiles) {
      const relativeFilePath = path.relative(root, file);

      // Deduce route path patterns
      // e.g. app/dashboard/settings/page.tsx -> /dashboard/settings
      let routePath =
        "/" +
        path
          .dirname(relativeFilePath)
          .replace(/^.*app\/?/, "") // Remove parent folders leading to /app
          .replace(/\(.*\)\/?/g, "") // Remove Next.js group brackets like (marketing)
          .replace(/\/$/, ""); // Strip trailing slashes

      if (routePath === "") routePath = "/";

      const pageNodeId = `node:page:${relativeFilePath}`;
      const routeNodeId = `node:route:${routePath}`;

      // Register Page Node
      contribution.nodes.push({
        type: "Page",
        id: pageNodeId,
        properties: {
          filePath: relativeFilePath,
          routingType: "AppRouter"
        }
      });

      // Register Route Node
      contribution.nodes.push({
        type: "Route",
        id: routeNodeId,
        properties: {
          pathPattern: routePath
        }
      });

      // Link Route -[RENDERS_PAGE]-> Page
      contribution.edges.push({
        from: routeNodeId,
        to: pageNodeId,
        type: "RENDERS_PAGE"
      });

      // Trace layouts hierarchy inside the App Router path context
      const fileDir = path.dirname(file);
      const possibleLayout = path.join(fileDir, "layout.tsx");
      if (appPageFiles.some((f) => path.join(path.dirname(f), "layout.tsx") === possibleLayout)) {
        const relLayoutPath = path.relative(root, possibleLayout);
        const layoutNodeId = `node:layout:${relLayoutPath}`;

        contribution.nodes.push({
          type: "Layout",
          id: layoutNodeId,
          properties: {
            filePath: relLayoutPath
          }
        });

        // Link Page -[DEPENDS_ON]-> Layout
        contribution.edges.push({
          from: pageNodeId,
          to: layoutNodeId,
          type: "DEPENDS_ON"
        });
      }
    }

    // 2. Pages Router Scanning: Scan for pages/**/*.tsx
    const pagesDirPattern = path.join(root, "**/pages/**/*.{tsx,jsx,js}");
    const pagesFiles = await glob(pagesDirPattern, {
      ignore: [
        "**/node_modules/**",
        "**/dist/**",
        "**/.next/**",
        "**/build/**",
        "**/pages/api/**",
        "**/pages/_app.*",
        "**/pages/_document.*"
      ]
    });

    for (const file of pagesFiles) {
      const relativeFilePath = path.relative(root, file);

      // Deduce route path pattern
      // e.g. pages/blog/[id].tsx -> /blog/[id]
      const ext = path.extname(relativeFilePath);
      let routePath =
        "/" +
        relativeFilePath
          .replace(/^.*pages\/?/, "") // Strip leading dirs
          .replace(new RegExp(`${ext}$`), "") // Strip extensions
          .replace(/\/index$/, ""); // Strip index references

      if (routePath === "") routePath = "/";

      const pageNodeId = `node:page:${relativeFilePath}`;
      const routeNodeId = `node:route:${routePath}`;

      contribution.nodes.push({
        type: "Page",
        id: pageNodeId,
        properties: {
          filePath: relativeFilePath,
          routingType: "PagesRouter"
        }
      });

      contribution.nodes.push({
        type: "Route",
        id: routeNodeId,
        properties: {
          pathPattern: routePath
        }
      });

      contribution.edges.push({
        from: routeNodeId,
        to: pageNodeId,
        type: "RENDERS_PAGE"
      });
    }

    return contribution;
  }
}
