import { test } from "node:test";
import { RuleTester } from "eslint";
import rule from "../dist/rules/no-bare-cmd-spawn.js";

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: "module",
  },
});

test("no-bare-cmd-spawn", () => {
  tester.run("no-bare-cmd-spawn", rule, {
    valid: [
      { code: "import { spawn } from 'node:child_process';\nspawn('node', ['script.js']);\n" },
      { code: "import { spawn } from 'node:child_process';\nspawn('git', ['status']);\n" },
      { code: "import { spawn } from 'node:child_process';\nspawn(process.execPath, ['script.js']);\n" },
      { code: "import { spawn } from 'node:child_process';\nspawn('python', ['x.py']);\n" },
      { code: "import { spawn } from 'node:child_process';\nspawn('eslint', ['src']);\n" },
      {
        code: "import { spawn } from 'node:child_process';\nspawn('npx', ['-y', 'pkg'], { shell: true, stdio: 'inherit' });\n",
      },
      {
        code: "import { spawn } from 'node:child_process';\nspawn('npx', ['-y', 'pkg'], { shell: process.platform === 'win32' });\n",
      },
      {
        code: "import { spawn } from 'node:child_process';\nspawn('npm', ['--version'], { stdio: 'inherit', shell: 'cmd.exe' });\n",
      },
      { code: "import { exec } from 'node:child_process';\nexec('npx -y pkg');\n" },
      { code: "import { execSync } from 'node:child_process';\nexecSync('npm --version');\n" },
      { code: "import { spawn } from 'node:child_process';\nspawn('cmd', ['/c', 'npx', '-y', 'pkg']);\n" },
      { code: "import { spawn } from 'node:child_process';\nspawn('cmd.exe', ['/c', 'npm', 'test']);\n" },
      { code: "import { fork } from 'node:child_process';\nfork('worker.js');\n" },
      { code: "import { execFile } from 'node:child_process';\nexecFile('node', ['-e', '1']);\n" },
      { code: "import { spawn } from 'node:child_process';\nexport function run(cmd, args, options) { return spawn(cmd, args, options); }\n" },
      {
        code: "import spawn from 'cross-spawn';\nspawn('npx', ['-y', 'pkg']);\n",
      },
      {
        code: "import spawn from 'cross-spawn';\nspawn.sync('npm', ['test']);\n",
      },
      {
        code: "const spawn = require('cross-spawn');\nspawn('pnpm', ['install']);\n",
        languageOptions: { ecmaVersion: 2022, sourceType: "script" },
      },
      {
        code: "import { spawn } from 'node:child_process';\nconst opts = { shell: true, stdio: 'inherit' };\nspawn('yarn', ['test'], opts);\n",
      },
      {
        // Opaque options may already set shell. Not reported.
        code: "import { spawn } from 'node:child_process';\nexport function run(args, options) { return spawn('npx', args, options); }\n",
      },
    ],
    invalid: [
      {
        // Anonymised from anthropics/claude-code#58510.
        code: "const { spawn } = require('node:child_process');\nconst child = spawn('npx', ['-y', '@upstash/context7-mcp', '--version'], { stdio: 'inherit' });\n",
        languageOptions: { ecmaVersion: 2022, sourceType: "script" },
        errors: [
          {
            messageId: "bareCmd",
            data: { api: "spawn", command: "npx" },
            suggestions: [
              {
                messageId: "useShell",
                output:
                  "const { spawn } = require('node:child_process');\nconst child = spawn('npx', ['-y', '@upstash/context7-mcp', '--version'], { stdio: 'inherit', shell: true });\n",
              },
            ],
          },
        ],
      },
      {
        code: "import { spawn } from 'node:child_process';\nspawn('npm', ['install']);\n",
        errors: [
          {
            messageId: "bareCmd",
            suggestions: [
              {
                messageId: "useShell",
                output:
                  "import { spawn } from 'node:child_process';\nspawn('npm', ['install'], { shell: true });\n",
              },
            ],
          },
        ],
      },
      {
        code: "import { spawn } from 'node:child_process';\nspawn('pnpm', ['install']);\n",
        errors: [{ messageId: "bareCmd", suggestions: 1 }],
      },
      {
        code: "import { spawn } from 'node:child_process';\nspawn('yarn', ['test']);\n",
        errors: [{ messageId: "bareCmd", suggestions: 1 }],
      },
      {
        code: "import { spawnSync } from 'node:child_process';\nspawnSync('yarnpkg', ['--version']);\n",
        errors: [{ messageId: "bareCmd", data: { api: "spawnSync", command: "yarnpkg" }, suggestions: 1 }],
      },
      {
        code: "import { execFile } from 'node:child_process';\nexecFile('npx', ['-y', 'pkg']);\n",
        errors: [
          {
            messageId: "bareCmd",
            data: { api: "execFile", command: "npx" },
            suggestions: [
              {
                messageId: "useShell",
                output:
                  "import { execFile } from 'node:child_process';\nexecFile('npx', ['-y', 'pkg'], { shell: true });\n",
              },
            ],
          },
        ],
      },
      {
        code: "import { execFileSync } from 'node:child_process';\nexecFileSync('pnpm', ['run', 'build']);\n",
        errors: [{ messageId: "bareCmd", suggestions: 1 }],
      },
      {
        code: "import { spawn } from 'node:child_process';\nspawn('npx.cmd', ['-y', 'pkg']);\n",
        errors: [{ messageId: "bareCmd", data: { api: "spawn", command: "npx" }, suggestions: 1 }],
      },
      {
        code: "import { spawn } from 'node:child_process';\nspawn('npm', ['test'], { shell: false });\n",
        errors: [
          {
            messageId: "bareCmd",
            suggestions: [
              {
                messageId: "useShell",
                output:
                  "import { spawn } from 'node:child_process';\nspawn('npm', ['test'], { shell: true });\n",
              },
            ],
          },
        ],
      },
      {
        code: "import { spawn } from 'node:child_process';\nspawn('corepack', ['enable']);\n",
        errors: [{ messageId: "bareCmd", suggestions: 1 }],
      },
      {
        code: "import * as cp from 'node:child_process';\ncp.spawn('pnpx', ['pkg']);\n",
        errors: [{ messageId: "bareCmd", suggestions: 1 }],
      },
      {
        code: "const cp = require('node:child_process');\ncp.execFile('npm', ['-v']);\n",
        languageOptions: { ecmaVersion: 2022, sourceType: "script" },
        errors: [{ messageId: "bareCmd", data: { api: "execFile", command: "npm" }, suggestions: 1 }],
      },
      {
        code: "import { spawn } from 'node:child_process';\nspawn('node_modules/.bin/tsc', ['--noEmit']);\n",
        errors: [{ messageId: "bareCmd", suggestions: 1 }],
      },
      {
        code: "import { spawn } from 'node:child_process';\nspawn('node_modules\\\\.bin\\\\eslint.cmd', ['src']);\n",
        errors: [{ messageId: "bareCmd", suggestions: 1 }],
      },
      {
        code: "import { execSync } from 'node:child_process';\nexecSync('npm test', { shell: false });\n",
        errors: [{ messageId: "bareCmd", data: { api: "execSync", command: "npm" }, suggestions: 1 }],
      },
      {
        code: "import { spawn } from 'node:child_process';\nconst bin = 'npx';\nspawn(bin, ['-y', 'pkg']);\n",
        errors: [{ messageId: "bareCmd", suggestions: 1 }],
      },
      {
        code: "import { spawn } from 'node:child_process';\nexport function run(args) { return spawn('npx', args); }\n",
        errors: [{ messageId: "bareCmd", suggestions: [] }],
      },
      {
        code: "import { spawn } from 'node:child_process';\nspawn('vite', ['build']);\n",
        options: [{ commands: ["vite"] }],
        errors: [{ messageId: "bareCmd", data: { api: "spawn", command: "vite" }, suggestions: 1 }],
      },
      {
        code: "import { spawn } from 'node:child_process';\nspawn('npm');\n",
        errors: [
          {
            messageId: "bareCmd",
            suggestions: [
              {
                messageId: "useShell",
                output: "import { spawn } from 'node:child_process';\nspawn('npm', { shell: true });\n",
              },
            ],
          },
        ],
      },
    ],
  });
});
