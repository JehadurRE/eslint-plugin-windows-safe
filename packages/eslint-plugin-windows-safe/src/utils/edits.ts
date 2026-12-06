import type { Rule } from "eslint";
import { bindingOf, lookup, toRuleNode, type Node } from "./modules.js";

export interface NamePlan {
  /** Expression text that refers to the function, such as `pathToFileURL` or `url.pathToFileURL`. */
  expr: string;
  fixes: (fixer: Rule.RuleFixer) => Rule.Fix[];
}

interface Wanted {
  sources: readonly string[];
  imported: string;
  fallbackLocal: string;
  member: string;
}

function isModule(context: Rule.RuleContext): boolean {
  const ast = context.sourceCode.ast as { sourceType?: string };
  if (ast.sourceType === "script") return false;
  if (ast.sourceType === "module") return true;
  return context.languageOptions?.sourceType !== "script";
}

function programOf(context: Rule.RuleContext): Node & { type: "Program"; body: Node[] } {
  return context.sourceCode.ast as Node & { type: "Program"; body: Node[] };
}

function isDirective(stmt: Node): boolean {
  return (
    stmt.type === "ExpressionStatement" &&
    stmt.expression.type === "Literal" &&
    typeof stmt.expression.value === "string"
  );
}

function nameIsFree(context: Rule.RuleContext, name: string): boolean {
  const scope = context.sourceCode.getScope(toRuleNode(programOf(context)));
  return !scope.set.get(name);
}

function insertHeader(
  context: Rule.RuleContext,
  fixer: Rule.RuleFixer,
  line: string,
): Rule.Fix {
  const sourceCode = context.sourceCode;
  const program = programOf(context);
  let after: Node | null = null;
  for (const stmt of program.body) {
    if (stmt.type === "ImportDeclaration") {
      after = stmt;
      continue;
    }
    if (isDirective(stmt)) {
      after = stmt;
      continue;
    }
    break;
  }
  if (after) return fixer.insertTextAfter(after, `\n${line}`);

  const text = sourceCode.getText();
  let index = 0;
  if (text.startsWith("#!")) {
    const nl = text.indexOf("\n");
    index = nl === -1 ? text.length : nl + 1;
  }
  return fixer.insertTextBeforeRange([index, index], `${line}\n`);
}

/**
 * Pick an existing binding for `imported` from one of `sources`, or plan an
 * import/require that adds one. Used by the pathToFileURL and path.join fixes.
 */
export function planNamedImport(
  context: Rule.RuleContext,
  wanted: Wanted,
): NamePlan {
  const none: NamePlan = { expr: wanted.fallbackLocal, fixes: () => [] };
  const program = programOf(context);

  for (const stmt of program.body) {
    if (stmt.type !== "ImportDeclaration") continue;
    if ("importKind" in stmt && stmt.importKind === "type") continue;
    const source =
      stmt.source.type === "Literal" && typeof stmt.source.value === "string"
        ? stmt.source.value
        : null;
    if (!source || !wanted.sources.includes(source)) continue;

    for (const spec of stmt.specifiers) {
      if (spec.type === "ImportSpecifier" && !("importKind" in spec && spec.importKind === "type")) {
        const imported =
          spec.imported.type === "Identifier"
            ? spec.imported.name
            : "value" in spec.imported && spec.imported.value === wanted.imported
              ? wanted.imported
              : null;
        if (imported === wanted.imported) {
          return { expr: spec.local.name, fixes: () => [] };
        }
      }
      if (
        spec.type === "ImportNamespaceSpecifier" ||
        spec.type === "ImportDefaultSpecifier"
      ) {
        return {
          expr: `${spec.local.name}.${wanted.member}`,
          fixes: () => [],
        };
      }
    }

    const valueSpecs = stmt.specifiers.filter(
      (spec) =>
        spec.type === "ImportSpecifier" &&
        !("importKind" in spec && spec.importKind === "type"),
    );
    const anchor = valueSpecs[valueSpecs.length - 1];
    if (anchor) {
      return {
        expr: wanted.fallbackLocal,
        fixes: (fixer) => [
          fixer.insertTextAfter(anchor, `, ${wanted.fallbackLocal}`),
        ],
      };
    }
  }

  for (const stmt of program.body) {
    if (stmt.type !== "VariableDeclaration") continue;
    for (const decl of stmt.declarations) {
      if (decl.id.type === "Identifier" && decl.init) {
        const binding = bindingOf(
          context,
          lookup(context, decl.id),
        );
        if (
          binding &&
          wanted.sources.includes(binding.source) &&
          (binding.imported === "*" || binding.imported === "default")
        ) {
          return { expr: `${decl.id.name}.${wanted.member}`, fixes: () => [] };
        }
      }
      if (decl.id.type !== "ObjectPattern" || !decl.init) continue;
      const init = decl.init;
      if (init.type !== "CallExpression") continue;
      const callee = init.callee;
      if (callee.type !== "Identifier" || callee.name !== "require") continue;
      const arg = init.arguments[0];
      const source =
        arg && arg.type === "Literal" && typeof arg.value === "string"
          ? arg.value
          : null;
      if (!source || !wanted.sources.includes(source)) continue;
      for (const prop of decl.id.properties) {
        if (prop.type !== "Property") continue;
        const imported =
          prop.key.type === "Identifier"
            ? prop.key.name
            : prop.key.type === "Literal" && typeof prop.key.value === "string"
              ? prop.key.value
              : null;
        const local =
          prop.value.type === "Identifier" ? prop.value.name : null;
        if (imported === wanted.imported && local) {
          return { expr: local, fixes: () => [] };
        }
      }
      const last = decl.id.properties[decl.id.properties.length - 1];
      if (last) {
        return {
          expr: wanted.fallbackLocal,
          fixes: (fixer) => [
            fixer.insertTextAfter(last, `, ${wanted.fallbackLocal}`),
          ],
        };
      }
    }
  }

  const local = nameIsFree(context, wanted.fallbackLocal)
    ? wanted.fallbackLocal
    : `${wanted.fallbackLocal}FromNode`;
  const moduleId = wanted.sources.includes("node:url")
    ? "node:url"
    : wanted.sources.includes("node:path")
      ? "node:path"
      : wanted.sources[0];
  if (!moduleId) return none;

  if (isModule(context)) {
    const line =
      local === wanted.fallbackLocal
        ? `import { ${wanted.imported} } from '${moduleId}';`
        : `import { ${wanted.imported} as ${local} } from '${moduleId}';`;
    return {
      expr: local,
      fixes: (fixer) => [insertHeader(context, fixer, line)],
    };
  }

  const line = `const { ${wanted.imported}${
    local === wanted.imported ? "" : `: ${local}`
  } } = require('${moduleId}');`;
  return {
    expr: local,
    fixes: (fixer) => [insertHeader(context, fixer, line)],
  };
}

export function planPathToFileURL(context: Rule.RuleContext): NamePlan {
  return planNamedImport(context, {
    sources: ["node:url", "url"],
    imported: "pathToFileURL",
    fallbackLocal: "pathToFileURL",
    member: "pathToFileURL",
  });
}

export function planPathJoin(context: Rule.RuleContext): NamePlan {
  const namespace = planExistingPathNamespace(context);
  if (namespace) return namespace;
  return planNamedImport(context, {
    sources: ["node:path", "path"],
    imported: "join",
    fallbackLocal: "join",
    member: "join",
  });
}

function planExistingPathNamespace(
  context: Rule.RuleContext,
): NamePlan | null {
  for (const stmt of programOf(context).body) {
    if (stmt.type !== "ImportDeclaration") continue;
    const source =
      stmt.source.type === "Literal" && typeof stmt.source.value === "string"
        ? stmt.source.value
        : null;
    if (source !== "node:path" && source !== "path") continue;
    for (const spec of stmt.specifiers) {
      if (
        spec.type === "ImportNamespaceSpecifier" ||
        spec.type === "ImportDefaultSpecifier"
      ) {
        return { expr: `${spec.local.name}.join`, fixes: () => [] };
      }
    }
  }
  return null;
}
