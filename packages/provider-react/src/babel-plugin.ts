import { PluginObj, NodePath, PluginPass } from "@babel/core";
import * as t from "@babel/types";
import * as path from "path";

export function visualEngineBabelPlugin(relativeFilePath?: string): PluginObj {
  return {
    name: "visualengine-babel-instrumenter",
    visitor: {
      Program: {
        enter(programPath: NodePath<t.Program>) {
          // The override reader only exists in the browser after hydration.
          // Return the original props during SSR and before overrides load.
          const hasHelper = programPath.node.body.some(
            (node) =>
              t.isFunctionDeclaration(node) &&
              t.isIdentifier(node.id) &&
              node.id.name === "_ve_getOverride"
          );
          if (hasHelper) return;
          const helper = t.functionDeclaration(
            t.identifier("_ve_getOverride"),
            [t.identifier("id"), t.identifier("props")],
            t.blockStatement([
              t.variableDeclaration("const", [
                t.variableDeclarator(
                  t.identifier("fn"),
                  t.conditionalExpression(
                    t.binaryExpression(
                      "!==",
                      t.unaryExpression("typeof", t.identifier("globalThis")),
                      t.stringLiteral("undefined")
                    ),
                    t.memberExpression(
                      t.identifier("globalThis"),
                      t.identifier("_ve_getOverride")
                    ),
                    t.identifier("undefined")
                  )
                )
              ]),
              t.returnStatement(
                t.conditionalExpression(
                  t.binaryExpression(
                    "===",
                    t.unaryExpression("typeof", t.identifier("fn")),
                    t.stringLiteral("function")
                  ),
                  t.callExpression(t.identifier("fn"), [
                    t.identifier("id"),
                    t.identifier("props")
                  ]),
                  t.identifier("props")
                )
              )
            ])
          );
          programPath.unshiftContainer("body", helper);
        }
      },
      JSXElement(jsxElementPath: NodePath<t.JSXElement>, state: PluginPass) {
        const openingElement = jsxElementPath.node.openingElement;
        const tagNameNode = openingElement.name;
        
        let tagName = "element";
        if (t.isJSXIdentifier(tagNameNode)) {
          tagName = tagNameNode.name;
        } else if (t.isJSXMemberExpression(tagNameNode)) {
          tagName = tagNameNode.property.name;
        }
        
        // A wrapper span is not valid inside tables, selects and similar parents,
        // so leave those components untagged.
        const parentNameNode = t.isJSXElement(jsxElementPath.parent)
          ? jsxElementPath.parent.openingElement.name
          : null;
        const parentTagName =
          parentNameNode && t.isJSXIdentifier(parentNameNode) ? parentNameNode.name : "";
        const invalidWrapperParent = [
          "table",
          "tbody",
          "thead",
          "tfoot",
          "tr",
          "select",
          "optgroup"
        ].includes(parentTagName.toLowerCase());

        // Next.js metadata and head components must not get a DOM wrapper.
        const nonVisualComponent = ["Script", "Head"].includes(tagName);

        // Check if it's an uppercase React component or Icon
        if (
          /^[A-Z]/.test(tagName) &&
          tagName !== "Fragment" &&
          !tagName.startsWith("React.") &&
          !invalidWrapperParent &&
          !nonVisualComponent
        ) {
          // Check if already wrapped
          if (
            jsxElementPath.parentPath.isJSXElement() &&
            t.isJSXIdentifier(jsxElementPath.parentPath.node.openingElement.name) &&
            jsxElementPath.parentPath.node.openingElement.name.name === "span" &&
            jsxElementPath.parentPath.node.openingElement.attributes.some(
              (attr) => t.isJSXAttribute(attr) && attr.name.name === "data-ve-id"
            )
          ) {
            return;
          }

          const filePath =
            typeof relativeFilePath === "string" && relativeFilePath
              ? relativeFilePath
              : state.file.opts.filename || "unknown.tsx";
          const relPath = path.isAbsolute(filePath)
            ? path.relative(process.cwd(), filePath)
            : filePath;

          let componentName = "AnonymousComponent";
          let currentParent: NodePath<t.Node> | null = jsxElementPath.parentPath;
          while (currentParent) {
            if (currentParent.isFunctionDeclaration() && currentParent.node.id) {
              componentName = currentParent.node.id.name;
              break;
            }
            if (currentParent.isVariableDeclarator() && t.isIdentifier(currentParent.node.id)) {
              componentName = currentParent.node.id.name;
              break;
            }
            if (currentParent.isClassDeclaration() && currentParent.node.id) {
              componentName = currentParent.node.id.name;
              break;
            }
            currentParent = currentParent.parentPath;
          }

          const loc = jsxElementPath.node.loc;
          const line = loc ? loc.start.line : 0;
          const col = loc ? loc.start.column : 0;
          const veId = `${relPath}:${componentName}:${tagName}:${line}:${col}`;

          // Create <span style={{ display: "contents" }} data-ve-id="...">...</span>
          const spanWrapper = t.jsxElement(
            t.jsxOpeningElement(t.jsxIdentifier("span"), [
              t.jsxAttribute(
                t.jsxIdentifier("style"),
                t.jsxExpressionContainer(
                  t.objectExpression([
                    t.objectProperty(t.identifier("display"), t.stringLiteral("contents"))
                  ])
                )
              ),
              t.jsxAttribute(t.jsxIdentifier("data-ve-id"), t.stringLiteral(veId)),
              t.jsxAttribute(t.jsxIdentifier("data-ve-file"), t.stringLiteral(relPath))
            ]),
            t.jsxClosingElement(t.jsxIdentifier("span")),
            [jsxElementPath.node]
          );

          jsxElementPath.replaceWith(spanWrapper);
          jsxElementPath.skip();
        }
      },
      JSXOpeningElement(jsxPath: NodePath<t.JSXOpeningElement>, state: PluginPass) {
        const filePath =
          typeof relativeFilePath === "string" && relativeFilePath
            ? relativeFilePath
            : state.file.opts.filename || "unknown.tsx";
        const relPath = path.isAbsolute(filePath)
          ? path.relative(process.cwd(), filePath)
          : filePath;

        // Traverse upwards to find the parent Component function
        let componentName = "AnonymousComponent";
        let currentParent: NodePath<t.Node> | null = jsxPath.parentPath;

        while (currentParent) {
          if (currentParent.isFunctionDeclaration() && currentParent.node.id) {
            componentName = currentParent.node.id.name;
            break;
          }
          if (currentParent.isVariableDeclarator() && t.isIdentifier(currentParent.node.id)) {
            componentName = currentParent.node.id.name;
            break;
          }
          if (currentParent.isClassDeclaration() && currentParent.node.id) {
            componentName = currentParent.node.id.name;
            break;
          }
          currentParent = currentParent.parentPath;
        }

        // Exclude elements inside local utility functions that do not start with Uppercase
        if (!/^[A-Z]/.test(componentName)) {
          return;
        }

        const tagNameNode = jsxPath.node.name;
        let tagName = "element";
        if (t.isJSXIdentifier(tagNameNode)) {
          tagName = tagNameNode.name;
        } else if (t.isJSXMemberExpression(tagNameNode)) {
          const formatJSXMember = (node: t.JSXMemberExpression): string => {
            const objName = t.isJSXIdentifier(node.object)
              ? node.object.name
              : formatJSXMember(node.object as unknown as t.JSXMemberExpression);
            return `${objName}.${node.property.name}`;
          };
          tagName = formatJSXMember(tagNameNode);
        }

        // Skip uppercase React components (like Icons, Router, etc.)
        // We only instrument standard lowercase HTML elements.
        if (/^[A-Z]/.test(tagName)) {
          return;
        }

        // Tags that hold metadata, scripts or the document shell are not UI
        // content. Some, like <script>, reject extra attributes in Next.js.
        const skippedTags = [
          "html",
          "head",
          "body",
          "script",
          "style",
          "link",
          "meta",
          "base",
          "noscript",
          "template"
        ];
        if (skippedTags.includes(tagName.toLowerCase())) {
          return;
        }

        const loc = jsxPath.node.loc;
        const line = loc ? loc.start.line : 0;
        const col = loc ? loc.start.column : 0;

        const veId = `${relPath}:${componentName}:${tagName}:${line}:${col}`;

        // Ensure we do not inject duplicate properties if already compiled
        const hasId = jsxPath.node.attributes.some(
          (attr) => t.isJSXAttribute(attr) && attr.name.name === "data-ve-id"
        );
        if (hasId) return;

        // Auto-detect database bindings (e.g., db.user.username or draftDb.settings.bannerText)
        let dbTable = "";
        let dbColumn = "";

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const scanForDbBindings = (node: any) => {
          if (!node || typeof node !== "object") return;
          // Do not recurse into nested JSXElements; child elements own their own bindings
          if (t.isJSXElement(node)) return;
          if (t.isMemberExpression(node)) {
            if (
              t.isMemberExpression(node.object) &&
              t.isIdentifier(node.object.object) &&
              (node.object.object.name === "db" || node.object.object.name === "draftDb") &&
              t.isIdentifier(node.object.property) &&
              t.isIdentifier(node.property)
            ) {
              dbTable = node.object.property.name;
              dbColumn = node.property.name;
              return;
            }
          }
          for (const key of Object.keys(node)) {
            const val = node[key];
            if (Array.isArray(val)) {
              for (const item of val) {
                scanForDbBindings(item);
                if (dbTable) return;
              }
            } else if (val && typeof val === "object") {
              scanForDbBindings(val);
              if (dbTable) return;
            }
          }
        };

        // Scan only this element's attributes and direct non-JSX children
        for (const attr of jsxPath.node.attributes) {
          scanForDbBindings(attr);
          if (dbTable) break;
        }
        if (!dbTable && t.isJSXElement(jsxPath.parent)) {
          for (const child of jsxPath.parent.children) {
            if (!t.isJSXElement(child)) {
              scanForDbBindings(child);
              if (dbTable) break;
            }
          }
        }

        // 1. Build properties list for defaultProps object
        const propsProperties: t.ObjectProperty[] = [];
        let keyAttributeNode: t.JSXAttribute | null = null;

        jsxPath.node.attributes.forEach((attr) => {
          if (t.isJSXAttribute(attr)) {
            if (attr.name.name === "key") {
              keyAttributeNode = attr;
              return;
            }
            if (typeof attr.name.name === "string") {
              const key = attr.name.name;
              let val: t.Expression = t.booleanLiteral(true);
              if (attr.value) {
                if (t.isStringLiteral(attr.value)) {
                  val = t.stringLiteral(attr.value.value);
                } else if (t.isJSXExpressionContainer(attr.value)) {
                  if (!t.isJSXEmptyExpression(attr.value.expression)) {
                    val = attr.value.expression;
                  }
                }
              }
              propsProperties.push(t.objectProperty(t.stringLiteral(key), val));
            }
          }
        });

        const parentElement = jsxPath.parent as t.JSXElement;
        let childrenExpression: t.Expression | null = null;
        if (parentElement && parentElement.children && parentElement.children.length > 0) {
          if (parentElement.children.length === 1 && t.isJSXText(parentElement.children[0])) {
            childrenExpression = t.stringLiteral(parentElement.children[0].value.trim());
          }
        }
        if (childrenExpression) {
          propsProperties.push(t.objectProperty(t.stringLiteral("children"), childrenExpression));
        }

        // 2. Build _ve_getOverride call
        const getOverrideCall = t.callExpression(
          t.identifier("_ve_getOverride"),
          [
            t.stringLiteral(veId),
            t.objectExpression(propsProperties)
          ]
        );

        // 3. Replace element attributes with spread and metadata
        const metadataAttributes: any[] = [
          t.jsxAttribute(t.jsxIdentifier("data-ve-id"), t.stringLiteral(veId)),
          t.jsxAttribute(t.jsxIdentifier("data-ve-file"), t.stringLiteral(relPath)),
          t.jsxSpreadAttribute(getOverrideCall)
        ];

        if (keyAttributeNode) {
          metadataAttributes.push(keyAttributeNode);
        }

        if (dbTable && dbColumn) {
          const autoRecordId = `rec_${dbTable}`;
          const autoShardId =
            dbTable === "settings"
              ? "region_us_east"
              : dbTable === "user"
                ? "region_eu_west"
                : "default";

          metadataAttributes.push(
            t.jsxAttribute(t.jsxIdentifier("data-ve-db-table"), t.stringLiteral(dbTable)),
            t.jsxAttribute(t.jsxIdentifier("data-ve-db-column"), t.stringLiteral(dbColumn)),
            t.jsxAttribute(t.jsxIdentifier("data-ve-db-record-id"), t.stringLiteral(autoRecordId)),
            t.jsxAttribute(t.jsxIdentifier("data-ve-db-shard-id"), t.stringLiteral(autoShardId))
          );
        }

        jsxPath.node.attributes = metadataAttributes;

        // 4. Overwrite JSX children dynamic mapping
        if (childrenExpression) {
          parentElement.children = [
            t.jsxExpressionContainer(
              t.memberExpression(
                getOverrideCall,
                t.identifier("children")
              )
            )
          ];
        }
      }
    }
  };
}
