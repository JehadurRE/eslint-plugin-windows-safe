# windows-safe/no-bare-cmd-spawn

Disallow `spawn`, `spawnSync`, `execFile`, and `execFileSync` of a Windows `.cmd` / `.bat` shim unless the call sets `shell` or uses `cross-spawn`.

`npm`, `npx`, `pnpm`, `pnpx`, `yarn`, `yarnpkg`, and `corepack` are installed on Windows as `.cmd` shims. `child_process.spawn("npx", ...)` does not search `PATHEXT` and cannot execute a batch file directly, so Windows throws `spawn npx ENOENT` or `EINVAL`. macOS and Linux run the same call, because `npx` is an executable on `PATH`.

```js
import { spawn } from "node:child_process";

// Throws spawn npx ENOENT / EINVAL on Windows.
spawn("npx", ["-y", "some-mcp"]);

// Runs. The shell resolves npx.cmd. Arguments are not quoted for you.
spawn("npx", ["-y", "some-mcp"], { shell: true });
```

`shell: true` is the smallest fix and the one this rule suggests. It is not always the best fix: on Windows the shell is `cmd.exe`, which splits arguments on quotes differently. [`cross-spawn`](https://www.npmjs.com/package/cross-spawn) resolves the `.cmd` shim without handing your arguments to a shell. Calls that already come from `cross-spawn` are not reported.

This is the failure in [anthropics/claude-code#58510](https://github.com/anthropics/claude-code/issues/58510): plugin-shipped MCP servers spawned bare `npx` and Windows users got `spawn npx ENOENT`.

## Rule details

Reported APIs, when the callee is `node:child_process` or `child_process`:

| API | Reported when |
| --- | --- |
| `spawn`, `spawnSync`, `execFile`, `execFileSync` | the command is a known shim, ends in `.cmd` or `.bat`, or the path contains `/.bin/`, and `shell` is missing or `false` |
| `exec`, `execSync` | only when `shell: false` is set explicitly. The default shell already finds `.cmd` shims |
| `fork` | never. `fork` starts Node |

`shell: true`, `shell: "cmd.exe"`, and any other non-false `shell` value (including `shell: process.platform === "win32"`) are treated as intentional.

The report is a suggestion, not an autofix. `--fix` will not add `shell: true`, because that changes how arguments are parsed.

## Examples

```js
/* eslint windows-safe/no-bare-cmd-spawn: "error" */

import { spawn, execFile, exec } from "node:child_process";
import crossSpawn from "cross-spawn";

// Bad.
spawn("npx", ["-y", "@scope/server"]);
execFile("npm", ["install"]);
spawn("node_modules/.bin/tsc", ["--noEmit"]);
spawn("npx.cmd", ["-y", "pkg"]);

// Good.
spawn("npx", ["-y", "@scope/server"], { shell: true });
spawn("node", ["script.js"]);
spawn("cmd.exe", ["/c", "npx", "-y", "pkg"]);
exec("npm test");
crossSpawn("npx", ["-y", "pkg"]);
```

## Options

```js
{
  rules: {
    "windows-safe/no-bare-cmd-spawn": ["error", {
      commands: ["tsc", "eslint", "vite"]
    }]
  }
}
```

`commands` adds basenames. The default list is `npm`, `npx`, `pnpm`, `pnpx`, `yarn`, `yarnpkg`, and `corepack`. Extensions `.cmd`, `.bat`, and `.exe` are stripped before the comparison, and any command that already ends in `.cmd` or `.bat` is reported even if the basename is not in the list.

`tsc`, `eslint`, and `vite` are not in the default list. Many of them are `.cmd` shims when installed by npm, but the same names are also real executables. Opt in with `commands` if your repository spawns them.

## What this rule does not flag

- `spawn(variable)` when the variable is not initialized to a string in this file.
- `spawn("npx", args, options)` when `options` is an identifier whose object is not visible (it may already set `shell`).
- `spawn("npx", options)` when `options` is a parameter. There is no suggestion in that case, because the argument might already be the options object. The call is still reported when the second argument is an unknown identifier and there is no third argument: that shape is usually `spawn(cmd, args)`.
- Wrappers that spawn correctly on Windows: `cross-spawn`, `execa`, `tinyspawn`, `nano-spawn`. Only `node:child_process` and `cross-spawn` are recognized. The others are not `child_process` calls, so they are left alone.
- `spawn("git")`, `spawn("node")`, `spawn("python")`, and other commands that ship as real executables.

A spread in the argument list hides the command or the options object, and the call is not reported.
