import { z } from "zod";

// ==========================================
// 1. Semantic Node Ontologies
// ==========================================

export const NodeTypeSchema = z.enum([
  "Repository",
  "Package",
  "Route",
  "Page",
  "Layout",
  "Component",
  "JSXNode",
  "DynamicExpression",
  "APIEndpoint",
  "DatabaseTable",
  "DatabaseColumn",
  "TranslationKey",
  "DesignToken",
  "FeatureFlag",
  "Owner",
  "Permission"
]);

export type NodeType = z.infer<typeof NodeTypeSchema>;

// High-Level Node Representation in the Index Graph
export interface GraphNode {
  id: string; // Unique, deterministic string identifier
  type: NodeType;
  properties: Record<string, any>;
}

// Low-Level AST Metadata reference (offloaded to CDN/S3 content-addressed blobs)
export interface ASTMetadataRef {
  veId: string;
  sourceFile: string;
  lineStart: number;
  lineEnd: number;
  byteSpan: string; // e.g., "102:450"
  blobHash: string; // SHA-256 hash of the full AST metadata JSON file
}

// ==========================================
// 2. Semantic Relationship Ontologies
// ==========================================

export const RelationshipTypeSchema = z.enum([
  "CONTAINS_PACKAGE",
  "DECLARES_ROUTE",
  "RENDERS_PAGE",
  "INSTANTIATES_COMPONENT",
  "DECLARES_JSX",
  "EVALUATES_VIA",
  "QUERIES_DATA",
  "MUTATES_DATA",
  "DEPENDS_ON",
  "STYLED_BY",
  "OWNED_BY",
  "PROTECTED_BY",
  "AFFECTS_FLAG",
  "BINDS_TO"
]);

export type RelationshipType = z.infer<typeof RelationshipTypeSchema>;

export interface GraphEdge {
  from: string; // Source Node ID
  to: string; // Target Node ID
  type: RelationshipType;
  properties?: Record<string, any>;
}

// ==========================================
// 3. Central Application Knowledge Graph Index
// ==========================================

export interface ApplicationKnowledgeGraph {
  projectId: string;
  commitHash: string;
  timestamp: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
}
