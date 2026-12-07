# eslint-plugin-windows-safe

[![eslint-plugin-windows-safe](https://img.shields.io/npm/v/eslint-plugin-windows-safe?label=eslint-plugin-windows-safe)](https://www.npmjs.com/package/eslint-plugin-windows-safe)
[![win-esm-doctor](https://img.shields.io/npm/v/win-esm-doctor?label=win-esm-doctor)](https://www.npmjs.com/package/win-esm-doctor)

Public home: [github.com/JehadurRE/eslint-plugin-windows-safe](https://github.com/JehadurRE/eslint-plugin-windows-safe).

ESLint rules, and a small doctor CLI, for Node.js code that works on macOS and Linux and crashes on Windows.

Two failures show up again and again in MCP servers, CLIs, and Nuxt or Vite plugins:

- `import(absolutePath)` throws `ERR_UNSUPPORTED_ESM_URL_SCHEME` because Node parses the drive letter as a URL scheme (`Received protocol 'c:'` or `'d:'`). The path has to be `pathToFileURL(absolutePath).href`.
- `spawn("npx")` / `execFile("npm")` throws `spawn npx ENOENT` or `EINVAL`. On Windows those commands are `.cmd` shims, and `child_process.spawn` does not run a batch file unless `shell` is set. `cross-spawn` does this for you.

`eslint-plugin-n` has no rule for either case. This repository is that check, plus `win-esm-doctor` so you can point it at a dependency you do not control.

Real reports of the same two bugs:

- [nuxt/scripts#991](https://github.com/nuxt/scripts/issues/991) — a cache driver path was passed to `import()` and Windows reported `Received protocol 'd:'`.
- [taskforcesh/bullmq#5093](https://github.com/taskforcesh/bullmq/issues/5093) — sandboxed processors loaded with `path.join(__dirname, "processor.js")` fail on Windows until the path is a file URL.
- [rawveg/ollama-mcp#27](https://github.com/rawveg/ollama-mcp/issues/27) — `tools/list` crashed because `import(join(toolsDir, file))` received `C:\...`.
- [anthropics/claude-code#58510](https://github.com/anthropics/claude-code/issues/58510) — MCP servers shipped as `spawn("npx", ...)` failed with `spawn npx ENOENT` on Windows.

Related, and not a replacement for this plugin: SvelteKit keeps an internal lint for the `import()` half ([sveltejs/kit#16620](https://github.com/sveltejs/kit/issues/16620)). `@crossplatformai/eslint-config` has an opt-in host-portability preset for its own apps. Neither is a standalone plugin you can add to an arbitrary Node project, and neither covers the `.cmd` spawn failure.

Install from npm:

```bash
npm i -D eslint-plugin-windows-safe
npx win-esm-doctor <path>
```

`<path>` is a file or a directory. Omit it to scan the current directory, or pass the name of a package installed under `node_modules`. `--format unix|json` and `--quiet` are optional.

## Packages

| Package | What it is |
| --- | --- |
| [`eslint-plugin-windows-safe`](https://github.com/JehadurRE/eslint-plugin-windows-safe/tree/main/packages/eslint-plugin-windows-safe) | Flat-config ESLint plugin. Peer dependency `eslint` `>=9`. No runtime dependencies. |
| [`win-esm-doctor`](https://github.com/JehadurRE/eslint-plugin-windows-safe/tree/main/packages/win-esm-doctor) | CLI. Scans a directory or an installed package and prints `file:line:column`. Exits non-zero when it finds a problem. |

Both are MIT, © Md. Jehadur Rahman Emran.

## ESLint

```bash
npm install -D eslint eslint-plugin-windows-safe
```

`eslint.config.js`:

```js
import windowsSafe from "eslint-plugin-windows-safe";

export default [
  windowsSafe.configs.recommended,
];
```

`recommended` turns on all three rules at `"error"`:

| Rule | Catches | Skips |
| --- | --- | --- |
| [`windows-safe/no-path-dynamic-import`](https://github.com/JehadurRE/eslint-plugin-windows-safe/blob/main/packages/eslint-plugin-windows-safe/docs/rules/no-path-dynamic-import.md) | `import()` of a filesystem path from `path.join` / `resolve` / `dirname`, `__dirname`, `import.meta.dirname`, `import.meta.filename`, `process.cwd()`, `fileURLToPath`, a drive letter, or a UNC path, unless it is already `pathToFileURL(...).href` (or the `URL` object). Absolute paths are autofixed. | Bare specifiers, `./` and `../` specifiers, leading-`/` paths, `file:` / `node:` / `data:` URLs, and values the rule cannot see. |
| [`windows-safe/no-bare-cmd-spawn`](https://github.com/JehadurRE/eslint-plugin-windows-safe/blob/main/packages/eslint-plugin-windows-safe/docs/rules/no-bare-cmd-spawn.md) | `spawn` / `spawnSync` / `execFile` / `execFileSync` of `npm`, `npx`, `pnpm`, `pnpx`, `yarn`, `yarnpkg`, `corepack`, a `*.cmd` / `*.bat` path, or anything under `node_modules/.bin`, with no `shell` and not via `cross-spawn`. Suggests `{ shell: true }`. Does not autofix. | `exec` / `execSync` (they already use a shell), `fork`, `node` / `git` / other real executables, and `cross-spawn`. |
| [`windows-safe/no-posix-path-concat`](https://github.com/JehadurRE/eslint-plugin-windows-safe/blob/main/packages/eslint-plugin-windows-safe/docs/rules/no-posix-path-concat.md) | `__dirname + "/" + file`, `` `${process.cwd()}/pkg/${name}` ``, and the same shape with backslashes. Simple cases autofix to `path.join`. | URL strings (`https://...`), relative import prefixes (`"./" + file`), and concatenation that does not touch a known path root. |

Per-rule detail, including the limits, is in [`packages/eslint-plugin-windows-safe/docs/rules/`](https://github.com/JehadurRE/eslint-plugin-windows-safe/tree/main/packages/eslint-plugin-windows-safe/docs/rules).

Turn one rule off, or extend the shim list:

```js
import windowsSafe from "eslint-plugin-windows-safe";

export default [
  windowsSafe.configs.recommended,
  {
    rules: {
      "windows-safe/no-posix-path-concat": "off",
      "windows-safe/no-bare-cmd-spawn": ["error", { commands: ["tsc", "eslint", "vite"] }],
    },
  },
];
```

## Doctor

`npx win-esm-doctor` needs the `win-esm-doctor` package (the bin name is not the ESLint plugin's package name):

```bash
npx win-esm-doctor
npx win-esm-doctor ./src
npx win-esm-doctor some-mcp-server
npx win-esm-doctor ./node_modules/some-mcp-server --format json
```

A package name is resolved from `node_modules` starting at the current directory and walking up. The scan uses the same three rules. Parse errors are printed to stderr and do not by themselves fail the run.

```text
node_modules/some-mcp-server/dist/autoloader.js:6:10 error windows-safe/no-path-dynamic-import Dynamic import() of a filesystem path ...
node_modules/some-mcp-server/dist/spawn.js:3:10 error windows-safe/no-bare-cmd-spawn spawn("npx") fails on Windows ...

2 problems in 2 file(s).
```

Exit status: `0` clean, `1` problems found, `2` bad usage or the target does not exist.

## Limits

Static checks miss things, on purpose, so that a clean run is believable:

- No cross-file data flow. `import(getPluginPath())` is not reported unless `getPluginPath` is a known path call.
- `pathToFileURL` on a relative path uses `process.cwd()`. The autofix only wraps expressions that are absolute.
- `shell: true` is treated as enough for the spawn rule. It does not check `cmd.exe` quoting. `cross-spawn` is the safer runtime fix when arguments are untrusted.
- `no-posix-path-concat` is broader than crashes. `fs` accepts `/` on Windows. The rule is still on in `recommended` because the same strings get passed to `import()` and to tools that do not.
- The doctor parses with TypeScript's parser so `.ts` and `.js` both work. A file it cannot parse is skipped, not counted as a Windows bug.
- These rules do not prove the program runs on Windows. `fixtures/windows/prove.mjs` does that for two reduced cases, and CI runs it on `windows-latest`.

## Development

Node `>=18.18`. The CI matrix is Node 20 and 22 on `ubuntu-latest` and `windows-latest`. The plugin's peer dependency is ESLint 9 or newer; this repo's tests and the doctor run on ESLint 10.

```bash
npm ci
npm test
npm run lint
npm run pack:check
```

`npm test` builds, runs the RuleTester suites and the doctor tests, then runs `fixtures/windows/prove.mjs`. On Windows that script asserts the bad import throws `ERR_UNSUPPORTED_ESM_URL_SCHEME` and the bad `spawn("npm")` fails with `ENOENT` or `EINVAL`, and that the fixed copies run. Elsewhere it asserts the fixed copies run and the bad copies still run (that is the bug).

A separate CI job, `windows crash and fix proof`, runs the same script on `windows-latest` with no other steps, so the crash is visible on its own.

## License

[MIT](https://github.com/JehadurRE/eslint-plugin-windows-safe/blob/main/LICENSE) © Md. Jehadur Rahman Emran
