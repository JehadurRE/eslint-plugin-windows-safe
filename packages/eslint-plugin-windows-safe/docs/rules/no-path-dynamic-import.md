# windows-safe/no-path-dynamic-import

Disallow `import()` of a filesystem path that Node on Windows parses as a URL with the drive letter as the scheme.

On Windows, `import("C:\\proj\\file.js")` and `import(path.join(__dirname, "file.js"))` throw:

```text
Error [ERR_UNSUPPORTED_ESM_URL_SCHEME]: Only URLs with a scheme in: file, data, and node are supported by the default ESM loader. Received protocol 'c:'
```

The same source runs on macOS and Linux, because those absolute paths start with `/` and Node converts them itself. The fix for an absolute path is `pathToFileURL` from `node:url`:

```js
import { pathToFileURL } from "node:url";

await import(pathToFileURL(filePath).href);
```

`import(pathToFileURL(filePath))` is also accepted: a `URL` object stringifies to its `href`. Passing `.href` makes the type a string, which is what the autofix writes.

## Rule details

This rule reports `import(expr)` when `expr` is definitely, or may be, a filesystem path:

| Expression | Report | Autofix |
| --- | --- | --- |
| `path.resolve(...)`, `path.win32.resolve(...)` | yes | `pathToFileURL(...).href` |
| `path.join` / `normalize` / `dirname` of `__dirname`, `import.meta.dirname`, `import.meta.filename`, `process.cwd()`, `fileURLToPath(...)`, a drive letter, or a UNC path | yes | yes |
| `path.join` / `normalize` / `dirname` / `relative` / `path.win32.join` of other values | yes | suggestion only |
| A string or template that is a Windows drive path (`D:/...`) or a UNC path | yes | yes |
| A variable assigned from any of the above, including through `const`, a later assignment, `+`, or a template | yes | only if every possible value is an absolute path |
| `path.posix.join` / `path.posix.resolve` of non-absolute values | no | |
| `path.posix.*` of a Windows absolute path | yes | yes |

The autofix inserts `import { pathToFileURL } from "node:url"` (or `require("node:url")` in a script) unless the file already imports it. It reuses a namespace import (`url.pathToFileURL`) when one exists.

A suggestion, not an autofix, is used when the path might be relative. `pathToFileURL("./file.js")` resolves against `process.cwd()`, not the current module, so applying it to a relative path would change behavior on every operating system.

## Examples

```js
/* eslint windows-safe/no-path-dynamic-import: "error" */

import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Bad. `toolPath` is an absolute filesystem path.
const toolsDir = join(fileURLToPath(new URL(".", import.meta.url)), "tools");
const toolPath = join(toolsDir, file);
await import(toolPath);

// Good.
await import(pathToFileURL(toolPath).href);

// Good. Relative specifiers, bare specifiers, and file URLs.
await import("./plugin.js");
await import(`./plugins/${name}.js`);
await import("lodash");
await import(new URL("./plugin.js", import.meta.url).href);

// Not reported. One branch is already a file URL and the other is a
// parameter, which may be a relative specifier. This is the safe pattern.
const specifier = isAbsolute(processorFile)
  ? pathToFileURL(processorFile).href
  : processorFile;
await import(specifier);
```

Patterns like the ones above are the ones that broke Windows users of Nuxt Scripts ([nuxt/scripts#991](https://github.com/nuxt/scripts/issues/991)), BullMQ sandboxed processors ([taskforcesh/bullmq#5093](https://github.com/taskforcesh/bullmq/issues/5093)), and the ollama-mcp tool loader ([rawveg/ollama-mcp#27](https://github.com/rawveg/ollama-mcp/issues/27)).

## What this rule does not flag

- Bare specifiers (`lodash`, `@scope/pkg/subpath`) and relative specifiers (`./a.js`, `` `./dir/${name}.js` ``, `'./' + name`).
- Strings that start with `/`. Node treats those as filesystem paths and converts them on Windows too.
- `import(someVariable)` when the variable's initializer is not visible in this file, or when it is a function parameter.
- `require()` of an absolute path. CommonJS accepts Windows paths.
- `import(fn())` when `fn` is not a known `node:path` or `node:url` call.
- A conditional or `||` / `??` mix of a safe specifier and an unknown value. If any branch is a known path and another is safe, the rule reports it but does not autofix.

Data flow stops at the current file. A helper in another module that returns `path.join(...)` is invisible here.

## Options

None.

## When not to use it

Do not enable this rule on code that never runs under Node's ESM loader (browsers, bundlers that rewrite `import()`). A bundler may accept absolute paths that Node on Windows rejects.
