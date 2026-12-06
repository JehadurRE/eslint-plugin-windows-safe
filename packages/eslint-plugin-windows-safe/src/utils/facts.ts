import type { Rule, Scope } from "eslint";
import {
  pathCallInfo,
  unwrap,
  urlCallInfo,
  lookup,
  isUnboundGlobal,
  bindingOf,
  type Node,
} from "./modules.js";

/**
 * What an expression evaluates to, for the purpose of passing it to import().
 *
 * - absolute: a filesystem path that is absolute on every platform path.resolve
 *   touches, or that already has a Windows drive / UNC prefix. Safe to wrap in
 *   pathToFileURL().href.
 * - path-api: produced by path.join / normalize / dirname / relative (or a mix
 *   of a dangerous value and a safe one). Dangerous on Windows, but wrapping
 *   a relative result in pathToFileURL() would resolve it against process.cwd(),
 *   so there is no autofix.
 * - safe: a specifier Node can import on Windows (relative, bare, file URL, or
 *   pathToFileURL / new URL relative to import.meta.url).
 * - unknown: not enough local information. Not reported.
 */
export type FactKind = "absolute" | "path-api" | "safe" | "unknown";

export interface Fact {
  t: FactKind;
}

const analyzing = new WeakSet<Scope.Variable>();

export function isDangerous(fact: Fact): boolean {
  return fact.t === "absolute" || fact.t === "path-api";
}

export function isDefinitelyAbsolute(fact: Fact): boolean {
  return fact.t === "absolute";
}

function union(facts: Fact[]): Fact {
  if (facts.length === 0) return { t: "unknown" };
  const kinds = new Set(facts.map((fact) => fact.t));
  if (kinds.size === 1) {
    const only = facts[0];
    return only ? { t: only.t } : { t: "unknown" };
  }
  if (kinds.has("absolute") || kinds.has("path-api")) return { t: "path-api" };
  if (kinds.has("unknown")) return { t: "unknown" };
  return { t: "safe" };
}

function staticText(node: Node): string | null {
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis.map((quasi) => quasi.value.cooked ?? "").join("");
  }
  return null;
}

/**
 * A string used directly as an import specifier, not as a path.join argument.
 * A leading "/" is safe: Node treats it as a filesystem absolute path and
 * converts it itself. A Windows drive letter is not: URL parsing reads "C:"
 * as the scheme.
 */
export function classifyStaticSpecifier(value: string): Fact {
  if (
    value.startsWith("./") ||
    value.startsWith("../") ||
    value === "." ||
    value === ".."
  ) {
    return { t: "safe" };
  }
  if (/^(file|node|data|http|https|blob):/i.test(value)) return { t: "safe" };
  if (/^[A-Za-z]:[\\/]/.test(value) || value.startsWith("\\\\")) {
    return { t: "absolute" };
  }
  if (value.startsWith("/")) return { t: "safe" };
  if (value.includes("\\")) return { t: "path-api" };
  return { t: "safe" };
}

function isImportMeta(node: Node): boolean {
  return (
    node.type === "MetaProperty" &&
    node.meta.type === "Identifier" &&
    node.meta.name === "import" &&
    node.property.type === "Identifier" &&
    node.property.name === "meta"
  );
}

function isImportMetaUrl(node: Node): boolean {
  const value = unwrap(node);
  return (
    value.type === "MemberExpression" &&
    !value.computed &&
    value.property.type === "Identifier" &&
    value.property.name === "url" &&
    isImportMeta(value.object)
  );
}

function isPathToFileURLCall(context: Rule.RuleContext, node: Node): boolean {
  const value = unwrap(node);
  return (
    value.type === "CallExpression" &&
    urlCallInfo(context, value.callee) === "pathToFileURL"
  );
}

function stringIncludesUrlScheme(value: string): boolean {
  return /[a-z][a-z0-9+.-]*:/i.test(value);
}

export function classify(context: Rule.RuleContext, node: Node): Fact {
  const value = unwrap(node);

  if (value.type === "Literal" && typeof value.value === "string") {
    return classifyStaticSpecifier(value.value);
  }
  if (value.type === "TemplateLiteral" && value.expressions.length === 0) {
    const text = staticText(value);
    return text === null ? { t: "unknown" } : classifyStaticSpecifier(text);
  }
  if (value.type === "TemplateLiteral") {
    const prefix = value.quasis[0]?.value.cooked ?? "";
    if (
      prefix.startsWith("./") ||
      prefix.startsWith("../") ||
      /^(file|node|data|http|https|blob):/i.test(prefix)
    ) {
      return { t: "safe" };
    }
    const parts = value.expressions.map((expr) => classify(context, expr));
    if (parts.some((part) => part.t === "absolute")) return { t: "absolute" };
    if (parts.some((part) => part.t === "path-api")) return { t: "path-api" };
    return { t: "unknown" };
  }

  if (value.type === "Identifier") {
    if (
      (value.name === "__dirname" || value.name === "__filename") &&
      isUnboundGlobal(context, value, value.name)
    ) {
      return { t: "absolute" };
    }
    return factFromIdentifier(context, value);
  }

  if (value.type === "MemberExpression" && !value.computed) {
    if (
      value.property.type === "Identifier" &&
      (value.property.name === "dirname" || value.property.name === "filename") &&
      isImportMeta(value.object)
    ) {
      return { t: "absolute" };
    }
    if (
      value.property.type === "Identifier" &&
      (value.property.name === "href" || value.property.name === "toString") &&
      isPathToFileURLCall(context, value.object)
    ) {
      return { t: "safe" };
    }
    if (
      value.property.type === "Identifier" &&
      value.property.name === "href" &&
      value.object.type === "NewExpression"
    ) {
      return classifyNewUrl(context, value.object);
    }
  }

  if (value.type === "CallExpression") {
    const called = urlCallInfo(context, value.callee);
    if (called === "pathToFileURL") return { t: "safe" };
    if (called === "fileURLToPath") return { t: "absolute" };

    if (
      value.callee.type === "MemberExpression" &&
      !value.callee.computed &&
      value.callee.property.type === "Identifier" &&
      value.callee.property.name === "toString" &&
      isPathToFileURLCall(context, value.callee.object)
    ) {
      return { t: "safe" };
    }

    if (
      value.callee.type === "Identifier" &&
      value.callee.name === "String" &&
      isUnboundGlobal(context, value.callee, "String") &&
      value.arguments[0] &&
      isPathToFileURLCall(context, value.arguments[0])
    ) {
      return { t: "safe" };
    }

    if (
      value.callee.type === "MemberExpression" &&
      !value.callee.computed &&
      value.callee.property.type === "Identifier" &&
      value.callee.property.name === "cwd" &&
      value.callee.object.type === "Identifier" &&
      value.callee.object.name === "process" &&
      isUnboundGlobal(context, value.callee.object, "process")
    ) {
      return { t: "absolute" };
    }

    const pathCall = pathCallInfo(context, value.callee);
    if (pathCall) return classifyPathCall(context, pathCall, value.arguments);

    return { t: "unknown" };
  }

  if (value.type === "NewExpression") {
    return classifyNewUrl(context, value);
  }

  if (value.type === "BinaryExpression" && value.operator === "+") {
    return classifyConcat(context, value);
  }

  if (value.type === "ConditionalExpression") {
    return union([
      classify(context, value.consequent),
      classify(context, value.alternate),
    ]);
  }

  if (
    value.type === "LogicalExpression" &&
    (value.operator === "||" ||
      value.operator === "??" ||
      value.operator === "&&")
  ) {
    return union([classify(context, value.left), classify(context, value.right)]);
  }

  if (value.type === "SequenceExpression") {
    const last = value.expressions[value.expressions.length - 1];
    return last ? classify(context, last) : { t: "unknown" };
  }

  if (value.type === "AwaitExpression") return classify(context, value.argument);

  return { t: "unknown" };
}

function classifyNewUrl(context: Rule.RuleContext, node: Node): Fact {
  if (node.type !== "NewExpression" && node.type !== "CallExpression") {
    return { t: "unknown" };
  }
  const callee = unwrap(node.callee);
  if (
    callee.type !== "Identifier" ||
    callee.name !== "URL" ||
    !isUnboundGlobal(context, callee, "URL")
  ) {
    return { t: "unknown" };
  }
  const first = node.arguments[0];
  if (!first || first.type === "SpreadElement") return { t: "unknown" };
  const spec = classify(context, first);
  if (isDangerous(spec)) {
    // new URL("C:\\...") does not fix the drive-letter scheme. Keep the
    // finding, but do not offer pathToFileURL autofix around the URL itself.
    return { t: "path-api" };
  }
  const base = node.arguments[1];
  if (base && base.type !== "SpreadElement" && isImportMetaUrl(base)) {
    return { t: "safe" };
  }
  if (spec.t === "safe" && !base) return { t: "safe" };
  return { t: "unknown" };
}

function classifyConcat(
  context: Rule.RuleContext,
  node: Node & { type: "BinaryExpression" },
): Fact {
  const left = classify(context, node.left);
  const right = classify(context, node.right);
  const leftText = staticText(unwrap(node.left));
  if (
    leftText !== null &&
    (leftText.startsWith("./") ||
      leftText.startsWith("../") ||
      leftText === "." ||
      leftText === "..") &&
    !isDangerous(right)
  ) {
    return { t: "safe" };
  }
  if (left.t === "absolute" || right.t === "absolute") return { t: "absolute" };
  if (left.t === "path-api" || right.t === "path-api") return { t: "path-api" };
  if (left.t === "safe" && right.t === "safe") return { t: "safe" };
  return { t: "unknown" };
}

function segmentIsAbsolute(context: Rule.RuleContext, node: Node): boolean {
  if (node.type === "SpreadElement") return false;
  const fact = classify(context, node);
  if (fact.t === "absolute") return true;
  const text = staticText(unwrap(node));
  // Inside path.join, a leading slash forces an absolute filesystem path.
  // The same string passed straight to import() is safe, which is why this
  // check is local to the path API and not part of classifyStaticSpecifier.
  return text !== null && text.startsWith("/");
}

function classifyPathCall(
  context: Rule.RuleContext,
  call: { method: string; kind: "platform" | "posix" | "win32" },
  args: Node[],
): Fact {
  const realArgs = args.filter((arg) => arg.type !== "SpreadElement");
  if (args.some((arg) => arg.type === "SpreadElement")) {
    // A spread can hide an absolute segment. Report, but do not autofix.
    return call.kind === "posix" ? { t: "safe" } : { t: "path-api" };
  }
  // path.posix.* always emits forward slashes and posix absolute paths start
  // with "/". import() accepts that form on Windows. It is still dangerous
  // when an argument is already a Windows absolute path: posix join leaves
  // the "C:" prefix in place.
  if (call.kind === "posix") {
    if (realArgs.some((arg) => classify(context, arg).t === "absolute")) {
      return { t: "absolute" };
    }
    return { t: "safe" };
  }
  if (call.method === "resolve") return { t: "absolute" };
  if (call.method === "relative") return { t: "path-api" };
  if (call.method === "dirname") {
    const inner = realArgs[0];
    if (!inner) return { t: "path-api" };
    const fact = classify(context, inner);
    if (fact.t === "absolute" || segmentIsAbsolute(context, inner)) {
      return { t: "absolute" };
    }
    return { t: "path-api" };
  }
  if (call.method === "join" || call.method === "normalize") {
    if (realArgs.some((arg) => segmentIsAbsolute(context, arg))) {
      return { t: "absolute" };
    }
    return { t: "path-api" };
  }
  return { t: "unknown" };
}

function factFromIdentifier(
  context: Rule.RuleContext,
  node: Node & { type: "Identifier" },
): Fact {
  const variable = lookup(context, node);
  if (!variable || variable.defs.length === 0) return { t: "unknown" };
  if (analyzing.has(variable)) return { t: "unknown" };
  analyzing.add(variable);
  try {
    const facts: Fact[] = [];
    for (const def of variable.defs) {
      if (def.type === "Parameter") {
        facts.push({ t: "unknown" });
        continue;
      }
      if (def.type === "ImportBinding") {
        const binding = bindingOf(context, variable);
        if (
          binding &&
          (binding.source === "url" || binding.source === "node:url") &&
          binding.imported === "pathToFileURL"
        ) {
          facts.push({ t: "safe" });
        } else {
          facts.push({ t: "unknown" });
        }
        continue;
      }
      if (
        def.type === "Variable" &&
        def.node.type === "VariableDeclarator" &&
        def.node.init
      ) {
        facts.push(classify(context, def.node.init));
      }
    }
    for (const ref of variable.references) {
      if (ref.writeExpr && !ref.init) {
        facts.push(classify(context, ref.writeExpr));
      }
    }
    return union(facts);
  } finally {
    analyzing.delete(variable);
  }
}

export function hasUrlSchemeLiteral(node: Node): boolean {
  const value = unwrap(node);
  if (value.type === "Literal" && typeof value.value === "string") {
    return stringIncludesUrlScheme(value.value) && value.value.includes("://");
  }
  if (value.type === "TemplateLiteral") {
    return value.quasis.some((quasi) => (quasi.value.cooked ?? "").includes("://"));
  }
  return false;
}
