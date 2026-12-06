import { test } from "node:test";
import { RuleTester } from "eslint";
import rule from "../dist/rules/no-path-dynamic-import.js";

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: "module",
  },
});

test("no-path-dynamic-import", () => {
  tester.run("no-path-dynamic-import", rule, {
    valid: [
      { code: "import('lodash');\n" },
      { code: "import('@scope/pkg');\n" },
      { code: "import('@scope/pkg/subpath');\n" },
      { code: "import('node:fs');\n" },
      { code: "import('./local.js');\n" },
      { code: "import('../local.js');\n" },
      { code: "import('/usr/local/lib/mod.js');\n" },
      { code: "import('file:///C:/proj/a.js');\n" },
      { code: "import(`https://example.com/${name}.js`);\n" },
      { code: "import(`./plugins/${name}.js`);\n" },
      { code: "import(`../lib/${name}.js`);\n" },
      { code: "export function load(name) { return import(name); }\n" },
      { code: "export function load(__dirname) { return import(__dirname); }\n" },
      {
        code: "import { pathToFileURL } from 'node:url';\nimport path from 'node:path';\nawait import(pathToFileURL(path.join(__dirname, 'a.js')).href);\n",
      },
      {
        code: "import { pathToFileURL } from 'node:url';\nimport path from 'node:path';\nconst target = path.join(__dirname, 'a.js');\nawait import(pathToFileURL(target));\n",
      },
      {
        code: "import { pathToFileURL } from 'node:url';\nconst target = process.cwd();\nawait import(pathToFileURL(target).toString());\n",
      },
      {
        code: "import { pathToFileURL } from 'node:url';\nconst target = process.cwd();\nawait import(String(pathToFileURL(target)));\n",
      },
      { code: "await import(new URL('./a.js', import.meta.url).href);\n" },
      { code: "await import(new URL('./a.js', import.meta.url));\n" },
      {
        code: "import path from 'node:path';\nexport function load(name) { return import(path.posix.join('./tools', name)); }\n",
      },
      {
        code: "import path from 'node:path';\nexport function load(name) { return import(path.posix.join('tools', name)); }\n",
      },
      { code: "import('./' + file);\n" },
      { code: "import(condition ? './a.js' : './b.js');\n" },
      {
        // BullMQ's fixed shape: an absolute path becomes a file URL, and a
        // relative specifier or file URL is passed through. The parameter is
        // not itself a path we can see.
        code: "import { isAbsolute } from 'node:path';\nimport { pathToFileURL } from 'node:url';\nexport async function load(processorFile) {\n  const specifier = isAbsolute(processorFile) ? pathToFileURL(processorFile).href : processorFile;\n  return import(specifier);\n}\n",
      },
      {
        code: "const { pathToFileURL } = require('node:url');\nconst path = require('node:path');\nimport(pathToFileURL(path.resolve(__dirname, 'a.js')).href);\n",
        languageOptions: { ecmaVersion: 2022, sourceType: "script" },
      },
    ],
    invalid: [
      {
        // Anonymised from rawveg/ollama-mcp#27: join() a tools directory, then import() the path.
        code: "import { join } from 'node:path';\nimport { fileURLToPath } from 'node:url';\n\nconst toolsDir = join(fileURLToPath(new URL('.', import.meta.url)), 'tools');\n\nexport async function load(file) {\n  const toolPath = join(toolsDir, file);\n  return import(toolPath);\n}\n",
        output:
          "import { join } from 'node:path';\nimport { fileURLToPath, pathToFileURL } from 'node:url';\n\nconst toolsDir = join(fileURLToPath(new URL('.', import.meta.url)), 'tools');\n\nexport async function load(file) {\n  const toolPath = join(toolsDir, file);\n  return import(pathToFileURL(toolPath).href);\n}\n",
        errors: [{ messageId: "absolute" }],
      },
      {
        // Anonymised from taskforcesh/bullmq#5093: absolute processor path passed to import().
        code: "import path from 'node:path';\nconst processor = path.join(__dirname, 'processor.js');\nawait import(processor);\n",
        output:
          "import path from 'node:path';\nimport { pathToFileURL } from 'node:url';\nconst processor = path.join(__dirname, 'processor.js');\nawait import(pathToFileURL(processor).href);\n",
        errors: [{ messageId: "absolute" }],
      },
      {
        code: "import path from 'node:path';\nawait import(path.resolve(process.cwd(), 'driver.js'));\n",
        output:
          "import path from 'node:path';\nimport { pathToFileURL } from 'node:url';\nawait import(pathToFileURL(path.resolve(process.cwd(), 'driver.js')).href);\n",
        errors: [{ messageId: "absolute" }],
      },
      {
        // Anonymised from nuxt/scripts#991: a drive-letter cache driver path.
        code: "await import('D:/cache/lru-cache-driver.js');\n",
        output:
          "import { pathToFileURL } from 'node:url';\nawait import(pathToFileURL('D:/cache/lru-cache-driver.js').href);\n",
        errors: [{ messageId: "absolute" }],
      },
      {
        code: "await import(process.cwd() + '/src/plugin.js');\n",
        output:
          "import { pathToFileURL } from 'node:url';\nawait import(pathToFileURL(process.cwd() + '/src/plugin.js').href);\n",
        errors: [{ messageId: "absolute" }],
      },
      {
        code: "await import(`${import.meta.dirname}/driver.js`);\n",
        output:
          "import { pathToFileURL } from 'node:url';\nawait import(pathToFileURL(`${import.meta.dirname}/driver.js`).href);\n",
        errors: [{ messageId: "absolute" }],
      },
      {
        code: "import { fileURLToPath } from 'node:url';\nawait import(fileURLToPath(import.meta.url));\n",
        output:
          "import { fileURLToPath, pathToFileURL } from 'node:url';\nawait import(pathToFileURL(fileURLToPath(import.meta.url)).href);\n",
        errors: [{ messageId: "absolute" }],
      },
      {
        code: "await import(import.meta.filename);\n",
        output:
          "import { pathToFileURL } from 'node:url';\nawait import(pathToFileURL(import.meta.filename).href);\n",
        errors: [{ messageId: "absolute" }],
      },
      {
        code: "import path from 'node:path';\nconst here = path.dirname(import.meta.filename);\nawait import(path.join(here, 'mod.js'));\n",
        output:
          "import path from 'node:path';\nimport { pathToFileURL } from 'node:url';\nconst here = path.dirname(import.meta.filename);\nawait import(pathToFileURL(path.join(here, 'mod.js')).href);\n",
        errors: [{ messageId: "absolute" }],
      },
      {
        // path.join of unknown values is a filesystem path, but it might be
        // relative, so the fix is a suggestion rather than an autofix.
        code: "import { join } from 'node:path';\nexport function load(dir, file) {\n  return import(join(dir, file));\n}\n",
        output: null,
        errors: [
          {
            messageId: "pathApi",
            suggestions: [
              {
                messageId: "wrapIfAbsolute",
                output:
                  "import { join } from 'node:path';\nimport { pathToFileURL } from 'node:url';\nexport function load(dir, file) {\n  return import(pathToFileURL(join(dir, file)).href);\n}\n",
              },
            ],
          },
        ],
      },
      {
        code: "import path from 'node:path';\nexport function load(from, to) { return import(path.relative(from, to)); }\n",
        output: null,
        errors: [{ messageId: "pathApi", suggestions: 1 }],
      },
      {
        code: "import path from 'node:path';\nawait import(path.win32.join('tools', 'mod.js'));\n",
        output: null,
        errors: [{ messageId: "pathApi", suggestions: 1 }],
      },
      {
        code: "const path = require('node:path');\nconst target = path.join(__dirname, 'a.js');\nimport(target);\n",
        output:
          "const { pathToFileURL } = require('node:url');\nconst path = require('node:path');\nconst target = path.join(__dirname, 'a.js');\nimport(pathToFileURL(target).href);\n",
        languageOptions: { ecmaVersion: 2022, sourceType: "script" },
        errors: [{ messageId: "absolute" }],
      },
      {
        code:
          "await import(" +
          JSON.stringify("\\\\server\\share\\mod.js") +
          ");\n",
        output:
          "import { pathToFileURL } from 'node:url';\nawait import(pathToFileURL(" +
          JSON.stringify("\\\\server\\share\\mod.js") +
          ").href);\n",
        errors: [{ messageId: "absolute" }],
      },
    ],
  });
});
