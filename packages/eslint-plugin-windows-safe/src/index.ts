import { createRequire } from "node:module";
import type { ESLint, Linter, Rule } from "eslint";
import noPathDynamicImport from "./rules/no-path-dynamic-import.js";
import noBareCmdSpawn from "./rules/no-bare-cmd-spawn.js";
import noPosixPathConcat from "./rules/no-posix-path-concat.js";

const require = createRequire(import.meta.url);
const pkg = require("../package.json") as { name: string; version: string };

const rules: Record<string, Rule.RuleModule> = {
  "no-path-dynamic-import": noPathDynamicImport,
  "no-bare-cmd-spawn": noBareCmdSpawn,
  "no-posix-path-concat": noPosixPathConcat,
};

const plugin = {
  meta: {
    name: pkg.name,
    version: pkg.version,
  },
  rules,
  configs: {},
} as ESLint.Plugin & {
  configs: { recommended?: Linter.Config };
};

const recommended: Linter.Config = {
  plugins: {
    "windows-safe": plugin,
  },
  rules: {
    "windows-safe/no-path-dynamic-import": "error",
    "windows-safe/no-bare-cmd-spawn": "error",
    "windows-safe/no-posix-path-concat": "error",
  },
};

plugin.configs = { recommended };

export default plugin;
