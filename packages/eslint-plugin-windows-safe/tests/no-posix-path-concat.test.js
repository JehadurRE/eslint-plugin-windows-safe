import { test } from "node:test";
import { RuleTester } from "eslint";
import rule from "../dist/rules/no-posix-path-concat.js";

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: "module",
  },
});

test("no-posix-path-concat", () => {
  tester.run("no-posix-path-concat", rule, {
    valid: [
      { code: "import path from 'node:path';\nconst file = path.join(__dirname, name);\n" },
      { code: "import path from 'node:path';\nconst file = path.posix.join(dir, name);\n" },
      { code: "const url = `https://example.com/${file}`;\n" },
      { code: "const url = baseUrl + '/' + id;\n" },
      { code: "const value = __dirname;\n" },
      { code: "const spec = './' + file;\n" },
      { code: "const spec = '../lib/' + file;\n" },
      { code: "const endpoint = protocol + '//' + host;\n" },
      { code: "import { readFileSync } from 'node:fs';\nreadFileSync(file, 'utf8');\n" },
      { code: "const joined = dir + name;\n" },
      {
        code: "import { fileURLToPath } from 'node:url';\nimport path from 'node:path';\nconst here = path.dirname(fileURLToPath(import.meta.url));\n",
      },
    ],
    invalid: [
      {
        code: "const file = __dirname + '/' + name;\n",
        output:
          "import { join } from 'node:path';\nconst file = join(__dirname, name);\n",
        errors: [{ messageId: "concat" }],
      },
      {
        code: "import { readFileSync } from 'node:fs';\nconst data = readFileSync(__dirname + '/data.json', 'utf8');\n",
        output:
          "import { readFileSync } from 'node:fs';\nimport { join } from 'node:path';\nconst data = readFileSync(join(__dirname, 'data.json'), 'utf8');\n",
        errors: [{ messageId: "concat" }],
      },
      {
        code: "const data = readFileSync(process.cwd() + '/' + name);\n",
        output:
          "import { join } from 'node:path';\nconst data = readFileSync(join(process.cwd(), name));\n",
        errors: [{ messageId: "concat" }],
      },
      {
        code: "const file = `${__dirname}/${name}`;\n",
        output: "import { join } from 'node:path';\nconst file = join(__dirname, name);\n",
        errors: [{ messageId: "concat" }],
      },
      {
        code: "const file = `${import.meta.dirname}/tools/${name}`;\n",
        output:
          "import { join } from 'node:path';\nconst file = join(import.meta.dirname, 'tools', name);\n",
        errors: [{ messageId: "concat" }],
      },
      {
        code: "const file = `${import.meta.dirname}/tools/${name}.js`;\n",
        output: null,
        errors: [{ messageId: "concat" }],
      },
      {
        code: "import { fileURLToPath } from 'node:url';\nimport { dirname } from 'node:path';\nconst here = dirname(fileURLToPath(import.meta.url)) + '/mod.js';\n",
        output:
          "import { fileURLToPath } from 'node:url';\nimport { dirname, join } from 'node:path';\nconst here = join(dirname(fileURLToPath(import.meta.url)), 'mod.js');\n",
        errors: [{ messageId: "concat" }],
      },
      {
        code: "const file = process.cwd() + '/packages/' + name;\n",
        output:
          "import { join } from 'node:path';\nconst file = join(process.cwd(), 'packages', name);\n",
        errors: [{ messageId: "concat" }],
      },
      {
        code: "const file = __dirname + '\\\\' + name;\n",
        output: "import { join } from 'node:path';\nconst file = join(__dirname, name);\n",
        errors: [{ messageId: "concat" }],
      },
      {
        code: "const path = require('node:path');\nconst file = __dirname + '/' + name;\n",
        output: "const path = require('node:path');\nconst file = path.join(__dirname, name);\n",
        languageOptions: { ecmaVersion: 2022, sourceType: "script" },
        errors: [{ messageId: "concat" }],
      },
    ],
  });
});
