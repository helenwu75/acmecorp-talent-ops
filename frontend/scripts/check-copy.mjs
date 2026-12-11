import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";

const frontendRoot = fileURLToPath(new URL("..", import.meta.url));
const sourceRoot = path.join(frontendRoot, "src");
const propNames = new Set([
  "title",
  "lede",
  "label",
  "sub",
  "placeholder",
  "hint",
  "children",
  "aria-label",
]);
const bannedPhrases = [
  "demo",
  "server",
  "note:",
  " = ",
  "trusted",
  "supported by",
  "will appear here",
  "suggested because",
  "sign-in",
  "cannot be checked",
  "records that",
  "what needs",
];
const extensions = new Set([".js", ".jsx", ".ts", ".tsx"]);
const hits = [];
let stringsChecked = 0;

function sourceFiles(directory) {
  if (!existsSync(directory)) return [];
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...sourceFiles(fullPath));
    } else if (extensions.has(path.extname(entry.name))) {
      files.push(fullPath);
    }
  }
  return files;
}

function normalizeText(text) {
  return text.replace(/\s+/g, " ").trim();
}

function addString(text, node, propName, context) {
  const normalized = normalizeText(text);
  if (!normalized) return;
  stringsChecked += 1;
  const line = node.loc?.start.line ?? 1;
  if (context.lines[line - 1]?.includes("// copy-ok")) return;
  const maxLength = propName === "hint" ? 140 : 80;
  if (normalized.length > maxLength) {
    hits.push({
      file: context.file,
      line,
      reason: `over ${maxLength} characters`,
      text: normalized,
    });
  }
  const lower = normalized.toLowerCase();
  for (const phrase of bannedPhrases) {
    if (lower.includes(phrase)) {
      hits.push({
        file: context.file,
        line,
        reason: `contains banned text ${JSON.stringify(phrase)}`,
        text: normalized,
      });
    }
  }
}

function visitStringNodes(node, propName, context) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) visitStringNodes(child, propName, context);
    return;
  }
  if (node.type === "JSXElement" || node.type === "JSXFragment") return;
  if (node.type === "StringLiteral") {
    addString(node.value, node, propName, context);
    return;
  }
  if (node.type === "TemplateLiteral") {
    for (const quasi of node.quasis) {
      addString(quasi.value.cooked ?? quasi.value.raw, quasi, propName, context);
    }
    return;
  }
  for (const value of Object.values(node)) visitStringNodes(value, propName, context);
}

function visitJsxChildren(children, context) {
  for (const child of children) {
    if (child.type === "JSXText") {
      addString(child.value, child, null, context);
    } else if (child.type === "JSXExpressionContainer") {
      visitStringNodes(child.expression, "children", context);
    }
  }
}

function visit(node, context) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) visit(child, context);
    return;
  }
  if (node.type === "JSXElement") {
    for (const attribute of node.openingElement.attributes) {
      if (
        attribute.type !== "JSXAttribute" ||
        !propNames.has(attribute.name.name)
      ) {
        continue;
      }
      if (attribute.value?.type === "StringLiteral") {
        addString(attribute.value.value, attribute.value, attribute.name.name, context);
      } else if (attribute.value?.type === "JSXExpressionContainer") {
        visitStringNodes(
          attribute.value.expression,
          attribute.name.name,
          context,
        );
      }
    }
    visitJsxChildren(node.children, context);
  } else if (node.type === "JSXFragment") {
    visitJsxChildren(node.children, context);
  }
  for (const value of Object.values(node)) visit(value, context);
}

const files = ["pages", "components"].flatMap((directory) =>
  sourceFiles(path.join(sourceRoot, directory)),
);

for (const file of files.sort()) {
  const source = readFileSync(file, "utf8");
  const relativeFile = path.relative(sourceRoot, file).split(path.sep).join("/");
  const context = {
    file: `src/${relativeFile}`,
    lines: source.split(/\r?\n/),
  };
  try {
    const ast = parse(source, {
      sourceType: "module",
      plugins: ["jsx", "typescript"],
    });
    visit(ast, context);
  } catch (error) {
    hits.push({
      file: context.file,
      line: error.loc?.line ?? 1,
      reason: "parse error",
      text: error.message,
    });
  }
}

for (const hit of hits) {
  console.error(
    `${hit.file}:${hit.line}: ${hit.reason}: ${JSON.stringify(hit.text)}`,
  );
}

if (hits.length) {
  process.exitCode = 1;
} else {
  console.log(`Copy check passed (${stringsChecked} strings checked).`);
}
