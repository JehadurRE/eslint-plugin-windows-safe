import { ESLint } from "eslint";
import tsParser from "@typescript-eslint/parser";
import plugin from "eslint-plugin-windows-safe";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface Finding {
  filePath: string;
  line: number;
  column: number;
  ruleId: string | null;
  severity: "error" | "warning";
  message: string;
  fatal: boolean;
}

export interface ScanResult {
  target: string;
  fileCount: number;
  findings: Finding[];
  parseErrors: Finding[];
}

const SOURCE_GLOBS = ["**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}"];

let emptyConfig: string | null = null;

function emptyConfigFile(): string {
  if (emptyConfig && fs.existsSync(emptyConfig)) return emptyConfig;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "win-esm-doctor-"));
  emptyConfig = path.join(dir, "eslint.config.js");
  fs.writeFileSync(emptyConfig, "export default [];\n", "utf8");
  return emptyConfig;
}

export function resolveTarget(input: string | undefined, cwd: string): string {
  if (!input) return cwd;
  const direct = path.resolve(cwd, input);
  if (fs.existsSync(direct)) return direct;

  const segments = input.split(/[/\\]/).filter((part) => part.length > 0);
  let dir = cwd;
  for (;;) {
    const candidate = path.join(dir, "node_modules", ...segments);
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  throw new Error(
    `Could not find a path "${input}" or an installed package "node_modules/${input}".`,
  );
}

export async function scan(target: string): Promise<ScanResult> {
  const stat = fs.statSync(target);
  const directory = stat.isDirectory() ? target : path.dirname(target);
  const patterns = stat.isDirectory()
    ? SOURCE_GLOBS
    : [path.basename(target)];

  const eslint = new ESLint({
    cwd: directory,
    overrideConfigFile: emptyConfigFile(),
    errorOnUnmatchedPattern: false,
    ignore: false,
    overrideConfig: [
      {
        ignores: ["**/node_modules/**", "**/.git/**", "**/coverage/**"],
      },
      {
        files: ["**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}"],
        plugins: {
          "windows-safe": plugin,
        },
        languageOptions: {
          parser: tsParser,
          ecmaVersion: "latest",
          sourceType: "module",
        },
        rules: {
          "windows-safe/no-path-dynamic-import": "error",
          "windows-safe/no-bare-cmd-spawn": "error",
          "windows-safe/no-posix-path-concat": "error",
        },
      },
    ],
  });

  const results = await eslint.lintFiles(patterns);
  const findings: Finding[] = [];
  const parseErrors: Finding[] = [];
  let fileCount = 0;

  for (const result of results) {
    fileCount += 1;
    for (const message of result.messages) {
      const item: Finding = {
        filePath: result.filePath,
        line: message.line || 1,
        column: message.column || 1,
        ruleId: message.ruleId,
        severity: message.severity === 1 ? "warning" : "error",
        message: message.message,
        fatal: message.fatal === true,
      };
      if (message.fatal || message.ruleId === null) parseErrors.push(item);
      else findings.push(item);
    }
  }

  return { target: directory, fileCount, findings, parseErrors };
}

export function displayPath(filePath: string, cwd: string): string {
  const relative = path.relative(cwd, filePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return filePath;
  return relative.split(path.sep).join("/");
}
