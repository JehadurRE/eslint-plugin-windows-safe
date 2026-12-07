# eslint-plugin-windows-safe

[![npm](https://img.shields.io/npm/v/eslint-plugin-windows-safe)](https://www.npmjs.com/package/eslint-plugin-windows-safe)

ESLint rules for Node.js code that works on macOS and Linux and crashes on Windows.

- `import(absolutePath)` throws `ERR_UNSUPPORTED_ESM_URL_SCHEME` (`Received protocol 'c:'`). Use `pathToFileURL(absolutePath).href`.
- `spawn("npx")` / `execFile("npm")` throws `spawn npx ENOENT` or `EINVAL`, because those commands are `.cmd` shims. Pass `{ shell: true }`, or use `cross-spawn`.

Reports of the same bugs: [nuxt/scripts#991](https://github.com/nuxt/scripts/issues/991), [taskforcesh/bullmq#5093](https://github.com/taskforcesh/bullmq/issues/5093), [rawveg/ollama-mcp#27](https://github.com/rawveg/ollama-mcp/issues/27), [anthropics/claude-code#58510](https://github.com/anthropics/claude-code/issues/58510).

`eslint-plugin-n` does not ship a rule for either. This plugin does. It needs ESLint 9 or newer (flat config) and has no runtime dependencies.

To scan a dependency you do not build, use [`win-esm-doctor`](https://github.com/JehadurRE/eslint-plugin-windows-safe/tree/main/packages/win-esm-doctor) from the same repository.

## Install

```bash
npm install -D eslint eslint-plugin-windows-safe
```

Peer dependency: `eslint` `>=9` (flat config; the suite here runs on ESLint 10). Node `>=18.18`.

## Flat config

```js
import windowsSafe from "eslint-plugin-windows-safe";

export default [
  windowsSafe.configs.recommended,
];
```

`recommended` enables every rule at `"error"` under the `windows-safe/` prefix.

## Rules

| Rule | What it catches | What it skips |
| --- | --- | --- |
| [no-path-dynamic-import](https://github.com/JehadurRE/eslint-plugin-windows-safe/blob/main/packages/eslint-plugin-windows-safe/docs/rules/no-path-dynamic-import.md) | `import()` of a path from `path.join` / `resolve` / `dirname`, `__dirname`, `import.meta.dirname`, `import.meta.filename`, `process.cwd()`, `fileURLToPath`, or a drive-letter / UNC string, unless wrapped in `pathToFileURL`. Absolute cases are autofixed, and the fix adds the `node:url` import. | Bare specifiers (`lodash`, `@scope/pkg`), relative specifiers (`./a.js`, `` `./dir/${name}.js` ``), leading-`/` paths, `file:` / `node:` / `data:` URLs, and identifiers the rule cannot trace in this file. |
| [no-bare-cmd-spawn](https://github.com/JehadurRE/eslint-plugin-windows-safe/blob/main/packages/eslint-plugin-windows-safe/docs/rules/no-bare-cmd-spawn.md) | `spawn` / `spawnSync` / `execFile` / `execFileSync` from `node:child_process` of `npm`, `npx`, `pnpm`, `pnpx`, `yarn`, `yarnpkg`, `corepack`, any `*.cmd` / `*.bat`, or a `node_modules/.bin` path, without `shell` and without `cross-spawn`. A suggestion adds `{ shell: true }`. `--fix` does not apply it. | `exec` / `execSync` (they use a shell unless you pass `shell: false`), `fork`, real executables such as `node` and `git`, and any call whose options object is not visible. Extra names go in `commands`. |
| [no-posix-path-concat](https://github.com/JehadurRE/eslint-plugin-windows-safe/blob/main/packages/eslint-plugin-windows-safe/docs/rules/no-posix-path-concat.md) | `__dirname + "/" + file` and `` `${cwd}/pkg/${name}` ``, including hardcoded backslashes, when one side is a known path root. Simple cases autofix to `path.join`. | URLs, `"./" + file`, and concatenation that does not touch `__dirname`, `process.cwd()`, `import.meta.dirname`, or a `path.*` call. `fs` often accepts `/` on Windows; this rule is still an error because those strings also reach `import()`. |

Each page lists the false negatives honestly. The short version: analysis stays inside one file, and a relative path is never autofixed with `pathToFileURL`, because that would resolve it against `process.cwd()`.

```js
import windowsSafe from "eslint-plugin-windows-safe";

export default [
  windowsSafe.configs.recommended,
  {
    rules: {
      "windows-safe/no-posix-path-concat": "off",
      "windows-safe/no-bare-cmd-spawn": ["error", { commands: ["tsc", "vite"] }],
    },
  },
];
```

## License

[MIT](https://github.com/JehadurRE/eslint-plugin-windows-safe/blob/main/LICENSE) © Md. Jehadur Rahman Emran
