import type { Rule, Scope } from "eslint";
import type { Node as EstreeNode } from "estree";

/**
 * ESLint's `Rule.Node` requires a `parent` that child properties are not typed
 * with. Runtime nodes have it. This alias is the estree node plus optional
 * parent, so expressions can be passed through the analyzer.
 */
export type Node = EstreeNode & { parent?: Node | null };

export function toRuleNode(node: Node): Rule.Node {
  return node as Rule.Node;
}

const PATH_SOURCES = new Set(["path", "node:path"]);
const URL_SOURCES = new Set(["url", "node:url"]);
const CP_SOURCES = new Set(["child_process", "node:child_process"]);
const CROSS_SPAWN_SOURCES = new Set(["cross-spawn"]);

const PATH_METHODS = new Set([
  "join",
  "resolve",
  "normalize",
  "dirname",
  "relative",
]);

const URL_METHODS = new Set(["pathToFileURL", "fileURLToPath"]);

const CP_METHODS = new Set([
  "spawn",
  "spawnSync",
  "execFile",
  "execFileSync",
  "exec",
  "execSync",
  "fork",
]);

export interface Binding {
  source: string;
  /** Named export, "default", or "*" for a namespace / require() of the module. */
  imported: string;
}

function isTypeOnlyImport(node: object): boolean {
  return "importKind" in node && node.importKind === "type";
}

function importedName(spec: {
  imported: { type: string; name?: string; value?: unknown };
}): string | null {
  if (spec.imported.type === "Identifier" && typeof spec.imported.name === "string") {
    return spec.imported.name;
  }
  if (spec.imported.type === "Literal" && typeof spec.imported.value === "string") {
    return spec.imported.value;
  }
  return null;
}

const UNWRAP = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSTypeAssertion",
  "TSNonNullExpression",
  "TSInstantiationExpression",
  "ChainExpression",
  "ParenthesizedExpression",
]);

export function unwrap(node: Node): Node {
  let current = node;
  while (UNWRAP.has(current.type)) {
    if (!("expression" in current)) break;
    const inner = current.expression;
    if (!inner || typeof inner !== "object" || !("type" in inner)) break;
    current = inner;
  }
  return current;
}

export function lookup(
  context: Rule.RuleContext,
  node: Node & { name: string },
): Scope.Variable | null {
  let scope: Scope.Scope | null = context.sourceCode.getScope(toRuleNode(node));
  while (scope) {
    const found = scope.set.get(node.name);
    if (found) return found;
    scope = scope.upper;
  }
  return null;
}

function literalString(node: Node | null | undefined): string | null {
  if (!node || node.type !== "Literal" || typeof node.value !== "string") {
    return null;
  }
  return node.value;
}

function requireSource(
  context: Rule.RuleContext,
  node: Node | null | undefined,
): string | null {
  if (!node || node.type !== "CallExpression") return null;
  const callee = unwrap(node.callee);
  if (callee.type !== "Identifier" || callee.name !== "require") return null;
  const binding = lookup(context, callee);
  if (binding && binding.defs.length > 0) return null;
  return literalString(node.arguments[0]);
}

export function bindingOf(
  context: Rule.RuleContext,
  variable: Scope.Variable | null,
): Binding | null {
  if (!variable) return null;
  for (const def of variable.defs) {
    if (
      def.type === "ImportBinding" &&
      def.parent &&
      def.parent.type === "ImportDeclaration"
    ) {
      const source = literalString(def.parent.source);
      if (!source) continue;
      if (isTypeOnlyImport(def.parent)) continue;
      const spec = def.node;
      if (spec.type === "ImportDefaultSpecifier") {
        return { source, imported: "default" };
      }
      if (spec.type === "ImportNamespaceSpecifier") {
        return { source, imported: "*" };
      }
      if (spec.type === "ImportSpecifier") {
        if (isTypeOnlyImport(spec)) continue;
        const imported = importedName(spec);
        if (!imported) continue;
        return { source, imported };
      }
    }
    if (def.type === "Variable" && def.node.type === "VariableDeclarator") {
      const source = requireSource(context, def.node.init);
      if (!source) continue;
      if (def.node.id.type === "Identifier") {
        return { source, imported: "*" };
      }
      if (def.node.id.type === "ObjectPattern") {
        for (const prop of def.node.id.properties) {
          if (prop.type !== "Property") continue;
          const local =
            prop.value.type === "Identifier" ? prop.value.name : null;
          if (local !== variable.name) continue;
          const imported =
            prop.key.type === "Identifier"
              ? prop.key.name
              : prop.key.type === "Literal" && typeof prop.key.value === "string"
                ? prop.key.value
                : null;
          if (imported) return { source, imported };
        }
      }
    }
  }
  return null;
}

function propName(node: Node): string | null {
  if (node.type !== "MemberExpression" || node.computed) return null;
  if (node.property.type === "Identifier") return node.property.name;
  return null;
}

export type PathKind = "platform" | "posix" | "win32";

export interface PathCall {
  method: "join" | "resolve" | "normalize" | "dirname" | "relative";
  kind: PathKind;
}

function isPathNamespace(binding: Binding | null): boolean {
  return (
    !!binding &&
    PATH_SOURCES.has(binding.source) &&
    (binding.imported === "*" || binding.imported === "default")
  );
}

function pathQualifier(
  context: Rule.RuleContext,
  object: Node,
): PathKind | null {
  const node = unwrap(object);
  if (node.type === "Identifier") {
    return isPathNamespace(bindingOf(context, lookup(context, node)))
      ? "platform"
      : null;
  }
  if (node.type !== "MemberExpression") return null;
  const name = propName(node);
  if (name !== "posix" && name !== "win32") return null;
  const base = unwrap(node.object);
  if (base.type !== "Identifier") return null;
  return isPathNamespace(bindingOf(context, lookup(context, base)))
    ? name
    : null;
}

export function pathCallInfo(
  context: Rule.RuleContext,
  callee: Node,
): PathCall | null {
  const node = unwrap(callee);
  if (node.type === "Identifier") {
    const binding = bindingOf(context, lookup(context, node));
    if (
      binding &&
      PATH_SOURCES.has(binding.source) &&
      PATH_METHODS.has(binding.imported)
    ) {
      return {
        method: binding.imported as PathCall["method"],
        kind: "platform",
      };
    }
    return null;
  }
  if (node.type !== "MemberExpression") return null;
  const method = propName(node);
  if (!method || !PATH_METHODS.has(method)) return null;
  const kind = pathQualifier(context, node.object);
  if (!kind) return null;
  return { method: method as PathCall["method"], kind };
}

export type UrlCall = "pathToFileURL" | "fileURLToPath";

function isUrlNamespace(binding: Binding | null): boolean {
  return (
    !!binding &&
    URL_SOURCES.has(binding.source) &&
    (binding.imported === "*" || binding.imported === "default")
  );
}

export function urlCallInfo(
  context: Rule.RuleContext,
  callee: Node,
): UrlCall | null {
  const node = unwrap(callee);
  if (node.type === "Identifier") {
    const binding = bindingOf(context, lookup(context, node));
    if (
      binding &&
      URL_SOURCES.has(binding.source) &&
      URL_METHODS.has(binding.imported)
    ) {
      return binding.imported as UrlCall;
    }
    return null;
  }
  if (node.type !== "MemberExpression") return null;
  const method = propName(node);
  if (method !== "pathToFileURL" && method !== "fileURLToPath") return null;
  const object = unwrap(node.object);
  if (object.type !== "Identifier") return null;
  return isUrlNamespace(bindingOf(context, lookup(context, object)))
    ? method
    : null;
}

export type CpLib = "child_process" | "cross-spawn";

export interface CpCall {
  lib: CpLib;
  method: string;
}

function isCrossSpawnValue(binding: Binding | null): boolean {
  return (
    !!binding &&
    CROSS_SPAWN_SOURCES.has(binding.source) &&
    (binding.imported === "*" || binding.imported === "default")
  );
}

function isCpNamespace(binding: Binding | null): boolean {
  return (
    !!binding &&
    CP_SOURCES.has(binding.source) &&
    (binding.imported === "*" || binding.imported === "default")
  );
}

export function cpCallInfo(
  context: Rule.RuleContext,
  callee: Node,
): CpCall | null {
  const node = unwrap(callee);
  if (node.type === "Identifier") {
    const binding = bindingOf(context, lookup(context, node));
    if (isCrossSpawnValue(binding)) {
      return { lib: "cross-spawn", method: "spawn" };
    }
    if (
      binding &&
      CP_SOURCES.has(binding.source) &&
      CP_METHODS.has(binding.imported)
    ) {
      return { lib: "child_process", method: binding.imported };
    }
    return null;
  }
  if (node.type !== "MemberExpression") return null;
  const method = propName(node);
  if (!method) return null;
  const object = unwrap(node.object);
  if (object.type !== "Identifier") return null;
  const binding = bindingOf(context, lookup(context, object));
  if (isCrossSpawnValue(binding) && (method === "sync" || method === "spawn")) {
    return { lib: "cross-spawn", method: method === "sync" ? "sync" : "spawn" };
  }
  if (isCpNamespace(binding) && CP_METHODS.has(method)) {
    return { lib: "child_process", method };
  }
  return null;
}

export function isUnboundGlobal(
  context: Rule.RuleContext,
  node: Node,
  name: string,
): boolean {
  if (node.type !== "Identifier" || node.name !== name) return false;
  const binding = lookup(context, node);
  return !binding || binding.defs.length === 0;
}
