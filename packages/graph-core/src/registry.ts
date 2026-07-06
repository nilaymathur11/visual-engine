import { ApplicationKnowledgeGraph, GraphNode, GraphEdge } from "./types";
import { validateLicenseDirectly } from "@visualengine/database";

export interface GraphCompilerContext {
  projectId: string;
  commitHash: string;
  pnpmWorkspaceRoot: string;
  apiKey: string; // Required license key validation
}

export interface KnowledgeContribution {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface KnowledgeProvider {
  name: string;
  version: string;
  execute(context: GraphCompilerContext): Promise<KnowledgeContribution>;
}

export class KnowledgeGraphRegistry {
  private providers: KnowledgeProvider[] = [];
  private nodesMap = new Map<string, GraphNode>();
  private edges: GraphEdge[] = [];

  public registerProvider(provider: KnowledgeProvider): void {
    this.providers.push(provider);
  }

  public async compileGraph(context: GraphCompilerContext): Promise<ApplicationKnowledgeGraph> {
    const verification = await validateLicenseDirectly(context.apiKey || "", "localhost");
    if (!verification.valid) {
      throw new Error(
        `[VisualEngine Security Error] Invalid or missing API License Key. VisualEngine platform is inaccessible. Reason: ${verification.reason || "Please renew your plan."}`
      );
    }

    this.nodesMap.clear();
    this.edges = [];

    // Execute all registered Providers to extract facts
    for (const provider of this.providers) {
      try {
        const contribution = await provider.execute(context);

        // Merge nodes and deduplicate properties by ID
        for (const node of contribution.nodes) {
          if (this.nodesMap.has(node.id)) {
            const existing = this.nodesMap.get(node.id)!;
            existing.properties = { ...existing.properties, ...node.properties };
          } else {
            this.nodesMap.set(node.id, node);
          }
        }

        // Add edges
        this.edges.push(...contribution.edges);
      } catch (err: any) {
        console.error(`Knowledge Provider [${provider.name}] failed:`, err);
        throw err;
      }
    }

    // Validate edge references to ensure referential integrity
    const validEdges = this.edges.filter((edge) => {
      const hasFrom = this.nodesMap.has(edge.from);
      const hasTo = this.nodesMap.has(edge.to);
      if (!hasFrom || !hasTo) {
        console.warn(
          `[Referential Integrity Warning] Skipped edge: (${edge.from}) -[:${edge.type}]-> (${edge.to})` +
            ` because one or both nodes are missing from the graph.`
        );
        return false;
      }
      return true;
    });

    return {
      projectId: context.projectId,
      commitHash: context.commitHash,
      timestamp: Date.now(),
      nodes: Array.from(this.nodesMap.values()),
      edges: validEdges
    };
  }
}
