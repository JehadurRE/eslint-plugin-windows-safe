import type { Rule } from "eslint";
import { classify, isDefinitelyAbsolute, isDangerous } from "../utils/facts.js";
import { planPathToFileURL } from "../utils/edits.js";
import { toRuleNode } from "../utils/modules.js";

const rule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow import() of a filesystem path that crashes on Windows unless it is a file URL",
      url: "https://github.com/JehadurRE/eslint-plugin-windows-safe/blob/main/packages/eslint-plugin-windows-safe/docs/rules/no-path-dynamic-import.md",
    },
    fixable: "code",
    hasSuggestions: true,
    schema: [],
    messages: {
      absolute:
        "Dynamic import() of a filesystem path crashes on Windows with ERR_UNSUPPORTED_ESM_URL_SCHEME (the drive letter is parsed as a URL scheme). Wrap it in pathToFileURL(...).href.",
      pathApi:
        "Dynamic import() of a path built with the platform path API can throw ERR_UNSUPPORTED_ESM_URL_SCHEME on Windows, and path.sep backslashes break the specifier. Use pathToFileURL(absolutePath).href, or a forward-slash relative specifier such as `./${name}`.",
      wrapIfAbsolute:
        "Wrap in pathToFileURL(...).href. Do this only when the value is an absolute path; a relative path would be resolved against process.cwd() instead of this file.",
    },
  },
  create(context) {
    return {
      ImportExpression(node) {
        const fact = classify(context, node.source);
        if (!isDangerous(fact)) return;

        const absolute = isDefinitelyAbsolute(fact);
        const plan = planPathToFileURL(context);
        const text = context.sourceCode.getText(toRuleNode(node.source));
        const wrapped = `${plan.expr}(${text}).href`;
        const apply = (fixer: Rule.RuleFixer): Rule.Fix[] => [
          fixer.replaceText(toRuleNode(node.source), wrapped),
          ...plan.fixes(fixer),
        ];

        context.report({
          node: node.source,
          messageId: absolute ? "absolute" : "pathApi",
          ...(absolute ? { fix: apply } : {}),
          ...(!absolute
            ? {
                suggest: [
                  {
                    messageId: "wrapIfAbsolute",
                    fix: apply,
                  },
                ],
              }
            : {}),
        });
      },
    };
  },
};

export default rule;
