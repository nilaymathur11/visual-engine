import traverse from "@babel/traverse";
import * as t from "@babel/types";
import * as path from "path";
import { glob } from "glob";
import {
  KnowledgeProvider,
  GraphCompilerContext,
  KnowledgeContribution
} from "@visualengine/graph-core";
import { globalASTCache } from "./parser";

export class ReactKnowledgeProvider implements KnowledgeProvider {
  public readonly name = "react-knowledge-provider";
  public readonly version = "1.0.0";

  public async execute(context: GraphCompilerContext): Promise<KnowledgeContribution> {
    const contribution: KnowledgeContribution = { nodes: [], edges: [] };

    // Find all target .tsx and .jsx source files in the workspace (excluding node_modules and builds)
    const searchPattern = path.join(context.pnpmWorkspaceRoot, "**/*.{tsx,jsx}");
    const files = await glob(searchPattern, {
      ignore: ["**/node_modules/**", "**/dist/**", "**/.next/**", "**/build/**"]
    });

    for (const filePath of files) {
      const relativePath = path.relative(context.pnpmWorkspaceRoot, filePath);
      const ast = globalASTCache.getAST(filePath);

      // Traversal caches to construct local graph connections
      const fileImports = new Map<string, string>(); // LocalName -> Package/Source
      const fileExports = new Set<string>(); // Exported component names
      const fileComponents: Array<{
        name: string;
        node: t.FunctionDeclaration | t.VariableDeclarator | t.ClassDeclaration;
        nodeType: string;
        leadingComments?: t.Comment[];
      }> = [];
      const variableToDbTable = new Map<string, string>();

      // Pass 1: Parse Imports, Exports, and Component declarations
      traverse(ast, {
        ImportDeclaration(importPath) {
          const source = importPath.node.source.value;
          for (const specifier of importPath.node.specifiers) {
            fileImports.set(specifier.local.name, source);
          }
        },
        ExportNamedDeclaration(exportPath) {
          if (exportPath.node.declaration) {
            const decl = exportPath.node.declaration;
            if (t.isVariableDeclaration(decl)) {
              for (const declarator of decl.declarations) {
                if (t.isIdentifier(declarator.id)) {
                  fileExports.add(declarator.id.name);
                }
              }
            } else if (t.isFunctionDeclaration(decl) && decl.id) {
              fileExports.add(decl.id.name);
            }
          }
          for (const specifier of exportPath.node.specifiers) {
            const name = t.isIdentifier(specifier.exported)
              ? specifier.exported.name
              : t.isStringLiteral(specifier.exported)
                ? specifier.exported.value
                : "unknown";
            fileExports.add(name);
          }
        },
        ExportDefaultDeclaration(exportPath) {
          const decl = exportPath.node.declaration;
          if (t.isIdentifier(decl)) {
            fileExports.add(decl.name);
          } else if (t.isFunctionDeclaration(decl) && decl.id) {
            fileExports.add(decl.id.name);
          } else {
            fileExports.add("default");
          }
        },
        FunctionDeclaration(funcPath) {
          const name = funcPath.node.id?.name;
          if (name && /^[A-Z]/.test(name)) {
            let comments = funcPath.node.leadingComments || [];
            if (funcPath.parentPath && funcPath.parentPath.isExportDeclaration()) {
              const parentNode = funcPath.parentPath.node as t.Node & { leadingComments?: t.Comment[] };
              comments = parentNode.leadingComments || comments;
            }
            fileComponents.push({
              name,
              node: funcPath.node,
              nodeType: "Function",
              leadingComments: comments
            });
          }
        },
        VariableDeclarator(varPath) {
          const id = varPath.node.id;
          if (t.isIdentifier(id) && /^[A-Z]/.test(id.name)) {
            const init = varPath.node.init;
            if (init && (t.isArrowFunctionExpression(init) || t.isFunctionExpression(init))) {
              let comments = varPath.node.leadingComments || [];
              if (varPath.parentPath && varPath.parentPath.isVariableDeclaration()) {
                const varDecl = varPath.parentPath.node;
                comments = varDecl.leadingComments || comments;
                if (
                  varPath.parentPath.parentPath &&
                  varPath.parentPath.parentPath.isExportDeclaration()
                ) {
                  const parentNode = varPath.parentPath.parentPath.node as t.Node & { leadingComments?: t.Comment[] };
                  comments = parentNode.leadingComments || comments;
                }
              }
              fileComponents.push({
                name: id.name,
                node: varPath.node,
                nodeType: "Variable",
                leadingComments: comments
              });
            }
          }
          // Detect Prisma query variable declarations:
          // e.g. const user = await prisma.user.findUnique(...) or prisma.user.findFirst(...)
          const init = varPath.node.init;
          let callNode: t.CallExpression | null = null;
          if (init) {
            if (t.isAwaitExpression(init) && t.isCallExpression(init.argument)) {
              callNode = init.argument;
            } else if (t.isCallExpression(init)) {
              callNode = init;
            }
          }
          if (callNode && t.isMemberExpression(callNode.callee)) {
            const obj = callNode.callee.object;
            if (t.isMemberExpression(obj)) {
              const base = obj.object;
              const prop = obj.property;
              if (t.isIdentifier(base) && base.name === "prisma" && t.isIdentifier(prop)) {
                if (t.isIdentifier(id)) {
                  variableToDbTable.set(id.name, prop.name);
                }
              }
            }
          }
        }
      });

      // Pass 2: Register nodes and build relational edges
      for (const component of fileComponents) {
        const compNodeId = `node:component:${relativePath}:${component.name}`;

        // Extract leading comments on this component to check for ve-sensitive / ve-lock annotations
        let isCompSensitive = false;
        let isCompLocked = false;
        const commentsToInspect = component.leadingComments || [];
        for (const comment of commentsToInspect) {
          if (/@ve-sensitive/i.test(comment.value)) {
            isCompSensitive = true;
          }
          if (/@ve-lock/i.test(comment.value)) {
            isCompLocked = true;
          }
        }

        const sensitivePattern = /password|secret|apiKey|token|ssn|hash|creditcard/i;
        const compSensitiveByName = sensitivePattern.test(component.name);

        // Define ReactComponent Node
        contribution.nodes.push({
          type: "Component",
          id: compNodeId,
          properties: {
            name: component.name,
            filePath: relativePath,
            isClientComponent: fileASTIsClient(ast),
            isExported: fileExports.has(component.name) || fileExports.has("default"),
            isSensitive: isCompSensitive || compSensitiveByName,
            isLocked: isCompLocked
          }
        });

        // Scan the component block for internal JSX elements
        traverse(ast, {
          JSXOpeningElement(jsxPath) {
            // Confirm this JSX belongs to the active component scope
            let parentComponent = "Unknown";
            let parent: babel.NodePath | null = jsxPath.parentPath;
            while (parent) {
              if (parent.node === component.node) {
                parentComponent = component.name;
                break;
              }
              parent = parent.parentPath;
            }

            if (parentComponent !== component.name) return;

            const tagNameNode = jsxPath.node.name;
            let tagName = "element";
            if (t.isJSXIdentifier(tagNameNode)) {
              tagName = tagNameNode.name;
            }

            const loc = jsxPath.node.loc;
            const line = loc ? loc.start.line : 0;
            const col = loc ? loc.start.column : 0;
            const veId = `${relativePath}:${component.name}:${tagName}:${line}:${col}`;
            const jsxNodeId = `node:jsx:${veId}`;

            // Check comments on the JSXElement itself
            let isJSXSensitive = false;
            let isJSXLocked = false;
            const jsxElementNode = jsxPath.parent;
            const jsxComments: t.Comment[] = [];
            if (
              jsxElementNode &&
              (jsxElementNode.leadingComments || jsxElementNode.trailingComments)
            ) {
              jsxComments.push(...(jsxElementNode.leadingComments || []));
              jsxComments.push(...(jsxElementNode.trailingComments || []));
            }

            // Scan preceding siblings in parent children array for JSX comments: {/* ... */}
            const parentElementPath = jsxPath.parentPath;
            if (
              parentElementPath &&
              parentElementPath.parentPath &&
              (parentElementPath.parentPath.isJSXElement() ||
                parentElementPath.parentPath.isJSXFragment())
            ) {
              const parentNode = parentElementPath.parentPath.node as t.JSXElement | t.JSXFragment;
              const children = parentNode.children || [];
              const targetNode = parentElementPath.node;
              const targetIndex = children.indexOf(targetNode as t.JSXElement["children"][number]);
              if (targetIndex > 0) {
                for (let i = targetIndex - 1; i >= 0; i--) {
                  const sibling = children[i];
                  if (t.isJSXElement(sibling) || t.isJSXFragment(sibling)) {
                    break; // Stop scanning when hitting another element
                  }
                  if (t.isJSXExpressionContainer(sibling)) {
                    const expr = sibling.expression;
                    const containerComments = [
                      ...(sibling.leadingComments || []),
                      ...(sibling.trailingComments || []),
                      ...(expr.leadingComments || []),
                      ...(expr.trailingComments || []),
                      ...(expr.innerComments || [])
                    ];
                    jsxComments.push(...containerComments);
                  }
                }
              }
            }

            for (const comment of jsxComments) {
              if (/@ve-sensitive/i.test(comment.value)) {
                isJSXSensitive = true;
              }
              if (/@ve-lock/i.test(comment.value)) {
                isJSXLocked = true;
              }
            }

            // Check attribute sensitive properties & DB bindings
            let attrSensitiveByName = false;
            const foundBindings: Array<{ table: string; column: string }> = [];

            for (const attr of jsxPath.node.attributes) {
              if (t.isJSXAttribute(attr) && t.isJSXIdentifier(attr.name)) {
                const attrName = attr.name.name;
                if (sensitivePattern.test(attrName)) {
                  attrSensitiveByName = true;
                }
                if (t.isStringLiteral(attr.value)) {
                  if (sensitivePattern.test(attr.value.value)) {
                    attrSensitiveByName = true;
                  }
                  if (attrName === "type" && attr.value.value === "password") {
                    attrSensitiveByName = true;
                  }
                }

                // Detect database bindings in expressions like checked={user.IsPremium}
                const value = attr.value;
                if (t.isJSXExpressionContainer(value)) {
                  const expr = value.expression;
                  if (t.isMemberExpression(expr)) {
                    const obj = expr.object;
                    const prop = expr.property;
                    if (t.isIdentifier(obj) && t.isIdentifier(prop)) {
                      const varName = obj.name;
                      const fieldName = prop.name;
                      if (variableToDbTable.has(varName)) {
                        foundBindings.push({
                          table: variableToDbTable.get(varName)!,
                          column: fieldName
                        });
                      }
                    }
                  }
                }
              }
            }

            // Also check for explicit comment bindings like: // @ve-bind User.IsPremium
            for (const comment of jsxComments) {
              const bindMatch = comment.value.match(/@ve-bind\s+([A-Za-z0-9_]+)\.([A-Za-z0-9_]+)/i);
              if (bindMatch) {
                foundBindings.push({
                  table: bindMatch[1],
                  column: bindMatch[2]
                });
              }
            }

            // 1. Create JSXNode Node
            contribution.nodes.push({
              type: "JSXNode",
              id: jsxNodeId,
              properties: {
                veId,
                tagName,
                lineStart: line,
                lineEnd: loc ? loc.end.line : line,
                filePath: relativePath,
                isSensitive: isJSXSensitive || attrSensitiveByName,
                isLocked: isJSXLocked
              }
            });

            // 2. Link Component -[DECLARES_JSX]-> JSXNode
            contribution.edges.push({
              from: compNodeId,
              to: jsxNodeId,
              type: "DECLARES_JSX"
            });

            // 3. Process DB data bindings
            for (const binding of foundBindings) {
              const dbColNodeId = `node:database:${binding.table}:${binding.column}`;
              const isDbColSensitive = sensitivePattern.test(binding.column);

              // Register DatabaseColumn node
              contribution.nodes.push({
                type: "DatabaseColumn",
                id: dbColNodeId,
                properties: {
                  dbTable: binding.table,
                  dbColumn: binding.column,
                  isSensitive: isDbColSensitive
                }
              });

              // Link JSXNode -[BINDS_TO]-> DatabaseColumn
              contribution.edges.push({
                from: jsxNodeId,
                to: dbColNodeId,
                type: "BINDS_TO"
              });
            }

            // 4. Trace if element targets a custom component import dependency
            if (fileImports.has(tagName)) {
              const packageSource = fileImports.get(tagName)!;
              const depNodeId = `node:package:${packageSource}`;

              // Register package as a Package node
              contribution.nodes.push({
                type: "Package",
                id: depNodeId,
                properties: { name: packageSource }
              });

              // Link JSXNode -[DEPENDS_ON]-> Package
              contribution.edges.push({
                from: jsxNodeId,
                to: depNodeId,
                type: "DEPENDS_ON"
              });
            }
          }
        });
      }
    }

    return contribution;
  }
}

// Helper: Checks if the file AST contains client declarations
function fileASTIsClient(ast: t.File): boolean {
  for (const directive of ast.program.directives) {
    if (directive.value.value === "use client") {
      return true;
    }
  }
  return false;
}
