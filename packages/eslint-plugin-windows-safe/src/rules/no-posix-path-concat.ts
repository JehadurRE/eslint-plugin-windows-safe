import type { Rule } from "eslint";
import { classify, isDangerous } from "../utils/facts.js";
import { planPathJoin } from "../utils/edits.js";
import { toRuleNode, unwrap, type Node } from "../utils/modules.js";

function isPlus(node: Node | undefined): node is Node & { type: "BinaryExpression" } {
  return !!node && node.type === "BinaryExpression" && node.operator === "+";
}

function flattenPlus(node: Node): Node[] {
  const value = unwrap(node);
  if (value.type === "BinaryExpression" && value.operator === "+") {
    return [...flattenPlus(value.left), ...flattenPlus(value.right)];
  }
  return [value];
}

function quote(value: string): string {
  if (!/['\\\n\r]/.test(value)) return `'${value}'`;
  return JSON.stringify(value);
}

function literalText(node: Node): string | null {
  const value = unwrap(node);
  if (value.type === "Literal" && typeof value.value === "string") return value.value;
  if (value.type === "TemplateLiteral" && value.expressions.length === 0) {
    return value.quasis.map((quasi) => quasi.value.cooked ?? "").join("");
  }
  return null;
}

/**
 * A hardcoded separator piece is safe to turn into path.join arguments only
 * when it starts with a slash, so a suffix like ".js" is not turned into its
 * own path segment.
 */
function piecesFromSeparator(text: string): string[] | null {
  if (text.includes("://") || text.includes("//")) return null;
  if (text.length === 0) return [];
  if (!/^[/\\]/.test(text)) return null;
  return text.split(/[/\\]+/).filter((part) => part.length > 0);
}

function isPathRoot(context: Rule.RuleContext, node: Node): boolean {
  if (literalText(node) !== null) {
    const text = literalText(node) ?? "";
    return /^[A-Za-z]:[\\/]/.test(text) || text.startsWith("\\\\");
  }
  return isDangerous(classify(context, node));
}

interface Chain {
  rooted: boolean;
  hasSeparator: boolean;
  hasUrl: boolean;
  args: string[] | null;
}

function analyzeParts(context: Rule.RuleContext, parts: Node[]): Chain {
  let rooted = false;
  let hasSeparator = false;
  let hasUrl = false;
  const args: string[] = [];
  let fixable = true;

  for (const part of parts) {
    const text = literalText(part);
    if (text !== null) {
      if (text.includes("://")) hasUrl = true;
      if (/[/\\]/.test(text)) hasSeparator = true;
      if (/^[A-Za-z]:[\\/]/.test(text) || text.startsWith("\\\\")) rooted = true;
      const pieces = piecesFromSeparator(text);
      if (pieces === null) fixable = false;
      else for (const piece of pieces) args.push(quote(piece));
      continue;
    }
    if (isPathRoot(context, part)) rooted = true;
    if (fixable) args.push(context.sourceCode.getText(toRuleNode(part)));
  }

  return {
    rooted,
    hasSeparator,
    hasUrl,
    args: fixable ? args : null,
  };
}

const rule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow building filesystem paths by concatenating a hardcoded slash onto a path root",
      url: "https://github.com/JehadurRE/eslint-plugin-windows-safe/blob/main/packages/eslint-plugin-windows-safe/docs/rules/no-posix-path-concat.md",
    },
    fixable: "code",
    schema: [],
    messages: {
      concat:
        "Building a filesystem path with \"/\" or \"\\\\\" on a path such as __dirname, process.cwd(), or path.join() uses a hardcoded separator. Use path.join() so the separator matches the operating system. Node's fs methods often accept \"/\" on Windows; import() and many native tools do not.",
    },
  },
  create(context) {
    function report(node: Node, chain: Chain): void {
      if (!chain.rooted || !chain.hasSeparator || chain.hasUrl) return;
      const plan = planPathJoin(context);
      const args = chain.args;
      context.report({
        node,
        messageId: "concat",
        ...(args && args.length > 0
          ? {
              fix(fixer: Rule.RuleFixer) {
                return [
                  fixer.replaceText(toRuleNode(node), `${plan.expr}(${args.join(", ")})`),
                  ...plan.fixes(fixer),
                ];
              },
            }
          : {}),
      });
    }

    return {
      BinaryExpression(node) {
        if (node.operator !== "+") return;
        if (isPlus(node.parent)) return;
        report(node, analyzeParts(context, flattenPlus(node)));
      },
      TemplateLiteral(node) {
        if (node.expressions.length === 0) return;
        const parts: Node[] = [];
        for (let i = 0; i < node.quasis.length; i += 1) {
          const quasi = node.quasis[i];
          const cooked = quasi?.value.cooked ?? "";
          if (cooked.length > 0) {
            parts.push({
              type: "Literal",
              value: cooked,
              raw: JSON.stringify(cooked),
            } as Node);
          }
          const expr = node.expressions[i];
          if (expr) parts.push(expr);
        }
        report(node, analyzeParts(context, parts));
      },
    };
  },
};

export default rule;
