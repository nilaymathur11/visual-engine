import type { UserContext, ValidationResult, MinimalGraphNode, MinimalGraphEdge } from "@visualengine/types";

export class VisualEngineGuardrails {
  private static blacklistedKeywords = /password|secret|apiKey|token|ssn|hash|creditcard/i;
  private static blacklistedFiles = /auth|payment|admin|config/i;

  /**
   * Validates if a JSX element or database column can be mutated on runtime.
   * Enforces rules:
   * 1. If element has isLocked or isSensitive, reject.
   * 2. If parent Component has isLocked or isSensitive, reject.
   * 3. If target element has a BINDS_TO edge to a sensitive/locked DatabaseColumn, reject.
   * 4. If target file path matches blacklisted files, reject.
   * 5. If role is not 'admin' or 'owner', reject.
   */
  public static validateMutation(
    node: MinimalGraphNode,
    allNodes: MinimalGraphNode[],
    edges: MinimalGraphEdge[],
    context: UserContext
  ): ValidationResult {
    // 0. Role authorization checks
    if (context.role !== "admin" && context.role !== "owner") {
      return {
        allowed: false,
        reason: `User role [${context.role}] is unauthorized to perform runtime visual edits.`
      };
    }

    // 1. Direct checks on target node
    if (node.properties.isLocked) {
      return {
        allowed: false,
        reason: `Target node [${node.id}] is explicitly locked against editing.`
      };
    }

    if (node.properties.isSensitive) {
      return {
        allowed: false,
        reason: `Target node [${node.id}] contains sensitive fields and cannot be modified.`
      };
    }

    // 2. File path blacklist checks
    const filePath = node.properties.filePath;
    if (filePath && this.blacklistedFiles.test(filePath)) {
      return {
        allowed: false,
        reason: `Editing files inside sensitive directories [${filePath}] is blocked.`
      };
    }

    // 3. Check parent Component properties via DECLARES_JSX edge
    if (node.type === "JSXNode") {
      const declaringEdge = edges.find((e) => e.type === "DECLARES_JSX" && e.to === node.id);
      if (declaringEdge) {
        const parentComp = allNodes.find((n) => n.id === declaringEdge.from);
        if (parentComp) {
          if (parentComp.properties.isLocked) {
            return {
              allowed: false,
              reason: `Parent Component [${parentComp.properties.name}] is explicitly locked.`
            };
          }
          if (parentComp.properties.isSensitive) {
            return {
              allowed: false,
              reason: `Parent Component [${parentComp.properties.name}] is marked as sensitive.`
            };
          }
        }
      }
    }

    // 4. Trace Database Column bindings via BINDS_TO edges
    const boundEdges = edges.filter((e) => e.type === "BINDS_TO" && e.from === node.id);
    for (const edge of boundEdges) {
      const dbNode = allNodes.find((n) => n.id === edge.to);
      if (dbNode) {
        if (dbNode.properties.isLocked) {
          return {
            allowed: false,
            reason: `Database target [${dbNode.properties.dbTable}.${dbNode.properties.dbColumn}] is locked.`
          };
        }
        if (dbNode.properties.isSensitive) {
          return {
            allowed: false,
            reason: `Database target [${dbNode.properties.dbTable}.${dbNode.properties.dbColumn}] is sensitive.`
          };
        }
        // Name pattern check
        if (this.blacklistedKeywords.test(dbNode.properties.dbColumn)) {
          return {
            allowed: false,
            reason: `Database field [${dbNode.properties.dbTable}.${dbNode.properties.dbColumn}] has a blacklisted name.`
          };
        }
      }
    }

    return { allowed: true };
  }
}
