# win-esm-doctor

[![npm](https://img.shields.io/npm/v/win-esm-doctor)](https://www.npmjs.com/package/win-esm-doctor)

Find Node.js code that crashes on Windows, including inside a package you installed and do not compile yourself.

It reports the same three problems as [`eslint-plugin-windows-safe`](https://github.com/JehadurRE/eslint-plugin-windows-safe):

- `import()` of a filesystem path (`ERR_UNSUPPORTED_ESM_URL_SCHEME`, `Received protocol 'c:'`)
- `spawn` / `execFile` of `npx`, `npm`, `pnpm`, or `yarn` without a shell (`spawn npx ENOENT` / `EINVAL`)
- paths built with `__dirname + "/"` or a template slash

Examples of the failures: [nuxt/scripts#991](https://github.com/nuxt/scripts/issues/991), [taskforcesh/bullmq#5093](https://github.com/taskforcesh/bullmq/issues/5093), [rawveg/ollama-mcp#27](https://github.com/rawveg/ollama-mcp/issues/27), [anthropics/claude-code#58510](https://github.com/anthropics/claude-code/issues/58510).

Install from npm:

```bash
npm i -D win-esm-doctor
npx win-esm-doctor <path>
```

`<path>` is a file or a directory. Omit it to scan the current directory, or pass the name of a package installed under `node_modules`.

## Usage

```bash
npx win-esm-doctor
npx win-esm-doctor ./src
npx win-esm-doctor some-mcp-server
npx win-esm-doctor ./node_modules/some-mcp-server
npx win-esm-doctor . --format json
```

A package name is looked up as `node_modules/<name>` from the current directory upward, so `win-esm-doctor some-mcp-server` works from the project that installed it. Scoped names (`@scope/pkg`) work. Nested `node_modules` inside the target are skipped.

Output is `file:line:column`, with paths relative to the current directory:

```text
node_modules/some-mcp-server/dist/autoloader.js:6:10 error windows-safe/no-path-dynamic-import Dynamic import() of a filesystem path crashes on Windows...
node_modules/some-mcp-server/dist/cli.js:3:10 error windows-safe/no-bare-cmd-spawn spawn("npx") fails on Windows...

2 problems in 2 file(s).
```

`--format json` prints `{ target, fileCount, problemCount, problems, parseErrors }`.

```text
--format unix   file:line:column severity rule message (default)
--format json   machine-readable summary
--quiet         summary line is omitted; the exit code is unchanged
--help
--version
```

Exit status:

| Code | Meaning |
| --- | --- |
| 0 | No problems |
| 1 | One or more problems |
| 2 | Invalid arguments, or the path / package was not found |

Files that fail to parse are listed on stderr and do not change the exit code. The doctor parses JavaScript and TypeScript with `@typescript-eslint/parser`. It does not use the project's own ESLint config, so a dependency with no config is still scanned.

## What a hit means

The messages match the ESLint rules. In particular:

- A relative specifier (`import("./x.js")`, `` import(`./dir/${name}.js`) ``) is not a hit.
- `spawn("node")` and `exec("npx ...")` are not hits. `exec` already uses a shell.
- `import(variable)` is a hit only when this file shows that the variable is a path (`path.join`, `__dirname`, `process.cwd()`, a drive letter, and so on).
- `fs` accepts `/` on Windows, but `` `${__dirname}/${file}` `` is still reported. See [no-posix-path-concat](https://github.com/JehadurRE/eslint-plugin-windows-safe/blob/main/packages/eslint-plugin-windows-safe/docs/rules/no-posix-path-concat.md).

A clean scan is not a Windows test run. It means these patterns were not found.

## License

[MIT](https://github.com/JehadurRE/eslint-plugin-windows-safe/blob/main/LICENSE) © Md. Jehadur Rahman Emran
