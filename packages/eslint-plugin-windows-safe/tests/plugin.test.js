import { test } from "node:test";
import assert from "node:assert/strict";
import { ESLint } from "eslint";
import plugin from "../dist/index.js";

test("recommended config enables the three rules", () => {
  assert.equal(plugin.meta.name, "eslint-plugin-windows-safe");
  assert.equal(typeof plugin.meta.version, "string");
  assert.deepEqual(Object.keys(plugin.rules).sort(), [
    "no-bare-cmd-spawn",
    "no-path-dynamic-import",
    "no-posix-path-concat",
  ]);
  const rules = plugin.configs.recommended.rules;
  assert.equal(rules["windows-safe/no-path-dynamic-import"], "error");
  assert.equal(rules["windows-safe/no-bare-cmd-spawn"], "error");
  assert.equal(rules["windows-safe/no-posix-path-concat"], "error");
  assert.equal(plugin.configs.recommended.plugins["windows-safe"], plugin);
});

test("recommended config reports and fixes a Windows path import", async () => {
  const code =
    "import path from 'node:path';\nawait import(path.join(__dirname, 'driver.js'));\n";
  const reported = new ESLint({
    overrideConfigFile: true,
    ignore: false,
    overrideConfig: [plugin.configs.recommended],
  });
  const [found] = await reported.lintText(code, { filePath: "loader.js" });
  assert.ok(found);
  assert.equal(found.messages.length, 1);
  assert.equal(found.messages[0].ruleId, "windows-safe/no-path-dynamic-import");

  const fixing = new ESLint({
    overrideConfigFile: true,
    ignore: false,
    fix: true,
    overrideConfig: [plugin.configs.recommended],
  });
  const [fixed] = await fixing.lintText(code, { filePath: "loader.js" });
  assert.match(fixed?.output ?? "", /pathToFileURL\(path\.join\(__dirname, 'driver\.js'\)\)\.href/);
  assert.match(fixed?.output ?? "", /import \{ pathToFileURL \} from 'node:url'/);
});
