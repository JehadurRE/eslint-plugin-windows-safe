# windows-safe/no-posix-path-concat

Disallow building a filesystem path by concatenating a hardcoded `/` or `\` onto a path root such as `__dirname`, `import.meta.dirname`, `process.cwd()`, or a `path.*` call.

```js
// Bad. The separator is chosen by the author, not by the operating system.
const file = __dirname + "/" + name;
const file = `${process.cwd()}/packages/${name}`;

// Good.
import path from "node:path";
const file = path.join(__dirname, name);
```

Node's `fs` methods usually accept `/` on Windows, so many of these findings are portability bugs rather than guaranteed crashes. The same string passed to `import()` is a crash: `C:\proj` + `/file.js` is still a `c:` URL. `windows-safe/no-path-dynamic-import` reports that `import()` separately. This rule reports the concatenation itself, including when the result is only stored or passed to `fs`.

A backslash concatenation (`__dirname + "\\" + name`) is the same bug in the other direction. It works on Windows and breaks on macOS and Linux. Both separators are reported, and the simple cases are replaced with `path.join`.

## Examples

```js
/* eslint windows-safe/no-posix-path-concat: "error" */

import { readFileSync } from "node:fs";

// Bad.
readFileSync(__dirname + "/data.json", "utf8");
const driver = `${import.meta.dirname}/tools/${name}`;

// Good.
import path from "node:path";
readFileSync(path.join(__dirname, "data.json"), "utf8");

// Not reported. Relative import specifiers are supposed to use "/".
const specifier = "./" + file;
const url = `https://example.com/${id}`;
const other = baseUrl + "/" + id;
```

## Autofix

The fix rewrites a chain into `path.join(...)` when every hardcoded piece is a separator or a slash-leading segment:

- `__dirname + "/" + name` becomes `path.join(__dirname, name)`
- `` `${dir}/tools/${name}` `` becomes `path.join(dir, "tools", name)`
- `` `${dir}/file/${name}.js` `` is reported but not fixed, because `.js` is a suffix, and `path.join(dir, "file", name, ".js")` would insert an extra segment

The fix adds `import path from "node:path"`, `import { join } from "node:path"`, or a `require`, matching what the file already imports. A namespace or default import is reused (`path.join`).

## What this rule does not flag

- Concatenation where none of the pieces is a known path root. `baseUrl + "/" + id` is left alone, because `baseUrl` may be an HTTP origin.
- Any piece that contains `://`, so URL building is not rewritten.
- A string that is only a relative specifier prefix (`"./" + file`, `"../lib/" + file`).
- `path.join`, `path.posix.join`, and template literals that do not contain a path root.

The path root has to be visible in the file. A variable that was assigned a path in another function, and that this rule cannot see, is not a root.

## Options

None.

## When not to use it

If a codebase has deliberately standardized on forward slashes and only passes those strings to `fs` or to a bundler, this rule will be noisy. Keep `no-path-dynamic-import` and `no-bare-cmd-spawn` even if you turn this one off. `fs` accepting `/` does not make `import()` accept a drive-letter path.
