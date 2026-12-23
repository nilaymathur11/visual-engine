import * as parser from "@babel/parser";
import traverse from "@babel/traverse";
import * as t from "@babel/types";

export interface BranchVisualElement {
  veId: string;
  componentName?: string;
  tagName?: string;
  text?: string;
  className?: string;
  src?: string;
  href?: string;
  style?: Record<string, string | number | boolean>;
}

const SKIPPED_TAGS = new Set([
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
]);

function staticPrimitive(node: any): string | number | boolean | null | undefined {
  if (t.isStringLiteral(node)) return node.value;
  if (t.isNumericLiteral(node)) return node.value;
  if (t.isBooleanLiteral(node)) return node.value;
  if (t.isNullLiteral(node)) return null;
  if (t.isTemplateLiteral(node) && node.expressions.length === 0) {
    return node.quasis[0]?.value?.cooked ?? node.quasis[0]?.value?.raw;
  }
  return undefined;
}

function readStyleObject(node: any): Record<string, string | number | boolean> | undefined {
  if (!t.isObjectExpression(node)) return undefined;
  const style: Record<string, string | number | boolean> = {};
  for (const prop of node.properties) {
    if (!t.isObjectProperty(prop) || prop.computed) return undefined;
    let key: string | null = null;
    if (t.isIdentifier(prop.key)) key = prop.key.name;
    else if (t.isStringLiteral(prop.key)) key = prop.key.value;
    if (!key) return undefined;
    const value = staticPrimitive(prop.value);
    if (value === undefined || value === null) continue;
    style[key] = value;
  }
  return style;
}

function readAttributeValue(
  attr: any
): string | number | boolean | null | undefined | Record<string, string | number | boolean> {
  if (!attr.value) return true;
  if (t.isStringLiteral(attr.value)) return attr.value.value;
  if (t.isJSXExpressionContainer(attr.value)) {
    const expr = attr.value.expression;
    const primitive = staticPrimitive(expr);
    if (primitive !== undefined) return primitive;
    return readStyleObject(expr);
  }
  return undefined;
}

function readChildrenText(node: any): string | undefined {
  const children = Array.isArray(node.children) ? node.children : [];
  if (children.length === 0) return undefined;
  const parts: string[] = [];
  for (const child of children) {
    if (t.isJSXText(child)) {
      const value = child.value.replace(/\s+/g, " ").trim();
      if (value) parts.push(value);
    } else if (t.isJSXExpressionContainer(child) && !t.isJSXEmptyExpression(child.expression)) {
      const value = staticPrimitive(child.expression);
      if (typeof value === "string") {
        const text = value.replace(/\s+/g, " ").trim();
        if (text) parts.push(text);
      }
    }
  }
  const text = parts.join(" ").trim();
  return text.length > 0 ? text : undefined;
}

/**
 * Reads the visual values of every instrumented JSX element in one file.
 * The element ids use the same format as the Next/Vite Babel plugin.
 */
export function extractVisualElements(
  code: string,
  filePath: string
): Map<string, BranchVisualElement> {
  const elements = new Map<string, BranchVisualElement>();
  if (!code) return elements;
  let ast: any;
  try {
    ast = parser.parse(code, {
      sourceType: "module",
      plugins: ["jsx", "typescript"]
    });
  } catch {
    return elements;
  }
  traverse(ast, {
    JSXOpeningElement(pathNode: any) {
      const opening = pathNode.node;
      const nameNode = opening.name;
      let tagName = "element";
      if (t.isJSXIdentifier(nameNode)) {
        tagName = nameNode.name;
      } else if (t.isJSXMemberExpression(nameNode)) {
        const formatMember = (node: any): string =>
          t.isJSXIdentifier(node.object)
            ? node.object.name
            : `${formatMember(node.object)}.${node.property.name}`;
        tagName = formatMember(nameNode);
      }
      if (/^[A-Z]/.test(tagName)) return;
      if (SKIPPED_TAGS.has(tagName.toLowerCase())) return;

      let componentName = "AnonymousComponent";
      let currentParent: any = pathNode.parentPath;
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
      if (!/^[A-Z]/.test(componentName)) return;
      const loc = opening.loc;
      if (!loc) return;
      const line = loc.start.line;
      const col = loc.start.column;
      const veId = `${filePath}:${componentName}:${tagName}:${line}:${col}`;
      const item: BranchVisualElement = { veId, componentName, tagName };

      for (const attr of opening.attributes) {
        if (!t.isJSXAttribute(attr) || !t.isJSXIdentifier(attr.name)) continue;
        const attrName = attr.name.name;
        if (attrName !== "className" && attrName !== "src" && attrName !== "href" && attrName !== "style") {
          continue;
        }
        const value = readAttributeValue(attr);
        if (attrName === "style") {
          if (value && typeof value === "object") item.style = value;
        } else if (typeof value === "string") {
          item[attrName] = value;
        }
      }

      const parent = pathNode.parent;
      if (t.isJSXElement(parent)) {
        const text = readChildrenText(parent);
        if (text !== undefined) item.text = text;
      }
      elements.set(veId, item);
    }
  });
  return elements;
}

export interface BranchTextReplacement {
  oldText: string;
  newText: string;
}

function collectJsxTexts(code: string): string[] {
  const texts: string[] = [];
  if (!code) return texts;
  let ast: any;
  try {
    ast = parser.parse(code, { sourceType: "module", plugins: ["jsx", "typescript"] });
  } catch {
    return texts;
  }
  const pushText = (raw: string) => {
    const value = raw.replace(/\s+/g, " ").trim();
    if (value) texts.push(value);
  };
  traverse(ast, {
    JSXText(pathNode: any) {
      pushText(pathNode.node.value || "");
    },
    JSXExpressionContainer(pathNode: any) {
      const parent = pathNode.parent;
      if (!t.isJSXElement(parent) && !t.isJSXFragment(parent)) return;
      const expr = pathNode.node.expression;
      const value = staticPrimitive(expr);
      if (typeof value === "string") pushText(value);
    }
  });
  return texts;
}

/**
 * Aligns two text lists and returns the changed pairs.
 */
function diffTextLists(baseTexts: string[], headTexts: string[]): BranchTextReplacement[] {
  const replacements: BranchTextReplacement[] = [];
  const n = baseTexts.length;
  const m = headTexts.length;
  if (n === m) {
    for (let i = 0; i < n; i++) {
      if (baseTexts[i] !== headTexts[i]) {
        replacements.push({ oldText: baseTexts[i], newText: headTexts[i] });
      }
    }
    return replacements;
  }
  // Fall back to a simple LCS alignment when text nodes were added or removed.
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = baseTexts[i] === headTexts[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (baseTexts[i] === headTexts[j]) {
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return replacements;
}

/**
 * Returns the visual values and text replacements that differ between files.
 */
export function diffBranchFile(
  filePath: string,
  baseCode: string,
  headCode: string
): { overrides: Record<string, any>; textReplacements: BranchTextReplacement[] } {
  const base = extractVisualElements(baseCode, filePath);
  const head = extractVisualElements(headCode, filePath);
  const overrides: Record<string, any> = {};
  const withStableKeys = (items: BranchVisualElement[]) => {
    const counts = new Map<string, number>();
    return items.map((item) => {
      const prefix = `${item.componentName || ""}|${item.tagName || ""}`;
      const index = counts.get(prefix) || 0;
      counts.set(prefix, index + 1);
      return { item, key: `${prefix}|${index}` };
    });
  };
  const baseByKey = new Map(withStableKeys([...base.values()]).map((entry) => [entry.key, entry.item]));
  for (const { item: next, key } of withStableKeys([...head.values()])) {
    const prev = baseByKey.get(key);
    // Locate the element with the base line number, because the live canvas
    // uses the compiled base ids. Line shifts must not hide or break a change.
    const targetVeId = prev ? prev.veId : next.veId;
    if (overrides[targetVeId]) continue;
    const entry: Record<string, any> = { veId: targetVeId, filePath, status: "branch" };
    let changed = false;
    for (const field of ["text", "className", "src", "href"] as const) {
      if (next[field] !== undefined && (!prev || prev[field] !== next[field])) {
        entry[field] = next[field];
        if (field === "text" && prev?.text !== undefined) entry.oldText = prev.text;
        changed = true;
      }
    }
    if (next.style && Object.keys(next.style).length > 0) {
      const prevStyle = prev?.style || {};
      const styleDiff: Record<string, string | number | boolean> = {};
      for (const [key, value] of Object.entries(next.style)) {
        if (!prev || prevStyle[key] !== value) {
          styleDiff[key] = value;
          changed = true;
        }
      }
      if (Object.keys(styleDiff).length > 0) entry.style = styleDiff;
    }
    if (changed) overrides[targetVeId] = entry;
  }
  const textReplacements = diffTextLists(collectJsxTexts(baseCode), collectJsxTexts(headCode));
  return { overrides, textReplacements };
}

/**
 * Returns only the visual values that differ between the base and branch file.
 */
export function diffVisualFile(
  filePath: string,
  baseCode: string,
  headCode: string
): Record<string, any> {
  return diffBranchFile(filePath, baseCode, headCode).overrides;
}
