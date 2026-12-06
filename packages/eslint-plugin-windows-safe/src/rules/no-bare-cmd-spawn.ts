import type { Rule } from "eslint";
import { cpCallInfo, lookup, toRuleNode, unwrap, type Node } from "../utils/modules.js";

const SHIM_BASENAMES = new Set([
  "npm",
  "npx",
  "pnpm",
  "pnpx",
  "yarn",
  "yarnpkg",
  "corepack",
]);

const SHELLLESS = new Set([
  "spawn",
  "spawnSync",
  "execFile",
  "execFileSync",
]);

const SHELL_BY_DEFAULT = new Set(["exec", "execSync"]);

interface NormalizedOptions {
  commands: string[];
}

function normalizeOptions(raw: unknown): NormalizedOptions {
  const commands = new Set<string>();
  if (raw && typeof raw === "object" && "commands" in raw) {
    const list = raw.commands;
    if (Array.isArray(list)) {
      for (const item of list) {
        if (typeof item === "string" && item.trim()) {
          commands.add(item.trim().toLowerCase().replace(/\.(cmd|bat|exe)$/i, ""));
        }
      }
    }
  }
  return { commands: [...commands] };
}

function baseName(command: string): string {
  const normalized = command.replace(/\\/g, "/");
  const slash = normalized.lastIndexOf("/");
  return (slash === -1 ? normalized : normalized.slice(slash + 1)).toLowerCase();
}

function isShim(command: string, extra: readonly string[]): boolean {
  const base = baseName(command);
  if (base.endsWith(".cmd") || base.endsWith(".bat")) return true;
  const bare = base.replace(/\.(cmd|bat|exe)$/i, "");
  if (SHIM_BASENAMES.has(bare) || extra.includes(bare)) return true;
  return command.replace(/\\/g, "/").toLowerCase().includes("/.bin/");
}

function staticString(context: Rule.RuleContext, node: Node): string | null {
  const value = unwrap(node);
  if (value.type === "Literal" && typeof value.value === "string") {
    return value.value;
  }
  if (value.type === "TemplateLiteral" && value.expressions.length === 0) {
    return value.quasis.map((quasi) => quasi.value.cooked ?? "").join("");
  }
  if (value.type !== "Identifier") return null;
  const variable = lookup(context, value);
  if (!variable || variable.defs.length !== 1) return null;
  if (variable.references.some((ref) => ref.writeExpr && !ref.init)) return null;
  const def = variable.defs[0];
  if (
    def &&
    def.type === "Variable" &&
    def.node.type === "VariableDeclarator" &&
    def.node.init
  ) {
    return staticString(context, def.node.init);
  }
  return null;
}

function singleInit(context: Rule.RuleContext, node: Node): Node | null {
  if (node.type !== "Identifier") return null;
  const variable = lookup(context, node);
  if (!variable || variable.defs.length !== 1) return null;
  if (variable.references.some((ref) => ref.writeExpr && !ref.init)) return null;
  const def = variable.defs[0];
  if (
    def &&
    def.type === "Variable" &&
    def.node.type === "VariableDeclarator" &&
    def.node.init
  ) {
    return def.node.init;
  }
  return null;
}

function asObject(
  context: Rule.RuleContext,
  node: Node,
): (Node & { type: "ObjectExpression" }) | null {
  const value = unwrap(node);
  if (value.type === "ObjectExpression") return value;
  if (value.type === "Identifier") {
    const init = singleInit(context, value);
    if (init) {
      const inner = unwrap(init);
      if (inner.type === "ObjectExpression") return inner;
    }
  }
  return null;
}

function looksLikeArgs(context: Rule.RuleContext, node: Node): boolean {
  const value = unwrap(node);
  if (value.type === "ArrayExpression") return true;
  if (value.type === "Identifier") {
    const init = singleInit(context, value);
    return !!init && unwrap(init).type === "ArrayExpression";
  }
  return false;
}

type ShellState = "enabled" | "disabled" | "absent" | "opaque";

function shellState(
  context: Rule.RuleContext,
  node: Node | null,
): ShellState {
  if (!node) return "absent";
  const object = asObject(context, node);
  if (!object) return "opaque";
  for (const prop of object.properties) {
    if (prop.type === "SpreadElement") return "opaque";
  }
  for (const prop of object.properties) {
    if (prop.type !== "Property") continue;
    const key =
      !prop.computed && prop.key.type === "Identifier"
        ? prop.key.name
        : prop.key.type === "Literal" && typeof prop.key.value === "string"
          ? prop.key.value
          : null;
    if (key !== "shell") continue;
    if (prop.value.type === "Literal") {
      if (prop.value.value === false || prop.value.value === "") return "disabled";
      return "enabled";
    }
    return "enabled";
  }
  return "absent";
}

const rule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow spawning npm, npx, and other Windows .cmd shims without a shell or cross-spawn",
      url: "https://github.com/JehadurRE/eslint-plugin-windows-safe/blob/main/packages/eslint-plugin-windows-safe/docs/rules/no-bare-cmd-spawn.md",
    },
    hasSuggestions: true,
    schema: [
      {
        type: "object",
        additionalProperties: false,
        properties: {
          commands: {
            type: "array",
            items: { type: "string" },
            uniqueItems: true,
            description:
              "Extra command names to treat as Windows .cmd shims (for example \"tsc\" or \"eslint\").",
          },
        },
      },
    ],
    messages: {
      bareCmd:
        "{{api}}(\"{{command}}\") fails on Windows with ENOENT or EINVAL because the command is a .cmd/.bat shim. Node does not resolve those extensions unless spawn uses { shell: true } (or you call cross-spawn, which does). exec() is unaffected because it already uses a shell.",
      useShell:
        "Set shell: true so Windows can resolve the .cmd shim. Prefer cross-spawn if the arguments contain shell metacharacters.",
    },
  },
  create(context) {
    const extra = normalizeOptions(context.options[0]).commands;

    return {
      CallExpression(node) {
        const info = cpCallInfo(context, node.callee);
        if (!info || info.lib === "cross-spawn") return;
        if (!SHELLLESS.has(info.method) && !SHELL_BY_DEFAULT.has(info.method)) {
          return;
        }

        const args = node.arguments.filter((arg) => arg.type !== "SpreadElement");
        if (node.arguments.some((arg) => arg.type === "SpreadElement")) return;
        const commandNode = args[0];
        if (!commandNode) return;
        const command = staticString(context, commandNode);
        if (!command) return;
        const executable = SHELL_BY_DEFAULT.has(info.method)
          ? (command.trim().split(/\s+/)[0] ?? command)
          : command;
        if (!isShim(executable, extra)) return;

        const second = args[1] ?? null;
        const third = args[2] ?? null;
        let optionsNode: Node | null = null;
        // spawn(cmd, unknown) is almost always spawn(cmd, args). Flag it, but
        // do not invent an options argument: the unknown value might already
        // be an options object.
        let suggestAppend = false;

        if (!second) {
          optionsNode = null;
          suggestAppend = true;
        } else if (asObject(context, second) && !looksLikeArgs(context, second)) {
          optionsNode = second;
        } else if (looksLikeArgs(context, second)) {
          optionsNode = third;
          suggestAppend = !third;
        } else if (!third) {
          optionsNode = null;
        } else {
          optionsNode = third;
        }

        const shell = shellState(context, optionsNode);
        if (SHELL_BY_DEFAULT.has(info.method)) {
          if (shell !== "disabled") return;
        } else if (shell === "enabled" || shell === "opaque") {
          return;
        }

        const display = baseName(executable).replace(/\.(cmd|bat)$/i, "") || executable;
        const suggest: Rule.SuggestionReportDescriptor[] = [];
        const inlineOptions =
          optionsNode && unwrap(optionsNode).type === "ObjectExpression"
            ? unwrap(optionsNode)
            : null;

        if (inlineOptions && inlineOptions.type === "ObjectExpression") {
          const shellProp = inlineOptions.properties.find((prop) => {
            if (prop.type !== "Property") return false;
            const key =
              !prop.computed && prop.key.type === "Identifier"
                ? prop.key.name
                : prop.key.type === "Literal" && typeof prop.key.value === "string"
                  ? prop.key.value
                  : null;
            return key === "shell";
          });
          if (shellProp && shellProp.type === "Property") {
            const value = shellProp.value;
            suggest.push({
              messageId: "useShell",
              fix: (fixer) => fixer.replaceText(toRuleNode(value), "true"),
            });
          } else if (inlineOptions.properties.length === 0) {
            suggest.push({
              messageId: "useShell",
              fix: (fixer) => fixer.replaceText(toRuleNode(inlineOptions), "{ shell: true }"),
            });
          } else {
            const last = inlineOptions.properties[inlineOptions.properties.length - 1];
            if (last) {
              suggest.push({
                messageId: "useShell",
                fix: (fixer) => fixer.insertTextAfter(last, ", shell: true"),
              });
            }
          }
        } else if (suggestAppend && commandNode) {
          const anchor =
            second && looksLikeArgs(context, second) ? second : commandNode;
          suggest.push({
            messageId: "useShell",
            fix: (fixer) => fixer.insertTextAfter(anchor, ", { shell: true }"),
          });
        }

        context.report({
          node: commandNode,
          messageId: "bareCmd",
          data: { api: info.method, command: display },
          ...(suggest.length > 0 ? { suggest } : {}),
        });
      },
    };
  },
};

export default rule;
