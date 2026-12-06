#!/usr/bin/env node
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { displayPath, resolveTarget, scan, type Finding } from "./scan.js";

const require = createRequire(import.meta.url);
const pkg = require("../package.json") as { name: string; version: string };

interface Args {
  target?: string;
  format: "unix" | "json";
  quiet: boolean;
  help: boolean;
  version: boolean;
}

function printHelp(): void {
  process.stdout.write(`win-esm-doctor — find Node.js code that crashes on Windows

Usage:
  win-esm-doctor [target] [--format unix|json] [--quiet]

target is a file, a directory, or the name of a package installed under
node_modules (for example an MCP server). Defaults to the current directory.

The scan reports import() of filesystem paths (ERR_UNSUPPORTED_ESM_URL_SCHEME
on Windows) and spawn/execFile of npm, npx, pnpm, and yarn without a shell.

Exit status:
  0  no problems
  1  one or more problems
  2  invalid usage, or the target could not be found

Options:
  --format unix   file:line:column severity rule message (default)
  --format json   machine-readable summary
  --quiet         do not print the summary line
  --help          show this help
  --version       print ${pkg.name} version
`);
}

export function parseArgs(argv: readonly string[]): Args {
  const args: Args = { format: "unix", quiet: false, help: false, version: false };
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--help" || token === "-h") {
      args.help = true;
      continue;
    }
    if (token === "--version" || token === "-v") {
      args.version = true;
      continue;
    }
    if (token === "--quiet" || token === "-q") {
      args.quiet = true;
      continue;
    }
    if (token === "--format") {
      const value = argv[i + 1];
      if (value !== "unix" && value !== "json") {
        throw new Error('--format expects "unix" or "json".');
      }
      args.format = value;
      i += 1;
      continue;
    }
    if (token?.startsWith("--format=")) {
      const value = token.slice("--format=".length);
      if (value !== "unix" && value !== "json") {
        throw new Error('--format expects "unix" or "json".');
      }
      args.format = value;
      continue;
    }
    if (token?.startsWith("-")) {
      throw new Error(`Unknown option "${token}".`);
    }
    if (token) positional.push(token);
  }
  if (positional.length > 1) {
    throw new Error("Pass at most one target path or package name.");
  }
  const target = positional[0];
  if (target) args.target = target;
  return args;
}

function formatUnix(findings: Finding[], cwd: string): string {
  return findings
    .map((finding) => {
      const file = displayPath(finding.filePath, cwd);
      const rule = finding.ruleId ?? "parse-error";
      return `${file}:${finding.line}:${finding.column} ${finding.severity} ${rule} ${finding.message}`;
    })
    .join("\n");
}

export async function run(argv: readonly string[], cwd = process.cwd()): Promise<number> {
  let args: Args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
    printHelp();
    return 2;
  }

  if (args.help) {
    printHelp();
    return 0;
  }
  if (args.version) {
    process.stdout.write(`${pkg.version}\n`);
    return 0;
  }

  let target: string;
  try {
    target = resolveTarget(args.target, cwd);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
    return 2;
  }

  const result = await scan(target);
  const problems = result.findings;

  if (args.format === "json") {
    const body = {
      target: path.resolve(target),
      fileCount: result.fileCount,
      problemCount: problems.length,
      problems: problems.map((finding) => ({
        file: displayPath(finding.filePath, cwd),
        line: finding.line,
        column: finding.column,
        severity: finding.severity,
        ruleId: finding.ruleId,
        message: finding.message,
      })),
      parseErrors: result.parseErrors.map((finding) => ({
        file: displayPath(finding.filePath, cwd),
        line: finding.line,
        column: finding.column,
        message: finding.message,
      })),
    };
    process.stdout.write(`${JSON.stringify(body, null, 2)}\n`);
  } else if (problems.length > 0) {
    process.stdout.write(`${formatUnix(problems, cwd)}\n`);
  }

  if (result.parseErrors.length > 0) {
    process.stderr.write(
      `Skipped ${result.parseErrors.length} file(s) that could not be parsed.\n`,
    );
  }

  if (!args.quiet) {
    const noun = problems.length === 1 ? "problem" : "problems";
    process.stderr.write(
      `${problems.length} ${noun} in ${result.fileCount} file(s).\n`,
    );
  }

  return problems.length > 0 ? 1 : 0;
}

function sameFile(left: string, right: string): boolean {
  try {
    return fs.realpathSync(left) === fs.realpathSync(right);
  } catch {
    return path.resolve(left) === path.resolve(right);
  }
}

const invokedDirectly = process.argv[1]
  ? sameFile(process.argv[1], fileURLToPath(import.meta.url))
  : false;

if (invokedDirectly) {
  run(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`${message}\n`);
      process.exitCode = 2;
    },
  );
}
