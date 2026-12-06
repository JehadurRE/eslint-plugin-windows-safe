import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "../dist/cli.js";

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), "../dist/cli.js");

function run(args, cwd) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: "utf8",
  });
}

function write(dir, rel, text) {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

test("parseArgs accepts a target and format", () => {
  assert.deepEqual(parseArgs(["pkg", "--format", "json", "--quiet"]), {
    target: "pkg",
    format: "json",
    quiet: true,
    help: false,
    version: false,
  });
  assert.equal(parseArgs(["--format=unix"]).format, "unix");
  assert.throws(() => parseArgs(["--format", "xml"]), /--format expects/);
});

test("prints file:line for an installed package and exits 1", () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "win-esm-doctor-"));
  write(
    cwd,
    "node_modules/demo-mcp/dist/autoloader.js",
    [
      "import { join } from 'node:path';",
      "import { fileURLToPath } from 'node:url';",
      "const toolsDir = join(fileURLToPath(new URL('.', import.meta.url)), 'tools');",
      "export async function load(file) {",
      "  const toolPath = join(toolsDir, file);",
      "  return import(toolPath);",
      "}",
      "",
    ].join("\n"),
  );
  write(
    cwd,
    "node_modules/demo-mcp/dist/spawn.js",
    [
      "import { spawn } from 'node:child_process';",
      "export function start() {",
      "  return spawn('npx', ['-y', 'some-mcp']);",
      "}",
      "",
    ].join("\n"),
  );

  const result = run(["demo-mcp"], cwd);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /node_modules\/demo-mcp\/dist\/autoloader\.js:6:\d+ error windows-safe\/no-path-dynamic-import/);
  assert.match(result.stdout, /node_modules\/demo-mcp\/dist\/spawn\.js:3:\d+ error windows-safe\/no-bare-cmd-spawn/);
  assert.match(result.stderr, /2 problems in 2 file/);
});

test("exits 0 when the package already uses file URLs and a shell", () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "win-esm-doctor-clean-"));
  write(
    cwd,
    "src/load.js",
    [
      "import { join } from 'node:path';",
      "import { fileURLToPath, pathToFileURL } from 'node:url';",
      "import { spawn } from 'node:child_process';",
      "const toolsDir = join(fileURLToPath(new URL('.', import.meta.url)), 'tools');",
      "export async function load(file) {",
      "  return import(pathToFileURL(join(toolsDir, file)).href);",
      "}",
      "export function start() {",
      "  return spawn('npx', ['-y', 'some-mcp'], { shell: true });",
      "}",
      "",
    ].join("\n"),
  );
  const result = run(["."], cwd);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /0 problems in 1 file/);
});

test("--format json lists problems and does not fail the process on its own shape", () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "win-esm-doctor-json-"));
  write(
    cwd,
    "src/bad.js",
    "import path from 'node:path';\nexport const file = __dirname + '/' + 'data.json';\n",
  );
  const result = run(["--format", "json", "src"], cwd);
  assert.equal(result.status, 1, result.stderr);
  const body = JSON.parse(result.stdout);
  assert.equal(body.problemCount, 1);
  assert.equal(body.problems[0].ruleId, "windows-safe/no-posix-path-concat");
  assert.equal(body.problems[0].line, 2);
  assert.match(body.problems[0].file, /src\/bad\.js$/);
});

test("missing target exits 2", () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "win-esm-doctor-miss-"));
  const result = run(["not-installed"], cwd);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Could not find/);
});

test("--help and --version do not scan", () => {
  const help = run(["--help"], process.cwd());
  assert.equal(help.status, 0);
  assert.match(help.stdout, /win-esm-doctor/);
  const version = run(["--version"], process.cwd());
  assert.equal(version.status, 0);
  assert.match(version.stdout, /^\d+\.\d+\.\d+\n$/);
});
